import * as THREE from 'three';
import { DinosaurRig } from './dinoModel';
import {
  createSimplexDynamicBoulderGeometry,
  getTerrainHeight,
  getTerrainNormal,
  getWalkableSurfaceHeight,
  ISLAND_RADIUS,
  WATER_LEVEL,
} from './terrain';
import { createWorldPropPbrTextures } from './terrain/worldMaterials';
import { PhysicsIkConfig } from './types';

export interface StaticCollider {
  x: number;
  z: number;
  radius: number;
  disabled?: boolean;
  /** Internal broad-phase spatial grid query stamp (zero-GC deduplication). */
  _gridStamp?: number;
}

export interface RigidBodyState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  mass: number;
  invMass: number;
  radius: number;
  height: number;
  restitution: number;
  friction: number;
  buoyancyFactor: number;
  grounded: boolean;
  submergedRatio: number;
  slopeAngleDeg: number;
  // Diagnostic force outputs for 3D gizmos
  buoyancyForceY: number;
  lastImpulseX: number;
  lastImpulseY: number;
  lastImpulseZ: number;
  lastImpulseTimer: number;
  wallCrashCooldown?: number;
  isFlying?: boolean;
  isAquaticDiving?: boolean;
  targetVerticalY?: number;
  /** True while player/AI is actively applying directional locomotion force. */
  isActivelySteering?: boolean;
  /** 0..1 intensity of braking/stopping weight transfer. */
  brakingIntensity?: number;
  /** Magnitude of opposing ground friction deceleration applied this step (m/s^2). */
  frictionDecel?: number;
}

export interface DynamicBoulder {
  id: number;
  mesh: THREE.Mesh;
  body: RigidBodyState;
  kind: 'basalt' | 'moss_rock' | 'obsidian';
  angularAxis: THREE.Vector3;
  spinSpeed: number;
  isSandbox: boolean;
  hitCooldown: number;
  // Impact attribution so player-launched boulders award XP/damage cleanly
  launchedByPlayerTimer: number;
}

export interface RagdollParticle {
  pos: THREE.Vector3;
  prev: THREE.Vector3;
  radius: number;
  invMass: number;
}

export interface RagdollConstraint {
  a: number;
  b: number;
  restLen: number;
  stiffness: number;
}

export interface DinoRagdoll {
  id: number;
  rig: DinosaurRig;
  scale: number;
  particles: RagdollParticle[];
  constraints: RagdollConstraint[];
  age: number;
  maxAge: number;
  isStandaloneDummy: boolean;
  buoyancyFactor: number;
  active: boolean;
}

export interface BoulderDinoHitEvent {
  boulder: DynamicBoulder;
  dinoIndex: number; // -1 for player, >= 0 for AI index
  impactSpeed: number;
  damage: number;
  x: number;
  y: number;
  z: number;
}

export interface WallCrashImpactEvent {
  dinoIndex: number; // >= 0 for AI index
  impactSpeed: number;
  damage: number;
  x: number;
  y: number;
  z: number;
  normalX: number;
  normalZ: number;
  colliderX: number;
  colliderZ: number;
  colliderRadius: number;
}

export interface WaterSplashEvent {
  x: number;
  z: number;
  intensity: number; // 0.2..1.5
  radius: number;
}

export const FIXED_DT = 1 / 60;
const MAX_SUBSTEPS = 3;
const MAX_BOULDERS = 34;

// Zero-GC module scratch vectors & quaternions
const _norm = new THREE.Vector3();
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _rollQuat = new THREE.Quaternion();
const _mat4 = new THREE.Matrix4();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Applies physically weighted ground friction velocity dampening:
 * - Scales normal traction by terrain slope cosine (`N = m * g * cos(theta)`)
 * - Scales stopping deceleration by dinosaur mass so heavy apex predators carry
 *   realistic coasting momentum while agile species stop sharply
 * - Combines mild viscous resistance with Coulomb kinetic deceleration and a
 *   static-friction rest lock threshold to eliminate floaty infinite sliding.
 */
export function applyGroundFrictionDampening(
  body: RigidBodyState,
  dt: number,
  cfg: PhysicsIkConfig,
  slopeCos: number,
  isBoulder: boolean,
): void {
  const hSpeed = Math.hypot(body.vx, body.vz);
  if (hSpeed < 0.0001) {
    body.vx = 0;
    body.vz = 0;
    body.brakingIntensity = 0;
    body.frictionDecel = 0;
    return;
  }

  const normalFactor = clamp(slopeCos, 0.35, 1.0);
  const dirX = body.vx / hSpeed;
  const dirZ = body.vz / hSpeed;

  if (isBoulder) {
    // Rolling boulders preserve momentum with gentle Coulomb + viscous rolling resistance
    const rollViscous = Math.max(0.32, cfg.groundFriction * 0.12 * body.friction) * normalFactor;
    let nextSpeed = hSpeed * Math.exp(-rollViscous * dt);
    const rollCoulomb = cfg.groundFriction * 0.18 * body.friction * normalFactor;
    nextSpeed = Math.max(0, nextSpeed - rollCoulomb * dt);
    if (nextSpeed < 0.06 && slopeCos > 0.96) {
      body.vx = 0;
      body.vz = 0;
    } else {
      body.vx = dirX * nextSpeed;
      body.vz = dirZ * nextSpeed;
    }
    body.frictionDecel = (hSpeed - nextSpeed) / Math.max(0.0001, dt);
    return;
  }

  const baseFriction = Math.max(0.5, cfg.groundFriction * body.friction);
  const massInertiaFactor = clamp(3.4 / Math.max(1.2, body.mass), 0.52, 1.38);

  if (body.isActivelySteering) {
    // Active propulsion: keep rolling resistance light so steering & top speed stay responsive
    const activeDamp = Math.exp(-baseFriction * 0.38 * normalFactor * dt);
    body.vx *= activeDamp;
    body.vz *= activeDamp;
    body.brakingIntensity = Math.max(0, (body.brakingIntensity ?? 0) - dt * 5.0);
    body.frictionDecel = (hSpeed * (1 - activeDamp)) / Math.max(0.0001, dt);
    return;
  }

  // Passive stopping / weighted coasting:
  // 1) Mild viscous dampening trims peak sprint velocity smoothly
  const viscousRate = baseFriction * 0.34 * normalFactor * massInertiaFactor;
  let nextSpeed = hSpeed * Math.exp(-viscousRate * dt);

  // 2) Coulomb kinetic friction plants the dinosaur with tangible weight
  const coulombDecel = baseFriction * 1.65 * normalFactor * massInertiaFactor;
  nextSpeed = Math.max(0, nextSpeed - coulombDecel * dt);

  // 3) Static friction rest lock eliminates slow endless micro-sliding on level ground
  const staticStopThreshold = clamp(baseFriction * normalFactor * 0.032, 0.08, 0.32);
  if (nextSpeed <= staticStopThreshold && slopeCos > 0.92) {
    body.vx = 0;
    body.vz = 0;
    body.brakingIntensity = Math.max(0, (body.brakingIntensity ?? 0) - dt * 6.0);
    body.frictionDecel = hSpeed / Math.max(0.0001, dt);
  } else {
    body.vx = dirX * nextSpeed;
    body.vz = dirZ * nextSpeed;
    body.brakingIntensity = clamp((nextSpeed - 0.6) / 6.5, 0, 1);
    body.frictionDecel = (hSpeed - nextSpeed) / Math.max(0.0001, dt);
  }
}

/**
 * Zero-GC 2D Spatial Hash Grid accelerating static world environment collider lookups
 * from O(N) linear scans to O(1) amortized broad-phase queries.
 */
export class StaticColliderSpatialGrid {
  private readonly invCellSize: number;
  private readonly cells = new Map<number, StaticCollider[]>();
  private readonly scratch: StaticCollider[] = [];
  private indexedCount = -1;
  private firstRef: StaticCollider | undefined;
  private lastRef: StaticCollider | undefined;
  private queryStamp = 1;

  constructor(cellSize = 12) {
    this.invCellSize = 1 / cellSize;
  }

  private packKey(cx: number, cz: number): number {
    return ((cx + 2048) << 12) | (cz + 2048);
  }

  public sync(colliders: StaticCollider[]): void {
    const len = colliders.length;
    const first = len > 0 ? colliders[0] : undefined;
    const last = len > 0 ? colliders[len - 1] : undefined;
    if (
      len === this.indexedCount &&
      first === this.firstRef &&
      last === this.lastRef
    ) {
      return;
    }
    this.indexedCount = len;
    this.firstRef = first;
    this.lastRef = last;
    this.cells.clear();

    for (let i = 0; i < len; i++) {
      const c = colliders[i];
      const minCx = Math.floor((c.x - c.radius) * this.invCellSize);
      const maxCx = Math.floor((c.x + c.radius) * this.invCellSize);
      const minCz = Math.floor((c.z - c.radius) * this.invCellSize);
      const maxCz = Math.floor((c.z + c.radius) * this.invCellSize);
      for (let cz = minCz; cz <= maxCz; cz++) {
        for (let cx = minCx; cx <= maxCx; cx++) {
          const key = this.packKey(cx, cz);
          let bucket = this.cells.get(key);
          if (!bucket) {
            bucket = [];
            this.cells.set(key, bucket);
          }
          bucket.push(c);
        }
      }
    }
  }

  public query(x: number, z: number, radius: number): StaticCollider[] {
    const out = this.scratch;
    out.length = 0;
    this.queryStamp = (this.queryStamp + 1) | 0;
    if (this.queryStamp === 0) this.queryStamp = 1;
    const stamp = this.queryStamp;

    const minCx = Math.floor((x - radius) * this.invCellSize);
    const maxCx = Math.floor((x + radius) * this.invCellSize);
    const minCz = Math.floor((z - radius) * this.invCellSize);
    const maxCz = Math.floor((z + radius) * this.invCellSize);

    for (let cz = minCz; cz <= maxCz; cz++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const bucket = this.cells.get(this.packKey(cx, cz));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const c = bucket[i];
          if (c._gridStamp !== stamp) {
            c._gridStamp = stamp;
            out.push(c);
          }
        }
      }
    }
    return out;
  }
}

/**
 * Zero-GC Dynamic Uniform Spatial Grid for O(N) broad-phase collision detection
 * across moving AI-controlled dinosaurs and dynamic physics bodies.
 * Reuses cell bucket arrays across fixed timesteps to avoid per-frame allocations.
 */
export class DynamicEntitySpatialGrid {
  private readonly invCellSize: number;
  private readonly cells = new Map<number, number[]>();
  private readonly activeKeys: number[] = [];
  private visitedStamp = new Uint32Array(64);
  private queryStamp = 1;

  constructor(cellSize = 8) {
    this.invCellSize = 1 / Math.max(1, cellSize);
  }

  private packKey(cx: number, cz: number): number {
    return ((cx + 2048) << 12) | ((cz + 2048) & 0xfff);
  }

  public reset(maxEntityCount: number): void {
    for (let i = 0; i < this.activeKeys.length; i++) {
      const bucket = this.cells.get(this.activeKeys[i]);
      if (bucket) bucket.length = 0;
    }
    this.activeKeys.length = 0;

    if (maxEntityCount > this.visitedStamp.length) {
      let nextCap = this.visitedStamp.length;
      while (nextCap < maxEntityCount) nextCap *= 2;
      this.visitedStamp = new Uint32Array(nextCap);
      this.queryStamp = 1;
    }
  }

  public insert(id: number, x: number, z: number, radius: number): void {
    const minCx = Math.floor((x - radius) * this.invCellSize);
    const maxCx = Math.floor((x + radius) * this.invCellSize);
    const minCz = Math.floor((z - radius) * this.invCellSize);
    const maxCz = Math.floor((z + radius) * this.invCellSize);

    for (let cz = minCz; cz <= maxCz; cz++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const key = this.packKey(cx, cz);
        let bucket = this.cells.get(key);
        if (!bucket) {
          bucket = [];
          this.cells.set(key, bucket);
        }
        if (bucket.length === 0) {
          this.activeKeys.push(key);
        }
        bucket.push(id);
      }
    }
  }

  public query(
    x: number,
    z: number,
    radius: number,
    outIds: number[],
    minId = 0,
  ): number {
    outIds.length = 0;
    this.queryStamp = (this.queryStamp + 1) >>> 0;
    if (this.queryStamp === 0) {
      this.visitedStamp.fill(0);
      this.queryStamp = 1;
    }
    const stamp = this.queryStamp;

    const minCx = Math.floor((x - radius) * this.invCellSize);
    const maxCx = Math.floor((x + radius) * this.invCellSize);
    const minCz = Math.floor((z - radius) * this.invCellSize);
    const maxCz = Math.floor((z + radius) * this.invCellSize);

    for (let cz = minCz; cz <= maxCz; cz++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const bucket = this.cells.get(this.packKey(cx, cz));
        if (!bucket || bucket.length === 0) continue;
        for (let i = 0; i < bucket.length; i++) {
          const id = bucket[i];
          if (id < minId) continue;
          if (this.visitedStamp[id] !== stamp) {
            this.visitedStamp[id] = stamp;
            outIds.push(id);
          }
        }
      }
    }
    return outIds.length;
  }

  public getOccupiedCellCount(): number {
    return this.activeKeys.length;
  }
}

export function createRigidBody(opts: {
  x: number;
  y?: number;
  z: number;
  mass: number;
  radius: number;
  height: number;
  restitution?: number;
  friction?: number;
  buoyancyFactor?: number;
}): RigidBodyState {
  const gy = opts.y ?? getTerrainHeight(opts.x, opts.z);
  const mass = Math.max(0.2, opts.mass);
  return {
    x: opts.x,
    y: gy,
    z: opts.z,
    vx: 0,
    vy: 0,
    vz: 0,
    mass,
    invMass: 1 / mass,
    radius: opts.radius,
    height: opts.height,
    restitution: opts.restitution ?? 0.25,
    friction: opts.friction ?? 1.0,
    buoyancyFactor: opts.buoyancyFactor ?? 1.0,
    grounded: true,
    submergedRatio: 0,
    slopeAngleDeg: 0,
    buoyancyForceY: 0,
    lastImpulseX: 0,
    lastImpulseY: 0,
    lastImpulseZ: 0,
    lastImpulseTimer: 0,
  };
}

export function applyImpulse(
  body: RigidBodyState,
  ix: number,
  iy: number,
  iz: number,
  knockbackScale = 1.0,
): void {
  const sx = ix * knockbackScale;
  const sy = iy * knockbackScale;
  const sz = iz * knockbackScale;
  body.vx += sx * body.invMass;
  body.vy += sy * body.invMass;
  body.vz += sz * body.invMass;
  if (sy * body.invMass > 1.4) {
    body.grounded = false;
  }
  body.lastImpulseX = sx * body.invMass;
  body.lastImpulseY = sy * body.invMass;
  body.lastImpulseZ = sz * body.invMass;
  body.lastImpulseTimer = 0.72;
}

export function stepRigidBody(
  body: RigidBodyState,
  dt: number,
  cfg: PhysicsIkConfig,
  staticColliders: StaticCollider[],
  timeSec: number,
  isBoulder = false,
  dinoIndex = -1,
  onWallCrash?: (evt: WallCrashImpactEvent) => void,
  colliderGrid?: StaticColliderSpatialGrid,
): void {
  if (body.lastImpulseTimer > 0) {
    body.lastImpulseTimer = Math.max(0, body.lastImpulseTimer - dt);
  }
  if (body.wallCrashCooldown && body.wallCrashCooldown > 0) {
    body.wallCrashCooldown = Math.max(0, body.wallCrashCooldown - dt);
  }

  const groundY = isBoulder
    ? getTerrainHeight(body.x, body.z)
    : getWalkableSurfaceHeight(body.x, body.z);
  getTerrainNormal(body.x, body.z, _norm);
  const slopeCos = clamp(_norm.y, 0.2, 1.0);
  body.slopeAngleDeg = (Math.acos(slopeCos) * 180) / Math.PI;

  const baseFloor = isBoulder ? groundY + body.radius * 0.88 : groundY;
  const aboveGround = body.y - baseFloor;

  if (body.isFlying && !isBoulder) {
    // 1A. 3D Aerial Flight Physics: zero downward gravity, smooth vertical altitude control & canopy clearance
    body.grounded = false;
    body.submergedRatio = 0;
    body.buoyancyForceY = 0;

    if (body.targetVerticalY !== undefined) {
      const minFlightY = Math.max(baseFloor + 1.6, WATER_LEVEL + 1.2);
      const maxFlightY = Math.max(baseFloor + 24.0, WATER_LEVEL + 28.0);
      const clampedGoalY = clamp(body.targetVerticalY, minFlightY, maxFlightY);
      const dy = clampedGoalY - body.y;
      body.vy += (dy * 6.5 - body.vy * 4.2) * dt;
    } else {
      body.vy *= Math.exp(-3.6 * dt);
    }

    // Light aerodynamic drag
    const airDamp = Math.exp(-0.42 * dt);
    body.vx *= airDamp;
    body.vz *= airDamp;
  } else {
    // 1B. Standard Gravity
    body.vy -= cfg.gravity * dt;

    // 2. Water Buoyancy & Hydrodynamic Fluid Drag (with 3D Submerge/Dive mode for Aquatic species)
    const waterTop = WATER_LEVEL + 0.14;
    const bodyBottom = isBoulder ? body.y - body.radius : body.y;
    if (bodyBottom < waterTop) {
      const submergedDepth = clamp(waterTop - bodyBottom, 0, body.height);
      const ratio = clamp(submergedDepth / Math.max(0.65, body.height), 0, 1);
      body.submergedRatio = ratio;

      if (body.isAquaticDiving && !isBoulder) {
        // Aquatic 3D Underwater Navigation: counter gravity cleanly & steer to target depth
        body.vy += cfg.gravity * dt; // Neutral buoyancy cancels downward gravity
        if (body.targetVerticalY !== undefined) {
          const minDepthY = baseFloor + 0.25;
          const maxSurfaceY = WATER_LEVEL + 0.12;
          const goalY = clamp(body.targetVerticalY, minDepthY, maxSurfaceY);
          const dy = goalY - body.y;
          body.vy += (dy * 7.2 - body.vy * 4.6) * dt;
        } else {
          body.vy *= Math.exp(-4.0 * dt);
        }
        body.buoyancyForceY = cfg.gravity * body.mass;
      } else {
        // Archimedes lift + subtle wave bob
        const waveBob = Math.sin(timeSec * 2.4 + body.x * 0.25 + body.z * 0.2) * 0.45 * ratio;
        const buoyAcc =
          cfg.gravity * cfg.waterBuoyancy * body.buoyancyFactor * ratio * (isBoulder ? 0.92 : 1.32) +
          waveBob;
        body.vy += buoyAcc * dt;
        body.buoyancyForceY = buoyAcc * body.mass;

        // Vertical hydrodynamic damping so floating settles cleanly
        const vertDamp = Math.exp(-3.8 * ratio * dt);
        body.vy *= vertDamp;
      }

      // Quadratic + linear fluid drag in water (reduced drag for streamlined aquatic divers)
      const hSpeed = Math.hypot(body.vx, body.vz);
      const dragScale = body.isAquaticDiving ? 0.35 : 1.0;
      const dragFactor = Math.exp(
        -(cfg.waterDrag * dragScale * (0.45 + hSpeed * 0.08) * ratio) * dt,
      );
      body.vx *= dragFactor;
      body.vz *= dragFactor;
    } else {
      body.submergedRatio = 0;
      body.buoyancyForceY = 0;
    }

    // 3. Downhill Slope Gravity & Ground Friction
    if (aboveGround <= 0.16 && body.vy <= 0.5 && !(body.isAquaticDiving && body.submergedRatio > 0.35)) {
      body.grounded = true;
      const sinSlopeSq = Math.max(0, 1 - slopeCos * slopeCos);
      if (sinSlopeSq > 0.008) {
        // Tangent downhill vector is horizontal projection of terrain normal (_norm.x, _norm.z)
        const slideMult = isBoulder
          ? cfg.slopeSlideStrength * 1.45
          : cfg.slopeSlideStrength * 0.72;
        body.vx += _norm.x * cfg.gravity * slideMult * dt;
        body.vz += _norm.z * cfg.gravity * slideMult * dt;
      }

      // Hybrid Coulomb kinetic + viscous + static stiction ground friction dampening
      applyGroundFrictionDampening(body, dt, cfg, slopeCos, isBoulder);
    } else {
      body.grounded = false;
      body.brakingIntensity = Math.max(0, (body.brakingIntensity ?? 0) - dt * 4.0);
      body.frictionDecel = 0;
      // Light aerodynamic drag
      const airDamp = Math.exp(-0.35 * dt);
      body.vx *= airDamp;
      body.vz *= airDamp;
    }
  }

  // Clamp extreme speeds to preserve tunneling stability
  const maxHoriz = isBoulder ? 38 : 34;
  const hSpd = Math.hypot(body.vx, body.vz);
  if (hSpd > maxHoriz) {
    const s = maxHoriz / hSpd;
    body.vx *= s;
    body.vz *= s;
  }
  body.vy = clamp(body.vy, -32, 26);

  // 4. Integrate Position
  body.x += body.vx * dt;
  body.y += body.vy * dt;
  body.z += body.vz * dt;

  // 5. Island Boundary Containment
  const maxR = ISLAND_RADIUS - 2.5 - body.radius;
  const distSq = body.x * body.x + body.z * body.z;
  if (distSq > maxR * maxR) {
    const dist = Math.sqrt(distSq);
    const nx = body.x / dist;
    const nz = body.z / dist;
    body.x = nx * maxR;
    body.z = nz * maxR;
    const outDot = body.vx * nx + body.vz * nz;
    if (outDot > 0) {
      const rest = clamp(cfg.restitution * body.restitution, 0, 0.85);
      body.vx -= (1 + rest) * outDot * nx;
      body.vz -= (1 + rest) * outDot * nz;
    }
  }

  // 6. Static World Collider Resolution (trees, rocks, monoliths) + Wuxia Wall-Crash Shatter!
  // Skip low ground obstacles when flying high above the tree canopy (aboveGround > 4.2m)
  const skipGroundColliders = Boolean(body.isFlying && body.y - groundY > 4.2);
  if (!skipGroundColliders) {
    const candidates = colliderGrid
      ? colliderGrid.query(body.x, body.z, body.radius + 3.2)
      : staticColliders;
    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      if (c.disabled) continue;
      const dx = body.x - c.x;
      const dz = body.z - c.z;
      const minDist = body.radius + c.radius;
      const dSq = dx * dx + dz * dz;
      if (dSq < minDist * minDist && dSq > 0.0001) {
        const d = Math.sqrt(dSq);
        const nx = dx / d;
        const nz = dz / d;
        const pen = minDist - d;
        body.x += nx * pen;
        body.z += nz * pen;
        const vn = body.vx * nx + body.vz * nz;
        if (vn < 0) {
          const impactSpeed = -vn;
          const isHighSpeedKnockback =
            !isBoulder &&
            dinoIndex >= 0 &&
            body.lastImpulseTimer > 0.02 &&
            impactSpeed > 5.2 &&
            (!body.wallCrashCooldown || body.wallCrashCooldown <= 0);

          const rest = isBoulder
            ? clamp(cfg.restitution + 0.2, 0.1, 0.82)
            : isHighSpeedKnockback
              ? 0.48
              : 0.08;
          body.vx -= (1 + rest) * vn * nx;
          body.vz -= (1 + rest) * vn * nz;

          if (isHighSpeedKnockback && onWallCrash) {
            body.wallCrashCooldown = 0.55;
            body.vy = Math.max(body.vy, 3.8);
            const damage = Math.round(clamp(impactSpeed * body.mass * 2.2, 18, 120));
            onWallCrash({
              dinoIndex,
              impactSpeed,
              damage,
              x: c.x + nx * c.radius,
              y: body.y + 1.1,
              z: c.z + nz * c.radius,
              normalX: nx,
              normalZ: nz,
              colliderX: c.x,
              colliderZ: c.z,
              colliderRadius: c.radius,
            });
          }
        }
      }
    }
  }

  // 7. Terrain Heightfield & Bridge Deck Floor Contact & Bounce
  const newGroundY = isBoulder
    ? getTerrainHeight(body.x, body.z)
    : getWalkableSurfaceHeight(body.x, body.z);
  const newFloor = isBoulder ? newGroundY + body.radius * 0.88 : newGroundY;
  if (body.y <= newFloor) {
    body.y = newFloor;
    const bounceThreshold = isBoulder ? -2.2 : -6.2;
    if (body.vy < bounceThreshold && !body.isFlying) {
      const rest = clamp(cfg.restitution * body.restitution, 0, 0.78);
      body.vy = -body.vy * rest;
      body.grounded = false;
    } else {
      body.vy = 0;
      body.grounded = !body.isFlying;
    }
  }
}

// ============================================================================
// PROCEDURAL SCULPTED BOULDER GEOMETRY & MATERIALS (SHARED / ZERO-LEAK)
// ============================================================================

const sharedBoulderGeos: THREE.BufferGeometry[] = [];

let boulderMatCache: Record<DynamicBoulder['kind'], THREE.MeshStandardMaterial> | null =
  null;

function getBoulderMaterials(): Record<DynamicBoulder['kind'], THREE.MeshStandardMaterial> {
  if (boulderMatCache) return boulderMatCache;
  const pbrTex = createWorldPropPbrTextures([]);
  boulderMatCache = {
    basalt: new THREE.MeshStandardMaterial({
      color: '#ffffff',
      vertexColors: true,
      map: pbrTex.rockAlbedo,
      normalMap: pbrTex.rockNormal,
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughnessMap: pbrTex.rockRough,
      roughness: 0.94,
      metalness: 0.08,
      flatShading: false,
    }),
    moss_rock: new THREE.MeshStandardMaterial({
      color: '#ffffff',
      vertexColors: true,
      map: pbrTex.rockAlbedo,
      normalMap: pbrTex.rockNormal,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: pbrTex.rockRough,
      roughness: 0.9,
      metalness: 0.04,
      flatShading: false,
    }),
    obsidian: new THREE.MeshStandardMaterial({
      color: '#ffffff',
      vertexColors: true,
      map: pbrTex.rockAlbedo,
      normalMap: pbrTex.rockNormal,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: pbrTex.rockRough,
      roughness: 0.56,
      metalness: 0.24,
      flatShading: false,
    }),
  };
  return boulderMatCache;
}

function getBoulderGeometry(variant: number, kind: DynamicBoulder['kind']): THREE.BufferGeometry {
  if (sharedBoulderGeos.length === 0) {
    sharedBoulderGeos.push(
      createSimplexDynamicBoulderGeometry(1.1, 'basalt'),
      createSimplexDynamicBoulderGeometry(2.7, 'moss_rock'),
      createSimplexDynamicBoulderGeometry(4.3, 'obsidian'),
      createSimplexDynamicBoulderGeometry(6.9, 'basalt'),
    );
  }
  if (kind === 'moss_rock') return sharedBoulderGeos[1];
  if (kind === 'obsidian') return sharedBoulderGeos[2];
  return sharedBoulderGeos[variant % 2 === 0 ? 0 : 3];
}

// ============================================================================
// ARTICULATED 9-PARTICLE VERLET RAGDOLL SOLVER
// ============================================================================

export function createRagdollForRig(
  id: number,
  rig: DinosaurRig,
  scale: number,
  initialVx: number,
  initialVy: number,
  initialVz: number,
  impulseX: number,
  impulseY: number,
  impulseZ: number,
  maxAge: number,
  isStandaloneDummy = false,
): DinoRagdoll {
  rig.root.updateMatrixWorld(true);

  const worldPt = (obj: THREE.Object3D, lx = 0, ly = 0, lz = 0): THREE.Vector3 => {
    const v = new THREE.Vector3(lx, ly, lz);
    v.applyMatrix4(obj.matrixWorld);
    return v;
  };

  const m = rig.ikMetrics;
  const pelvis = worldPt(rig.bodyPivot, 0, 0, -0.15);
  const chest = worldPt(rig.bodyPivot, 0, 0.16, 0.88);
  const head = worldPt(rig.headPivot, 0, 0.25, m.headLength * 0.45);
  const tailMid = worldPt(rig.tailPivot, 0, 0, -m.tailBaseLen * 0.72);
  const tailTip = worldPt(rig.tailTipPivot, 0, 0, -m.tailTipLen * 0.78);
  const footL = worldPt(rig.legKneeL, 0, -m.lowerLegLen * 0.92, 0);
  const footR = worldPt(rig.legKneeR, 0, -m.lowerLegLen * 0.92, 0);
  const frontL = rig.frontLegKneeL
    ? worldPt(rig.frontLegKneeL, 0, -m.lowerLegLen * 0.92, 0)
    : rig.armL
      ? worldPt(rig.armL, 0, -0.35, 0.2)
      : worldPt(rig.bodyPivot, 0.5, -0.2, 0.8);
  const frontR = rig.frontLegKneeR
    ? worldPt(rig.frontLegKneeR, 0, -m.lowerLegLen * 0.92, 0)
    : rig.armR
      ? worldPt(rig.armR, 0, -0.35, 0.2)
      : worldPt(rig.bodyPivot, -0.5, -0.2, 0.8);

  const rawPos = [pelvis, chest, head, tailMid, tailTip, footL, footR, frontL, frontR];
  const radii = [0.62, 0.58, 0.42, 0.34, 0.24, 0.26, 0.26, 0.24, 0.24];
  const invMasses = [0.55, 0.62, 0.95, 1.0, 1.35, 1.1, 1.1, 1.15, 1.15];

  const particles: RagdollParticle[] = rawPos.map((p, idx) => {
    // Give head/chest slightly more torque from hit impulse so ragdoll tumbles dramatically
    const torqueMult = idx === 1 ? 1.25 : idx === 2 ? 1.45 : idx >= 5 ? 0.65 : 1.0;
    const vx = initialVx + impulseX * torqueMult;
    const vy = initialVy + impulseY * (idx <= 2 ? 1.18 : 0.82);
    const vz = initialVz + impulseZ * torqueMult;
    return {
      pos: p.clone(),
      prev: new THREE.Vector3(p.x - vx * FIXED_DT, p.y - vy * FIXED_DT, p.z - vz * FIXED_DT),
      radius: radii[idx] * scale,
      invMass: invMasses[idx],
    };
  });

  const link = (a: number, b: number, stiffness: number): RagdollConstraint => ({
    a,
    b,
    restLen: Math.max(0.28 * scale, particles[a].pos.distanceTo(particles[b].pos)),
    stiffness,
  });

  // Structural skeleton + cross-braces to prevent pancake collapse
  const constraints: RagdollConstraint[] = [
    // Primary spine & tail
    link(0, 1, 1.0),
    link(1, 2, 0.95),
    link(0, 3, 0.95),
    link(3, 4, 0.9),
    // Limbs to torso
    link(0, 5, 0.92),
    link(0, 6, 0.92),
    link(1, 7, 0.88),
    link(1, 8, 0.88),
    // Anatomical structural cross-braces
    link(0, 2, 0.48),
    link(1, 3, 0.52),
    link(5, 6, 0.35),
    link(7, 8, 0.35),
    link(1, 5, 0.25),
    link(1, 6, 0.25),
  ];

  return {
    id,
    rig,
    scale,
    particles,
    constraints,
    age: 0,
    maxAge,
    isStandaloneDummy,
    buoyancyFactor: rig.ikMetrics.buoyancyFactor,
    active: true,
  };
}

function stepRagdoll(
  rd: DinoRagdoll,
  dt: number,
  cfg: PhysicsIkConfig,
  staticColliders: StaticCollider[],
  boulders: DynamicBoulder[],
  colliderGrid?: StaticColliderSpatialGrid,
): void {
  const dtSq = dt * dt;
  const pts = rd.particles;

  // 1. Verlet Integration with gravity, water buoyancy & damping
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const vx = (p.pos.x - p.prev.x) * 0.985;
    const vy = (p.pos.y - p.prev.y) * 0.985;
    const vz = (p.pos.z - p.prev.z) * 0.985;
    p.prev.copy(p.pos);

    let ay = -cfg.gravity;
    if (p.pos.y < WATER_LEVEL + p.radius * 0.5) {
      const sub = clamp((WATER_LEVEL + p.radius * 0.5 - p.pos.y) / Math.max(0.4, p.radius * 2), 0, 1);
      ay += cfg.gravity * cfg.waterBuoyancy * rd.buoyancyFactor * sub * 1.42;
      const wd = clamp(1 - cfg.waterDrag * 0.04 * sub, 0.72, 0.96);
      p.pos.x += vx * wd;
      p.pos.y += vy * wd + ay * dtSq;
      p.pos.z += vz * wd;
    } else {
      p.pos.x += vx;
      p.pos.y += vy + ay * dtSq;
      p.pos.z += vz;
    }
  }

  // 2. Iterative Distance Constraint Solver
  const stiffScale = clamp(cfg.ragdollStiffness, 0.25, 1.0);
  for (let iter = 0; iter < 5; iter++) {
    for (let cIdx = 0; cIdx < rd.constraints.length; cIdx++) {
      const c = rd.constraints[cIdx];
      const pa = pts[c.a];
      const pb = pts[c.b];
      _vA.subVectors(pb.pos, pa.pos);
      const dist = _vA.length();
      if (dist < 0.0001) continue;
      const diff = (dist - c.restLen) / dist;
      const totalInv = pa.invMass + pb.invMass;
      const corr = diff * c.stiffness * stiffScale;
      const shareA = (pa.invMass / totalInv) * corr;
      const shareB = (pb.invMass / totalInv) * corr;
      pa.pos.addScaledVector(_vA, shareA);
      pb.pos.addScaledVector(_vA, -shareB);
    }

    // Terrain & World Bounds inside constraint loop for crisp contact
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const gy = getTerrainHeight(p.pos.x, p.pos.z) + p.radius * 0.85;
      if (p.pos.y < gy) {
        // Apply tangential ground friction
        const dvx = p.pos.x - p.prev.x;
        const dvz = p.pos.z - p.prev.z;
        p.pos.y = gy;
        p.prev.x = p.pos.x - dvx * 0.74;
        p.prev.z = p.pos.z - dvz * 0.74;
        // Slight downhill roll on steep slopes
        getTerrainNormal(p.pos.x, p.pos.z, _norm);
        if (_norm.y < 0.95) {
          p.pos.x += _norm.x * cfg.slopeSlideStrength * 0.015;
          p.pos.z += _norm.z * cfg.slopeSlideStrength * 0.015;
        }
      }
      // Static obstacle pushout (broad-phase accelerated)
      const scList = colliderGrid
        ? colliderGrid.query(p.pos.x, p.pos.z, p.radius + 2.6)
        : staticColliders;
      for (let s = 0; s < scList.length; s++) {
        const sc = scList[s];
        if (sc.disabled) continue;
        const dx = p.pos.x - sc.x;
        const dz = p.pos.z - sc.z;
        const minD = p.radius + sc.radius;
        const dSq = dx * dx + dz * dz;
        if (dSq < minD * minD && dSq > 0.0001) {
          const d = Math.sqrt(dSq);
          const pen = minD - d;
          p.pos.x += (dx / d) * pen;
          p.pos.z += (dz / d) * pen;
        }
      }
      // Dynamic boulder collision with ragdoll
      for (let b = 0; b < boulders.length; b++) {
        const bb = boulders[b].body;
        const dx = p.pos.x - bb.x;
        const dy = p.pos.y - bb.y;
        const dz = p.pos.z - bb.z;
        const minD = p.radius + bb.radius;
        const dSq = dx * dx + dy * dy + dz * dz;
        if (dSq < minD * minD && dSq > 0.0001) {
          const d = Math.sqrt(dSq);
          const pen = minD - d;
          p.pos.x += (dx / d) * pen;
          p.pos.y += (dy / d) * pen;
          p.pos.z += (dz / d) * pen;
        }
      }
    }
  }
}

export function applyRagdollToRig(rd: DinoRagdoll): void {
  const pts = rd.particles;
  const pelvis = pts[0].pos;
  const chest = pts[1].pos;
  const head = pts[2].pos;
  const tailMid = pts[3].pos;
  const tailTip = pts[4].pos;
  const footL = pts[5].pos;
  const footR = pts[6].pos;

  const rig = rd.rig;
  // Position root directly at pelvis and zero bodyPivot offset
  rig.root.position.copy(pelvis);
  rig.root.rotation.set(0, 0, 0);
  rig.bodyPivot.position.set(0, 0, 0);
  rig.bodyPivot.scale.set(1, 1, 1);

  // Build orthonormal torso frame from pelvis -> chest (+Z) and footR -> footL (+X)
  _vA.subVectors(chest, pelvis);
  if (_vA.lengthSq() < 0.0001) _vA.set(0, 0, 1);
  else _vA.normalize();

  _vB.subVectors(footL, footR);
  if (_vB.lengthSq() < 0.0001) _vB.set(1, 0, 0);
  else _vB.normalize();

  // Up = Z x X
  _vC.crossVectors(_vA, _vB);
  if (_vC.lengthSq() < 0.0001) _vC.set(0, 1, 0);
  else _vC.normalize();
  // Re-orthogonalize Right = Y x Z
  _vB.crossVectors(_vC, _vA).normalize();

  _mat4.makeBasis(_vB, _vC, _vA);
  _euler.setFromRotationMatrix(_mat4, 'YXZ');
  rig.bodyPivot.rotation.set(_euler.x, _euler.y, _euler.z);

  // Hide contact shadow high above ground; keep grounded subtly
  const gy = getTerrainHeight(pelvis.x, pelvis.z);
  rig.contactShadow.position.set(0, Math.min(0.05, gy - pelvis.y + 0.05), 0);

  // Local space inverse for head, tail, and legs
  rig.root.updateMatrixWorld(true);
  _mat4.copy(rig.bodyPivot.matrixWorld).invert();

  // Head angle from chest -> head in body local space
  _vA.copy(head).applyMatrix4(_mat4).sub(rig.headPivot.position);
  const headHoriz = Math.max(0.15, Math.hypot(_vA.x, _vA.z));
  rig.headPivot.rotation.set(
    clamp(-Math.atan2(_vA.y, headHoriz), -1.1, 1.1),
    clamp(Math.atan2(_vA.x, Math.max(0.1, _vA.z)), -1.1, 1.1),
    0,
  );
  rig.jawPivot.rotation.x = 0.42;

  // Tail base angle
  _vA.copy(tailMid).applyMatrix4(_mat4).sub(rig.tailPivot.position);
  const tailHoriz = Math.max(0.15, Math.hypot(_vA.x, -_vA.z));
  rig.tailPivot.rotation.set(
    clamp(Math.atan2(_vA.y, tailHoriz), -0.9, 0.9),
    clamp(Math.atan2(-_vA.x, Math.max(0.1, -_vA.z)), -1.1, 1.1),
    0,
  );

  // Tail tip angle
  _vB.copy(tailTip).applyMatrix4(_mat4).sub(_vA.copy(tailMid).applyMatrix4(_mat4));
  const tipHoriz = Math.max(0.15, Math.hypot(_vB.x, -_vB.z));
  rig.tailTipPivot.rotation.set(
    clamp(Math.atan2(_vB.y, tipHoriz) - rig.tailPivot.rotation.x, -0.95, 0.95),
    clamp(Math.atan2(-_vB.x, Math.max(0.1, -_vB.z)) - rig.tailPivot.rotation.y, -1.15, 1.15),
    0,
  );

  // Hind legs limp flop toward foot particles
  const aimLeg = (
    upper: THREE.Group,
    lower: THREE.Group,
    footWorld: THREE.Vector3,
    bendSign: number,
  ) => {
    _vA.copy(footWorld).applyMatrix4(_mat4).sub(upper.position);
    const phi = Math.atan2(_vA.z, Math.max(0.1, -_vA.y));
    const roll = clamp(Math.atan2(_vA.x, Math.max(0.25, -_vA.y)), -0.6, 0.6);
    upper.rotation.set(clamp(-phi, -1.35, 1.35), 0, roll);
    lower.rotation.set(bendSign * 0.58, 0, 0);
  };

  aimLeg(rig.legL, rig.legKneeL, footL, 1);
  aimLeg(rig.legR, rig.legKneeR, footR, 1);
  if (rig.frontLegL && rig.frontLegKneeL && rig.frontLegR && rig.frontLegKneeR) {
    aimLeg(rig.frontLegL, rig.frontLegKneeL, pts[7].pos, -1);
    aimLeg(rig.frontLegR, rig.frontLegKneeR, pts[8].pos, -1);
  }
}

// ============================================================================
// PHYSICS WORLD CONTROLLER (FIXED-TIMESTEP ENGINE)
// ============================================================================

export class PhysicsWorld {
  public boulders: DynamicBoulder[] = [];
  public ragdolls: DinoRagdoll[] = [];
  public stepCount = 0;
  public lastSolverMs = 0;
  public lastDinoPairChecks = 0;
  public lastNaiveDinoPairs = 0;
  public lastOccupiedDinoCells = 0;

  private accumulator = 0;
  private singleStepPending = false;
  private nextId = 1;
  private scene: THREE.Scene;
  private staticColliders: StaticCollider[];
  private colliderGrid = new StaticColliderSpatialGrid(12);
  private dinoGrid = new DynamicEntitySpatialGrid(8);
  private dinoQueryScratch: number[] = [];

  constructor(scene: THREE.Scene, staticColliders: StaticCollider[]) {
    this.scene = scene;
    this.staticColliders = staticColliders;
    this.colliderGrid.sync(staticColliders);
  }

  public setStaticColliders(staticColliders: StaticCollider[]): void {
    this.staticColliders = staticColliders;
    this.colliderGrid.sync(staticColliders);
  }

  public requestSingleStep(): void {
    this.singleStepPending = true;
  }

  public spawnInitialWorldBoulders(): void {
    // Deterministic hilltop & riverbank interactive physics boulders ready to roll or be knocked!
    const seeds: { x: number; z: number; r: number; kind: DynamicBoulder['kind'] }[] = [
      { x: 14, z: 10, r: 0.95, kind: 'basalt' },
      { x: -16, z: 14, r: 1.15, kind: 'moss_rock' },
      { x: 22, z: -18, r: 1.3, kind: 'obsidian' },
      { x: -24, z: -12, r: 0.85, kind: 'basalt' },
      { x: 34, z: 24, r: 1.25, kind: 'moss_rock' },
      { x: -32, z: 28, r: 1.05, kind: 'basalt' },
      { x: 8, z: -26, r: 0.9, kind: 'obsidian' },
      { x: -10, z: 28, r: 1.2, kind: 'moss_rock' },
      { x: 42, z: -8, r: 1.35, kind: 'basalt' },
      { x: -42, z: -22, r: 1.1, kind: 'obsidian' },
      { x: 28, z: 42, r: 1.0, kind: 'moss_rock' },
      { x: -20, z: -40, r: 1.28, kind: 'basalt' },
    ];

    for (let i = 0; i < seeds.length; i++) {
      const s = seeds[i];
      this.spawnBoulder(s.x, getTerrainHeight(s.x, s.z) + s.r * 0.95, s.z, 0, 0, 0, s.r, s.kind, false);
    }
  }

  public spawnBoulder(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    radius = 1.05,
    kind: DynamicBoulder['kind'] = 'basalt',
    isSandbox = true,
    launchedByPlayer = false,
  ): DynamicBoulder {
    // Cap total boulders cleanly by recycling oldest sandbox boulder
    if (this.boulders.length >= MAX_BOULDERS) {
      const idx = this.boulders.findIndex((b) => b.isSandbox);
      const removeIdx = idx >= 0 ? idx : 0;
      const old = this.boulders.splice(removeIdx, 1)[0];
      this.scene.remove(old.mesh);
    }

    const id = this.nextId++;
    const mats = getBoulderMaterials();
    const geo = getBoulderGeometry(id, kind);
    const mesh = new THREE.Mesh(geo, mats[kind]);
    mesh.scale.setScalar(radius);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.position.set(x, y, z);
    this.scene.add(mesh);

    const mass = Math.max(1.2, radius * radius * radius * (kind === 'obsidian' ? 2.4 : 1.75));
    const body = createRigidBody({
      x,
      y,
      z,
      mass,
      radius,
      height: radius * 2,
      restitution: kind === 'obsidian' ? 0.55 : 0.42,
      friction: 0.9,
      buoyancyFactor: kind === 'moss_rock' ? 1.18 : 0.72,
    });
    body.vx = vx;
    body.vy = vy;
    body.vz = vz;
    if (Math.abs(vy) > 0.5) body.grounded = false;

    const boulder: DynamicBoulder = {
      id,
      mesh,
      body,
      kind,
      angularAxis: new THREE.Vector3(1, 0, 0),
      spinSpeed: 0,
      isSandbox,
      hitCooldown: 0,
      launchedByPlayerTimer: launchedByPlayer ? 4.5 : 0,
    };
    this.boulders.push(boulder);
    return boulder;
  }

  public addRagdoll(rd: DinoRagdoll): void {
    this.ragdolls.push(rd);
  }

  public applyRadialImpulse(
    cx: number,
    cy: number,
    cz: number,
    radius: number,
    strength: number,
    upwardLift: number,
    cfg: PhysicsIkConfig,
    bodies: RigidBodyState[],
    markPlayerLaunch = true,
  ): void {
    const rSq = radius * radius;
    const kb = cfg.knockbackScale;

    // Affect supplied entity rigid bodies
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      const dx = b.x - cx;
      const dz = b.z - cz;
      const dSq = dx * dx + dz * dz;
      if (dSq > rSq) continue;
      const d = Math.max(0.2, Math.sqrt(dSq));
      const falloff = 1 - d / radius;
      const mag = strength * falloff;
      applyImpulse(b, (dx / d) * mag, upwardLift * falloff, (dz / d) * mag, kb);
    }

    // Launch nearby boulders!
    for (let i = 0; i < this.boulders.length; i++) {
      const bl = this.boulders[i];
      const b = bl.body;
      const dx = b.x - cx;
      const dy = b.y - cy;
      const dz = b.z - cz;
      const dSq = dx * dx + dy * dy + dz * dz;
      if (dSq > rSq * 1.35) continue;
      const d = Math.max(0.25, Math.sqrt(dSq));
      const falloff = clamp(1 - d / (radius * 1.18), 0.15, 1);
      const mag = strength * 1.35 * falloff;
      applyImpulse(b, (dx / d) * mag, upwardLift * 1.25 * falloff, (dz / d) * mag, kb);
      if (markPlayerLaunch) bl.launchedByPlayerTimer = 5.0;
    }

    // Toss active ragdolls!
    for (let i = 0; i < this.ragdolls.length; i++) {
      const rd = this.ragdolls[i];
      if (!rd.active) continue;
      for (let pIdx = 0; pIdx < rd.particles.length; pIdx++) {
        const p = rd.particles[pIdx];
        const dx = p.pos.x - cx;
        const dz = p.pos.z - cz;
        const dSq = dx * dx + dz * dz;
        if (dSq > rSq) continue;
        const d = Math.max(0.25, Math.sqrt(dSq));
        const falloff = 1 - d / radius;
        const dv = (strength * 0.18 * falloff * kb) * FIXED_DT;
        p.prev.x -= (dx / d) * dv;
        p.prev.y -= (upwardLift * 0.22 * falloff * kb) * FIXED_DT;
        p.prev.z -= (dz / d) * dv;
      }
    }
  }

  public hitBouldersInCone(
    ox: number,
    oz: number,
    dirX: number,
    dirZ: number,
    reach: number,
    minDot: number,
    impulseStrength: number,
    upwardLift: number,
    cfg: PhysicsIkConfig,
  ): number {
    let hitCount = 0;
    const kb = cfg.knockbackScale;
    for (let i = 0; i < this.boulders.length; i++) {
      const bl = this.boulders[i];
      const b = bl.body;
      const dx = b.x - ox;
      const dz = b.z - oz;
      const dist = Math.hypot(dx, dz);
      if (dist > reach + b.radius) continue;
      if (dist > 1.2) {
        const dot = (dx * dirX + dz * dirZ) / dist;
        if (dot < minDot) continue;
      }
      const pushX = dist > 0.25 ? dirX * 0.65 + (dx / dist) * 0.35 : dirX;
      const pushZ = dist > 0.25 ? dirZ * 0.65 + (dz / dist) * 0.35 : dirZ;
      const pLen = Math.hypot(pushX, pushZ) || 1;
      applyImpulse(
        b,
        (pushX / pLen) * impulseStrength,
        upwardLift,
        (pushZ / pLen) * impulseStrength,
        kb,
      );
      bl.launchedByPlayerTimer = 5.0;
      hitCount++;
    }
    return hitCount;
  }

  public clearSandboxObjects(): void {
    for (let i = this.boulders.length - 1; i >= 0; i--) {
      if (this.boulders[i].isSandbox) {
        this.scene.remove(this.boulders[i].mesh);
        this.boulders.splice(i, 1);
      }
    }
    for (let i = this.ragdolls.length - 1; i >= 0; i--) {
      const rd = this.ragdolls[i];
      if (rd.isStandaloneDummy) {
        this.scene.remove(rd.rig.root);
        rd.rig.dispose();
        this.ragdolls.splice(i, 1);
      }
    }
  }

  /**
   * Advances fixed-timestep physics simulation. Returns how many fixed steps ran (0..3).
   */
  public advance(
    frameDt: number,
    timeSec: number,
    cfg: PhysicsIkConfig,
    playerBody: RigidBodyState,
    aiBodies: RigidBodyState[],
    onBoulderHitDino?: (evt: BoulderDinoHitEvent) => void,
    onWaterSplash?: (evt: WaterSplashEvent) => void,
    onWallCrash?: (evt: WallCrashImpactEvent) => void,
  ): number {
    let stepsToRun = 0;
    if (cfg.paused) {
      if (this.singleStepPending) {
        stepsToRun = 1;
        this.singleStepPending = false;
      } else {
        return 0;
      }
    } else {
      const scaledDt = Math.min(0.08, frameDt) * clamp(cfg.timeScale, 0.1, 1.5);
      this.accumulator += scaledDt;
      while (this.accumulator >= FIXED_DT && stepsToRun < MAX_SUBSTEPS) {
        this.accumulator -= FIXED_DT;
        stepsToRun++;
      }
      if (this.accumulator > FIXED_DT * 2) {
        this.accumulator = 0;
      }
    }

    if (stepsToRun === 0) return 0;

    const t0 = performance.now();
    for (let s = 0; s < stepsToRun; s++) {
      this.stepCount++;
      this.stepFixed(
        FIXED_DT,
        timeSec,
        cfg,
        playerBody,
        aiBodies,
        onBoulderHitDino,
        onWaterSplash,
        onWallCrash,
      );
    }
    this.lastSolverMs = performance.now() - t0;
    return stepsToRun;
  }

  private stepFixed(
    dt: number,
    timeSec: number,
    cfg: PhysicsIkConfig,
    playerBody: RigidBodyState,
    aiBodies: RigidBodyState[],
    onBoulderHitDino?: (evt: BoulderDinoHitEvent) => void,
    onWaterSplash?: (evt: WaterSplashEvent) => void,
    onWallCrash?: (evt: WallCrashImpactEvent) => void,
  ): void {
    // Keep static collider spatial hash grid synced with loaded/evicted biome zones
    this.colliderGrid.sync(this.staticColliders);

    // 1. Step Player & AI Rigid Bodies (with water plunge splash & Wuxia wall crash detection)
    const prevPlayerSub = playerBody.submergedRatio;
    const prevPlayerVy = playerBody.vy;
    stepRigidBody(playerBody, dt, cfg, this.staticColliders, timeSec, false, -1, undefined, this.colliderGrid);
    if (
      onWaterSplash &&
      prevPlayerSub < 0.08 &&
      playerBody.submergedRatio >= 0.12 &&
      (prevPlayerVy < -1.5 || Math.hypot(playerBody.vx, playerBody.vz) > 4.0)
    ) {
      onWaterSplash({
        x: playerBody.x,
        z: playerBody.z,
        intensity: clamp(Math.abs(prevPlayerVy) * 0.12 + 0.45, 0.45, 1.35),
        radius: playerBody.radius * 1.4,
      });
    }

    for (let i = 0; i < aiBodies.length; i++) {
      const ab = aiBodies[i];
      const prevSub = ab.submergedRatio;
      const prevVy = ab.vy;
      stepRigidBody(ab, dt, cfg, this.staticColliders, timeSec, false, i, onWallCrash, this.colliderGrid);
      if (
        onWaterSplash &&
        prevSub < 0.08 &&
        ab.submergedRatio >= 0.12 &&
        prevVy < -2.2
      ) {
        onWaterSplash({
          x: ab.x,
          z: ab.z,
          intensity: clamp(Math.abs(prevVy) * 0.1 + 0.35, 0.35, 1.1),
          radius: ab.radius * 1.2,
        });
      }
    }

    // 1b. Dinosaur vs. Dinosaur Rigid-Body Collision & Mass-Weighted Shoving
    const resolveDinoPair = (a: RigidBodyState, b: RigidBodyState) => {
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const minD = (a.radius + b.radius) * 0.88;
      const dSq = dx * dx + dz * dz;
      if (dSq >= minD * minD || dSq < 0.0001) return;
      if (Math.abs(a.y - b.y) > Math.max(a.height, b.height) * 0.85) return;

      const d = Math.sqrt(dSq);
      const nx = dx / d;
      const nz = dz / d;
      const pen = minD - d;
      const totalInv = a.invMass + b.invMass;

      a.x -= nx * pen * (a.invMass / totalInv);
      a.z -= nz * pen * (a.invMass / totalInv);
      b.x += nx * pen * (b.invMass / totalInv);
      b.z += nz * pen * (b.invMass / totalInv);

      const rvx = b.vx - a.vx;
      const rvz = b.vz - a.vz;
      const vn = rvx * nx + rvz * nz;
      if (vn < 0) {
        const rest = 0.12;
        const jImp = (-(1 + rest) * vn) / totalInv;
        a.vx -= jImp * a.invMass * nx;
        a.vz -= jImp * a.invMass * nz;
        b.vx += jImp * b.invMass * nx;
        b.vz += jImp * b.invMass * nz;
      }
    };

    // 1b. Grid-Based Spatial Partitioning Broad-Phase for Dinosaur vs. Dinosaur Collisions
    const totalDinos = 1 + aiBodies.length;
    this.dinoGrid.reset(totalDinos);
    this.dinoGrid.insert(0, playerBody.x, playerBody.z, playerBody.radius);
    for (let i = 0; i < aiBodies.length; i++) {
      const ab = aiBodies[i];
      this.dinoGrid.insert(i + 1, ab.x, ab.z, ab.radius);
    }

    let dinoPairChecks = 0;
    for (let a = 0; a < totalDinos; a++) {
      const bodyA = a === 0 ? playerBody : aiBodies[a - 1];
      const candidateCount = this.dinoGrid.query(
        bodyA.x,
        bodyA.z,
        bodyA.radius,
        this.dinoQueryScratch,
        a + 1,
      );
      for (let k = 0; k < candidateCount; k++) {
        const b = this.dinoQueryScratch[k];
        dinoPairChecks++;
        resolveDinoPair(bodyA, b === 0 ? playerBody : aiBodies[b - 1]);
      }
    }
    this.lastDinoPairChecks = dinoPairChecks;
    this.lastNaiveDinoPairs = (totalDinos * (totalDinos - 1)) / 2;
    this.lastOccupiedDinoCells = this.dinoGrid.getOccupiedCellCount();

    // 2. Step Dynamic Boulders & Roll Quaternions (with water entry splash!)
    for (let i = 0; i < this.boulders.length; i++) {
      const bl = this.boulders[i];
      if (bl.hitCooldown > 0) bl.hitCooldown = Math.max(0, bl.hitCooldown - dt);
      if (bl.launchedByPlayerTimer > 0) {
        bl.launchedByPlayerTimer = Math.max(0, bl.launchedByPlayerTimer - dt);
      }

      const prevSub = bl.body.submergedRatio;
      const prevVy = bl.body.vy;
      stepRigidBody(bl.body, dt, cfg, this.staticColliders, timeSec, true, -1, undefined, this.colliderGrid);

      if (
        onWaterSplash &&
        prevSub < 0.1 &&
        bl.body.submergedRatio >= 0.16 &&
        (prevVy < -1.8 || Math.hypot(bl.body.vx, bl.body.vz) > 3.5)
      ) {
        onWaterSplash({
          x: bl.body.x,
          z: bl.body.z,
          intensity: clamp(Math.abs(prevVy) * 0.14 + 0.55, 0.5, 1.45),
          radius: bl.body.radius * 1.45,
        });
      }

      // Rolling rotation proportional to horizontal velocity / radius
      const hSpd = Math.hypot(bl.body.vx, bl.body.vz);
      if (hSpd > 0.08) {
        _vA.set(bl.body.vx / hSpd, 0, bl.body.vz / hSpd);
        bl.angularAxis.crossVectors(_up, _vA).normalize();
        bl.spinSpeed = hSpd / Math.max(0.35, bl.body.radius);
      } else {
        bl.spinSpeed *= 0.88;
      }
      if (bl.spinSpeed > 0.01) {
        _rollQuat.setFromAxisAngle(bl.angularAxis, bl.spinSpeed * dt);
        bl.mesh.quaternion.premultiply(_rollQuat);
      }
      bl.mesh.position.set(bl.body.x, bl.body.y, bl.body.z);
    }

    // 3. Boulder vs Boulder Elastic Collisions
    for (let i = 0; i < this.boulders.length; i++) {
      const ba = this.boulders[i].body;
      for (let j = i + 1; j < this.boulders.length; j++) {
        const bb = this.boulders[j].body;
        const dx = bb.x - ba.x;
        const dy = bb.y - ba.y;
        const dz = bb.z - ba.z;
        const minD = ba.radius + bb.radius;
        const dSq = dx * dx + dy * dy + dz * dz;
        if (dSq < minD * minD && dSq > 0.0001) {
          const d = Math.sqrt(dSq);
          const nx = dx / d;
          const ny = dy / d;
          const nz = dz / d;
          const pen = minD - d;
          const totalInv = ba.invMass + bb.invMass;
          ba.x -= nx * pen * (ba.invMass / totalInv);
          ba.y -= ny * pen * (ba.invMass / totalInv);
          ba.z -= nz * pen * (ba.invMass / totalInv);
          bb.x += nx * pen * (bb.invMass / totalInv);
          bb.y += ny * pen * (bb.invMass / totalInv);
          bb.z += nz * pen * (bb.invMass / totalInv);

          const rvx = bb.vx - ba.vx;
          const rvy = bb.vy - ba.vy;
          const rvz = bb.vz - ba.vz;
          const vn = rvx * nx + rvy * ny + rvz * nz;
          if (vn < 0) {
            const rest = clamp(cfg.restitution + 0.18, 0.15, 0.85);
            const jImp = (-(1 + rest) * vn) / totalInv;
            ba.vx -= jImp * ba.invMass * nx;
            ba.vy -= jImp * ba.invMass * ny;
            ba.vz -= jImp * ba.invMass * nz;
            bb.vx += jImp * bb.invMass * nx;
            bb.vy += jImp * bb.invMass * ny;
            bb.vz += jImp * bb.invMass * nz;
          }
        }
      }
    }

    // 4. Boulder vs Dinosaur Momentum Transfer & Kinetic Crush Damage
    const resolveBoulderVsDino = (bl: DynamicBoulder, dinoBody: RigidBodyState, dinoIndex: number) => {
      const b = bl.body;
      const dx = dinoBody.x - b.x;
      const dz = dinoBody.z - b.z;
      const minD = b.radius + dinoBody.radius;
      const dSq = dx * dx + dz * dz;
      if (dSq >= minD * minD || dSq < 0.0001) return;
      // Vertical overlap check
      if (b.y - b.radius > dinoBody.y + dinoBody.height || b.y + b.radius < dinoBody.y - 0.5) {
        return;
      }

      const d = Math.sqrt(dSq);
      const nx = dx / d;
      const nz = dz / d;
      const pen = minD - d;
      const totalInv = b.invMass + dinoBody.invMass;

      b.x -= nx * pen * (b.invMass / totalInv);
      b.z -= nz * pen * (b.invMass / totalInv);
      dinoBody.x += nx * pen * (dinoBody.invMass / totalInv);
      dinoBody.z += nz * pen * (dinoBody.invMass / totalInv);

      const rvx = dinoBody.vx - b.vx;
      const rvz = dinoBody.vz - b.vz;
      const vn = rvx * nx + rvz * nz;
      if (vn < 0) {
        const rest = clamp(cfg.restitution + 0.15, 0.15, 0.78);
        const jImp = (-(1 + rest) * vn) / totalInv;
        b.vx -= jImp * b.invMass * nx * 1.15;
        b.vz -= jImp * b.invMass * nz * 1.15;
        dinoBody.vx += jImp * dinoBody.invMass * nx;
        dinoBody.vz += jImp * dinoBody.invMass * nz;

        // If player kicked/pushed boulder, credit player launch timer
        if (dinoIndex === -1 && Math.hypot(dinoBody.vx, dinoBody.vz) > 3.2) {
          bl.launchedByPlayerTimer = 4.5;
        }

        // High-speed boulder crush hit!
        const impactSpeed = -vn;
        if (impactSpeed > 5.4 && bl.hitCooldown <= 0 && dinoIndex >= 0 && onBoulderHitDino) {
          bl.hitCooldown = 0.45;
          const damage = Math.round(clamp(impactSpeed * b.mass * 2.4, 14, 145));
          applyImpulse(dinoBody, nx * impactSpeed * b.mass * 0.75, Math.min(18, impactSpeed * 1.8), nz * impactSpeed * b.mass * 0.75, cfg.knockbackScale);
          onBoulderHitDino({
            boulder: bl,
            dinoIndex,
            impactSpeed,
            damage,
            x: (b.x + dinoBody.x) * 0.5,
            y: dinoBody.y + 1.1,
            z: (b.z + dinoBody.z) * 0.5,
          });
        }
      }
    };

    for (let i = 0; i < this.boulders.length; i++) {
      const bl = this.boulders[i];
      const hitCandidates = this.dinoGrid.query(
        bl.body.x,
        bl.body.z,
        bl.body.radius + 1.25,
        this.dinoQueryScratch,
        0,
      );
      for (let k = 0; k < hitCandidates; k++) {
        const id = this.dinoQueryScratch[k];
        resolveBoulderVsDino(
          bl,
          id === 0 ? playerBody : aiBodies[id - 1],
          id - 1,
        );
      }
    }

    // 5. Step Articulated Verlet Ragdolls
    for (let i = this.ragdolls.length - 1; i >= 0; i--) {
      const rd = this.ragdolls[i];
      if (!rd.active) {
        this.ragdolls.splice(i, 1);
        continue;
      }
      rd.age += dt;
      if (rd.age >= rd.maxAge) {
        rd.active = false;
        if (rd.isStandaloneDummy) {
          this.scene.remove(rd.rig.root);
          rd.rig.dispose();
        }
        this.ragdolls.splice(i, 1);
        continue;
      }
      stepRagdoll(rd, dt, cfg, this.staticColliders, this.boulders, this.colliderGrid);
      applyRagdollToRig(rd);
    }
  }

  public dispose(): void {
    for (let i = 0; i < this.boulders.length; i++) {
      this.scene.remove(this.boulders[i].mesh);
    }
    this.boulders.length = 0;
    for (let i = 0; i < this.ragdolls.length; i++) {
      if (this.ragdolls[i].isStandaloneDummy) {
        this.scene.remove(this.ragdolls[i].rig.root);
        this.ragdolls[i].rig.dispose();
      }
    }
    this.ragdolls.length = 0;
  }
}

// ============================================================================
// 5. DINO SIMULATOR PLAYER MOVEMENT CONTROLS, GRAVITY & SLOPE LOCOMOTION MODULE
// ============================================================================

export interface DinoSimPlayerControlInput {
  /** Horizontal input axis (-1..1, A/D or Left/Right or Virtual Joystick X) */
  moveX: number;
  /** Forward input axis (-1..1, W/S or Up/Down or Virtual Joystick Y) */
  moveZ: number;
  /** Whether player is holding Sprint (Shift or Sprint Toggle) */
  wantsSprint: boolean;
  /** Whether player is holding Space / Jump / Ascend */
  wantsAscendOrJump: boolean;
  /** Whether player is holding C / Ctrl / Descend / Crouch */
  wantsDescend: boolean;
  /** Current camera yaw angle in radians for camera-relative steering */
  cameraYaw: number;
  /** Whether heading rotation is temporarily locked by a directional attack */
  combatTurnLock: boolean;
}

export interface DinoSimLocomotionSpec {
  domain: 'land' | 'sky' | 'aquatic' | 'aqua';
  /** Base walk speed in m/s */
  baseSpeed: number;
  /** Sprint speed multiplier */
  sprintMultiplier: number;
  /** Water swimming speed multiplier */
  swimSpeedMultiplier: number;
  /** Optional base angular turn speed in rad/s (defaults to 4.2) */
  turnSpeed?: number;
  /** Current growth scale factor (0.55 hatchling .. 1.15 elder) */
  scaleFactor: number;
  /** Combined skill/shrine speed multiplier */
  externalSpeedMult: number;
}

export interface DinoSimLocomotionStepResult {
  /** Updated heading angle in radians */
  heading: number;
  /** Resulting horizontal ground/flight speed */
  horizontalSpeed: number;
  /** Distance traveled this step for footstep cadence accumulation */
  stepDistanceDelta: number;
  /** Whether active directional movement steering was applied */
  hasActiveSteering: boolean;
  /** Computed slope grade multiplier (0.58 uphill .. 1.22 downhill) */
  slopeSpeedMultiplier: number;
  /** Effective max movement speed after domain, water, sprint, and slope modifiers */
  effectiveMaxSpeed: number;
}

const _ctrlForward = new THREE.Vector3();
const _ctrlRight = new THREE.Vector3();
const _ctrlMoveDir = new THREE.Vector3();
const _slopeNorm = new THREE.Vector3();

/**
 * Computes the Dino Simulator terrain slope speed modifier along a movement direction.
 * Heavier dinosaurs experience stronger uphill resistance and stronger downhill momentum.
 */
export function computeSlopeGradeModifier(
  x: number,
  z: number,
  dirX: number,
  dirZ: number,
  mass: number,
  isGrounded: boolean,
  inWater: boolean,
  isFlying: boolean,
): number {
  if (!isGrounded || inWater || isFlying) return 1.0;
  getTerrainNormal(x, z, _slopeNorm);
  // Dot product of horizontal movement direction with terrain normal:
  // Positive when moving downhill (normal leans in direction of travel),
  // Negative when climbing uphill (normal leans against direction of travel).
  const slopeDot = dirX * _slopeNorm.x + dirZ * _slopeNorm.z;
  const massFactor = clamp(mass / 4.2, 0.65, 1.55);

  if (slopeDot < -0.04) {
    // Climbing uphill: heavier dinosaurs slow down more on steep inclines
    const uphillPenalty = Math.abs(slopeDot) * 0.72 * massFactor;
    return clamp(1.0 - uphillPenalty, 0.55, 1.0);
  }
  if (slopeDot > 0.05) {
    // Running downhill: momentum boost capped for controllability
    const downhillBoost = slopeDot * 0.34 * Math.sqrt(massFactor);
    return clamp(1.0 + downhillBoost, 1.0, 1.22);
  }
  return 1.0;
}

/**
 * Applies a vertical jump impulse for grounded land dinosaurs when pressing Space,
 * scaled inversely with mass so agile raptors leap higher while heavy apexes do a weighty hop.
 */
export function triggerPlayerJumpImpulse(
  body: RigidBodyState,
  gravityScale = 1.0,
): boolean {
  if (!body.grounded || body.submergedRatio > 0.45 || Boolean(body.isFlying)) {
    return false;
  }
  const safeGravityScale = Number.isFinite(gravityScale) ? gravityScale : 1.0;
  const agilityFactor = clamp(3.6 / Math.max(1.2, body.mass), 0.58, 1.32);
  const jumpVelocity = 9.2 * agilityFactor * Math.sqrt(clamp(safeGravityScale, 0.5, 1.8));
  body.vy = Math.max(body.vy, jumpVelocity);
  body.grounded = false;
  return true;
}

/**
 * Steps player movement controls, mass-dependent turn inertia, uphill/downhill slope dynamics,
 * and 3D domain locomotion (Land walking/sprinting, Sky flight altitude control, Aquatic diving)
 * to replicate the authentic gameplay feel of Dino Simulator.
 */
export function stepPlayerLocomotionControls(
  body: RigidBodyState,
  currentHeading: number,
  input: DinoSimPlayerControlInput,
  spec: DinoSimLocomotionSpec,
  dt: number,
): DinoSimLocomotionStepResult {
  const inWater = body.submergedRatio > 0.32;
  const isFlying = Boolean(body.isFlying) && spec.domain === 'sky';
  const isAquaticDomain = spec.domain === 'aquatic' || spec.domain === 'aqua';

  const inputLen = Math.hypot(input.moveX, input.moveZ);
  const wantsMove = inputLen > 0.04;

  // 1. Compute base domain & sprint speed
  const waterSpeedFactor = inWater
    ? isAquaticDomain
      ? spec.swimSpeedMultiplier * 1.15
      : spec.swimSpeedMultiplier * 0.78
    : isAquaticDomain
      ? 0.74
      : 1.0;

  const flightSpeedFactor = isFlying ? 1.32 : 1.0;
  const sprintFactor = input.wantsSprint && wantsMove ? spec.sprintMultiplier : 1.0;

  let baseMaxSpeed =
    spec.baseSpeed *
    (0.84 + spec.scaleFactor * 0.16) *
    sprintFactor *
    waterSpeedFactor *
    flightSpeedFactor *
    spec.externalSpeedMult;

  let heading = Number.isFinite(currentHeading) ? currentHeading : 0;
  let slopeMult = 1.0;
  let hasActiveSteering = false;

  // 2. Vertical 3D Domain Controls (Sky Flight & Aquatic Swimming / Jump Hop)
  if (spec.domain === 'sky' && isFlying) {
    const climbRate = 11.5 * (input.wantsSprint ? 1.25 : 1.0);
    const targetVy = input.wantsAscendOrJump
      ? climbRate
      : input.wantsDescend
        ? -climbRate * 1.15
        : -0.45; // Gentle natural glide descent
    body.vy = THREE.MathUtils.damp(body.vy, targetVy, 5.5, dt);
  } else if (inWater && isAquaticDomain) {
    const swimVerticalSpeed = 7.8;
    if (input.wantsAscendOrJump && body.y < WATER_LEVEL - 0.15) {
      body.vy = THREE.MathUtils.damp(body.vy, swimVerticalSpeed, 6.0, dt);
    } else if (input.wantsDescend) {
      body.vy = THREE.MathUtils.damp(body.vy, -swimVerticalSpeed, 6.0, dt);
    }
  } else if (
    input.wantsAscendOrJump &&
    body.grounded &&
    !inWater &&
    spec.domain === 'land'
  ) {
    triggerPlayerJumpImpulse(body, 1.0);
  }

  // 3. Horizontal Camera-Relative Steering & Dino Simulator Turn-Rate Inertia
  if (wantsMove) {
    const nx = input.moveX / Math.max(1, inputLen);
    const nz = input.moveZ / Math.max(1, inputLen);
    const throttleMag = clamp(inputLen, 0.2, 1.0);

    _ctrlForward.set(-Math.sin(input.cameraYaw), 0, -Math.cos(input.cameraYaw));
    _ctrlRight.set(Math.cos(input.cameraYaw), 0, -Math.sin(input.cameraYaw));
    _ctrlMoveDir
      .set(0, 0, 0)
      .addScaledVector(_ctrlForward, nz)
      .addScaledVector(_ctrlRight, nx)
      .normalize();

    slopeMult = computeSlopeGradeModifier(
      body.x,
      body.z,
      _ctrlMoveDir.x,
      _ctrlMoveDir.z,
      body.mass,
      body.grounded,
      inWater,
      isFlying,
    );

    const effectiveMaxSpeed = baseMaxSpeed * slopeMult * throttleMag;
    const currentSpeed = Math.hypot(body.vx, body.vz);
    const speedRatio = clamp(currentSpeed / Math.max(1, effectiveMaxSpeed), 0, 1.25);

    // Dino Simulator Turn-Rate Inertia:
    // Heavy apex predators turn wider when sprinting at high momentum,
    // while smaller/agile species pivot quickly.
    const baseTurnSpeed =
      typeof spec.turnSpeed === 'number' && Number.isFinite(spec.turnSpeed)
        ? Math.max(2.4, spec.turnSpeed)
        : 4.2;
    const massInertiaFactor = clamp(3.2 / Math.max(1.2, body.mass), 0.48, 1.35);
    const sprintTurnPenalty = input.wantsSprint ? 1.0 - speedRatio * 0.32 : 1.0;
    const effectiveTurnRate =
      baseTurnSpeed *
      massInertiaFactor *
      sprintTurnPenalty *
      (inWater ? 0.78 : isFlying ? 0.85 : 1.0) *
      2.6;

    const targetHeading = Math.atan2(_ctrlMoveDir.x, _ctrlMoveDir.z);
    let angleDiff = targetHeading - heading;
    while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
    while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;

    if (!input.combatTurnLock) {
      heading += angleDiff * (1 - Math.exp(-effectiveTurnRate * dt));
    }

    // Blend between forward-facing momentum carving and direct directional drift:
    // Heavy dinosaurs propel primarily along their current body heading as they turn,
    // creating authentic weight and turning radius.
    const headingAlignWeight = clamp(0.35 + (body.mass / 8.5) * 0.42, 0.35, 0.78);
    const faceDirX = Math.sin(heading);
    const faceDirZ = Math.cos(heading);

    // Reduce speed slightly during sharp >90 deg turns to simulate weight transfer
    const turnSlowdown = clamp(1.0 - (Math.abs(angleDiff) / Math.PI) * 0.38, 0.62, 1.0);

    const driveDirX = THREE.MathUtils.lerp(_ctrlMoveDir.x, faceDirX, headingAlignWeight);
    const driveDirZ = THREE.MathUtils.lerp(_ctrlMoveDir.z, faceDirZ, headingAlignWeight);
    const driveLen = Math.hypot(driveDirX, driveDirZ) || 1;

    const steerVx = (driveDirX / driveLen) * effectiveMaxSpeed * turnSlowdown;
    const steerVz = (driveDirZ / driveLen) * effectiveMaxSpeed * turnSlowdown;

    // Mass-scaled acceleration response
    const baseAccel = inWater ? 5.6 : isFlying ? 7.4 : 11.2;
    const accelRate = baseAccel * clamp(3.5 / Math.max(1.4, body.mass), 0.62, 1.28);

    body.vx = THREE.MathUtils.damp(body.vx, steerVx, accelRate, dt);
    body.vz = THREE.MathUtils.damp(body.vz, steerVz, accelRate, dt);
    hasActiveSteering = true;
    baseMaxSpeed = effectiveMaxSpeed;
  }

  const horizontalSpeed = Math.hypot(body.vx, body.vz);
  return {
    heading,
    horizontalSpeed,
    stepDistanceDelta: horizontalSpeed * dt,
    hasActiveSteering,
    slopeSpeedMultiplier: slopeMult,
    effectiveMaxSpeed: baseMaxSpeed,
  };
}

