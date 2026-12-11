import { DinosaurRig } from './modelTypes';

export interface AnimParams {
  time: number;
  speedRatio: number; // 0..1.6
  attackAnim: number; // 1 -> 0 countdown
  attackComboStep?: number; // 1 | 2 | 3
  heavySkillAnim?: number; // 1 -> 0 countdown
  tailWhipAnim?: number; // 1 -> 0 countdown
  dashAnim?: number; // 1 -> 0 countdown
  ultimateAnim?: number; // 1 -> 0 Cataclysm Meteor Leap
  flurryAnim?: number; // 1 -> 0 4-Hit Frenzy Barrage
  executeAnim?: number; // 1 -> 0 Jaw-Clamp Execution Thrash
  blockAnim?: number; // 0..1 Ironhide Aegis fortified guard blend
  inCombat?: boolean; // Subtle taut combat-ready stance
  hitReactAnim?: number; // 1 -> 0 countdown
  windupAnim?: number; // 0 -> 1 enemy attack telegraph buildup
  stunnedAnim?: number; // > 0 when stunned
  deathAnim?: number; // 0 -> 1 topple collapse
  roarAnim: number; // 1 -> 0 countdown
  drinkAnim: number; // 0..1
  inWater: boolean;
  isFlying?: boolean;
  verticalSpeed?: number;
  muscleSimIntensity?: number; // 0..1 dynamic muscle flex & spring secondary motion
  ikLocomotionWeight?: number; // 0..1 blend weight for physics IK pelvis/head ownership
}

export function animateDinosaurRig(rig: DinosaurRig, p: AnimParams): void {
  // 1. Death collapse overrides normal posture
  const death = p.deathAnim ?? 0;
  if (death > 0.001) {
    const ease = 1 - Math.pow(1 - Math.min(1, death), 3);
    rig.bodyPivot.position.y = rig.baseBodyY * (1 - ease * 0.68);
    rig.bodyPivot.position.z = 0;
    rig.bodyPivot.rotation.set(ease * 0.25, 0, ease * (Math.PI * 0.48));
    rig.headPivot.rotation.set(ease * 0.45, ease * 0.3, 0);
    rig.jawPivot.rotation.x = ease * 0.42;
    rig.legL.rotation.set(ease * 0.65, 0, 0);
    rig.legR.rotation.set(-ease * 0.35, 0, 0);
    rig.legKneeL.rotation.set(ease * 0.55, 0, 0);
    rig.legKneeR.rotation.set(ease * 0.42, 0, 0);
    if (rig.frontLegL && rig.frontLegR) {
      rig.frontLegL.rotation.set(ease * 0.5, 0, 0);
      rig.frontLegR.rotation.set(-ease * 0.3, 0, 0);
    }
    if (rig.frontLegKneeL && rig.frontLegKneeR) {
      rig.frontLegKneeL.rotation.set(-ease * 0.4, 0, 0);
      rig.frontLegKneeR.rotation.set(-ease * 0.25, 0, 0);
    }
    rig.tailPivot.rotation.set(0, ease * 0.45, 0);
    rig.tailTipPivot.rotation.set(0, ease * 0.65, 0);
    rig.syncSkeletonAndSoftBody?.(0.016, p.time, 0.25);
    return;
  }

  const sp = rig.species;
  const isSkySpecies = sp === 'pteranodon' || sp === 'quetzalcoatlus';
  const isAquaticSpecies = sp === 'mosasaurus' || sp === 'plesiosaurus';

  // Species-specific biomechanical cadence & stride amplitude grounded in paleolocomotion studies
  let baseFreq = 7.2;
  let speedFreqMult = 4.6;
  let baseAmpMult = 0.66;
  let vaultMult = 0.11;
  let rollMult = 0.048;
  let yawMult = 0.058;
  let swayMult = 0.072;
  let baseSpinePitch = 0.03;
  let headStabWeight = 0.72; // Avian/theropod horizon gaze-lock stabilization

  if (sp === 'trex') {
    baseFreq = 5.8;
    speedFreqMult = 4.1;
    baseAmpMult = 0.7;
    vaultMult = 0.135;
    rollMult = 0.062;
    yawMult = 0.068;
    swayMult = 0.088;
    baseSpinePitch = 0.04;
    headStabWeight = 0.78;
  } else if (sp === 'raptor') {
    baseFreq = 8.9;
    speedFreqMult = 5.8;
    baseAmpMult = 0.74;
    vaultMult = 0.12;
    rollMult = 0.044;
    yawMult = 0.052;
    swayMult = 0.058;
    baseSpinePitch = 0.07;
    headStabWeight = 0.88;
  } else if (sp === 'spinosaurus') {
    baseFreq = 6.1;
    speedFreqMult = 4.2;
    baseAmpMult = 0.64;
    vaultMult = 0.105;
    rollMult = 0.054;
    yawMult = 0.064;
    swayMult = 0.078;
    baseSpinePitch = 0.06;
    headStabWeight = 0.74;
  } else if (sp === 'triceratops') {
    baseFreq = 6.0;
    speedFreqMult = 3.9;
    baseAmpMult = 0.62;
    vaultMult = 0.085;
    rollMult = 0.038;
    yawMult = 0.034;
    swayMult = 0.042;
    baseSpinePitch = 0.02;
    headStabWeight = 0.45;
  } else if (sp === 'parasaurolophus') {
    baseFreq = 7.6;
    speedFreqMult = 4.9;
    baseAmpMult = 0.72;
    vaultMult = 0.115;
    rollMult = 0.044;
    yawMult = 0.052;
    swayMult = 0.062;
    baseSpinePitch = 0.05;
    headStabWeight = 0.82;
  } else if (sp === 'stegosaurus') {
    baseFreq = 5.4;
    speedFreqMult = 3.6;
    baseAmpMult = 0.58;
    vaultMult = 0.075;
    rollMult = 0.042;
    yawMult = 0.038;
    swayMult = 0.048;
    baseSpinePitch = 0.02;
    headStabWeight = 0.52;
  } else if (sp === 'ankylosaurus') {
    baseFreq = 5.8;
    speedFreqMult = 3.6;
    baseAmpMult = 0.54;
    vaultMult = 0.065;
    rollMult = 0.048;
    yawMult = 0.04;
    swayMult = 0.054;
    baseSpinePitch = 0.015;
    headStabWeight = 0.48;
  } else if (sp === 'titanosaurus') {
    baseFreq = 4.2;
    speedFreqMult = 2.8;
    baseAmpMult = 0.52;
    vaultMult = 0.062;
    rollMult = 0.032;
    yawMult = 0.026;
    swayMult = 0.036;
    baseSpinePitch = 0.01;
    headStabWeight = 0.76;
  }

  const strideFreq = p.inWater
    ? sp === 'spinosaurus'
      ? 5.4 + p.speedRatio * 3.4
      : 5.2 + p.speedRatio * 2.8
    : baseFreq + p.speedRatio * speedFreqMult;
  const strideAmp =
    Math.min(1.18, p.speedRatio) * (p.inWater ? 0.42 : baseAmpMult);

  const bm = rig.biomech;
  const rawDt = bm.lastTime > 0 ? p.time - bm.lastTime : 0.016;
  const simDt = Math.max(0.001, Math.min(0.05, rawDt));
  if (bm.lastTime > 0 && (rawDt < -0.001 || rawDt > 0.5)) {
    bm.gaitPhase = (p.time * strideFreq) % (Math.PI * 200);
  } else {
    bm.gaitPhase = (bm.gaitPhase + simDt * strideFreq) % (Math.PI * 200);
  }
  const phase = bm.gaitPhase;

  const fkLocoWeight = 1 - Math.max(0, Math.min(1, p.ikLocomotionWeight ?? 0));

  const combo = p.attackComboStep ?? 1;
  const heavy = p.heavySkillAnim ?? 0;
  const tailWhip = p.tailWhipAnim ?? 0;
  const dash = p.dashAnim ?? 0;
  const ultimate = p.ultimateAnim ?? 0;
  const flurry = p.flurryAnim ?? 0;
  const execute = p.executeAnim ?? 0;
  const block = p.blockAnim ?? 0;
  const hitReact = p.hitReactAnim ?? 0;
  const windup = p.windupAnim ?? 0;
  const stunned = p.stunnedAnim ?? 0;

  // Progress values 0 -> 1 for combat animations (input anims count 1 -> 0)
  const atkT = p.attackAnim > 0.001 ? 1 - p.attackAnim : 0;
  const heavyT = heavy > 0.001 ? 1 - heavy : 0;
  const whipT = tailWhip > 0.001 ? 1 - tailWhip : 0;
  const dashT = dash > 0.001 ? 1 - dash : 0;
  const ultT = ultimate > 0.001 ? 1 - ultimate : 0;
  const flurryT = flurry > 0.001 ? 1 - flurry : 0;
  const execT = execute > 0.001 ? 1 - execute : 0;

  // Anticipation -> Strike -> Follow-through curve for melee attack
  let atkCoil = 0;
  let atkStrike = 0;
  if (atkT > 0) {
    if (atkT < 0.22) {
      atkCoil = Math.sin((atkT / 0.22) * Math.PI * 0.5);
    } else if (atkT < 0.58) {
      const st = (atkT - 0.22) / 0.36;
      atkStrike = Math.sin(st * Math.PI);
    } else {
      const ft = (atkT - 0.58) / 0.42;
      atkStrike = (1 - ft) * 0.22;
    }
  }

  // Species-specific Heavy Finisher motion curves
  let heavyLiftY = 0;
  let heavyPitch = 0;
  let heavyYaw = 0;
  let heavyLungeZ = 0;
  let heavyHeadX = 0;
  let heavyJawX = 0;

  if (heavyT > 0) {
    if (sp === 'raptor') {
      const leapArc = Math.sin(heavyT * Math.PI);
      heavyLiftY = leapArc * 1.45;
      heavyPitch = heavyT < 0.5 ? -0.35 * leapArc : 0.42 * leapArc;
      heavyLungeZ = leapArc * 0.65;
      heavyHeadX = leapArc * 0.35;
      heavyJawX = leapArc * 0.72;
    } else if (sp === 'triceratops') {
      if (heavyT < 0.55) {
        const c = heavyT / 0.55;
        heavyPitch = 0.28 * c;
        heavyHeadX = 0.38 * c;
        heavyLungeZ = 0.45 * c;
      } else {
        const toss = Math.sin(((heavyT - 0.55) / 0.45) * Math.PI);
        heavyPitch = -0.32 * toss;
        heavyHeadX = -0.55 * toss;
        heavyLiftY = 0.32 * toss;
      }
    } else if (sp === 'spinosaurus') {
      const arc = Math.sin(heavyT * Math.PI);
      heavyLiftY = heavyT < 0.45 ? Math.sin((heavyT / 0.45) * Math.PI) * 0.85 : 0;
      heavyPitch = heavyT < 0.42 ? -0.45 * arc : 0.52 * arc;
      heavyYaw = Math.sin(heavyT * Math.PI * 2) * 0.52;
      heavyHeadX = heavyT < 0.42 ? -0.35 : 0.55 * arc;
      heavyJawX = arc * 0.8;
    } else {
      if (heavyT < 0.38) {
        const w = Math.sin((heavyT / 0.38) * Math.PI * 0.5);
        heavyLiftY = w * 0.58;
        heavyPitch = -0.48 * w;
        heavyHeadX = -0.42 * w;
        heavyJawX = 0.88 * w;
      } else {
        const slam = Math.sin(((heavyT - 0.38) / 0.62) * Math.PI);
        heavyLiftY = -0.24 * slam;
        heavyPitch = 0.54 * slam;
        heavyLungeZ = 0.55 * slam;
        heavyHeadX = 0.58 * slam;
        heavyJawX = Math.max(0.08, (1 - slam) * 0.72);
      }
    }
  }

  // Cataclysm Meteor Leap (4-phase airborne slam)
  let ultLiftY = 0;
  let ultPitch = 0;
  let ultLungeZ = 0;
  let ultHeadX = 0;
  let ultJawX = 0;
  let ultLegTuck = 0;
  if (ultT > 0) {
    if (ultT < 0.18) {
      const c = Math.sin((ultT / 0.18) * Math.PI * 0.5);
      ultLiftY = -0.45 * c;
      ultPitch = 0.28 * c;
      ultHeadX = 0.25 * c;
      ultLegTuck = 0.32 * c;
    } else if (ultT < 0.58) {
      const air = (ultT - 0.18) / 0.4;
      const arc = Math.sin(air * Math.PI);
      ultLiftY = arc * 3.35;
      ultPitch = air < 0.45 ? -0.58 * arc : 0.72 * Math.sin((air - 0.35) * Math.PI);
      ultLungeZ = arc * 0.75;
      ultHeadX = air < 0.45 ? -0.45 * arc : 0.55 * arc;
      ultJawX = 0.82 * arc;
      ultLegTuck = -0.95 * arc;
    } else if (ultT < 0.78) {
      const impact = Math.sin(((ultT - 0.58) / 0.2) * Math.PI);
      ultLiftY = -0.38 * impact;
      ultPitch = 0.52 * impact;
      ultLungeZ = 0.55 * impact;
      ultHeadX = 0.48 * impact;
      ultJawX = 0.35 * impact;
      ultLegTuck = 0.4 * impact;
    } else {
      const rise = Math.sin(((ultT - 0.78) / 0.22) * Math.PI);
      ultLiftY = 0.22 * rise;
      ultPitch = -0.34 * rise;
      ultHeadX = -0.42 * rise;
      ultJawX = 0.78 * rise;
    }
  }

  // Frenzy Barrage (4-hit alternating rapid jaw/claw flurry)
  let flurryYaw = 0;
  let flurryRoll = 0;
  let flurryLungeZ = 0;
  let flurryPitch = 0;
  let flurryHeadY = 0;
  let flurryJaw = 0;
  let flurryArmL = 0;
  let flurryArmR = 0;
  if (flurryT > 0) {
    const env = Math.sin(flurryT * Math.PI);
    const wave4 = Math.sin(flurryT * Math.PI * 4);
    const pulse4 = Math.abs(Math.sin(flurryT * Math.PI * 4));
    flurryYaw = wave4 * 0.54 * env;
    flurryRoll = wave4 * 0.22 * env;
    flurryLungeZ = (0.28 + pulse4 * 0.38) * env;
    flurryPitch = 0.22 * env + pulse4 * 0.16;
    flurryHeadY = wave4 * 0.48 * env;
    flurryJaw = 0.35 + pulse4 * 0.55;
    flurryArmL = (wave4 > 0 ? -1.25 : 0.42) * env;
    flurryArmR = (wave4 < 0 ? -1.25 : 0.42) * env;
  }

  // Execution Thrash (jaw-clamp violent side-to-side rip)
  let execYaw = 0;
  let execHeadZ = 0;
  let execHeadY = 0;
  let execPitch = 0;
  let execLungeZ = 0;
  let execJaw = 0;
  if (execT > 0) {
    const env = Math.sin(execT * Math.PI);
    const rip = Math.sin(execT * Math.PI * 5.5);
    execPitch = 0.38 * env;
    execLungeZ = 0.58 * env;
    execYaw = rip * 0.34 * env;
    execHeadY = rip * 0.62 * env;
    execHeadZ = rip * 0.46 * env;
    execJaw = execT < 0.25 ? 0.9 * (execT / 0.25) : 0.22 + Math.abs(rip) * 0.45;
  }

  // Ironhide Aegis Fortified Guard stance (0..1)
  const guardDropY = block * -0.26;
  const guardPitch = block * (rig.quadruped ? 0.24 : 0.16);
  const guardHeadX = block * (rig.quadruped ? 0.42 : -0.14);

  // Subtle Taut Combat-Ready Idle Stance
  const combatCrouch = p.inCombat && p.speedRatio < 0.2 ? -0.1 : 0;
  const combatPitch = p.inCombat && p.speedRatio < 0.2 ? 0.08 : 0;

  // 360-degree Tail Shatter / Whirlwind Spin
  const whipSpinY = whipT > 0 ? whipT * Math.PI * 2 : 0;
  const whipLeanZ = whipT > 0 ? Math.sin(whipT * Math.PI) * 0.24 : 0;

  // Evade Dash low aerodynamic posture
  const dashWave = dashT > 0 ? Math.sin(dashT * Math.PI) : 0;

  // Hit-reaction sharp knockback recoil
  const hitWave = hitReact > 0.001 ? Math.sin(hitReact * Math.PI) : 0;

  // Breathing, athletic stride crouch, double-frequency gait bounce & lateral weight transfer
  const moveWeight = Math.min(1, p.speedRatio);
  const idleWeight = 1 - moveWeight;
  const breathFreq = p.inCombat ? 3.8 : 2.3;
  const breath = Math.sin(p.time * breathFreq) * (p.inCombat ? 0.055 : 0.042);

  // Subtle idle weight-shift between left and right legs when standing alert
  const idleWeightShiftX =
    !isAquaticSpecies && !p.isFlying ? Math.sin(p.time * 0.85) * 0.018 * idleWeight : 0;

  // Spinosaurus amphibious swimming S-wave lateral undulation in water
  const spinoSwimActive = sp === 'spinosaurus' && p.inWater;
  const spinoSwimYaw = spinoSwimActive ? Math.sin(phase) * (0.14 + moveWeight * 0.12) : 0;
  const isSwimOrFly = Boolean(p.isFlying) || isAquaticSpecies || spinoSwimActive;
  const pelvisFkScale = isSwimOrFly ? 1 : fkLocoWeight;

  // Two vertical oscillations per stride cycle: sharp dip on weight acceptance, elastic rise on mid-stance vault
  const gaitVault =
    (p.inWater && (isAquaticSpecies || sp === 'spinosaurus')
      ? Math.sin(phase) * 0.04 * moveWeight
      : (-Math.cos(phase * 2) + 0.18 * Math.sin(phase * 4)) * vaultMult * moveWeight) *
    pelvisFkScale;
  const strideCrouch = -0.11 * moveWeight * pelvisFkScale;

  rig.bodyPivot.position.x =
    idleWeightShiftX +
    (spinoSwimActive
      ? Math.cos(phase) * 0.08 * moveWeight
      : -Math.sin(phase) * swayMult * moveWeight * pelvisFkScale);
  rig.bodyPivot.position.y =
    rig.baseBodyY +
    breath +
    gaitVault +
    strideCrouch +
    heavyLiftY +
    ultLiftY +
    guardDropY +
    combatCrouch -
    dashWave * 0.24 -
    atkCoil * 0.14 +
    atkStrike * (combo === 3 ? 0.18 : 0.06);

  // Forward/backward body surge during stride push-off, strikes, barrage, execute & dashes
  const strideSurgeZ =
    !isAquaticSpecies && !p.isFlying
      ? Math.sin(phase * 2) * 0.032 * moveWeight * fkLocoWeight
      : 0;
  rig.bodyPivot.position.z =
    strideSurgeZ +
    atkStrike * (combo === 3 ? 0.52 : 0.32) -
    atkCoil * 0.22 +
    heavyLungeZ +
    ultLungeZ +
    flurryLungeZ +
    execLungeZ +
    dashWave * 0.45 -
    hitWave * 0.28 -
    windup * 0.24;

  // Pelvic stride yaw counter-twist + lateral combo yaw + 360 tail whip spin
  const comboDir = combo === 1 ? 1 : combo === 2 ? -1 : 0;
  const comboYaw = comboDir * (-atkCoil * 0.28 + atkStrike * 0.42);
  const pelvicStrideYaw = spinoSwimActive
    ? spinoSwimYaw
    : -Math.sin(phase) * yawMult * moveWeight * pelvisFkScale;
  rig.bodyPivot.rotation.y =
    pelvicStrideYaw + comboYaw + heavyYaw + whipSpinY + flurryYaw + execYaw + hitWave * 0.16;

  // Lateral swagger roll over planted stance leg + combat banking
  const locomotionRoll =
    Math.cos(phase) * rollMult * moveWeight * pelvisFkScale + idleWeightShiftX * 0.45;
  rig.bodyPivot.rotation.z =
    locomotionRoll +
    comboDir * atkStrike * 0.14 +
    whipLeanZ +
    flurryRoll +
    hitWave * 0.22 +
    (stunned > 0 ? Math.sin(p.time * 9.5) * 0.14 : 0);

  // Forward pitch: balanced horizontal theropod spine, sprint lean, roar arch, combo slam
  const roarWave = Math.sin(p.roarAnim * Math.PI);
  const locomotionPitch =
    (baseSpinePitch * moveWeight +
      p.speedRatio * (sp === 'raptor' ? 0.15 : 0.11) +
      Math.sin(phase * 2) * 0.032 * moveWeight) *
    pelvisFkScale;
  let targetPitch =
    p.drinkAnim > 0.01
      ? 0.42 * p.drinkAnim
      : roarWave > 0.01
        ? -0.3 * roarWave
        : locomotionPitch;
  targetPitch +=
    -atkCoil * 0.18 +
    atkStrike * (combo === 3 ? 0.38 : 0.18) +
    heavyPitch +
    ultPitch +
    flurryPitch +
    execPitch +
    guardPitch +
    combatPitch +
    dashWave * 0.26 -
    hitWave * 0.3 -
    windup * 0.34;
  rig.bodyPivot.rotation.x = targetPitch;

  // Biomechanical 4-Phase Caudofemoral Digitigrade / Columnar Leg Cycle:
  // In Three.js: negative rotation.x swings thigh FORWARD (+Z); positive rotation.x swings BACKWARD (-Z).
  // For phase p: sin(p) goes -1 (front heel-strike) -> +1 (rear toe-off) while cos(p) > 0 (STANCE),
  // and +1 (rear toe-off) -> -1 (front heel-strike) while cos(p) < 0 (AIRBORNE SWING).
  const solveGaitLimb = (legPhase: number, amp: number, isFrontQuad: boolean) => {
    const s = Math.sin(legPhase);
    const c = Math.cos(legPhase);
    const swingEnv = Math.max(0, -c); // > 0 during forward airborne swing
    const stanceEnv = Math.max(0, c); // > 0 during grounded caudofemoral retraction power stroke

    // Asymmetric caudofemoral retraction & high knee lift during mid-swing recovery
    const hipX =
      s * amp -
      swingEnv * (isFrontQuad ? 0.26 : 0.36) * moveWeight -
      0.06 * moveWeight;

    // Knee / Ankle flexion curve:
    // - Cushioned yield right after heel-strike weight acceptance (s < 0 && c > 0)
    // - Full extension at late-stance toe-off push (s > 0 && c > 0)
    // - Deep avian digitigrade fold during mid-swing so claws clear terrain cleanly
    const restFlex = isFrontQuad ? 0.08 : 0.14;
    const swingFold =
      Math.pow(swingEnv, 0.8) * (isFrontQuad ? 0.72 : sp === 'raptor' ? 1.06 : 0.98) * moveWeight;
    const toeOffSnap = Math.max(0, s) * swingEnv * 0.3 * moveWeight;
    const reachExtend = Math.max(0, -s) * swingEnv * 0.34 * moveWeight;
    const weightAcceptYield = Math.max(0, -s) * Math.pow(stanceEnv, 1.5) * 0.26 * moveWeight;
    const pushOffExtend = Math.max(0, s) * stanceEnv * 0.2 * moveWeight;

    const rawKnee =
      restFlex * moveWeight +
      swingFold +
      toeOffSnap -
      reachExtend +
      weightAcceptYield -
      pushOffExtend;

    return {
      hipX,
      kneeX: isFrontQuad ? -rawKnee * 0.76 : rawKnee,
    };
  };

  const leapTuck =
    (heavyLiftY > 0.25 ? -0.65 * Math.min(1, heavyLiftY) : 0) + ultLegTuck;

  const hindL = solveGaitLimb(phase, strideAmp, false);
  const hindR = solveGaitLimb(phase + Math.PI, strideAmp, false);

  if (spinoSwimActive) {
    // Spinosaurus in water: hindlegs trail and paddle-kick gently behind body
    const kickL = Math.sin(phase) * 0.28 * moveWeight;
    const kickR = Math.sin(phase + Math.PI) * 0.28 * moveWeight;
    rig.legL.rotation.set(0.48 + kickL, 0, -0.08);
    rig.legR.rotation.set(0.48 + kickR, 0, 0.08);
    rig.legKneeL.rotation.set(0.32 + Math.max(0, -kickL) * 0.4, 0, 0);
    rig.legKneeR.rotation.set(0.32 + Math.max(0, -kickR) * 0.4, 0, 0);
  } else {
    rig.legL.rotation.set(
      hindL.hipX + leapTuck - dashWave * 0.45 + block * 0.22,
      0,
      -Math.cos(phase) * 0.042 * moveWeight,
    );
    rig.legR.rotation.set(
      hindR.hipX + leapTuck + dashWave * 0.45 - block * 0.18,
      0,
      Math.cos(phase) * 0.042 * moveWeight,
    );
    rig.legKneeL.rotation.set(
      hindL.kneeX + Math.max(0, -leapTuck) * 0.65 + block * 0.24,
      0,
      0,
    );
    rig.legKneeR.rotation.set(
      hindR.kneeX + Math.max(0, -leapTuck) * 0.65 + block * 0.24,
      0,
      0,
    );
  }

  const isFlying = Boolean(p.isFlying) || (isSkySpecies && (heavyLiftY > 0.25 || ultLiftY > 0.35));
  const vertVel = p.verticalSpeed ?? 0;

  if (isSkySpecies && rig.frontLegL && rig.frontLegR) {
    // Sky Species: Asymmetric Avian Downstroke/Upstroke, Thermal Soaring Glide & Quadrupedal Wing-Walk
    const isQuetzal = sp === 'quetzalcoatlus';
    const flapFreq = isFlying
      ? (isQuetzal ? 3.4 : 4.3) + p.speedRatio * (isQuetzal ? 1.4 : 1.8)
      : (isQuetzal ? 5.2 : 6.0) + p.speedRatio * 3.4;
    const flapPhase = p.time * flapFreq;

    if (isFlying) {
      const diving = vertVel < -2.2 || heavyT > 0.25;
      const climbing = vertVel > 1.8;
      // Periodic thermal soaring glide window during steady horizontal cruise
      const glideCycle =
        !climbing && !diving && p.speedRatio > 0.35 && p.speedRatio < 1.05
          ? Math.max(0, Math.sin(p.time * 0.95) - 0.38) / 0.62
          : 0;
      const activeFlapBlend = 1 - glideCycle * 0.78;

      const flapAmp =
        (diving ? 0.16 : climbing ? 0.76 : (isQuetzal ? 0.54 : 0.48) + Math.min(0.28, p.speedRatio * 0.2)) *
        activeFlapBlend;

      // Asymmetric wingbeat: powerful broad downstroke, faster feathered recovery upstroke
      const rawSin = Math.sin(flapPhase);
      const rawCos = Math.cos(flapPhase);
      const wingStroke = (rawSin + 0.18 * Math.sin(flapPhase * 2)) * flapAmp;
      const wristFold = Math.max(0, rawCos) * flapAmp * 0.42; // feathers wrist on upstroke
      const tipLag = Math.sin(flapPhase - 0.88) * (flapAmp * 0.86) - wristFold;
      const featherPitch = rawCos * flapAmp * 0.24;
      const diveSweep = diving ? 0.54 : glideCycle * 0.08;

      rig.frontLegL.rotation.set(
        0.12 + diveSweep + featherPitch - atkStrike * 0.35,
        -diveSweep * 0.65 - whipT * 0.8,
        wingStroke + glideCycle * 0.08,
      );
      rig.frontLegR.rotation.set(
        0.12 + diveSweep + featherPitch - atkStrike * 0.35,
        diveSweep * 0.65 + whipT * 0.8,
        -wingStroke - glideCycle * 0.08,
      );
      if (rig.frontLegKneeL && rig.frontLegKneeR) {
        rig.frontLegKneeL.rotation.set(
          0,
          -diveSweep * 0.4 - wristFold * 0.35,
          tipLag + (diving ? -0.45 : 0),
        );
        rig.frontLegKneeR.rotation.set(
          0,
          diveSweep * 0.4 + wristFold * 0.35,
          -tipLag + (diving ? 0.45 : 0),
        );
      }

      // Streamlined trailing hind talons in flight (or forward talon rake during attack!)
      const talonStrike = atkStrike > 0.05 ? -0.85 * atkStrike : 0.72;
      rig.legL.rotation.set(talonStrike, 0, -0.05);
      rig.legR.rotation.set(talonStrike, 0, 0.05);
      rig.legKneeL.rotation.set(atkStrike > 0.05 ? 0.45 : 0.18, 0, 0);
      rig.legKneeR.rotation.set(atkStrike > 0.05 ? 0.45 : 0.18, 0, 0);

      // Vertical body impulse on wing downstroke + pitch with vertical climb/dive
      rig.bodyPivot.position.y += -Math.sin(flapPhase) * 0.18 * activeFlapBlend;
      rig.bodyPivot.rotation.x += Math.max(-0.55, Math.min(0.65, -vertVel * 0.045));
      headStabWeight = 0.82;
    } else {
      // Grounded Pterosaur: authentic quadrupedal knuckle-stalking gait (folded 4th wing finger swept high & aft)
      const frontL = solveGaitLimb(phase + Math.PI * 0.55, strideAmp * 0.68, true);
      const frontR = solveGaitLimb(phase + Math.PI * 1.55, strideAmp * 0.68, true);
      rig.frontLegL.rotation.set(
        0.26 + frontL.hipX - atkStrike * 0.5,
        -0.52,
        -0.38 + roarWave * 0.68,
      );
      rig.frontLegR.rotation.set(
        0.26 + frontR.hipX - atkStrike * 0.5,
        0.52,
        0.38 - roarWave * 0.68,
      );
      if (rig.frontLegKneeL && rig.frontLegKneeR) {
        rig.frontLegKneeL.rotation.set(0, -0.88 + roarWave * 0.7, -0.58 + roarWave * 0.5);
        rig.frontLegKneeR.rotation.set(0, 0.88 - roarWave * 0.7, 0.58 - roarWave * 0.5);
      }
      headStabWeight = 0.76;
    }
  } else if (isAquaticSpecies && rig.frontLegL && rig.frontLegR) {
    const swimFreq = p.inWater
      ? (sp === 'mosasaurus' ? 4.8 : 3.9) + p.speedRatio * (sp === 'mosasaurus' ? 3.2 : 2.5)
      : 5.2 + p.speedRatio * 2.8;
    const swimPhase = p.time * swimFreq;

    if (sp === 'mosasaurus') {
      // MOSASAURUS: True Carangiform/Thunniform Tail-Fluke Propulsion!
      // Traveling S-wave undulates body yaw -> tailBase -> crescent tailTip fluke,
      // while paddles act primarily as hydrodynamic steering/banking hydrofoils.
      const bodyUndulationAmp = (p.inWater ? 0.14 : 0.1) * (0.25 + moveWeight * 0.85);
      const swimYaw = Math.sin(swimPhase) * bodyUndulationAmp;
      rig.bodyPivot.rotation.y += swimYaw;
      rig.bodyPivot.position.x += Math.cos(swimPhase) * 0.09 * moveWeight;

      const steerAmp = (0.08 + moveWeight * 0.12) * (p.inWater ? 1 : 0.65);
      const frontPitch = 0.18 + Math.cos(swimPhase) * steerAmp * 0.55 - atkStrike * 0.35;
      const frontDihedral = -0.18 + Math.sin(swimPhase) * steerAmp;
      const rearPitch = 0.24 + Math.cos(swimPhase - 1.1) * steerAmp * 0.45;
      const rearDihedral = -0.14 + Math.sin(swimPhase - 1.1) * steerAmp * 0.75;

      rig.frontLegL.rotation.set(frontPitch, -0.18, frontDihedral);
      rig.frontLegR.rotation.set(frontPitch, 0.18, -frontDihedral);
      if (rig.frontLegKneeL && rig.frontLegKneeR) {
        rig.frontLegKneeL.rotation.set(0, 0, Math.sin(swimPhase - 0.6) * steerAmp * 0.5);
        rig.frontLegKneeR.rotation.set(0, 0, -Math.sin(swimPhase - 0.6) * steerAmp * 0.5);
      }

      rig.legL.rotation.set(rearPitch, -0.15, rearDihedral);
      rig.legR.rotation.set(rearPitch, 0.15, -rearDihedral);
      rig.legKneeL.rotation.set(0, 0, Math.sin(swimPhase - 1.5) * steerAmp * 0.4);
      rig.legKneeR.rotation.set(0, 0, -Math.sin(swimPhase - 1.5) * steerAmp * 0.4);

      if (p.inWater) {
        rig.bodyPivot.position.y += Math.sin(swimPhase * 2) * 0.045;
        rig.bodyPivot.rotation.x += Math.max(-0.62, Math.min(0.62, -vertVel * 0.055));
      }
      headStabWeight = 0.68;
    } else {
      // PLESIOSAURUS: True 4-Flipper Tandem Underwater Flight (Penguin / Sea-Turtle Hydrofoil Figure-8)!
      // Rigid low-yaw carapace torso, high-amplitude figure-8 lift-generating strokes with tandem phase offset.
      const strokeAmp = (p.inWater ? 0.52 : 0.32) * (0.32 + moveWeight * 0.78);
      const tandemLag = Math.PI * 0.62; // Rear flippers capture front flipper wake vortices

      const frontFlap = (Math.sin(swimPhase) + 0.15 * Math.sin(swimPhase * 2)) * strokeAmp;
      const frontFeather = Math.cos(swimPhase) * strokeAmp * 0.68;
      const rearFlap = (Math.sin(swimPhase - tandemLag) + 0.15 * Math.sin((swimPhase - tandemLag) * 2)) * strokeAmp * 0.92;
      const rearFeather = Math.cos(swimPhase - tandemLag) * strokeAmp * 0.58;

      rig.frontLegL.rotation.set(frontFeather - atkStrike * 0.35, 0, frontFlap);
      rig.frontLegR.rotation.set(frontFeather - atkStrike * 0.35, 0, -frontFlap);
      if (rig.frontLegKneeL && rig.frontLegKneeR) {
        const tipLag = Math.sin(swimPhase - 0.72) * strokeAmp * 0.72;
        rig.frontLegKneeL.rotation.set(0, 0, tipLag);
        rig.frontLegKneeR.rotation.set(0, 0, -tipLag);
      }

      rig.legL.rotation.set(rearFeather, 0, rearFlap);
      rig.legR.rotation.set(rearFeather, 0, -rearFlap);
      rig.legKneeL.rotation.set(0, 0, Math.sin(swimPhase - tandemLag - 0.72) * strokeAmp * 0.58);
      rig.legKneeR.rotation.set(0, 0, -Math.sin(swimPhase - tandemLag - 0.72) * strokeAmp * 0.58);

      if (p.inWater) {
        rig.bodyPivot.position.y += -Math.sin(swimPhase) * 0.095;
        rig.bodyPivot.rotation.x +=
          Math.cos(swimPhase) * 0.035 * moveWeight +
          Math.max(-0.62, Math.min(0.62, -vertVel * 0.055));
      }
      headStabWeight = 0.85;
    }
  } else if (rig.quadruped && rig.frontLegL && rig.frontLegR) {
    // 4-Beat Lateral Sequence Diagonal Quadruped Gait (Hind-L: 0, Front-L: 0.55π, Hind-R: π, Front-R: 1.55π)
    const frontL = solveGaitLimb(phase + Math.PI * 0.55, strideAmp * 0.88, true);
    const frontR = solveGaitLimb(phase + Math.PI * 1.55, strideAmp * 0.88, true);
    // Subtle ceratopsian pillar-erect elbow splay during weight bearing
    const splayL = Math.max(0, Math.cos(phase + Math.PI * 0.55)) * 0.06 * moveWeight;
    const splayR = Math.max(0, Math.cos(phase + Math.PI * 1.55)) * 0.06 * moveWeight;
    rig.frontLegL.rotation.set(
      frontL.hipX - atkStrike * 0.35 + ultLegTuck * 0.65 - block * 0.25,
      0,
      splayL,
    );
    rig.frontLegR.rotation.set(
      frontR.hipX - atkStrike * 0.35 + ultLegTuck * 0.65 - block * 0.25,
      0,
      -splayR,
    );
    if (rig.frontLegKneeL && rig.frontLegKneeR) {
      rig.frontLegKneeL.rotation.set(frontL.kneeX - block * 0.16, 0, 0);
      rig.frontLegKneeR.rotation.set(frontR.kneeX - block * 0.16, 0, 0);
    }
  } else if (rig.armL && rig.armR) {
    const armSlashL =
      combo === 1
        ? -atkStrike * 0.95
        : combo === 3
          ? -atkStrike * 1.1
          : atkStrike * 0.35;
    const armSlashR =
      combo === 2
        ? -atkStrike * 0.95
        : combo === 3
          ? -atkStrike * 1.1
          : atkStrike * 0.35;

    if (spinoSwimActive) {
      // Spinosaurus tucks grappling arms streamline against chest while swimming
      rig.armL.rotation.set(0.52 + armSlashL, -0.18, -0.12);
      rig.armR.rotation.set(0.52 + armSlashR, 0.18, 0.12);
    } else {
      rig.armL.rotation.x =
        -0.14 +
        Math.cos(phase) * strideAmp * 0.28 +
        armSlashL +
        flurryArmL -
        (heavyLiftY + Math.max(0, ultLiftY * 0.45)) * 0.55 -
        block * 0.65;
      rig.armR.rotation.x =
        -0.14 -
        Math.cos(phase) * strideAmp * 0.28 +
        armSlashR +
        flurryArmR -
        (heavyLiftY + Math.max(0, ultLiftY * 0.45)) * 0.55 -
        block * 0.65;

      // Velociraptor avian wing-balance flapping during high-speed sprint, pounce, or combat!
      if (sp === 'raptor') {
        const sprintWingSpread =
          Math.max(0, p.speedRatio - 0.55) * 0.65 +
          (heavyLiftY > 0.1 || ultLiftY > 0.1 ? 0.55 : 0) +
          atkStrike * 0.38;
        const wingFlutter = Math.sin(phase * 2) * 0.18 * Math.max(0, p.speedRatio - 0.45);
        rig.armL.rotation.z = sprintWingSpread + wingFlutter;
        rig.armR.rotation.z = -(sprintWingSpread + wingFlutter);
      } else {
        rig.armL.rotation.z = 0.05;
        rig.armR.rotation.z = -0.05;
      }
    }
  }

  // ==========================================================================
  // AVIAN / THEROPOD HORIZON HEAD STABILIZATION & ORGANIC IDLE MICRO-BEHAVIORS
  // ==========================================================================
  // Real birds and theropods stabilize their skull on the horizon by actively
  // counter-pitching, counter-rolling, and counter-yawing the neck against
  // torso bounce and pelvic yaw. Triceratops adds a heavy overhanging skull
  // inertial nod timed to its front footfalls.
  const activeCombatHeadOverride =
    Math.min(1, (atkCoil + atkStrike + heavyT + ultT + flurryT + execT + roarWave + p.drinkAnim + hitWave + windup + (stunned > 0 ? 1 : 0)) * 1.4);
  const stabEnv = moveWeight * (1 - activeCombatHeadOverride) * headStabWeight * pelvisFkScale;

  // Counter-pitch against torso locomotion pitch + subtle avian chicken-like thrust-hold phase
  const avianHeadThrustX =
    (sp === 'raptor' || isSkySpecies
      ? Math.sin(phase * 2 - 0.6) * 0.048 * moveWeight
      : sp === 'triceratops'
        ? Math.sin(phase * 2 - 0.8) * 0.055 * moveWeight // heavy frill/skull inertial nod
        : Math.sin(phase * 2 - 0.5) * 0.028 * moveWeight) * pelvisFkScale;
  const stabilizedPitchX = -locomotionPitch * 0.62 * stabEnv + avianHeadThrustX;
  const stabilizedYawY = -pelvicStrideYaw * 0.78 * stabEnv;
  const stabilizedRollZ = -locomotionRoll * 0.72 * stabEnv;

  // Organic Idle Micro-Behaviors: saccadic avian head-darts & alert scans when standing
  const saccadeWave =
    sp === 'raptor' || isSkySpecies
      ? Math.tanh(Math.sin(p.time * 1.45) * 2.6) * 0.11
      : Math.sin(p.time * 1.15) * 0.075 + Math.sin(p.time * 2.7) * 0.025;
  const idleHeadYaw = saccadeWave * idleWeight * (1 - activeCombatHeadOverride);
  const idleHeadTiltZ =
    Math.sin(p.time * 0.92 + 1.1) * (sp === 'raptor' ? 0.065 : 0.028) * idleWeight * (1 - activeCombatHeadOverride);
  const idleBreathNodX =
    Math.cos(p.time * breathFreq) * 0.022 * idleWeight * (1 - activeCombatHeadOverride);

  const stunSwayY = stunned > 0 ? Math.sin(p.time * 11) * 0.36 : 0;
  const stunDroopX = stunned > 0 ? 0.32 : 0;

  rig.headPivot.rotation.x =
    stabilizedPitchX +
    idleBreathNodX -
    atkCoil * 0.26 +
    atkStrike * (combo === 3 ? 0.56 : 0.38) +
    heavyHeadX +
    ultHeadX +
    guardHeadX -
    roarWave * 0.46 +
    p.drinkAnim * 0.44 -
    hitWave * 0.38 -
    windup * 0.36 +
    stunDroopX;

  rig.headPivot.rotation.y =
    stabilizedYawY +
    idleHeadYaw +
    comboDir * atkStrike * 0.38 +
    flurryHeadY +
    execHeadY +
    stunSwayY;

  rig.headPivot.rotation.z = stabilizedRollZ + idleHeadTiltZ + execHeadZ;

  // Crisp jaw snap on bite, heavy slam, barrage, execute, leap roar, windup snarl, or subtle combat pant
  const idleCombatPant =
    p.inCombat && idleWeight > 0.4 ? (Math.sin(p.time * breathFreq) * 0.5 + 0.5) * 0.08 : 0;
  rig.jawPivot.rotation.x = Math.max(
    idleCombatPant,
    atkCoil * 0.52,
    atkStrike * (combo === 3 ? 0.86 : 0.68),
    heavyJawX,
    ultJawX,
    flurryJaw,
    execJaw,
    roarWave * 0.72,
    windup * 0.64,
    hitWave * 0.42,
  );

  // ==========================================================================
  // BIO-MECHANICAL SECOND-ORDER SPRING KINEMATICS & SUSPENSION-BRIDGE TAIL
  // ==========================================================================
  const simStrength = p.muscleSimIntensity ?? 0.72;
  bm.lastTime = p.time;

  if (simStrength > 0.01) {
    // 1. Cervical Neck inertial spring lag behind rapid combat pitch transitions
    const neckTarget = (targetPitch - locomotionPitch) * 0.42;
    const neckForce = (neckTarget - bm.neckLag) * 68 - bm.neckVel * 11;
    bm.neckVel += neckForce * simDt;
    bm.neckLag += bm.neckVel * simDt;
    rig.headPivot.rotation.x += (bm.neckLag - neckTarget) * 0.65 * simStrength;

    // 2. Caudal Tail propagating counter-torque spring
    const tailTarget = -rig.bodyPivot.rotation.y * 0.55;
    const tailForce = (tailTarget - bm.tailLag) * 52 - bm.tailVel * 9.5;
    bm.tailVel += tailForce * simDt;
    bm.tailLag += bm.tailVel * simDt;

    // 3. Airborne -> Landing physical impact squash & muscular recovery
    const airborne = heavyLiftY > 0.45 || ultLiftY > 0.65;
    if (bm.wasAirborne && !airborne) {
      bm.impactVel = -1.65;
    }
    bm.wasAirborne = airborne;
    const sqForce = -bm.impactSquash * 115 - bm.impactVel * 14;
    bm.impactVel += sqForce * simDt;
    bm.impactSquash += bm.impactVel * simDt;

    // 4. Dynamic ribcage breathing + strike coil muscle volume preservation
    const breathExpand = Math.sin(p.time * breathFreq) * 0.032 * simStrength;
    const roarChest = roarWave * 0.065 * simStrength;
    const coilFlex = atkCoil * 0.048 * simStrength;
    const squash = bm.impactSquash * 0.12 * simStrength;

    const sx = 1 + breathExpand + roarChest + coilFlex - squash * 0.6;
    const sy = 1 + breathExpand * 0.65 + roarChest * 0.5 + squash;
    const sz = 1 - coilFlex * 0.45 - squash * 0.4;
    rig.bodyPivot.scale.set(sx, sy, sz);

    // 5. Caudofemoral thigh & hind-leg musculature bulge on stride push-off
    const pushL = Math.max(0, Math.sin(phase)) * moveWeight * 0.095 * simStrength;
    const pushR = Math.max(0, -Math.sin(phase)) * moveWeight * 0.095 * simStrength;
    rig.legL.scale.set(1 + pushL, 1 - pushL * 0.35, 1 + pushL * 0.78);
    rig.legR.scale.set(1 + pushR, 1 - pushR * 0.35, 1 + pushR * 0.78);
  } else {
    rig.bodyPivot.scale.set(1, 1, 1);
    rig.legL.scale.set(1, 1, 1);
    rig.legR.scale.set(1, 1, 1);
  }

  // Tail Kinematics:
  // 1) Vertical Suspension-Bridge Resonance (rotation.x): bounces at 2x stride frequency in response to gaitVault
  //    (RVC T. rex tail biomechanics study: elastic ligament energy storage!)
  // 2) Lateral Angular-Momentum Counter-Wag (rotation.y): synchronized to stride phase (out of phase with pelvic yaw)
  //    with traveling phase wave down to tailTipPivot, or high-amplitude carangiform propulsion for Mosasaurus/Spinosaurus in water!
  const whipTailBoost = whipT > 0 ? Math.sin(whipT * Math.PI) * 0.95 : 0;

  let tailBaseYaw = 0;
  let tailTipYaw = 0;
  let tailBasePitch = 0;
  let tailTipPitch = 0;

  if (sp === 'mosasaurus' || spinoSwimActive) {
    // Carangiform / Eel-Paddle Traveling Lateral S-Wave Propulsion
    const swimFreq = sp === 'mosasaurus'
      ? (p.inWater ? 4.8 + p.speedRatio * 3.2 : 5.2 + p.speedRatio * 2.8)
      : strideFreq;
    const swimPhase = p.time * swimFreq;
    const swimAmp =
      (sp === 'mosasaurus' ? 0.34 : 0.28) + moveWeight * (sp === 'mosasaurus' ? 0.28 : 0.24);
    tailBaseYaw = Math.sin(swimPhase - 0.85) * swimAmp;
    tailTipYaw = Math.sin(swimPhase - 1.75) * swimAmp * 1.38;
    tailBasePitch = Math.cos(swimPhase) * 0.035 * moveWeight;
    tailTipPitch = Math.cos(swimPhase - 0.9) * 0.05 * moveWeight;
  } else if (sp === 'plesiosaurus') {
    // Plesiosaurus short rudder tail: steers gently with vertical flipper flight
    const swimFreq = p.inWater ? 3.9 + p.speedRatio * 2.5 : 5.2;
    const swimPhase = p.time * swimFreq;
    tailBaseYaw = Math.sin(p.time * 2.2) * 0.1 * (0.4 + moveWeight * 0.6);
    tailTipYaw = Math.sin(p.time * 2.2 - 0.8) * 0.14 * (0.4 + moveWeight * 0.6);
    tailBasePitch = Math.sin(swimPhase - 0.7) * 0.08 * moveWeight;
    tailTipPitch = Math.sin(swimPhase - 1.3) * 0.12 * moveWeight;
  } else {
    // Land Bipeds & Quadruped: stride-locked angular momentum cancellation + idle sway
    const idleTailFreq = p.inCombat ? 4.2 : 2.1;
    const idleTailAmp = p.inCombat ? 0.18 : 0.11;
    const strideTailAmp =
      sp === 'raptor'
        ? 0.14 + moveWeight * 0.11 // stiffened ossified-tendon dynamic rudder rod
        : sp === 'triceratops'
          ? 0.12 + moveWeight * 0.12
          : 0.18 + moveWeight * 0.18; // heavy caudofemoral resonant sway

    const idleYawBase = Math.sin(p.time * idleTailFreq) * idleTailAmp * idleWeight;
    const idleYawTip = Math.sin(p.time * idleTailFreq - 1.05) * idleTailAmp * 1.28 * idleWeight;

    // Out-of-phase with pelvicStrideYaw (-Math.sin(phase)) -> +Math.sin(phase - lag)
    const strideYawBase = Math.sin(phase - 0.35) * strideTailAmp * moveWeight;
    const strideYawTip =
      Math.sin(phase - (sp === 'raptor' ? 0.75 : 1.15)) *
      strideTailAmp *
      (sp === 'raptor' ? 1.08 : 1.32) *
      moveWeight;

    tailBaseYaw = idleYawBase + strideYawBase;
    tailTipYaw = idleYawTip + strideYawTip;

    // Vertical suspension-bridge resonant bounce (2x stride frequency, phase-delayed from hip vault)
    const vertResAmp =
      (sp === 'trex' ? 0.085 : sp === 'raptor' ? 0.048 : sp === 'spinosaurus' ? 0.072 : 0.055) *
      moveWeight;
    tailBasePitch =
      Math.cos(phase * 2 - 0.55) * vertResAmp +
      (sp === 'raptor' ? 0.04 * moveWeight : 0.02 * moveWeight) +
      Math.sin(p.time * breathFreq - 0.8) * 0.018 * idleWeight;
    tailTipPitch =
      Math.cos(phase * 2 - 1.25) * vertResAmp * 1.35 +
      Math.sin(p.time * breathFreq - 1.4) * 0.025 * idleWeight;
  }

  rig.tailPivot.rotation.set(
    tailBasePitch - atkStrike * 0.12 + roarWave * 0.14,
    tailBaseYaw -
      comboDir * atkStrike * 0.38 -
      flurryYaw * 0.75 +
      whipTailBoost +
      bm.tailLag * 0.45 * simStrength,
    0,
  );
  rig.tailTipPivot.rotation.set(
    tailTipPitch - atkStrike * 0.16 + roarWave * 0.18,
    tailTipYaw -
      flurryYaw * 0.95 +
      whipTailBoost * 1.15 +
      bm.tailLag * 0.75 * simStrength,
    0,
  );

  rig.syncSkeletonAndSoftBody?.(simDt, p.time, simStrength);
}
