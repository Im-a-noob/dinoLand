import { SpeciesId } from '../types';
import { DinosaurRig } from '../model/modelTypes';
import { animateDinosaurRig, AnimParams } from '../model/rigAnimator';

export type AnimBoneGroupId = 'body' | 'head' | 'tail' | 'legs' | 'forelimbs';

export type AnimEasing =
  | 'flow'
  | 'smooth'
  | 'anticipate'
  | 'snappy'
  | 'overshoot'
  | 'heavyIn'
  | 'heavyOut'
  | 'bounce'
  | 'step'
  | 'linear'
  | 'custom';

export type MotionWeightProfile = 'agile' | 'balanced' | 'colossal';

export type CubicBezierTuple = [number, number, number, number];

export type AnimClipCategory = 'locomotion' | 'combat' | 'emote' | 'custom';

export type GamePreviewAnimId =
  | 'idle'
  | 'walk'
  | 'sprint'
  | 'combo'
  | 'heavy'
  | 'tail_whip'
  | 'meteor_leap'
  | 'frenzy_barrage'
  | 'roar'
  | 'drink'
  | 'guard'
  | 'death';

/**
 * Complete anatomical joint pose for any dinosaur rig.
 * Rotations are stored in degrees (human-friendly for sliders & JSON export),
 * and root offsets (bodyPosY, bodyPosZ) are in meters relative to rig.baseBodyY.
 */
export interface DinoBonePose {
  // Body root
  bodyPosY: number;
  bodyPosZ: number;
  bodyRotX: number;
  bodyRotY: number;
  bodyRotZ: number;
  // Head & Jaw
  headRotX: number;
  headRotY: number;
  headRotZ: number;
  jawOpen: number;
  // Tail chain
  tailBaseX: number;
  tailBaseY: number;
  tailTipX: number;
  tailTipY: number;
  // Hind legs / rear flippers
  legLX: number;
  legLZ: number;
  kneeLX: number;
  legRX: number;
  legRZ: number;
  kneeRX: number;
  // Forelimbs (Arms for bipeds, Front Legs for quadrupeds, Wings for sky, Front Flippers for aquatic)
  frontLX: number;
  frontLY: number;
  frontLZ: number;
  frontKneeLZ: number;
  frontRX: number;
  frontRY: number;
  frontRZ: number;
  frontKneeRZ: number;
}

export interface DinoKeyframe {
  id: string;
  /** Normalized timeline position 0..1 */
  time: number;
  label?: string;
  easing: AnimEasing;
  /** Custom cubic-bezier [x1, y1, x2, y2] used when easing === 'custom' (y may exceed 0..1 for anticipation/overshoot) */
  bezier?: CubicBezierTuple;
  /** Pose hold fraction (0..0.35) of the outgoing segment before motion accelerates */
  hold?: number;
  pose: DinoBonePose;
}

export interface DinoAnimClip {
  id: string;
  name: string;
  category: AnimClipCategory;
  /** Duration in seconds (0.3..6.0) */
  duration: number;
  loop: boolean;
  /** Secondary breathing & spring inertia blend (0..1) */
  muscleSpring: number;
  /** Overlapping action & follow-through delay in seconds (0..0.18s) for head, tail chain, and outer wing/flipper tips */
  overlapLag: number;
  /** Biomechanical mass/weight response profile */
  weightProfile: MotionWeightProfile;
  builtIn?: boolean;
  keyframes: DinoKeyframe[];
}

export interface BoneChannelSpec {
  key: keyof DinoBonePose;
  label: string;
  group: AnimBoneGroupId;
  min: number;
  max: number;
  step: number;
  unit: '°' | 'm';
}

export interface EasingPresetMeta {
  id: AnimEasing;
  label: string;
  shortLabel: string;
  bezier: CubicBezierTuple;
  description: string;
}

export const EASING_PRESETS: EasingPresetMeta[] = [
  {
    id: 'flow',
    label: 'Flow Spline',
    shortLabel: 'Flow',
    bezier: [0.33, 0.33, 0.67, 0.67],
    description: 'Continuous velocity spline through keyframes (ideal for stride & flight cycles)',
  },
  {
    id: 'smooth',
    label: 'Ease In-Out',
    shortLabel: 'Smooth',
    bezier: [0.42, 0.0, 0.58, 1.0],
    description: 'Balanced slow-out and slow-in settle',
  },
  {
    id: 'anticipate',
    label: 'Anticipate',
    shortLabel: 'Antic',
    bezier: [0.68, -0.45, 0.26, 1.0],
    description: 'Brief counter-pull windup before launching forward',
  },
  {
    id: 'snappy',
    label: 'Impact Snap',
    shortLabel: 'Snap',
    bezier: [0.16, 1.0, 0.3, 1.0],
    description: 'Explosive acceleration with fast crisp settle',
  },
  {
    id: 'overshoot',
    label: 'Overshoot',
    shortLabel: 'Over',
    bezier: [0.22, 1.38, 0.36, 1.0],
    description: 'Elastic follow-through past target before rebounding',
  },
  {
    id: 'heavyIn',
    label: 'Heavy Launch',
    shortLabel: 'Heavy In',
    bezier: [0.7, 0.0, 0.84, 0.0],
    description: 'Slow weighty start accelerating into impact or plunge',
  },
  {
    id: 'heavyOut',
    label: 'Apex Float',
    shortLabel: 'Float Out',
    bezier: [0.16, 1.0, 0.3, 1.0],
    description: 'Fast initial burst decelerating into hang-time apex',
  },
  {
    id: 'bounce',
    label: 'Impact Bounce',
    shortLabel: 'Bounce',
    bezier: [0.34, 1.45, 0.64, 1.0],
    description: 'Heavy damped physical rebound on landing',
  },
  {
    id: 'linear',
    label: 'Constant',
    shortLabel: 'Linear',
    bezier: [0.25, 0.25, 0.75, 0.75],
    description: 'Uniform mechanical speed (good for 360° spins)',
  },
  {
    id: 'step',
    label: 'Hold / Step',
    shortLabel: 'Step',
    bezier: [0.0, 0.0, 1.0, 0.0],
    description: 'Holds pose until next keyframe for instant pose-to-pose blocking',
  },
];

export const EASING_BEZIER_MAP: Record<AnimEasing, CubicBezierTuple> = {
  flow: [0.33, 0.33, 0.67, 0.67],
  smooth: [0.42, 0.0, 0.58, 1.0],
  anticipate: [0.68, -0.45, 0.26, 1.0],
  snappy: [0.16, 1.0, 0.3, 1.0],
  overshoot: [0.22, 1.38, 0.36, 1.0],
  heavyIn: [0.7, 0.0, 0.84, 0.0],
  heavyOut: [0.12, 0.88, 0.28, 1.0],
  bounce: [0.34, 1.45, 0.64, 1.0],
  linear: [0.25, 0.25, 0.75, 0.75],
  step: [0.0, 0.0, 1.0, 0.0],
  custom: [0.35, 0.0, 0.25, 1.0],
};

export const ZERO_BONE_POSE: DinoBonePose = {
  bodyPosY: 0,
  bodyPosZ: 0,
  bodyRotX: 0,
  bodyRotY: 0,
  bodyRotZ: 0,
  headRotX: 0,
  headRotY: 0,
  headRotZ: 0,
  jawOpen: 8,
  tailBaseX: 0,
  tailBaseY: 0,
  tailTipX: 0,
  tailTipY: 0,
  legLX: 0,
  legLZ: 0,
  kneeLX: 0,
  legRX: 0,
  legRZ: 0,
  kneeRX: 0,
  frontLX: 0,
  frontLY: 0,
  frontLZ: 0,
  frontKneeLZ: 0,
  frontRX: 0,
  frontRY: 0,
  frontRZ: 0,
  frontKneeRZ: 0,
};

export const BONE_POSE_KEYS = Object.keys(ZERO_BONE_POSE) as (keyof DinoBonePose)[];

export function createPose(overrides?: Partial<DinoBonePose>): DinoBonePose {
  return { ...ZERO_BONE_POSE, ...(overrides ?? {}) };
}

export function getDefaultWeightProfile(species: SpeciesId): MotionWeightProfile {
  if (species === 'raptor' || species === 'pteranodon') return 'agile';
  if (species === 'triceratops' || species === 'spinosaurus' || species === 'mosasaurus') {
    return 'colossal';
  }
  return 'balanced';
}

export function getDefaultOverlapLag(species: SpeciesId): number {
  if (species === 'raptor' || species === 'pteranodon') return 0.055;
  if (species === 'plesiosaurus' || species === 'mosasaurus') return 0.11;
  if (species === 'triceratops') return 0.065;
  return 0.08;
}

export function getBoneChannelSpecs(species: SpeciesId): BoneChannelSpec[] {
  const isSky = species === 'pteranodon' || species === 'quetzalcoatlus';
  const isAqua = species === 'mosasaurus' || species === 'plesiosaurus';
  const isQuad = species === 'triceratops';

  const hindLabel = isAqua ? 'Rear Flipper' : 'Hind Leg';
  const frontLabel = isSky
    ? 'Wing'
    : isAqua
      ? 'Front Flipper'
      : isQuad
        ? 'Front Leg'
        : 'Arm';
  const outerLabel = isSky
    ? 'Wingtip'
    : isAqua
      ? 'Flipper Tip'
      : isQuad
        ? 'Front Knee'
        : 'Forearm Twist';

  return [
    // Body root
    { key: 'bodyPosY', label: 'Height / Vault (Y)', group: 'body', min: -0.8, max: 2.6, step: 0.02, unit: 'm' },
    { key: 'bodyPosZ', label: 'Forward Lunge (Z)', group: 'body', min: -0.9, max: 1.1, step: 0.02, unit: 'm' },
    { key: 'bodyRotX', label: 'Torso Pitch (X)', group: 'body', min: -55, max: 55, step: 1, unit: '°' },
    { key: 'bodyRotY', label: 'Torso Yaw / Spin (Y)', group: 'body', min: -180, max: 360, step: 1, unit: '°' },
    { key: 'bodyRotZ', label: 'Torso Roll / Bank (Z)', group: 'body', min: -45, max: 45, step: 1, unit: '°' },

    // Head & Jaw
    { key: 'headRotX', label: 'Neck Pitch (X)', group: 'head', min: -55, max: 55, step: 1, unit: '°' },
    { key: 'headRotY', label: 'Head Turn (Y)', group: 'head', min: -65, max: 65, step: 1, unit: '°' },
    { key: 'headRotZ', label: 'Head Tilt (Z)', group: 'head', min: -45, max: 45, step: 1, unit: '°' },
    { key: 'jawOpen', label: 'Jaw Open Angle', group: 'head', min: 0, max: 60, step: 1, unit: '°' },

    // Tail chain
    { key: 'tailBaseX', label: 'Tail Base Pitch (X)', group: 'tail', min: -35, max: 35, step: 1, unit: '°' },
    { key: 'tailBaseY', label: 'Tail Base Swing (Y)', group: 'tail', min: -65, max: 65, step: 1, unit: '°' },
    { key: 'tailTipX', label: 'Tail Tip Pitch (X)', group: 'tail', min: -40, max: 40, step: 1, unit: '°' },
    { key: 'tailTipY', label: 'Tail Tip Whip (Y)', group: 'tail', min: -80, max: 80, step: 1, unit: '°' },

    // Hind legs / rear flippers
    { key: 'legLX', label: `L ${hindLabel} Swing (X)`, group: 'legs', min: -75, max: 75, step: 1, unit: '°' },
    { key: 'kneeLX', label: `L ${isAqua ? 'Tip Roll' : 'Knee Flex'}`, group: 'legs', min: -55, max: 90, step: 1, unit: '°' },
    { key: 'legLZ', label: `L ${hindLabel} Splay (Z)`, group: 'legs', min: -55, max: 55, step: 1, unit: '°' },
    { key: 'legRX', label: `R ${hindLabel} Swing (X)`, group: 'legs', min: -75, max: 75, step: 1, unit: '°' },
    { key: 'kneeRX', label: `R ${isAqua ? 'Tip Roll' : 'Knee Flex'}`, group: 'legs', min: -55, max: 90, step: 1, unit: '°' },
    { key: 'legRZ', label: `R ${hindLabel} Splay (Z)`, group: 'legs', min: -55, max: 55, step: 1, unit: '°' },

    // Forelimbs / Wings / Flippers
    { key: 'frontLX', label: `L ${frontLabel} Pitch (X)`, group: 'forelimbs', min: -80, max: 80, step: 1, unit: '°' },
    { key: 'frontLY', label: `L ${frontLabel} Sweep (Y)`, group: 'forelimbs', min: -65, max: 65, step: 1, unit: '°' },
    { key: 'frontLZ', label: `L ${frontLabel} Flap (Z)`, group: 'forelimbs', min: -75, max: 75, step: 1, unit: '°' },
    { key: 'frontKneeLZ', label: `L ${outerLabel}`, group: 'forelimbs', min: -75, max: 75, step: 1, unit: '°' },
    { key: 'frontRX', label: `R ${frontLabel} Pitch (X)`, group: 'forelimbs', min: -80, max: 80, step: 1, unit: '°' },
    { key: 'frontRY', label: `R ${frontLabel} Sweep (Y)`, group: 'forelimbs', min: -65, max: 65, step: 1, unit: '°' },
    { key: 'frontRZ', label: `R ${frontLabel} Flap (Z)`, group: 'forelimbs', min: -75, max: 75, step: 1, unit: '°' },
    { key: 'frontKneeRZ', label: `R ${outerLabel}`, group: 'forelimbs', min: -75, max: 75, step: 1, unit: '°' },
  ];
}

export function getForelimbGroupLabel(species: SpeciesId): string {
  if (species === 'pteranodon' || species === 'quetzalcoatlus') return 'Wings';
  if (species === 'mosasaurus' || species === 'plesiosaurus') return 'Flippers';
  if (species === 'triceratops') return 'Front Legs';
  return 'Arms';
}

export function partInstanceIdToBoneGroup(instanceId: string | null): AnimBoneGroupId | null {
  if (!instanceId) return null;
  const id = instanceId.toLowerCase();
  if (id.includes('head') || id.includes('jaw')) return 'head';
  if (id.includes('tail')) return 'tail';
  if (id.includes('arm') || id.includes('wing') || id.includes('front_leg')) return 'forelimbs';
  if (id.includes('leg') || id.includes('flipper')) return 'legs';
  if (id.includes('body')) return 'body';
  return null;
}

export function mirrorBonePose(pose: DinoBonePose): DinoBonePose {
  return {
    ...pose,
    bodyRotY: -pose.bodyRotY,
    bodyRotZ: -pose.bodyRotZ,
    headRotY: -pose.headRotY,
    headRotZ: -pose.headRotZ,
    tailBaseY: -pose.tailBaseY,
    tailTipY: -pose.tailTipY,
    legLX: pose.legRX,
    legLZ: -pose.legRZ,
    kneeLX: pose.kneeRX,
    legRX: pose.legLX,
    legRZ: -pose.legLZ,
    kneeRX: pose.kneeLX,
    frontLX: pose.frontRX,
    frontLY: -pose.frontRY,
    frontLZ: -pose.frontRZ,
    frontKneeLZ: -pose.frontKneeRZ,
    frontRX: pose.frontLX,
    frontRY: -pose.frontLY,
    frontRZ: -pose.frontLZ,
    frontKneeRZ: -pose.frontKneeLZ,
  };
}

// ============================================================================
// CUBIC BEZIER SOLVER, CATMULL-ROM SPLINE & OVERLAPPING MOTION TIMING
// ============================================================================

function cubicBezierSample(t: number, p1: number, p2: number): number {
  const inv = 1 - t;
  return 3 * inv * inv * t * p1 + 3 * inv * t * t * p2 + t * t * t;
}

function cubicBezierSlope(t: number, p1: number, p2: number): number {
  const inv = 1 - t;
  return 3 * inv * inv * p1 + 6 * inv * t * (p2 - p1) + 3 * t * t * (1 - p2);
}

/**
 * Solves cubic-bezier(x1, y1, x2, y2) at normalized time u in [0, 1].
 * Supports anticipation (y < 0) and follow-through overshoot (y > 1).
 */
export function solveCubicBezier(
  u: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): number {
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  if (Math.abs(x1 - y1) < 1e-4 && Math.abs(x2 - y2) < 1e-4) return u;

  const cx1 = Math.max(0, Math.min(1, x1));
  const cx2 = Math.max(0, Math.min(1, x2));

  // Newton-Raphson iterations with bisection fallback
  let t = u;
  for (let i = 0; i < 6; i++) {
    const err = cubicBezierSample(t, cx1, cx2) - u;
    if (Math.abs(err) < 1e-5) break;
    const slope = cubicBezierSlope(t, cx1, cx2);
    if (Math.abs(slope) < 1e-5) break;
    t -= err / slope;
    if (t < 0 || t > 1) break;
  }

  if (t < 0 || t > 1 || Math.abs(cubicBezierSample(t, cx1, cx2) - u) > 1e-4) {
    let lo = 0;
    let hi = 1;
    t = u;
    for (let i = 0; i < 10; i++) {
      const val = cubicBezierSample(t, cx1, cx2);
      if (val < u) lo = t;
      else hi = t;
      t = (lo + hi) * 0.5;
    }
  }

  return cubicBezierSample(t, y1, y2);
}

function evalBounceEase(t: number): number {
  const n1 = 7.5625;
  const d1 = 2.75;
  if (t < 1 / d1) {
    return n1 * t * t;
  } else if (t < 2 / d1) {
    const u = t - 1.5 / d1;
    return n1 * u * u + 0.75;
  } else if (t < 2.5 / d1) {
    const u = t - 2.25 / d1;
    return n1 * u * u + 0.9375;
  }
  const u = t - 2.625 / d1;
  return n1 * u * u + 0.984375;
}

export function getKeyframeBezier(kf: DinoKeyframe): CubicBezierTuple {
  if (kf.easing === 'custom' && kf.bezier) return kf.bezier;
  return EASING_BEZIER_MAP[kf.easing] ?? EASING_BEZIER_MAP.smooth;
}

/**
 * Evaluates segment timing progress alpha given raw local u in [0, 1],
 * respecting optional keyframe hold duration (hit-stop / dramatic pause).
 */
export function evaluateTimingCurve(
  u: number,
  easing: AnimEasing,
  bezier?: CubicBezierTuple,
  hold = 0,
): number {
  const clampedU = u < 0 ? 0 : u > 1 ? 1 : u;
  const safeHold = Math.max(0, Math.min(0.45, hold));
  if (safeHold > 0.001) {
    if (clampedU <= safeHold) return 0;
    const remapped = (clampedU - safeHold) / (1 - safeHold);
    return evaluateTimingCurve(remapped, easing, bezier, 0);
  }

  switch (easing) {
    case 'linear':
      return clampedU;
    case 'step':
      return clampedU >= 0.999 ? 1 : 0;
    case 'bounce':
      return evalBounceEase(clampedU);
    case 'flow':
      return clampedU;
    case 'custom': {
      const b = bezier ?? EASING_BEZIER_MAP.custom;
      return solveCubicBezier(clampedU, b[0], b[1], b[2], b[3]);
    }
    default: {
      const b = EASING_BEZIER_MAP[easing] ?? EASING_BEZIER_MAP.smooth;
      return solveCubicBezier(clampedU, b[0], b[1], b[2], b[3]);
    }
  }
}

/**
 * Generates normalized positions in [0, 1] for an animator's Timing & Spacing Chart
 * along a segment so users visually see slow-out compression vs fast-action stretch.
 */
export function sampleSegmentSpacingTicks(
  kf: DinoKeyframe,
  tickCount = 7,
): number[] {
  const ticks: number[] = [];
  if (kf.easing === 'step') return [0.02];
  for (let i = 1; i <= tickCount; i++) {
    const u = i / (tickCount + 1);
    const prog = evaluateTimingCurve(u, kf.easing, kf.bezier, kf.hold ?? 0);
    // Clamp into [0.03, 0.97] for crisp visual chart markers
    ticks.push(Math.max(0.03, Math.min(0.97, prog)));
  }
  return ticks;
}

/**
 * Catmull-Rom cubic interpolation across 4 control values (p0, p1, p2, p3) at u in [0, 1].
 * Tension = 0.5 produces smooth, natural motion with zero velocity stops at keyframes.
 */
function catmullRom(p0: number, p1: number, p2: number, p3: number, u: number): number {
  const u2 = u * u;
  const u3 = u2 * u;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * u +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * u2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * u3)
  );
}

export function sortKeyframes(keyframes: DinoKeyframe[]): DinoKeyframe[] {
  return [...keyframes].sort((a, b) => a.time - b.time);
}

/**
 * Evaluates raw keyframe interpolation at normalized time t in [0, 1].
 * Supports Flow Catmull-Rom continuous splines, cubic-bezier anticipation/overshoot,
 * hold pauses, and seamless looping.
 */
export function evaluateKeyframeClip(
  clip: DinoAnimClip,
  normalizedTime: number,
  out?: DinoBonePose,
): DinoBonePose {
  const target = out ?? { ...ZERO_BONE_POSE };
  const keys = sortKeyframes(clip.keyframes);
  const n = keys.length;
  if (n === 0) {
    Object.assign(target, ZERO_BONE_POSE);
    return target;
  }
  if (n === 1) {
    Object.assign(target, keys[0].pose);
    return target;
  }

  let t = normalizedTime;
  if (clip.loop) {
    t = ((t % 1) + 1) % 1;
  } else {
    t = Math.max(0, Math.min(1, t));
  }

  let i1 = 0;
  let i2 = n - 1;
  let localU = 0;

  if (t <= keys[0].time) {
    if (clip.loop) {
      i1 = n - 1;
      i2 = 0;
      const span = 1 - keys[i1].time + keys[i2].time;
      localU = span > 1e-5 ? (t + (1 - keys[i1].time)) / span : 0;
    } else {
      Object.assign(target, keys[0].pose);
      return target;
    }
  } else if (t >= keys[n - 1].time) {
    if (clip.loop) {
      i1 = n - 1;
      i2 = 0;
      const span = 1 - keys[i1].time + keys[i2].time;
      localU = span > 1e-5 ? (t - keys[i1].time) / span : 0;
    } else {
      Object.assign(target, keys[n - 1].pose);
      return target;
    }
  } else {
    for (let i = 0; i < n - 1; i++) {
      if (t >= keys[i].time && t <= keys[i + 1].time) {
        i1 = i;
        i2 = i + 1;
        const span = keys[i2].time - keys[i1].time;
        localU = span > 1e-5 ? (t - keys[i1].time) / span : 0;
        break;
      }
    }
  }

  const k1 = keys[i1];
  const k2 = keys[i2];

  // Continuous Catmull-Rom Flow spline mode (no stop-start pauses at intermediate keys)
  if (k1.easing === 'flow' && n >= 3) {
    const safeHold = Math.max(0, Math.min(0.45, k1.hold ?? 0));
    const u =
      safeHold > 0.001
        ? localU <= safeHold
          ? 0
          : (localU - safeHold) / (1 - safeHold)
        : localU;

    // For seamless cyclic loops where keys[0] and keys[n-1] share the same pose (t=0 & t=1),
    // skip the duplicate boundary index when looking up outer tangent neighbors!
    const hasBoundaryDup =
      clip.loop && n >= 3 && keys[0].time <= 0.005 && keys[n - 1].time >= 0.995;
    const prevIdx =
      i1 === 0
        ? clip.loop
          ? hasBoundaryDup
            ? n - 2
            : n - 1
          : 0
        : i1 - 1;
    const nextIdx =
      i2 === n - 1
        ? clip.loop
          ? hasBoundaryDup
            ? 1
            : 0
          : n - 1
        : i2 + 1;

    const k0 = keys[prevIdx];
    const k3 = keys[nextIdx];

    for (let i = 0; i < BONE_POSE_KEYS.length; i++) {
      const ch = BONE_POSE_KEYS[i];
      const val = catmullRom(k0.pose[ch], k1.pose[ch], k2.pose[ch], k3.pose[ch], u);
      target[ch] = ch === 'jawOpen' ? Math.max(0, val) : val;
    }
    return target;
  }

  const alpha = evaluateTimingCurve(localU, k1.easing, k1.bezier, k1.hold ?? 0);

  for (let i = 0; i < BONE_POSE_KEYS.length; i++) {
    const ch = BONE_POSE_KEYS[i];
    const val = k1.pose[ch] + (k2.pose[ch] - k1.pose[ch]) * alpha;
    target[ch] = ch === 'jawOpen' ? Math.max(0, val) : val;
  }

  return target;
}

// Pre-allocated scratch poses for zero-GC overlapping action evaluation
const _overlapHeadPose: DinoBonePose = { ...ZERO_BONE_POSE };
const _overlapTailBasePose: DinoBonePose = { ...ZERO_BONE_POSE };
const _overlapTailTipPose: DinoBonePose = { ...ZERO_BONE_POSE };
const _overlapTipPose: DinoBonePose = { ...ZERO_BONE_POSE };

/**
 * Evaluates a clip WITH overlapping action & follow-through phase delay:
 * - Primary body & legs evaluate at exact time t
 * - Head & jaw lag subtly behind torso inertia (0.55x overlapLag)
 * - Tail base lags at 1.0x overlapLag, Tail tip lags at 1.9x overlapLag (propagating whip wave)
 * - Outer wingtips / flipper tips lag at 1.25x overlapLag
 */
export function evaluateClipWithMotionTiming(
  clip: DinoAnimClip,
  normalizedTime: number,
  out?: DinoBonePose,
): DinoBonePose {
  const target = evaluateKeyframeClip(clip, normalizedTime, out);
  const lagSec = clip.overlapLag ?? 0;
  if (lagSec <= 0.002 || clip.keyframes.length < 2) return target;

  const lagNorm = Math.min(0.2, lagSec / Math.max(0.35, clip.duration));

  // 1. Cervical head follow-through
  evaluateKeyframeClip(clip, normalizedTime - lagNorm * 0.55, _overlapHeadPose);
  target.headRotX = target.headRotX * 0.35 + _overlapHeadPose.headRotX * 0.65;
  target.headRotY = target.headRotY * 0.35 + _overlapHeadPose.headRotY * 0.65;
  target.headRotZ = target.headRotZ * 0.35 + _overlapHeadPose.headRotZ * 0.65;

  // 2. Caudal tail chain propagating follow-through wave
  evaluateKeyframeClip(clip, normalizedTime - lagNorm * 1.0, _overlapTailBasePose);
  target.tailBaseX = _overlapTailBasePose.tailBaseX;
  target.tailBaseY = _overlapTailBasePose.tailBaseY;

  evaluateKeyframeClip(clip, normalizedTime - lagNorm * 1.85, _overlapTailTipPose);
  target.tailTipX = _overlapTailTipPose.tailTipX;
  target.tailTipY = _overlapTailTipPose.tailTipY;

  // 3. Wingtip / outer flipper aerodynamic whip lag
  evaluateKeyframeClip(clip, normalizedTime - lagNorm * 1.2, _overlapTipPose);
  target.frontKneeLZ = target.frontKneeLZ * 0.25 + _overlapTipPose.frontKneeLZ * 0.75;
  target.frontKneeRZ = target.frontKneeRZ * 0.25 + _overlapTipPose.frontKneeRZ * 0.75;

  return target;
}

/**
 * Retimes all intermediate keyframes inside a clip to create crisp rhythmic pacing:
 * - 'even': distributes keyframes at uniform intervals
 * - 'snappy_action': compresses middle action intervals & gives anticipation/settle breathing room
 * - 'cinematic_slow': stretches apex hold intervals for dramatic weight
 */
export function retimeClipKeyframes(
  clip: DinoAnimClip,
  strategy: 'even' | 'snappy_action' | 'cinematic_slow',
): DinoAnimClip {
  const sorted = sortKeyframes(clip.keyframes);
  const n = sorted.length;
  if (n <= 2) return clip;

  const remapped = sorted.map((kf, idx) => {
    if (idx === 0) return { ...kf, time: 0 };
    if (idx === n - 1) return { ...kf, time: 1 };
    const u = idx / (n - 1);
    let nextT = u;
    let nextEasing = kf.easing;
    let nextHold = kf.hold ?? 0;

    if (strategy === 'even') {
      nextT = u;
    } else if (strategy === 'snappy_action') {
      // S-shaped compression: anticipation gets room, middle strike snaps fast
      nextT = solveCubicBezier(u, 0.55, 0.05, 0.35, 0.95);
      if (idx === 1) nextEasing = 'anticipate';
      else if (idx === Math.floor(n / 2)) {
        nextEasing = 'snappy';
        nextHold = 0.14;
      } else {
        nextEasing = 'overshoot';
      }
    } else if (strategy === 'cinematic_slow') {
      // Heavy launch, lingering dramatic apex, slow settle
      nextT = solveCubicBezier(u, 0.25, 0.1, 0.25, 1.0);
      nextEasing = idx === 1 ? 'heavyIn' : 'smooth';
      nextHold = idx === Math.floor(n / 2) ? 0.22 : 0.05;
    }

    return {
      ...kf,
      time: Math.max(0.02, Math.min(0.98, Math.round(nextT * 200) / 200)),
      easing: nextEasing,
      hold: nextHold,
    };
  });

  return {
    ...clip,
    duration:
      strategy === 'snappy_action'
        ? Math.max(0.55, Number((clip.duration * 0.88).toFixed(2)))
        : strategy === 'cinematic_slow'
          ? Math.min(5.0, Number((clip.duration * 1.18).toFixed(2)))
          : clip.duration,
    keyframes: sortKeyframes(remapped),
  };
}

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

/**
 * Resets all rig pivots, scales, and positions back to canonical neutral stance.
 */
export function resetRigToNeutral(rig: DinosaurRig): void {
  rig.bodyPivot.position.set(0, rig.baseBodyY, 0);
  rig.bodyPivot.rotation.set(0, 0, 0);
  rig.bodyPivot.scale.set(1, 1, 1);

  rig.headPivot.rotation.set(0, 0, 0);
  rig.jawPivot.rotation.set(0, 0, 0);
  rig.tailPivot.rotation.set(0, 0, 0);
  rig.tailTipPivot.rotation.set(0, 0, 0);

  rig.legL.rotation.set(0, 0, 0);
  rig.legR.rotation.set(0, 0, 0);
  rig.legL.scale.set(1, 1, 1);
  rig.legR.scale.set(1, 1, 1);
  rig.legKneeL.rotation.set(0, 0, 0);
  rig.legKneeR.rotation.set(0, 0, 0);

  if (rig.frontLegL) rig.frontLegL.rotation.set(0, 0, 0);
  if (rig.frontLegR) rig.frontLegR.rotation.set(0, 0, 0);
  if (rig.frontLegKneeL) rig.frontLegKneeL.rotation.set(0, 0, 0);
  if (rig.frontLegKneeR) rig.frontLegKneeR.rotation.set(0, 0, 0);
  if (rig.armL) rig.armL.rotation.set(0, 0, 0);
  if (rig.armR) rig.armR.rotation.set(0, 0, 0);
}

/**
 * Applies a DinoBonePose (degrees/meters) directly to a DinosaurRig,
 * plus weight-calibrated breathing & squash-stretch volume preservation.
 */
export function applyBonePoseToRig(
  rig: DinosaurRig,
  pose: DinoBonePose,
  elapsedSec: number,
  muscleSpring = 0.35,
  weightProfile: MotionWeightProfile = 'balanced',
): void {
  const isAqua = rig.species === 'mosasaurus' || rig.species === 'plesiosaurus';
  const isSky = rig.species === 'pteranodon' || rig.species === 'quetzalcoatlus';

  const breathFreq =
    weightProfile === 'agile' ? 3.5 : weightProfile === 'colossal' ? 1.85 : 2.6;
  const weightScale =
    weightProfile === 'agile' ? 0.78 : weightProfile === 'colossal' ? 1.32 : 1.0;

  const breath =
    muscleSpring > 0.01
      ? Math.sin(elapsedSec * breathFreq) * 0.024 * muscleSpring * weightScale
      : 0;

  rig.bodyPivot.position.set(0, rig.baseBodyY + pose.bodyPosY + breath, pose.bodyPosZ);
  rig.bodyPivot.rotation.set(
    pose.bodyRotX * DEG2RAD,
    pose.bodyRotY * DEG2RAD,
    pose.bodyRotZ * DEG2RAD,
  );

  if (muscleSpring > 0.01) {
    const chestExpand = Math.sin(elapsedSec * breathFreq) * 0.024 * muscleSpring * weightScale;
    const jawBreath = (pose.jawOpen / 60) * 0.042 * muscleSpring;
    // Dynamic weight compression when crouching / landing vs vertical stretch when vaulting
    const squashCrouch =
      pose.bodyPosY < -0.06
        ? Math.min(0.085, (-pose.bodyPosY - 0.06) * 0.16 * muscleSpring * weightScale)
        : 0;
    const vaultStretch =
      pose.bodyPosY > 0.32
        ? Math.min(0.07, (pose.bodyPosY - 0.32) * 0.045 * muscleSpring)
        : 0;

    rig.bodyPivot.scale.set(
      1 + chestExpand + jawBreath + squashCrouch * 0.7 - vaultStretch * 0.35,
      1 + chestExpand * 0.65 + jawBreath * 0.35 - squashCrouch + vaultStretch,
      1 - jawBreath * 0.25 + squashCrouch * 0.35 - vaultStretch * 0.25,
    );
  } else {
    rig.bodyPivot.scale.set(1, 1, 1);
  }

  rig.headPivot.rotation.set(
    pose.headRotX * DEG2RAD,
    pose.headRotY * DEG2RAD,
    pose.headRotZ * DEG2RAD,
  );
  rig.jawPivot.rotation.set(Math.max(0, pose.jawOpen) * DEG2RAD, 0, 0);

  rig.tailPivot.rotation.set(pose.tailBaseX * DEG2RAD, pose.tailBaseY * DEG2RAD, 0);
  rig.tailTipPivot.rotation.set(pose.tailTipX * DEG2RAD, pose.tailTipY * DEG2RAD, 0);

  // Hind legs / rear flippers
  rig.legL.rotation.set(pose.legLX * DEG2RAD, 0, pose.legLZ * DEG2RAD);
  rig.legR.rotation.set(pose.legRX * DEG2RAD, 0, pose.legRZ * DEG2RAD);
  rig.legL.scale.set(1, 1, 1);
  rig.legR.scale.set(1, 1, 1);

  if (isAqua) {
    rig.legKneeL.rotation.set(0, 0, pose.kneeLX * DEG2RAD);
    rig.legKneeR.rotation.set(0, 0, pose.kneeRX * DEG2RAD);
  } else {
    rig.legKneeL.rotation.set(pose.kneeLX * DEG2RAD, 0, 0);
    rig.legKneeR.rotation.set(pose.kneeRX * DEG2RAD, 0, 0);
  }

  // Forelimbs: Wings (sky), Front Flippers (aqua), Front Legs (quad), or Arms (bipeds)
  if (rig.frontLegL && rig.frontLegR) {
    rig.frontLegL.rotation.set(
      pose.frontLX * DEG2RAD,
      pose.frontLY * DEG2RAD,
      pose.frontLZ * DEG2RAD,
    );
    rig.frontLegR.rotation.set(
      pose.frontRX * DEG2RAD,
      pose.frontRY * DEG2RAD,
      pose.frontRZ * DEG2RAD,
    );
    if (rig.frontLegKneeL && rig.frontLegKneeR) {
      if (isSky || isAqua) {
        rig.frontLegKneeL.rotation.set(0, 0, pose.frontKneeLZ * DEG2RAD);
        rig.frontLegKneeR.rotation.set(0, 0, pose.frontKneeRZ * DEG2RAD);
      } else {
        rig.frontLegKneeL.rotation.set(pose.frontKneeLZ * DEG2RAD, 0, 0);
        rig.frontLegKneeR.rotation.set(pose.frontKneeRZ * DEG2RAD, 0, 0);
      }
    }
  } else if (rig.armL && rig.armR) {
    rig.armL.rotation.set(
      pose.frontLX * DEG2RAD,
      pose.frontLY * DEG2RAD,
      pose.frontLZ * DEG2RAD,
    );
    rig.armR.rotation.set(
      pose.frontRX * DEG2RAD,
      pose.frontRY * DEG2RAD,
      pose.frontRZ * DEG2RAD,
    );
  }
}

/**
 * Captures the current Three.js pivot transforms from a DinosaurRig back into a DinoBonePose.
 */
export function capturePoseFromRig(rig: DinosaurRig): DinoBonePose {
  const isAqua = rig.species === 'mosasaurus' || rig.species === 'plesiosaurus';
  const isSky = rig.species === 'pteranodon' || rig.species === 'quetzalcoatlus';
  const round1 = (n: number) => Math.round(n * 10) / 10;
  const round2 = (n: number) => Math.round(n * 100) / 100;

  let frontLX = 0;
  let frontLY = 0;
  let frontLZ = 0;
  let frontKneeLZ = 0;
  let frontRX = 0;
  let frontRY = 0;
  let frontRZ = 0;
  let frontKneeRZ = 0;

  if (rig.frontLegL && rig.frontLegR) {
    frontLX = round1(rig.frontLegL.rotation.x * RAD2DEG);
    frontLY = round1(rig.frontLegL.rotation.y * RAD2DEG);
    frontLZ = round1(rig.frontLegL.rotation.z * RAD2DEG);
    frontRX = round1(rig.frontLegR.rotation.x * RAD2DEG);
    frontRY = round1(rig.frontLegR.rotation.y * RAD2DEG);
    frontRZ = round1(rig.frontLegR.rotation.z * RAD2DEG);
    if (rig.frontLegKneeL && rig.frontLegKneeR) {
      if (isSky || isAqua) {
        frontKneeLZ = round1(rig.frontLegKneeL.rotation.z * RAD2DEG);
        frontKneeRZ = round1(rig.frontLegKneeR.rotation.z * RAD2DEG);
      } else {
        frontKneeLZ = round1(rig.frontLegKneeL.rotation.x * RAD2DEG);
        frontKneeRZ = round1(rig.frontLegKneeR.rotation.x * RAD2DEG);
      }
    }
  } else if (rig.armL && rig.armR) {
    frontLX = round1(rig.armL.rotation.x * RAD2DEG);
    frontLY = round1(rig.armL.rotation.y * RAD2DEG);
    frontLZ = round1(rig.armL.rotation.z * RAD2DEG);
    frontRX = round1(rig.armR.rotation.x * RAD2DEG);
    frontRY = round1(rig.armR.rotation.y * RAD2DEG);
    frontRZ = round1(rig.armR.rotation.z * RAD2DEG);
  }

  return {
    bodyPosY: round2(rig.bodyPivot.position.y - rig.baseBodyY),
    bodyPosZ: round2(rig.bodyPivot.position.z),
    bodyRotX: round1(rig.bodyPivot.rotation.x * RAD2DEG),
    bodyRotY: round1(rig.bodyPivot.rotation.y * RAD2DEG),
    bodyRotZ: round1(rig.bodyPivot.rotation.z * RAD2DEG),
    headRotX: round1(rig.headPivot.rotation.x * RAD2DEG),
    headRotY: round1(rig.headPivot.rotation.y * RAD2DEG),
    headRotZ: round1(rig.headPivot.rotation.z * RAD2DEG),
    jawOpen: Math.max(0, round1(rig.jawPivot.rotation.x * RAD2DEG)),
    tailBaseX: round1(rig.tailPivot.rotation.x * RAD2DEG),
    tailBaseY: round1(rig.tailPivot.rotation.y * RAD2DEG),
    tailTipX: round1(rig.tailTipPivot.rotation.x * RAD2DEG),
    tailTipY: round1(rig.tailTipPivot.rotation.y * RAD2DEG),
    legLX: round1(rig.legL.rotation.x * RAD2DEG),
    legLZ: round1(rig.legL.rotation.z * RAD2DEG),
    kneeLX: round1((isAqua ? rig.legKneeL.rotation.z : rig.legKneeL.rotation.x) * RAD2DEG),
    legRX: round1(rig.legR.rotation.x * RAD2DEG),
    legRZ: round1(rig.legR.rotation.z * RAD2DEG),
    kneeRX: round1((isAqua ? rig.legKneeR.rotation.z : rig.legKneeR.rotation.x) * RAD2DEG),
    frontLX,
    frontLY,
    frontLZ,
    frontKneeLZ,
    frontRX,
    frontRY,
    frontRZ,
    frontKneeRZ,
  };
}

// ============================================================================
// PROCEDURAL IN-GAME PREVIEW & KEYFRAME BAKER
// ============================================================================

export interface GamePreviewMeta {
  id: GamePreviewAnimId;
  label: string;
  duration: number;
  category: AnimClipCategory;
}

export const GAME_PREVIEW_ANIMS: GamePreviewMeta[] = [
  { id: 'idle', label: 'Idle Breathing', duration: 2.6, category: 'locomotion' },
  { id: 'walk', label: 'Walk / Cruise', duration: 1.2, category: 'locomotion' },
  { id: 'sprint', label: 'Sprint / Fly / Swim', duration: 0.85, category: 'locomotion' },
  { id: 'combo', label: 'Bite Combo Strike', duration: 0.9, category: 'combat' },
  { id: 'heavy', label: 'Heavy Finisher', duration: 1.25, category: 'combat' },
  { id: 'tail_whip', label: 'Tail Whip 360°', duration: 1.0, category: 'combat' },
  { id: 'meteor_leap', label: 'Cataclysm Leap', duration: 1.55, category: 'combat' },
  { id: 'frenzy_barrage', label: 'Frenzy Barrage', duration: 1.2, category: 'combat' },
  { id: 'roar', label: 'Apex Roar', duration: 1.6, category: 'emote' },
  { id: 'drink', label: 'Drink / Graze', duration: 2.2, category: 'emote' },
  { id: 'guard', label: 'Ironhide Guard', duration: 1.8, category: 'combat' },
  { id: 'death', label: 'Collapse / Faint', duration: 1.4, category: 'emote' },
];

export function buildGameAnimParams(
  animId: GamePreviewAnimId,
  species: SpeciesId,
  normalizedT: number,
  elapsedSec: number,
  muscleSimIntensity = 0.72,
): AnimParams {
  const isSky = species === 'pteranodon' || species === 'quetzalcoatlus';
  const isAqua = species === 'mosasaurus' || species === 'plesiosaurus';
  const countdown = Math.max(0.001, 1 - normalizedT);

  const base: AnimParams = {
    time: elapsedSec,
    speedRatio: 0,
    attackAnim: 0,
    roarAnim: 0,
    drinkAnim: 0,
    inWater: isAqua,
    isFlying: isSky && (animId === 'sprint' || animId === 'meteor_leap'),
    muscleSimIntensity,
  };

  switch (animId) {
    case 'idle':
      return base;
    case 'walk':
      return { ...base, speedRatio: 0.55, isFlying: isSky };
    case 'sprint':
      return { ...base, speedRatio: 1.35, isFlying: isSky, inWater: isAqua };
    case 'combo':
      return { ...base, inCombat: true, attackAnim: countdown, attackComboStep: 3 };
    case 'heavy':
      return { ...base, inCombat: true, heavySkillAnim: countdown };
    case 'tail_whip':
      return { ...base, inCombat: true, tailWhipAnim: countdown };
    case 'meteor_leap':
      return { ...base, inCombat: true, ultimateAnim: countdown };
    case 'frenzy_barrage':
      return { ...base, inCombat: true, flurryAnim: countdown };
    case 'roar':
      return { ...base, roarAnim: countdown };
    case 'drink':
      return { ...base, drinkAnim: Math.sin(normalizedT * Math.PI) };
    case 'guard':
      return { ...base, inCombat: true, blockAnim: Math.sin(normalizedT * Math.PI) };
    case 'death':
      return { ...base, deathAnim: normalizedT };
    default:
      return base;
  }
}

export function bakeGameAnimToClip(
  rig: DinosaurRig,
  animId: GamePreviewAnimId,
): DinoAnimClip {
  const meta =
    GAME_PREVIEW_ANIMS.find((a) => a.id === animId) ?? GAME_PREVIEW_ANIMS[0];
  const sampleCount = 8;
  const keyframes: DinoKeyframe[] = [];

  rig.biomech.lastTime = 0;
  rig.biomech.gaitPhase = 0;
  rig.biomech.neckLag = 0;
  rig.biomech.neckVel = 0;
  rig.biomech.tailLag = 0;
  rig.biomech.tailVel = 0;
  rig.biomech.impactSquash = 0;
  rig.biomech.impactVel = 0;
  rig.biomech.wasAirborne = false;

  for (let i = 0; i < sampleCount; i++) {
    const t = i / (sampleCount - 1);
    const elapsed = t * meta.duration;
    const params = buildGameAnimParams(animId, rig.species, t, elapsed, 0);
    animateDinosaurRig(rig, params);
    const pose = capturePoseFromRig(rig);
    keyframes.push({
      id: `kf_bake_${Date.now()}_${i}`,
      time: Number(t.toFixed(3)),
      label: i === 0 ? 'Start' : i === sampleCount - 1 ? 'End' : `Key ${i + 1}`,
      easing: animId === 'walk' || animId === 'sprint' ? 'flow' : 'smooth',
      hold: 0,
      pose,
    });
  }

  return {
    id: `custom_${animId}_${Date.now()}`,
    name: `${meta.label} (Custom)`,
    category: 'custom',
    duration: meta.duration,
    loop: animId !== 'death',
    muscleSpring: 0.35,
    overlapLag: getDefaultOverlapLag(rig.species),
    weightProfile: getDefaultWeightProfile(rig.species),
    builtIn: false,
    keyframes,
  };
}

// ============================================================================
// REDESIGNED ASYMMETRIC BIOMECHANICAL STARTER CLIPS (PER SPECIES DOMAIN)
// ============================================================================

function kf(
  id: string,
  time: number,
  label: string,
  easing: AnimEasing,
  pose: Partial<DinoBonePose>,
  hold = 0,
): DinoKeyframe {
  return { id, time, label, easing, hold, pose: createPose(pose) };
}

export function getBuiltInClipsForSpecies(species: SpeciesId): DinoAnimClip[] {
  const isSky = species === 'pteranodon' || species === 'quetzalcoatlus';
  const isAqua = species === 'mosasaurus' || species === 'plesiosaurus';
  const isQuad = species === 'triceratops';
  const isRaptor = species === 'raptor';
  const weightProfile = getDefaultWeightProfile(species);
  const overlapLag = getDefaultOverlapLag(species);

  if (isSky) {
    return [
      {
        id: 'builtin_sky_soar',
        name: 'Wingbeat Flight',
        category: 'locomotion',
        duration: species === 'quetzalcoatlus' ? 1.56 : 1.28,
        loop: true,
        muscleSpring: 0.38,
        overlapLag: 0.085,
        weightProfile,
        builtIn: true,
        keyframes: [
          // Asymmetric pterosaur rhythm: wrist-feathered upstroke crest -> powerful forward-swept downstroke -> thermal glide window
          kf('k1', 0, 'Feathered Upstroke', 'heavyIn', {
            bodyPosY: 0.32,
            bodyRotX: -7,
            headRotX: 6.5,
            jawOpen: 7,
            frontLX: -12,
            frontRX: -12,
            frontLY: -16,
            frontRY: 16,
            frontLZ: 50,
            frontRZ: -50,
            frontKneeLZ: -34,
            frontKneeRZ: 34,
            legLX: 38,
            legRX: 38,
            tailBaseX: -8,
          }),
          kf('k2', 0.32, 'Power Downstroke', 'overshoot', {
            bodyPosY: 0.82,
            bodyRotX: 9,
            headRotX: -8.5,
            jawOpen: 12,
            frontLX: 14,
            frontRX: 14,
            frontLY: 14,
            frontRY: -14,
            frontLZ: -48,
            frontRZ: 48,
            frontKneeLZ: -22,
            frontKneeRZ: 22,
            legLX: 48,
            legRX: 48,
            tailBaseX: 10,
          }, 0.05),
          kf('k3', 0.64, 'Thermal Camber Glide', 'flow', {
            bodyPosY: 0.66,
            bodyRotX: 2,
            headRotX: -2,
            jawOpen: 6,
            frontLX: 4,
            frontRX: 4,
            frontLY: 4,
            frontRY: -4,
            frontLZ: 8,
            frontRZ: -8,
            frontKneeLZ: -12,
            frontKneeRZ: 12,
            legLX: 42,
            legRX: 42,
            tailBaseX: 2,
          }),
          kf('k4', 1, 'Feathered Upstroke', 'flow', {
            bodyPosY: 0.32,
            bodyRotX: -7,
            headRotX: 6.5,
            jawOpen: 7,
            frontLX: -12,
            frontRX: -12,
            frontLY: -16,
            frontRY: 16,
            frontLZ: 50,
            frontRZ: -50,
            frontKneeLZ: -34,
            frontKneeRZ: 34,
            legLX: 38,
            legRX: 38,
            tailBaseX: -8,
          }),
        ],
      },
      {
        id: 'builtin_sky_dive',
        name: 'Swoop Dive Strike',
        category: 'combat',
        duration: 1.55,
        loop: true,
        muscleSpring: 0.3,
        overlapLag: 0.07,
        weightProfile,
        builtIn: true,
        keyframes: [
          kf('k1', 0, 'High Hover', 'anticipate', {
            bodyPosY: 1.2,
            bodyRotX: -12,
            headRotX: 10,
            frontLZ: 38,
            frontRZ: -38,
            jawOpen: 16,
            legLX: 42,
            legRX: 42,
          }, 0.12),
          kf('k2', 0.38, 'Folded Plunge', 'snappy', {
            bodyPosY: 0.22,
            bodyPosZ: 0.54,
            bodyRotX: 38,
            headRotX: -18,
            jawOpen: 48,
            frontLX: 28,
            frontRX: 28,
            frontLY: -38,
            frontRY: 38,
            frontLZ: -14,
            frontRZ: 14,
            frontKneeLZ: -38,
            frontKneeRZ: 38,
            legLX: -50,
            legRX: -50,
            kneeLX: 34,
            kneeRX: 34,
          }, 0.14),
          kf('k3', 0.62, 'Brake Flare', 'overshoot', {
            bodyPosY: 0.88,
            bodyPosZ: 0.1,
            bodyRotX: -28,
            headRotX: -14,
            jawOpen: 32,
            frontLZ: -36,
            frontRZ: 36,
            frontKneeLZ: 28,
            frontKneeRZ: -28,
            legLX: 20,
            legRX: 20,
          }),
          kf('k4', 1, 'High Hover', 'smooth', {
            bodyPosY: 1.2,
            bodyRotX: -12,
            headRotX: 10,
            frontLZ: 38,
            frontRZ: -38,
            jawOpen: 16,
            legLX: 42,
            legRX: 42,
          }),
        ],
      },
      {
        id: 'builtin_sky_screech',
        name: 'Territorial Screech',
        category: 'emote',
        duration: 1.85,
        loop: true,
        muscleSpring: 0.45,
        overlapLag: 0.08,
        weightProfile,
        builtIn: true,
        keyframes: [
          kf('k1', 0, 'Quad Knuckle Coil', 'anticipate', {
            bodyPosY: -0.08,
            frontLZ: -26,
            frontRZ: 26,
            frontLY: -30,
            frontRY: 30,
            frontKneeLZ: -38,
            frontKneeRZ: 38,
            jawOpen: 6,
          }),
          kf('k2', 0.28, 'Wing Spread Cry', 'snappy', {
            bodyPosY: 0.22,
            bodyRotX: -24,
            headRotX: -36,
            jawOpen: 56,
            frontLZ: 36,
            frontRZ: -36,
            frontLY: 10,
            frontRY: -10,
            frontKneeLZ: 26,
            frontKneeRZ: -26,
          }, 0.18),
          kf('k3', 0.68, 'Head Shake Cry', 'overshoot', {
            bodyPosY: 0.14,
            bodyRotX: -18,
            headRotX: -28,
            headRotY: 20,
            jawOpen: 50,
            frontLZ: 24,
            frontRZ: -24,
            frontKneeLZ: 18,
            frontKneeRZ: -18,
          }),
          kf('k4', 1, 'Quad Knuckle Coil', 'smooth', {
            bodyPosY: -0.08,
            frontLZ: -26,
            frontRZ: 26,
            frontLY: -30,
            frontRY: 30,
            frontKneeLZ: -38,
            frontKneeRZ: 38,
            jawOpen: 6,
          }),
        ],
      },
    ];
  }

  if (isAqua) {
    const isMosa = species === 'mosasaurus';
    return [
      isMosa
        ? {
            id: 'builtin_aqua_swim',
            name: 'Carangiform Fluke Swim',
            category: 'locomotion',
            duration: 1.38,
            loop: true,
            muscleSpring: 0.36,
            overlapLag: 0.13,
            weightProfile,
            builtIn: true,
            keyframes: [
              // True carangiform traveling S-wave: moderate body yaw -> high-amplitude caudal peduncle & crescent fluke whip; flippers act as hydrofoil steering planes
              kf('k1', 0, 'Fluke Whip L', 'flow', {
                bodyPosY: 0.12,
                bodyRotY: 11,
                bodyRotZ: -5,
                headRotY: -8,
                headRotZ: 3,
                tailBaseY: -28,
                tailTipY: -46,
                frontLX: 18,
                frontRX: 18,
                frontLZ: -18,
                frontRZ: 18,
                frontKneeLZ: -12,
                frontKneeRZ: 12,
                legLZ: -14,
                legRZ: 14,
              }),
              kf('k2', 0.25, 'Mid Wave Crest', 'flow', {
                bodyPosY: 0.2,
                bodyRotY: 2,
                bodyRotZ: -1,
                headRotY: -1,
                tailBaseY: -8,
                tailTipY: 22,
                frontLX: 22,
                frontRX: 22,
                frontLZ: -24,
                frontRZ: 24,
                frontKneeLZ: -16,
                frontKneeRZ: 16,
                legLZ: -18,
                legRZ: 18,
              }),
              kf('k3', 0.5, 'Fluke Whip R', 'flow', {
                bodyPosY: 0.12,
                bodyRotY: -11,
                bodyRotZ: 5,
                headRotY: 8,
                headRotZ: -3,
                tailBaseY: 28,
                tailTipY: 46,
                frontLX: 18,
                frontRX: 18,
                frontLZ: -18,
                frontRZ: 18,
                frontKneeLZ: -12,
                frontKneeRZ: 12,
                legLZ: -14,
                legRZ: 14,
              }),
              kf('k4', 0.75, 'Mid Wave Trough', 'flow', {
                bodyPosY: 0.06,
                bodyRotY: -2,
                bodyRotZ: 1,
                headRotY: 1,
                tailBaseY: 8,
                tailTipY: -22,
                frontLX: 14,
                frontRX: 14,
                frontLZ: -14,
                frontRZ: 14,
                frontKneeLZ: -10,
                frontKneeRZ: 10,
                legLZ: -12,
                legRZ: 12,
              }),
              kf('k5', 1, 'Fluke Whip L', 'flow', {
                bodyPosY: 0.12,
                bodyRotY: 11,
                bodyRotZ: -5,
                headRotY: -8,
                headRotZ: 3,
                tailBaseY: -28,
                tailTipY: -46,
                frontLX: 18,
                frontRX: 18,
                frontLZ: -18,
                frontRZ: 18,
                frontKneeLZ: -12,
                frontKneeRZ: 12,
                legLZ: -14,
                legRZ: 14,
              }),
            ],
          }
        : {
            id: 'builtin_aqua_swim',
            name: '4-Flipper Tandem Flight',
            category: 'locomotion',
            duration: 1.52,
            loop: true,
            muscleSpring: 0.34,
            overlapLag: 0.11,
            weightProfile,
            builtIn: true,
            keyframes: [
              // True Plesiosaur tandem hydrofoil underwater flight: rigid carapace, figure-8 fore-flipper downstroke paired with phase-lagged hind-flipper recovery
              kf('k1', 0, 'Fore Downstroke', 'flow', {
                bodyPosY: 0.24,
                bodyRotX: 5,
                bodyRotY: 2,
                headRotX: -5,
                headRotY: -2,
                tailBaseX: -6,
                tailBaseY: -6,
                tailTipY: -10,
                frontLX: 24,
                frontRX: 24,
                frontLZ: -44,
                frontRZ: 44,
                frontKneeLZ: -26,
                frontKneeRZ: 26,
                legLX: -14,
                legRX: -14,
                legLZ: 32,
                legRZ: -32,
                kneeLX: 18,
                kneeRX: -18,
              }),
              kf('k2', 0.26, 'Hind Vortex Catch', 'flow', {
                bodyPosY: 0.18,
                bodyRotX: 1,
                headRotX: -1,
                tailBaseX: 4,
                frontLX: -8,
                frontRX: -8,
                frontLZ: 4,
                frontRZ: -4,
                frontKneeLZ: 14,
                frontKneeRZ: -14,
                legLX: 22,
                legRX: 22,
                legLZ: -42,
                legRZ: 42,
                kneeLX: -24,
                kneeRX: 24,
              }),
              kf('k3', 0.52, 'Fore Upstroke Crest', 'flow', {
                bodyPosY: 0.08,
                bodyRotX: -5,
                bodyRotY: -2,
                headRotX: 5,
                headRotY: 2,
                tailBaseX: 6,
                tailBaseY: 6,
                tailTipY: 10,
                frontLX: -22,
                frontRX: -22,
                frontLZ: 46,
                frontRZ: -46,
                frontKneeLZ: 28,
                frontKneeRZ: -28,
                legLX: -18,
                legRX: -18,
                legLZ: -12,
                legRZ: 12,
                kneeLX: -10,
                kneeRX: 10,
              }),
              kf('k4', 0.76, 'Hind Upstroke Crest', 'flow', {
                bodyPosY: 0.15,
                bodyRotX: -1,
                headRotX: 1,
                frontLX: 12,
                frontRX: 12,
                frontLZ: -10,
                frontRZ: 10,
                frontKneeLZ: -14,
                frontKneeRZ: 14,
                legLX: -20,
                legRX: -20,
                legLZ: 42,
                legRZ: -42,
                kneeLX: 24,
                kneeRX: -24,
              }),
              kf('k5', 1, 'Fore Downstroke', 'flow', {
                bodyPosY: 0.24,
                bodyRotX: 5,
                bodyRotY: 2,
                headRotX: -5,
                headRotY: -2,
                tailBaseX: -6,
                tailBaseY: -6,
                tailTipY: -10,
                frontLX: 24,
                frontRX: 24,
                frontLZ: -44,
                frontRZ: 44,
                frontKneeLZ: -26,
                frontKneeRZ: 26,
                legLX: -14,
                legRX: -14,
                legLZ: 32,
                legRZ: -32,
                kneeLX: 18,
                kneeRX: -18,
              }),
            ],
          },
      {
        id: 'builtin_aqua_breach',
        name: 'Breach & Snap',
        category: 'combat',
        duration: 1.65,
        loop: true,
        muscleSpring: 0.35,
        overlapLag: 0.1,
        weightProfile,
        builtIn: true,
        keyframes: [
          kf('k1', 0, 'Deep Coil', 'heavyIn', {
            bodyPosY: -0.28,
            bodyRotX: -16,
            tailBaseX: -20,
            tailTipX: -28,
            jawOpen: 14,
            frontLZ: 32,
            frontRZ: -32,
          }, 0.1),
          kf('k2', 0.34, 'Apex Breach', 'heavyOut', {
            bodyPosY: 1.24,
            bodyPosZ: 0.48,
            bodyRotX: -34,
            headRotX: -16,
            jawOpen: 58,
            frontLZ: -42,
            frontRZ: 42,
            tailBaseX: 24,
            tailTipX: 32,
          }, 0.14),
          kf('k3', 0.54, 'Jaw Clamp Snap', 'snappy', {
            bodyPosY: 0.58,
            bodyPosZ: 0.6,
            bodyRotX: 26,
            headRotX: 20,
            jawOpen: 3,
            frontLZ: 16,
            frontRZ: -16,
            tailBaseY: 32,
            tailTipY: 48,
          }, 0.16),
          kf('k4', 1, 'Deep Coil', 'smooth', {
            bodyPosY: -0.28,
            bodyRotX: -16,
            tailBaseX: -20,
            tailTipX: -28,
            jawOpen: 14,
            frontLZ: 32,
            frontRZ: -32,
          }),
        ],
      },
    ];
  }

  if (isQuad) {
    return [
      {
        id: 'builtin_quad_march',
        name: 'Heavy Quadruped Walk',
        category: 'locomotion',
        duration: 1.48,
        loop: true,
        muscleSpring: 0.45,
        overlapLag: 0.075,
        weightProfile: 'colossal',
        builtIn: true,
        keyframes: [
          // 4-beat lateral-sequence diagonal walk with heavy frill inertial nod (headRotX) & suspension-bridge tail bounce (tailBaseX/tailTipX)
          kf('k1', 0, 'L Plant Dip', 'flow', {
            bodyPosY: -0.09,
            bodyRotX: 3,
            bodyRotY: -3,
            bodyRotZ: 4,
            headRotX: 6,
            headRotY: 3,
            tailBaseX: -6,
            tailBaseY: 14,
            tailTipX: -11,
            tailTipY: 22,
            legLX: -24,
            kneeLX: 24,
            legRX: 22,
            kneeRX: 8,
            frontLX: 24,
            frontLZ: -5,
            frontKneeLZ: -10,
            frontRX: -24,
            frontRZ: 5,
            frontKneeRZ: -26,
          }),
          kf('k2', 0.25, 'Mid Rise L', 'flow', {
            bodyPosY: 0.04,
            bodyRotX: -2,
            bodyRotY: 0,
            bodyRotZ: 1,
            headRotX: -4,
            headRotY: 0,
            tailBaseX: 5,
            tailBaseY: 4,
            tailTipX: 9,
            tailTipY: 8,
            legLX: -4,
            kneeLX: 12,
            legRX: 6,
            kneeRX: 34,
            frontLX: 4,
            frontLZ: -4,
            frontKneeLZ: -28,
            frontRX: -6,
            frontRZ: 4,
            frontKneeRZ: -8,
          }),
          kf('k3', 0.5, 'R Plant Dip', 'flow', {
            bodyPosY: -0.09,
            bodyRotX: 3,
            bodyRotY: 3,
            bodyRotZ: -4,
            headRotX: 6,
            headRotY: -3,
            tailBaseX: -6,
            tailBaseY: -14,
            tailTipX: -11,
            tailTipY: -22,
            legLX: 22,
            kneeLX: 8,
            legRX: -24,
            kneeRX: 24,
            frontLX: -24,
            frontLZ: -5,
            frontKneeLZ: -26,
            frontRX: 24,
            frontRZ: 5,
            frontKneeRZ: -10,
          }),
          kf('k4', 0.75, 'Mid Rise R', 'flow', {
            bodyPosY: 0.04,
            bodyRotX: -2,
            bodyRotY: 0,
            bodyRotZ: -1,
            headRotX: -4,
            headRotY: 0,
            tailBaseX: 5,
            tailBaseY: -4,
            tailTipX: 9,
            tailTipY: -8,
            legLX: 6,
            kneeLX: 34,
            legRX: -4,
            kneeRX: 12,
            frontLX: -6,
            frontLZ: -4,
            frontKneeLZ: -8,
            frontRX: 4,
            frontRZ: 4,
            frontKneeRZ: -28,
          }),
          kf('k5', 1, 'L Plant Dip', 'flow', {
            bodyPosY: -0.09,
            bodyRotX: 3,
            bodyRotY: -3,
            bodyRotZ: 4,
            headRotX: 6,
            headRotY: 3,
            tailBaseX: -6,
            tailBaseY: 14,
            tailTipX: -11,
            tailTipY: 22,
            legLX: -24,
            kneeLX: 24,
            legRX: 22,
            kneeRX: 8,
            frontLX: 24,
            frontLZ: -5,
            frontKneeLZ: -10,
            frontRX: -24,
            frontRZ: 5,
            frontKneeRZ: -26,
          }),
        ],
      },
      {
        id: 'builtin_quad_gore',
        name: 'Horn Charge & Gore',
        category: 'combat',
        duration: 1.55,
        loop: true,
        muscleSpring: 0.4,
        overlapLag: 0.07,
        weightProfile: 'colossal',
        builtIn: true,
        keyframes: [
          kf('k1', 0, 'Brace Coil', 'anticipate', {
            bodyPosY: -0.16,
            bodyPosZ: -0.26,
            bodyRotX: 16,
            headRotX: 30,
            jawOpen: 16,
            frontLX: -20,
            frontRX: 20,
          }, 0.14),
          kf('k2', 0.36, 'Ram Drive', 'heavyIn', {
            bodyPosY: -0.2,
            bodyPosZ: 0.58,
            bodyRotX: 24,
            headRotX: 36,
            jawOpen: 8,
            legLX: 30,
            legRX: -28,
            frontLX: 28,
            frontRX: -26,
          }),
          kf('k3', 0.52, 'Gore Toss Snap', 'overshoot', {
            bodyPosY: 0.28,
            bodyPosZ: 0.42,
            bodyRotX: -24,
            headRotX: -40,
            jawOpen: 38,
            tailBaseY: -24,
            tailTipY: -38,
          }, 0.18),
          kf('k4', 1, 'Brace Coil', 'smooth', {
            bodyPosY: -0.16,
            bodyPosZ: -0.26,
            bodyRotX: 16,
            headRotX: 30,
            jawOpen: 16,
            frontLX: -20,
            frontRX: 20,
          }),
        ],
      },
      {
        id: 'builtin_quad_bellow',
        name: 'Frill Threat Display',
        category: 'emote',
        duration: 2.05,
        loop: true,
        muscleSpring: 0.48,
        overlapLag: 0.075,
        weightProfile: 'colossal',
        builtIn: true,
        keyframes: [
          kf('k1', 0, 'Alert Stance', 'smooth', { jawOpen: 8 }),
          kf('k2', 0.28, 'Frill Sweep L', 'snappy', {
            bodyRotX: -12,
            headRotX: -16,
            headRotY: 28,
            headRotZ: -14,
            jawOpen: 40,
            tailBaseY: -20,
          }, 0.14),
          kf('k3', 0.64, 'Frill Sweep R', 'overshoot', {
            bodyRotX: -12,
            headRotX: -16,
            headRotY: -28,
            headRotZ: 14,
            jawOpen: 44,
            tailBaseY: 20,
          }, 0.14),
          kf('k4', 1, 'Alert Stance', 'smooth', { jawOpen: 8 }),
        ],
      },
    ];
  }

  // Land Bipeds (T-Rex, Velociraptor, Spinosaurus) — Paleobiomechanical Locomotion & Combat!
  const raptorWingSpreadL = isRaptor ? 36 : 0;
  const raptorWingSpreadR = isRaptor ? -36 : 0;

  return [
    {
      id: 'builtin_biped_idle',
      name: 'Predator Idle Scan',
      category: 'locomotion',
      duration: 2.9,
      loop: true,
      muscleSpring: 0.55,
      overlapLag,
      weightProfile,
      builtIn: true,
      keyframes: [
        kf('k1', 0, 'Center Alert', 'smooth', {
          bodyPosY: 0,
          bodyRotX: 4,
          headRotX: -4,
          headRotY: 0,
          jawOpen: 8,
          tailBaseX: 2,
          tailBaseY: 10,
          tailTipX: 4,
          tailTipY: 18,
          frontLX: -12,
          frontRX: -12,
          frontLZ: isRaptor ? 12 : 0,
          frontRZ: isRaptor ? -12 : 0,
        }, 0.14),
        kf('k2', 0.28, 'Saccadic Scan L', 'snappy', {
          bodyPosY: -0.05,
          bodyRotX: 7,
          bodyRotY: 6,
          headRotX: 3,
          headRotY: 32,
          headRotZ: -11,
          jawOpen: 12,
          tailBaseX: -3,
          tailBaseY: -16,
          tailTipX: -5,
          tailTipY: -28,
          frontLX: -18,
          frontRX: -8,
          frontLZ: isRaptor ? 18 : 0,
          frontRZ: isRaptor ? -14 : 0,
        }, 0.24),
        kf('k3', 0.65, 'Saccadic Scan R', 'snappy', {
          bodyPosY: 0.04,
          bodyRotX: 2,
          bodyRotY: -6,
          headRotX: -6,
          headRotY: -30,
          headRotZ: 11,
          jawOpen: 7,
          tailBaseX: 3,
          tailBaseY: 18,
          tailTipX: 6,
          tailTipY: 30,
          frontLX: -8,
          frontRX: -18,
          frontLZ: isRaptor ? 14 : 0,
          frontRZ: isRaptor ? -18 : 0,
        }, 0.24),
        kf('k4', 1, 'Center Alert', 'smooth', {
          bodyPosY: 0,
          bodyRotX: 4,
          headRotX: -4,
          headRotY: 0,
          jawOpen: 8,
          tailBaseX: 2,
          tailBaseY: 10,
          tailTipX: 4,
          tailTipY: 18,
          frontLX: -12,
          frontRX: -12,
          frontLZ: isRaptor ? 12 : 0,
          frontRZ: isRaptor ? -12 : 0,
        }),
      ],
    },
    {
      id: 'builtin_biped_sprint',
      name: 'Hunter Sprint Cycle',
      category: 'locomotion',
      duration: isRaptor ? 0.72 : 0.86,
      loop: true,
      muscleSpring: 0.42,
      overlapLag: 0.075,
      weightProfile,
      builtIn: true,
      keyframes: [
        // Paleobiomechanical stride: horizon-stabilized head (counter-pitch/yaw/roll), 2x-frequency vertical suspension-bridge tail resonance (tailBaseX/tailTipX), out-of-phase lateral tail counter-wag, and Raptor wing-balance spread
        kf('k1', 0, 'L Heel Contact', 'flow', {
          bodyPosY: -0.08,
          bodyRotX: 16,
          bodyRotY: -7,
          bodyRotZ: 4,
          headRotX: -14,
          headRotY: 6,
          headRotZ: -3,
          jawOpen: 18,
          tailBaseX: -4,
          tailBaseY: 18,
          tailTipX: -8,
          tailTipY: 30,
          legLX: -46,
          kneeLX: 28,
          legRX: 42,
          kneeRX: 14,
          frontLX: 14,
          frontRX: -28,
          frontLZ: raptorWingSpreadL,
          frontRZ: raptorWingSpreadR,
        }),
        kf('k2', 0.16, 'L Weight Dip', 'flow', {
          bodyPosY: -0.22,
          bodyRotX: 21,
          bodyRotY: -3,
          bodyRotZ: 6,
          headRotX: -19,
          headRotY: 3,
          headRotZ: -5,
          jawOpen: 22,
          tailBaseX: -11,
          tailBaseY: 8,
          tailTipX: -19,
          tailTipY: 16,
          legLX: -16,
          kneeLX: 44,
          legRX: 22,
          kneeRX: 62,
          frontLX: -4,
          frontRX: -18,
          frontLZ: raptorWingSpreadL * 1.15,
          frontRZ: raptorWingSpreadR * 1.15,
        }),
        kf('k3', 0.35, 'L Drive Vault', 'flow', {
          bodyPosY: 0.14,
          bodyRotX: 11,
          bodyRotY: 3,
          bodyRotZ: 1,
          headRotX: -9,
          headRotY: -2,
          headRotZ: -1,
          jawOpen: 14,
          tailBaseX: 9,
          tailBaseY: -6,
          tailTipX: 16,
          tailTipY: 4,
          legLX: 18,
          kneeLX: 10,
          legRX: -24,
          kneeRX: 66,
          frontLX: -18,
          frontRX: -6,
          frontLZ: raptorWingSpreadL * 0.85,
          frontRZ: raptorWingSpreadR * 0.85,
        }),
        kf('k4', 0.5, 'R Heel Contact', 'flow', {
          bodyPosY: -0.08,
          bodyRotX: 16,
          bodyRotY: 7,
          bodyRotZ: -4,
          headRotX: -14,
          headRotY: -6,
          headRotZ: 3,
          jawOpen: 18,
          tailBaseX: -4,
          tailBaseY: -18,
          tailTipX: -8,
          tailTipY: -30,
          legLX: 42,
          kneeLX: 14,
          legRX: -46,
          kneeRX: 28,
          frontLX: -28,
          frontRX: 14,
          frontLZ: raptorWingSpreadL,
          frontRZ: raptorWingSpreadR,
        }),
        kf('k5', 0.66, 'R Weight Dip', 'flow', {
          bodyPosY: -0.22,
          bodyRotX: 21,
          bodyRotY: 3,
          bodyRotZ: -6,
          headRotX: -19,
          headRotY: -3,
          headRotZ: 5,
          jawOpen: 22,
          tailBaseX: -11,
          tailBaseY: -8,
          tailTipX: -19,
          tailTipY: -16,
          legLX: 22,
          kneeLX: 62,
          legRX: -16,
          kneeRX: 44,
          frontLX: -18,
          frontRX: -4,
          frontLZ: raptorWingSpreadL * 1.15,
          frontRZ: raptorWingSpreadR * 1.15,
        }),
        kf('k6', 0.85, 'R Drive Vault', 'flow', {
          bodyPosY: 0.14,
          bodyRotX: 11,
          bodyRotY: -3,
          bodyRotZ: -1,
          headRotX: -9,
          headRotY: 2,
          headRotZ: 1,
          jawOpen: 14,
          tailBaseX: 9,
          tailBaseY: 6,
          tailTipX: 16,
          tailTipY: -4,
          legLX: -24,
          kneeLX: 66,
          legRX: 18,
          kneeRX: 10,
          frontLX: -6,
          frontRX: -18,
          frontLZ: raptorWingSpreadL * 0.85,
          frontRZ: raptorWingSpreadR * 0.85,
        }),
        kf('k7', 1, 'L Heel Contact', 'flow', {
          bodyPosY: -0.08,
          bodyRotX: 16,
          bodyRotY: -7,
          bodyRotZ: 4,
          headRotX: -14,
          headRotY: 6,
          headRotZ: -3,
          jawOpen: 18,
          tailBaseX: -4,
          tailBaseY: 18,
          tailTipX: -8,
          tailTipY: 30,
          legLX: -46,
          kneeLX: 28,
          legRX: 42,
          kneeRX: 14,
          frontLX: 14,
          frontRX: -28,
          frontLZ: raptorWingSpreadL,
          frontRZ: raptorWingSpreadR,
        }),
      ],
    },
    {
      id: 'builtin_biped_bite',
      name: 'Predator Bite Lunge',
      category: 'combat',
      duration: 1.25,
      loop: true,
      muscleSpring: 0.4,
      overlapLag: 0.085,
      weightProfile,
      builtIn: true,
      keyframes: [
        // Classic AAA asymmetric combat timing: slow tense coil -> 0.11s explosive snap -> clamp hit-stop -> rip thrash -> settle
        kf('k1', 0, 'Combat Ready', 'smooth', {
          bodyPosY: -0.06,
          bodyRotX: 6,
          jawOpen: 14,
          frontLX: -18,
          frontRX: -18,
        }),
        kf('k2', 0.28, 'Anticipation Coil', 'heavyIn', {
          bodyPosY: -0.26,
          bodyPosZ: -0.36,
          bodyRotX: -18,
          bodyRotY: -22,
          headRotX: -20,
          jawOpen: 56,
          tailBaseY: 26,
          tailTipY: 40,
          legLX: -20,
          kneeLX: 34,
          legRX: 18,
          kneeRX: 24,
          frontLX: -46,
          frontRX: -34,
        }, 0.16),
        kf('k3', 0.4, 'Explosive Snap', 'snappy', {
          bodyPosY: 0.06,
          bodyPosZ: 0.64,
          bodyRotX: 30,
          bodyRotY: 24,
          headRotX: 26,
          headRotY: 18,
          jawOpen: 3,
          tailBaseY: -32,
          tailTipY: -50,
          legLX: 28,
          legRX: -30,
          frontLX: -70,
          frontRX: 20,
        }, 0.24),
        kf('k4', 0.66, 'Rip Follow-Through', 'overshoot', {
          bodyPosY: -0.06,
          bodyPosZ: 0.2,
          bodyRotX: 14,
          bodyRotY: -18,
          headRotY: -28,
          headRotZ: -20,
          jawOpen: 18,
          tailBaseY: 24,
          tailTipY: 38,
        }),
        kf('k5', 1, 'Combat Ready', 'smooth', {
          bodyPosY: -0.06,
          bodyRotX: 6,
          jawOpen: 14,
          frontLX: -18,
          frontRX: -18,
        }),
      ],
    },
    {
      id: 'builtin_biped_roar',
      name: 'Apex Territory Roar',
      category: 'emote',
      duration: 2.15,
      loop: true,
      muscleSpring: 0.6,
      overlapLag: 0.095,
      weightProfile,
      builtIn: true,
      keyframes: [
        kf('k1', 0, 'Inhale Crouch', 'anticipate', {
          bodyPosY: -0.22,
          bodyRotX: 16,
          headRotX: 18,
          jawOpen: 6,
          legLX: -16,
          legRX: 12,
          kneeLX: 26,
          kneeRX: 22,
          frontLX: -26,
          frontRX: -26,
        }, 0.14),
        kf('k2', 0.24, 'Skyward Burst', 'snappy', {
          bodyPosY: 0.28,
          bodyPosZ: -0.14,
          bodyRotX: -32,
          headRotX: -40,
          jawOpen: 60,
          tailBaseX: 16,
          tailBaseY: -24,
          tailTipY: -40,
          frontLX: -60,
          frontRX: -60,
          frontLZ: raptorWingSpreadL,
          frontRZ: raptorWingSpreadR,
        }, 0.22),
        kf('k3', 0.62, 'Dominant Shake', 'overshoot', {
          bodyPosY: 0.18,
          bodyRotX: -24,
          bodyRotY: 16,
          headRotX: -30,
          headRotY: -24,
          headRotZ: 14,
          jawOpen: 54,
          tailBaseY: 30,
          tailTipY: 46,
          frontLX: -46,
          frontRX: -62,
          frontLZ: raptorWingSpreadL * 0.8,
          frontRZ: raptorWingSpreadR * 0.8,
        }, 0.14),
        kf('k4', 1, 'Inhale Crouch', 'smooth', {
          bodyPosY: -0.22,
          bodyRotX: 16,
          headRotX: 18,
          jawOpen: 6,
          legLX: -16,
          legRX: 12,
          kneeLX: 26,
          kneeRX: 22,
          frontLX: -26,
          frontRX: -26,
        }),
      ],
    },
    {
      id: 'builtin_biped_tailwhip',
      name: '360° Tail Shatter',
      category: 'combat',
      duration: 1.2,
      loop: true,
      muscleSpring: 0.3,
      overlapLag: 0.1,
      weightProfile,
      builtIn: true,
      keyframes: [
        kf('k1', 0, 'Torque Windup', 'anticipate', {
          bodyPosY: -0.18,
          bodyRotY: -28,
          bodyRotZ: -12,
          tailBaseY: -42,
          tailTipY: -62,
          jawOpen: 22,
        }, 0.12),
        kf('k2', 0.44, 'Peak Whip Spin', 'snappy', {
          bodyPosY: 0.16,
          bodyRotX: 14,
          bodyRotY: 195,
          bodyRotZ: 20,
          headRotY: -26,
          tailBaseY: 58,
          tailTipY: 76,
          jawOpen: 44,
          legLX: -26,
          legRX: 26,
        }),
        kf('k3', 0.74, 'Brake Recovery', 'overshoot', {
          bodyPosY: -0.12,
          bodyRotY: 365,
          bodyRotZ: -10,
          tailBaseY: 38,
          tailTipY: 54,
          jawOpen: 16,
        }),
        kf('k4', 1, 'Settle', 'smooth', {
          bodyPosY: 0,
          bodyRotY: 360,
          jawOpen: 12,
        }),
      ],
    },
    {
      id: 'builtin_biped_leap',
      name: 'Meteor Pounce Leap',
      category: 'combat',
      duration: 1.65,
      loop: true,
      muscleSpring: 0.45,
      overlapLag: 0.085,
      weightProfile,
      builtIn: true,
      keyframes: [
        // True ballistic parabola timing: deep coil -> explosive launch -> float hang-time -> rapid gravity plunge -> bounce crater impact
        kf('k1', 0, 'Coiled Crouch', 'anticipate', {
          bodyPosY: -0.48,
          bodyRotX: 22,
          headRotX: 20,
          legLX: -38,
          legRX: -38,
          kneeLX: 68,
          kneeRX: 68,
          frontLX: -48,
          frontRX: -48,
          jawOpen: 18,
        }, 0.14),
        kf('k2', 0.32, 'Apex Hang-Time', 'heavyOut', {
          bodyPosY: 2.05,
          bodyPosZ: 0.44,
          bodyRotX: -30,
          headRotX: -22,
          jawOpen: 56,
          legLX: -56,
          legRX: -48,
          kneeLX: 54,
          kneeRX: 50,
          frontLX: -72,
          frontRX: -72,
          frontLZ: raptorWingSpreadL * 1.25,
          frontRZ: raptorWingSpreadR * 1.25,
          tailBaseX: 24,
        }, 0.12),
        kf('k3', 0.54, 'Dive Plunge', 'heavyIn', {
          bodyPosY: 0.85,
          bodyPosZ: 0.62,
          bodyRotX: 42,
          headRotX: 30,
          jawOpen: 44,
          legLX: 12,
          legRX: -18,
          kneeLX: 24,
          kneeRX: 28,
          tailBaseX: -18,
        }),
        kf('k4', 0.66, 'Crater Impact', 'bounce', {
          bodyPosY: -0.42,
          bodyPosZ: 0.66,
          bodyRotX: 36,
          headRotX: 28,
          jawOpen: 8,
          legLX: 26,
          legRX: -26,
          kneeLX: 52,
          kneeRX: 52,
          tailBaseX: -26,
          tailTipX: -32,
        }, 0.18),
        kf('k5', 1, 'Coiled Crouch', 'smooth', {
          bodyPosY: -0.48,
          bodyRotX: 22,
          headRotX: 20,
          legLX: -38,
          legRX: -38,
          kneeLX: 68,
          kneeRX: 68,
          frontLX: -48,
          frontRX: -48,
          jawOpen: 18,
        }),
      ],
    },
  ];
}

// ============================================================================
// LOCAL STORAGE PERSISTENCE & JSON SERIALIZATION
// ============================================================================

const ANIM_STORAGE_KEY = 'dino_studio_anim_clips_v3';

type SavedAnimMap = Partial<Record<SpeciesId, DinoAnimClip[]>>;

function loadAllSavedClips(): SavedAnimMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(ANIM_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as SavedAnimMap;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

const VALID_EASINGS: AnimEasing[] = [
  'flow',
  'smooth',
  'anticipate',
  'snappy',
  'overshoot',
  'heavyIn',
  'heavyOut',
  'bounce',
  'step',
  'linear',
  'custom',
];

function normalizeEasing(raw: unknown): AnimEasing {
  const s = String(raw);
  if (s === 'easeIn') return 'heavyIn';
  if (s === 'easeOut') return 'heavyOut';
  return VALID_EASINGS.includes(s as AnimEasing) ? (s as AnimEasing) : 'smooth';
}

function normalizeBezier(raw: unknown): CubicBezierTuple | undefined {
  if (!Array.isArray(raw) || raw.length !== 4) return undefined;
  const nums = raw.map((v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0.5));
  return [
    Math.max(0, Math.min(1, nums[0])),
    Math.max(-0.75, Math.min(1.75, nums[1])),
    Math.max(0, Math.min(1, nums[2])),
    Math.max(-0.75, Math.min(1.75, nums[3])),
  ];
}

export function normalizeAnimClip(
  raw: Partial<DinoAnimClip>,
  species: SpeciesId = 'trex',
): DinoAnimClip {
  const keyframes = Array.isArray(raw.keyframes)
    ? raw.keyframes.map((k, idx) => ({
        id: typeof k.id === 'string' ? k.id : `kf_${idx}`,
        time:
          typeof k.time === 'number' && Number.isFinite(k.time)
            ? Math.max(0, Math.min(1, k.time))
            : idx === 0
              ? 0
              : 1,
        label: typeof k.label === 'string' ? k.label : undefined,
        easing: normalizeEasing(k.easing),
        bezier: normalizeBezier(k.bezier),
        hold:
          typeof k.hold === 'number' && Number.isFinite(k.hold)
            ? Math.max(0, Math.min(0.4, k.hold))
            : 0,
        pose: createPose(k.pose),
      }))
    : [
        kf('kf_0', 0, 'Start', 'smooth', {}),
        kf('kf_1', 1, 'End', 'smooth', {}),
      ];

  const wp = String(raw.weightProfile);
  const weightProfile: MotionWeightProfile =
    wp === 'agile' || wp === 'balanced' || wp === 'colossal'
      ? wp
      : getDefaultWeightProfile(species);

  return {
    id: typeof raw.id === 'string' ? raw.id : `clip_${Date.now()}`,
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : 'Untitled Clip',
    category: (['locomotion', 'combat', 'emote', 'custom'].includes(String(raw.category))
      ? raw.category
      : 'custom') as AnimClipCategory,
    duration:
      typeof raw.duration === 'number' && Number.isFinite(raw.duration)
        ? Math.max(0.3, Math.min(6, raw.duration))
        : 1.5,
    loop: raw.loop !== undefined ? Boolean(raw.loop) : true,
    muscleSpring:
      typeof raw.muscleSpring === 'number' && Number.isFinite(raw.muscleSpring)
        ? Math.max(0, Math.min(1, raw.muscleSpring))
        : 0.4,
    overlapLag:
      typeof raw.overlapLag === 'number' && Number.isFinite(raw.overlapLag)
        ? Math.max(0, Math.min(0.18, raw.overlapLag))
        : getDefaultOverlapLag(species),
    weightProfile,
    builtIn: Boolean(raw.builtIn),
    keyframes: sortKeyframes(keyframes),
  };
}

export function loadSpeciesAnimClips(species: SpeciesId): DinoAnimClip[] {
  const builtins = getBuiltInClipsForSpecies(species);
  const savedMap = loadAllSavedClips();
  const saved = savedMap[species];
  if (!Array.isArray(saved) || saved.length === 0) {
    return builtins;
  }
  return saved.map((c) => normalizeAnimClip(c, species));
}

export function saveSpeciesAnimClips(species: SpeciesId, clips: DinoAnimClip[]): void {
  if (typeof window === 'undefined') return;
  try {
    const map = loadAllSavedClips();
    map[species] = clips.map((c) => normalizeAnimClip(c, species));
    window.localStorage.setItem(ANIM_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore sandboxed quota errors
  }
}

export function resetSpeciesAnimClips(species: SpeciesId): DinoAnimClip[] {
  const builtins = getBuiltInClipsForSpecies(species);
  if (typeof window !== 'undefined') {
    try {
      const map = loadAllSavedClips();
      delete map[species];
      window.localStorage.setItem(ANIM_STORAGE_KEY, JSON.stringify(map));
    } catch {
      // Ignore storage errors
    }
  }
  return builtins;
}

export function createBlankAnimClip(
  name = 'New Custom Animation',
  species: SpeciesId = 'trex',
): DinoAnimClip {
  const now = Date.now();
  return {
    id: `custom_${now}`,
    name,
    category: 'custom',
    duration: 1.5,
    loop: true,
    muscleSpring: 0.4,
    overlapLag: getDefaultOverlapLag(species),
    weightProfile: getDefaultWeightProfile(species),
    builtIn: false,
    keyframes: [
      kf(`kf_${now}_0`, 0, 'Anticipation', 'anticipate', { bodyPosY: -0.1, jawOpen: 8 }),
      kf(
        `kf_${now}_1`,
        0.38,
        'Action Peak',
        'overshoot',
        {
          bodyPosY: 0.2,
          bodyRotX: -18,
          headRotX: -24,
          jawOpen: 48,
          tailBaseY: 26,
          tailTipY: 38,
        },
        0.14,
      ),
      kf(`kf_${now}_2`, 1, 'Settle', 'smooth', { bodyPosY: -0.1, jawOpen: 8 }),
    ],
  };
}

export function exportClipToJson(clip: DinoAnimClip, species: SpeciesId): string {
  return JSON.stringify(
    {
      format: 'dino-studio-anim-v2',
      species,
      clip: normalizeAnimClip(clip, species),
    },
    null,
    2,
  );
}

export function parseImportedClipJson(
  rawText: string,
  species: SpeciesId = 'trex',
): DinoAnimClip | null {
  try {
    const parsed = JSON.parse(rawText);
    const candidate = parsed?.clip ?? parsed;
    if (!candidate || typeof candidate !== 'object' || !Array.isArray(candidate.keyframes)) {
      return null;
    }
    return normalizeAnimClip(
      {
        ...candidate,
        id: `imported_${Date.now()}`,
        builtIn: false,
        category: 'custom',
      },
      species,
    );
  } catch {
    return null;
  }
}
