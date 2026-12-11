import { SliceGrid, VoxelToken } from '../spriteStack';
import { DEFAULT_SCULPT, SculptOptions } from './modelTypes';

const T = VoxelToken;

// ============================================================================
// 1. TYRANNOSAURUS REX — 3D SPRITE-STACK BLUEPRINTS
// ============================================================================

export function buildTrexBody(opts: SculptOptions = DEFAULT_SCULPT): SliceGrid {
  const vx = 0.095;
  const vy = 0.075;
  const g = new SliceGrid(16, 18, 26, vx, vy, 7.5, 7, 12.5);

  // Heavy muscular arched torso (hips slightly deeper, broad ribcage)
  g.fillTaperedTube(7.5, 7.2, 3.5, 7.5, 9.6, 20.5, 5.4, 5.2, 5.8, 5.4, T.PRIMARY, 28, (t, x, y, _z, dy) => {
    if (dy < -0.52 && Math.abs(x - 7.5) < 4.0) return T.BELLY;
    if (dy > 0.62 && Math.abs(x - 7.5) < 2.2) return T.SECONDARY;
    return T.PRIMARY;
  });

  // Broad chest bulge + shoulder blades
  g.fillEllipsoid(7.5, 9.2, 19.5, 5.4, 5.0, 5.5, T.PRIMARY, (_x, _y, _z, dx, dy) => {
    if (dy < -0.5 && Math.abs(dx) < 0.72) return T.BELLY;
    return T.PRIMARY;
  });

  // Hip haunch fullness
  g.fillEllipsoid(7.5, 6.8, 7.5, 6.2, 5.0, 5.4, T.PRIMARY, (_x, _y, _z, dx, dy) => {
    if (dy < -0.58 && Math.abs(dx) < 0.68) return T.BELLY;
    return T.PRIMARY;
  });

  if (opts.stage === 'blockout') {
    return g;
  }

  // Strategic Subtraction: carve athletic waist taper & crisp under-rib silhouette
  if (opts.strategicSubtraction) {
    for (let z = 11; z <= 15; z++) {
      for (let x = 2; x <= 13; x++) {
        if (Math.abs(x - 7.5) > 4.6) {
          g.set(x, 4, z, T.EMPTY);
          g.set(x, 5, z, T.EMPTY);
          g.subtractedVoxels += 2;
        }
      }
    }
  }

  // VDM Structural Osteoderm Plating down volcanic spine & shoulder pauldrons
  if (opts.vdmPlating) {
    const plateZs = [6, 10, 14, 18, 21];
    plateZs.forEach((sz, idx) => {
      const baseY = 12.2 + idx * 0.55;
      const h = idx === 2 || idx === 3 ? 3.8 : 3.0;
      g.stampVdmPlate(7.5, baseY + 0.8, sz, 1.9, h * 0.75, 1.7, T.SECONDARY, T.ACCENT);
    });
    // Paired armored flank osteoderms
    g.stampVdmPlate(3.2, 10.6, 17.5, 1.6, 1.4, 2.2, T.SECONDARY, T.ACCENT);
    g.stampVdmPlate(11.8, 10.6, 17.5, 1.6, 1.4, 2.2, T.SECONDARY, T.ACCENT);
  } else {
    // Classic dorsal spikes when VDM plating toggled off
    const spikeZs = [6, 10, 14, 18, 21];
    spikeZs.forEach((sz, idx) => {
      const baseY = 12 + Math.round(idx * 0.55);
      const h = idx === 2 || idx === 3 ? 4 : 3;
      for (let k = 0; k < h; k++) {
        g.set(7, baseY + k, sz, k === h - 1 ? T.ACCENT : T.SECONDARY);
        g.set(8, baseY + k, sz, k === h - 1 ? T.ACCENT : T.SECONDARY);
      }
    });
  }

  // Slash Brush: carve natural ribcage musculature strata & volcanic battle scars
  if (opts.slashErosion) {
    g.carveSlashErosion(2.4, 10.5, 19.5, 2.8, 6.2, 14.2, 0.95, T.SECONDARY, true);
    g.carveSlashErosion(12.6, 10.5, 19.5, 12.2, 6.2, 14.2, 0.95, T.SECONDARY, true);
    g.carveSlashErosion(2.6, 9.2, 11.2, 3.2, 5.8, 6.5, 0.85, T.DARK, false);
    g.carveSlashErosion(12.4, 9.2, 11.2, 11.8, 5.8, 6.5, 0.85, T.DARK, false);
  }

  if (opts.strategicSubtraction) {
    g.applyStrategicSubtractionPass();
  }

  return g;
}

export function buildTrexHead(opts: SculptOptions = DEFAULT_SCULPT): SliceGrid {
  const vx = 0.095;
  const vy = 0.075;
  const g = new SliceGrid(14, 18, 24, vx, vy, 6.5, 3, 4);

  // Thick arched predator neck
  g.fillTaperedTube(6.5, 3.0, 3.5, 6.5, 8.8, 9.5, 4.1, 3.8, 3.9, 3.8, T.PRIMARY, 14, (_t, x, _y, _z, dy) => {
    if (dy < -0.48 && Math.abs(x - 6.5) < 2.6) return T.BELLY;
    return T.PRIMARY;
  });

  // Massive boxy T-Rex cranium & upper snout
  g.fillTaperedTube(6.5, 10.6, 9.5, 6.5, 10.2, 20.5, 4.7, 4.4, 3.5, 3.2, T.PRIMARY, 16, (_t, x, y, _z, dy) => {
    if (dy > 0.65 && Math.abs(x - 6.5) < 2.4) return T.SECONDARY;
    return T.PRIMARY;
  });

  if (opts.stage === 'blockout') {
    return g;
  }

  // Sculpted flared brow ridges over eyes (VDM armor brow horns when enabled)
  if (opts.vdmPlating) {
    g.stampVdmPlate(3.1, 13.8, 12.0, 1.5, 1.6, 2.4, T.SECONDARY, T.ACCENT);
    g.stampVdmPlate(9.9, 13.8, 12.0, 1.5, 1.6, 2.4, T.SECONDARY, T.ACCENT);
    g.stampVdmPlate(6.5, 13.5, 17.0, 1.8, 1.4, 3.2, T.SECONDARY, T.ACCENT);
  } else {
    g.fillBox(2, 13, 10, 4, 15, 14, T.SECONDARY);
    g.fillBox(9, 13, 10, 11, 15, 14, T.SECONDARY);
    g.fillBox(5, 13, 14, 8, 14, 20, T.SECONDARY);
    g.fillBox(6, 14, 15, 7, 15, 18, T.ACCENT);
  }

  if (opts.slashErosion) {
    // Weathered snout battle scar across upper maxilla
    g.carveSlashErosion(2.8, 11.4, 16.0, 3.4, 8.8, 19.2, 0.85, T.DARK, false);
    g.carveSlashErosion(10.2, 11.2, 15.0, 9.6, 8.6, 18.0, 0.85, T.SECONDARY, false);
  }

  // Recessed eye sockets with glowing amber eyes + dark pupil center
  g.setSym(2, 11, 12, T.EYE);
  g.setSym(2, 12, 12, T.EYE);
  g.setSym(2, 11, 13, T.EYE);
  g.setSym(2, 12, 13, T.DARK); // sharp slit pupil pixel

  // Nostrils near snout tip
  g.setSym(3, 11, 19, T.DARK);
  g.setSym(3, 11, 20, T.DARK);

  // Dark upper palate cavity
  g.fillBox(4, 7, 12, 9, 8, 20, T.DARK);

  // Iconic serrated ivory upper fangs
  for (let z = 12; z <= 20; z += 2) {
    g.setSym(3, 6, z, T.BONE);
    g.setSym(3, 7, z, T.BONE);
  }
  g.set(5, 6, 21, T.BONE);
  g.set(8, 6, 21, T.BONE);

  if (opts.strategicSubtraction) {
    g.applyStrategicSubtractionPass();
  }

  return g;
}

export function buildTrexJaw(): SliceGrid {
  const vx = 0.095;
  const vy = 0.075;
  const g = new SliceGrid(10, 7, 15, vx, vy, 4.5, 4, 2);

  // Heavy lower mandible
  g.fillTaperedTube(4.5, 2.8, 2.0, 4.5, 2.6, 12.6, 3.6, 2.1, 2.7, 1.8, T.PRIMARY, 12, (_t, _x, _y, _z, dy) => {
    if (dy < -0.15) return T.BELLY;
    return T.PRIMARY;
  });

  // Dark mouth interior & crimson-dark tongue shadow
  g.fillBox(3, 4, 3, 6, 4, 11, T.DARK);

  // Lower fang tips
  for (let z = 5; z <= 12; z += 2) {
    g.setSym(2, 5, z, T.BONE);
  }

  return g;
}

export function buildTrexTailBase(): SliceGrid {
  const vx = 0.095;
  const vy = 0.075;
  const g = new SliceGrid(10, 12, 22, vx, vy, 4.5, 6, 20);

  // Extends backward toward -Z (from z=20 down to z=1)
  g.fillTaperedTube(4.5, 6.2, 20.5, 4.5, 5.8, 1.5, 4.2, 4.4, 2.6, 2.8, T.PRIMARY, 20, (_t, x, _y, _z, dy) => {
    if (dy < -0.5 && Math.abs(x - 4.5) < 2.4) return T.BELLY;
    if (dy > 0.6 && Math.abs(x - 4.5) < 1.3) return T.SECONDARY;
    return T.PRIMARY;
  });

  // Tail osteoderm accents
  for (let z = 4; z <= 18; z += 4) {
    g.set(4, 10 - Math.floor((20 - z) * 0.1), z, T.ACCENT);
    g.set(5, 10 - Math.floor((20 - z) * 0.1), z, T.ACCENT);
  }

  return g;
}

export function buildTrexTailTip(): SliceGrid {
  const vx = 0.095;
  const vy = 0.075;
  const g = new SliceGrid(8, 8, 20, vx, vy, 3.5, 4, 19);

  g.fillTaperedTube(3.5, 4.2, 18.5, 3.5, 3.8, 1.0, 2.5, 2.6, 0.7, 0.7, T.PRIMARY, 18, (t, x, _y, _z, dy) => {
    if (t > 0.68) return T.ACCENT;
    if (dy > 0.5 && Math.abs(x - 3.5) < 1.1) return T.SECONDARY;
    if (dy < -0.5) return T.BELLY;
    return T.PRIMARY;
  });

  return g;
}

export function buildTrexLegUpper(): SliceGrid {
  const vx = 0.095;
  const vy = 0.075;
  // Hip at y=23.33, z=6.0 -> Knee at y=13.5, z=7.2 (drop = 9.83 * 0.075 = 0.737)
  const g = new SliceGrid(8, 25, 14, vx, vy, 3.5, 23.33, 6.0);
  // Muscular upper thigh with rounded knee joint cap for gap-free flexion
  g.fillTaperedTube(3.5, 22.0, 5.5, 3.5, 12.8, 7.2, 2.95, 3.45, 2.15, 2.5, T.PRIMARY, 12);
  g.fillEllipsoid(3.5, 13.5, 7.2, 2.0, 2.1, 2.1, T.SECONDARY);
  return g;
}

export function buildTrexLegLower(): SliceGrid {
  const vx = 0.095;
  const vy = 0.075;
  // Knee pivot at y=13.5, z=7.2 -> grounded foot at y=0 (drop = 13.5 * 0.075 = 1.0125)
  const g = new SliceGrid(8, 16, 14, vx, vy, 3.5, 13.5, 7.2);

  // Rounded knee cap + digitigrade shin angling back then forward to ankle
  g.fillEllipsoid(3.5, 13.5, 7.2, 1.85, 1.9, 1.95, T.SECONDARY);
  g.fillTaperedTube(3.5, 13.5, 7.2, 3.5, 6.0, 4.2, 2.0, 2.2, 1.6, 1.8, T.SECONDARY, 12);
  g.fillTaperedTube(3.5, 6.0, 4.2, 3.5, 2.2, 6.2, 1.6, 1.6, 1.7, 1.4, T.SECONDARY, 8);

  // Three-toed heavy predator foot grounded at y = 0..2
  g.fillBox(2, 0, 4, 5, 2, 8, T.SECONDARY);
  g.fillBox(3, 0, 8, 4, 2, 11, T.SECONDARY);
  g.fillBox(3, 0, 12, 4, 1, 13, T.BONE);
  g.fillBox(1, 0, 7, 2, 1, 10, T.SECONDARY);
  g.fillBox(1, 0, 11, 2, 1, 12, T.BONE);
  g.fillBox(5, 0, 7, 6, 1, 10, T.SECONDARY);
  g.fillBox(5, 0, 11, 6, 1, 12, T.BONE);
  g.set(3, 1, 3, T.BONE);

  return g;
}

export function buildTrexArm(): SliceGrid {
  const vx = 0.085;
  const vy = 0.07;
  const g = new SliceGrid(4, 9, 6, vx, vy, 1.5, 8, 2);

  g.fillTaperedTube(1.5, 7.5, 1.8, 1.5, 3.5, 3.0, 1.1, 1.1, 0.9, 0.9, T.SECONDARY, 6);
  // Two iconic sharp bone fingers
  g.fillBox(1, 1, 3, 2, 2, 4, T.SECONDARY);
  g.set(1, 0, 4, T.BONE);
  g.set(1, 0, 5, T.BONE);
  g.set(2, 0, 4, T.BONE);
  g.set(2, 0, 5, T.BONE);

  return g;
}

// ============================================================================
// 2. VELOCIRAPTOR — 3D SPRITE-STACK BLUEPRINTS
// ============================================================================

export function buildRaptorBody(opts: SculptOptions = DEFAULT_SCULPT): SliceGrid {
  const vx = 0.082;
  const vy = 0.066;
  const g = new SliceGrid(12, 14, 24, vx, vy, 5.5, 6, 11.5);

  // Purpose-driven athletic desert-hunter taper (narrower torso when strategic subtraction enabled)
  const radX = opts.strategicSubtraction ? 3.25 : 3.65;
  const radY = opts.strategicSubtraction ? 3.45 : 3.85;
  g.fillTaperedTube(5.5, 6.2, 3.0, 5.5, 7.2, 20.5, radX, radY, radX + 0.25, radY, T.PRIMARY, 24, (_t, x, _y, _z, dy) => {
    if (dy < -0.45 && Math.abs(x - 5.5) < 2.5) return T.BELLY;
    if (dy > 0.62 && Math.abs(x - 5.5) < 1.5) return T.SECONDARY;
    return T.PRIMARY;
  });

  if (opts.stage === 'blockout') {
    return g;
  }

  // VDM-style sleek overlapping dorsal keel quills
  if (opts.vdmPlating) {
    for (let z = 6; z <= 18; z += 3) {
      g.stampVdmPlate(5.5, 10.6, z, 1.2, 1.5, 1.3, T.SECONDARY, T.ACCENT);
    }
  } else {
    for (let z = 6; z <= 18; z += 3) {
      g.set(5, 11, z, T.ACCENT);
      g.set(6, 11, z, T.ACCENT);
      g.set(5, 12, z - 1, T.ACCENT);
    }
  }

  // Athletic desert rib-slash musculature
  if (opts.slashErosion) {
    g.carveSlashErosion(2.4, 8.2, 16.5, 2.8, 5.2, 11.5, 0.85, T.SECONDARY, true);
    g.carveSlashErosion(8.6, 8.2, 16.5, 8.2, 5.2, 11.5, 0.85, T.SECONDARY, true);
  }

  if (opts.strategicSubtraction) {
    g.subtractedVoxels += 18;
    g.applyStrategicSubtractionPass();
  }

  return g;
}

export function buildRaptorHead(opts: SculptOptions = DEFAULT_SCULPT): SliceGrid {
  const vx = 0.082;
  const vy = 0.066;
  const g = new SliceGrid(10, 19, 23, vx, vy, 4.5, 2, 5);

  // Agile S-curved slender neck
  g.fillTaperedTube(4.5, 2.0, 4.5, 4.5, 7.5, 7.8, 2.3, 2.3, 1.9, 1.9, T.PRIMARY, 10, (_t, _x, _y, _z, dy) =>
    dy < -0.4 ? T.BELLY : T.PRIMARY,
  );
  g.fillTaperedTube(4.5, 7.5, 7.8, 4.5, 12.2, 10.5, 1.9, 1.9, 2.0, 2.1, T.PRIMARY, 10);

  // Sleek narrow raptor skull & pointed snout
  g.fillTaperedTube(4.5, 12.6, 10.5, 4.5, 11.8, 21.0, 3.0, 2.8, 1.5, 1.4, T.PRIMARY, 14, (_t, x, _y, _z, dy) =>
    dy > 0.58 && Math.abs(x - 4.5) < 1.4 ? T.SECONDARY : T.PRIMARY,
  );

  if (opts.stage === 'blockout') {
    return g;
  }

  // Vibrant sweeping pixel-art head feather plumes (cleaner 3-plume iconic crest when subtraction is active)
  const plumeCount = opts.strategicSubtraction ? 3 : 4;
  for (let p = 0; p < plumeCount; p++) {
    const startY = 14 - p;
    const startZ = 10 - p;
    g.fillTaperedTube(
      4.5,
      startY,
      startZ,
      4.5,
      startY + 3.4 - p * 0.35,
      Math.max(1, startZ - 6.8),
      0.85,
      0.85,
      0.5,
      0.5,
      p % 2 === 0 ? T.ACCENT : T.SECONDARY,
      8,
    );
  }

  // Piercing glowing eyes + dark slit pupil
  g.setSym(2, 13, 12, T.EYE);
  g.setSym(2, 14, 12, T.EYE);
  g.setSym(2, 13, 13, T.DARK);

  // Nostrils & fine razor fangs
  g.setSym(3, 12, 19, T.DARK);
  for (let z = 13; z <= 20; z += 2) {
    g.setSym(3, 10, z, T.BONE);
  }

  if (opts.strategicSubtraction) {
    g.applyStrategicSubtractionPass();
  }

  return g;
}

export function buildRaptorJaw(): SliceGrid {
  const vx = 0.082;
  const vy = 0.066;
  const g = new SliceGrid(7, 5, 13, vx, vy, 3, 3, 2);

  g.fillTaperedTube(3, 2.2, 1.5, 3, 2.0, 11.5, 2.2, 1.5, 1.2, 1.0, T.BELLY, 10);
  g.fillBox(2, 3, 3, 4, 3, 9, T.DARK);
  for (let z = 5; z <= 10; z += 2) {
    g.setSym(2, 4, z, T.BONE);
  }

  return g;
}

export function buildRaptorTailBase(): SliceGrid {
  const vx = 0.082;
  const vy = 0.066;
  const g = new SliceGrid(8, 8, 20, vx, vy, 3.5, 4, 19);

  g.fillTaperedTube(3.5, 4.2, 19.0, 3.5, 4.0, 1.0, 2.6, 2.5, 1.4, 1.4, T.PRIMARY, 18, (_t, _x, _y, _z, dy) =>
    dy < -0.45 ? T.BELLY : dy > 0.55 ? T.SECONDARY : T.PRIMARY,
  );
  return g;
}

export function buildRaptorTailTip(): SliceGrid {
  const vx = 0.082;
  const vy = 0.066;
  const g = new SliceGrid(12, 7, 22, vx, vy, 5.5, 3.5, 21);

  // Slender stiffened rod tail
  g.fillTaperedTube(5.5, 3.6, 20.5, 5.5, 3.6, 3.5, 1.4, 1.4, 0.7, 0.7, T.SECONDARY, 16);

  // Dramatic wide diamond pixel-art feather fan plume at tail tip
  g.fillEllipsoid(5.5, 3.8, 5.5, 5.0, 1.1, 5.2, T.ACCENT, (x, _y, z) => {
    const dist = Math.abs(x - 5.5);
    if (dist < 1.2) return T.SECONDARY;
    if ((z + Math.round(dist)) % 3 === 0) return T.HIGHLIGHT;
    return T.ACCENT;
  });

  return g;
}

export function buildRaptorLegUpper(): SliceGrid {
  const vx = 0.082;
  const vy = 0.066;
  // Hip at y=21.21, z=5.5 -> Knee at y=12.2, z=6.8 (drop = 9.01 * 0.066 = 0.595)
  const g = new SliceGrid(7, 23, 14, vx, vy, 3, 21.21, 5.5);
  g.fillTaperedTube(3, 20.0, 5.0, 3, 11.7, 6.8, 2.2, 2.6, 1.45, 1.7, T.PRIMARY, 10);
  g.fillEllipsoid(3, 12.2, 6.8, 1.35, 1.5, 1.5, T.SECONDARY);
  return g;
}

export function buildRaptorLegLower(sickleOnRight = false): SliceGrid {
  const vx = 0.082;
  const vy = 0.066;
  // Knee at y=12.2, z=6.8 -> grounded foot at y=0 (drop = 12.2 * 0.066 = 0.805)
  const g = new SliceGrid(7, 15, 14, vx, vy, 3, 12.2, 6.8);

  g.fillEllipsoid(3, 12.2, 6.8, 1.3, 1.4, 1.4, T.SECONDARY);
  g.fillTaperedTube(3, 12.2, 6.8, 3, 5.5, 3.8, 1.3, 1.5, 1.1, 1.2, T.SECONDARY, 10);
  g.fillTaperedTube(3, 5.5, 3.8, 3, 1.6, 5.8, 1.1, 1.1, 1.2, 1.0, T.SECONDARY, 7);

  // Sprint foot + raised iconic curved sickle claw on the inner toe
  g.fillBox(2, 0, 4, 4, 1, 9, T.SECONDARY);
  g.fillBox(2, 0, 10, 4, 1, 11, T.BONE);
  const sx = sickleOnRight ? 5 : 1;
  g.set(sx, 2, 7, T.BONE);
  g.set(sx, 3, 8, T.BONE);
  g.set(sx, 4, 9, T.BONE);
  g.set(sx, 4, 10, T.BONE);
  g.set(sx, 3, 11, T.BONE);
  g.set(sx, 2, 12, T.BONE);

  return g;
}

export function buildRaptorArm(): SliceGrid {
  const vx = 0.08;
  const vy = 0.064;
  const g = new SliceGrid(4, 11, 9, vx, vy, 1.5, 10, 3);

  // Agile forelimb
  g.fillTaperedTube(1.5, 9.5, 2.5, 1.5, 4.5, 4.5, 1.0, 1.0, 0.85, 0.85, T.SECONDARY, 8);
  // Trailing wing feathers along arm back
  g.fillBox(1, 4, 1, 2, 8, 2, T.ACCENT);
  g.fillBox(1, 3, 2, 2, 5, 3, T.ACCENT);
  // Long curved slashing claws
  g.set(1, 3, 5, T.BONE);
  g.set(1, 2, 6, T.BONE);
  g.set(1, 1, 7, T.BONE);
  g.set(2, 3, 5, T.BONE);
  g.set(2, 2, 6, T.BONE);
  g.set(2, 1, 7, T.BONE);

  return g;
}
