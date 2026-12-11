import * as THREE from 'three';
import { DinosaurRig } from './dinoModel';
import { getTerrainHeight, getTerrainNormal, WATER_LEVEL } from './terrain';
import { MartialStanceId, PhysicsIkConfig } from './types';

export interface FootIkChannel {
  id: 'legL' | 'legR' | 'frontLegL' | 'frontLegR';
  upper: THREE.Group;
  lower: THREE.Group;
  bendSign: 1 | -1;
  phaseOffset: number;
  restLocalX: number;
  restLocalZ: number;
  plantedWorld: THREE.Vector3;
  stepStartWorld: THREE.Vector3;
  stepGoalWorld: THREE.Vector3;
  currentWorld: THREE.Vector3;
  stepProgress: number; // 0..1
  swingPhaseT: number; // 0..1 during airborne swing, 0 during stance
  swingArcLift: number;
  isStepping: boolean;
  grounded: boolean;
  initialized: boolean;
  // Gizmo diagnostic outputs (updated in world space each solve)
  debugHipWorld: THREE.Vector3;
  debugKneeWorld: THREE.Vector3;
  debugFootWorld: THREE.Vector3;
  debugPoleWorld: THREE.Vector3;
  debugTargetWorld: THREE.Vector3;
}

export interface DinoIkState {
  feet: FootIkChannel[];
  gaitPhase: number;
  lastHeading: number;
  pelvisOffsetY: number;
  slopePitch: number;
  slopeRoll: number;
  lookYaw: number;
  lookPitch: number;
  lookActive: boolean;
  lookOriginWorld: THREE.Vector3;
  lookTargetWorld: THREE.Vector3;
  combatReachActive: boolean;
  combatOriginWorld: THREE.Vector3;
  combatTargetWorld: THREE.Vector3;
  martialStance: MartialStanceId;
  martialKickActive: boolean;
  martialKickFootWorld: THREE.Vector3;
  // 4-node world-space FABRIK + Verlet tail chain
  tailNodes: [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3];
  tailPrev: [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3];
  tailSegLens: [number, number, number];
  tailInitialized: boolean;
  groundedCount: number;
  totalFeet: number;
}

export interface DinoIkSolveInput {
  dt: number;
  heading: number;
  scale: number;
  vx: number;
  vy: number;
  vz: number;
  animSpeedRatio?: number;
  grounded: boolean;
  submergedRatio: number;
  airborneAnim: boolean;
  tailWhipActive: boolean;
  lookTarget: THREE.Vector3 | null;
  combatTarget: THREE.Vector3 | null;
  combatReachStrength: number; // 0..1 envelope during strike/heavy/flurry/execute
  martialKickProgress?: number; // 0..1 active Wuxia flying kick / claw strike arc
  martialKickSide?: 1 | -1; // +1 right leg kick, -1 left leg kick
  parryDeflectProgress?: number; // 0..1 Tai Chi Ironhide parry brace & redirect
  hitReactStrength?: number; // 0..1 physical impact whiplash
  config: PhysicsIkConfig;
}

// ============================================================================
// ZERO-GC MODULE SCRATCH OBJECTS
// ============================================================================

const _normal = new THREE.Vector3();
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _vD = new THREE.Vector3();
const _localTarget = new THREE.Vector3();
const _invBodyMatrix = new THREE.Matrix4();
const _invTailMatrix = new THREE.Matrix4();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function damp(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

function makeFootChannel(
  id: FootIkChannel['id'],
  upper: THREE.Group,
  lower: THREE.Group,
  bendSign: 1 | -1,
  phaseOffset: number,
  restFootOffsetZ: number,
): FootIkChannel {
  return {
    id,
    upper,
    lower,
    bendSign,
    phaseOffset,
    restLocalX: upper.position.x,
    restLocalZ: upper.position.z + restFootOffsetZ,
    plantedWorld: new THREE.Vector3(),
    stepStartWorld: new THREE.Vector3(),
    stepGoalWorld: new THREE.Vector3(),
    currentWorld: new THREE.Vector3(),
    stepProgress: 1,
    swingPhaseT: 0,
    swingArcLift: 0,
    isStepping: false,
    grounded: true,
    initialized: false,
    debugHipWorld: new THREE.Vector3(),
    debugKneeWorld: new THREE.Vector3(),
    debugFootWorld: new THREE.Vector3(),
    debugPoleWorld: new THREE.Vector3(),
    debugTargetWorld: new THREE.Vector3(),
  };
}

export function createDinoIkState(rig: DinosaurRig): DinoIkState {
  const m = rig.ikMetrics;
  const hindFootOffsetZ = m.kneeOffsetZ * 0.72;
  const feet: FootIkChannel[] = [
    makeFootChannel('legL', rig.legL, rig.legKneeL, m.kneeBendSign, 0, hindFootOffsetZ),
    makeFootChannel('legR', rig.legR, rig.legKneeR, m.kneeBendSign, Math.PI, hindFootOffsetZ),
  ];
  if (
    rig.quadruped &&
    rig.frontLegL &&
    rig.frontLegR &&
    rig.frontLegKneeL &&
    rig.frontLegKneeR
  ) {
    // 4-beat lateral-sequence diagonal quadruped phase offsets
    feet.push(
      makeFootChannel('frontLegL', rig.frontLegL, rig.frontLegKneeL, -1, Math.PI * 0.55, -0.05),
      makeFootChannel('frontLegR', rig.frontLegR, rig.frontLegKneeR, -1, Math.PI * 1.55, -0.05),
    );
  }

  const baseHalf = Math.max(0.35, m.tailBaseLen * 0.5);
  return {
    feet,
    gaitPhase: 0,
    lastHeading: 0,
    pelvisOffsetY: 0,
    slopePitch: 0,
    slopeRoll: 0,
    lookYaw: 0,
    lookPitch: 0,
    lookActive: false,
    lookOriginWorld: new THREE.Vector3(),
    lookTargetWorld: new THREE.Vector3(),
    combatReachActive: false,
    combatOriginWorld: new THREE.Vector3(),
    combatTargetWorld: new THREE.Vector3(),
    martialStance: 'neutral',
    martialKickActive: false,
    martialKickFootWorld: new THREE.Vector3(),
    tailNodes: [
      new THREE.Vector3(),
      new THREE.Vector3(),
      new THREE.Vector3(),
      new THREE.Vector3(),
    ],
    tailPrev: [
      new THREE.Vector3(),
      new THREE.Vector3(),
      new THREE.Vector3(),
      new THREE.Vector3(),
    ],
    tailSegLens: [baseHalf, baseHalf, Math.max(0.4, m.tailTipLen)],
    tailInitialized: false,
    groundedCount: feet.length,
    totalFeet: feet.length,
  };
}

export function resetDinoIkState(state: DinoIkState): void {
  for (let i = 0; i < state.feet.length; i++) {
    state.feet[i].initialized = false;
    state.feet[i].isStepping = false;
    state.feet[i].stepProgress = 1;
    state.feet[i].swingPhaseT = 0;
    state.feet[i].swingArcLift = 0;
  }
  state.tailInitialized = false;
  state.pelvisOffsetY = 0;
  state.slopePitch = 0;
  state.slopeRoll = 0;
  state.lookYaw = 0;
  state.lookPitch = 0;
  state.lookActive = false;
  state.combatReachActive = false;
}

// ============================================================================
// 2-BONE ANALYTIC LEG IK SOLVER (LAW OF COSINES + DIGITIGRADE SWING FLEXION)
// ============================================================================

function solveTwoBoneLegChannel(
  rig: DinosaurRig,
  channel: FootIkChannel,
  footTargetWorld: THREE.Vector3,
  blendWeight: number,
  invBodyMatrix: THREE.Matrix4,
): void {
  const m = rig.ikMetrics;
  const isFrontQuad = channel.id === 'frontLegL' || channel.id === 'frontLegR';
  const L1 = isFrontQuad ? m.upperLegLen * 0.92 : m.upperLegLen;
  const L2 = isFrontQuad ? m.lowerLegLen * 0.92 : m.lowerLegLen;

  // Transform desired world foot target into bodyPivot local space
  _localTarget.copy(footTargetWorld).applyMatrix4(invBodyMatrix);

  // Relative offset from hip pivot inside bodyPivot space
  const dx = _localTarget.x - channel.upper.position.x;
  const dy = _localTarget.y - channel.upper.position.y;
  const dz = _localTarget.z - channel.upper.position.z;

  // Lateral splay (rotation around +Z moves (0,-1,0) toward +X)
  // During high martial side-kicks (dy >= -0.15), allow wider kung-fu hip abduction roll
  const isHighKick = dy > -0.25 * (L1 + L2);
  const downClamped = Math.max(0.18, -dy);
  const rollLimit = isHighKick ? 0.82 : 0.24;
  const targetRollZ = clamp(Math.atan2(dx, downClamped) * (isHighKick ? 0.88 : 0.55), -rollLimit, rollLimit);

  // Sagittal (Z, -Y) 2-bone solve
  // Cap maxDist at 93.5% of (L1 + L2) so the knee NEVER hyper-extends into a 180-deg rigid stick!
  const down = -dy;
  const fwd = dz;
  const rawDist = Math.hypot(fwd, down);
  const minDist = Math.abs(L1 - L2) + 0.14;
  const maxDist = (L1 + L2) * (isHighKick ? 0.96 : 0.935);
  const d = clamp(rawDist, minDist, maxDist);

  // Direction from straight-down (-Y) toward forward (+Z), allowing high aerial kicks where down <= 0
  const phiTarget = isHighKick ? Math.atan2(fwd, Math.max(-0.65, down)) : Math.atan2(fwd, Math.max(0.08, down));

  const cosBeta = clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1);
  const beta = Math.acos(cosBeta);

  const cosPsi = clamp((L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2), -1, 1);
  const psi = Math.acos(cosPsi);

  const bendSign = channel.bendSign;
  const phi1 = phiTarget + bendSign * beta;
  const deltaPhi2 = -bendSign * (Math.PI - psi);

  // Account for rest-pose built-in knee forward offset
  const kOffZ = isFrontQuad ? -0.05 : m.kneeOffsetZ;
  const kOffY = isFrontQuad ? -L1 : m.kneeOffsetY;
  const phi1Rest = Math.atan2(kOffZ, Math.max(0.05, -kOffY));
  const phi2Rest = Math.atan2(-kOffZ, Math.max(0.05, L2));
  const restRel2 = phi2Rest - phi1Rest;

  // During airborne swing recovery, add digitigrade knee fold & hip drive so the shin tucks
  // under the thigh and whips forward right before heel-strike
  let swingHipDrive = 0;
  let swingKneeFold = 0;
  if (channel.isStepping && channel.swingPhaseT > 0.01) {
    const st = channel.swingPhaseT;
    const foldEnv = Math.sin(st * Math.PI) * (1.12 - 0.35 * st);
    const whipExtend = st > 0.65 ? Math.sin(((st - 0.65) / 0.35) * Math.PI * 0.5) : 0;
    swingHipDrive = -foldEnv * (isFrontQuad ? 0.16 : 0.24);
    swingKneeFold =
      (foldEnv * (isFrontQuad ? 0.32 : 0.46) - whipExtend * 0.22) * bendSign;
  }

  // Three.js rotation.x = -phi (right-hand rule around +X maps (0,-1,0) -> (0,-cos,-sin))
  const hipLimit = isHighKick ? 1.65 : 1.22;
  const solvedHipX = clamp(-(phi1 - phi1Rest) + swingHipDrive, -hipLimit, hipLimit);
  const solvedKneeX = clamp(-(deltaPhi2 - restRel2) + swingKneeFold, -1.42, 1.48);

  // Blend solved IK angles with procedural biomechanical gait
  const w = clamp(blendWeight, 0, 1);
  channel.upper.rotation.x = channel.upper.rotation.x * (1 - w) + solvedHipX * w;
  channel.upper.rotation.z = channel.upper.rotation.z * (1 - w) + targetRollZ * w;
  channel.lower.rotation.x = channel.lower.rotation.x * (1 - w) + solvedKneeX * w;
}

// ============================================================================
// MAIN PROCEDURAL IK SOLVER POST-PASS (WITH WUXIA MARTIAL ARTS CHOREOGRAPHY)
// ============================================================================

export function solveDinosaurIk(
  rig: DinosaurRig,
  state: DinoIkState,
  input: DinoIkSolveInput,
): void {
  const cfg = input.config;
  const dt = clamp(input.dt, 0.001, 0.05);
  const scale = Math.max(0.35, input.scale);

  if (!cfg.ikEnabled) {
    state.pelvisOffsetY = damp(state.pelvisOffsetY, 0, 10, dt);
    state.slopePitch = damp(state.slopePitch, 0, 10, dt);
    state.slopeRoll = damp(state.slopeRoll, 0, 10, dt);
    state.lookActive = false;
    state.combatReachActive = false;
    state.martialKickActive = false;
    state.martialStance = 'neutral';
    state.groundedCount = input.grounded ? state.totalFeet : 0;
    return;
  }

  const rootPos = rig.root.position;
  const sinH = Math.sin(input.heading);
  const cosH = Math.cos(input.heading);
  _forward.set(sinH, 0, cosH);
  _right.set(cosH, 0, -sinH);

  const wuxiaEnabled = cfg.wuxiaCombatEnabled !== false;
  const kickWeightCfg = clamp(cfg.martialKickIkWeight ?? 1.0, 0, 1.5);
  const rawKickProg = wuxiaEnabled ? clamp(input.martialKickProgress ?? 0, 0, 1) : 0;
  const kickEnv = rawKickProg > 0.02 && !rig.quadruped ? Math.sin(rawKickProg * Math.PI) : 0;
  const kickSide: 1 | -1 = input.martialKickSide ?? 1;
  const kickFootId: FootIkChannel['id'] = kickSide > 0 ? 'legR' : 'legL';
  const parryEnv = wuxiaEnabled ? clamp(input.parryDeflectProgress ?? 0, 0, 1) : 0;
  const hitReactEnv = clamp(input.hitReactStrength ?? 0, 0, 1);

  if (parryEnv > 0.15) {
    state.martialStance = 'tai_chi_deflect';
  } else if (input.airborneAnim && (kickEnv > 0.1 || input.combatReachStrength > 0.1)) {
    state.martialStance = 'qinggong_vault';
  } else if (input.tailWhipActive || kickEnv > 0.2) {
    state.martialStance = 'whirlwind_kick';
  } else if (input.combatReachStrength > 0.12) {
    state.martialStance = 'dragon_claw';
  } else {
    state.martialStance = 'neutral';
  }

  // --------------------------------------------------------------------------
  // 1. TERRAIN SLOPE ALIGNMENT & WUXIA TORSO COUNTER-BALANCE
  // --------------------------------------------------------------------------
  const speedHoriz = Math.hypot(input.vx, input.vz);
  let yawDelta = input.heading - state.lastHeading;
  while (yawDelta > Math.PI) yawDelta -= Math.PI * 2;
  while (yawDelta < -Math.PI) yawDelta += Math.PI * 2;
  state.lastHeading = input.heading;
  const yawSpeed = (Math.abs(yawDelta) / dt) * 0.38 * scale;
  const effectiveWorldSpeed = speedHoriz + yawSpeed;

  const inDeepWater = input.submergedRatio > 0.35;
  const isAquaticFlipperRig =
    rig.species === 'mosasaurus' || rig.species === 'plesiosaurus';
  const isSkyRig =
    rig.species === 'pteranodon' || rig.species === 'quetzalcoatlus';
  const footActiveWeight = isAquaticFlipperRig
    ? 0
    : isSkyRig && input.airborneAnim
      ? 0
      : cfg.footIkWeight *
        (input.grounded && !input.airborneAnim && !inDeepWater ? 1 : 0.12);

  if (cfg.slopeAlignmentWeight > 0.01 && input.grounded && !inDeepWater) {
    getTerrainNormal(rootPos.x, rootPos.z, _normal);
    const fwdDot = _normal.dot(_forward);
    const rightDot = _normal.dot(_right);
    const rawSlopePitch = clamp(Math.asin(clamp(fwdDot, -0.65, 0.65)), -0.44, 0.44);
    const rawSlopeRoll = clamp(-Math.asin(clamp(rightDot, -0.55, 0.55)), -0.34, 0.34);

    state.slopePitch = damp(state.slopePitch, rawSlopePitch * cfg.slopeAlignmentWeight, 11, dt);
    state.slopeRoll = damp(state.slopeRoll, rawSlopeRoll * cfg.slopeAlignmentWeight, 11, dt);
  } else {
    state.slopePitch = damp(state.slopePitch, 0, 8, dt);
    state.slopeRoll = damp(state.slopeRoll, 0, 8, dt);
  }

  // Apply slope orientation + Wuxia martial arts counter-lean during high kicks or parries
  const martialCounterPitch =
    -kickEnv * 0.28 * kickWeightCfg - parryEnv * 0.14 - hitReactEnv * 0.24;
  const martialCounterRoll =
    -kickSide * kickEnv * 0.22 * kickWeightCfg + parryEnv * 0.12;
  const martialCounterYaw =
    -kickSide * kickEnv * 0.36 * kickWeightCfg + parryEnv * 0.28;

  rig.bodyPivot.rotation.x += state.slopePitch + martialCounterPitch;
  rig.bodyPivot.rotation.z += state.slopeRoll + martialCounterRoll;
  rig.bodyPivot.rotation.y += martialCounterYaw;

  // --------------------------------------------------------------------------
  // 2. PHASE-SYNCHRONIZED BIOMECHANICAL GAIT & WUXIA ROUNDHOUSE KICK IK
  // --------------------------------------------------------------------------
  const previewSpeedRatio = input.animSpeedRatio ?? 0;
  const inPlacePreview = effectiveWorldSpeed <= 0.18 && previewSpeedRatio > 0.14;
  const isLocomoting = effectiveWorldSpeed > 0.18 || inPlacePreview;

  // Normalized locomotion speed ratio (0..1.4)
  const refSpeed = Math.max(3.5, 7.8 * scale);
  const activeSpeedRatio = inPlacePreview
    ? previewSpeedRatio
    : clamp(effectiveWorldSpeed / refSpeed, 0, 1.45);

  if (isLocomoting) {
    const sp = rig.species;
    const baseIkFreq =
      sp === 'trex'
        ? 5.8
        : sp === 'raptor'
          ? 8.9
          : sp === 'spinosaurus'
            ? 6.1
            : sp === 'triceratops'
              ? 6.0
              : 6.8;
    const multIkFreq =
      sp === 'raptor' ? 5.6 : sp === 'triceratops' ? 3.8 : 4.2;
    const freq = inDeepWater ? 5.2 : baseIkFreq + activeSpeedRatio * multIkFreq;
    state.gaitPhase = (state.gaitPhase + dt * freq) % (Math.PI * 200);
  }

  // Unit stride travel direction in world XZ (blends velocity vector with heading)
  let strideDirX = _forward.x;
  let strideDirZ = _forward.z;
  if (speedHoriz > 0.18) {
    const vxNorm = input.vx / speedHoriz;
    const vzNorm = input.vz / speedHoriz;
    const bx = vxNorm * 0.78 + _forward.x * 0.22;
    const bz = vzNorm * 0.78 + _forward.z * 0.22;
    const bLen = Math.hypot(bx, bz) || 1;
    strideDirX = bx / bLen;
    strideDirZ = bz / bLen;
  }

  // Anterior/posterior stride reach from neutral hip ground projection
  const baseStrideReach =
    clamp(0.24 + activeSpeedRatio * 0.42, 0.22, 0.72) *
    scale *
    (rig.quadruped ? 0.82 : 1.0);

  let minFootGroundDelta = 0;
  let maxFootSpread = 0;
  let groundedFeet = 0;
  state.martialKickActive = false;

  for (let i = 0; i < state.feet.length; i++) {
    const f = state.feet[i];
    // Widen lateral horse-stance (Ma Bu) when parrying or locking in combat
    const stanceWidener = parryEnv > 0.05 ? 1 + parryEnv * 0.36 : 1.0;
    const localX = f.restLocalX * scale * stanceWidener;
    const localZ = f.restLocalZ * scale;

    // Neutral stance center under the hip in world space
    const restX = rootPos.x + _right.x * localX + _forward.x * localZ;
    const restZ = rootPos.z + _right.z * localX + _forward.z * localZ;
    const restY = getTerrainHeight(restX, restZ);

    if (!f.initialized) {
      const initOffset = Math.sin(f.phaseOffset) * 0.08 * scale;
      const ix = restX + _forward.x * initOffset;
      const iz = restZ + _forward.z * initOffset;
      const iy = getTerrainHeight(ix, iz);
      f.plantedWorld.set(ix, iy, iz);
      f.stepStartWorld.copy(f.plantedWorld);
      f.stepGoalWorld.copy(f.plantedWorld);
      f.currentWorld.copy(f.plantedWorld);
      f.stepProgress = 1;
      f.swingPhaseT = 0;
      f.swingArcLift = 0;
      f.isStepping = false;
      f.initialized = true;
    }

    // Check if this hind leg is executing a Wuxia Roundhouse / Flying Dragon Kick!
    const isMartialKickFoot =
      kickEnv > 0.06 && kickWeightCfg > 0.05 && f.id === kickFootId;

    if (isMartialKickFoot) {
      // Drive the kicking foot along a sweeping kung-fu crescent arc toward combatTarget (or high forward chest level)
      const kickArcAngle = (rawKickProg - 0.5) * Math.PI * 0.85 * kickSide;
      const maxLegReach =
        (rig.ikMetrics.upperLegLen + rig.ikMetrics.lowerLegLen) * 0.92 * scale;
      let goalX =
        rootPos.x +
        (_forward.x * Math.cos(kickArcAngle) + _right.x * Math.sin(kickArcAngle)) *
          maxLegReach *
          1.05;
      let goalZ =
        rootPos.z +
        (_forward.z * Math.cos(kickArcAngle) + _right.z * Math.sin(kickArcAngle)) *
          maxLegReach *
          1.05;
      let goalY = rootPos.y + (0.85 + kickEnv * 0.65) * scale;

      if (input.combatTarget) {
        // Aim kick directly toward opponent's chest/head joint clamped within anatomic leg reach
        const tdx = input.combatTarget.x - rootPos.x;
        const tdz = input.combatTarget.z - rootPos.z;
        const tDist = Math.hypot(tdx, tdz) || 1;
        const reachClamp = Math.min(tDist, maxLegReach * 1.12);
        const sideSweep = Math.cos(rawKickProg * Math.PI) * 0.42 * scale * kickSide;
        goalX =
          rootPos.x + (tdx / tDist) * reachClamp + _right.x * sideSweep;
        goalZ =
          rootPos.z + (tdz / tDist) * reachClamp + _right.z * sideSweep;
        goalY = THREE.MathUtils.lerp(
          restY + 0.35 * scale,
          Math.min(rootPos.y + 1.75 * scale, input.combatTarget.y + 0.15 * scale),
          kickEnv,
        );
      }

      f.currentWorld.set(
        THREE.MathUtils.lerp(restX, goalX, Math.min(1, kickEnv * kickWeightCfg)),
        THREE.MathUtils.lerp(restY, goalY, Math.min(1, kickEnv * kickWeightCfg)),
        THREE.MathUtils.lerp(restZ, goalZ, Math.min(1, kickEnv * kickWeightCfg)),
      );
      f.isStepping = true;
      f.swingPhaseT = rawKickProg;
      f.swingArcLift = f.currentWorld.y - restY;
      f.grounded = false;
      f.debugTargetWorld.copy(f.currentWorld);
      state.martialKickActive = true;
      state.martialKickFootWorld.copy(f.currentWorld);
      continue;
    }

    // Snap if teleported far away
    const distFromRestSq =
      (f.plantedWorld.x - restX) * (f.plantedWorld.x - restX) +
      (f.plantedWorld.z - restZ) * (f.plantedWorld.z - restZ);
    if (distFromRestSq > 18 * scale * scale) {
      f.plantedWorld.set(restX, restY, restZ);
      f.stepStartWorld.copy(f.plantedWorld);
      f.stepGoalWorld.copy(f.plantedWorld);
      f.currentWorld.copy(f.plantedWorld);
      f.isStepping = false;
      f.stepProgress = 1;
      f.swingPhaseT = 0;
      f.swingArcLift = 0;
    }

    if (isLocomoting && kickEnv < 0.25) {
      const legAngle = state.gaitPhase + f.phaseOffset;
      const cycleAngle =
        ((legAngle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      const inSwingWindow =
        cycleAngle >= Math.PI * 0.5 && cycleAngle < Math.PI * 1.5;

      if (inPlacePreview) {
        const strideZ = -Math.sin(cycleAngle) * baseStrideReach;
        const cx = restX + _forward.x * strideZ;
        const cz = restZ + _forward.z * strideZ;
        const gy = getTerrainHeight(cx, cz);
        if (inSwingWindow) {
          const swingT = (cycleAngle - Math.PI * 0.5) / Math.PI;
          const arcLift =
            Math.sin(swingT * Math.PI) *
            (1.14 - 0.28 * swingT) *
            cfg.stepHeight *
            scale *
            clamp(0.45 + activeSpeedRatio * 0.6, 0.45, 1.1);
          f.isStepping = true;
          f.stepProgress = swingT;
          f.swingPhaseT = swingT;
          f.swingArcLift = arcLift;
          f.currentWorld.set(cx, gy + arcLift, cz);
          f.grounded = swingT > 0.9;
        } else {
          f.isStepping = false;
          f.stepProgress = 1;
          f.swingPhaseT = 0;
          f.swingArcLift = 0;
          f.plantedWorld.set(cx, gy, cz);
          f.currentWorld.copy(f.plantedWorld);
          f.grounded = true;
        }
      } else if (inSwingWindow) {
        const swingT = (cycleAngle - Math.PI * 0.5) / Math.PI;
        if (!f.isStepping) {
          f.isStepping = true;
          f.stepStartWorld.copy(f.plantedWorld);
        }
        const goalX = restX + strideDirX * baseStrideReach;
        const goalZ = restZ + strideDirZ * baseStrideReach;
        const goalY = getTerrainHeight(goalX, goalZ);
        f.stepGoalWorld.set(goalX, goalY, goalZ);

        f.stepProgress = swingT;
        const smoothT = swingT * swingT * (3 - 2 * swingT);
        const midTuck = -Math.sin(swingT * Math.PI) * 0.08 * scale;
        const cx =
          f.stepStartWorld.x +
          (f.stepGoalWorld.x - f.stepStartWorld.x) * smoothT +
          strideDirX * midTuck;
        const cz =
          f.stepStartWorld.z +
          (f.stepGoalWorld.z - f.stepStartWorld.z) * smoothT +
          strideDirZ * midTuck;
        const groundUnder = getTerrainHeight(cx, cz);

        const speedLiftScale = clamp(0.42 + activeSpeedRatio * 0.68, 0.42, 1.15);
        const arcLift =
          Math.sin(swingT * Math.PI) *
          (1.14 - 0.28 * swingT) *
          cfg.stepHeight *
          scale *
          speedLiftScale;

        f.currentWorld.set(cx, groundUnder + arcLift, cz);
        f.swingPhaseT = swingT;
        f.swingArcLift = arcLift;
        f.grounded = swingT >= 0.92;
      } else {
        if (f.isStepping) {
          f.isStepping = false;
          f.stepProgress = 1;
          const landY = getTerrainHeight(f.currentWorld.x, f.currentWorld.z);
          f.plantedWorld.set(f.currentWorld.x, landY, f.currentWorld.z);
        }
        const offX = f.plantedWorld.x - restX;
        const offZ = f.plantedWorld.z - restZ;
        const offDist = Math.hypot(offX, offZ);
        const maxTether = 0.95 * scale;
        if (offDist > maxTether) {
          const pull = maxTether / offDist;
          f.plantedWorld.x = restX + offX * pull;
          f.plantedWorld.z = restZ + offZ * pull;
        }
        f.plantedWorld.y = getTerrainHeight(f.plantedWorld.x, f.plantedWorld.z);
        f.currentWorld.copy(f.plantedWorld);
        f.swingPhaseT = 0;
        f.swingArcLift = 0;
        f.grounded = input.grounded && !input.airborneAnim && !inDeepWater;
      }
    } else {
      // Idle / Stopping Settle or Planted Pivot Leg during Martial Kick
      const settleThresh = 0.16 * scale;
      const pairIdx = i % 2 === 0 ? i + 1 : i - 1;
      const pairFoot = state.feet[pairIdx];
      const pairStepping = pairFoot && pairFoot.isStepping;

      if (!f.isStepping && distFromRestSq > settleThresh * settleThresh && !pairStepping) {
        f.isStepping = true;
        f.stepProgress = 0;
        f.stepStartWorld.copy(f.currentWorld);
        f.stepGoalWorld.set(restX, restY, restZ);
      }

      if (f.isStepping) {
        f.stepGoalWorld.set(restX, restY, restZ);
        f.stepProgress = Math.min(1, f.stepProgress + dt * 5.2);
        const t = f.stepProgress;
        const smoothT = t * t * (3 - 2 * t);
        const cx = f.stepStartWorld.x + (f.stepGoalWorld.x - f.stepStartWorld.x) * smoothT;
        const cz = f.stepStartWorld.z + (f.stepGoalWorld.z - f.stepStartWorld.z) * smoothT;
        const groundUnder = getTerrainHeight(cx, cz);
        const arcLift = Math.sin(t * Math.PI) * cfg.stepHeight * 0.55 * scale;
        f.currentWorld.set(cx, groundUnder + arcLift, cz);
        f.swingPhaseT = t;
        f.swingArcLift = arcLift;
        f.grounded = t >= 0.9;
        if (f.stepProgress >= 1) {
          f.isStepping = false;
          f.swingPhaseT = 0;
          f.swingArcLift = 0;
          f.plantedWorld.set(cx, groundUnder, cz);
          f.currentWorld.copy(f.plantedWorld);
          f.grounded = true;
        }
      } else {
        f.plantedWorld.y = getTerrainHeight(f.plantedWorld.x, f.plantedWorld.z);
        f.currentWorld.copy(f.plantedWorld);
        f.swingPhaseT = 0;
        f.swingArcLift = 0;
        f.grounded = input.grounded && !input.airborneAnim && !inDeepWater;
      }
    }

    if (f.grounded) groundedFeet++;
    const footDelta = f.currentWorld.y - rootPos.y;
    if (footDelta < minFootGroundDelta) {
      minFootGroundDelta = footDelta;
    }
    const spread = Math.hypot(f.currentWorld.x - restX, f.currentWorld.z - restZ) / scale;
    if (spread > maxFootSpread) {
      maxFootSpread = spread;
    }
    f.debugTargetWorld.copy(f.currentWorld);
  }
  state.groundedCount = groundedFeet;

  // Dynamic pelvis lowering + Wuxia Horse-Stance (Ma Bu) crouch during parries & heavy strikes:
  const slopeDrop = clamp((minFootGroundDelta * 0.72) / scale, -0.42, 0.06);
  const strideCrouch = -clamp(maxFootSpread * 0.18, 0.03, 0.16);
  const martialHorseStanceCrouch =
    -(parryEnv * 0.22 + input.combatReachStrength * 0.11 + hitReactEnv * 0.12);
  const targetPelvisDrop =
    footActiveWeight > 0.25 || parryEnv > 0.1
      ? clamp(slopeDrop + strideCrouch + martialHorseStanceCrouch, -0.56, 0.06)
      : 0;
  state.pelvisOffsetY = damp(state.pelvisOffsetY, targetPelvisDrop, 15, dt);
  rig.bodyPivot.position.y += state.pelvisOffsetY;

  // Refresh matrices before 2-bone leg solve
  rig.root.updateMatrixWorld(true);
  _invBodyMatrix.copy(rig.bodyPivot.matrixWorld).invert();

  // Solve each leg's 2-bone analytic IK & cache world joint diagnostics for gizmos
  for (let i = 0; i < state.feet.length; i++) {
    const f = state.feet[i];
    const isKickingLeg = state.martialKickActive && f.id === kickFootId;
    const legBlend = isKickingLeg
      ? Math.min(1, cfg.footIkWeight * Math.max(0.85, kickWeightCfg))
      : footActiveWeight;
    if (legBlend > 0.02) {
      solveTwoBoneLegChannel(rig, f, f.currentWorld, legBlend, _invBodyMatrix);
    }
  }

  // Update world matrices after leg IK so gizmo points match exact rendered geometry
  rig.root.updateMatrixWorld(true);
  const lowerLen = rig.ikMetrics.lowerLegLen;
  for (let i = 0; i < state.feet.length; i++) {
    const f = state.feet[i];
    const isFrontQuad = f.id === 'frontLegL' || f.id === 'frontLegR';
    const effLowerLen = isFrontQuad ? lowerLen * 0.92 : lowerLen;
    f.upper.getWorldPosition(f.debugHipWorld);
    f.lower.getWorldPosition(f.debugKneeWorld);
    f.debugFootWorld.set(0, -effLowerLen, 0).applyMatrix4(f.lower.matrixWorld);
    f.debugPoleWorld
      .set(0, 0, f.bendSign * 0.65)
      .applyMatrix4(f.lower.matrixWorld);
  }

  // --------------------------------------------------------------------------
  // 3. HEAD & NECK TARGET LOOK-AT IK
  // --------------------------------------------------------------------------
  rig.headPivot.getWorldPosition(state.lookOriginWorld);
  if (cfg.lookAtEnabled && cfg.lookAtWeight > 0.01 && input.lookTarget) {
    _localTarget.copy(input.lookTarget).applyMatrix4(_invBodyMatrix);
    const dx = _localTarget.x - rig.headPivot.position.x;
    const dy = _localTarget.y - rig.headPivot.position.y;
    const dz = _localTarget.z - rig.headPivot.position.z;
    const horiz = Math.hypot(dx, dz);

    if (horiz > 0.25 && dz > -horiz * 0.45) {
      const desiredYaw = clamp(Math.atan2(dx, Math.max(0.25, dz)), -0.88, 0.88);
      const desiredPitch = clamp(-Math.atan2(dy, Math.max(0.5, horiz)), -0.46, 0.56);
      state.lookYaw = damp(state.lookYaw, desiredYaw, 9.5, dt);
      state.lookPitch = damp(state.lookPitch, desiredPitch, 9.5, dt);
      state.lookActive = true;
      state.lookTargetWorld.copy(input.lookTarget);
    } else {
      state.lookYaw = damp(state.lookYaw, 0, 7, dt);
      state.lookPitch = damp(state.lookPitch, 0, 7, dt);
      state.lookActive = false;
    }
  } else {
    state.lookYaw = damp(state.lookYaw, 0, 7, dt);
    state.lookPitch = damp(state.lookPitch, 0, 7, dt);
    state.lookActive = false;
  }

  if (Math.abs(state.lookYaw) > 0.001 || Math.abs(state.lookPitch) > 0.001) {
    rig.headPivot.rotation.y += state.lookYaw * cfg.lookAtWeight;
    rig.headPivot.rotation.x += state.lookPitch * cfg.lookAtWeight;
    rig.bodyPivot.rotation.y += state.lookYaw * 0.14 * cfg.lookAtWeight;
  }

  // --------------------------------------------------------------------------
  // 4. COMBAT STRIKE, DRAGON CLAW & TAI CHI PARRY FORE-LIMB IK
  // --------------------------------------------------------------------------
  const reachW = clamp(input.combatReachStrength * cfg.combatIkWeight, 0, 1);
  if (reachW > 0.02 && input.combatTarget) {
    _localTarget.copy(input.combatTarget).applyMatrix4(_invBodyMatrix);
    const dx = _localTarget.x - rig.headPivot.position.x;
    const dy = _localTarget.y - rig.headPivot.position.y;
    const dz = _localTarget.z - rig.headPivot.position.z;
    const horiz = Math.max(0.35, Math.hypot(dx, dz));
    const strikeYaw = clamp(Math.atan2(dx, Math.max(0.2, dz)), -0.95, 0.95);
    const strikePitch = clamp(-Math.atan2(dy, horiz), -0.62, 0.68);
    const reachLunge = clamp((horiz - 1.4) * 0.19, 0, 0.48);

    rig.headPivot.rotation.y += strikeYaw * 0.62 * reachW;
    rig.headPivot.rotation.x += strikePitch * 0.68 * reachW;
    rig.bodyPivot.position.z += reachLunge * reachW;

    // Wuxia Dragon-Claw / Iron-Palm forelimb targeting
    if (rig.armL && rig.armR) {
      const armAim = clamp(strikePitch * 0.85 - 0.52, -1.35, 0.55) * reachW;
      rig.armL.rotation.x += armAim;
      rig.armR.rotation.x += armAim;
      rig.armL.rotation.y = clamp((strikeYaw * 0.55 + 0.18) * reachW, -0.65, 0.65);
      rig.armR.rotation.y = clamp((strikeYaw * 0.55 - 0.18) * reachW, -0.65, 0.65);
    }

    state.combatReachActive = true;
    state.combatOriginWorld.copy(
      state.martialKickActive ? state.martialKickFootWorld : state.lookOriginWorld,
    );
    state.combatTargetWorld.copy(input.combatTarget);
  } else if (parryEnv > 0.05 && rig.armL && rig.armR) {
    // Tai Chi Ironhide Deflection Ward Posture: raise both forelimbs in circular guard
    rig.armL.rotation.x = damp(rig.armL.rotation.x, -1.05 * parryEnv, 14, dt);
    rig.armR.rotation.x = damp(rig.armR.rotation.x, -0.82 * parryEnv, 14, dt);
    rig.armL.rotation.y = damp(rig.armL.rotation.y, 0.42 * parryEnv, 14, dt);
    rig.armR.rotation.y = damp(rig.armR.rotation.y, -0.42 * parryEnv, 14, dt);
    state.combatReachActive = false;
  } else {
    state.combatReachActive = false;
    if (rig.armL && rig.armR) {
      rig.armL.rotation.y = damp(rig.armL.rotation.y, 0, 10, dt);
      rig.armR.rotation.y = damp(rig.armR.rotation.y, 0, 10, dt);
    }
  }

  // --------------------------------------------------------------------------
  // 5. MULTI-LINK FABRIK + VERLET TAIL & DRAGON-TAIL WHIP IK
  // --------------------------------------------------------------------------
  if (cfg.tailIkEnabled) {
    rig.bodyPivot.updateMatrixWorld(true);
    rig.tailPivot.getWorldPosition(_vA); // tail root world pos

    const seg0 = state.tailSegLens[0] * scale;
    const seg1 = state.tailSegLens[1] * scale;
    const seg2 = state.tailSegLens[2] * scale;
    const totalTailLen = seg0 + seg1 + seg2;

    if (!state.tailInitialized) {
      state.tailNodes[0].copy(_vA);
      state.tailNodes[1].copy(_vA).addScaledVector(_forward, -seg0);
      state.tailNodes[2].copy(_vA).addScaledVector(_forward, -(seg0 + seg1));
      state.tailNodes[3].copy(_vA).addScaledVector(_forward, -totalTailLen);
      for (let i = 0; i < 4; i++) {
        state.tailPrev[i].copy(state.tailNodes[i]);
      }
      state.tailInitialized = true;
    }

    const animTailYaw = rig.tailPivot.rotation.y;
    const animTailPitch = rig.tailPivot.rotation.x;
    const animTipYaw = rig.tailTipPivot.rotation.y;
    const animTipPitch = rig.tailTipPivot.rotation.x;
    const whipBlend = input.tailWhipActive ? 0.82 : 0.76;

    // Verlet integration on nodes 1..3
    const dampingFactor = clamp(1 - cfg.tailDamping * 0.06, 0.72, 0.96);
    const stiffness = cfg.tailStiffness * (input.tailWhipActive ? 3.2 : 1.15);
    const gravY = inDeepWater ? 0.45 : -2.8;

    state.tailNodes[0].copy(_vA);
    state.tailPrev[0].copy(_vA);

    const cumLens = [0, seg0, seg0 + seg1, totalTailLen];
    for (let i = 1; i < 4; i++) {
      const cur = state.tailNodes[i];
      const prev = state.tailPrev[i];

      const velX = (cur.x - prev.x) * dampingFactor;
      const velY = (cur.y - prev.y) * dampingFactor;
      const velZ = (cur.z - prev.z) * dampingFactor;
      prev.copy(cur);

      // Propagate both base and tip yaw/pitch waves (preserves carangiform S-wave & vertical suspension-bridge bounce!)
      const tipWeight = i === 3 ? 0.42 : i === 2 ? 0.16 : 0;
      let swayAng =
        input.heading +
        animTailYaw * (0.55 + i * 0.16) +
        animTipYaw * tipWeight;
      if (kickEnv > 0.08) {
        // Counter-balance tail opposite to the kicking leg like a martial artist's counterbalance sash
        swayAng += kickSide * kickEnv * (0.65 + i * 0.22);
      }
      const pitchAng =
        animTailPitch * (0.65 + i * 0.12) + animTipPitch * tipWeight;
      let restDirX = -Math.sin(swayAng);
      let restDirZ = -Math.cos(swayAng);
      let restX = _vA.x + restDirX * cumLens[i];
      let restY =
        _vA.y +
        Math.sin(pitchAng) * cumLens[i] -
        0.028 * i * scale +
        kickEnv * 0.16 * i * scale;
      let restZ = _vA.z + restDirZ * cumLens[i];

      // If tailWhipActive and combatTarget exists, snap tail tip directly toward enemy target!
      if (wuxiaEnabled && input.tailWhipActive && input.combatTarget && i >= 2) {
        const tdx = input.combatTarget.x - _vA.x;
        const tdz = input.combatTarget.z - _vA.z;
        const tDist = Math.hypot(tdx, tdz) || 1;
        restDirX = tdx / tDist;
        restDirZ = tdz / tDist;
        restX = _vA.x + restDirX * cumLens[i];
        restZ = _vA.z + restDirZ * cumLens[i];
        restY = THREE.MathUtils.lerp(_vA.y, input.combatTarget.y, i / 3);
      }

      const pull = clamp(stiffness * dt * dt * (1.3 - i * 0.18), 0.04, 0.52);
      cur.x += velX + (restX - cur.x) * pull;
      cur.y += velY + (restY - cur.y) * pull + gravY * dt * dt * (i * 0.35);
      cur.z += velZ + (restZ - cur.z) * pull;

      const minH = getTerrainHeight(cur.x, cur.z) + 0.28 * scale;
      if (cur.y < minH) cur.y = minH;
      if (cur.y < WATER_LEVEL - 0.1) {
        cur.y += (WATER_LEVEL - 0.1 - cur.y) * 0.18;
      }
    }

    // 3 FABRIK iterations (forward pass from anchored root + segment distance constraints)
    const segs = [seg0, seg1, seg2];
    for (let iter = 0; iter < 3; iter++) {
      state.tailNodes[0].copy(_vA);
      for (let i = 0; i < 3; i++) {
        _vB.subVectors(state.tailNodes[i + 1], state.tailNodes[i]);
        const len = _vB.length();
        if (len > 0.0001) {
          _vB.multiplyScalar(segs[i] / len);
          state.tailNodes[i + 1].copy(state.tailNodes[i]).add(_vB);
        } else {
          state.tailNodes[i + 1]
            .copy(state.tailNodes[i])
            .addScaledVector(_forward, -segs[i]);
        }
        const gy = getTerrainHeight(state.tailNodes[i + 1].x, state.tailNodes[i + 1].z) + 0.26 * scale;
        if (state.tailNodes[i + 1].y < gy) state.tailNodes[i + 1].y = gy;
      }
    }

    // Convert FABRIK chain segment 0->2 to bodyPivot local space for tailPivot
    _invBodyMatrix.copy(rig.bodyPivot.matrixWorld).invert();
    _vB.copy(state.tailNodes[0]).applyMatrix4(_invBodyMatrix);
    _vC.copy(state.tailNodes[2]).applyMatrix4(_invBodyMatrix);
    _vD.subVectors(_vC, _vB);

    const horizBase = Math.max(0.15, Math.hypot(_vD.x, -_vD.z));
    const solvedTailYaw = clamp(Math.atan2(-_vD.x, Math.max(0.15, -_vD.z)), -1.15, 1.15);
    const solvedTailPitch = clamp(Math.atan2(_vD.y, horizBase), -0.58, 0.65);

    rig.tailPivot.rotation.y =
      rig.tailPivot.rotation.y * (1 - whipBlend) + solvedTailYaw * whipBlend;
    rig.tailPivot.rotation.x =
      rig.tailPivot.rotation.x * (1 - whipBlend) + solvedTailPitch * whipBlend;

    // Convert FABRIK chain segment 2->3 to tailPivot local space for tailTipPivot
    rig.tailPivot.updateMatrixWorld(true);
    _invTailMatrix.copy(rig.tailPivot.matrixWorld).invert();
    _vB.copy(state.tailNodes[2]).applyMatrix4(_invTailMatrix);
    _vC.copy(state.tailNodes[3]).applyMatrix4(_invTailMatrix);
    _vD.subVectors(_vC, _vB);

    const horizTip = Math.max(0.15, Math.hypot(_vD.x, -_vD.z));
    const solvedTipYaw = clamp(Math.atan2(-_vD.x, Math.max(0.15, -_vD.z)), -1.25, 1.25);
    const solvedTipPitch = clamp(Math.atan2(_vD.y, horizTip), -0.68, 0.68);

    rig.tailTipPivot.rotation.y =
      rig.tailTipPivot.rotation.y * (1 - whipBlend) + solvedTipYaw * whipBlend;
    rig.tailTipPivot.rotation.x =
      rig.tailTipPivot.rotation.x * (1 - whipBlend) + solvedTipPitch * whipBlend;
  } else {
    state.tailInitialized = false;
  }
}
