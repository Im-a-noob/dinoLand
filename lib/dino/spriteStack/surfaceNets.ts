import * as THREE from 'three';
import { SliceGrid, VoxelToken } from './sliceGrid';
import type {
  CompiledSpritePart,
  FaceMeta,
} from './compiler';
import type { VoxelOperatorOptions } from './materials';

const EYE_FACE_DEFS: Array<{
  nx: number;
  ny: number;
  nz: number;
  corners: [
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
  ];
}> = [
  {
    nx: 0,
    ny: 1,
    nz: 0,
    corners: [
      [0, 1, 1],
      [1, 1, 1],
      [1, 1, 0],
      [0, 1, 0],
    ],
  },
  {
    nx: 0,
    ny: -1,
    nz: 0,
    corners: [
      [0, 0, 0],
      [1, 0, 0],
      [1, 0, 1],
      [0, 0, 1],
    ],
  },
  {
    nx: 1,
    ny: 0,
    nz: 0,
    corners: [
      [1, 0, 1],
      [1, 0, 0],
      [1, 1, 0],
      [1, 1, 1],
    ],
  },
  {
    nx: -1,
    ny: 0,
    nz: 0,
    corners: [
      [0, 0, 0],
      [0, 0, 1],
      [0, 1, 1],
      [0, 1, 0],
    ],
  },
  {
    nx: 0,
    ny: 0,
    nz: 1,
    corners: [
      [0, 0, 1],
      [1, 0, 1],
      [1, 1, 1],
      [0, 1, 1],
    ],
  },
  {
    nx: 0,
    ny: 0,
    nz: -1,
    corners: [
      [1, 0, 0],
      [0, 0, 0],
      [0, 1, 0],
      [1, 1, 0],
    ],
  },
];

// 12 edges of a unit cube indexed by corner bits (dx | (dy<<1) | (dz<<2))
const CUBE_EDGES: ReadonlyArray<[number, number]> = [
  [0, 1],
  [2, 3],
  [4, 5],
  [6, 7],
  [0, 2],
  [1, 3],
  [4, 6],
  [5, 7],
  [0, 4],
  [1, 5],
  [2, 6],
  [3, 7],
];

function quantizePositionsInt16(
  rawPositions: number[],
): { buffer: Int16Array; extent: number } {
  let maxAbs = 0.0001;
  for (let i = 0; i < rawPositions.length; i++) {
    const a = Math.abs(rawPositions[i]);
    if (a > maxAbs) maxAbs = a;
  }
  const inv = 32767 / maxAbs;
  const out = new Int16Array(rawPositions.length);
  for (let i = 0; i < rawPositions.length; i++) {
    out[i] = Math.max(
      -32767,
      Math.min(32767, Math.round(rawPositions[i] * inv)),
    );
  }
  return { buffer: out, extent: maxAbs };
}

function normalToDirIdx(nx: number, ny: number, nz: number): number {
  const ax = Math.abs(nx);
  const ay = Math.abs(ny);
  const az = Math.abs(nz);
  if (ay >= ax && ay >= az) return ny >= 0 ? 0 : 1;
  if (ax >= ay && ax >= az) return nx >= 0 ? 2 : 3;
  return nz >= 0 ? 4 : 5;
}

/**
 * Extracts a smooth, watertight, organic dinosaur skin mesh from a 3D voxel
 * grid using Padded Surface Nets + Volume-Preserving Taubin Relaxation, then
 * projects 3D voxel-cube colors, patterns, and volumetric AO directly onto the
 * smooth skin vertices (zero UV unwrapping required).
 */
export function compileSmoothVoxelSkin(
  rawGrid: SliceGrid,
  ops: VoxelOperatorOptions,
): CompiledSpritePart {
  const grid = rawGrid.toCubicVoxelGrid();
  const { nx, ny, nz, vx, vy, pivotX, pivotY, pivotZ } = grid;

  // Padded scalar field: index (sx, sy, sz) corresponds to voxel (sx - 1, sy - 1, sz - 1)
  const px = nx + 2;
  const py = ny + 2;
  const pz = nz + 2;
  const fieldLen = px * py * pz;
  const fIdx = (sx: number, sy: number, sz: number) =>
    (sy * pz + sz) * px + sx;

  const rawField = new Float32Array(fieldLen);
  const eyeRawPositions: number[] = [];
  const eyeRawNormals: number[] = [];
  const eyeRawIndices: number[] = [];

  let voxelCount = 0;

  for (let y = 0; y < ny; y++) {
    for (let z = 0; z < nz; z++) {
      for (let x = 0; x < nx; x++) {
        const tok = grid.get(x, y, z);
        if (tok === VoxelToken.EMPTY) continue;
        voxelCount++;

        // Slight occupancy boost on sharp bone details (fangs, claws, horns) so
        // 1-voxel-thin anatomical tips never vanish during Gaussian smoothing;
        // subtle recess on eye sockets so glossy eyes sit cleanly proud in sockets.
        let occ = 1.0;
        if (tok === VoxelToken.BONE) occ = 1.28;
        else if (tok === VoxelToken.EYE) occ = 0.68;
        else if (tok === VoxelToken.HIGHLIGHT) occ = 1.12;
        rawField[fIdx(x + 1, y + 1, z + 1)] = occ;

        if (tok === VoxelToken.EYE) {
          // Push glossy eye slightly proud along its open side(s) so it never gets
          // occluded by the smooth sculpted brow/cheek around the eye socket
          let pushX = 0;
          let pushY = 0;
          let pushZ = 0;
          for (let d = 0; d < 6; d++) {
            const def = EYE_FACE_DEFS[d];
            if (grid.get(x + def.nx, y + def.ny, z + def.nz) === VoxelToken.EMPTY) {
              pushX += def.nx;
              pushY += def.ny;
              pushZ += def.nz;
            }
          }
          const pushLen = Math.hypot(pushX, pushY, pushZ);
          const ox = pushLen > 0 ? (pushX / pushLen) * vx * 0.24 : 0;
          const oy = pushLen > 0 ? (pushY / pushLen) * vy * 0.2 : 0;
          const oz = pushLen > 0 ? (pushZ / pushLen) * vx * 0.24 : 0;

          const bx = (x - pivotX - 0.5) * vx + ox;
          const by = (y - pivotY) * vy + oy;
          const bz = (z - pivotZ - 0.5) * vx + oz;

          for (let d = 0; d < 6; d++) {
            const def = EYE_FACE_DEFS[d];
            const adj = grid.get(x + def.nx, y + def.ny, z + def.nz);
            if (adj === VoxelToken.EYE) continue;
            const baseV = eyeRawPositions.length / 3;
            for (let c = 0; c < 4; c++) {
              const [cx, cy, cz] = def.corners[c];
              eyeRawPositions.push(bx + cx * vx, by + cy * vy, bz + cz * vx);
              eyeRawNormals.push(def.nx, def.ny, def.nz);
            }
            eyeRawIndices.push(
              baseV,
              baseV + 1,
              baseV + 2,
              baseV,
              baseV + 2,
              baseV + 3,
            );
          }
        }
      }
    }
  }

  // Separable 3D Gaussian blur [0.15, 0.70, 0.15] -> smooth organic density field
  const tmpA = new Float32Array(fieldLen);
  const field = new Float32Array(fieldLen);

  // X pass
  for (let sy = 0; sy < py; sy++) {
    for (let sz = 0; sz < pz; sz++) {
      const rowBase = (sy * pz + sz) * px;
      for (let sx = 0; sx < px; sx++) {
        const c = rawField[rowBase + sx];
        const l = sx > 0 ? rawField[rowBase + sx - 1] : 0;
        const r = sx + 1 < px ? rawField[rowBase + sx + 1] : 0;
        tmpA[rowBase + sx] = c * 0.7 + (l + r) * 0.15;
      }
    }
  }

  // Y pass
  const yStride = px * pz;
  for (let sy = 0; sy < py; sy++) {
    for (let sz = 0; sz < pz; sz++) {
      const rowBase = (sy * pz + sz) * px;
      for (let sx = 0; sx < px; sx++) {
        const idx = rowBase + sx;
        const c = tmpA[idx];
        const d = sy > 0 ? tmpA[idx - yStride] : 0;
        const u = sy + 1 < py ? tmpA[idx + yStride] : 0;
        field[idx] = c * 0.7 + (d + u) * 0.15;
      }
    }
  }

  // Z pass (write back into tmpA, then treat tmpA as final scalar field)
  for (let sy = 0; sy < py; sy++) {
    for (let sz = 0; sz < pz; sz++) {
      const rowBase = (sy * pz + sz) * px;
      for (let sx = 0; sx < px; sx++) {
        const idx = rowBase + sx;
        const c = field[idx];
        const b = sz > 0 ? field[idx - px] : 0;
        const f = sz + 1 < pz ? field[idx + px] : 0;
        tmpA[idx] = c * 0.7 + (b + f) * 0.15;
      }
    }
  }

  const scalar = tmpA;
  const ISO = 0.36;

  // Dual cells span (cx, cy, cz) in [0..nx] x [0..ny] x [0..nz]
  const cNx = nx + 1;
  const cNy = ny + 1;
  const cNz = nz + 1;
  const cellVertId = new Int32Array(cNx * cNy * cNz);
  cellVertId.fill(-1);
  const cIdx = (cx: number, cy: number, cz: number) =>
    (cy * cNz + cz) * cNx + cx;

  // Vertex grid coordinates (in continuous voxel space where voxel (x,y,z) is [x..x+1])
  const vGridX: number[] = [];
  const vGridY: number[] = [];
  const vGridZ: number[] = [];
  const vPin: number[] = [];
  const vGroundLocked: number[] = [];

  const cornerVals = new Float32Array(8);

  for (let cy = 0; cy < cNy; cy++) {
    for (let cz = 0; cz < cNz; cz++) {
      for (let cx = 0; cx < cNx; cx++) {
        let mask = 0;
        for (let i = 0; i < 8; i++) {
          const dx = i & 1;
          const dy = (i >> 1) & 1;
          const dz = (i >> 2) & 1;
          const val = scalar[fIdx(cx + dx, cy + dy, cz + dz)];
          cornerVals[i] = val;
          if (val >= ISO) mask |= 1 << i;
        }
        if (mask === 0 || mask === 255) continue;

        let sumX = 0;
        let sumY = 0;
        let sumZ = 0;
        let crossings = 0;

        for (let e = 0; e < 12; e++) {
          const [a, b] = CUBE_EDGES[e];
          const va = cornerVals[a];
          const vb = cornerVals[b];
          if ((va >= ISO) === (vb >= ISO)) continue;

          const denom = vb - va;
          const t =
            Math.abs(denom) > 1e-6
              ? Math.max(0.05, Math.min(0.95, (ISO - va) / denom))
              : 0.5;
          const ax = a & 1,
            ay = (a >> 1) & 1,
            az = (a >> 2) & 1;
          const bx = b & 1,
            by = (b >> 1) & 1,
            bz = (b >> 2) & 1;

          sumX += ax + (bx - ax) * t;
          sumY += ay + (by - ay) * t;
          sumZ += az + (bz - az) * t;
          crossings++;
        }

        if (crossings === 0) continue;

        const invC = 1 / crossings;
        // Dual cell (cx, cy, cz) sits between voxel centers (cx-0.5) and (cx+0.5)
        const gx = cx - 0.5 + sumX * invC;
        let gy = cy - 0.5 + sumY * invC;
        const gz = cz - 0.5 + sumZ * invC;

        // Keep grounded feet/props flush on y = 0 (never bulge below the floor)
        let groundLocked = 0;
        if (cy === 0 && gy < 0.02) {
          gy = 0;
          groundLocked = 1;
        }

        // Pin bone/horn/claw vertices slightly so pointed anatomy stays sharp
        let pin = 1.0;
        for (let i = 0; i < 8; i++) {
          const tx = cx + (i & 1) - 1;
          const ty = cy + ((i >> 1) & 1) - 1;
          const tz = cz + ((i >> 2) & 1) - 1;
          const tok = grid.get(tx, ty, tz);
          if (tok === VoxelToken.BONE) {
            pin = Math.min(pin, 0.24);
          } else if (tok === VoxelToken.HIGHLIGHT || tok === VoxelToken.EYE) {
            pin = Math.min(pin, 0.48);
          }
        }

        const vid = vGridX.length;
        cellVertId[cIdx(cx, cy, cz)] = vid;
        vGridX.push(gx);
        vGridY.push(gy);
        vGridZ.push(gz);
        vPin.push(pin);
        vGroundLocked.push(groundLocked);
      }
    }
  }

  const numVerts = vGridX.length;
  const quadA: number[] = [];
  const quadB: number[] = [];
  const quadC: number[] = [];
  const quadD: number[] = [];

  const pushQuad = (a: number, b: number, c: number, d: number) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    quadA.push(a);
    quadB.push(b);
    quadC.push(c);
    quadD.push(d);
  };

  // Emit manifold quads for every sign-changing lattice edge
  // 1. X-axis edges: (sx, sy, sz) -> (sx + 1, sy, sz)
  for (let sy = 1; sy <= ny; sy++) {
    for (let sz = 1; sz <= nz; sz++) {
      for (let sx = 0; sx <= nx; sx++) {
        const s0 = scalar[fIdx(sx, sy, sz)] >= ISO;
        const s1 = scalar[fIdx(sx + 1, sy, sz)] >= ISO;
        if (s0 === s1) continue;
        const a = cellVertId[cIdx(sx, sy - 1, sz - 1)];
        const b = cellVertId[cIdx(sx, sy, sz - 1)];
        const c = cellVertId[cIdx(sx, sy, sz)];
        const d = cellVertId[cIdx(sx, sy - 1, sz)];
        if (s0) pushQuad(a, b, c, d);
        else pushQuad(a, d, c, b);
      }
    }
  }

  // 2. Y-axis edges: (sx, sy, sz) -> (sx, sy + 1, sz)
  for (let sy = 0; sy <= ny; sy++) {
    for (let sz = 1; sz <= nz; sz++) {
      for (let sx = 1; sx <= nx; sx++) {
        const s0 = scalar[fIdx(sx, sy, sz)] >= ISO;
        const s1 = scalar[fIdx(sx, sy + 1, sz)] >= ISO;
        if (s0 === s1) continue;
        const a = cellVertId[cIdx(sx - 1, sy, sz - 1)];
        const b = cellVertId[cIdx(sx - 1, sy, sz)];
        const c = cellVertId[cIdx(sx, sy, sz)];
        const d = cellVertId[cIdx(sx, sy, sz - 1)];
        if (s0) pushQuad(a, b, c, d);
        else pushQuad(a, d, c, b);
      }
    }
  }

  // 3. Z-axis edges: (sx, sy, sz) -> (sx, sy, sz + 1)
  for (let sy = 1; sy <= ny; sy++) {
    for (let sz = 0; sz <= nz; sz++) {
      for (let sx = 1; sx <= nx; sx++) {
        const s0 = scalar[fIdx(sx, sy, sz)] >= ISO;
        const s1 = scalar[fIdx(sx, sy, sz + 1)] >= ISO;
        if (s0 === s1) continue;
        const a = cellVertId[cIdx(sx - 1, sy - 1, sz)];
        const b = cellVertId[cIdx(sx, sy - 1, sz)];
        const c = cellVertId[cIdx(sx, sy, sz)];
        const d = cellVertId[cIdx(sx - 1, sy, sz)];
        if (s0) pushQuad(a, b, c, d);
        else pushQuad(a, d, c, b);
      }
    }
  }

  // Build adjacency for volume-preserving Taubin smoothing & curvature measurement
  const neighbors: number[][] = Array.from({ length: numVerts }, () => []);
  const addNbr = (u: number, v: number) => {
    const list = neighbors[u];
    for (let i = 0; i < list.length; i++) {
      if (list[i] === v) return;
    }
    list.push(v);
  };

  const numQuads = quadA.length;
  for (let q = 0; q < numQuads; q++) {
    const a = quadA[q],
      b = quadB[q],
      c = quadC[q],
      d = quadD[q];
    addNbr(a, b);
    addNbr(b, a);
    addNbr(b, c);
    addNbr(c, b);
    addNbr(c, d);
    addNbr(d, c);
    addNbr(d, a);
    addNbr(a, d);
  }

  // Volume-preserving Taubin smoothing (driven by ops.taubinSmooth, default ~0.68 for silky skin)
  const smoothAmt = Math.max(0, Math.min(1, ops.taubinSmooth));
  const yLock = Math.max(0, Math.min(1, ops.terraceLock));
  const ySmoothFactor = Math.max(0.2, 1 - yLock * 0.72);
  if (smoothAmt > 0.02 && numVerts > 0) {
    const iters = smoothAmt > 0.7 ? 4 : smoothAmt > 0.35 ? 3 : 2;
    const lambda = 0.44 * Math.min(1, 0.35 + smoothAmt * 0.65);
    const mu = -0.47 * Math.min(1, 0.35 + smoothAmt * 0.65);
    const tmpX = new Float32Array(numVerts);
    const tmpY = new Float32Array(numVerts);
    const tmpZ = new Float32Array(numVerts);

    const stepTaubin = (factor: number) => {
      for (let vi = 0; vi < numVerts; vi++) {
        const nbrs = neighbors[vi];
        const deg = nbrs.length;
        if (deg === 0) {
          tmpX[vi] = vGridX[vi];
          tmpY[vi] = vGridY[vi];
          tmpZ[vi] = vGridZ[vi];
          continue;
        }
        let sx = 0,
          sy = 0,
          sz = 0;
        for (let i = 0; i < deg; i++) {
          const n = nbrs[i];
          sx += vGridX[n];
          sy += vGridY[n];
          sz += vGridZ[n];
        }
        const invD = 1 / deg;
        const w = factor * vPin[vi];
        const wy = vGroundLocked[vi] ? 0 : w * ySmoothFactor;
        tmpX[vi] = vGridX[vi] + (sx * invD - vGridX[vi]) * w;
        tmpY[vi] = vGridY[vi] + (sy * invD - vGridY[vi]) * wy;
        tmpZ[vi] = vGridZ[vi] + (sz * invD - vGridZ[vi]) * w;
      }
      for (let vi = 0; vi < numVerts; vi++) {
        vGridX[vi] = tmpX[vi];
        vGridY[vi] = tmpY[vi];
        vGridZ[vi] = tmpZ[vi];
      }
    };

    for (let it = 0; it < iters; it++) {
      stepTaubin(lambda);
      stepTaubin(mu);
    }
  }

  // Convert smoothed grid coordinates to world-space local positions
  const rawPositions = new Array<number>(numVerts * 3);
  for (let vi = 0; vi < numVerts; vi++) {
    rawPositions[vi * 3] = (vGridX[vi] - pivotX - 0.5) * vx;
    rawPositions[vi * 3 + 1] = (vGridY[vi] - pivotY) * vy;
    rawPositions[vi * 3 + 2] = (vGridZ[vi] - pivotZ - 0.5) * vx;
  }

  // Compute smooth area-weighted vertex normals & triangulate quads along shorter diagonal
  const accNX = new Float32Array(numVerts);
  const accNY = new Float32Array(numVerts);
  const accNZ = new Float32Array(numVerts);
  const rawIndices: number[] = [];

  for (let q = 0; q < numQuads; q++) {
    const a = quadA[q],
      b = quadB[q],
      c = quadC[q],
      d = quadD[q];
    const ax = rawPositions[a * 3],
      ay = rawPositions[a * 3 + 1],
      az = rawPositions[a * 3 + 2];
    const bx = rawPositions[b * 3],
      by = rawPositions[b * 3 + 1],
      bz = rawPositions[b * 3 + 2];
    const cx = rawPositions[c * 3],
      cy = rawPositions[c * 3 + 1],
      cz = rawPositions[c * 3 + 2];
    const dx = rawPositions[d * 3],
      dy = rawPositions[d * 3 + 1],
      dz = rawPositions[d * 3 + 2];

    const e1x = cx - ax,
      e1y = cy - ay,
      e1z = cz - az;
    const e2x = dx - bx,
      e2y = dy - by,
      e2z = dz - bz;
    const fnx = e1y * e2z - e1z * e2y;
    const fny = e1z * e2x - e1x * e2z;
    const fnz = e1x * e2y - e1y * e2x;

    accNX[a] += fnx;
    accNY[a] += fny;
    accNZ[a] += fnz;
    accNX[b] += fnx;
    accNY[b] += fny;
    accNZ[b] += fnz;
    accNX[c] += fnx;
    accNY[c] += fny;
    accNZ[c] += fnz;
    accNX[d] += fnx;
    accNY[d] += fny;
    accNZ[d] += fnz;

    // Split quad across shorter diagonal for optimal organic triangle quality
    const dAC = e1x * e1x + e1y * e1y + e1z * e1z;
    const dBD = e2x * e2x + e2y * e2y + e2z * e2z;
    if (dAC <= dBD) {
      rawIndices.push(a, b, c, a, c, d);
    } else {
      rawIndices.push(b, c, d, b, d, a);
    }
  }

  const rawNormals = new Array<number>(numVerts * 3);
  const rawUvs = new Array<number>(numVerts * 2);

  // Sample smoothed density field with trilinear interpolation for volumetric 3D AO
  const sampleScalar = (gx: number, gy: number, gz: number): number => {
    const sx = gx + 0.5;
    const sy = gy + 0.5;
    const sz = gz + 0.5;
    const x0 = Math.floor(sx);
    const y0 = Math.floor(sy);
    const z0 = Math.floor(sz);
    if (
      x0 < 0 ||
      x0 >= px - 1 ||
      y0 < 0 ||
      y0 >= py - 1 ||
      z0 < 0 ||
      z0 >= pz - 1
    ) {
      return 0;
    }
    const fx = sx - x0;
    const fy = sy - y0;
    const fz = sz - z0;
    const c000 = scalar[fIdx(x0, y0, z0)];
    const c100 = scalar[fIdx(x0 + 1, y0, z0)];
    const c010 = scalar[fIdx(x0, y0 + 1, z0)];
    const c110 = scalar[fIdx(x0 + 1, y0 + 1, z0)];
    const c001 = scalar[fIdx(x0, y0, z0 + 1)];
    const c101 = scalar[fIdx(x0 + 1, y0, z0 + 1)];
    const c011 = scalar[fIdx(x0, y0 + 1, z0 + 1)];
    const c111 = scalar[fIdx(x0 + 1, y0 + 1, z0 + 1)];
    const c00 = c000 + (c100 - c000) * fx;
    const c10 = c010 + (c110 - c010) * fx;
    const c01 = c001 + (c101 - c001) * fx;
    const c11 = c011 + (c111 - c011) * fx;
    const c0 = c00 + (c10 - c00) * fy;
    const c1 = c01 + (c11 - c01) * fy;
    return c0 + (c1 - c0) * fz;
  };

  // Map each smooth skin vertex directly to its source 3D voxel cube (plus secondary
  // neighbor for silky color transitions between body patterns, while keeping BONE sharp)
  const faces: FaceMeta[] = new Array(numVerts);
  const primaryFace = new Int32Array(numVerts);
  const secondaryFace = new Int32Array(numVerts);
  const cornerAo = new Float32Array(numVerts);
  const bevelLift = new Float32Array(numVerts);

  let aoSum = 0;
  let curvSum = 0;

  for (let vi = 0; vi < numVerts; vi++) {
    let nxV = accNX[vi];
    let nyV = accNY[vi];
    let nzV = accNZ[vi];
    const len = Math.hypot(nxV, nyV, nzV);
    if (len > 1e-6) {
      const invL = 1 / len;
      nxV *= invL;
      nyV *= invL;
      nzV *= invL;
    } else {
      nxV = 0;
      nyV = 1;
      nzV = 0;
    }

    rawNormals[vi * 3] = nxV;
    rawNormals[vi * 3 + 1] = nyV;
    rawNormals[vi * 3 + 2] = nzV;

    // Fallback box-projected UVs (actual skin detail uses object-space triplanar shader)
    const gx = vGridX[vi];
    const gy = vGridY[vi];
    const gz = vGridZ[vi];
    const ax = Math.abs(nxV);
    const ay = Math.abs(nyV);
    const az = Math.abs(nzV);
    if (ay >= ax && ay >= az) {
      rawUvs[vi * 2] = (gx / Math.max(1, nx)) % 1;
      rawUvs[vi * 2 + 1] = (gz / Math.max(1, nz)) % 1;
    } else if (ax >= az) {
      rawUvs[vi * 2] = (gz / Math.max(1, nz)) % 1;
      rawUvs[vi * 2 + 1] = (gy / Math.max(1, ny)) % 1;
    } else {
      rawUvs[vi * 2] = (gx / Math.max(1, nx)) % 1;
      rawUvs[vi * 2 + 1] = (gy / Math.max(1, ny)) % 1;
    }

    // Step slightly inward from the smooth skin surface to find the owning voxel cube
    const probeX = gx - nxV * 0.42;
    const probeY = gy - nyV * 0.42;
    const probeZ = gz - nzV * 0.42;
    const cx0 = Math.max(0, Math.min(nx - 1, Math.floor(probeX)));
    const cy0 = Math.max(0, Math.min(ny - 1, Math.floor(probeY)));
    const cz0 = Math.max(0, Math.min(nz - 1, Math.floor(probeZ)));

    let bestX = cx0;
    let bestY = cy0;
    let bestZ = cz0;
    let bestTok = grid.get(cx0, cy0, cz0);

    if (bestTok === VoxelToken.EMPTY || bestTok === VoxelToken.EYE) {
      let bestDist2 = Infinity;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dz = -1; dz <= 1; dz++) {
          for (let dx = -1; dx <= 1; dx++) {
            const tx = cx0 + dx;
            const ty = cy0 + dy;
            const tz = cz0 + dz;
            const tok = grid.get(tx, ty, tz);
            if (tok === VoxelToken.EMPTY || tok === VoxelToken.EYE) continue;
            const d2 =
              (tx + 0.5 - probeX) * (tx + 0.5 - probeX) +
              (ty + 0.5 - probeY) * (ty + 0.5 - probeY) +
              (tz + 0.5 - probeZ) * (tz + 0.5 - probeZ);
            if (d2 < bestDist2) {
              bestDist2 = d2;
              bestX = tx;
              bestY = ty;
              bestZ = tz;
              bestTok = tok;
            }
          }
        }
      }
      if (bestTok === VoxelToken.EMPTY || bestTok === VoxelToken.EYE) {
        bestTok = VoxelToken.PRIMARY;
      }
    }

    // Compute volumetric 3D Ambient Occlusion by probing outward hemisphere in scalar field
    const upX = Math.abs(nyV) < 0.9 ? 0 : 1;
    const upY = Math.abs(nyV) < 0.9 ? 1 : 0;
    const upZ = 0;
    let t1x = nyV * upZ - nzV * upY;
    let t1y = nzV * upX - nxV * upZ;
    let t1z = nxV * upY - nyV * upX;
    const t1Len = Math.hypot(t1x, t1y, t1z) || 1;
    t1x /= t1Len;
    t1y /= t1Len;
    t1z /= t1Len;
    const t2x = nyV * t1z - nzV * t1y;
    const t2y = nzV * t1x - nxV * t1z;
    const t2z = nxV * t1y - nyV * t1x;

    let occSum = 0;
    occSum += sampleScalar(gx + nxV * 1.15, gy + nyV * 1.15, gz + nzV * 1.15) * 1.15;
    occSum += sampleScalar(gx + nxV * 2.15, gy + nyV * 2.15, gz + nzV * 2.15) * 0.7;
    occSum +=
      sampleScalar(
        gx + (nxV * 0.95 + t1x * 0.95),
        gy + (nyV * 0.95 + t1y * 0.95),
        gz + (nzV * 0.95 + t1z * 0.95),
      ) * 0.65;
    occSum +=
      sampleScalar(
        gx + (nxV * 0.95 - t1x * 0.95),
        gy + (nyV * 0.95 - t1y * 0.95),
        gz + (nzV * 0.95 - t1z * 0.95),
      ) * 0.65;
    occSum +=
      sampleScalar(
        gx + (nxV * 0.95 + t2x * 0.95),
        gy + (nyV * 0.95 + t2y * 0.95),
        gz + (nzV * 0.95 + t2z * 0.95),
      ) * 0.65;
    occSum +=
      sampleScalar(
        gx + (nxV * 0.95 - t2x * 0.95),
        gy + (nyV * 0.95 - t2y * 0.95),
        gz + (nzV * 0.95 - t2z * 0.95),
      ) * 0.65;

    const ao = Math.max(0.32, Math.min(1.0, 1.0 - occSum * 0.27));

    // Compute smooth surface curvature (positive on convex crests/ridges/brows)
    const nbrs = neighbors[vi];
    let curvature = 0;
    if (nbrs.length > 0) {
      let mx = 0,
        my = 0,
        mz = 0;
      for (let i = 0; i < nbrs.length; i++) {
        const n = nbrs[i];
        mx += vGridX[n];
        my += vGridY[n];
        mz += vGridZ[n];
      }
      const invD = 1 / nbrs.length;
      const lapDot =
        (gx - mx * invD) * nxV +
        (gy - my * invD) * nyV +
        (gz - mz * invD) * nzV;
      curvature = Math.max(0, Math.min(1, lapDot * 2.6));
    }

    const upMask = Math.max(0, Math.min(1, nyV * 0.62 + 0.38));
    aoSum += ao;
    curvSum += curvature;

    faces[vi] = {
      x: bestX,
      y: bestY,
      z: bestZ,
      token: bestTok,
      dirIdx: normalToDirIdx(nxV, nyV, nzV),
      ao,
      curvature,
      upMask,
    };
    primaryFace[vi] = vi;
    secondaryFace[vi] = -1;
    cornerAo[vi] = ao;
    bevelLift[vi] = curvature > 0.32 && ao > 0.72 ? curvature * 0.045 : 0;
  }

  // Smooth vertex-color neighbor blending across organic skin seams (preserving sharp BONE/DARK)
  for (let vi = 0; vi < numVerts; vi++) {
    const f = faces[vi];
    if (f.token === VoxelToken.BONE || f.token === VoxelToken.DARK) continue;
    const nbrs = neighbors[vi];
    for (let i = 0; i < nbrs.length; i++) {
      const n = nbrs[i];
      const nf = faces[n];
      if (
        nf.token !== f.token &&
        nf.token !== VoxelToken.BONE &&
        nf.token !== VoxelToken.DARK
      ) {
        secondaryFace[vi] = n;
        break;
      }
    }
  }

  const indexCount = rawIndices.length;
  const { buffer: qPos, extent: quantExtent } =
    quantizePositionsInt16(rawPositions);

  const qNorm = new Int8Array(rawNormals.length);
  for (let i = 0; i < rawNormals.length; i++) {
    qNorm[i] = Math.max(-127, Math.min(127, Math.round(rawNormals[i] * 127)));
  }

  const qUv = new Uint16Array(rawUvs.length);
  for (let i = 0; i < rawUvs.length; i++) {
    qUv[i] = Math.max(0, Math.min(65535, Math.round(rawUvs[i] * 65535)));
  }

  const indexArray =
    numVerts <= 65535
      ? new Uint16Array(rawIndices)
      : new Uint32Array(rawIndices);

  const baseGeo = new THREE.BufferGeometry();
  baseGeo.setAttribute('position', new THREE.BufferAttribute(qPos, 3, true));
  baseGeo.setAttribute('normal', new THREE.BufferAttribute(qNorm, 3, true));
  baseGeo.setAttribute('uv', new THREE.BufferAttribute(qUv, 2, true));
  baseGeo.setIndex(new THREE.BufferAttribute(indexArray, 1));
  baseGeo.computeBoundingBox();
  baseGeo.computeBoundingSphere();

  let eyeGeo: THREE.BufferGeometry | null = null;
  let eyeQuantExtent = 1;
  let eyeUncompressed = 0;
  let eyeCompressed = 0;

  if (eyeRawPositions.length > 0) {
    const qEye = quantizePositionsInt16(eyeRawPositions);
    eyeQuantExtent = qEye.extent;
    const eyeNorm = new Int8Array(eyeRawNormals.length);
    for (let i = 0; i < eyeRawNormals.length; i++) {
      eyeNorm[i] = Math.max(
        -127,
        Math.min(127, Math.round(eyeRawNormals[i] * 127)),
      );
    }
    const eyeIdx = new Uint16Array(eyeRawIndices);
    eyeGeo = new THREE.BufferGeometry();
    eyeGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(qEye.buffer, 3, true),
    );
    eyeGeo.setAttribute('normal', new THREE.BufferAttribute(eyeNorm, 3, true));
    eyeGeo.setIndex(new THREE.BufferAttribute(eyeIdx, 1));
    eyeGeo.computeBoundingBox();
    eyeGeo.computeBoundingSphere();

    const eyeVerts = eyeRawPositions.length / 3;
    eyeUncompressed = eyeVerts * 24 + eyeIdx.length * 4;
    eyeCompressed =
      qEye.buffer.byteLength + eyeNorm.byteLength + eyeIdx.byteLength;
  }

  const uncompressedBytes = numVerts * 44 + indexCount * 4 + eyeUncompressed;
  const compressedBaseBytes =
    qPos.byteLength +
    qNorm.byteLength +
    qUv.byteLength +
    numVerts * 3 +
    indexArray.byteLength +
    eyeCompressed;

  const safeFaces = Math.max(1, faces.length);
  return {
    baseGeo,
    eyeGeo,
    quantExtent,
    eyeQuantExtent,
    vertexCount: numVerts + eyeRawPositions.length / 3,
    triangleCount: Math.floor((indexCount + eyeRawIndices.length) / 3),
    uncompressedBytes,
    compressedBaseBytes,
    faces,
    vertexBindings: {
      primaryFace,
      secondaryFace,
      cornerAo,
      bevelLift,
    },
    bevelFaceCount: 0,
    isSmoothSkin: true,
    nx,
    ny,
    nz,
    voxelCount,
    vdmPlates: grid.vdmPlatesStamped,
    slashScars: grid.slashCarvesApplied,
    subtractedVoxels: grid.subtractedVoxels,
    avgAo: aoSum / safeFaces,
    avgCurvature: curvSum / safeFaces,
    worldExtentX: nx * vx,
    worldExtentY: ny * vy,
    worldExtentZ: nz * vx,
  };
}
