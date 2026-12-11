import * as THREE from 'three';
import type { GeometryCompressionMetrics } from '../types';
import { SliceGrid, VoxelToken } from './sliceGrid';
import {
  DEFAULT_VOXEL_OPERATORS,
  TILE_COLS,
  TILE_PX,
  TILE_ROWS,
  type VoxelOperatorOptions,
} from './materials';
import { compileSmoothVoxelSkin } from './surfaceNets';

export interface FaceMeta {
  x: number;
  y: number;
  z: number;
  token: number;
  dirIdx: number;
  /** Average baked 3D Ambient Occlusion cavity factor (0.28 deep crease .. 1.0 open) */
  ao: number;
  /** Baked 3D Curvature / Edge protrusion factor (0 flat .. 1 sharp crest) */
  curvature: number;
  /** Upward slope catch mask for dust/ash/moss (0..1) */
  upMask: number;
}

export interface VertexColorBindings {
  primaryFace: Int32Array;
  secondaryFace: Int32Array;
  cornerAo: Float32Array;
  bevelLift: Float32Array;
}

export interface CompiledSpritePart {
  baseGeo: THREE.BufferGeometry;
  eyeGeo: THREE.BufferGeometry | null;
  quantExtent: number;
  eyeQuantExtent: number;
  vertexCount: number;
  triangleCount: number;
  uncompressedBytes: number;
  compressedBaseBytes: number;
  faces: FaceMeta[];
  vertexBindings: VertexColorBindings;
  bevelFaceCount: number;
  isSmoothSkin?: boolean;
  nx: number;
  ny: number;
  nz: number;
  voxelCount: number;
  vdmPlates: number;
  slashScars: number;
  subtractedVoxels: number;
  avgAo: number;
  avgCurvature: number;
  worldExtentX: number;
  worldExtentY: number;
  worldExtentZ: number;
}

const MAX_COMPILED_PART_CACHE = 260;
const compiledPartCache = new Map<string, CompiledSpritePart>();

interface FaceDef {
  nx: number;
  ny: number;
  nz: number;
  isSideWall: boolean;
  corners: [
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
  ];
  edgeNeighbors: [
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
  ];
}

const FACE_DEFS: FaceDef[] = [
  {
    nx: 0,
    ny: 1,
    nz: 0,
    isSideWall: false,
    corners: [
      [0, 1, 1],
      [1, 1, 1],
      [1, 1, 0],
      [0, 1, 0],
    ],
    edgeNeighbors: [
      [0, 0, -1],
      [1, 0, 0],
      [0, 0, 1],
      [-1, 0, 0],
    ],
  },
  {
    nx: 0,
    ny: -1,
    nz: 0,
    isSideWall: false,
    corners: [
      [0, 0, 0],
      [1, 0, 0],
      [1, 0, 1],
      [0, 0, 1],
    ],
    edgeNeighbors: [
      [0, 0, 1],
      [1, 0, 0],
      [0, 0, -1],
      [-1, 0, 0],
    ],
  },
  {
    nx: 1,
    ny: 0,
    nz: 0,
    isSideWall: true,
    corners: [
      [1, 0, 1],
      [1, 0, 0],
      [1, 1, 0],
      [1, 1, 1],
    ],
    edgeNeighbors: [
      [0, 1, 0],
      [0, 0, -1],
      [0, -1, 0],
      [0, 0, 1],
    ],
  },
  {
    nx: -1,
    ny: 0,
    nz: 0,
    isSideWall: true,
    corners: [
      [0, 0, 0],
      [0, 0, 1],
      [0, 1, 1],
      [0, 1, 0],
    ],
    edgeNeighbors: [
      [0, 1, 0],
      [0, 0, 1],
      [0, -1, 0],
      [0, 0, -1],
    ],
  },
  {
    nx: 0,
    ny: 0,
    nz: 1,
    isSideWall: true,
    corners: [
      [0, 0, 1],
      [1, 0, 1],
      [1, 1, 1],
      [0, 1, 1],
    ],
    edgeNeighbors: [
      [0, 1, 0],
      [1, 0, 0],
      [0, -1, 0],
      [-1, 0, 0],
    ],
  },
  {
    nx: 0,
    ny: 0,
    nz: -1,
    isSideWall: true,
    corners: [
      [1, 0, 0],
      [0, 0, 0],
      [0, 1, 0],
      [1, 1, 0],
    ],
    edgeNeighbors: [
      [0, 1, 0],
      [-1, 0, 0],
      [0, -1, 0],
      [1, 0, 0],
    ],
  },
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
    out[i] = Math.max(-32767, Math.min(32767, Math.round(rawPositions[i] * inv)));
  }
  return { buffer: out, extent: maxAbs };
}

interface RawQuadRecord {
  faceIdx: number;
  vIds: [number, number, number, number];
  cornerAo: [number, number, number, number];
  uvs: [number, number, number, number, number, number, number, number];
  curvature: number;
  isSideWall: boolean;
}

interface HalfEdgeInfo {
  qA: number;
  kAu: number;
  kAv: number;
  qB: number;
  kBu: number;
  kBv: number;
  count: number;
}

function edgeKeyPair(a: number, b: number): number {
  const lo = a < b ? a : b;
  const hi = a < b ? b : a;
  return lo * 131072 + hi;
}

function computeCornerAo(
  grid: SliceGrid,
  x: number,
  y: number,
  z: number,
  def: FaceDef,
  corner: [number, number, number],
): number {
  const fx = x + def.nx;
  const fy = y + def.ny;
  const fz = z + def.nz;

  let t1x = 0;
  let t1y = 0;
  let t1z = 0;
  let t2x = 0;
  let t2y = 0;
  let t2z = 0;

  if (def.nx !== 0) {
    t1y = corner[1] === 1 ? 1 : -1;
    t2z = corner[2] === 1 ? 1 : -1;
  } else if (def.ny !== 0) {
    t1x = corner[0] === 1 ? 1 : -1;
    t2z = corner[2] === 1 ? 1 : -1;
  } else {
    t1x = corner[0] === 1 ? 1 : -1;
    t2y = corner[1] === 1 ? 1 : -1;
  }

  const s1 =
    grid.get(fx + t1x, fy + t1y, fz + t1z) !== VoxelToken.EMPTY ? 1 : 0;
  const s2 =
    grid.get(fx + t2x, fy + t2y, fz + t2z) !== VoxelToken.EMPTY ? 1 : 0;
  const cn =
    grid.get(fx + t1x + t2x, fy + t1y + t2y, fz + t1z + t2z) !==
    VoxelToken.EMPTY
      ? 1
      : 0;

  let occ = s1 && s2 ? 3 : s1 + s2 + cn;
  if (
    occ < 3 &&
    grid.get(
      fx + def.nx + t1x + t2x,
      fy + def.ny + t1y + t2y,
      fz + def.nz + t1z + t2z,
    ) !== VoxelToken.EMPTY
  ) {
    occ += 0.35;
  }
  return Math.max(0.28, Math.min(1.0, 1.0 - occ * 0.205));
}

function compileGrid(
  rawGrid: SliceGrid,
  ops: VoxelOperatorOptions = DEFAULT_VOXEL_OPERATORS,
): CompiledSpritePart {
  if (ops.surfaceMode === 'smooth_skin') {
    return compileSmoothVoxelSkin(rawGrid, ops);
  }
  const grid = rawGrid.toCubicVoxelGrid();
  const faces: FaceMeta[] = [];
  const quads: RawQuadRecord[] = [];

  const eyeRawPositions: number[] = [];
  const eyeRawNormals: number[] = [];
  const eyeRawIndices: number[] = [];

  const texW = TILE_COLS * TILE_PX;
  const texH = TILE_ROWS * TILE_PX;
  const epsU = 0.08 / texW;
  const epsV = 0.08 / texH;

  const bevelU = (0.5 * TILE_PX) / texW;
  const bevelVTop = 1 - (0.5 * TILE_PX) / texH;
  const bevelVSide = 1 - (1.5 * TILE_PX) / texH;

  const { nx, ny, nz, vx, vy, pivotX, pivotY, pivotZ } = grid;
  const strideX = nx + 1;
  const strideZ = nz + 1;
  const gridVertLookup = new Int32Array(strideX * (ny + 1) * strideZ);
  gridVertLookup.fill(-1);

  const vPosX: number[] = [];
  const vPosY: number[] = [];
  const vPosZ: number[] = [];
  const vPin: number[] = [];
  const vGroundLocked: number[] = [];

  const getOrCreateGridVertex = (
    gx: number,
    gy: number,
    gz: number,
    token: number,
  ): number => {
    const flatIdx = (gy * strideZ + gz) * strideX + gx;
    let vid = gridVertLookup[flatIdx];
    const tokenPin =
      token === VoxelToken.BONE || token === VoxelToken.HIGHLIGHT ? 0.32 : 1.0;
    if (vid === -1) {
      vid = vPosX.length;
      gridVertLookup[flatIdx] = vid;
      vPosX.push((gx - pivotX - 0.5) * vx);
      vPosY.push((gy - pivotY) * vy);
      vPosZ.push((gz - pivotZ - 0.5) * vx);
      vPin.push(tokenPin);
      vGroundLocked.push(gy === 0 && pivotY === 0 ? 1 : 0);
    } else if (tokenPin < vPin[vid]) {
      vPin[vid] = tokenPin;
    }
    return vid;
  };

  let voxelCount = 0;
  let aoSum = 0;
  let curvSum = 0;

  for (let y = 0; y < ny; y++) {
    for (let z = 0; z < nz; z++) {
      for (let x = 0; x < nx; x++) {
        const token = grid.get(x, y, z);
        if (token === VoxelToken.EMPTY) continue;
        voxelCount++;

        const isEye = token === VoxelToken.EYE;
        const bx = (x - pivotX - 0.5) * vx;
        const by = (y - pivotY) * vy;
        const bz = (z - pivotZ - 0.5) * vx;

        for (let d = 0; d < 6; d++) {
          const def = FACE_DEFS[d];
          const adj = grid.get(x + def.nx, y + def.ny, z + def.nz);
          if (adj !== VoxelToken.EMPTY) continue;

          if (isEye) {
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
            continue;
          }

          let mask = 0;
          let openEdges = 0;
          let occluders = 0;
          const fx = x + def.nx;
          const fy = y + def.ny;
          const fz = z + def.nz;

          for (let e = 0; e < 4; e++) {
            const [ex, ey, ez] = def.edgeNeighbors[e];
            if (grid.get(x + ex, y + ey, z + ez) === VoxelToken.EMPTY) {
              mask |= 1 << e;
              openEdges++;
            }
            if (grid.get(fx + ex, fy + ey, fz + ez) !== VoxelToken.EMPTY) {
              occluders++;
            }
          }

          const ao0 = computeCornerAo(grid, x, y, z, def, def.corners[0]);
          const ao1 = computeCornerAo(grid, x, y, z, def, def.corners[1]);
          const ao2 = computeCornerAo(grid, x, y, z, def, def.corners[2]);
          const ao3 = computeCornerAo(grid, x, y, z, def, def.corners[3]);
          const ao = (ao0 + ao1 + ao2 + ao3) * 0.25;

          const curvature = Math.max(
            0,
            Math.min(1, openEdges * 0.27 - occluders * 0.09),
          );
          const upMask = def.ny > 0 ? 1.0 : def.ny === 0 ? 0.34 : 0.0;
          aoSum += ao;
          curvSum += curvature;

          const row = def.isSideWall ? 1 : 0;
          const u0 = (mask * TILE_PX) / texW + epsU;
          const u1 = ((mask + 1) * TILE_PX) / texW - epsU;
          const vTop = 1 - (row * TILE_PX) / texH - epsV;
          const vBot = 1 - ((row + 1) * TILE_PX) / texH + epsV;

          const v0 = getOrCreateGridVertex(
            x + def.corners[0][0],
            y + def.corners[0][1],
            z + def.corners[0][2],
            token,
          );
          const v1 = getOrCreateGridVertex(
            x + def.corners[1][0],
            y + def.corners[1][1],
            z + def.corners[1][2],
            token,
          );
          const v2 = getOrCreateGridVertex(
            x + def.corners[2][0],
            y + def.corners[2][1],
            z + def.corners[2][2],
            token,
          );
          const v3 = getOrCreateGridVertex(
            x + def.corners[3][0],
            y + def.corners[3][1],
            z + def.corners[3][2],
            token,
          );

          const faceIdx = faces.length;
          faces.push({ x, y, z, token, dirIdx: d, ao, curvature, upMask });
          quads.push({
            faceIdx,
            vIds: [v0, v1, v2, v3],
            cornerAo: [ao0, ao1, ao2, ao3],
            uvs: [u0, vBot, u1, vBot, u1, vTop, u0, vTop],
            curvature,
            isSideWall: def.isSideWall,
          });
        }
      }
    }
  }

  const numGridVerts = vPosX.length;
  const numQuads = quads.length;

  const taubinAmt = Math.max(0, Math.min(1, ops.taubinSmooth));
  const terraceLock = Math.max(0, Math.min(1, ops.terraceLock));
  const bevelAmt = Math.max(0, Math.min(1, ops.bevelAmount));
  const smoothNormAmt = Math.max(0, Math.min(1, ops.smoothNormals));
  const bevelFrac = bevelAmt > 0.01 ? 0.04 + bevelAmt * 0.145 : 0;
  const isPureCubicVoxel =
    taubinAmt <= 0.01 && bevelFrac <= 0 && smoothNormAmt <= 0.01;

  const rawPositions: number[] = [];
  const rawNormals: number[] = [];
  const rawUvs: number[] = [];
  const rawIndices: number[] = [];
  const vPrimaryFace: number[] = [];
  const vSecondaryFace: number[] = [];
  const vCornerAo: number[] = [];
  const vBevelLift: number[] = [];

  const pushVert = (
    px: number,
    py: number,
    pz: number,
    nxV: number,
    nyV: number,
    nzV: number,
    u: number,
    v: number,
    fPrimary: number,
    fSecondary: number,
    aoVal: number,
    liftVal: number,
  ): number => {
    const idx = rawPositions.length / 3;
    const len = Math.hypot(nxV, nyV, nzV) || 1;
    rawPositions.push(px, py, pz);
    rawNormals.push(nxV / len, nyV / len, nzV / len);
    rawUvs.push(u, v);
    vPrimaryFace.push(fPrimary);
    vSecondaryFace.push(fSecondary);
    vCornerAo.push(aoVal);
    vBevelLift.push(liftVal);
    return idx;
  };

  let bevelFaceCount = 0;

  if (isPureCubicVoxel) {
    // Fast-path: pure 1:1:1 orthogonal cubic voxel geometry with crisp planar normals & AO-flipped quads
    for (let qi = 0; qi < numQuads; qi++) {
      const q = quads[qi];
      const def = FACE_DEFS[faces[q.faceIdx].dirIdx];
      const baseV = rawPositions.length / 3;
      for (let k = 0; k < 4; k++) {
        const vi = q.vIds[k];
        pushVert(
          vPosX[vi],
          vPosY[vi],
          vPosZ[vi],
          def.nx,
          def.ny,
          def.nz,
          q.uvs[k * 2],
          q.uvs[k * 2 + 1],
          q.faceIdx,
          -1,
          q.cornerAo[k],
          0,
        );
      }

      if (q.cornerAo[0] + q.cornerAo[2] >= q.cornerAo[1] + q.cornerAo[3]) {
        rawIndices.push(
          baseV,
          baseV + 1,
          baseV + 2,
          baseV,
          baseV + 2,
          baseV + 3,
        );
      } else {
        rawIndices.push(
          baseV + 1,
          baseV + 2,
          baseV + 3,
          baseV + 1,
          baseV + 3,
          baseV,
        );
      }
    }
  } else {
    const vNeighbors: number[][] = Array.from(
      { length: numGridVerts },
      () => [],
    );
    const vQuads: number[][] = Array.from({ length: numGridVerts }, () => []);
    const edgeMap = new Map<number, HalfEdgeInfo>();

    const addNeighbor = (a: number, b: number) => {
      const list = vNeighbors[a];
      for (let i = 0; i < list.length; i++) {
        if (list[i] === b) return;
      }
      list.push(b);
    };

    for (let qi = 0; qi < numQuads; qi++) {
      const q = quads[qi];
      const ids = q.vIds;
      for (let k = 0; k < 4; k++) {
        const u = ids[k];
        const v = ids[(k + 1) & 3];
        vQuads[u].push(qi);
        addNeighbor(u, v);
        addNeighbor(v, u);

        const eKey = edgeKeyPair(u, v);
        const existing = edgeMap.get(eKey);
        if (!existing) {
          edgeMap.set(eKey, {
            qA: qi,
            kAu: k,
            kAv: (k + 1) & 3,
            qB: -1,
            kBu: -1,
            kBv: -1,
            count: 1,
          });
        } else if (existing.count === 1) {
          const qAu = quads[existing.qA].vIds[existing.kAu];
          const qAv = quads[existing.qA].vIds[existing.kAv];
          if (u === qAv && v === qAu) {
            existing.qB = qi;
            existing.kBu = (k + 1) & 3;
            existing.kBv = k;
            existing.count = 2;
          } else {
            existing.count = 3;
          }
        } else {
          existing.count++;
        }
      }
    }

    if (taubinAmt > 0.01 && numGridVerts > 0) {
      const iters = taubinAmt > 0.65 ? 4 : taubinAmt > 0.3 ? 3 : 2;
      const lambda = 0.45 * Math.min(1, taubinAmt * 1.15);
      const mu = -0.48 * Math.min(1, taubinAmt * 1.15);
      const yScale = Math.max(0.05, 1 - terraceLock * 0.92);

      const tmpX = new Float32Array(numGridVerts);
      const tmpY = new Float32Array(numGridVerts);
      const tmpZ = new Float32Array(numGridVerts);

      const runLaplacianStep = (factor: number) => {
        for (let vi = 0; vi < numGridVerts; vi++) {
          const nbrs = vNeighbors[vi];
          const deg = nbrs.length;
          if (deg === 0) {
            tmpX[vi] = vPosX[vi];
            tmpY[vi] = vPosY[vi];
            tmpZ[vi] = vPosZ[vi];
            continue;
          }
          let sx = 0;
          let sy = 0;
          let sz = 0;
          for (let i = 0; i < deg; i++) {
            const n = nbrs[i];
            sx += vPosX[n];
            sy += vPosY[n];
            sz += vPosZ[n];
          }
          const invD = 1 / deg;
          const w = factor * vPin[vi];
          const wy = vGroundLocked[vi] ? 0 : w * yScale;
          tmpX[vi] = vPosX[vi] + (sx * invD - vPosX[vi]) * w;
          tmpY[vi] = vPosY[vi] + (sy * invD - vPosY[vi]) * wy;
          tmpZ[vi] = vPosZ[vi] + (sz * invD - vPosZ[vi]) * w;
        }
        for (let vi = 0; vi < numGridVerts; vi++) {
          vPosX[vi] = tmpX[vi];
          vPosY[vi] = tmpY[vi];
          vPosZ[vi] = tmpZ[vi];
        }
      };

      for (let it = 0; it < iters; it++) {
        runLaplacianStep(lambda);
        runLaplacianStep(mu);
      }
    }

    const qNormX = new Float32Array(numQuads);
    const qNormY = new Float32Array(numQuads);
    const qNormZ = new Float32Array(numQuads);
    const qCentX = new Float32Array(numQuads);
    const qCentY = new Float32Array(numQuads);
    const qCentZ = new Float32Array(numQuads);

    const vSmoothNX = new Float32Array(numGridVerts);
    const vSmoothNY = new Float32Array(numGridVerts);
    const vSmoothNZ = new Float32Array(numGridVerts);

    for (let qi = 0; qi < numQuads; qi++) {
      const [a, b, c, d] = quads[qi].vIds;
      const ax = vPosX[a],
        ay = vPosY[a],
        az = vPosZ[a];
      const bx = vPosX[b],
        by = vPosY[b],
        bz = vPosZ[b];
      const cx = vPosX[c],
        cy = vPosY[c],
        cz = vPosZ[c];
      const dx = vPosX[d],
        dy = vPosY[d],
        dz = vPosZ[d];

      qCentX[qi] = (ax + bx + cx + dx) * 0.25;
      qCentY[qi] = (ay + by + cy + dy) * 0.25;
      qCentZ[qi] = (az + bz + cz + dz) * 0.25;

      const e1x = cx - ax,
        e1y = cy - ay,
        e1z = cz - az;
      const e2x = dx - bx,
        e2y = dy - by,
        e2z = dz - bz;
      let nxQ = e1y * e2z - e1z * e2y;
      let nyQ = e1z * e2x - e1x * e2z;
      let nzQ = e1x * e2y - e1y * e2x;
      const len = Math.hypot(nxQ, nyQ, nzQ);
      if (len > 1e-6) {
        vSmoothNX[a] += nxQ;
        vSmoothNY[a] += nyQ;
        vSmoothNZ[a] += nzQ;
        vSmoothNX[b] += nxQ;
        vSmoothNY[b] += nyQ;
        vSmoothNZ[b] += nzQ;
        vSmoothNX[c] += nxQ;
        vSmoothNY[c] += nyQ;
        vSmoothNZ[c] += nzQ;
        vSmoothNX[d] += nxQ;
        vSmoothNY[d] += nyQ;
        vSmoothNZ[d] += nzQ;

        const invL = 1 / len;
        nxQ *= invL;
        nyQ *= invL;
        nzQ *= invL;
      } else {
        const def = FACE_DEFS[faces[quads[qi].faceIdx].dirIdx];
        nxQ = def.nx;
        nyQ = def.ny;
        nzQ = def.nz;
      }
      qNormX[qi] = nxQ;
      qNormY[qi] = nyQ;
      qNormZ[qi] = nzQ;
    }

    for (let vi = 0; vi < numGridVerts; vi++) {
      const len = Math.hypot(vSmoothNX[vi], vSmoothNY[vi], vSmoothNZ[vi]);
      if (len > 1e-6) {
        const inv = 1 / len;
        vSmoothNX[vi] *= inv;
        vSmoothNY[vi] *= inv;
        vSmoothNZ[vi] *= inv;
      } else {
        vSmoothNY[vi] = 1;
      }
    }

    const vBevelable = new Uint8Array(numGridVerts);
    const vRings: (number[] | null)[] = new Array(numGridVerts).fill(null);

    if (bevelFrac > 0) {
      for (let vi = 0; vi < numGridVerts; vi++) {
        const incQuads = vQuads[vi];
        const deg = incQuads.length;
        if (deg < 3) continue;

        const q0 = incQuads[0];
        const n0x = qNormX[q0],
          n0y = qNormY[q0],
          n0z = qNormZ[q0];
        let hasCrease = false;
        for (let i = 1; i < deg; i++) {
          const qi = incQuads[i];
          const dot = n0x * qNormX[qi] + n0y * qNormY[qi] + n0z * qNormZ[qi];
          if (dot < 0.92) {
            hasCrease = true;
            break;
          }
        }
        if (!hasCrease) continue;

        const ring: number[] = [];
        let curQ = q0;
        let validRing = true;
        for (let step = 0; step < deg; step++) {
          ring.push(curQ);
          const ids = quads[curQ].vIds;
          let k = -1;
          for (let c = 0; c < 4; c++) {
            if (ids[c] === vi) {
              k = c;
              break;
            }
          }
          if (k === -1) {
            validRing = false;
            break;
          }
          const nextV = ids[(k + 1) & 3];
          const eInfo = edgeMap.get(edgeKeyPair(vi, nextV));
          if (!eInfo || eInfo.count !== 2) {
            validRing = false;
            break;
          }
          const nextQ = eInfo.qA === curQ ? eInfo.qB : eInfo.qA;
          if (nextQ === -1) {
            validRing = false;
            break;
          }
          curQ = nextQ;
        }

        if (validRing && curQ === q0 && ring.length === deg) {
          ring.reverse();
          vBevelable[vi] = 1;
          vRings[vi] = ring;
        }
      }
    }

    const insetX = new Float32Array(numQuads * 4);
    const insetY = new Float32Array(numQuads * 4);
    const insetZ = new Float32Array(numQuads * 4);

    for (let qi = 0; qi < numQuads; qi++) {
      const ids = quads[qi].vIds;
      const cx = qCentX[qi],
        cy = qCentY[qi],
        cz = qCentZ[qi];
      const base = qi * 4;
      for (let k = 0; k < 4; k++) {
        const vi = ids[k];
        if (vBevelable[vi]) {
          const bf = bevelFrac * (0.65 + 0.35 * vPin[vi]);
          insetX[base + k] = vPosX[vi] + (cx - vPosX[vi]) * bf;
          insetY[base + k] = vPosY[vi] + (cy - vPosY[vi]) * bf;
          insetZ[base + k] = vPosZ[vi] + (cz - vPosZ[vi]) * bf;
        } else {
          insetX[base + k] = vPosX[vi];
          insetY[base + k] = vPosY[vi];
          insetZ[base + k] = vPosZ[vi];
        }
      }
    }

    const faceSmoothWeight =
      bevelFrac > 0 ? smoothNormAmt * 0.62 : smoothNormAmt * 0.88;
    for (let qi = 0; qi < numQuads; qi++) {
      const q = quads[qi];
      const base = qi * 4;
      const fnx = qNormX[qi],
        fny = qNormY[qi],
        fnz = qNormZ[qi];

      const baseV = rawPositions.length / 3;
      for (let k = 0; k < 4; k++) {
        const vi = q.vIds[k];
        const bnx = fnx + (vSmoothNX[vi] - fnx) * faceSmoothWeight;
        const bny = fny + (vSmoothNY[vi] - fny) * faceSmoothWeight;
        const bnz = fnz + (vSmoothNZ[vi] - fnz) * faceSmoothWeight;
        pushVert(
          insetX[base + k],
          insetY[base + k],
          insetZ[base + k],
          bnx,
          bny,
          bnz,
          q.uvs[k * 2],
          q.uvs[k * 2 + 1],
          q.faceIdx,
          -1,
          q.cornerAo[k],
          0,
        );
      }

      if (q.cornerAo[0] + q.cornerAo[2] >= q.cornerAo[1] + q.cornerAo[3]) {
        rawIndices.push(
          baseV,
          baseV + 1,
          baseV + 2,
          baseV,
          baseV + 2,
          baseV + 3,
        );
      } else {
        rawIndices.push(
          baseV + 1,
          baseV + 2,
          baseV + 3,
          baseV + 1,
          baseV + 3,
          baseV,
        );
      }
    }

    if (bevelFrac > 0) {
      const bevelEdgeBlend = 0.25 + smoothNormAmt * 0.52;

      edgeMap.forEach((e) => {
      if (e.count !== 2 || e.qB === -1) return;
      const qA = quads[e.qA];
      const qB = quads[e.qB];
      const u = qA.vIds[e.kAu];
      const v = qA.vIds[e.kAv];
      const uBev = vBevelable[u] === 1;
      const vBev = vBevelable[v] === 1;
      if (!uBev && !vBev) return;

      const nAx = qNormX[e.qA],
        nAy = qNormY[e.qA],
        nAz = qNormZ[e.qA];
      const nBx = qNormX[e.qB],
        nBy = qNormY[e.qB],
        nBz = qNormZ[e.qB];
      const avgNx = nAx + nBx;
      const avgNy = nAy + nBy;
      const avgNz = nAz + nBz;
      const avgLen = Math.hypot(avgNx, avgNy, avgNz) || 1;
      const bNx = avgNx / avgLen;
      const bNy = avgNy / avgLen;
      const bNz = avgNz / avgLen;

      const nSideAx = bNx + (nAx - bNx) * bevelEdgeBlend;
      const nSideAy = bNy + (nAy - bNy) * bevelEdgeBlend;
      const nSideAz = bNz + (nAz - bNz) * bevelEdgeBlend;
      const nSideBx = bNx + (nBx - bNx) * bevelEdgeBlend;
      const nSideBy = bNy + (nBy - bNy) * bevelEdgeBlend;
      const nSideBz = bNz + (nBz - bNz) * bevelEdgeBlend;

      const aoAu = qA.cornerAo[e.kAu];
      const aoAv = qA.cornerAo[e.kAv];
      const aoBu = qB.cornerAo[e.kBu];
      const aoBv = qB.cornerAo[e.kBv];
      const aoU = (aoAu + aoBu) * 0.5;
      const aoV = (aoAv + aoBv) * 0.5;

      const liftVal =
        Math.max(qA.curvature, qB.curvature) > 0.25 && aoU + aoV > 1.45
          ? 0.065 * bevelAmt
          : 0;
      const bV = qA.isSideWall && qB.isSideWall ? bevelVSide : bevelVTop;

      const iAu = e.qA * 4 + e.kAu;
      const iAv = e.qA * 4 + e.kAv;
      const iBu = e.qB * 4 + e.kBu;
      const iBv = e.qB * 4 + e.kBv;

      if (uBev && vBev) {
        const p0 = pushVert(
          insetX[iAu],
          insetY[iAu],
          insetZ[iAu],
          nSideAx,
          nSideAy,
          nSideAz,
          bevelU,
          bV,
          qA.faceIdx,
          qB.faceIdx,
          aoU,
          liftVal,
        );
        const p1 = pushVert(
          insetX[iBu],
          insetY[iBu],
          insetZ[iBu],
          nSideBx,
          nSideBy,
          nSideBz,
          bevelU,
          bV,
          qB.faceIdx,
          qA.faceIdx,
          aoU,
          liftVal,
        );
        const p2 = pushVert(
          insetX[iBv],
          insetY[iBv],
          insetZ[iBv],
          nSideBx,
          nSideBy,
          nSideBz,
          bevelU,
          bV,
          qB.faceIdx,
          qA.faceIdx,
          aoV,
          liftVal,
        );
        const p3 = pushVert(
          insetX[iAv],
          insetY[iAv],
          insetZ[iAv],
          nSideAx,
          nSideAy,
          nSideAz,
          bevelU,
          bV,
          qA.faceIdx,
          qB.faceIdx,
          aoV,
          liftVal,
        );
        rawIndices.push(p0, p1, p2, p0, p2, p3);
        bevelFaceCount++;
      } else if (uBev) {
        const p0 = pushVert(
          insetX[iAu],
          insetY[iAu],
          insetZ[iAu],
          nSideAx,
          nSideAy,
          nSideAz,
          bevelU,
          bV,
          qA.faceIdx,
          qB.faceIdx,
          aoU,
          liftVal,
        );
        const p1 = pushVert(
          insetX[iBu],
          insetY[iBu],
          insetZ[iBu],
          nSideBx,
          nSideBy,
          nSideBz,
          bevelU,
          bV,
          qB.faceIdx,
          qA.faceIdx,
          aoU,
          liftVal,
        );
        const p2 = pushVert(
          vPosX[v],
          vPosY[v],
          vPosZ[v],
          bNx,
          bNy,
          bNz,
          bevelU,
          bV,
          qA.faceIdx,
          qB.faceIdx,
          aoV,
          liftVal * 0.5,
        );
        rawIndices.push(p0, p1, p2);
        bevelFaceCount++;
      } else {
        const p0 = pushVert(
          vPosX[u],
          vPosY[u],
          vPosZ[u],
          bNx,
          bNy,
          bNz,
          bevelU,
          bV,
          qA.faceIdx,
          qB.faceIdx,
          aoU,
          liftVal * 0.5,
        );
        const p1 = pushVert(
          insetX[iBv],
          insetY[iBv],
          insetZ[iBv],
          nSideBx,
          nSideBy,
          nSideBz,
          bevelU,
          bV,
          qB.faceIdx,
          qA.faceIdx,
          aoV,
          liftVal,
        );
        const p2 = pushVert(
          insetX[iAv],
          insetY[iAv],
          insetZ[iAv],
          nSideAx,
          nSideAy,
          nSideAz,
          bevelU,
          bV,
          qA.faceIdx,
          qB.faceIdx,
          aoV,
          liftVal,
        );
        rawIndices.push(p0, p1, p2);
        bevelFaceCount++;
      }
    });

    for (let vi = 0; vi < numGridVerts; vi++) {
      const ring = vRings[vi];
      if (!ring || ring.length < 3) continue;
      const m = ring.length;
      const snx = vSmoothNX[vi],
        sny = vSmoothNY[vi],
        snz = vSmoothNZ[vi];

      const ringVertIndices: number[] = [];
      let aoAvg = 0;
      let maxCurv = 0;
      for (let i = 0; i < m; i++) {
        const qi = ring[i];
        const q = quads[qi];
        let k = 0;
        for (let c = 0; c < 4; c++) {
          if (q.vIds[c] === vi) {
            k = c;
            break;
          }
        }
        aoAvg += q.cornerAo[k];
        if (q.curvature > maxCurv) maxCurv = q.curvature;
      }
      aoAvg /= m;
      const cornerLift = maxCurv > 0.25 && aoAvg > 0.7 ? 0.08 * bevelAmt : 0;
      const f0 = quads[ring[0]].faceIdx;
      const f1 = quads[ring[Math.floor(m / 2)]].faceIdx;

      for (let i = 0; i < m; i++) {
        const qi = ring[i];
        const q = quads[qi];
        let k = 0;
        for (let c = 0; c < 4; c++) {
          if (q.vIds[c] === vi) {
            k = c;
            break;
          }
        }
        const iIdx = qi * 4 + k;
        const vIdx = pushVert(
          insetX[iIdx],
          insetY[iIdx],
          insetZ[iIdx],
          snx,
          sny,
          snz,
          bevelU,
          bevelVTop,
          q.faceIdx,
          f1 !== q.faceIdx ? f1 : f0,
          aoAvg,
          cornerLift,
        );
        ringVertIndices.push(vIdx);
      }

      const vA = ringVertIndices[0];
      const ax = rawPositions[vA * 3],
        ay = rawPositions[vA * 3 + 1],
        az = rawPositions[vA * 3 + 2];
      for (let i = 1; i < m - 1; i++) {
        const vB = ringVertIndices[i];
        const vC = ringVertIndices[i + 1];
        const bx = rawPositions[vB * 3] - ax,
          by = rawPositions[vB * 3 + 1] - ay,
          bz = rawPositions[vB * 3 + 2] - az;
        const cx = rawPositions[vC * 3] - ax,
          cy = rawPositions[vC * 3 + 1] - ay,
          cz = rawPositions[vC * 3 + 2] - az;
        const crx = by * cz - bz * cy;
        const cry = bz * cx - bx * cz;
        const crz = bx * cy - by * cx;
        if (crx * snx + cry * sny + crz * snz >= 0) {
          rawIndices.push(vA, vB, vC);
        } else {
          rawIndices.push(vA, vC, vB);
        }
        bevelFaceCount++;
      }
    }
    }
  }

  const vertexCount = rawPositions.length / 3;
  const indexCount = rawIndices.length;
  const { buffer: qPos, extent: quantExtent } =
    quantizePositionsInt16(rawPositions);

  const qNorm = new Int8Array(rawNormals.length);
  for (let i = 0; i < rawNormals.length; i++) {
    qNorm[i] = Math.max(
      -127,
      Math.min(127, Math.round(rawNormals[i] * 127)),
    );
  }

  const qUv = new Uint16Array(rawUvs.length);
  for (let i = 0; i < rawUvs.length; i++) {
    qUv[i] = Math.max(0, Math.min(65535, Math.round(rawUvs[i] * 65535)));
  }

  const indexArray =
    vertexCount <= 65535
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

  const uncompressedBytes = vertexCount * 44 + indexCount * 4 + eyeUncompressed;
  const compressedBaseBytes =
    qPos.byteLength +
    qNorm.byteLength +
    qUv.byteLength +
    vertexCount * 3 +
    indexArray.byteLength +
    eyeCompressed;

  const safeFaces = Math.max(1, faces.length);
  return {
    baseGeo,
    eyeGeo,
    quantExtent,
    eyeQuantExtent,
    vertexCount: vertexCount + eyeRawPositions.length / 3,
    triangleCount: Math.floor((indexCount + eyeRawIndices.length) / 3),
    uncompressedBytes,
    compressedBaseBytes,
    faces,
    vertexBindings: {
      primaryFace: Int32Array.from(vPrimaryFace),
      secondaryFace: Int32Array.from(vSecondaryFace),
      cornerAo: Float32Array.from(vCornerAo),
      bevelLift: Float32Array.from(vBevelLift),
    },
    bevelFaceCount,
    isSmoothSkin: false,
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

export function getOrCompilePart(
  partKey: string,
  builder: () => SliceGrid,
  voxelOps: VoxelOperatorOptions = DEFAULT_VOXEL_OPERATORS,
): CompiledSpritePart {
  const cached = compiledPartCache.get(partKey);
  if (cached) {
    compiledPartCache.delete(partKey);
    compiledPartCache.set(partKey, cached);
    return cached;
  }
  if (compiledPartCache.size >= MAX_COMPILED_PART_CACHE) {
    const oldestKey = compiledPartCache.keys().next().value;
    if (oldestKey) {
      const victim = compiledPartCache.get(oldestKey);
      victim?.baseGeo.dispose();
      victim?.eyeGeo?.dispose();
      compiledPartCache.delete(oldestKey);
    }
  }
  const compiled = compileGrid(builder(), voxelOps);
  compiledPartCache.set(partKey, compiled);
  return compiled;
}

export function getGeometryCompressionMetrics(): GeometryCompressionMetrics {
  let compiledParts = 0;
  let totalVertices = 0;
  let totalTriangles = 0;
  let uncompressedBytes = 0;
  let compressedBytes = 0;

  compiledPartCache.forEach((p) => {
    compiledParts++;
    totalVertices += p.vertexCount;
    totalTriangles += p.triangleCount;
    uncompressedBytes += p.uncompressedBytes;
    compressedBytes += p.compressedBaseBytes;
  });

  const savingsPercent =
    uncompressedBytes > 0
      ? Number(
          (((uncompressedBytes - compressedBytes) / uncompressedBytes) * 100).toFixed(
            1,
          ),
        )
      : 0;

  return {
    compiledParts,
    totalVertices,
    totalTriangles,
    uncompressedBytes,
    compressedBytes,
    savingsPercent,
    encoding: 'Int16 Pos · Int8 Norm · Uint16 UV · Uint8 Color · Uint16 Idx',
  };
}
