import { SliceGrid, VoxelToken } from '../spriteStack';
import { DEFAULT_SCULPT, SculptOptions } from './modelTypes';

const T = VoxelToken;

// ============================================================================
// 3. TRICERATOPS — 3D SPRITE-STACK BLUEPRINTS
// ============================================================================

export function buildTriceratopsBody(opts: SculptOptions = DEFAULT_SCULPT): SliceGrid {
  const vx = 0.095;
  const vy = 0.075;
  const g = new SliceGrid(18, 18, 26, vx, vy, 8.5, 8, 12.5);

  // Broad armored barrel torso
  g.fillEllipsoid(8.5, 8.5, 13.0, 7.6, 6.8, 11.4, T.PRIMARY, (_x, y, z, dx, dy) => {
    if (dy < -0.55 && Math.abs(dx) < 0.72) return T.BELLY;
    if (dy > 0.56 && Math.abs(dx) < 0.55 && z % 3 !== 0) return T.SECONDARY;
    return T.PRIMARY;
  });

  // Heavy hip dome + armored shoulder ridge
  g.fillEllipsoid(8.5, 8.0, 6.2, 7.0, 6.0, 5.2, T.SECONDARY, (_x, _y, _z, dx, dy) =>
    dy < -0.5 ? T.BELLY : dy > 0.25 ? T.SECONDARY : T.PRIMARY,
  );

  if (opts.stage === 'blockout') {
    return g;
  }

  // VDM repetitive interlocking armor shield plates across back & shoulders
  if (opts.vdmPlating) {
    for (let z = 6; z <= 20; z += 4) {
      g.stampVdmPlate(8.5, 14.5, z, 2.4, 1.5, 1.9, T.SECONDARY, T.ACCENT);
    }
    g.stampVdmPlate(3.2, 11.2, 17.5, 1.8, 1.8, 2.5, T.SECONDARY, T.ACCENT);
    g.stampVdmPlate(13.8, 11.2, 17.5, 1.8, 1.8, 2.5, T.SECONDARY, T.ACCENT);
  } else {
    for (let z = 5; z <= 21; z += 3) {
      g.set(8, 15, z, T.ACCENT);
      g.set(9, 15, z, T.ACCENT);
    }
  }

  // Slash weathering & layered armored hide crevices
  if (opts.slashErosion) {
    g.carveSlashErosion(2.2, 10.5, 14.0, 2.8, 6.5, 9.5, 0.9, T.DARK, true);
    g.carveSlashErosion(14.8, 10.5, 14.0, 14.2, 6.5, 9.5, 0.9, T.DARK, true);
  }

  if (opts.strategicSubtraction) {
    g.applyStrategicSubtractionPass();
  }

  return g;
}

export function buildTriceratopsHead(opts: SculptOptions = DEFAULT_SCULPT): SliceGrid {
  const vx = 0.095;
  const vy = 0.075;
  const g = new SliceGrid(22, 23, 26, vx, vy, 10.5, 6, 4);

  // Thick armored neck base
  g.fillTaperedTube(10.5, 6.0, 3.0, 10.5, 6.8, 9.5, 4.4, 4.2, 4.6, 4.2, T.PRIMARY, 10);

  // ICONIC WIDE SCALLOPED BONY FRILL (arched & tilted slightly back)
  for (let y = 7; y <= 20; y++) {
    for (let x = 1; x <= 20; x++) {
      const dx = (x - 10.5) / 9.4;
      const dy = (y - 11.5) / 8.8;
      const r2 = dx * dx + dy * dy;
      if (r2 <= 1.0 && y >= 7) {
        const zBack = Math.round(7.4 - dy * 3.0 - Math.abs(dx) * 1.4);
        const isRim = r2 > 0.76;
        const isEyeSpot =
          opts.stage !== 'blockout' &&
          Math.hypot(Math.abs(dx) - 0.54, dy - 0.22) < 0.2;
        const tok = isEyeSpot
          ? T.ACCENT
          : isRim
            ? T.SECONDARY
            : T.PRIMARY;
        g.set(x, y, zBack, tok);
        g.set(x, y, zBack + 1, tok);
        if (!isRim) {
          g.set(x, y, zBack + 2, T.SECONDARY);
        }
      }
    }
  }

  // Heavy armored skull & hooked parrot snout
  g.fillTaperedTube(10.5, 7.6, 8.5, 10.5, 6.2, 18.2, 4.8, 4.2, 3.0, 2.8, T.PRIMARY, 14, (_t, _x, _y, _z, dy) =>
    dy > 0.6 ? T.SECONDARY : T.PRIMARY,
  );
  // Hooked herbivore beak tip
  g.fillTaperedTube(10.5, 5.6, 18.0, 10.5, 3.8, 21.8, 2.6, 2.4, 1.6, 1.5, T.SECONDARY, 8);
  g.fillBox(9, 2, 20, 12, 4, 22, T.DARK);

  // TWO TOWERING FORWARD-SWEEPING CURVED IVORY BROW HORNS
  for (const side of [-1, 1]) {
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      const hx = 10.5 + side * (3.2 + t * 1.4);
      const hy = 10.8 + t * 3.8 + Math.sin(t * Math.PI) * 0.9;
      const hz = 10.8 + t * 13.4;
      const r = 1.35 * (1 - t * 0.65);
      g.fillEllipsoid(hx, hy, hz, r, r, r, t > 0.78 ? T.HIGHLIGHT : T.BONE);
    }
  }

  // Stout ivory nasal horn
  g.fillTaperedTube(10.5, 8.6, 17.8, 10.5, 13.0, 19.6, 1.2, 1.2, 0.55, 0.55, T.BONE, 8);

  if (opts.stage === 'blockout') {
    return g;
  }

  // Scalloped triangular VDM osteoderm rim spikes around the frill
  const rimAngles = [-1.15, -0.78, -0.4, 0, 0.4, 0.78, 1.15];
  rimAngles.forEach((a) => {
    const rx = Math.round(10.5 + Math.sin(a) * 10.0);
    const ry = Math.round(11.8 + Math.cos(a) * 9.5);
    const rz = Math.round(7.0 - Math.cos(a) * 3.2);
    if (opts.vdmPlating) {
      g.stampVdmPlate(rx, ry + 0.4, rz + 0.5, 1.3, 1.4, 1.3, T.BONE, T.ACCENT);
    } else {
      g.fillBox(rx - 1, ry, rz, rx, ry + 1, rz + 1, T.BONE);
      g.set(rx, ry + 1, rz, T.ACCENT);
    }
  });

  if (opts.slashErosion) {
    // Battle-etched groove across left frill plate
    g.carveSlashErosion(4.5, 16.5, 6.2, 7.2, 12.2, 7.6, 0.85, T.DARK, false);
  }

  // Glowing eyes tucked beneath armored brow plates
  g.setSym(6, 8, 12, T.EYE);
  g.setSym(6, 9, 12, T.EYE);
  g.setSym(6, 8, 13, T.DARK);

  if (opts.strategicSubtraction) {
    g.applyStrategicSubtractionPass();
  }

  return g;
}

export function buildTriceratopsJaw(): SliceGrid {
  const vx = 0.095;
  const vy = 0.075;
  const g = new SliceGrid(8, 5, 11, vx, vy, 3.5, 3, 2);

  g.fillTaperedTube(3.5, 2.2, 1.5, 3.5, 2.0, 9.2, 2.6, 1.6, 1.6, 1.2, T.BELLY, 10);
  g.fillBox(2, 2, 8, 5, 3, 10, T.SECONDARY);

  return g;
}

export function buildTriceratopsTailBase(): SliceGrid {
  const vx = 0.095;
  const vy = 0.075;
  const g = new SliceGrid(9, 9, 14, vx, vy, 4, 4.5, 13);

  g.fillTaperedTube(4, 4.6, 13.0, 4, 3.8, 1.0, 3.2, 3.2, 2.1, 2.1, T.PRIMARY, 12, (_t, _x, _y, _z, dy) =>
    dy < -0.45 ? T.BELLY : dy > 0.55 ? T.SECONDARY : T.PRIMARY,
  );
  return g;
}

export function buildTriceratopsTailTip(): SliceGrid {
  const vx = 0.095;
  const vy = 0.075;
  const g = new SliceGrid(7, 7, 13, vx, vy, 3, 3.5, 12);

  g.fillTaperedTube(3, 3.6, 11.5, 3, 2.6, 1.0, 2.0, 2.0, 0.65, 0.65, T.SECONDARY, 12);
  return g;
}

export function buildTriceratopsLegUpper(): SliceGrid {
  const vx = 0.095;
  const vy = 0.075;
  // Hip at y=16, z=3.5 -> Knee at y=8.0, z=3.3 (drop = 8 * 0.075 = 0.60)
  const g = new SliceGrid(7, 17, 8, vx, vy, 3, 16, 3.5);
  g.fillTaperedTube(3, 15.2, 3.5, 3, 7.4, 3.3, 2.4, 2.6, 2.0, 2.2, T.PRIMARY, 10);
  g.fillEllipsoid(3, 8.0, 3.3, 1.9, 1.9, 1.9, T.SECONDARY);
  return g;
}

export function buildTriceratopsLegLower(): SliceGrid {
  const vx = 0.095;
  const vy = 0.075;
  // Knee at y=8.0, z=3.3 -> grounded foot at y=0 (drop = 8 * 0.075 = 0.60)
  const g = new SliceGrid(7, 11, 8, vx, vy, 3, 8.0, 3.3);

  g.fillEllipsoid(3, 8.0, 3.3, 1.85, 1.85, 1.85, T.SECONDARY);
  g.fillTaperedTube(3, 8.0, 3.3, 3, 2.0, 3.8, 2.0, 2.0, 2.1, 2.0, T.SECONDARY, 10);

  // Sturdy elephantine foot + 3 ivory hoof toes
  g.fillBox(1, 0, 2, 5, 2, 5, T.SECONDARY);
  g.set(1, 0, 6, T.BONE);
  g.set(1, 1, 6, T.BONE);
  g.set(3, 0, 6, T.BONE);
  g.set(3, 1, 6, T.BONE);
  g.set(5, 0, 6, T.BONE);
  g.set(5, 1, 6, T.BONE);

  return g;
}

// ============================================================================
// 4. SPINOSAURUS — 3D SPRITE-STACK BLUEPRINTS
// ============================================================================

export function buildSpinoBody(opts: SculptOptions = DEFAULT_SCULPT): SliceGrid {
  const vx = 0.095;
  const vy = 0.075;
  const g = new SliceGrid(14, 34, 28, vx, vy, 6.5, 7, 13.5);

  // Elongated sleek semi-aquatic predator torso
  g.fillTaperedTube(6.5, 7.2, 2.5, 6.5, 8.4, 24.5, 4.5, 4.6, 4.6, 4.6, T.PRIMARY, 28, (_t, x, _y, _z, dy) => {
    if (dy < -0.48 && Math.abs(x - 6.5) < 3.4) return T.BELLY;
    if (dy > 0.6 && Math.abs(x - 6.5) < 1.8) return T.SECONDARY;
    return T.PRIMARY;
  });

  // MONUMENTAL FAN-SHAPED MULTI-RIBBED DORSAL SAIL!
  for (let z = 4; z <= 23; z++) {
    const u = (z - 13.5) / 9.8; // -1..+1
    const arch = Math.sqrt(Math.max(0, 1 - u * u));
    const scallop = opts.stage === 'blockout' ? 0 : Math.cos(z * 1.45) * 0.65;
    const sailTopY = Math.round(12 + arch * 19.5 + scallop);
    const isSpineRib = (z - 4) % 3 === 0;

    for (let y = 11; y <= sailTopY; y++) {
      const hNorm = (y - 11) / Math.max(1, sailTopY - 11);
      const isBand = hNorm > 0.68 || (hNorm > 0.32 && hNorm < 0.48);
      const token =
        opts.stage === 'blockout'
          ? T.PRIMARY
          : isSpineRib
            ? T.SECONDARY
            : isBand
              ? T.ACCENT
              : hNorm > 0.5
                ? T.PRIMARY
                : T.SECONDARY;

      g.set(6, y, z, token);
      g.set(7, y, z, token);
      if (y <= 14) {
        g.set(5, y, z, T.SECONDARY);
        g.set(8, y, z, T.SECONDARY);
      }
    }
    if (opts.stage !== 'blockout' && isSpineRib) {
      g.set(6, sailTopY, z, T.HIGHLIGHT);
      g.set(7, sailTopY, z, T.HIGHLIGHT);
    }
  }

  if (opts.stage === 'blockout') {
    return g;
  }

  // VDM structural keel anchors along sail base
  if (opts.vdmPlating) {
    for (let z = 7; z <= 21; z += 4) {
      g.stampVdmPlate(6.5, 13.0, z, 2.3, 1.5, 1.4, T.SECONDARY, T.ACCENT);
    }
  }

  // Hydro-dynamic slash channels along aquatic flanks
  if (opts.slashErosion) {
    g.carveSlashErosion(2.5, 9.2, 20.5, 2.5, 7.6, 8.5, 0.85, T.SECONDARY, true);
    g.carveSlashErosion(10.5, 9.2, 20.5, 10.5, 7.6, 8.5, 0.85, T.SECONDARY, true);
  }

  if (opts.strategicSubtraction) {
    g.applyStrategicSubtractionPass();
  }

  return g;
}

export function buildSpinoHead(): SliceGrid {
  const vx = 0.095;
  const vy = 0.075;
  const g = new SliceGrid(10, 16, 28, vx, vy, 4.5, 3, 3);

  // Long slender river-predator neck
  g.fillTaperedTube(4.5, 3.0, 2.5, 4.5, 8.2, 11.5, 3.0, 3.0, 2.7, 2.7, T.PRIMARY, 14, (_t, _x, _y, _z, dy) =>
    dy < -0.45 ? T.BELLY : T.PRIMARY,
  );

  // Cranium + signature elongated narrow crocodilian snout with rosette tip
  g.fillTaperedTube(4.5, 9.6, 11.0, 4.5, 8.6, 25.5, 3.4, 3.0, 1.8, 1.6, T.PRIMARY, 18, (_t, x, _y, _z, dy) =>
    dy > 0.58 && Math.abs(x - 4.5) < 1.4 ? T.SECONDARY : T.PRIMARY,
  );
  // Subtle flared fish-grabbing snout tip
  g.fillEllipsoid(4.5, 8.4, 25.4, 2.2, 1.7, 1.8, T.SECONDARY);

  // Iconic sharp dorsal nasal crest between eyes
  g.fillBox(4, 12, 13, 5, 14, 18, T.ACCENT);
  g.fillBox(4, 14, 14, 5, 15, 16, T.HIGHLIGHT);

  // Fierce glowing eyes
  g.setSym(2, 10, 13, T.EYE);
  g.setSym(2, 11, 13, T.EYE);
  g.setSym(2, 10, 14, T.DARK);

  // Interlocking bone fish-catching teeth along elongated snout
  for (let z = 14; z <= 25; z += 2) {
    g.setSym(2, 6, z, T.BONE);
  }
  g.set(4, 6, 26, T.BONE);
  g.set(5, 6, 26, T.BONE);

  return g;
}

export function buildSpinoJaw(): SliceGrid {
  const vx = 0.095;
  const vy = 0.075;
  const g = new SliceGrid(7, 5, 18, vx, vy, 3, 3, 2);

  g.fillTaperedTube(3, 2.2, 1.5, 3, 2.0, 16.5, 2.3, 1.5, 1.4, 1.1, T.BELLY, 14);
  g.fillBox(2, 3, 3, 4, 3, 14, T.DARK);
  for (let z = 6; z <= 15; z += 2) {
    g.setSym(2, 4, z, T.BONE);
  }

  return g;
}

export function buildSpinoTailBase(): SliceGrid {
  const vx = 0.095;
  const vy = 0.075;
  const g = new SliceGrid(9, 13, 18, vx, vy, 4, 6, 17);

  g.fillTaperedTube(4, 6.2, 17.0, 4, 6.0, 1.0, 3.2, 3.6, 2.0, 3.2, T.PRIMARY, 16, (_t, _x, _y, _z, dy) =>
    dy < -0.5 ? T.BELLY : dy > 0.55 ? T.SECONDARY : T.PRIMARY,
  );
  // Start of aquatic tail fin crest
  for (let z = 1; z <= 12; z++) {
    g.set(4, 10, z, T.ACCENT);
    if (z < 8) g.set(4, 11, z, T.ACCENT);
  }
  return g;
}

export function buildSpinoTailTip(): SliceGrid {
  const vx = 0.095;
  const vy = 0.075;
  const g = new SliceGrid(6, 15, 22, vx, vy, 2.5, 7, 21);

  // Deep vertically finned aquatic paddle tail!
  for (let z = 1; z <= 20; z++) {
    const u = (z - 10.5) / 10.0;
    const finHalfH = Math.round(1.5 + Math.sqrt(Math.max(0, 1 - u * u)) * 5.2);
    for (let y = 7 - finHalfH; y <= 7 + finHalfH; y++) {
      const distCenterY = Math.abs(y - 7);
      const isCore = distCenterY <= 1 && z > 6;
      const isEdge = distCenterY >= finHalfH - 1;
      const tok = isCore ? T.PRIMARY : isEdge ? T.ACCENT : T.SECONDARY;
      g.set(2, y, z, tok);
      g.set(3, y, z, tok);
    }
  }
  return g;
}

export function buildSpinoLegUpper(): SliceGrid {
  const vx = 0.095;
  const vy = 0.075;
  // Hip at y=23.33, z=6.0 -> Knee at y=13.2, z=7.0 (drop = 10.13 * 0.075 = 0.76)
  const g = new SliceGrid(8, 25, 14, vx, vy, 3.5, 23.33, 6.0);
  g.fillTaperedTube(3.5, 22.0, 5.5, 3.5, 12.6, 7.0, 2.65, 3.2, 2.0, 2.35, T.PRIMARY, 12);
  g.fillEllipsoid(3.5, 13.2, 7.0, 1.9, 2.0, 2.0, T.SECONDARY);
  return g;
}

export function buildSpinoLegLower(): SliceGrid {
  const vx = 0.095;
  const vy = 0.075;
  // Knee at y=13.2, z=7.0 -> grounded foot at y=0 (drop = 13.2 * 0.075 = 0.99)
  const g = new SliceGrid(8, 16, 14, vx, vy, 3.5, 13.2, 7.0);

  g.fillEllipsoid(3.5, 13.2, 7.0, 1.8, 1.85, 1.85, T.SECONDARY);
  g.fillTaperedTube(3.5, 13.2, 7.0, 3.5, 5.8, 4.4, 1.9, 2.0, 1.5, 1.7, T.SECONDARY, 12);
  g.fillTaperedTube(3.5, 5.8, 4.4, 3.5, 2.0, 6.4, 1.5, 1.5, 1.8, 1.3, T.SECONDARY, 8);

  // Broad river-walker three-toed feet
  g.fillBox(1, 0, 4, 6, 2, 9, T.SECONDARY);
  g.fillBox(3, 0, 9, 4, 1, 11, T.SECONDARY);
  g.fillBox(3, 0, 12, 4, 1, 13, T.BONE);
  g.fillBox(1, 0, 9, 2, 1, 11, T.BONE);
  g.fillBox(5, 0, 9, 6, 1, 11, T.BONE);

  return g;
}

export function buildSpinoArm(): SliceGrid {
  const vx = 0.09;
  const vy = 0.072;
  const g = new SliceGrid(5, 13, 9, vx, vy, 2, 12, 3);

  g.fillTaperedTube(2, 11.2, 2.5, 2, 4.5, 4.8, 1.4, 1.4, 1.1, 1.1, T.SECONDARY, 10);
  // Oversized curved fishing hook claws
  g.fillBox(1, 2, 5, 3, 4, 6, T.BONE);
  g.set(1, 1, 7, T.BONE);
  g.set(2, 0, 8, T.BONE);
  g.set(3, 1, 7, T.BONE);

  return g;
}
