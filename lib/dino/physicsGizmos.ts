import * as THREE from 'three';
import { DinoIkState } from './ikEngine';
import { DinoRagdoll, DynamicBoulder, RigidBodyState } from './physicsEngine';
import { PhysicsIkConfig } from './types';

const MAX_SEGMENTS = 2600;
const MAX_VERTS = MAX_SEGMENTS * 2;

export interface GizmoDinoEntry {
  body: RigidBodyState;
  ik: DinoIkState;
  alive: boolean;
}

export class PhysicsGizmoRenderer {
  private positions: Float32Array;
  private colors: Float32Array;
  private geometry: THREE.BufferGeometry;
  private material: THREE.LineBasicMaterial;
  private lines: THREE.LineSegments;
  private cursor = 0;

  constructor(scene: THREE.Scene) {
    this.positions = new Float32Array(MAX_VERTS * 3);
    this.colors = new Float32Array(MAX_VERTS * 3);
    this.geometry = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(this.positions, 3);
    const colAttr = new THREE.BufferAttribute(this.colors, 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    colAttr.setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute('position', posAttr);
    this.geometry.setAttribute('color', colAttr);
    this.geometry.setDrawRange(0, 0);

    this.material = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      depthTest: false,
      depthWrite: false,
    });

    this.lines = new THREE.LineSegments(this.geometry, this.material);
    this.lines.frustumCulled = false;
    this.lines.renderOrder = 18;
    this.lines.visible = false;
    scene.add(this.lines);
  }

  private pushLine(
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    r: number,
    g: number,
    b: number,
  ): void {
    if (this.cursor + 2 > MAX_VERTS) return;
    const i = this.cursor * 3;
    this.positions[i] = ax;
    this.positions[i + 1] = ay;
    this.positions[i + 2] = az;
    this.positions[i + 3] = bx;
    this.positions[i + 4] = by;
    this.positions[i + 5] = bz;

    this.colors[i] = r;
    this.colors[i + 1] = g;
    this.colors[i + 2] = b;
    this.colors[i + 3] = r;
    this.colors[i + 4] = g;
    this.colors[i + 5] = b;
    this.cursor += 2;
  }

  private pushCross(
    x: number,
    y: number,
    z: number,
    size: number,
    r: number,
    g: number,
    b: number,
  ): void {
    this.pushLine(x - size, y, z, x + size, y, z, r, g, b);
    this.pushLine(x, y - size, z, x, y + size, z, r, g, b);
    this.pushLine(x, y, z - size, x, y, z + size, r, g, b);
  }

  private pushCircleXZ(
    cx: number,
    cy: number,
    cz: number,
    radius: number,
    segments: number,
    r: number,
    g: number,
    b: number,
  ): void {
    const step = (Math.PI * 2) / segments;
    let px = cx + radius;
    let pz = cz;
    for (let i = 1; i <= segments; i++) {
      const ang = i * step;
      const nx = cx + Math.cos(ang) * radius;
      const nz = cz + Math.sin(ang) * radius;
      this.pushLine(px, cy, pz, nx, cy, nz, r, g, b);
      px = nx;
      pz = nz;
    }
  }

  private pushArrow(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    r: number,
    g: number,
    b: number,
  ): void {
    const len = Math.hypot(dx, dy, dz);
    if (len < 0.08) return;
    const tx = ox + dx;
    const ty = oy + dy;
    const tz = oz + dz;
    this.pushLine(ox, oy, oz, tx, ty, tz, r, g, b);

    // Arrowhead barbs
    const inv = 1 / len;
    const ux = dx * inv;
    const uy = dy * inv;
    const uz = dz * inv;
    const headLen = Math.min(0.45, len * 0.28);
    // Orthogonal side vector
    let sx = -uz;
    let sz = ux;
    const sLen = Math.hypot(sx, sz);
    if (sLen < 0.05) {
      sx = 1;
      sz = 0;
    } else {
      sx /= sLen;
      sz /= sLen;
    }
    const bx = tx - ux * headLen;
    const by = ty - uy * headLen;
    const bz = tz - uz * headLen;
    this.pushLine(tx, ty, tz, bx + sx * headLen * 0.45, by, bz + sz * headLen * 0.45, r, g, b);
    this.pushLine(tx, ty, tz, bx - sx * headLen * 0.45, by, bz - sz * headLen * 0.45, r, g, b);
  }

  public update(
    cfg: PhysicsIkConfig,
    player: GizmoDinoEntry,
    aiList: GizmoDinoEntry[],
    boulders: DynamicBoulder[],
    ragdolls: DinoRagdoll[],
  ): void {
    const anyOn =
      cfg.gizmoFootTargets ||
      cfg.gizmoIkChains ||
      cfg.gizmoTailAndLookAt ||
      cfg.gizmoForceVectors ||
      cfg.gizmoColliders;

    if (!anyOn) {
      this.lines.visible = false;
      return;
    }

    this.cursor = 0;
    const px = player.body.x;
    const pz = player.body.z;
    const maxDrawDistSq = 46 * 46;

    const drawDinoEntry = (entry: GizmoDinoEntry, isPlayer: boolean) => {
      if (!entry.alive) return;
      const b = entry.body;
      const ik = entry.ik;
      if (!isPlayer) {
        const dx = b.x - px;
        const dz = b.z - pz;
        if (dx * dx + dz * dz > maxDrawDistSq) return;
      }

      // 1. Foot Targets & Pole Vectors
      if (cfg.gizmoFootTargets) {
        for (let i = 0; i < ik.feet.length; i++) {
          const f = ik.feet[i];
          const t = f.debugTargetWorld;
          // Emerald when grounded, bright gold when mid-swing
          const r = f.grounded ? 0.22 : 0.96;
          const g = f.grounded ? 0.88 : 0.76;
          const bl = f.grounded ? 0.56 : 0.24;
          this.pushCircleXZ(t.x, t.y + 0.05, t.z, 0.28, 10, r, g, bl);
          this.pushCross(t.x, t.y + 0.06, t.z, 0.14, r, g, bl);

          if (f.isStepping) {
            // Predictive Raibert foothold arc: start -> current -> predicted landing goal
            this.pushLine(
              f.stepStartWorld.x,
              f.stepStartWorld.y + 0.05,
              f.stepStartWorld.z,
              t.x,
              t.y + 0.05,
              t.z,
              0.96,
              0.76,
              0.24,
            );
            this.pushLine(
              t.x,
              t.y + 0.05,
              t.z,
              f.stepGoalWorld.x,
              f.stepGoalWorld.y + 0.05,
              f.stepGoalWorld.z,
              0.98,
              0.6,
              0.18,
            );
            this.pushCircleXZ(
              f.stepGoalWorld.x,
              f.stepGoalWorld.y + 0.04,
              f.stepGoalWorld.z,
              0.18,
              8,
              0.98,
              0.6,
              0.18,
            );
          }

          // Pole vector line from knee -> pole
          this.pushLine(
            f.debugKneeWorld.x,
            f.debugKneeWorld.y,
            f.debugKneeWorld.z,
            f.debugPoleWorld.x,
            f.debugPoleWorld.y,
            f.debugPoleWorld.z,
            0.22,
            0.84,
            0.96,
          );
          this.pushCross(
            f.debugPoleWorld.x,
            f.debugPoleWorld.y,
            f.debugPoleWorld.z,
            0.1,
            0.22,
            0.84,
            0.96,
          );
        }
      }

      // 2. 2-Bone IK Solve Chains (Hip -> Knee -> Foot)
      if (cfg.gizmoIkChains) {
        for (let i = 0; i < ik.feet.length; i++) {
          const f = ik.feet[i];
          const h = f.debugHipWorld;
          const k = f.debugKneeWorld;
          const ft = f.debugFootWorld;
          this.pushLine(h.x, h.y, h.z, k.x, k.y, k.z, 0.96, 0.78, 0.34);
          this.pushLine(k.x, k.y, k.z, ft.x, ft.y, ft.z, 0.98, 0.55, 0.22);
          this.pushCross(h.x, h.y, h.z, 0.11, 0.96, 0.78, 0.34);
          this.pushCross(k.x, k.y, k.z, 0.13, 0.98, 0.55, 0.22);
        }
      }

      // 3. FABRIK Tail Chain, Head Look-At Ray & Combat Strike Reach Ray
      if (cfg.gizmoTailAndLookAt) {
        if (ik.tailInitialized) {
          for (let i = 0; i < 3; i++) {
            const na = ik.tailNodes[i];
            const nb = ik.tailNodes[i + 1];
            this.pushLine(na.x, na.y, na.z, nb.x, nb.y, nb.z, 0.92, 0.42, 0.85);
            this.pushCross(nb.x, nb.y, nb.z, 0.12, 0.98, 0.65, 0.92);
          }
        }
        if (ik.lookActive) {
          const o = ik.lookOriginWorld;
          const t = ik.lookTargetWorld;
          this.pushLine(o.x, o.y, o.z, t.x, t.y, t.z, 0.32, 0.86, 0.98);
          this.pushCross(t.x, t.y, t.z, 0.22, 0.32, 0.86, 0.98);
        }
        if (ik.combatReachActive) {
          const o = ik.combatOriginWorld;
          const t = ik.combatTargetWorld;
          this.pushLine(o.x, o.y, o.z, t.x, t.y, t.z, 0.98, 0.26, 0.26);
          this.pushCross(t.x, t.y, t.z, 0.26, 0.98, 0.26, 0.26);
        }
      }

      // 4. Force & Velocity Vectors (Velocity=Emerald, Buoyancy=SkyBlue, Impulse=Crimson)
      if (cfg.gizmoForceVectors) {
        const cy = b.y + b.height * 0.55;
        // Velocity vector
        this.pushArrow(b.x, cy, b.z, b.vx * 0.28, b.vy * 0.22, b.vz * 0.28, 0.25, 0.92, 0.55);
        // Buoyancy lift vector
        if (b.buoyancyForceY > 0.5) {
          const lift = Math.min(3.2, b.buoyancyForceY * 0.032);
          this.pushArrow(b.x, b.y + 0.35, b.z, 0, lift, 0, 0.28, 0.78, 0.98);
        }
        // Recent impulse vector
        if (b.lastImpulseTimer > 0.01) {
          const s = Math.min(1, b.lastImpulseTimer * 1.6) * 0.35;
          this.pushArrow(
            b.x,
            cy + 0.35,
            b.z,
            b.lastImpulseX * s,
            b.lastImpulseY * s,
            b.lastImpulseZ * s,
            0.98,
            0.34,
            0.24,
          );
        }
      }

      // 5. Rigid-Body Collider Wireframes
      if (cfg.gizmoColliders) {
        const colR = isPlayer ? 0.92 : 0.78;
        const colG = isPlayer ? 0.76 : 0.62;
        const colB = isPlayer ? 0.38 : 0.34;
        this.pushCircleXZ(b.x, b.y + 0.08, b.z, b.radius, 14, colR, colG, colB);
        this.pushCircleXZ(b.x, b.y + b.height, b.z, b.radius * 0.82, 12, colR, colG, colB);
        // 4 vertical struts
        this.pushLine(b.x + b.radius, b.y + 0.08, b.z, b.x + b.radius * 0.82, b.y + b.height, b.z, colR, colG, colB);
        this.pushLine(b.x - b.radius, b.y + 0.08, b.z, b.x - b.radius * 0.82, b.y + b.height, b.z, colR, colG, colB);
        this.pushLine(b.x, b.y + 0.08, b.z + b.radius, b.x, b.y + b.height, b.z + b.radius * 0.82, colR, colG, colB);
        this.pushLine(b.x, b.y + 0.08, b.z - b.radius, b.x, b.y + b.height, b.z - b.radius * 0.82, colR, colG, colB);
      }
    };

    drawDinoEntry(player, true);
    for (let i = 0; i < aiList.length; i++) {
      drawDinoEntry(aiList[i], false);
    }

    // Dynamic Boulders: Collider Wireframes + Velocity/Buoyancy Vectors
    if (cfg.gizmoColliders || cfg.gizmoForceVectors) {
      for (let i = 0; i < boulders.length; i++) {
        const b = boulders[i].body;
        const dx = b.x - px;
        const dz = b.z - pz;
        if (dx * dx + dz * dz > maxDrawDistSq * 1.4) continue;
        const spd = Math.hypot(b.vx, b.vy, b.vz);
        if (cfg.gizmoColliders) {
          const fast = spd > 5.4;
          const r = fast ? 0.98 : 0.42;
          const g = fast ? 0.38 : 0.85;
          const bl = fast ? 0.24 : 0.72;
          this.pushCircleXZ(b.x, b.y, b.z, b.radius * 1.04, 12, r, g, bl);
        }
        if (cfg.gizmoForceVectors && spd > 0.25) {
          this.pushArrow(b.x, b.y, b.z, b.vx * 0.26, b.vy * 0.22, b.vz * 0.26, 0.28, 0.95, 0.6);
        }
      }
    }

    // Active Ragdoll Particle Constraint Graphs (shown with IK Chains or Colliders)
    if (cfg.gizmoIkChains || cfg.gizmoColliders) {
      for (let i = 0; i < ragdolls.length; i++) {
        const rd = ragdolls[i];
        if (!rd.active) continue;
        for (let c = 0; c < rd.constraints.length; c++) {
          const con = rd.constraints[c];
          const pa = rd.particles[con.a].pos;
          const pb = rd.particles[con.b].pos;
          this.pushLine(pa.x, pa.y, pa.z, pb.x, pb.y, pb.z, 0.96, 0.46, 0.22);
        }
      }
    }

    this.geometry.setDrawRange(0, this.cursor);
    (this.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    this.lines.visible = this.cursor > 0;
  }

  public dispose(scene: THREE.Scene): void {
    scene.remove(this.lines);
    this.geometry.dispose();
    this.material.dispose();
  }
}
