import { SliceGrid, VoxelToken } from '../spriteStack';
import { DEFAULT_SCULPT, SculptOptions } from './modelTypes';

const T = VoxelToken;

// ============================================================================
// 1. PTERANODON — 3D SPRITE-STACK AERIAL DIVE STRIKER
// ============================================================================

export function buildPteranodonBody(opts: SculptOptions = DEFAULT_SCULPT): SliceGrid {
  const vx = 0.085;
  const vy = 0.068;
  const g = new SliceGrid(14, 14, 22, vx, vy, 6.5, 6.5, 10.5);

  // Streamlined avian keel chest tapering to a compact pelvis
  g.fillTaperedTube(
    6.5,
    6.8,
    3.5,
    6.5,
    7.8,
    18.5,
    2.6,
    2.4,
    4.6,
    4.2,
    T.PRIMARY,
    22,
    (_t, x, _y, _z, dy) => {
      if (dy < -0.45 && Math.abs(x - 6.5) < 3.0) return T.BELLY;
      if (dy > 0.58 && Math.abs(x - 6.5) < 1.8) return T.SECONDARY;
      return T.PRIMARY;
    },
  );

  // Pronounced aerodynamic breastbone (sternum keel)
  g.fillEllipsoid(6.5, 6.2, 14.8, 3.8, 3.8, 4.8, T.PRIMARY, (_x, _y, _z, dx, dy) => {
    if (dy < -0.35 && Math.abs(dx) < 0.7) return T.BELLY;
    return T.PRIMARY;
  });

  if (opts.stage === 'blockout') return g;

  if (opts.strategicSubtraction) {
    // Carve hollow pneumatic flank channels behind shoulder girdle
    for (let z = 6; z <= 11; z++) {
      g.set(2, 5, z, T.EMPTY);
      g.set(11, 5, z, T.EMPTY);
      g.subtractedVoxels += 2;
    }
  }

  if (opts.vdmPlating) {
    // Dorsal scapular ridge plates
    const plateZs = [8, 12, 16];
    plateZs.forEach((sz) => {
      g.stampVdmPlate(6.5, 10.8, sz, 1.5, 1.4, 1.6, T.SECONDARY, T.ACCENT);
    });
  }

  if (opts.slashErosion) {
    g.carveSlashErosion(9.8, 7.8, 15.0, 2.5, 6.5, 11.0, 0.85, T.ACCENT);
  }

  return g;
}

export function buildPteranodonHead(opts: SculptOptions = DEFAULT_SCULPT): SliceGrid {
  const vx = 0.08;
  const vy = 0.065;
  const g = new SliceGrid(12, 18, 28, vx, vy, 5.5, 5.5, 7.5);

  // Muscular cervical neck rising forward
  g.fillTaperedTube(5.5, 4.5, 5.5, 5.5, 8.2, 12.2, 2.4, 2.4, 2.6, 2.8, T.PRIMARY, 14);

  // Cranium capsule
  g.fillEllipsoid(5.5, 8.8, 12.5, 2.7, 2.9, 3.6, T.PRIMARY);

  // Long counter-balanced swept-back cranial crest (-Z direction)
  g.fillTaperedTube(
    5.5,
    9.6,
    10.8,
    5.5,
    15.8,
    0.8,
    1.5,
    2.4,
    0.45,
    0.9,
    T.SECONDARY,
    22,
    (t, _x, _y, _z, dy) => {
      if (t > 0.35 || dy > 0.3) return T.ACCENT;
      return T.SECONDARY;
    },
  );

  // Long razor-pointed toothless upper beak (+Z direction)
  g.fillTaperedTube(
    5.5,
    8.4,
    14.0,
    5.5,
    7.8,
    26.8,
    2.1,
    1.9,
    0.45,
    0.55,
    T.BONE,
    24,
    (t, _x, _y, _z, dy) => {
      if (dy > 0.45 && t < 0.7) return T.ACCENT;
      return T.BONE;
    },
  );

  if (opts.stage !== 'blockout') {
    if (opts.vdmPlating) {
      g.stampVdmPlate(5.5, 12.5, 6.2, 1.1, 1.5, 2.2, T.ACCENT, T.HIGHLIGHT);
    }
    if (opts.slashErosion) {
      g.carveSlashErosion(6.8, 12.0, 5.5, 6.2, 10.0, 9.5, 0.75, T.HIGHLIGHT);
    }
  }

  // Keen golden-amber avian eyes
  g.fillEllipsoid(2.7, 9.4, 13.4, 0.85, 0.9, 1.0, T.EYE);
  g.fillEllipsoid(8.3, 9.4, 13.4, 0.85, 0.9, 1.0, T.EYE);

  return g;
}

export function buildPteranodonJaw(): SliceGrid {
  const vx = 0.08;
  const vy = 0.065;
  const g = new SliceGrid(10, 8, 20, vx, vy, 4.5, 4.5, 1.5);

  // Slender pointed lower beak + throat pouch
  g.fillTaperedTube(4.5, 4.2, 1.5, 4.5, 4.4, 17.8, 1.7, 1.4, 0.38, 0.42, T.BONE, 20, (t, _x, _y, _z, dy) => {
    if (dy < -0.25 && t < 0.55) return T.BELLY;
    return T.BONE;
  });

  return g;
}

export function buildPteranodonWingInner(isRight = false): SliceGrid {
  const vx = 0.09;
  const vy = 0.068;
  // Inner wing extends laterally along X (+X for left, -X for right) and sweeps back (-Z)
  const g = new SliceGrid(22, 10, 18, vx, vy, isRight ? 19.5 : 2.5, 5.0, 11.5);
  const rootX = isRight ? 19.5 : 2.5;
  const tipX = isRight ? 1.5 : 20.5;

  // Muscular wing spar (humerus + radius/ulna) along leading edge
  g.fillTaperedTube(rootX, 5.4, 12.2, tipX, 5.2, 10.6, 2.2, 1.7, 1.4, 1.2, T.PRIMARY, 24);

  // Three clawed wing-finger digits at the wrist joint
  const wristX = isRight ? 2.5 : 19.5;
  g.fillTaperedTube(wristX, 5.2, 11.8, wristX, 5.0, 15.2, 0.85, 0.7, 0.35, 0.35, T.BONE, 8);

  // Leathery patagium wing membrane trailing behind the leading spar
  for (let i = 0; i <= 18; i++) {
    const t = i / 18;
    const sx = rootX + (tipX - rootX) * t;
    const leadZ = 12.0 - t * 1.4;
    const trailZ = 3.2 + t * 2.4;
    g.fillTaperedTube(
      sx,
      5.0,
      leadZ,
      sx,
      4.6,
      trailZ,
      1.1,
      0.85,
      0.8,
      0.55,
      T.SECONDARY,
      12,
      (mt) => (mt > 0.72 ? T.ACCENT : T.SECONDARY),
    );
  }

  return g;
}

export function buildPteranodonWingOuter(isRight = false): SliceGrid {
  const vx = 0.09;
  const vy = 0.068;
  const g = new SliceGrid(24, 8, 16, vx, vy, isRight ? 21.5 : 2.5, 4.0, 10.5);
  const rootX = isRight ? 21.5 : 2.5;
  const tipX = isRight ? 1.0 : 23.0;

  // Elongated fourth wing-finger spar sweeping outward and slightly back
  g.fillTaperedTube(rootX, 4.4, 10.8, tipX, 4.6, 5.8, 1.3, 1.1, 0.45, 0.45, T.PRIMARY, 26);

  // Outer tapering wing-tip membrane
  for (let i = 0; i <= 18; i++) {
    const t = i / 18;
    const sx = rootX + (tipX - rootX) * t;
    const leadZ = 10.6 - t * 4.8;
    const trailZ = 4.5 + t * 0.8;
    if (leadZ > trailZ + 0.4) {
      g.fillTaperedTube(
        sx,
        4.2,
        leadZ,
        sx,
        4.0,
        trailZ,
        0.95,
        0.7,
        0.7,
        0.45,
        t > 0.65 ? T.ACCENT : T.SECONDARY,
        10,
      );
    }
  }

  return g;
}

export function buildPteranodonLegLower(): SliceGrid {
  const vx = 0.08;
  const vy = 0.065;
  const g = new SliceGrid(10, 14, 12, vx, vy, 4.5, 11.5, 5.5);

  // Slender avian lower leg + grasping talons
  g.fillTaperedTube(4.5, 11.5, 5.5, 4.5, 2.5, 6.2, 1.5, 1.5, 1.1, 1.1, T.PRIMARY, 14);
  for (const cx of [3.0, 4.5, 6.0]) {
    g.fillTaperedTube(cx, 2.2, 6.2, cx, 0.8, 9.8, 0.75, 0.75, 0.35, 0.35, T.BONE, 8);
  }
  return g;
}

export function buildPteranodonTail(): SliceGrid {
  const vx = 0.08;
  const vy = 0.065;
  const g = new SliceGrid(10, 8, 12, vx, vy, 4.5, 4.0, 10.5);
  g.fillTaperedTube(4.5, 4.2, 10.5, 4.5, 3.8, 1.2, 1.9, 1.4, 0.55, 0.45, T.PRIMARY, 12);
  return g;
}

// ============================================================================
// 2. QUETZALCOATLUS — 3D SPRITE-STACK COLOSSAL AERIAL BRUISER
// ============================================================================

export function buildQuetzalBody(opts: SculptOptions = DEFAULT_SCULPT): SliceGrid {
  const vx = 0.095;
  const vy = 0.075;
  const g = new SliceGrid(16, 16, 24, vx, vy, 7.5, 7.5, 11.5);

  // Towering azhdarchid chest (high broad shoulders, narrow athletic waist)
  g.fillTaperedTube(
    7.5,
    7.2,
    3.5,
    7.5,
    9.8,
    20.2,
    3.0,
    2.8,
    5.6,
    5.2,
    T.PRIMARY,
    26,
    (_t, x, _y, _z, dy) => {
      if (dy < -0.48 && Math.abs(x - 7.5) < 3.6) return T.BELLY;
      if (dy > 0.55 && Math.abs(x - 7.5) < 2.2) return T.SECONDARY;
      return T.PRIMARY;
    },
  );

  // Massive pectoral flight musculature
  g.fillEllipsoid(7.5, 8.8, 17.5, 5.2, 4.8, 5.2, T.PRIMARY, (_x, _y, _z, dx, dy) => {
    if (dy < -0.42 && Math.abs(dx) < 0.7) return T.BELLY;
    return T.PRIMARY;
  });

  if (opts.stage === 'blockout') return g;

  if (opts.strategicSubtraction) {
    for (let z = 6; z <= 11; z++) {
      g.set(2, 6, z, T.EMPTY);
      g.set(13, 6, z, T.EMPTY);
      g.subtractedVoxels += 2;
    }
  }

  if (opts.vdmPlating) {
    const plateZs = [7, 11, 15, 19];
    plateZs.forEach((sz, idx) => {
      g.stampVdmPlate(7.5, 11.8 + idx * 0.45, sz, 1.8, 1.8, 1.8, T.SECONDARY, T.ACCENT);
    });
  }

  if (opts.slashErosion) {
    g.carveSlashErosion(3.2, 9.5, 16.5, 12.2, 8.2, 12.0, 1.0, T.ACCENT);
  }

  return g;
}

export function buildQuetzalHead(opts: SculptOptions = DEFAULT_SCULPT): SliceGrid {
  const vx = 0.09;
  const vy = 0.072;
  const g = new SliceGrid(14, 22, 30, vx, vy, 6.5, 4.5, 4.5);

  // Extra-long stiff cylindrical azhdarchid cervical neck rising high and forward
  g.fillTaperedTube(
    6.5,
    4.5,
    4.5,
    6.5,
    14.8,
    13.5,
    2.8,
    2.8,
    2.4,
    2.5,
    T.PRIMARY,
    24,
    (_t, x, _y, _z, dy) => {
      if (dy < -0.45 && Math.abs(x - 6.5) < 1.8) return T.BELLY;
      return T.PRIMARY;
    },
  );

  // Angular azhdarchid skull vault
  g.fillEllipsoid(6.5, 15.2, 14.2, 2.7, 2.8, 3.6, T.PRIMARY);

  // Iconic mid-skull sagittal crest hump
  g.fillTaperedTube(6.5, 17.2, 11.5, 6.5, 20.6, 15.5, 0.9, 1.8, 0.7, 2.2, T.ACCENT, 14);

  // Colossal javelin-like spear beak (+Z)
  g.fillTaperedTube(
    6.5,
    15.0,
    15.5,
    6.5,
    14.2,
    28.8,
    2.3,
    2.4,
    0.45,
    0.55,
    T.BONE,
    26,
    (t, _x, _y, _z, dy) => {
      if (dy > 0.35 && t < 0.75) return T.SECONDARY;
      return T.BONE;
    },
  );

  if (opts.stage !== 'blockout') {
    if (opts.vdmPlating) {
      g.stampVdmPlate(6.5, 18.8, 13.8, 1.1, 1.8, 2.4, T.ACCENT, T.HIGHLIGHT);
    }
    if (opts.slashErosion) {
      g.carveSlashErosion(8.0, 15.2, 18.0, 7.2, 14.4, 23.0, 0.85, T.HIGHLIGHT);
    }
  }

  // Piercing predator eyes
  g.fillEllipsoid(3.8, 15.8, 14.8, 0.9, 0.95, 1.0, T.EYE);
  g.fillEllipsoid(9.2, 15.8, 14.8, 0.9, 0.95, 1.0, T.EYE);

  return g;
}

export function buildQuetzalJaw(): SliceGrid {
  const vx = 0.09;
  const vy = 0.072;
  const g = new SliceGrid(10, 8, 22, vx, vy, 4.5, 4.5, 1.5);

  // Long spear lower mandible
  g.fillTaperedTube(4.5, 4.2, 1.5, 4.5, 4.2, 19.5, 1.8, 1.6, 0.4, 0.45, T.BONE, 22);
  return g;
}
