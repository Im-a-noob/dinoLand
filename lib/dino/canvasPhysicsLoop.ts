/**
 * Core 2D Game Physics Loop & HTML5 Canvas Renderer for Dino Simulator.
 *
 * Architecture highlights:
 * - Fixed-timestep accumulator (1/60s) with alpha render interpolation for smooth motion
 *   across 60Hz, 120Hz, and 144Hz displays without physics drift or spiral of death.
 * - Zero-GC 2D Spatial Hash Grid broad-phase for O(1) environment collision queries.
 * - Iterative narrow-phase collision solver supporting Circle-vs-Circle, Circle-vs-AABB
 *   (with smooth wall/corner sliding and vault clearance), and fluid/foliage trigger zones.
 * - Frustum-culled HiDPI HTML5 2D Canvas renderer with pre-allocated particle pool.
 */

export type CanvasDinoSpeciesId = 'trex' | 'raptor' | 'triceratops' | 'spinosaurus';

export type EnvironmentObjectKind =
  | 'boulder'
  | 'pine_tree'
  | 'cliff_wall'
  | 'fallen_log'
  | 'water_pond'
  | 'fern_cluster';

export type ColliderShape = 'circle' | 'aabb';

export type CanvasInteractionTool =
  | 'move'
  | 'boulder'
  | 'cliff_wall'
  | 'pine_tree'
  | 'fallen_log'
  | 'water_pond';

export interface CanvasSpeciesSpec {
  id: CanvasDinoSpeciesId;
  name: string;
  role: string;
  radius: number;
  mass: number;
  maxSpeed: number;
  sprintMultiplier: number;
  acceleration: number;
  turnRate: number;
  jumpVelocity: number;
  waterSpeedMult: number;
  bodyColor: string;
  accentColor: string;
  bellyColor: string;
  lengthScale: number;
}

export const CANVAS_SPECIES_CATALOG: Record<CanvasDinoSpeciesId, CanvasSpeciesSpec> = {
  trex: {
    id: 'trex',
    name: 'Tyrannosaurus Rex',
    role: 'Heavy Apex Predator',
    radius: 25,
    mass: 6.2,
    maxSpeed: 245,
    sprintMultiplier: 1.48,
    acceleration: 1180,
    turnRate: 7.4,
    jumpVelocity: 330,
    waterSpeedMult: 0.62,
    bodyColor: '#7A462B',
    accentColor: '#D98A3C',
    bellyColor: '#C5AA82',
    lengthScale: 1.18,
  },
  raptor: {
    id: 'raptor',
    name: 'Velociraptor',
    role: 'Agile Pack Hunter',
    radius: 17,
    mass: 2.1,
    maxSpeed: 315,
    sprintMultiplier: 1.56,
    acceleration: 1780,
    turnRate: 13.5,
    jumpVelocity: 455,
    waterSpeedMult: 0.68,
    bodyColor: '#4A5D3F',
    accentColor: '#C8A24A',
    bellyColor: '#B8B08F',
    lengthScale: 0.94,
  },
  triceratops: {
    id: 'triceratops',
    name: 'Triceratops',
    role: 'Armored Charger',
    radius: 27,
    mass: 7.8,
    maxSpeed: 215,
    sprintMultiplier: 1.44,
    acceleration: 960,
    turnRate: 6.2,
    jumpVelocity: 270,
    waterSpeedMult: 0.56,
    bodyColor: '#5B5044',
    accentColor: '#C48A5A',
    bellyColor: '#B5A188',
    lengthScale: 1.08,
  },
  spinosaurus: {
    id: 'spinosaurus',
    name: 'Spinosaurus',
    role: 'Amphibious Titan',
    radius: 24,
    mass: 5.5,
    maxSpeed: 252,
    sprintMultiplier: 1.46,
    acceleration: 1240,
    turnRate: 8.6,
    jumpVelocity: 350,
    waterSpeedMult: 1.24,
    bodyColor: '#37585A',
    accentColor: '#D96A3A',
    bellyColor: '#A9B8AC',
    lengthScale: 1.24,
  },
};

export interface EnvironmentObject {
  id: number;
  kind: EnvironmentObjectKind;
  shape: ColliderShape;
  x: number;
  y: number;
  radius: number;
  halfW: number;
  halfH: number;
  solid: boolean;
  vaultable: boolean;
  restitution: number;
  rotation: number;
  seed: number;
  hitFlash: number;
  rustlePhase: number;
  /** Internal stamp used by SpatialHashGrid2D for zero-allocation deduplication. */
  _queryStamp: number;
}

export type DinoMotionPhase = 'stopped' | 'accelerating' | 'coasting' | 'braking';

export interface DinoBody2D {
  species: CanvasDinoSpeciesId;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  /** Vertical hop height above ground (world units). */
  z: number;
  prevZ: number;
  vz: number;
  heading: number;
  prevHeading: number;
  angularVel: number;
  radius: number;
  mass: number;
  stamina: number;
  stridePhase: number;
  grounded: boolean;
  inWater: boolean;
  sprinting: boolean;
  motionPhase: DinoMotionPhase;
  /** 0..1 intensity of braking/deceleration weight transfer. */
  brakingIntensity: number;
  /** Opposing friction deceleration vector (world units/s^2) for telemetry & debug arrows. */
  frictionAx: number;
  frictionAy: number;
  frictionDecelMag: number;
  collidingCount: number;
  lastContactX: number;
  lastContactY: number;
  lastContactNx: number;
  lastContactNy: number;
  lastContactTimer: number;
}

export interface AiDinoBody2D extends DinoBody2D {
  id: number;
  aiState: 'wander' | 'graze' | 'evade';
  aiTimer: number;
  targetAngle: number;
  desiredSpeedFrac: number;
  hitFlash: number;
}

export interface CanvasPhysicsConfig {
  friction: number;
  /** Static stopping grip multiplier & braking traction (0.6..2.2). */
  staticFriction: number;
  /** Mass inertia weight multiplier governing stopping coast distance (0.4..1.8). */
  inertiaWeight: number;
  restitution: number;
  gravityZ: number;
  waterDrag: number;
  timeScale: number;
  paused: boolean;
  obstacleCount: number;
  aiDinoCount: number;
}

export interface CanvasDebugOptions {
  showColliders: boolean;
  showSpatialGrid: boolean;
  showVectors: boolean;
}

export interface CanvasPhysicsTelemetry {
  fps: number;
  frameMs: number;
  physicsMs: number;
  renderMs: number;
  fixedSteps: number;
  broadPhaseChecks: number;
  narrowPhaseChecks: number;
  activeCollisions: number;
  totalObjects: number;
  visibleObjects: number;
  aiDinoCount: number;
  visibleAiDinos: number;
  gridDinoPairChecks: number;
  naiveDinoPairs: number;
  broadPhaseReductionPct: number;
  occupiedDinoCells: number;
  speedPx: number;
  frictionDecel: number;
  brakingIntensity: number;
  motionPhase: DinoMotionPhase;
  posX: number;
  posY: number;
  altitude: number;
  stamina: number;
  grounded: boolean;
  inWater: boolean;
  species: CanvasDinoSpeciesId;
  paused: boolean;
}

interface Particle2D {
  active: boolean;
  kind: 'dust' | 'spark' | 'ripple' | 'leaf';
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  maxSize: number;
  age: number;
  life: number;
  color: string;
}

const FIXED_DT = 1 / 60;
const MAX_FRAME_DT = 0.05;
const MAX_SUBSTEPS = 4;
const WORLD_WIDTH = 2400;
const WORLD_HEIGHT = 1800;
const GRID_CELL_SIZE = 128;
const SOLVER_ITERATIONS = 2;
const PARTICLE_POOL_SIZE = 160;
const VAULT_CLEARANCE_Z = 15;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

function createPrng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Zero-GC Spatial Hash Grid for O(1) broad-phase environment collision queries.
 */
export class SpatialHashGrid2D {
  public readonly cellSize: number;
  private readonly invCellSize: number;
  private readonly cells = new Map<number, EnvironmentObject[]>();
  private queryStamp = 1;
  public lastQueriedCellKeys: number[] = [];

  constructor(cellSize = GRID_CELL_SIZE) {
    this.cellSize = cellSize;
    this.invCellSize = 1 / cellSize;
  }

  private packKey(cx: number, cy: number): number {
    return ((cx + 4096) << 14) | (cy + 4096);
  }

  public unpackKey(key: number): { cx: number; cy: number } {
    const cx = (key >> 14) - 4096;
    const cy = (key & 0x3fff) - 4096;
    return { cx, cy };
  }

  public clear(): void {
    this.cells.clear();
  }

  public insert(obj: EnvironmentObject): void {
    const extX = obj.shape === 'circle' ? obj.radius : obj.halfW;
    const extY = obj.shape === 'circle' ? obj.radius : obj.halfH;
    const minCx = Math.floor((obj.x - extX) * this.invCellSize);
    const maxCx = Math.floor((obj.x + extX) * this.invCellSize);
    const minCy = Math.floor((obj.y - extY) * this.invCellSize);
    const maxCy = Math.floor((obj.y + extY) * this.invCellSize);

    for (let cy = minCy; cy <= maxCy; cy++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const key = this.packKey(cx, cy);
        let bucket = this.cells.get(key);
        if (!bucket) {
          bucket = [];
          this.cells.set(key, bucket);
        }
        bucket.push(obj);
      }
    }
  }

  public rebuild(objects: EnvironmentObject[]): void {
    this.clear();
    for (let i = 0; i < objects.length; i++) {
      this.insert(objects[i]);
    }
  }

  /**
   * Populates `out` with unique environment objects overlapping the AABB.
   * Uses a monotonic stamp to avoid allocating a Set per query.
   */
  public queryAABB(
    minX: number,
    minY: number,
    maxX: number,
    maxY: number,
    out: EnvironmentObject[],
    recordCells = false,
  ): number {
    out.length = 0;
    if (recordCells) {
      this.lastQueriedCellKeys.length = 0;
    }
    this.queryStamp = (this.queryStamp + 1) | 0;
    if (this.queryStamp === 0) this.queryStamp = 1;
    const stamp = this.queryStamp;

    const minCx = Math.floor(minX * this.invCellSize);
    const maxCx = Math.floor(maxX * this.invCellSize);
    const minCy = Math.floor(minY * this.invCellSize);
    const maxCy = Math.floor(maxY * this.invCellSize);

    let checks = 0;
    for (let cy = minCy; cy <= maxCy; cy++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const key = this.packKey(cx, cy);
        if (recordCells) {
          this.lastQueriedCellKeys.push(key);
        }
        const bucket = this.cells.get(key);
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const obj = bucket[i];
          checks++;
          if (obj._queryStamp !== stamp) {
            obj._queryStamp = stamp;
            out.push(obj);
          }
        }
      }
    }
    return checks;
  }

  public getPopulatedCellKeys(): IterableIterator<number> {
    return this.cells.keys();
  }
}

/**
 * Zero-GC Dynamic Uniform Spatial Grid for O(N) broad-phase collision detection
 * and frustum culling across multiple moving AI-controlled dinosaurs.
 * Pools cell arrays across frames so rebuilding every 60 Hz step allocates nothing.
 */
export class DynamicDinoSpatialGrid2D {
  public readonly cellSize: number;
  private readonly invCellSize: number;
  private readonly cells = new Map<number, number[]>();
  private readonly activeKeys: number[] = [];
  private visitedStamp = new Uint32Array(128);
  private queryStamp = 1;

  constructor(cellSize = GRID_CELL_SIZE) {
    this.cellSize = cellSize;
    this.invCellSize = 1 / cellSize;
  }

  private packKey(cx: number, cy: number): number {
    return ((cx + 4096) << 14) | ((cy + 4096) & 0x3fff);
  }

  public unpackKey(key: number): { cx: number; cy: number } {
    const cx = (key >> 14) - 4096;
    const cy = (key & 0x3fff) - 4096;
    return { cx, cy };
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

  public insert(id: number, x: number, y: number, radius: number): void {
    const minCx = Math.floor((x - radius) * this.invCellSize);
    const maxCx = Math.floor((x + radius) * this.invCellSize);
    const minCy = Math.floor((y - radius) * this.invCellSize);
    const maxCy = Math.floor((y + radius) * this.invCellSize);

    for (let cy = minCy; cy <= maxCy; cy++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const key = this.packKey(cx, cy);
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

  public queryAABB(
    minX: number,
    minY: number,
    maxX: number,
    maxY: number,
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

    const minCx = Math.floor(minX * this.invCellSize);
    const maxCx = Math.floor(maxX * this.invCellSize);
    const minCy = Math.floor(minY * this.invCellSize);
    const maxCy = Math.floor(maxY * this.invCellSize);

    for (let cy = minCy; cy <= maxCy; cy++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const bucket = this.cells.get(this.packKey(cx, cy));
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

  public getActiveCellKeys(): number[] {
    return this.activeKeys;
  }

  public getCellOccupancy(key: number): number {
    const bucket = this.cells.get(key);
    return bucket ? bucket.length : 0;
  }
}

const AI_SPECIES_ROTATION: CanvasDinoSpeciesId[] = [
  'raptor',
  'triceratops',
  'trex',
  'spinosaurus',
];

export class DinoCanvasPhysicsEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private onTelemetry?: (telemetry: CanvasPhysicsTelemetry) => void;

  public config: CanvasPhysicsConfig = {
    friction: 7.4,
    staticFriction: 1.35,
    inertiaWeight: 1.0,
    restitution: 0.28,
    gravityZ: 1120,
    waterDrag: 3.4,
    timeScale: 1.0,
    paused: false,
    obstacleCount: 95,
    aiDinoCount: 18,
  };

  public debug: CanvasDebugOptions = {
    showColliders: true,
    showSpatialGrid: true,
    showVectors: true,
  };

  public tool: CanvasInteractionTool = 'move';
  public dino: DinoBody2D;
  public aiDinos: AiDinoBody2D[] = [];
  public objects: EnvironmentObject[] = [];
  public grid = new SpatialHashGrid2D(GRID_CELL_SIZE);
  public dinoGrid = new DynamicDinoSpatialGrid2D(GRID_CELL_SIZE);

  // Camera state (world space center)
  private camX = WORLD_WIDTH * 0.5;
  private camY = WORLD_HEIGHT * 0.5;
  private camShake = 0;
  private viewW = 960;
  private viewH = 600;
  private dpr = 1;

  // Input state
  private keys = new Set<string>();
  private virtualX = 0;
  private virtualY = 0;
  private virtualSprint = false;
  private moveGoal: { x: number; y: number } | null = null;

  // Loop & timing state
  private rafId = 0;
  private running = false;
  private disposed = false;
  private lastTimestamp = 0;
  private accumulator = 0;
  private simTime = 0;
  private fixedStepsTotal = 0;
  private singleStepPending = false;
  private nextObjId = 1;
  private stepDustAccum = 0;

  // Reusable zero-GC scratch arrays & particle pool
  private queryScratch: EnvironmentObject[] = [];
  private visibleScratch: EnvironmentObject[] = [];
  private dinoQueryScratch: number[] = [];
  private visibleAiIds: number[] = [];
  private activeContactSegs: number[] = [];
  private particles: Particle2D[] = [];
  private particleCursor = 0;

  // Performance telemetry rolling window
  private fpsAccum = 0;
  private fpsFrames = 0;
  private currentFps = 60;
  private lastFrameMs = 16.6;
  private lastPhysicsMs = 0.2;
  private lastRenderMs = 1.4;
  private lastBroadChecks = 0;
  private lastNarrowChecks = 0;
  private lastVisibleObjects = 0;
  private lastVisibleAiDinos = 0;
  private lastGridDinoPairChecks = 0;
  private lastNaiveDinoPairs = 0;
  private lastOccupiedDinoCells = 0;
  private lastTelemetryEmit = 0;

  // Bound event listeners
  private resizeObserver: ResizeObserver | null = null;

  constructor(
    canvas: HTMLCanvasElement,
    initialSpecies: CanvasDinoSpeciesId = 'trex',
    onTelemetry?: (telemetry: CanvasPhysicsTelemetry) => void,
  ) {
    this.canvas = canvas;
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) {
      throw new Error('HTML5 Canvas 2D context is unavailable.');
    }
    this.ctx = context;
    this.onTelemetry = onTelemetry;

    // Pre-allocate particle pool (zero GC during runtime)
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      this.particles.push({
        active: false,
        kind: 'dust',
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        size: 3,
        maxSize: 10,
        age: 0,
        life: 0.4,
        color: '#C7AE85',
      });
    }

    this.dino = this.createDinoBody(initialSpecies);
    this.generateEnvironment(this.config.obstacleCount);
    this.spawnAiDinosaurs(this.config.aiDinoCount);
    this.handleResize();
    this.attachListeners();
  }

  private createDinoBody(species: CanvasDinoSpeciesId): DinoBody2D {
    const spec = CANVAS_SPECIES_CATALOG[species];
    const startX = WORLD_WIDTH * 0.5;
    const startY = WORLD_HEIGHT * 0.5;
    return {
      species,
      x: startX,
      y: startY,
      prevX: startX,
      prevY: startY,
      vx: 0,
      vy: 0,
      z: 0,
      prevZ: 0,
      vz: 0,
      heading: -Math.PI * 0.25,
      prevHeading: -Math.PI * 0.25,
      angularVel: 0,
      radius: spec.radius,
      mass: spec.mass,
      stamina: 100,
      stridePhase: 0,
      grounded: true,
      inWater: false,
      sprinting: false,
      motionPhase: 'stopped',
      brakingIntensity: 0,
      frictionAx: 0,
      frictionAy: 0,
      frictionDecelMag: 0,
      collidingCount: 0,
      lastContactX: startX,
      lastContactY: startY,
      lastContactNx: 0,
      lastContactNy: -1,
      lastContactTimer: 0,
    };
  }

  public generateEnvironment(targetCount: number, seed = 4207): void {
    this.objects.length = 0;
    this.nextObjId = 1;
    const rand = createPrng(seed);
    const cx = WORLD_WIDTH * 0.5;
    const cy = WORLD_HEIGHT * 0.5;

    // 1. Hand-crafted central showcase landmarks right around spawn so collisions
    //    are immediately testable within 1 second of moving.
    this.pushObject({
      kind: 'water_pond',
      shape: 'circle',
      x: cx + 230,
      y: cy + 125,
      radius: 118,
      halfW: 118,
      halfH: 118,
      solid: false,
      vaultable: false,
      restitution: 0,
      rotation: 0,
      seed: 11,
    });
    this.pushObject({
      kind: 'cliff_wall',
      shape: 'aabb',
      x: cx - 195,
      y: cy - 110,
      radius: 0,
      halfW: 78,
      halfH: 26,
      solid: true,
      vaultable: false,
      restitution: 0.32,
      rotation: 0,
      seed: 19,
    });
    this.pushObject({
      kind: 'fallen_log',
      shape: 'aabb',
      x: cx + 15,
      y: cy - 155,
      radius: 0,
      halfW: 66,
      halfH: 14,
      solid: true,
      vaultable: true,
      restitution: 0.2,
      rotation: 0,
      seed: 23,
    });
    this.pushObject({
      kind: 'boulder',
      shape: 'circle',
      x: cx - 125,
      y: cy + 135,
      radius: 34,
      halfW: 34,
      halfH: 34,
      solid: true,
      vaultable: false,
      restitution: 0.42,
      rotation: 0.4,
      seed: 31,
    });
    this.pushObject({
      kind: 'pine_tree',
      shape: 'circle',
      x: cx + 140,
      y: cy - 115,
      radius: 26,
      halfW: 26,
      halfH: 26,
      solid: true,
      vaultable: false,
      restitution: 0.18,
      rotation: 0,
      seed: 37,
    });

    // 2. Additional scenic water lagoons
    const extraPonds = [
      { x: 460, y: 460, r: 135 },
      { x: WORLD_WIDTH - 480, y: 520, r: 120 },
      { x: 560, y: WORLD_HEIGHT - 440, r: 112 },
      { x: WORLD_WIDTH - 520, y: WORLD_HEIGHT - 410, r: 144 },
    ];
    for (let i = 0; i < extraPonds.length; i++) {
      const p = extraPonds[i];
      this.pushObject({
        kind: 'water_pond',
        shape: 'circle',
        x: p.x,
        y: p.y,
        radius: p.r,
        halfW: p.r,
        halfH: p.r,
        solid: false,
        vaultable: false,
        restitution: 0,
        rotation: 0,
        seed: 50 + i * 7,
      });
    }

    // 3. Procedurally scatter boulders, pine trees, basalt cliff walls, vaultable logs & fern clusters
    const safeSpawnRadius = 115;
    let attempts = 0;
    const maxAttempts = targetCount * 12;

    while (this.objects.length < targetCount && attempts < maxAttempts) {
      attempts++;
      const x = 110 + rand() * (WORLD_WIDTH - 220);
      const y = 110 + rand() * (WORLD_HEIGHT - 220);

      // Keep spawn clearing open
      if (Math.hypot(x - cx, y - cy) < safeSpawnRadius) continue;

      const roll = rand();
      let kind: EnvironmentObjectKind;
      let shape: ColliderShape;
      let radius = 26;
      let halfW = 26;
      let halfH = 26;
      let solid = true;
      let vaultable = false;
      let restitution = 0.28;

      if (roll < 0.34) {
        kind = 'pine_tree';
        shape = 'circle';
        radius = 18 + rand() * 14;
        halfW = radius;
        halfH = radius;
        restitution = 0.16;
      } else if (roll < 0.62) {
        kind = 'boulder';
        shape = 'circle';
        radius = 22 + rand() * 24;
        halfW = radius;
        halfH = radius;
        restitution = 0.42;
      } else if (roll < 0.77) {
        kind = 'cliff_wall';
        shape = 'aabb';
        const horizontal = rand() > 0.45;
        halfW = horizontal ? 46 + rand() * 44 : 18 + rand() * 14;
        halfH = horizontal ? 18 + rand() * 14 : 46 + rand() * 44;
        radius = Math.hypot(halfW, halfH);
        restitution = 0.3;
      } else if (roll < 0.87) {
        kind = 'fallen_log';
        shape = 'aabb';
        const horizontal = rand() > 0.5;
        halfW = horizontal ? 44 + rand() * 28 : 11 + rand() * 4;
        halfH = horizontal ? 11 + rand() * 4 : 44 + rand() * 28;
        radius = Math.hypot(halfW, halfH);
        vaultable = true;
        restitution = 0.2;
      } else {
        kind = 'fern_cluster';
        shape = 'circle';
        radius = 24 + rand() * 16;
        halfW = radius;
        halfH = radius;
        solid = false;
        restitution = 0;
      }

      // Avoid heavy overlap with existing solid objects (or placing trees deep inside water)
      let blocked = false;
      const minGap = solid ? 22 : 8;
      for (let i = 0; i < this.objects.length; i++) {
        const other = this.objects[i];
        if (!other.solid && other.kind !== 'water_pond') continue;
        if (other.kind === 'water_pond' && kind === 'fern_cluster') continue;
        const padX = (shape === 'circle' ? radius : halfW) + (other.shape === 'circle' ? other.radius : other.halfW) + minGap;
        const padY = (shape === 'circle' ? radius : halfH) + (other.shape === 'circle' ? other.radius : other.halfH) + minGap;
        if (Math.abs(x - other.x) < padX && Math.abs(y - other.y) < padY) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;

      this.pushObject({
        kind,
        shape,
        x,
        y,
        radius,
        halfW,
        halfH,
        solid,
        vaultable,
        restitution,
        rotation: rand() * Math.PI * 2,
        seed: Math.floor(rand() * 10000),
      });
    }

    this.grid.rebuild(this.objects);
  }

  public spawnAiDinosaurs(count: number, seed = 8821): void {
    this.aiDinos.length = 0;
    const target = clamp(Math.round(count), 0, 120);
    const rand = createPrng(seed + target * 31);
    const cx = WORLD_WIDTH * 0.5;
    const cy = WORLD_HEIGHT * 0.5;

    for (let i = 0; i < target; i++) {
      const species = AI_SPECIES_ROTATION[i % AI_SPECIES_ROTATION.length];
      const spec = CANVAS_SPECIES_CATALOG[species];

      // Place the first few AI dinosaurs around the central clearing so herds and
      // spatial-grid collisions are immediately visible on screen, then distribute the rest.
      const nearClearing = i < Math.min(6, target);
      let x = cx + 180;
      let y = cy + 120;
      let placed = false;

      for (let attempt = 0; attempt < 36; attempt++) {
        if (nearClearing) {
          const ang = (Math.PI * 2 * i) / Math.max(1, Math.min(6, target)) + (rand() - 0.5) * 0.55;
          const dist = 120 + rand() * 210;
          x = clamp(cx + Math.cos(ang) * dist, 96, WORLD_WIDTH - 96);
          y = clamp(cy + Math.sin(ang) * dist, 96, WORLD_HEIGHT - 96);
        } else {
          x = 96 + rand() * (WORLD_WIDTH - 192);
          y = 96 + rand() * (WORLD_HEIGHT - 192);
        }

        if (Math.hypot(x - this.dino.x, y - this.dino.y) < spec.radius + this.dino.radius + 45) {
          continue;
        }

        // Verify clear of solid environment colliders via SpatialHashGrid2D
        this.grid.queryAABB(
          x - spec.radius - 14,
          y - spec.radius - 14,
          x + spec.radius + 14,
          y + spec.radius + 14,
          this.queryScratch,
          false,
        );
        let blocked = false;
        for (let o = 0; o < this.queryScratch.length; o++) {
          const obj = this.queryScratch[o];
          if (!obj.solid) continue;
          const extX = obj.shape === 'circle' ? obj.radius : obj.halfW;
          const extY = obj.shape === 'circle' ? obj.radius : obj.halfH;
          if (Math.abs(x - obj.x) < extX + spec.radius + 10 && Math.abs(y - obj.y) < extY + spec.radius + 10) {
            blocked = true;
            break;
          }
        }
        if (blocked) continue;

        for (let prev = 0; prev < this.aiDinos.length; prev++) {
          const other = this.aiDinos[prev];
          if (Math.hypot(x - other.x, y - other.y) < spec.radius + other.radius + 12) {
            blocked = true;
            break;
          }
        }
        if (!blocked) {
          placed = true;
          break;
        }
      }

      if (!placed) {
        x = clamp(cx + (rand() - 0.5) * 1400, 96, WORLD_WIDTH - 96);
        y = clamp(cy + (rand() - 0.5) * 1000, 96, WORLD_HEIGHT - 96);
      }

      const startHeading = rand() * Math.PI * 2;
      const body = this.createDinoBody(species);
      body.x = x;
      body.y = y;
      body.prevX = x;
      body.prevY = y;
      body.heading = startHeading;
      body.prevHeading = startHeading;

      this.aiDinos.push({
        ...body,
        id: i + 1,
        aiState: rand() < 0.72 ? 'wander' : 'graze',
        aiTimer: 0.9 + rand() * 3.1,
        targetAngle: startHeading,
        desiredSpeedFrac: 0.45 + rand() * 0.42,
        hitFlash: 0,
      });
    }

    this.rebuildDinoSpatialGrid();
  }

  private rebuildDinoSpatialGrid(): void {
    const totalDinos = 1 + this.aiDinos.length;
    this.dinoGrid.reset(totalDinos);
    this.dinoGrid.insert(0, this.dino.x, this.dino.y, this.dino.radius);
    for (let i = 0; i < this.aiDinos.length; i++) {
      const ai = this.aiDinos[i];
      this.dinoGrid.insert(i + 1, ai.x, ai.y, ai.radius);
    }
    this.lastOccupiedDinoCells = this.dinoGrid.getActiveCellKeys().length;
    this.lastNaiveDinoPairs = (totalDinos * (totalDinos - 1)) / 2;
  }

  private pushObject(
    spec: Omit<EnvironmentObject, 'id' | 'hitFlash' | 'rustlePhase' | '_queryStamp'>,
  ): EnvironmentObject {
    const obj: EnvironmentObject = {
      ...spec,
      id: this.nextObjId++,
      hitFlash: 0,
      rustlePhase: 0,
      _queryStamp: 0,
    };
    this.objects.push(obj);
    return obj;
  }

  public spawnObjectAtWorld(
    x: number,
    y: number,
    kind: Exclude<CanvasInteractionTool, 'move'>,
  ): void {
    const wx = clamp(x, 64, WORLD_WIDTH - 64);
    const wy = clamp(y, 64, WORLD_HEIGHT - 64);
    const seed = (this.nextObjId * 73) % 9973;

    let obj: EnvironmentObject;
    if (kind === 'boulder') {
      obj = this.pushObject({
        kind: 'boulder',
        shape: 'circle',
        x: wx,
        y: wy,
        radius: 30,
        halfW: 30,
        halfH: 30,
        solid: true,
        vaultable: false,
        restitution: 0.44,
        rotation: (seed % 628) / 100,
        seed,
      });
    } else if (kind === 'pine_tree') {
      obj = this.pushObject({
        kind: 'pine_tree',
        shape: 'circle',
        x: wx,
        y: wy,
        radius: 24,
        halfW: 24,
        halfH: 24,
        solid: true,
        vaultable: false,
        restitution: 0.18,
        rotation: 0,
        seed,
      });
    } else if (kind === 'cliff_wall') {
      obj = this.pushObject({
        kind: 'cliff_wall',
        shape: 'aabb',
        x: wx,
        y: wy,
        radius: 0,
        halfW: 64,
        halfH: 22,
        solid: true,
        vaultable: false,
        restitution: 0.32,
        rotation: 0,
        seed,
      });
    } else if (kind === 'fallen_log') {
      obj = this.pushObject({
        kind: 'fallen_log',
        shape: 'aabb',
        x: wx,
        y: wy,
        radius: 0,
        halfW: 56,
        halfH: 13,
        solid: true,
        vaultable: true,
        restitution: 0.22,
        rotation: 0,
        seed,
      });
    } else {
      obj = this.pushObject({
        kind: 'water_pond',
        shape: 'circle',
        x: wx,
        y: wy,
        radius: 96,
        halfW: 96,
        halfH: 96,
        solid: false,
        vaultable: false,
        restitution: 0,
        rotation: 0,
        seed,
      });
    }

    obj.hitFlash = 0.85;
    this.grid.insert(obj);
    this.spawnBurst(wx, wy, kind === 'water_pond' ? 'ripple' : 'dust', 7);
    this.emitTelemetryNow();
  }

  public setSpecies(species: CanvasDinoSpeciesId): void {
    const spec = CANVAS_SPECIES_CATALOG[species];
    this.dino.species = species;
    this.dino.radius = spec.radius;
    this.dino.mass = spec.mass;
    this.emitTelemetryNow();
  }

  public setConfig(patch: Partial<CanvasPhysicsConfig>): void {
    const prevCount = this.config.obstacleCount;
    const prevAiCount = this.config.aiDinoCount;
    this.config = { ...this.config, ...patch };
    if (
      patch.obstacleCount !== undefined &&
      patch.obstacleCount !== prevCount
    ) {
      this.generateEnvironment(patch.obstacleCount);
      this.dino.x = WORLD_WIDTH * 0.5;
      this.dino.y = WORLD_HEIGHT * 0.5;
      this.dino.prevX = this.dino.x;
      this.dino.prevY = this.dino.y;
      this.dino.vx = 0;
      this.dino.vy = 0;
      this.spawnAiDinosaurs(this.config.aiDinoCount);
    } else if (
      patch.aiDinoCount !== undefined &&
      patch.aiDinoCount !== prevAiCount
    ) {
      this.spawnAiDinosaurs(patch.aiDinoCount);
    }
    this.emitTelemetryNow();
  }

  public setDebugOptions(patch: Partial<CanvasDebugOptions>): void {
    this.debug = { ...this.debug, ...patch };
  }

  public setTool(tool: CanvasInteractionTool): void {
    this.tool = tool;
    if (tool !== 'move') {
      this.moveGoal = null;
    }
  }

  public stepOnce(): void {
    this.config.paused = true;
    this.singleStepPending = true;
    this.emitTelemetryNow();
  }

  public resetArena(): void {
    const species = this.dino.species;
    this.dino = this.createDinoBody(species);
    this.camX = this.dino.x;
    this.camY = this.dino.y;
    this.camShake = 0;
    this.moveGoal = null;
    this.generateEnvironment(this.config.obstacleCount);
    this.spawnAiDinosaurs(this.config.aiDinoCount);
    this.emitTelemetryNow();
  }

  public setVirtualInput(x: number, y: number, sprinting: boolean): void {
    this.virtualX = clamp(x, -1, 1);
    this.virtualY = clamp(y, -1, 1);
    this.virtualSprint = sprinting;
    if (Math.hypot(x, y) > 0.1) {
      this.moveGoal = null;
    }
  }

  public triggerJump(): void {
    const d = this.dino;
    if (!d.grounded) return;
    const spec = CANVAS_SPECIES_CATALOG[d.species];
    const jumpScale = d.inWater ? 0.72 : 1.0;
    d.vz = spec.jumpVelocity * jumpScale;
    d.grounded = false;
    this.spawnBurst(d.x, d.y, d.inWater ? 'ripple' : 'dust', 8);
  }

  public start(): void {
    if (this.running || this.disposed) return;
    this.running = true;
    this.lastTimestamp = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  public stop(): void {
    this.running = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.stop();
    this.detachListeners();
  }

  private attachListeners(): void {
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleWindowBlur);
    this.canvas.addEventListener('pointerdown', this.handleCanvasPointerDown);

    if (typeof ResizeObserver !== 'undefined' && this.canvas.parentElement) {
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(this.canvas.parentElement);
    } else {
      window.addEventListener('resize', this.handleResize);
    }
  }

  private detachListeners(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);
    this.canvas.removeEventListener('pointerdown', this.handleCanvasPointerDown);

    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    } else {
      window.removeEventListener('resize', this.handleResize);
    }
  }

  private handleResize = (): void => {
    const parent = this.canvas.parentElement;
    const rect = parent
      ? parent.getBoundingClientRect()
      : this.canvas.getBoundingClientRect();
    const w = Math.max(320, Math.floor(rect.width));
    const h = Math.max(240, Math.floor(rect.height));
    const dpr = Math.min(2, window.devicePixelRatio || 1);

    this.viewW = w;
    this.viewH = h;
    this.dpr = dpr;

    const targetW = Math.floor(w * dpr);
    const targetH = Math.floor(h * dpr);
    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (
      document.activeElement &&
      ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)
    ) {
      return;
    }
    const code = e.code;
    if (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space'
    ) {
      e.preventDefault();
    }
    this.keys.add(code);
    if (
      code === 'KeyW' ||
      code === 'KeyA' ||
      code === 'KeyS' ||
      code === 'KeyD' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight'
    ) {
      this.moveGoal = null;
    }
    if (code === 'Space') {
      this.triggerJump();
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handleWindowBlur = (): void => {
    this.keys.clear();
    this.virtualX = 0;
    this.virtualY = 0;
    this.virtualSprint = false;
  };

  private handleCanvasPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    const rect = this.canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const worldX = this.camX - this.viewW * 0.5 + sx;
    const worldY = this.camY - this.viewH * 0.5 + sy;

    if (this.tool === 'move') {
      this.moveGoal = {
        x: clamp(worldX, 40, WORLD_WIDTH - 40),
        y: clamp(worldY, 40, WORLD_HEIGHT - 40),
      };
      this.spawnBurst(worldX, worldY, 'ripple', 1);
    } else {
      this.spawnObjectAtWorld(worldX, worldY, this.tool);
    }
  };

  // ============================================================================
  // CORE FIXED-TIMESTEP GAME LOOP
  // ============================================================================

  private loop = (now: number): void => {
    if (!this.running || this.disposed) return;

    const rawMs = now - this.lastTimestamp;
    this.lastTimestamp = now;
    const frameDt = Math.min(MAX_FRAME_DT, Math.max(0.001, rawMs / 1000));
    this.lastFrameMs = rawMs > 0 ? rawMs : 16.6;

    // Track rolling FPS
    this.fpsAccum += rawMs;
    this.fpsFrames++;
    if (this.fpsAccum >= 350) {
      this.currentFps = Math.round((this.fpsFrames * 1000) / this.fpsAccum);
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }

    const physStart = performance.now();
    let steps = 0;
    if (this.config.paused) {
      if (this.singleStepPending) {
        this.singleStepPending = false;
        this.stepPhysics(FIXED_DT);
        steps = 1;
      }
    } else {
      const scaledDt = frameDt * clamp(this.config.timeScale, 0.1, 2.0);
      this.accumulator += scaledDt;
      while (this.accumulator >= FIXED_DT && steps < MAX_SUBSTEPS) {
        this.stepPhysics(FIXED_DT);
        this.accumulator -= FIXED_DT;
        steps++;
      }
      // Drop excess backlog if browser paused tab to prevent spiral of death
      if (this.accumulator > FIXED_DT * 2) {
        this.accumulator = 0;
      }
    }
    this.lastPhysicsMs = performance.now() - physStart;

    const alpha = this.config.paused
      ? 1
      : clamp(this.accumulator / FIXED_DT, 0, 1);

    const renderStart = performance.now();
    this.renderFrame(alpha);
    this.lastRenderMs = performance.now() - renderStart;

    if (now - this.lastTelemetryEmit >= 90) {
      this.lastTelemetryEmit = now;
      this.emitTelemetryNow();
    }

    this.rafId = requestAnimationFrame(this.loop);
  };

  private emitTelemetryNow(): void {
    if (!this.onTelemetry) return;
    const d = this.dino;
    const naivePairs = this.lastNaiveDinoPairs;
    const gridPairs = this.lastGridDinoPairChecks;
    const reductionPct =
      naivePairs > 0
        ? Math.max(0, Math.round((1 - gridPairs / naivePairs) * 100))
        : 0;

    this.onTelemetry({
      fps: this.currentFps,
      frameMs: this.lastFrameMs,
      physicsMs: this.lastPhysicsMs,
      renderMs: this.lastRenderMs,
      fixedSteps: this.fixedStepsTotal,
      broadPhaseChecks: this.lastBroadChecks,
      narrowPhaseChecks: this.lastNarrowChecks,
      activeCollisions: d.collidingCount,
      totalObjects: this.objects.length,
      visibleObjects: this.lastVisibleObjects,
      aiDinoCount: this.aiDinos.length,
      visibleAiDinos: this.lastVisibleAiDinos,
      gridDinoPairChecks: gridPairs,
      naiveDinoPairs: naivePairs,
      broadPhaseReductionPct: reductionPct,
      occupiedDinoCells: this.lastOccupiedDinoCells,
      speedPx: Math.hypot(d.vx, d.vy),
      frictionDecel: Math.round(d.frictionDecelMag),
      brakingIntensity: d.brakingIntensity,
      motionPhase: d.motionPhase,
      posX: Math.round(d.x),
      posY: Math.round(d.y),
      altitude: Math.round(d.z),
      stamina: Math.round(d.stamina),
      grounded: d.grounded,
      inWater: d.inWater,
      species: d.species,
      paused: this.config.paused,
    });
  }

  // ============================================================================
  // FIXED-TIMESTEP PHYSICS & COLLISION SOLVER
  // ============================================================================

  private stepPhysics(dt: number): void {
    this.fixedStepsTotal++;
    this.simTime += dt;

    const d = this.dino;
    const spec = CANVAS_SPECIES_CATALOG[d.species];

    // Snapshot previous state for smooth sub-frame render interpolation
    d.prevX = d.x;
    d.prevY = d.y;
    d.prevZ = d.z;
    d.prevHeading = d.heading;

    if (d.lastContactTimer > 0) {
      d.lastContactTimer = Math.max(0, d.lastContactTimer - dt);
    }
    if (this.camShake > 0) {
      this.camShake = Math.max(0, this.camShake - dt * 22);
    }

    // 1. Gather Movement Input (Keyboard + Virtual Stick + Click-to-Move)
    let inX = this.virtualX;
    let inY = this.virtualY;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) inX -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) inX += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) inY -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) inY += 1;

    let inputLen = Math.hypot(inX, inY);
    if (inputLen < 0.05 && this.moveGoal) {
      const gx = this.moveGoal.x - d.x;
      const gy = this.moveGoal.y - d.y;
      const gDist = Math.hypot(gx, gy);
      if (gDist <= d.radius * 0.85) {
        this.moveGoal = null;
      } else {
        inX = gx / gDist;
        inY = gy / gDist;
        inputLen = clamp(gDist / 90, 0.35, 1.0);
      }
    }

    const wantsMove = inputLen > 0.05;
    const wantsSprint =
      wantsMove &&
      (this.keys.has('ShiftLeft') ||
        this.keys.has('ShiftRight') ||
        this.virtualSprint) &&
      d.stamina > 2;

    d.sprinting = wantsSprint;
    if (wantsSprint) {
      d.stamina = Math.max(0, d.stamina - 28 * dt);
    } else {
      d.stamina = Math.min(100, d.stamina + (wantsMove ? 14 : 26) * dt);
    }

    // 2. Acceleration, Turning Inertia & Friction-Based Velocity Dampening
    const waterMult = d.inWater ? spec.waterSpeedMult : 1.0;
    const sprintMult = wantsSprint ? spec.sprintMultiplier : 1.0;
    const targetMaxSpeed = spec.maxSpeed * waterMult * sprintMult;

    // Mass-weighted inertia: heavy species (T-Rex, Triceratops) carry greater stopping momentum,
    // while lighter species (Raptor) check their stride more sharply.
    const inertiaWeight = clamp(this.config.inertiaWeight, 0.4, 1.8);
    const massInertiaScale = clamp(
      (3.6 / Math.max(1.4, d.mass)) / inertiaWeight,
      0.34,
      1.65,
    );

    const speedBeforeInput = Math.hypot(d.vx, d.vy);
    let isCounterBraking = false;

    if (wantsMove) {
      const nx = inX / Math.max(1, inputLen);
      const ny = inY / Math.max(1, inputLen);
      const throttle = clamp(inputLen, 0.25, 1.0);

      // Detect counter-steering against current momentum to engage active claw-braking traction
      if (speedBeforeInput > 55) {
        const velDotInput = (d.vx * nx + d.vy * ny) / speedBeforeInput;
        if (velDotInput < -0.25) {
          isCounterBraking = true;
        }
      }

      const targetHeading = Math.atan2(ny, nx);
      let angleDiff = targetHeading - d.heading;
      while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
      while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;

      const turnFactor = 1 - Math.exp(-spec.turnRate * (d.inWater ? 0.8 : 1) * dt);
      const prevH = d.heading;
      d.heading += angleDiff * turnFactor;
      d.angularVel = (d.heading - prevH) / dt;

      const accel =
        spec.acceleration *
        (d.grounded ? 1.0 : 0.42) *
        (d.inWater ? 0.72 : 1.0) *
        (isCounterBraking ? 0.78 : 1.0);
      d.vx += nx * accel * throttle * dt;
      d.vy += ny * accel * throttle * dt;
    } else {
      d.angularVel *= Math.exp(-10 * dt);
    }

    // Apply hybrid Coulomb kinetic + viscous + static friction velocity dampening
    this.applyFrictionVelocityDampening(
      d,
      dt,
      wantsMove,
      isCounterBraking,
      massInertiaScale,
    );

    // Clamp max horizontal speed smoothly
    const curSpeed = Math.hypot(d.vx, d.vy);
    if (curSpeed > targetMaxSpeed) {
      const excess = curSpeed - targetMaxSpeed;
      const clamped = targetMaxSpeed + excess * Math.exp(-9.5 * dt);
      const scale = clamped / curSpeed;
      d.vx *= scale;
      d.vy *= scale;
    }

    // 3. Vertical Hop Physics (Z-Axis Gravity)
    if (!d.grounded || d.vz > 0) {
      d.vz -= this.config.gravityZ * dt;
      d.z += d.vz * dt;
      if (d.z <= 0) {
        d.z = 0;
        if (d.vz < -150) {
          this.spawnBurst(d.x, d.y, d.inWater ? 'ripple' : 'dust', 6);
        }
        d.vz = 0;
        d.grounded = true;
      }
    }

    // 4. Integrate Horizontal Position
    d.x += d.vx * dt;
    d.y += d.vy * dt;

    // 5. Broad-Phase Spatial Hash Query + Iterative Narrow-Phase Collision Resolution
    const queryPad = d.radius + 36;
    const broadChecks = this.grid.queryAABB(
      d.x - queryPad,
      d.y - queryPad,
      d.x + queryPad,
      d.y + queryPad,
      this.queryScratch,
      true,
    );
    this.lastBroadChecks = broadChecks;
    this.lastNarrowChecks = this.queryScratch.length;

    let inWaterNow = false;
    let totalContacts = 0;

    for (let iter = 0; iter < SOLVER_ITERATIONS; iter++) {
      for (let i = 0; i < this.queryScratch.length; i++) {
        const obj = this.queryScratch[i];

        if (!obj.solid) {
          // Non-solid trigger zones (water ponds & fern clusters) checked once on iter 0
          if (iter === 0) {
            const dx = d.x - obj.x;
            const dy = d.y - obj.y;
            const distSq = dx * dx + dy * dy;
            if (obj.kind === 'water_pond') {
              const effR = obj.radius - d.radius * 0.25;
              if (distSq < effR * effR) {
                inWaterNow = true;
              }
            } else if (obj.kind === 'fern_cluster') {
              const reach = obj.radius + d.radius * 0.75;
              if (distSq < reach * reach && curSpeed > 25) {
                obj.rustlePhase = Math.min(1, obj.rustlePhase + dt * 5.2);
              }
            }
          }
          continue;
        }

        // Allow leaping clean over low fallen logs!
        if (obj.vaultable && d.z >= VAULT_CLEARANCE_Z) {
          continue;
        }

        if (obj.shape === 'circle') {
          if (this.resolveCircleVsCircle(d, obj)) {
            totalContacts++;
          }
        } else {
          if (this.resolveCircleVsAABB(d, obj)) {
            totalContacts++;
          }
        }
      }

      // World arena boundary containment
      const margin = d.radius + 16;
      if (d.x < margin) {
        d.x = margin;
        if (d.vx < 0) d.vx = -d.vx * this.config.restitution;
        totalContacts++;
      } else if (d.x > WORLD_WIDTH - margin) {
        d.x = WORLD_WIDTH - margin;
        if (d.vx > 0) d.vx = -d.vx * this.config.restitution;
        totalContacts++;
      }
      if (d.y < margin) {
        d.y = margin;
        if (d.vy < 0) d.vy = -d.vy * this.config.restitution;
        totalContacts++;
      } else if (d.y > WORLD_HEIGHT - margin) {
        d.y = WORLD_HEIGHT - margin;
        if (d.vy > 0) d.vy = -d.vy * this.config.restitution;
        totalContacts++;
      }
    }

    // Water splash feedback on entering water
    if (inWaterNow && !d.inWater) {
      this.spawnBurst(d.x, d.y, 'ripple', 3);
    }
    d.inWater = inWaterNow;
    d.collidingCount = totalContacts;

    // 5b. Step AI-Controlled Dinosaurs & Resolve Dino-vs-Dino via Dynamic Spatial Grid
    this.stepAiDinosaursAndGridCollisions(dt);

    // 6. Stride cadence & ambient footsteps / ripples
    const movedSpeed = Math.hypot(d.vx, d.vy);
    d.stridePhase += movedSpeed * dt * 0.095;
    this.stepDustAccum += movedSpeed * dt;
    if (this.stepDustAccum >= (wantsSprint ? 34 : 52) && d.grounded) {
      this.stepDustAccum = 0;
      if (d.inWater) {
        this.spawnParticle('ripple', d.x, d.y, 0, 0, d.radius * 0.65, d.radius * 2.1, 0.65, '#7DD3FC');
      } else if (wantsSprint || movedSpeed > 150) {
        const backX = d.x - Math.cos(d.heading) * d.radius * 0.65;
        const backY = d.y - Math.sin(d.heading) * d.radius * 0.65;
        this.spawnParticle(
          'dust',
          backX + (Math.random() - 0.5) * 8,
          backY + (Math.random() - 0.5) * 8,
          -d.vx * 0.14 + (Math.random() - 0.5) * 24,
          -d.vy * 0.14 + (Math.random() - 0.5) * 24,
          4 + Math.random() * 3,
          12,
          0.38,
          '#B79E79',
        );
      }
    }

    // 7. Decay object hit flashes, fern rustles & step pooled particles
    for (let i = 0; i < this.objects.length; i++) {
      const o = this.objects[i];
      if (o.hitFlash > 0) o.hitFlash = Math.max(0, o.hitFlash - dt * 3.4);
      if (o.rustlePhase > 0) o.rustlePhase = Math.max(0, o.rustlePhase - dt * 2.1);
    }

    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.exp(-4.5 * dt);
      p.vy *= Math.exp(-4.5 * dt);
    }

    // 8. Smooth follow camera with subtle velocity look-ahead
    const lookAheadX = clamp(d.vx * 0.22, -95, 95);
    const lookAheadY = clamp(d.vy * 0.22, -75, 75);
    const goalCamX = clamp(d.x + lookAheadX, this.viewW * 0.5, Math.max(this.viewW * 0.5, WORLD_WIDTH - this.viewW * 0.5));
    const goalCamY = clamp(d.y + lookAheadY, this.viewH * 0.5, Math.max(this.viewH * 0.5, WORLD_HEIGHT - this.viewH * 0.5));
    const camLerp = 1 - Math.exp(-7.5 * dt);
    this.camX = lerp(this.camX, goalCamX, camLerp);
    this.camY = lerp(this.camY, goalCamY, camLerp);
  }

  private stepAiDinosaursAndGridCollisions(dt: number): void {
    const inertiaWeight = clamp(this.config.inertiaWeight, 0.4, 1.8);
    const player = this.dino;
    const playerSpeed = Math.hypot(player.vx, player.vy);

    // 1. Update each AI dinosaur's steering, friction velocity dampening & static world collisions
    for (let i = 0; i < this.aiDinos.length; i++) {
      const ai = this.aiDinos[i];
      const spec = CANVAS_SPECIES_CATALOG[ai.species];

      ai.prevX = ai.x;
      ai.prevY = ai.y;
      ai.prevZ = ai.z;
      ai.prevHeading = ai.heading;
      ai.collidingCount = 0;
      if (ai.hitFlash > 0) ai.hitFlash = Math.max(0, ai.hitFlash - dt * 3.5);
      if (ai.lastContactTimer > 0) {
        ai.lastContactTimer = Math.max(0, ai.lastContactTimer - dt);
      }

      ai.aiTimer -= dt;
      const toPlayerX = ai.x - player.x;
      const toPlayerY = ai.y - player.y;
      const distPlayerSq = toPlayerX * toPlayerX + toPlayerY * toPlayerY;

      // Agile species evade briefly if a heavy sprinting player charges close
      if (
        player.sprinting &&
        playerSpeed > 180 &&
        distPlayerSq < 190 * 190 &&
        distPlayerSq > 1 &&
        ai.mass < player.mass * 1.1
      ) {
        ai.aiState = 'evade';
        ai.targetAngle = Math.atan2(toPlayerY, toPlayerX);
        ai.desiredSpeedFrac = 0.96;
        ai.aiTimer = 0.65;
      } else if (ai.aiTimer <= 0) {
        const roll = Math.random();
        if (roll < 0.22) {
          ai.aiState = 'graze';
          ai.desiredSpeedFrac = 0;
          ai.aiTimer = 1.1 + Math.random() * 2.0;
        } else {
          ai.aiState = 'wander';
          ai.targetAngle = ai.heading + (Math.random() - 0.5) * 1.9;
          ai.desiredSpeedFrac = 0.44 + Math.random() * 0.44;
          ai.aiTimer = 1.6 + Math.random() * 2.8;
        }
      }

      // Gently steer back inward near arena perimeter walls
      const edgePad = 140;
      if (
        ai.x < edgePad ||
        ai.x > WORLD_WIDTH - edgePad ||
        ai.y < edgePad ||
        ai.y > WORLD_HEIGHT - edgePad
      ) {
        ai.aiState = 'wander';
        ai.targetAngle = Math.atan2(WORLD_HEIGHT * 0.5 - ai.y, WORLD_WIDTH * 0.5 - ai.x);
        ai.desiredSpeedFrac = Math.max(ai.desiredSpeedFrac, 0.55);
      }

      const wantsMove = ai.aiState !== 'graze' && ai.desiredSpeedFrac > 0.05;
      const massInertiaScale = clamp(
        3.6 / Math.max(1.4, ai.mass) / inertiaWeight,
        0.34,
        1.65,
      );

      if (wantsMove) {
        let angleDiff = ai.targetAngle - ai.heading;
        while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
        while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;

        const turnFactor = 1 - Math.exp(-spec.turnRate * 0.72 * dt);
        const prevH = ai.heading;
        ai.heading += angleDiff * turnFactor;
        ai.angularVel = (ai.heading - prevH) / dt;

        const fx = Math.cos(ai.heading);
        const fy = Math.sin(ai.heading);
        const accel = spec.acceleration * 0.68 * (ai.inWater ? 0.72 : 1.0);
        ai.vx += fx * accel * ai.desiredSpeedFrac * dt;
        ai.vy += fy * accel * ai.desiredSpeedFrac * dt;
      } else {
        ai.angularVel *= Math.exp(-9 * dt);
      }

      this.applyFrictionVelocityDampening(ai, dt, wantsMove, false, massInertiaScale, false);

      const maxSpd =
        spec.maxSpeed *
        (ai.inWater ? spec.waterSpeedMult : 1.0) *
        (ai.aiState === 'evade' ? 1.15 : 0.76);
      const spd = Math.hypot(ai.vx, ai.vy);
      if (spd > maxSpd) {
        const s = maxSpd / spd;
        ai.vx *= s;
        ai.vy *= s;
      }

      ai.x += ai.vx * dt;
      ai.y += ai.vy * dt;

      // Static environment broad-phase via SpatialHashGrid2D
      const pad = ai.radius + 14;
      this.grid.queryAABB(
        ai.x - pad,
        ai.y - pad,
        ai.x + pad,
        ai.y + pad,
        this.queryScratch,
        false,
      );

      let aiInWater = false;
      for (let o = 0; o < this.queryScratch.length; o++) {
        const obj = this.queryScratch[o];
        if (!obj.solid) {
          if (obj.kind === 'water_pond') {
            const dx = ai.x - obj.x;
            const dy = ai.y - obj.y;
            const effR = obj.radius - ai.radius * 0.25;
            if (dx * dx + dy * dy < effR * effR) aiInWater = true;
          } else if (obj.kind === 'fern_cluster' && spd > 28) {
            const dx = ai.x - obj.x;
            const dy = ai.y - obj.y;
            const reach = obj.radius + ai.radius * 0.65;
            if (dx * dx + dy * dy < reach * reach) {
              obj.rustlePhase = Math.min(1, obj.rustlePhase + dt * 3.5);
            }
          }
          continue;
        }

        const hit =
          obj.shape === 'circle'
            ? this.resolveCircleVsCircle(ai, obj, false)
            : this.resolveCircleVsAABB(ai, obj, false);
        if (hit) {
          ai.collidingCount++;
          // Deflect AI wander heading away from obstacle smoothly
          ai.targetAngle = Math.atan2(ai.y - obj.y, ai.x - obj.x) + (Math.random() - 0.5) * 0.7;
        }
      }

      // Arena perimeter containment
      const margin = ai.radius + 16;
      if (ai.x < margin) {
        ai.x = margin;
        if (ai.vx < 0) ai.vx = -ai.vx * this.config.restitution;
        ai.targetAngle = 0;
      } else if (ai.x > WORLD_WIDTH - margin) {
        ai.x = WORLD_WIDTH - margin;
        if (ai.vx > 0) ai.vx = -ai.vx * this.config.restitution;
        ai.targetAngle = Math.PI;
      }
      if (ai.y < margin) {
        ai.y = margin;
        if (ai.vy < 0) ai.vy = -ai.vy * this.config.restitution;
        ai.targetAngle = Math.PI * 0.5;
      } else if (ai.y > WORLD_HEIGHT - margin) {
        ai.y = WORLD_HEIGHT - margin;
        if (ai.vy > 0) ai.vy = -ai.vy * this.config.restitution;
        ai.targetAngle = -Math.PI * 0.5;
      }

      ai.inWater = aiInWater;
      ai.stridePhase += Math.hypot(ai.vx, ai.vy) * dt * 0.095;
    }

    // 2. Rebuild Dynamic Uniform Spatial Partitioning Grid in O(N)
    this.rebuildDinoSpatialGrid();
    this.activeContactSegs.length = 0;

    // 3. Broad-Phase Grid Query + Narrow-Phase Circle-vs-Circle Dino Collision Solver
    const totalDinos = 1 + this.aiDinos.length;
    let pairChecks = 0;

    for (let a = 0; a < totalDinos; a++) {
      const bodyA = a === 0 ? player : this.aiDinos[a - 1];
      const candidateCount = this.dinoGrid.queryAABB(
        bodyA.x - bodyA.radius,
        bodyA.y - bodyA.radius,
        bodyA.x + bodyA.radius,
        bodyA.y + bodyA.radius,
        this.dinoQueryScratch,
        a + 1,
      );

      for (let k = 0; k < candidateCount; k++) {
        const b = this.dinoQueryScratch[k];
        const bodyB = b === 0 ? player : this.aiDinos[b - 1];
        pairChecks++;

        const dx = bodyB.x - bodyA.x;
        const dy = bodyB.y - bodyA.y;
        const minDist = bodyA.radius + bodyB.radius;
        const distSq = dx * dx + dy * dy;
        if (distSq >= minDist * minDist) continue;

        const dist = Math.sqrt(distSq);
        const nx = dist > 0.0001 ? dx / dist : 1;
        const ny = dist > 0.0001 ? dy / dist : 0;
        const pen = minDist - dist;

        const invMassA = 1 / Math.max(0.5, bodyA.mass);
        const invMassB = 1 / Math.max(0.5, bodyB.mass);
        const totalInv = invMassA + invMassB;

        bodyA.x -= nx * pen * (invMassA / totalInv);
        bodyA.y -= ny * pen * (invMassA / totalInv);
        bodyB.x += nx * pen * (invMassB / totalInv);
        bodyB.y += ny * pen * (invMassB / totalInv);

        bodyA.collidingCount++;
        bodyB.collidingCount++;
        if (a > 0) this.aiDinos[a - 1].hitFlash = 0.85;
        if (b > 0) this.aiDinos[b - 1].hitFlash = 0.85;

        this.activeContactSegs.push(bodyA.x, bodyA.y, bodyB.x, bodyB.y);

        const rvx = bodyB.vx - bodyA.vx;
        const rvy = bodyB.vy - bodyA.vy;
        const vn = rvx * nx + rvy * ny;
        if (vn < 0) {
          const rest = clamp(this.config.restitution + 0.12, 0.1, 0.72);
          const jImp = (-(1 + rest) * vn) / totalInv;
          bodyA.vx -= jImp * invMassA * nx;
          bodyA.vy -= jImp * invMassA * ny;
          bodyB.vx += jImp * invMassB * nx;
          bodyB.vy += jImp * invMassB * ny;

          const impactSpeed = -vn;
          const contactX = bodyA.x + nx * bodyA.radius;
          const contactY = bodyA.y + ny * bodyA.radius;

          if (a === 0) {
            player.lastContactX = contactX;
            player.lastContactY = contactY;
            player.lastContactNx = -nx;
            player.lastContactNy = -ny;
            player.lastContactTimer = 0.45;
            if (impactSpeed > 90) {
              this.camShake = Math.min(5.0, this.camShake + impactSpeed * 0.011);
              this.spawnBurst(contactX, contactY, 'dust', 5);
            }
          }
          // Steer colliding AI dinos gently apart so herds flow naturally
          if (a > 0) {
            this.aiDinos[a - 1].targetAngle = Math.atan2(-ny, -nx);
          }
          if (b > 0) {
            this.aiDinos[b - 1].targetAngle = Math.atan2(ny, nx);
          }
        }
      }
    }

    this.lastGridDinoPairChecks = pairChecks;
  }

  /**
   * Friction-based velocity dampening solver combining:
   * 1) Mass-weighted Coulomb kinetic friction (constant surface deceleration along velocity)
   * 2) Mild viscous / hydrodynamic fluid drag (velocity-proportional)
   * 3) Active counter-steer braking traction boost + skid dust feedback
   * 4) Static friction stiction threshold that locks near-zero speed cleanly to rest
   */
  private applyFrictionVelocityDampening(
    d: DinoBody2D,
    dt: number,
    wantsMove: boolean,
    isCounterBraking: boolean,
    massInertiaScale: number,
    emitParticles = true,
  ): void {
    const speed = Math.hypot(d.vx, d.vy);
    if (speed < 0.001) {
      d.vx = 0;
      d.vy = 0;
      d.frictionAx = 0;
      d.frictionAy = 0;
      d.frictionDecelMag = 0;
      d.brakingIntensity = Math.max(0, d.brakingIntensity - dt * 6);
      d.motionPhase = 'stopped';
      return;
    }

    const dirX = d.vx / speed;
    const dirY = d.vy / speed;
    const prevVx = d.vx;
    const prevVy = d.vy;

    const muKinetic = clamp(this.config.friction, 1.0, 16.0);
    const staticGrip = clamp(this.config.staticFriction, 0.5, 2.4);

    if (!d.grounded) {
      // Airborne: no ground Coulomb friction, only mild aerodynamic drag
      const airDamp = Math.exp(-1.15 * dt);
      d.vx *= airDamp;
      d.vy *= airDamp;
      d.frictionAx = (d.vx - prevVx) / dt;
      d.frictionAy = (d.vy - prevVy) / dt;
      d.frictionDecelMag = Math.hypot(d.frictionAx, d.frictionAy);
      d.brakingIntensity = Math.max(0, d.brakingIntensity - dt * 5);
      d.motionPhase = wantsMove ? 'accelerating' : 'coasting';
      return;
    }

    // Surface traction: shallow water lowers dry foot grip but adds quadratic fluid drag
    const surfaceGrip = d.inWater ? 0.58 : 1.0;

    if (wantsMove && !isCounterBraking) {
      // Active propulsion: light rolling resistance + hydrodynamic water drag so movement feels crisp
      const rollDrag =
        muKinetic * 0.24 * surfaceGrip +
        (d.inWater ? this.config.waterDrag * (0.55 + speed * 0.0022) : 0);
      const damp = Math.exp(-rollDrag * dt);
      d.vx *= damp;
      d.vy *= damp;
      d.brakingIntensity = Math.max(0, d.brakingIntensity - dt * 5.5);
      d.motionPhase = 'accelerating';
    } else {
      // Coasting to a stop OR actively counter-steering (braking)
      const brakeBoost = isCounterBraking ? 1.55 : 1.0;

      // 1) Viscous + hydrodynamic component eases high sprint velocity naturally
      const viscousRate =
        muKinetic * 0.28 * surfaceGrip * massInertiaScale * brakeBoost +
        (d.inWater ? this.config.waterDrag * (0.72 + speed * 0.0032) : 0);
      const viscousDamp = Math.exp(-viscousRate * dt);
      let nextSpeed = speed * viscousDamp;

      // 2) Coulomb kinetic friction: constant opposing deceleration weighted by mass & static grip
      const coulombDecel =
        muKinetic * 56 * surfaceGrip * staticGrip * massInertiaScale * brakeBoost;
      nextSpeed = Math.max(0, nextSpeed - coulombDecel * dt);

      // 3) Static friction stiction threshold: cleanly plants feet with zero endless creeping
      const stopThreshold = clamp(5.5 * staticGrip * surfaceGrip, 3.0, 14.0);
      if (!wantsMove && nextSpeed <= stopThreshold) {
        d.vx = 0;
        d.vy = 0;
        d.motionPhase = 'stopped';
        d.brakingIntensity = Math.max(0, d.brakingIntensity - dt * 6);
      } else {
        d.vx = dirX * nextSpeed;
        d.vy = dirY * nextSpeed;
        d.motionPhase = isCounterBraking ? 'braking' : 'coasting';

        const decelIntensity = clamp((speed - 38) / 210, 0, 1) * (isCounterBraking ? 1.0 : 0.72);
        d.brakingIntensity = lerp(d.brakingIntensity, decelIntensity, 1 - Math.exp(-12 * dt));

        // Emit tactile skid dust or water wake while heavy braking / fast coasting slows down
        if (emitParticles && speed > 105 && Math.random() < (isCounterBraking ? 0.55 : 0.24)) {
          const footOffset = (Math.random() > 0.5 ? 1 : -1) * d.radius * 0.45;
          const perpX = -dirY * footOffset;
          const perpY = dirX * footOffset;
          const spawnX = d.x + dirX * d.radius * 0.35 + perpX;
          const spawnY = d.y + dirY * d.radius * 0.35 + perpY;
          if (d.inWater) {
            this.spawnParticle('ripple', spawnX, spawnY, 0, 0, 6, 28, 0.48, '#7DD3FC');
          } else {
            this.spawnParticle(
              'dust',
              spawnX,
              spawnY,
              dirX * speed * 0.22 + (Math.random() - 0.5) * 32,
              dirY * speed * 0.22 + (Math.random() - 0.5) * 32,
              4 + d.brakingIntensity * 3,
              13,
              0.36,
              isCounterBraking ? '#D4B483' : '#B59B75',
            );
          }
        }
      }
    }

    d.frictionAx = (d.vx - prevVx) / dt;
    d.frictionAy = (d.vy - prevVy) / dt;
    d.frictionDecelMag = Math.hypot(d.frictionAx, d.frictionAy);
  }

  private resolveCircleVsCircle(
    d: DinoBody2D,
    obj: EnvironmentObject,
    emitFeedback = true,
  ): boolean {
    const dx = d.x - obj.x;
    const dy = d.y - obj.y;
    const minDist = d.radius + obj.radius;
    const distSq = dx * dx + dy * dy;

    if (distSq >= minDist * minDist) return false;

    const dist = Math.sqrt(distSq);
    const nx = dist > 0.0001 ? dx / dist : 1;
    const ny = dist > 0.0001 ? dy / dist : 0;
    const pen = minDist - dist;

    // Positional push-out
    d.x += nx * pen;
    d.y += ny * pen;

    // Velocity reflection & tangential sliding
    const vn = d.vx * nx + d.vy * ny;
    if (vn < 0) {
      const rest = clamp(this.config.restitution * (0.65 + obj.restitution), 0, 0.85);
      d.vx -= (1 + rest) * vn * nx;
      d.vy -= (1 + rest) * vn * ny;

      const impactSpeed = -vn;
      if (emitFeedback) {
        this.recordContactFeedback(
          d,
          obj,
          obj.x + nx * obj.radius,
          obj.y + ny * obj.radius,
          nx,
          ny,
          impactSpeed,
        );
      } else if (impactSpeed > 65) {
        obj.hitFlash = Math.max(obj.hitFlash, 0.4);
      }
    }
    return true;
  }

  private resolveCircleVsAABB(
    d: DinoBody2D,
    obj: EnvironmentObject,
    emitFeedback = true,
  ): boolean {
    const minX = obj.x - obj.halfW;
    const maxX = obj.x + obj.halfW;
    const minY = obj.y - obj.halfH;
    const maxY = obj.y + obj.halfH;

    // Closest point on AABB to circle center
    const closestX = clamp(d.x, minX, maxX);
    const closestY = clamp(d.y, minY, maxY);

    const dx = d.x - closestX;
    const dy = d.y - closestY;
    const distSq = dx * dx + dy * dy;

    if (distSq >= d.radius * d.radius) return false;

    let nx = 0;
    let ny = 0;
    let pen = 0;
    let contactX = closestX;
    let contactY = closestY;

    if (distSq > 0.0001) {
      const dist = Math.sqrt(distSq);
      nx = dx / dist;
      ny = dy / dist;
      pen = d.radius - dist;
    } else {
      // Deep fallback if center is inside AABB: push along shallowest axis
      const penLeft = d.x - minX;
      const penRight = maxX - d.x;
      const penTop = d.y - minY;
      const penBottom = maxY - d.y;
      const minPen = Math.min(penLeft, penRight, penTop, penBottom);
      if (minPen === penLeft) {
        nx = -1;
        pen = penLeft + d.radius;
        contactX = minX;
      } else if (minPen === penRight) {
        nx = 1;
        pen = penRight + d.radius;
        contactX = maxX;
      } else if (minPen === penTop) {
        ny = -1;
        pen = penTop + d.radius;
        contactY = minY;
      } else {
        ny = 1;
        pen = penBottom + d.radius;
        contactY = maxY;
      }
    }

    d.x += nx * pen;
    d.y += ny * pen;

    const vn = d.vx * nx + d.vy * ny;
    if (vn < 0) {
      const rest = clamp(this.config.restitution * (0.65 + obj.restitution), 0, 0.85);
      d.vx -= (1 + rest) * vn * nx;
      d.vy -= (1 + rest) * vn * ny;
      if (emitFeedback) {
        this.recordContactFeedback(d, obj, contactX, contactY, nx, ny, -vn);
      } else if (-vn > 65) {
        obj.hitFlash = Math.max(obj.hitFlash, 0.4);
      }
    }
    return true;
  }

  private recordContactFeedback(
    d: DinoBody2D,
    obj: EnvironmentObject,
    cx: number,
    cy: number,
    nx: number,
    ny: number,
    impactSpeed: number,
  ): void {
    d.lastContactX = cx;
    d.lastContactY = cy;
    d.lastContactNx = nx;
    d.lastContactNy = ny;
    d.lastContactTimer = 0.45;
    obj.hitFlash = Math.max(obj.hitFlash, clamp(impactSpeed / 180, 0.35, 1.0));
    if (obj.kind === 'pine_tree') {
      obj.rustlePhase = Math.max(obj.rustlePhase, clamp(impactSpeed / 160, 0.35, 1.0));
    }
    if (impactSpeed > 95) {
      this.camShake = Math.min(5.5, this.camShake + impactSpeed * 0.012);
      this.spawnBurst(
        cx,
        cy,
        obj.kind === 'pine_tree' ? 'leaf' : 'spark',
        Math.min(7, Math.floor(impactSpeed / 45)),
      );
    }
  }

  private spawnParticle(
    kind: Particle2D['kind'],
    x: number,
    y: number,
    vx: number,
    vy: number,
    size: number,
    maxSize: number,
    life: number,
    color: string,
  ): void {
    const p = this.particles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % PARTICLE_POOL_SIZE;
    p.active = true;
    p.kind = kind;
    p.x = x;
    p.y = y;
    p.vx = vx;
    p.vy = vy;
    p.size = size;
    p.maxSize = maxSize;
    p.age = 0;
    p.life = life;
    p.color = color;
  }

  private spawnBurst(
    x: number,
    y: number,
    kind: Particle2D['kind'],
    count: number,
  ): void {
    if (kind === 'ripple') {
      this.spawnParticle('ripple', x, y, 0, 0, 8, 48, 0.65, '#7DD3FC');
      return;
    }
    const color =
      kind === 'spark'
        ? '#F5C16C'
        : kind === 'leaf'
          ? '#6EA85C'
          : '#C5AC84';
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / Math.max(1, count) + Math.random() * 0.6;
      const spd = 45 + Math.random() * 115;
      this.spawnParticle(
        kind,
        x,
        y,
        Math.cos(ang) * spd,
        Math.sin(ang) * spd,
        3 + Math.random() * 2.5,
        8,
        0.3 + Math.random() * 0.22,
        color,
      );
    }
  }

  // ============================================================================
  // EFFICIENT HTML5 2D CANVAS RENDERER (FRUSTUM-CULLED + INTERPOLATED)
  // ============================================================================

  private renderFrame(alpha: number): void {
    const ctx = this.ctx;
    const w = this.viewW;
    const h = this.viewH;

    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // Base sanctuary terrain background
    ctx.fillStyle = '#252B1E';
    ctx.fillRect(0, 0, w, h);

    // Camera transform with micro impact shake
    const shakeX = this.camShake > 0.1 ? (Math.random() - 0.5) * this.camShake : 0;
    const shakeY = this.camShake > 0.1 ? (Math.random() - 0.5) * this.camShake : 0;
    const viewLeft = this.camX - w * 0.5 + shakeX;
    const viewTop = this.camY - h * 0.5 + shakeY;
    const viewRight = viewLeft + w;
    const viewBottom = viewTop + h;

    ctx.translate(-viewLeft, -viewTop);

    // 1. Prehistoric Terrain Strata, World Boundary & Subtle Coordinate Grid
    this.drawTerrainLayer(ctx, viewLeft, viewTop, viewRight, viewBottom);

    // 2. Frustum-cull environment objects via Spatial Hash Grid!
    this.grid.queryAABB(
      viewLeft - 90,
      viewTop - 90,
      viewRight + 90,
      viewBottom + 90,
      this.visibleScratch,
      false,
    );
    this.lastVisibleObjects = this.visibleScratch.length;

    // Draw water ponds first (ground layer)
    for (let i = 0; i < this.visibleScratch.length; i++) {
      const obj = this.visibleScratch[i];
      if (obj.kind === 'water_pond') {
        this.drawWaterPond(ctx, obj);
      }
    }

    // Draw click-to-move waypoint ring if active
    if (this.moveGoal) {
      const pulse = 1 + Math.sin(this.simTime * 7) * 0.16;
      ctx.strokeStyle = 'rgba(245, 193, 108, 0.72)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(this.moveGoal.x, this.moveGoal.y, 14 * pulse, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(245, 193, 108, 0.35)';
      ctx.beginPath();
      ctx.arc(this.moveGoal.x, this.moveGoal.y, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Draw non-solid fern clusters
    for (let i = 0; i < this.visibleScratch.length; i++) {
      const obj = this.visibleScratch[i];
      if (obj.kind === 'fern_cluster') {
        this.drawFernCluster(ctx, obj);
      }
    }

    // Draw ground-level solid props (logs, cliff walls, boulders)
    for (let i = 0; i < this.visibleScratch.length; i++) {
      const obj = this.visibleScratch[i];
      if (obj.kind === 'fallen_log') {
        this.drawFallenLog(ctx, obj);
      } else if (obj.kind === 'cliff_wall') {
        this.drawCliffWall(ctx, obj);
      } else if (obj.kind === 'boulder') {
        this.drawBoulder(ctx, obj);
      }
    }

    // Draw pooled particles (dust, water ripples, collision chips)
    this.drawParticles(ctx);

    // 3a. Frustum-cull & Draw AI-Controlled Dinosaurs via DynamicDinoSpatialGrid2D
    this.dinoGrid.queryAABB(
      viewLeft - 85,
      viewTop - 85,
      viewRight + 85,
      viewBottom + 85,
      this.visibleAiIds,
      1,
    );
    this.lastVisibleAiDinos = this.visibleAiIds.length;

    for (let i = 0; i < this.visibleAiIds.length; i++) {
      const ai = this.aiDinos[this.visibleAiIds[i] - 1];
      if (!ai) continue;
      const ax = lerp(ai.prevX, ai.x, alpha);
      const ay = lerp(ai.prevY, ai.y, alpha);
      const az = lerp(ai.prevZ, ai.z, alpha);
      const aHeading = lerpAngle(ai.prevHeading, ai.heading, alpha);
      this.drawDinosaurBody(ctx, ai, ax, ay, az, aHeading, false);
    }

    // 3b. Draw Interpolated Articulated Player Dinosaur
    const renderX = lerp(this.dino.prevX, this.dino.x, alpha);
    const renderY = lerp(this.dino.prevY, this.dino.y, alpha);
    const renderZ = lerp(this.dino.prevZ, this.dino.z, alpha);
    const renderHeading = lerpAngle(this.dino.prevHeading, this.dino.heading, alpha);
    this.drawDinosaurBody(ctx, this.dino, renderX, renderY, renderZ, renderHeading, true);

    // Draw tall pine tree canopies above dinos for natural depth
    for (let i = 0; i < this.visibleScratch.length; i++) {
      const obj = this.visibleScratch[i];
      if (obj.kind === 'pine_tree') {
        this.drawPineTree(ctx, obj);
      }
    }

    // 4. Optional Physics Debug Overlays (Spatial Hash Grid, Colliders, Vectors)
    if (this.debug.showSpatialGrid) {
      this.drawSpatialGridOverlay(ctx, viewLeft, viewTop, viewRight, viewBottom);
    }
    if (this.debug.showColliders) {
      this.drawColliderWireframes(ctx, renderX, renderY, alpha);
    }
    if (this.debug.showVectors) {
      this.drawPhysicsVectors(ctx, renderX, renderY);
    }

    ctx.restore();
  }

  private drawTerrainLayer(
    ctx: CanvasRenderingContext2D,
    left: number,
    top: number,
    right: number,
    bottom: number,
  ): void {
    // Arena floor fill
    ctx.fillStyle = '#2B3523';
    ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

    // Central sunlit clearing meadow around spawn
    const cx = WORLD_WIDTH * 0.5;
    const cy = WORLD_HEIGHT * 0.5;
    const clearingGrad = ctx.createRadialGradient(cx, cy, 40, cx, cy, 440);
    clearingGrad.addColorStop(0, 'rgba(138, 126, 82, 0.28)');
    clearingGrad.addColorStop(0.55, 'rgba(92, 110, 62, 0.16)');
    clearingGrad.addColorStop(1, 'rgba(43, 53, 35, 0)');
    ctx.fillStyle = clearingGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, 440, 0, Math.PI * 2);
    ctx.fill();

    // Subtle topographic contour rings in meadow
    ctx.strokeStyle = 'rgba(218, 198, 152, 0.07)';
    ctx.lineWidth = 1.5;
    for (let r = 130; r <= 390; r += 130) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Subtle world metric reference grid (128px matches spatial grid scale)
    const startX = Math.max(0, Math.floor(left / GRID_CELL_SIZE) * GRID_CELL_SIZE);
    const endX = Math.min(WORLD_WIDTH, Math.ceil(right / GRID_CELL_SIZE) * GRID_CELL_SIZE);
    const startY = Math.max(0, Math.floor(top / GRID_CELL_SIZE) * GRID_CELL_SIZE);
    const endY = Math.min(WORLD_HEIGHT, Math.ceil(bottom / GRID_CELL_SIZE) * GRID_CELL_SIZE);

    ctx.strokeStyle = 'rgba(232, 214, 178, 0.045)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = startX; x <= endX; x += GRID_CELL_SIZE) {
      ctx.moveTo(x, startY);
      ctx.lineTo(x, endY);
    }
    for (let y = startY; y <= endY; y += GRID_CELL_SIZE) {
      ctx.moveTo(startX, y);
      ctx.lineTo(endX, y);
    }
    ctx.stroke();

    // Arena basalt perimeter wall frame
    ctx.strokeStyle = 'rgba(212, 167, 90, 0.55)';
    ctx.lineWidth = 4;
    ctx.strokeRect(14, 14, WORLD_WIDTH - 28, WORLD_HEIGHT - 28);
  }

  private drawWaterPond(ctx: CanvasRenderingContext2D, obj: EnvironmentObject): void {
    // Sandy wet shoreline ring
    ctx.fillStyle = '#6A6247';
    ctx.beginPath();
    ctx.arc(obj.x, obj.y, obj.radius + 10, 0, Math.PI * 2);
    ctx.fill();

    // Lagoon water depth gradient
    const grad = ctx.createRadialGradient(
      obj.x - obj.radius * 0.2,
      obj.y - obj.radius * 0.2,
      obj.radius * 0.1,
      obj.x,
      obj.y,
      obj.radius,
    );
    grad.addColorStop(0, '#2B6E7A');
    grad.addColorStop(0.7, '#1D4E5E');
    grad.addColorStop(1, '#265F67');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(obj.x, obj.y, obj.radius, 0, Math.PI * 2);
    ctx.fill();

    // Gentle animated water shimmer rings
    const waveR = obj.radius * (0.45 + 0.12 * Math.sin(this.simTime * 1.8 + obj.seed));
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.18)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(obj.x, obj.y, waveR, 0, Math.PI * 2);
    ctx.stroke();
  }

  private drawFernCluster(ctx: CanvasRenderingContext2D, obj: EnvironmentObject): void {
    const sway = Math.sin(this.simTime * 2.2 + obj.seed) * 0.06 + Math.sin(this.simTime * 18) * obj.rustlePhase * 0.22;
    ctx.save();
    ctx.translate(obj.x, obj.y);
    ctx.rotate(sway);

    const fronds = 7;
    for (let i = 0; i < fronds; i++) {
      const ang = (Math.PI * 2 * i) / fronds + (obj.seed % 10) * 0.1;
      ctx.save();
      ctx.rotate(ang);
      ctx.fillStyle = i % 2 === 0 ? '#4B7A3E' : '#3C6531';
      ctx.beginPath();
      ctx.ellipse(obj.radius * 0.45, 0, obj.radius * 0.52, obj.radius * 0.18, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  private drawBoulder(ctx: CanvasRenderingContext2D, obj: EnvironmentObject): void {
    ctx.save();
    ctx.translate(obj.x, obj.y);

    // Cast ground shadow
    ctx.fillStyle = 'rgba(8, 10, 7, 0.42)';
    ctx.beginPath();
    ctx.ellipse(6, 7, obj.radius * 1.02, obj.radius * 0.92, 0, 0, Math.PI * 2);
    ctx.fill();

    // Faceted rock polygon
    ctx.rotate(obj.rotation);
    const sides = 7;
    ctx.beginPath();
    for (let i = 0; i < sides; i++) {
      const a = (Math.PI * 2 * i) / sides;
      const jitter = 0.86 + (((obj.seed + i * 29) % 100) / 100) * 0.22;
      const px = Math.cos(a) * obj.radius * jitter;
      const py = Math.sin(a) * obj.radius * jitter;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();

    ctx.fillStyle = obj.hitFlash > 0.05 ? '#8C7454' : '#56595A';
    ctx.fill();
    ctx.strokeStyle = obj.hitFlash > 0.05 ? '#F5C16C' : '#393B3C';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Top directional highlight facet
    ctx.fillStyle = 'rgba(235, 224, 200, 0.14)';
    ctx.beginPath();
    ctx.arc(-obj.radius * 0.22, -obj.radius * 0.22, obj.radius * 0.45, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  private drawCliffWall(ctx: CanvasRenderingContext2D, obj: EnvironmentObject): void {
    const x = obj.x - obj.halfW;
    const y = obj.y - obj.halfH;
    const w = obj.halfW * 2;
    const h = obj.halfH * 2;

    // Ground shadow
    ctx.fillStyle = 'rgba(8, 10, 7, 0.48)';
    ctx.fillRect(x + 7, y + 8, w, h);

    // Main carved basalt block
    ctx.fillStyle = obj.hitFlash > 0.05 ? '#6B5742' : '#43413F';
    ctx.fillRect(x, y, w, h);

    // Inner stratified cap
    ctx.fillStyle = '#57534E';
    ctx.fillRect(x + 5, y + 4, Math.max(4, w - 10), Math.max(4, h - 10));

    // Rim outline
    ctx.strokeStyle = obj.hitFlash > 0.05 ? '#F5C16C' : '#262422';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, h);
  }

  private drawFallenLog(ctx: CanvasRenderingContext2D, obj: EnvironmentObject): void {
    const x = obj.x - obj.halfW;
    const y = obj.y - obj.halfH;
    const w = obj.halfW * 2;
    const h = obj.halfH * 2;

    // Shadow
    ctx.fillStyle = 'rgba(8, 10, 7, 0.36)';
    ctx.fillRect(x + 4, y + 5, w, h);

    // Bark body
    ctx.fillStyle = obj.hitFlash > 0.05 ? '#8C6239' : '#634329';
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 6);
    ctx.fill();
    ctx.strokeStyle = obj.hitFlash > 0.05 ? '#F5C16C' : '#3E2816';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // Moss stripe indicating low vaultable log
    ctx.fillStyle = 'rgba(104, 152, 74, 0.65)';
    ctx.fillRect(x + w * 0.2, y + 3, w * 0.45, Math.max(3, h * 0.32));
  }

  private drawPineTree(ctx: CanvasRenderingContext2D, obj: EnvironmentObject): void {
    const rustle = Math.sin(this.simTime * 16 + obj.seed) * obj.rustlePhase * 3.5;
    const canopyR = obj.radius * 1.65;

    ctx.save();
    ctx.translate(obj.x + rustle, obj.y);

    // Soft tree shadow
    ctx.fillStyle = 'rgba(8, 10, 7, 0.35)';
    ctx.beginPath();
    ctx.arc(9, 10, canopyR, 0, Math.PI * 2);
    ctx.fill();

    // Trunk core (matches exact solid collider radius!)
    ctx.fillStyle = '#4B321F';
    ctx.beginPath();
    ctx.arc(0, 0, obj.radius * 0.55, 0, Math.PI * 2);
    ctx.fill();

    // Layered pine boughs
    const tiers = [
      { r: canopyR, color: '#244527' },
      { r: canopyR * 0.76, color: '#2F5B31' },
      { r: canopyR * 0.48, color: '#3F723B' },
    ];
    for (let t = 0; t < tiers.length; t++) {
      const tier = tiers[t];
      ctx.fillStyle = tier.color;
      ctx.beginPath();
      const spikes = 9;
      for (let i = 0; i < spikes * 2; i++) {
        const a = (Math.PI * i) / spikes + t * 0.3 + obj.seed * 0.1;
        const rad = i % 2 === 0 ? tier.r : tier.r * 0.76;
        const px = Math.cos(a) * rad;
        const py = Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    }

    if (obj.hitFlash > 0.05) {
      ctx.strokeStyle = `rgba(245, 193, 108, ${obj.hitFlash})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, obj.radius, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawDinosaurBody(
    ctx: CanvasRenderingContext2D,
    d: DinoBody2D,
    x: number,
    y: number,
    z: number,
    heading: number,
    isPlayer: boolean,
  ): void {
    const spec = CANVAS_SPECIES_CATALOG[d.species];
    const r = spec.radius;
    const speedNorm = clamp(Math.hypot(d.vx, d.vy) / spec.maxSpeed, 0, 1.5);
    const liftScale = 1 + z * 0.008;
    const stride = Math.sin(d.stridePhase) * r * 0.42 * clamp(speedNorm, 0, 1.15);
    const tailSway =
      Math.sin(this.simTime * (3.2 + speedNorm * 4.5) + (isPlayer ? 0 : d.radius)) * 0.24 -
      clamp(d.angularVel * 0.045, -0.35, 0.35);

    ctx.save();
    ctx.translate(x, y);

    // Subtle player ground selection beacon so the player stands out cleanly among AI herds
    if (isPlayer) {
      ctx.strokeStyle = 'rgba(229, 184, 105, 0.65)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, r + 7, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 1. Ground contact shadow (shrinks & offsets as dinosaur jumps)
    const shadowScale = clamp(1 - z * 0.0055, 0.55, 1);
    ctx.save();
    ctx.translate(4 + z * 0.22, 6 + z * 0.28);
    ctx.rotate(heading);
    ctx.fillStyle = d.inWater ? 'rgba(9, 25, 32, 0.36)' : 'rgba(8, 10, 7, 0.46)';
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.45 * shadowScale, r * 0.85 * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 2. Lift dinosaur visually during jump arc & apply subtle weighted braking brace squash
    const braceCompress = 1 - d.brakingIntensity * 0.08;
    const braceWiden = 1 + d.brakingIntensity * 0.06;
    ctx.translate(0, -z * 0.55);
    ctx.scale(liftScale, liftScale);
    ctx.rotate(heading);
    ctx.scale(braceCompress, braceWiden);

    // Animated hind legs
    ctx.fillStyle = '#2B2118';
    ctx.beginPath();
    ctx.ellipse(stride, -r * 0.68, r * 0.38, r * 0.22, 0, 0, Math.PI * 2);
    ctx.ellipse(-stride, r * 0.68, r * 0.38, r * 0.22, 0, 0, Math.PI * 2);
    ctx.fill();

    // Tapered muscular tail swaying dynamically
    ctx.save();
    ctx.rotate(tailSway);
    ctx.fillStyle = spec.bodyColor;
    ctx.beginPath();
    ctx.moveTo(-r * 0.45, -r * 0.38);
    ctx.quadraticCurveTo(-r * 1.55, tailSway * r * 0.8, -r * 2.35 * spec.lengthScale, 0);
    ctx.quadraticCurveTo(-r * 1.55, tailSway * r * 0.8 + r * 0.14, -r * 0.45, r * 0.38);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Main torso body
    ctx.fillStyle = spec.bodyColor;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.05 * spec.lengthScale, r * 0.68, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#19130F';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // Dorsal stripe / Spinosaurus sail / Triceratops frill
    if (d.species === 'spinosaurus') {
      ctx.fillStyle = spec.accentColor;
      ctx.beginPath();
      ctx.ellipse(-r * 0.1, 0, r * 0.82, r * 0.18, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (d.species === 'triceratops') {
      // Armored neck frill + 3 ivory horns
      ctx.fillStyle = spec.accentColor;
      ctx.beginPath();
      ctx.ellipse(r * 0.72, 0, r * 0.34, r * 0.78, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#EFE3C8';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(r * 0.92, -r * 0.32);
      ctx.lineTo(r * 1.62, -r * 0.42);
      ctx.moveTo(r * 0.92, r * 0.32);
      ctx.lineTo(r * 1.62, r * 0.42);
      ctx.moveTo(r * 1.15, 0);
      ctx.lineTo(r * 1.52, 0);
      ctx.stroke();
    } else {
      ctx.fillStyle = spec.accentColor;
      ctx.beginPath();
      ctx.ellipse(-r * 0.05, 0, r * 0.62, r * 0.24, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Head & snout
    ctx.fillStyle = spec.bodyColor;
    ctx.beginPath();
    ctx.ellipse(r * 1.08, 0, r * 0.56, r * 0.36, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#19130F';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Eyes
    ctx.fillStyle = '#FDE047';
    ctx.beginPath();
    ctx.arc(r * 1.16, -r * 0.19, 2.5, 0, Math.PI * 2);
    ctx.arc(r * 1.16, r * 0.19, 2.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  private drawParticles(ctx: CanvasRenderingContext2D): void {
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      const t = p.age / p.life;
      const alpha = Math.max(0, 1 - t);

      if (p.kind === 'ripple') {
        ctx.strokeStyle = `rgba(125, 211, 252, ${alpha * 0.55})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(p.x, p.y, lerp(p.size, p.maxSize, t), 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.globalAlpha = alpha * 0.85;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, lerp(p.size, 1, t), 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
  }

  private drawSpatialGridOverlay(
    ctx: CanvasRenderingContext2D,
    left: number,
    top: number,
    right: number,
    bottom: number,
  ): void {
    const cs = this.grid.cellSize;

    // 1. Highlight static environment cells subtly
    ctx.fillStyle = 'rgba(212, 167, 90, 0.035)';
    for (const key of this.grid.getPopulatedCellKeys()) {
      const { cx, cy } = this.grid.unpackKey(key);
      const x = cx * cs;
      const y = cy * cs;
      if (x + cs < left || x > right || y + cs < top || y > bottom) continue;
      ctx.fillRect(x, y, cs, cs);
    }

    // 2. Highlight dynamic dinosaur spatial partition cells with live occupancy counts
    const dinoCs = this.dinoGrid.cellSize;
    const activeDinoKeys = this.dinoGrid.getActiveCellKeys();
    ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textBaseline = 'top';
    for (let i = 0; i < activeDinoKeys.length; i++) {
      const key = activeDinoKeys[i];
      const { cx, cy } = this.dinoGrid.unpackKey(key);
      const x = cx * dinoCs;
      const y = cy * dinoCs;
      if (x + dinoCs < left || x > right || y + dinoCs < top || y > bottom) continue;

      const count = this.dinoGrid.getCellOccupancy(key);
      const contested = count >= 2;
      ctx.fillStyle = contested
        ? 'rgba(245, 193, 108, 0.14)'
        : 'rgba(52, 211, 153, 0.09)';
      ctx.strokeStyle = contested
        ? 'rgba(245, 193, 108, 0.58)'
        : 'rgba(52, 211, 153, 0.36)';
      ctx.lineWidth = contested ? 1.5 : 1;
      ctx.fillRect(x, y, dinoCs, dinoCs);
      ctx.strokeRect(x, y, dinoCs, dinoCs);

      ctx.fillStyle = contested
        ? 'rgba(253, 224, 71, 0.92)'
        : 'rgba(110, 231, 183, 0.82)';
      ctx.fillText(`${count}`, x + 5, y + 4);
    }

    // 3. Highlight cells queried by player static broad-phase this step
    ctx.fillStyle = 'rgba(56, 189, 248, 0.11)';
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.5)';
    ctx.lineWidth = 1.4;
    for (let i = 0; i < this.grid.lastQueriedCellKeys.length; i++) {
      const { cx, cy } = this.grid.unpackKey(this.grid.lastQueriedCellKeys[i]);
      const x = cx * cs;
      const y = cy * cs;
      ctx.fillRect(x, y, cs, cs);
      ctx.strokeRect(x, y, cs, cs);
    }
  }

  private drawColliderWireframes(
    ctx: CanvasRenderingContext2D,
    dinoX: number,
    dinoY: number,
    alpha: number,
  ): void {
    ctx.lineWidth = 1.5;
    for (let i = 0; i < this.visibleScratch.length; i++) {
      const obj = this.visibleScratch[i];
      if (!obj.solid) {
        ctx.strokeStyle =
          obj.kind === 'water_pond'
            ? 'rgba(56, 189, 248, 0.42)'
            : 'rgba(134, 239, 172, 0.35)';
      } else if (obj.hitFlash > 0.05) {
        ctx.strokeStyle = '#F5C16C';
      } else if (obj.vaultable) {
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.55)';
      } else {
        ctx.strokeStyle = 'rgba(232, 185, 114, 0.48)';
      }

      if (obj.shape === 'circle') {
        ctx.beginPath();
        ctx.arc(obj.x, obj.y, obj.radius, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.strokeRect(
          obj.x - obj.halfW,
          obj.y - obj.halfH,
          obj.halfW * 2,
          obj.halfH * 2,
        );
      }
    }

    // Visible AI dinosaur collision circles
    ctx.lineWidth = 1.5;
    for (let i = 0; i < this.visibleAiIds.length; i++) {
      const ai = this.aiDinos[this.visibleAiIds[i] - 1];
      if (!ai) continue;
      const ax = lerp(ai.prevX, ai.x, alpha);
      const ay = lerp(ai.prevY, ai.y, alpha);
      ctx.strokeStyle =
        ai.collidingCount > 0 || ai.hitFlash > 0.1
          ? '#F97316'
          : 'rgba(110, 231, 183, 0.62)';
      ctx.beginPath();
      ctx.arc(ax, ay, ai.radius, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Player collision radius
    ctx.strokeStyle =
      this.dino.collidingCount > 0 ? '#F97316' : '#4ADE80';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(dinoX, dinoY, this.dino.radius, 0, Math.PI * 2);
    ctx.stroke();
  }

  private drawPhysicsVectors(
    ctx: CanvasRenderingContext2D,
    dinoX: number,
    dinoY: number,
  ): void {
    // Active dino-vs-dino contact pair links resolved through the spatial grid
    if (this.activeContactSegs.length > 0) {
      ctx.strokeStyle = 'rgba(249, 115, 22, 0.85)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i < this.activeContactSegs.length; i += 4) {
        ctx.moveTo(this.activeContactSegs[i], this.activeContactSegs[i + 1]);
        ctx.lineTo(this.activeContactSegs[i + 2], this.activeContactSegs[i + 3]);
      }
      ctx.stroke();
    }

    const d = this.dino;
    const vx = d.vx * 0.24;
    const vy = d.vy * 0.24;
    if (Math.hypot(vx, vy) > 4) {
      this.drawArrow(ctx, dinoX, dinoY, dinoX + vx, dinoY + vy, '#38BDF8', 2.2);
    }

    // Draw opposing friction dampening acceleration vector when coasting or braking
    if (
      (d.motionPhase === 'coasting' || d.motionPhase === 'braking') &&
      d.frictionDecelMag > 35
    ) {
      const fx = clamp(d.frictionAx * 0.065, -72, 72);
      const fy = clamp(d.frictionAy * 0.065, -72, 72);
      if (Math.hypot(fx, fy) > 6) {
        this.drawArrow(
          ctx,
          dinoX,
          dinoY,
          dinoX + fx,
          dinoY + fy,
          d.motionPhase === 'braking' ? '#F59E0B' : '#FDE047',
          2.0,
        );
      }
    }

    if (d.lastContactTimer > 0) {
      const alpha = clamp(d.lastContactTimer / 0.45, 0, 1);
      ctx.fillStyle = `rgba(249, 115, 22, ${alpha})`;
      ctx.beginPath();
      ctx.arc(d.lastContactX, d.lastContactY, 5, 0, Math.PI * 2);
      ctx.fill();

      this.drawArrow(
        ctx,
        d.lastContactX,
        d.lastContactY,
        d.lastContactX + d.lastContactNx * 42,
        d.lastContactY + d.lastContactNy * 42,
        `rgba(249, 115, 22, ${alpha})`,
        2.4,
      );
    }
  }

  private drawArrow(
    ctx: CanvasRenderingContext2D,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    color: string,
    lineWidth: number,
  ): void {
    const ang = Math.atan2(y2 - y1, x2 - x1);
    const headLen = 9;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - headLen * Math.cos(ang - 0.45), y2 - headLen * Math.sin(ang - 0.45));
    ctx.lineTo(x2 - headLen * Math.cos(ang + 0.45), y2 - headLen * Math.sin(ang + 0.45));
    ctx.closePath();
    ctx.fill();
  }
}
