import * as THREE from 'three';

interface SlashEffect {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  age: number;
  duration: number;
  baseScale: number;
  endScale: number;
  spinSpeed: number;
  startRotY: number;
  rollAngle: number;
  pitchAngle: number;
}

interface ShockwaveEffect {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  age: number;
  duration: number;
  startScale: number;
  endScale: number;
}

interface SparkParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  duration: number;
  size: number;
  gravity: number;
  r: number;
  g: number;
  b: number;
}

interface PillarEffect {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  age: number;
  duration: number;
  startScale: number;
  endScale: number;
}

const MAX_SLASHES = 16;
const MAX_SHOCKWAVES = 14;
const MAX_PILLARS = 4;
const MAX_PARTICLES = 220;

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

export class CombatVfxSystem {
  public readonly group = new THREE.Group();
  private slashes: SlashEffect[] = [];
  private shockwaves: ShockwaveEffect[] = [];
  private pillars: PillarEffect[] = [];
  private particles: SparkParticle[] = [];

  private slashGeo: THREE.RingGeometry;
  private fullRingGeo: THREE.RingGeometry;
  private shockwaveGeo: THREE.RingGeometry;
  private pillarGeo: THREE.CylinderGeometry;
  private particleGeo: THREE.OctahedronGeometry;
  private particleMat: THREE.MeshBasicMaterial;
  private particleMesh: THREE.InstancedMesh;

  constructor() {
    // Partial crescent arc for melee swings & vertical slams
    this.slashGeo = new THREE.RingGeometry(0.68, 1.58, 22, 1, -1.15, 2.3);
    this.slashGeo.rotateX(-Math.PI / 2);

    // Full 360 ring for whirlwind / tail shatter
    this.fullRingGeo = new THREE.RingGeometry(0.95, 1.78, 32);
    this.fullRingGeo.rotateX(-Math.PI / 2);

    for (let i = 0; i < MAX_SLASHES; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: '#F59E0B',
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const mesh = new THREE.Mesh(this.slashGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.slashes.push({
        mesh,
        mat,
        active: false,
        age: 0,
        duration: 0.25,
        baseScale: 1,
        endScale: 2,
        spinSpeed: 8,
        startRotY: 0,
        rollAngle: 0,
        pitchAngle: 0,
      });
    }

    this.shockwaveGeo = new THREE.RingGeometry(0.76, 1.15, 32);
    this.shockwaveGeo.rotateX(-Math.PI / 2);

    for (let i = 0; i < MAX_SHOCKWAVES; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: '#E59A2B',
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const mesh = new THREE.Mesh(this.shockwaveGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.shockwaves.push({
        mesh,
        mat,
        active: false,
        age: 0,
        duration: 0.45,
        startScale: 1,
        endScale: 8,
      });
    }

    this.pillarGeo = new THREE.CylinderGeometry(0.42, 1.35, 9.5, 16, 1, true);
    this.pillarGeo.translate(0, 4.75, 0);

    for (let i = 0; i < MAX_PILLARS; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: '#F97316',
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const mesh = new THREE.Mesh(this.pillarGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.pillars.push({
        mesh,
        mat,
        active: false,
        age: 0,
        duration: 0.65,
        startScale: 1,
        endScale: 3.4,
      });
    }

    this.particleGeo = new THREE.OctahedronGeometry(0.16, 0);
    this.particleMat = new THREE.MeshBasicMaterial({
      color: '#FFFFFF',
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.particleMesh = new THREE.InstancedMesh(
      this.particleGeo,
      this.particleMat,
      MAX_PARTICLES,
    );
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleMesh.frustumCulled = false;

    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: -50,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        duration: 0.4,
        size: 0,
        gravity: 14,
        r: 1,
        g: 1,
        b: 1,
      });
      _dummy.position.set(0, -100, 0);
      _dummy.scale.setScalar(0);
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
      _color.setRGB(1, 1, 1);
      this.particleMesh.setColorAt(i, _color);
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) {
      this.particleMesh.instanceColor.needsUpdate = true;
    }
    this.group.add(this.particleMesh);
  }

  public spawnSlash(opts: {
    x: number;
    y: number;
    z: number;
    heading: number;
    color: string;
    scale: number;
    comboStep: number;
    fullCircle?: boolean;
    duration?: number;
  }): void {
    const slot = this.slashes.find((s) => !s.active) ?? this.slashes[0];
    slot.active = true;
    slot.age = 0;
    slot.duration = opts.duration ?? (opts.fullCircle ? 0.34 : 0.22);
    slot.baseScale = opts.scale * 0.72;
    slot.endScale = opts.scale * (opts.fullCircle ? 1.72 : 1.38);
    slot.mat.color.set(opts.color);
    slot.mat.opacity = 0.92;
    slot.mesh.geometry = opts.fullCircle ? this.fullRingGeo : this.slashGeo;

    // Orient crescent forward along attacker's +Z heading
    const baseYaw = opts.heading - Math.PI * 0.5;
    if (opts.fullCircle) {
      slot.startRotY = baseYaw;
      slot.spinSpeed = 14.5;
      slot.rollAngle = 0.08;
      slot.pitchAngle = 0;
    } else if (opts.comboStep === 1) {
      slot.startRotY = baseYaw - 0.85;
      slot.spinSpeed = 9.5;
      slot.rollAngle = 0.28;
      slot.pitchAngle = 0.14;
    } else if (opts.comboStep === 2) {
      slot.startRotY = baseYaw + 0.85;
      slot.spinSpeed = -10.2;
      slot.rollAngle = -0.32;
      slot.pitchAngle = 0.12;
    } else {
      // Combo 3 / Heavy vertical overhead cleave
      slot.startRotY = baseYaw - 0.35;
      slot.spinSpeed = 6.2;
      slot.rollAngle = 0.65;
      slot.pitchAngle = 0.24;
    }

    slot.mesh.position.set(opts.x, opts.y, opts.z);
    slot.mesh.rotation.set(slot.pitchAngle, slot.startRotY, slot.rollAngle);
    slot.mesh.scale.setScalar(slot.baseScale);
    slot.mesh.visible = true;
  }

  public spawnShockwave(opts: {
    x: number;
    y: number;
    z: number;
    color: string;
    startScale: number;
    endScale: number;
    duration?: number;
  }): void {
    const slot = this.shockwaves.find((s) => !s.active) ?? this.shockwaves[0];
    slot.active = true;
    slot.age = 0;
    slot.duration = opts.duration ?? 0.45;
    slot.startScale = opts.startScale;
    slot.endScale = opts.endScale;
    slot.mat.color.set(opts.color);
    slot.mat.opacity = 0.88;
    slot.mesh.position.set(opts.x, opts.y + 0.16, opts.z);
    slot.mesh.rotation.set(0, 0, 0);
    slot.mesh.scale.setScalar(opts.startScale);
    slot.mesh.visible = true;
  }

  /**
   * Spawns a directional 3D Wuxia Qi / Sonic Boom ring oriented perpendicular
   * to the strike, kick, palm blast, or aerial Qinggong vault vector.
   */
  public spawnSonicAirRing(opts: {
    x: number;
    y: number;
    z: number;
    dirX: number;
    dirY?: number;
    dirZ: number;
    color: string;
    startScale?: number;
    endScale: number;
    duration?: number;
  }): void {
    const slot = this.shockwaves.find((s) => !s.active) ?? this.shockwaves[0];
    slot.active = true;
    slot.age = 0;
    slot.duration = opts.duration ?? 0.36;
    slot.startScale = opts.startScale ?? 0.55;
    slot.endScale = opts.endScale;
    slot.mat.color.set(opts.color);
    slot.mat.opacity = 0.94;
    slot.mesh.position.set(opts.x, opts.y, opts.z);

    // shockwaveGeo has local normal along +Y; align +Y with (dirX, dirY, dirZ)
    const dx = opts.dirX;
    const dy = opts.dirY ?? 0;
    const dz = opts.dirZ;
    const len = Math.hypot(dx, dy, dz) || 1;
    _dummy.position.set(0, 0, 0);
    _dummy.up.set(0, 1, 0);
    _dummy.lookAt(dx / len, dy / len, dz / len);
    slot.mesh.quaternion.copy(_dummy.quaternion);
    slot.mesh.rotateX(Math.PI / 2);

    slot.mesh.scale.setScalar(slot.startScale);
    slot.mesh.visible = true;
  }

  public spawnCrossSlash(opts: {
    x: number;
    y: number;
    z: number;
    heading: number;
    color: string;
    scale: number;
  }): void {
    this.spawnSlash({
      x: opts.x,
      y: opts.y,
      z: opts.z,
      heading: opts.heading,
      color: opts.color,
      scale: opts.scale,
      comboStep: 1,
      duration: 0.24,
    });
    this.spawnSlash({
      x: opts.x,
      y: opts.y + 0.15,
      z: opts.z,
      heading: opts.heading,
      color: '#FEF08A',
      scale: opts.scale * 0.92,
      comboStep: 2,
      duration: 0.24,
    });
  }

  public spawnMeteorPillar(opts: {
    x: number;
    y: number;
    z: number;
    color?: string;
    scale?: number;
    duration?: number;
  }): void {
    const slot = this.pillars.find((p) => !p.active) ?? this.pillars[0];
    slot.active = true;
    slot.age = 0;
    slot.duration = opts.duration ?? 0.68;
    const sc = opts.scale ?? 1.0;
    slot.startScale = 0.85 * sc;
    slot.endScale = 3.2 * sc;
    slot.mat.color.set(opts.color ?? '#F97316');
    slot.mat.opacity = 0.86;
    slot.mesh.position.set(opts.x, opts.y, opts.z);
    slot.mesh.scale.set(slot.startScale, 1.0, slot.startScale);
    slot.mesh.visible = true;
  }

  public spawnBurst(opts: {
    x: number;
    y: number;
    z: number;
    color: string;
    secondaryColor?: string;
    count: number;
    speed: number;
    upwardBias?: number;
    size?: number;
    duration?: number;
    gravity?: number;
  }): void {
    const c1 = new THREE.Color(opts.color);
    const c2 = opts.secondaryColor ? new THREE.Color(opts.secondaryColor) : c1;
    const upward = opts.upwardBias ?? 4.5;
    const baseSize = opts.size ?? 1.0;
    const baseDur = opts.duration ?? 0.46;
    const grav = opts.gravity ?? 15.5;

    let spawned = 0;
    for (let i = 0; i < MAX_PARTICLES && spawned < opts.count; i++) {
      const p = this.particles[i];
      if (p.active) continue;
      p.active = true;
      p.age = 0;
      p.duration = baseDur * (0.72 + Math.random() * 0.52);
      const a = Math.random() * Math.PI * 2;
      const spd = opts.speed * (0.45 + Math.random() * 0.78);
      p.x = opts.x + (Math.random() - 0.5) * 0.6;
      p.y = opts.y + (Math.random() - 0.3) * 0.6;
      p.z = opts.z + (Math.random() - 0.5) * 0.6;
      p.vx = Math.cos(a) * spd;
      p.vz = Math.sin(a) * spd;
      p.vy = upward * (0.55 + Math.random() * 0.85);
      p.size = baseSize * (0.65 + Math.random() * 0.85);
      p.gravity = grav;
      const pick = Math.random() < 0.5 ? c1 : c2;
      p.r = pick.r;
      p.g = pick.g;
      p.b = pick.b;
      spawned++;
    }
  }

  public update(dt: number): void {
    // 1. Update Slash Arcs
    for (let i = 0; i < this.slashes.length; i++) {
      const s = this.slashes[i];
      if (!s.active) continue;
      s.age += dt;
      const t = s.age / s.duration;
      if (t >= 1) {
        s.active = false;
        s.mesh.visible = false;
        continue;
      }
      const easeOut = 1 - (1 - t) * (1 - t);
      s.mesh.scale.setScalar(
        s.baseScale + (s.endScale - s.baseScale) * easeOut,
      );
      s.mesh.rotation.y = s.startRotY + s.spinSpeed * s.age;
      s.mat.opacity = Math.max(0, (1 - t) * (1 - t) * 0.95);
    }

    // 2. Update Shockwaves
    for (let i = 0; i < this.shockwaves.length; i++) {
      const w = this.shockwaves[i];
      if (!w.active) continue;
      w.age += dt;
      const t = w.age / w.duration;
      if (t >= 1) {
        w.active = false;
        w.mesh.visible = false;
        continue;
      }
      const ease = 1 - Math.pow(1 - t, 3);
      w.mesh.scale.setScalar(w.startScale + (w.endScale - w.startScale) * ease);
      w.mat.opacity = Math.max(0, (1 - t) * 0.88);
    }

    // 2b. Update Blazing Meteor Pillars
    for (let i = 0; i < this.pillars.length; i++) {
      const p = this.pillars[i];
      if (!p.active) continue;
      p.age += dt;
      const t = p.age / p.duration;
      if (t >= 1) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      const ease = 1 - Math.pow(1 - t, 2.5);
      const rad = p.startScale + (p.endScale - p.startScale) * ease;
      const heightScale = 1.25 - t * 0.45;
      p.mesh.scale.set(rad, Math.max(0.2, heightScale), rad);
      p.mesh.rotation.y += dt * 4.5;
      p.mat.opacity = Math.max(0, (1 - t) * (1 - t) * 0.88);
    }

    // 3. Update Instanced Spark/Ember/Blood Particles
    let dirty = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      dirty = true;
      p.age += dt;
      const t = p.age / p.duration;
      if (t >= 1) {
        p.active = false;
        _dummy.position.set(0, -100, 0);
        _dummy.scale.setScalar(0);
        _dummy.updateMatrix();
        this.particleMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      p.vy -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const scale = p.size * (1 - t * 0.88);
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(p.age * 7, p.age * 5, p.age * 4);
      _dummy.scale.setScalar(Math.max(0.01, scale));
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);

      const fade = 1 - t * 0.45;
      _color.setRGB(p.r * fade, p.g * fade, p.b * fade);
      this.particleMesh.setColorAt(i, _color);
    }

    if (dirty) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) {
        this.particleMesh.instanceColor.needsUpdate = true;
      }
    }
  }

  public dispose(): void {
    this.slashGeo.dispose();
    this.fullRingGeo.dispose();
    this.shockwaveGeo.dispose();
    this.pillarGeo.dispose();
    this.particleGeo.dispose();
    this.particleMat.dispose();
    this.slashes.forEach((s) => s.mat.dispose());
    this.shockwaves.forEach((w) => w.mat.dispose());
    this.pillars.forEach((p) => p.mat.dispose());
  }
}

/**
 * Diablo III-style vertical golden/crimson light pillar for loot drops.
 */
export function createLootBeam(isElite: boolean): THREE.Group {
  const group = new THREE.Group();
  const beamHeight = isElite ? 11.5 : 5.8;
  const beamColor = isElite ? '#F59E0B' : '#DC6B38';
  const coreColor = isElite ? '#FEF08A' : '#FDBA74';

  const outerGeo = new THREE.CylinderGeometry(
    isElite ? 0.14 : 0.08,
    isElite ? 0.56 : 0.34,
    beamHeight,
    12,
    1,
    true,
  );
  outerGeo.translate(0, beamHeight * 0.5, 0);
  const outerMat = new THREE.MeshBasicMaterial({
    color: beamColor,
    transparent: true,
    opacity: isElite ? 0.42 : 0.28,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const outer = new THREE.Mesh(outerGeo, outerMat);
  group.add(outer);

  const coreGeo = new THREE.CylinderGeometry(
    0.04,
    isElite ? 0.2 : 0.12,
    beamHeight * 0.92,
    8,
    1,
    true,
  );
  coreGeo.translate(0, beamHeight * 0.46, 0);
  const coreMat = new THREE.MeshBasicMaterial({
    color: coreColor,
    transparent: true,
    opacity: isElite ? 0.72 : 0.46,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const core = new THREE.Mesh(coreGeo, coreMat);
  group.add(core);

  const haloGeo = new THREE.RingGeometry(0.45, isElite ? 1.25 : 0.85, 24);
  haloGeo.rotateX(-Math.PI / 2);
  const haloMat = new THREE.MeshBasicMaterial({
    color: beamColor,
    transparent: true,
    opacity: isElite ? 0.65 : 0.4,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const halo = new THREE.Mesh(haloGeo, haloMat);
  halo.position.y = 0.08;
  group.add(halo);

  return group;
}

export function createEliteAuraRing(): THREE.Mesh {
  const geo = new THREE.RingGeometry(1.45, 1.85, 28);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    color: '#F59E0B',
    transparent: true,
    opacity: 0.58,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 0.09;
  return mesh;
}

export function createTelegraphRing(): THREE.Mesh {
  const geo = new THREE.RingGeometry(1.1, 1.95, 24);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    color: '#EF4444',
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 0.14;
  mesh.visible = false;
  return mesh;
}

/**
 * Rotating 3D golden-emerald runic barrier halo for Ironhide Aegis [G]
 */
export function createAegisShieldMesh(): THREE.Group {
  const group = new THREE.Group();

  const outerRingGeo = new THREE.TorusGeometry(2.15, 0.08, 10, 32);
  outerRingGeo.rotateX(Math.PI / 2);
  const outerMat = new THREE.MeshBasicMaterial({
    color: '#34D399',
    transparent: true,
    opacity: 0.75,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const outerRing = new THREE.Mesh(outerRingGeo, outerMat);
  outerRing.position.y = 1.45;
  group.add(outerRing);

  const innerRingGeo = new THREE.TorusGeometry(1.75, 0.06, 8, 24);
  innerRingGeo.rotateX(Math.PI / 2);
  const innerMat = new THREE.MeshBasicMaterial({
    color: '#F5C16C',
    transparent: true,
    opacity: 0.68,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const innerRing = new THREE.Mesh(innerRingGeo, innerMat);
  innerRing.position.y = 0.72;
  group.add(innerRing);

  const domeGeo = new THREE.CylinderGeometry(2.05, 2.25, 1.9, 20, 1, true);
  const domeMat = new THREE.MeshBasicMaterial({
    color: '#10B981',
    transparent: true,
    opacity: 0.22,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const dome = new THREE.Mesh(domeGeo, domeMat);
  dome.position.y = 1.1;
  group.add(dome);

  group.visible = false;
  return group;
}
