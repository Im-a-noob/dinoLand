import { SliceGrid, VoxelToken } from '../spriteStack';
import { DEFAULT_SCULPT, SculptOptions } from './modelTypes';

const T = VoxelToken;

// ============================================================================
// 1. MOSASAURUS — 3D SPRITE-STACK DEEP LAGOON APEX
// ============================================================================

export function buildMosasaurusBody(opts: SculptOptions = DEFAULT_SCULPT): SliceGrid {
  const vx = 0.098;
  const vy = 0.076;
  const g = new SliceGrid(18, 16, 28, vx, vy, 8.5, 7.5, 13.5);

  // Massive hydro-dynamic marine predator torso
  g.fillTaperedTube(
    8.5,
    7.4,
    2.5,
    8.5,
    8.0,
    24.5,
    4.8,
    4.4,
    6.2,
    5.6,
    T.PRIMARY,
    30,
    (_t, x, _y, _z, dy) => {
      if (dy < -0.42 && Math.abs(x - 8.5) < 4.5) return T.BELLY;
      if (dy > 0.56 && Math.abs(x - 8.5) < 2.6) return T.SECONDARY;
      return T.PRIMARY;
    },
  );

  // Ribcage & pectoral hydro-bulk
  g.fillEllipsoid(8.5, 7.8, 16.5, 6.4, 5.4, 7.5, T.PRIMARY, (_x, _y, _z, dx, dy) => {
    if (dy < -0.42 && Math.abs(dx) < 0.72) return T.BELLY;
    return T.PRIMARY;
  });

  if (opts.stage === 'blockout') return g;

  if (opts.strategicSubtraction) {
    // Streamlined lateral hydro-channels along lower flank
    for (let z = 8; z <= 18; z++) {
      g.set(2, 5, z, T.EMPTY);
      g.set(15, 5, z, T.EMPTY);
      g.subtractedVoxels += 2;
    }
  }

  if (opts.vdmPlating) {
    // Jagged marine dorsal ridge scutes
    const scuteZs = [5, 9, 13, 17, 21];
    scuteZs.forEach((sz, idx) => {
      const h = idx === 2 ? 3.2 : 2.5;
      g.stampVdmPlate(8.5, 12.6, sz, 1.8, h * 0.7, 1.8, T.SECONDARY, T.ACCENT);
    });
  }

  if (opts.slashErosion) {
    g.carveSlashErosion(3.0, 9.2, 18.5, 13.8, 7.6, 11.5, 1.1, T.ACCENT);
    g.carveSlashErosion(13.2, 8.8, 21.0, 4.5, 7.2, 14.0, 0.95, T.HIGHLIGHT);
  }

  return g;
}

export function buildMosasaurusHead(opts: SculptOptions = DEFAULT_SCULPT): SliceGrid {
  const vx = 0.095;
  const vy = 0.075;
  const g = new SliceGrid(16, 14, 24, vx, vy, 7.5, 5.5, 4.5);

  // Heavy conical marine reptile skull
  g.fillTaperedTube(
    7.5,
    6.8,
    3.5,
    7.5,
    6.2,
    21.8,
    5.2,
    4.6,
    2.4,
    2.1,
    T.PRIMARY,
    26,
    (_t, _x, _y, _z, dy) => {
      if (dy > 0.55) return T.SECONDARY;
      return T.PRIMARY;
    },
  );

  // Armored brow ridges
  g.fillEllipsoid(4.2, 9.4, 9.5, 1.6, 1.2, 2.6, T.SECONDARY);
  g.fillEllipsoid(10.8, 9.4, 9.5, 1.6, 1.2, 2.6, T.SECONDARY);

  if (opts.stage !== 'blockout') {
    if (opts.vdmPlating) {
      g.stampVdmPlate(7.5, 10.2, 8.5, 2.1, 1.4, 2.4, T.SECONDARY, T.ACCENT);
      g.stampVdmPlate(7.5, 9.4, 14.0, 1.7, 1.2, 2.2, T.SECONDARY, T.ACCENT);
    }
    if (opts.slashErosion) {
      g.carveSlashErosion(10.2, 8.8, 12.5, 5.0, 8.2, 17.5, 0.9, T.ACCENT);
    }
  }

  // Deep abyssal eyes
  g.fillEllipsoid(3.4, 8.2, 10.2, 1.0, 1.0, 1.2, T.EYE);
  g.fillEllipsoid(11.6, 8.2, 10.2, 1.0, 1.0, 1.2, T.EYE);

  // Upper conical marine teeth + palatal teeth row
  for (let z = 9; z <= 20; z += 2) {
    const inset = (z - 9) * 0.14;
    g.fillBox(Math.round(3.6 + inset), 3, z, Math.round(4.4 + inset), 5, z, T.BONE);
    g.fillBox(Math.round(10.6 - inset), 3, z, Math.round(11.4 - inset), 5, z, T.BONE);
  }

  return g;
}

export function buildMosasaurusJaw(): SliceGrid {
  const vx = 0.095;
  const vy = 0.075;
  const g = new SliceGrid(14, 10, 20, vx, vy, 6.5, 5.5, 2.5);

  // Powerful double-hinged lower mandible
  g.fillTaperedTube(
    6.5,
    4.5,
    2.5,
    6.5,
    4.6,
    18.2,
    4.2,
    2.6,
    2.0,
    1.5,
    T.PRIMARY,
    22,
    (_t, _x, _y, _z, dy) => (dy < -0.15 ? T.BELLY : T.PRIMARY),
  );

  // Lower tooth row
  for (let z = 6; z <= 16; z += 2) {
    const inset = (z - 6) * 0.12;
    g.fillBox(Math.round(3.4 + inset), 5, z, Math.round(4.2 + inset), 7, z, T.BONE);
    g.fillBox(Math.round(8.8 - inset), 5, z, Math.round(9.6 - inset), 7, z, T.BONE);
  }

  return g;
}

export function buildAquaticFlipperUpper(isRight = false): SliceGrid {
  const vx = 0.09;
  const vy = 0.07;
  const g = new SliceGrid(14, 10, 14, vx, vy, isRight ? 11.5 : 2.5, 6.5, 7.0);
  const rootX = isRight ? 11.5 : 2.5;
  const tipX = isRight ? 2.5 : 11.5;

  // Muscular hydro-foil paddle base extending outward and downward
  g.fillTaperedTube(
    rootX,
    6.5,
    7.8,
    tipX,
    3.2,
    5.6,
    2.4,
    1.6,
    2.8,
    1.2,
    T.PRIMARY,
    16,
    (t) => (t > 0.65 ? T.SECONDARY : T.PRIMARY),
  );
  return g;
}

export function buildAquaticFlipperLower(isRight = false): SliceGrid {
  const vx = 0.09;
  const vy = 0.07;
  const g = new SliceGrid(16, 10, 16, vx, vy, isRight ? 13.0 : 3.0, 7.5, 8.5);
  const rootX = isRight ? 13.0 : 3.0;
  const tipX = isRight ? 1.5 : 14.5;

  // Swept-back hydro-foil blade tip
  g.fillTaperedTube(
    rootX,
    7.2,
    8.5,
    tipX,
    2.2,
    3.2,
    2.5,
    1.1,
    1.2,
    0.55,
    T.SECONDARY,
    18,
    (t) => (t > 0.58 ? T.ACCENT : T.SECONDARY),
  );
  return g;
}

export function buildMosasaurusTailBase(): SliceGrid {
  const vx = 0.095;
  const vy = 0.075;
  const g = new SliceGrid(14, 16, 22, vx, vy, 6.5, 7.5, 19.5);

  // Vertically compressed muscular swimming tail stock
  g.fillTaperedTube(
    6.5,
    7.5,
    19.5,
    6.5,
    7.5,
    1.5,
    3.8,
    4.6,
    2.4,
    3.8,
    T.PRIMARY,
    24,
    (_t, _x, _y, _z, dy) => {
      if (dy > 0.55) return T.ACCENT;
      if (dy < -0.5) return T.BELLY;
      return T.PRIMARY;
    },
  );
  return g;
}

export function buildMosasaurusTailTip(): SliceGrid {
  const vx = 0.095;
  const vy = 0.075;
  const g = new SliceGrid(12, 20, 22, vx, vy, 5.5, 9.5, 19.5);

  // Lower caudal spine
  g.fillTaperedTube(5.5, 9.5, 19.5, 5.5, 7.2, 2.0, 2.2, 3.6, 0.9, 2.2, T.PRIMARY, 22);

  // Tall hypocercal lunate shark-like upper tail fluke fin
  g.fillTaperedTube(
    5.5,
    10.2,
    16.5,
    5.5,
    18.2,
    2.5,
    1.4,
    3.2,
    0.75,
    2.4,
    T.SECONDARY,
    20,
    (t) => (t > 0.45 ? T.ACCENT : T.SECONDARY),
  );
  return g;
}

// ============================================================================
// 2. PLESIOSAURUS — 3D SPRITE-STACK AGILE REEF HUNTER
// ============================================================================

export function buildPlesiosaurusBody(opts: SculptOptions = DEFAULT_SCULPT): SliceGrid {
  const vx = 0.092;
  const vy = 0.072;
  const g = new SliceGrid(18, 14, 24, vx, vy, 8.5, 6.5, 11.5);

  // Broad, teardrop hydro-dynamic turtle-like body hull
  g.fillEllipsoid(8.5, 6.8, 12.0, 6.8, 4.6, 9.2, T.PRIMARY, (_x, _y, _z, dx, dy) => {
    if (dy < -0.38 && Math.abs(dx) < 0.78) return T.BELLY;
    if (dy > 0.55 && Math.abs(dx) < 0.45) return T.SECONDARY;
    return T.PRIMARY;
  });

  if (opts.stage === 'blockout') return g;

  if (opts.strategicSubtraction) {
    // Carve sleek waist indent between front and rear flipper girdles
    for (let z = 10; z <= 14; z++) {
      g.set(2, 6, z, T.EMPTY);
      g.set(15, 6, z, T.EMPTY);
      g.subtractedVoxels += 2;
    }
  }

  if (opts.vdmPlating) {
    const plateZs = [6, 10, 14, 18];
    plateZs.forEach((sz) => {
      g.stampVdmPlate(8.5, 10.6, sz, 2.0, 1.2, 1.8, T.SECONDARY, T.ACCENT);
    });
  }

  if (opts.slashErosion) {
    g.carveSlashErosion(4.2, 8.5, 15.5, 12.8, 7.8, 9.5, 0.9, T.ACCENT);
  }

  return g;
}

export function buildPlesiosaurusHead(opts: SculptOptions = DEFAULT_SCULPT): SliceGrid {
  const vx = 0.088;
  const vy = 0.07;
  const g = new SliceGrid(12, 18, 28, vx, vy, 5.5, 4.5, 3.5);

  // Long, graceful sweeping serpentine neck (2-segment S-curve)
  g.fillTaperedTube(
    5.5,
    4.5,
    3.5,
    5.5,
    11.2,
    13.5,
    2.9,
    2.7,
    2.1,
    2.0,
    T.PRIMARY,
    20,
    (_t, _x, _y, _z, dy) => (dy < -0.4 ? T.BELLY : T.PRIMARY),
  );
  g.fillTaperedTube(
    5.5,
    11.2,
    13.5,
    5.5,
    13.6,
    20.2,
    2.1,
    2.0,
    1.8,
    1.7,
    T.PRIMARY,
    16,
    (_t, _x, _y, _z, dy) => {
      if (dy > 0.55) return T.ACCENT;
      if (dy < -0.4) return T.BELLY;
      return T.PRIMARY;
    },
  );

  // Sleek streamlined piscivore head
  g.fillTaperedTube(5.5, 13.6, 19.5, 5.5, 13.2, 26.8, 2.2, 1.8, 1.1, 0.95, T.PRIMARY, 16);

  if (opts.stage !== 'blockout' && opts.vdmPlating) {
    g.stampVdmPlate(5.5, 15.2, 21.0, 1.2, 0.9, 1.6, T.SECONDARY, T.ACCENT);
  }

  // Bright pelagic eyes
  g.fillEllipsoid(3.4, 14.2, 21.8, 0.85, 0.85, 0.95, T.EYE);
  g.fillEllipsoid(7.6, 14.2, 21.8, 0.85, 0.85, 0.95, T.EYE);

  // Interlocking needle-like fish-trap teeth
  for (let z = 22; z <= 26; z += 2) {
    g.set(4, 12, z, T.BONE);
    g.set(7, 12, z, T.BONE);
  }

  return g;
}

export function buildPlesiosaurusJaw(): SliceGrid {
  const vx = 0.088;
  const vy = 0.07;
  const g = new SliceGrid(10, 8, 12, vx, vy, 4.5, 4.5, 1.5);

  g.fillTaperedTube(4.5, 4.2, 1.5, 4.5, 4.2, 9.8, 1.8, 1.3, 0.9, 0.8, T.BELLY, 12);
  return g;
}

export function buildPlesiosaurusTailBase(): SliceGrid {
  const vx = 0.09;
  const vy = 0.07;
  const g = new SliceGrid(12, 10, 14, vx, vy, 5.5, 5.0, 12.5);
  g.fillTaperedTube(5.5, 5.0, 12.5, 5.5, 4.8, 1.5, 3.2, 2.8, 1.8, 1.7, T.PRIMARY, 14);
  return g;
}

export function buildPlesiosaurusTailTip(): SliceGrid {
  const vx = 0.09;
  const vy = 0.07;
  const g = new SliceGrid(10, 10, 14, vx, vy, 4.5, 5.0, 12.5);
  // Diamond rudder tail fin tip
  g.fillTaperedTube(
    4.5,
    5.0,
    12.5,
    4.5,
    5.2,
    1.0,
    1.8,
    2.2,
    0.6,
    2.4,
    T.SECONDARY,
    14,
    (t) => (t > 0.5 ? T.ACCENT : T.SECONDARY),
  );
  return g;
}
