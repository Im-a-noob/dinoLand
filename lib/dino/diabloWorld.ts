import * as THREE from 'three';
import { PrimalShrineType } from './types';

// --- 1. Ground Cursor Target Reticle (Zero Z-Fighting polygonOffset) ---

export interface CursorReticleRig {
  group: THREE.Group;
  outerRing: THREE.Mesh;
  innerRing: THREE.Mesh;
  outerMat: THREE.MeshBasicMaterial;
  innerMat: THREE.MeshBasicMaterial;
  setMode: (mode: 'ground' | 'enemy' | 'interact') => void;
  update: (dt: number, time: number) => void;
  dispose: () => void;
}

export function createGroundCursorReticle(): CursorReticleRig {
  const group = new THREE.Group();
  group.visible = false;

  // Strategic Subtraction: crisp thin outer astrolabe ring + 4 forged compass prongs
  const outerGeo = new THREE.RingGeometry(0.64, 0.73, 32);
  outerGeo.rotateX(-Math.PI / 2);
  const outerMat = new THREE.MeshBasicMaterial({
    color: '#E5B869',
    transparent: true,
    opacity: 0.78,
    side: THREE.DoubleSide,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const outerRing = new THREE.Mesh(outerGeo, outerMat);
  outerRing.position.y = 0.08;
  outerRing.renderOrder = 10;

  // 4 cardinal compass notches parented to outerRing
  const tickGeo = new THREE.PlaneGeometry(0.08, 0.24);
  tickGeo.rotateX(-Math.PI / 2);
  const innerMat = new THREE.MeshBasicMaterial({
    color: '#FDE68A',
    transparent: true,
    opacity: 0.9,
    side: THREE.DoubleSide,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const tick = new THREE.Mesh(tickGeo, innerMat);
    tick.position.set(Math.sin(a) * 0.74, 0.01, Math.cos(a) * 0.74);
    tick.rotation.y = a;
    outerRing.add(tick);
  }
  group.add(outerRing);

  const innerGeo = new THREE.RingGeometry(0.14, 0.24, 4);
  innerGeo.rotateX(-Math.PI / 2);
  const innerRing = new THREE.Mesh(innerGeo, innerMat);
  innerRing.position.y = 0.1;
  innerRing.renderOrder = 11;
  group.add(innerRing);

  let currentMode: 'ground' | 'enemy' | 'interact' = 'ground';

  return {
    group,
    outerRing,
    innerRing,
    outerMat,
    innerMat,
    setMode(mode) {
      if (currentMode === mode) return;
      currentMode = mode;
      if (mode === 'enemy') {
        outerMat.color.set('#EF4444');
        innerMat.color.set('#FCA5A5');
      } else if (mode === 'interact') {
        outerMat.color.set('#34D399');
        innerMat.color.set('#A7F3D0');
      } else {
        outerMat.color.set('#E5B869');
        innerMat.color.set('#FDE68A');
      }
    },
    update(_dt, time) {
      if (!group.visible) return;
      outerRing.rotation.y = time * 0.85;
      innerRing.rotation.y = -time * 1.65;
      const pulse = 1 + Math.sin(time * 5.2) * 0.06;
      outerRing.scale.setScalar(pulse);
    },
    dispose() {
      outerGeo.dispose();
      tickGeo.dispose();
      innerGeo.dispose();
      outerMat.dispose();
      innerMat.dispose();
    },
  };
}

// --- 2. Enemy Hover / Chase Selection Halo (Never mutates shared dino material) ---

export interface EnemyHaloRig {
  group: THREE.Group;
  ring: THREE.Mesh;
  chevrons: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  chevronMat: THREE.MeshBasicMaterial;
  setLocked: (locked: boolean) => void;
  update: (time: number) => void;
  dispose: () => void;
}

export function createEnemySelectionHalo(): EnemyHaloRig {
  const group = new THREE.Group();
  group.visible = false;

  const ringGeo = new THREE.RingGeometry(1.18, 1.34, 36);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: '#EF4444',
    transparent: true,
    opacity: 0.8,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.position.y = 0.09;
  ring.renderOrder = 12;
  group.add(ring);

  // 4 aggressive inward-pointing tactical target chevrons
  const chevGeo = new THREE.RingGeometry(1.48, 1.62, 4);
  chevGeo.rotateX(-Math.PI / 2);
  const chevronMat = new THREE.MeshBasicMaterial({
    color: '#FCA5A5',
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const chevrons = new THREE.Mesh(chevGeo, chevronMat);
  chevrons.position.y = 0.11;
  chevrons.renderOrder = 12;

  const prongGeo = new THREE.ConeGeometry(0.18, 0.42, 3);
  prongGeo.rotateX(Math.PI / 2);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const prong = new THREE.Mesh(prongGeo, chevronMat);
    prong.position.set(Math.sin(a) * 1.68, 0.02, Math.cos(a) * 1.68);
    prong.rotation.y = a + Math.PI;
    chevrons.add(prong);
  }
  group.add(chevrons);

  return {
    group,
    ring,
    chevrons,
    ringMat,
    chevronMat,
    setLocked(locked) {
      ringMat.color.set(locked ? '#DC2626' : '#F87171');
      chevronMat.color.set(locked ? '#FBBF24' : '#FCA5A5');
      ringMat.opacity = locked ? 0.94 : 0.65;
    },
    update(time) {
      if (!group.visible) return;
      ring.rotation.y = time * 1.05;
      chevrons.rotation.y = -time * 1.6;
      const s = 1 + Math.sin(time * 6.5) * 0.055;
      chevrons.scale.setScalar(s);
    },
    dispose() {
      ringGeo.dispose();
      chevGeo.dispose();
      prongGeo.dispose();
      ringMat.dispose();
      chevronMat.dispose();
    },
  };
}

// --- 3. Cataclysm Leap Landing Target Ring ---

export interface LeapMarkerRig {
  group: THREE.Group;
  ring: THREE.Mesh;
  core: THREE.Mesh;
  update: (time: number) => void;
  dispose: () => void;
}

export function createLeapLandingMarker(): LeapMarkerRig {
  const group = new THREE.Group();
  group.visible = false;

  const ringGeo = new THREE.RingGeometry(2.6, 3.2, 32);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: '#F97316',
    transparent: true,
    opacity: 0.8,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.position.y = 0.12;
  group.add(ring);

  const coreGeo = new THREE.CircleGeometry(0.95, 20);
  coreGeo.rotateX(-Math.PI / 2);
  const coreMat = new THREE.MeshBasicMaterial({
    color: '#FDE047',
    transparent: true,
    opacity: 0.45,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const core = new THREE.Mesh(coreGeo, coreMat);
  core.position.y = 0.14;
  group.add(core);

  return {
    group,
    ring,
    core,
    update(time) {
      if (!group.visible) return;
      ring.rotation.y = time * 2.6;
      const pulse = 0.92 + Math.sin(time * 14) * 0.1;
      core.scale.setScalar(pulse);
    },
    dispose() {
      ringGeo.dispose();
      coreGeo.dispose();
      ringMat.dispose();
      coreMat.dispose();
    },
  };
}

// --- 4. Composite 3D Primal Shrines (Conduit, Frenzy, Protection) ---

export interface PrimalShrineRig {
  group: THREE.Group;
  crystal: THREE.Mesh;
  halo: THREE.Mesh;
  beam: THREE.Mesh;
  beamMat: THREE.MeshBasicMaterial;
  crystalMat: THREE.MeshStandardMaterial;
  setAvailable: (available: boolean) => void;
  update: (time: number, available: boolean) => void;
  dispose: () => void;
}

const SHRINE_COLORS: Record<
  PrimalShrineType,
  { main: string; glow: string; beam: string }
> = {
  conduit: { main: '#38BDF8', glow: '#7DD3FC', beam: '#0EA5E9' },
  frenzy: { main: '#F97316', glow: '#FDBA74', beam: '#EF4444' },
  protection: { main: '#34D399', glow: '#A7F3D0', beam: '#10B981' },
};

export function createPrimalShrineMesh(
  type: PrimalShrineType,
  shadows: boolean,
): PrimalShrineRig {
  const group = new THREE.Group();
  const palette = SHRINE_COLORS[type];
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  // Calibrated 3-material contrast: carved obsidian (rough 0.88), aged forged bronze (rough 0.28 / metal 0.86), glowing elemental crystal (rough 0.14)
  const stoneMat = new THREE.MeshStandardMaterial({
    color: '#231D19',
    roughness: 0.88,
    metalness: 0.12,
    flatShading: true,
  });
  const carvedStoneMat = new THREE.MeshStandardMaterial({
    color: '#382E26',
    roughness: 0.78,
    metalness: 0.22,
    flatShading: true,
  });
  const bronzeMat = new THREE.MeshStandardMaterial({
    color: '#B68A4C',
    roughness: 0.28,
    metalness: 0.86,
  });
  mats.push(stoneMat, carvedStoneMat, bronzeMat);

  // Part 1: Two-tier Stepped Octagonal Obsidian Plinth (grounded bottom-center at Y=0)
  const lowerPlinthGeo = new THREE.CylinderGeometry(1.75, 2.08, 0.34, 8);
  const lowerPlinth = new THREE.Mesh(lowerPlinthGeo, stoneMat);
  lowerPlinth.position.y = 0.17;
  lowerPlinth.castShadow = shadows;
  lowerPlinth.receiveShadow = shadows;
  group.add(lowerPlinth);

  const upperPlinthGeo = new THREE.CylinderGeometry(1.32, 1.56, 0.32, 8);
  const upperPlinth = new THREE.Mesh(upperPlinthGeo, carvedStoneMat);
  upperPlinth.position.y = 0.48;
  upperPlinth.castShadow = shadows;
  upperPlinth.receiveShadow = shadows;
  group.add(upperPlinth);
  geos.push(lowerPlinthGeo, upperPlinthGeo);

  // Part 2: Chamfered Forged Bronze Plinth Trim Ring
  const baseTrimGeo = new THREE.TorusGeometry(1.36, 0.06, 6, 8);
  baseTrimGeo.rotateX(Math.PI / 2);
  baseTrimGeo.rotateY(Math.PI / 8);
  const baseTrim = new THREE.Mesh(baseTrimGeo, bronzeMat);
  baseTrim.position.y = 0.64;
  group.add(baseTrim);
  geos.push(baseTrimGeo);

  // Part 3: Fluted Tapered Altar Column (LatheGeometry silhouette with VDM-like stepped collars)
  const colProfile = [
    new THREE.Vector2(0.92, 0.0),
    new THREE.Vector2(0.84, 0.24),
    new THREE.Vector2(0.66, 0.52),
    new THREE.Vector2(0.56, 1.32),
    new THREE.Vector2(0.76, 1.62),
    new THREE.Vector2(0.88, 1.82),
    new THREE.Vector2(0.58, 1.94),
  ];
  const pedGeo = new THREE.LatheGeometry(colProfile, 6);
  const ped = new THREE.Mesh(pedGeo, carvedStoneMat);
  ped.position.y = 0.62;
  ped.castShadow = shadows;
  ped.receiveShadow = shadows;
  group.add(ped);
  geos.push(pedGeo);

  // Part 4: Bronze Crown Collar & Recessed Rune Band
  const collarGeo = new THREE.TorusGeometry(0.88, 0.09, 8, 18);
  collarGeo.rotateX(Math.PI / 2);
  const collar = new THREE.Mesh(collarGeo, bronzeMat);
  collar.position.y = 2.42;
  group.add(collar);
  geos.push(collarGeo);

  // Part 5: 4 Angled Obelisk Buttress Pillars with Bronze Cap Tips
  const spikeGeo = new THREE.CylinderGeometry(0.12, 0.28, 1.55, 4);
  const capGeo = new THREE.ConeGeometry(0.16, 0.36, 4);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const buttress = new THREE.Group();
    buttress.position.set(Math.cos(a) * 1.18, 0.56, Math.sin(a) * 1.18);
    buttress.rotation.z = -Math.cos(a) * 0.16;
    buttress.rotation.x = Math.sin(a) * 0.16;

    const pillar = new THREE.Mesh(spikeGeo, stoneMat);
    pillar.position.y = 0.78;
    pillar.castShadow = shadows;
    buttress.add(pillar);

    const cap = new THREE.Mesh(capGeo, bronzeMat);
    cap.position.y = 1.72;
    buttress.add(cap);
    group.add(buttress);
  }
  geos.push(spikeGeo, capGeo);

  // Part 6: Dual-Axis Orbiting Bronze Gimbal Containment Rings around Crystal
  const gimbalOuterGeo = new THREE.TorusGeometry(1.02, 0.045, 6, 24);
  const gimbalOuter = new THREE.Mesh(gimbalOuterGeo, bronzeMat);
  gimbalOuter.position.y = 3.45;
  group.add(gimbalOuter);

  const gimbalInnerGeo = new THREE.TorusGeometry(0.82, 0.035, 6, 20);
  const gimbalInner = new THREE.Mesh(gimbalInnerGeo, bronzeMat);
  gimbalInner.position.y = 3.45;
  group.add(gimbalInner);
  geos.push(gimbalOuterGeo, gimbalInnerGeo);

  // Part 7: Multi-Shard Levitating Elemental Rune Crystal Cluster
  const crystalGeo = new THREE.OctahedronGeometry(0.58, 0);
  crystalGeo.scale(0.82, 1.38, 0.82);
  const crystalMat = new THREE.MeshStandardMaterial({
    color: palette.main,
    emissive: palette.main,
    emissiveIntensity: 0.95,
    roughness: 0.14,
    metalness: 0.32,
    flatShading: true,
  });
  const crystal = new THREE.Mesh(crystalGeo, crystalMat);
  crystal.position.y = 3.45;

  const shardGeo = new THREE.OctahedronGeometry(0.22, 0);
  shardGeo.scale(0.68, 1.45, 0.68);
  for (let s = 0; s < 3; s++) {
    const sa = (s / 3) * Math.PI * 2;
    const shard = new THREE.Mesh(shardGeo, crystalMat);
    shard.position.set(Math.cos(sa) * 0.62, (s - 1) * 0.14, Math.sin(sa) * 0.62);
    shard.rotation.z = 0.25;
    crystal.add(shard);
  }
  group.add(crystal);
  geos.push(crystalGeo, shardGeo);
  mats.push(crystalMat);

  // Part 8: Etched Ground Sigil Halo + Vertical Energy Conduit Beam
  const haloGeo = new THREE.RingGeometry(2.05, 2.38, 36);
  haloGeo.rotateX(-Math.PI / 2);
  const haloMat = new THREE.MeshBasicMaterial({
    color: palette.glow,
    transparent: true,
    opacity: 0.62,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const halo = new THREE.Mesh(haloGeo, haloMat);
  halo.position.y = 0.08;
  group.add(halo);
  geos.push(haloGeo);
  mats.push(haloMat);

  const beamGeo = new THREE.CylinderGeometry(0.18, 0.82, 13.5, 14, 1, true);
  beamGeo.translate(0, 6.75, 0);
  const beamMat = new THREE.MeshBasicMaterial({
    color: palette.beam,
    transparent: true,
    opacity: 0.22,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const beam = new THREE.Mesh(beamGeo, beamMat);
  beam.position.y = 0.4;
  group.add(beam);
  geos.push(beamGeo);
  mats.push(beamMat);

  return {
    group,
    crystal,
    halo,
    beam,
    beamMat,
    crystalMat,
    setAvailable(available) {
      beam.visible = available;
      halo.visible = available;
      crystalMat.emissiveIntensity = available ? 0.95 : 0.08;
      crystalMat.color.set(available ? palette.main : '#574C44');
    },
    update(time, available) {
      if (available) {
        const hoverY = 3.45 + Math.sin(time * 2.8) * 0.2;
        crystal.position.y = hoverY;
        crystal.rotation.y = time * 1.45;
        gimbalOuter.position.y = hoverY;
        gimbalOuter.rotation.x = time * 0.9;
        gimbalOuter.rotation.y = time * 0.65;
        gimbalInner.position.y = hoverY;
        gimbalInner.rotation.z = -time * 1.25;
        gimbalInner.rotation.x = Math.PI * 0.35 + Math.sin(time * 1.1) * 0.35;
        halo.rotation.y = -time * 0.72;
        beamMat.opacity = 0.16 + Math.sin(time * 3.5) * 0.06;
      } else {
        crystal.position.y = 2.85;
        crystal.rotation.y = time * 0.2;
        gimbalOuter.position.y = 2.85;
        gimbalInner.position.y = 2.85;
      }
    },
    dispose() {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}

// --- 5. Nephalem Glory Gold Orb (Faceted Core + Dual Filigree Rings) ---

export interface GloryOrbVisual {
  group: THREE.Group;
  core: THREE.Mesh;
  halo: THREE.Mesh;
  dispose: () => void;
}

export function createGloryOrbMesh(): GloryOrbVisual {
  const group = new THREE.Group();

  const coreGeo = new THREE.OctahedronGeometry(0.32, 1);
  const coreMat = new THREE.MeshStandardMaterial({
    color: '#FDE047',
    emissive: '#F59E0B',
    emissiveIntensity: 1.2,
    roughness: 0.16,
    metalness: 0.72,
    flatShading: true,
  });
  const core = new THREE.Mesh(coreGeo, coreMat);

  const ring1Geo = new THREE.TorusGeometry(0.46, 0.032, 6, 18);
  const ringMat = new THREE.MeshStandardMaterial({
    color: '#F5C16C',
    emissive: '#D97706',
    emissiveIntensity: 0.45,
    roughness: 0.22,
    metalness: 0.88,
  });
  const ring1 = new THREE.Mesh(ring1Geo, ringMat);
  ring1.rotation.x = Math.PI * 0.32;
  core.add(ring1);

  const ring2 = new THREE.Mesh(ring1Geo, ringMat);
  ring2.rotation.y = Math.PI * 0.5;
  ring2.rotation.x = -Math.PI * 0.28;
  ring2.scale.setScalar(0.82);
  core.add(ring2);
  group.add(core);

  const haloGeo = new THREE.RingGeometry(0.46, 0.72, 24);
  haloGeo.rotateX(-Math.PI / 2);
  const haloMat = new THREE.MeshBasicMaterial({
    color: '#FBBF24',
    transparent: true,
    opacity: 0.68,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const halo = new THREE.Mesh(haloGeo, haloMat);
  halo.position.y = -0.24;
  group.add(halo);

  return {
    group,
    core,
    halo,
    dispose() {
      coreGeo.dispose();
      coreMat.dispose();
      ring1Geo.dispose();
      ringMat.dispose();
      haloGeo.dispose();
      haloMat.dispose();
    },
  };
}

// --- 6. Pooled 3D Jagged Lightning Bolts (Conduit Shrine & Electrified Sparks) ---

interface LightningArcSlot {
  line: THREE.Line;
  positions: Float32Array;
  mat: THREE.LineBasicMaterial;
  active: boolean;
  age: number;
  duration: number;
}

const ARC_SEGMENTS = 8;
const MAX_LIGHTNING_ARCS = 12;

export class LightningArcPool {
  public readonly group = new THREE.Group();
  private slots: LightningArcSlot[] = [];

  constructor() {
    for (let i = 0; i < MAX_LIGHTNING_ARCS; i++) {
      const positions = new Float32Array((ARC_SEGMENTS + 1) * 3);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const mat = new THREE.LineBasicMaterial({
        color: '#7DD3FC',
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
      });
      const line = new THREE.Line(geo, mat);
      line.visible = false;
      line.frustumCulled = false;
      this.group.add(line);
      this.slots.push({
        line,
        positions,
        mat,
        active: false,
        age: 0,
        duration: 0.24,
      });
    }
  }

  public spawnArc(
    x1: number,
    y1: number,
    z1: number,
    x2: number,
    y2: number,
    z2: number,
    color = '#7DD3FC',
    duration = 0.24,
  ): void {
    const slot =
      this.slots.find((s) => !s.active) ??
      this.slots.reduce((a, b) => (a.age > b.age ? a : b));

    slot.active = true;
    slot.age = 0;
    slot.duration = duration;
    slot.mat.color.set(color);
    slot.mat.opacity = 1;

    const pos = slot.positions;
    for (let i = 0; i <= ARC_SEGMENTS; i++) {
      const t = i / ARC_SEGMENTS;
      const jitter = i === 0 || i === ARC_SEGMENTS ? 0 : 0.42;
      pos[i * 3] =
        THREE.MathUtils.lerp(x1, x2, t) + (Math.random() - 0.5) * jitter;
      pos[i * 3 + 1] =
        THREE.MathUtils.lerp(y1, y2, t) +
        Math.sin(t * Math.PI) * 0.55 +
        (Math.random() - 0.5) * jitter * 0.6;
      pos[i * 3 + 2] =
        THREE.MathUtils.lerp(z1, z2, t) + (Math.random() - 0.5) * jitter;
    }
    const attr = slot.line.geometry.getAttribute(
      'position',
    ) as THREE.BufferAttribute;
    attr.needsUpdate = true;
    slot.line.visible = true;
  }

  public update(dt: number): void {
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i];
      if (!s.active) continue;
      s.age += dt;
      if (s.age >= s.duration) {
        s.active = false;
        s.line.visible = false;
      } else {
        s.mat.opacity = Math.max(0, 1 - s.age / s.duration);
      }
    }
  }

  public dispose(): void {
    for (const s of this.slots) {
      s.line.geometry.dispose();
      s.mat.dispose();
    }
  }
}

// --- 7. Pooled Elite Elemental Hazard Visuals (Molten, Frozen, Electrified) ---

export type HazardKind =
  | 'molten_pool'
  | 'molten_bomb'
  | 'frozen_orb'
  | 'electric_spark';

export interface ActiveHazard {
  active: boolean;
  kind: HazardKind;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  radius: number;
  age: number;
  duration: number;
  tickTimer: number;
  damage: number;
  mesh: THREE.Group;
  ringMesh: THREE.Mesh;
  coreMesh: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  coreMat: THREE.MeshBasicMaterial;
}

const MAX_HAZARDS = 28;

export class EliteHazardSystem {
  public readonly group = new THREE.Group();
  public readonly items: ActiveHazard[] = [];

  private ringGeo: THREE.RingGeometry;
  private discGeo: THREE.CircleGeometry;
  private crystalGeo: THREE.OctahedronGeometry;

  constructor() {
    this.ringGeo = new THREE.RingGeometry(0.84, 1.0, 28);
    this.ringGeo.rotateX(-Math.PI / 2);

    this.discGeo = new THREE.CircleGeometry(0.86, 22);
    this.discGeo.rotateX(-Math.PI / 2);

    this.crystalGeo = new THREE.OctahedronGeometry(0.45, 0);

    for (let i = 0; i < MAX_HAZARDS; i++) {
      const holder = new THREE.Group();
      holder.visible = false;

      const ringMat = new THREE.MeshBasicMaterial({
        color: '#F97316',
        transparent: true,
        opacity: 0.75,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });
      const ringMesh = new THREE.Mesh(this.ringGeo, ringMat);
      ringMesh.position.y = 0.1;
      holder.add(ringMesh);

      const coreMat = new THREE.MeshBasicMaterial({
        color: '#EA580C',
        transparent: true,
        opacity: 0.52,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });
      const coreMesh = new THREE.Mesh(this.discGeo, coreMat);
      coreMesh.position.y = 0.08;
      holder.add(coreMesh);

      this.group.add(holder);
      this.items.push({
        active: false,
        kind: 'molten_pool',
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vz: 0,
        radius: 2.2,
        age: 0,
        duration: 4,
        tickTimer: 0,
        damage: 10,
        mesh: holder,
        ringMesh,
        coreMesh,
        ringMat,
        coreMat,
      });
    }
  }

  public spawn(opts: {
    kind: HazardKind;
    x: number;
    y: number;
    z: number;
    vx?: number;
    vz?: number;
    radius: number;
    duration: number;
    damage: number;
  }): void {
    const slot =
      this.items.find((h) => !h.active) ??
      this.items.reduce((a, b) => (a.age > b.age ? a : b));

    slot.active = true;
    slot.kind = opts.kind;
    slot.x = opts.x;
    slot.y = opts.y;
    slot.z = opts.z;
    slot.vx = opts.vx ?? 0;
    slot.vz = opts.vz ?? 0;
    slot.radius = opts.radius;
    slot.age = 0;
    slot.duration = opts.duration;
    slot.tickTimer = 0.2;
    slot.damage = opts.damage;

    slot.mesh.position.set(opts.x, opts.y, opts.z);
    slot.mesh.visible = true;

    if (opts.kind === 'molten_pool') {
      slot.coreMesh.geometry = this.discGeo;
      slot.coreMesh.position.y = 0.08;
      slot.ringMat.color.set('#FB923C');
      slot.coreMat.color.set('#DC2626');
      slot.ringMesh.scale.setScalar(opts.radius);
      slot.coreMesh.scale.setScalar(opts.radius);
    } else if (opts.kind === 'molten_bomb') {
      slot.coreMesh.geometry = this.discGeo;
      slot.coreMesh.position.y = 0.09;
      slot.ringMat.color.set('#FDE047');
      slot.coreMat.color.set('#EF4444');
      slot.ringMesh.scale.setScalar(opts.radius);
      slot.coreMesh.scale.setScalar(0.2);
    } else if (opts.kind === 'frozen_orb') {
      slot.coreMesh.geometry = this.crystalGeo;
      slot.coreMesh.position.y = 0.72;
      slot.ringMat.color.set('#7DD3FC');
      slot.coreMat.color.set('#BAE6FD');
      slot.ringMesh.scale.setScalar(opts.radius);
      slot.coreMesh.scale.setScalar(0.95);
    } else {
      // electric_spark projectile
      slot.coreMesh.geometry = this.crystalGeo;
      slot.coreMesh.position.y = 0.65;
      slot.ringMat.color.set('#38BDF8');
      slot.coreMat.color.set('#E0F2FE');
      slot.ringMesh.scale.setScalar(0.85);
      slot.coreMesh.scale.setScalar(0.62);
    }
  }

  public clearAll(): void {
    for (const h of this.items) {
      h.active = false;
      h.mesh.visible = false;
    }
  }

  public dispose(): void {
    this.ringGeo.dispose();
    this.discGeo.dispose();
    this.crystalGeo.dispose();
    for (const h of this.items) {
      h.ringMat.dispose();
      h.coreMat.dispose();
    }
  }
}

// --- 8. Wild Rift 3D Ground Skillshot Aim Indicator (Cone, AoE, Dash & Leap) ---

export interface SkillAimIndicatorRig {
  group: THREE.Group;
  updateState: (opts: {
    visible: boolean;
    px: number;
    py: number;
    pz: number;
    shape: 'cone' | 'aoe' | 'leap' | 'dash';
    dirX: number;
    dirZ: number;
    range: number;
    radius: number;
    leapX?: number;
    leapY?: number;
    leapZ?: number;
    isUltimate?: boolean;
    cancelled: boolean;
    time: number;
  }) => void;
  dispose: () => void;
}

export function createSkillAimIndicator(): SkillAimIndicatorRig {
  const group = new THREE.Group();
  group.visible = false;

  const polyOpts = {
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  } as const;

  const ringMat = new THREE.MeshBasicMaterial({
    color: '#38BDF8',
    opacity: 0.72,
    ...polyOpts,
  });
  const fillMat = new THREE.MeshBasicMaterial({
    color: '#38BDF8',
    opacity: 0.22,
    blending: THREE.AdditiveBlending,
    ...polyOpts,
  });
  const tipMat = new THREE.MeshBasicMaterial({
    color: '#E0F2FE',
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    ...polyOpts,
  });

  // 1. Centered origin group (tracks player position)
  const originGroup = new THREE.Group();
  group.add(originGroup);

  const rangeRingGeo = new THREE.RingGeometry(0.955, 1.0, 56);
  rangeRingGeo.rotateX(-Math.PI / 2);
  const rangeRing = new THREE.Mesh(rangeRingGeo, ringMat);
  rangeRing.position.y = 0.14;
  rangeRing.renderOrder = 14;
  originGroup.add(rangeRing);

  const aoeDiscGeo = new THREE.CircleGeometry(0.96, 48);
  aoeDiscGeo.rotateX(-Math.PI / 2);
  const aoeDisc = new THREE.Mesh(aoeDiscGeo, fillMat);
  aoeDisc.position.y = 0.12;
  aoeDisc.renderOrder = 13;
  originGroup.add(aoeDisc);

  // 2. Directional Aim Lane / Cone (aligned along +Z so rotation.y = atan2(dirX, dirZ))
  const laneGroup = new THREE.Group();
  originGroup.add(laneGroup);

  // Unit-length shaft from z=0.05 to z=0.82 (scaled along Z by range, X by width)
  const shaftGeo = new THREE.PlaneGeometry(1.0, 0.78);
  shaftGeo.rotateX(-Math.PI / 2);
  shaftGeo.translate(0, 0.15, 0.44);
  const shaftMesh = new THREE.Mesh(shaftGeo, fillMat);
  shaftMesh.renderOrder = 14;
  laneGroup.add(shaftMesh);

  // Crisp left & right lane rails
  const railGeo = new THREE.PlaneGeometry(0.06, 0.78);
  railGeo.rotateX(-Math.PI / 2);
  railGeo.translate(0, 0.16, 0.44);
  const leftRail = new THREE.Mesh(railGeo, ringMat);
  leftRail.position.x = -0.48;
  leftRail.renderOrder = 15;
  laneGroup.add(leftRail);
  const rightRail = new THREE.Mesh(railGeo, ringMat);
  rightRail.position.x = 0.48;
  rightRail.renderOrder = 15;
  laneGroup.add(rightRail);

  // Forward arrowhead chevron tip (from z=0.82 to z=1.02)
  const arrowShape = new THREE.Shape();
  arrowShape.moveTo(0, 0.22);
  arrowShape.lineTo(-0.66, -0.02);
  arrowShape.lineTo(-0.34, -0.02);
  arrowShape.lineTo(0, 0.1);
  arrowShape.lineTo(0.34, -0.02);
  arrowShape.lineTo(0.66, -0.02);
  arrowShape.closePath();
  const arrowGeo = new THREE.ShapeGeometry(arrowShape);
  arrowGeo.rotateX(Math.PI / 2);
  arrowGeo.translate(0, 0.17, 0.84);
  const arrowTip = new THREE.Mesh(arrowGeo, tipMat);
  arrowTip.renderOrder = 16;
  laneGroup.add(arrowTip);

  // 3. Movable Leap Landing Target Group (world space)
  const leapGroup = new THREE.Group();
  group.add(leapGroup);

  const leapRingGeo = new THREE.RingGeometry(0.88, 1.0, 40);
  leapRingGeo.rotateX(-Math.PI / 2);
  const leapRing = new THREE.Mesh(leapRingGeo, ringMat);
  leapRing.position.y = 0.16;
  leapRing.renderOrder = 15;
  leapGroup.add(leapRing);

  const leapFillGeo = new THREE.CircleGeometry(0.88, 36);
  leapFillGeo.rotateX(-Math.PI / 2);
  const leapFill = new THREE.Mesh(leapFillGeo, fillMat);
  leapFill.position.y = 0.14;
  leapFill.renderOrder = 14;
  leapGroup.add(leapFill);

  const leapCrossGeo = new THREE.RingGeometry(0.18, 0.3, 4);
  leapCrossGeo.rotateX(-Math.PI / 2);
  const leapCross = new THREE.Mesh(leapCrossGeo, tipMat);
  leapCross.position.y = 0.18;
  leapCross.renderOrder = 16;
  leapGroup.add(leapCross);

  return {
    group,
    updateState({
      visible,
      px,
      py,
      pz,
      shape,
      dirX,
      dirZ,
      range,
      radius,
      leapX,
      leapY,
      leapZ,
      isUltimate,
      cancelled,
      time,
    }) {
      group.visible = visible;
      if (!visible) return;

      originGroup.position.set(px, py + 0.04, pz);

      const mainHex = cancelled
        ? '#EF4444'
        : isUltimate
          ? '#F59E0B'
          : shape === 'dash'
            ? '#E7D5B8'
            : '#38BDF8';
      const tipHex = cancelled
        ? '#FCA5A5'
        : isUltimate
          ? '#FEF08A'
          : '#E0F2FE';

      ringMat.color.set(mainHex);
      fillMat.color.set(mainHex);
      tipMat.color.set(tipHex);
      fillMat.opacity = cancelled ? 0.28 : 0.2;

      const pulse = 1 + Math.sin(time * 7.5) * 0.025;
      const outerScale = shape === 'aoe' ? radius : range;
      rangeRing.visible = true;
      rangeRing.scale.setScalar(Math.max(1.5, outerScale) * pulse);
      rangeRing.rotation.y = time * 0.45;

      if (shape === 'aoe') {
        aoeDisc.visible = true;
        aoeDisc.scale.setScalar(Math.max(1.5, radius));
        laneGroup.visible = false;
        leapGroup.visible = false;
      } else if (shape === 'cone' || shape === 'dash') {
        aoeDisc.visible = false;
        leapGroup.visible = false;
        laneGroup.visible = true;
        const heading = Math.atan2(dirX, dirZ);
        laneGroup.rotation.y = heading;
        const laneWidth = shape === 'dash' ? 1.55 : Math.max(2.1, radius * 0.72);
        laneGroup.scale.set(laneWidth, 1, Math.max(2.5, range));
      } else {
        // 'leap' ground-targeted circle inside max range boundary
        aoeDisc.visible = false;
        laneGroup.visible = false;
        leapGroup.visible = true;
        leapGroup.position.set(
          leapX ?? px,
          (leapY ?? py) + 0.06,
          leapZ ?? pz,
        );
        const r = Math.max(1.8, radius);
        leapRing.scale.setScalar(r * pulse);
        leapFill.scale.setScalar(r);
        leapCross.scale.setScalar(r * 0.55);
        leapCross.rotation.y = time * 2.2;
      }
    },
    dispose() {
      rangeRingGeo.dispose();
      aoeDiscGeo.dispose();
      shaftGeo.dispose();
      railGeo.dispose();
      arrowGeo.dispose();
      leapRingGeo.dispose();
      leapFillGeo.dispose();
      leapCrossGeo.dispose();
      ringMat.dispose();
      fillMat.dispose();
      tipMat.dispose();
    },
  };
}

