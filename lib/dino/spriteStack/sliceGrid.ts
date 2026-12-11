import type { SkinPalette, SkinPatternId } from '../types';

export const VoxelToken = {
  EMPTY: 0,
  PRIMARY: 1,
  SECONDARY: 2,
  ACCENT: 3,
  BELLY: 4,
  EYE: 5,
  BONE: 6,
  DARK: 7,
  HIGHLIGHT: 8,
} as const;

export type VoxelTokenId = (typeof VoxelToken)[keyof typeof VoxelToken];

export interface SlicePalette {
  id: string;
  isHeroSkin?: boolean;
  primary: string;
  secondary: string;
  accent: string;
  belly: string;
  eye: string;
  bone?: string;
  dark?: string;
  highlight?: string;
  pattern: SkinPatternId | 'solid';
}

export function skinToSlicePalette(skin: SkinPalette): SlicePalette {
  return {
    id: skin.id,
    isHeroSkin: skin.packId === 'marvel_heroes',
    primary: skin.primary,
    secondary: skin.secondary,
    accent: skin.accent,
    belly: skin.belly,
    eye: skin.eye,
    bone: skin.bone ?? '#F2EAD7',
    dark: skin.dark ?? '#231F22',
    highlight: skin.highlight ?? '#FFF6E3',
    pattern: skin.pattern,
  };
}

/**
 * 3D horizontal-slice voxel grid used to sculpt detailed retro sprite-stacked
 * body parts and props. Slices are stacked vertically along Y with compressed
 * sliceHeight for authentic 3D sprite-stacking step contours.
 */
export class SliceGrid {
  public readonly nx: number;
  public readonly ny: number;
  public readonly nz: number;
  public readonly vx: number;
  public readonly vy: number;
  public readonly pivotX: number;
  public readonly pivotY: number;
  public readonly pivotZ: number;
  public readonly data: Uint8Array;
  public vdmPlatesStamped = 0;
  public slashCarvesApplied = 0;
  public subtractedVoxels = 0;

  constructor(
    nx: number,
    ny: number,
    nz: number,
    vx: number,
    vy: number,
    pivotX?: number,
    pivotY?: number,
    pivotZ?: number,
  ) {
    this.nx = nx;
    this.ny = ny;
    this.nz = nz;
    this.vx = vx;
    this.vy = vy;
    this.pivotX = pivotX ?? (nx - 1) / 2;
    this.pivotY = pivotY ?? 0;
    this.pivotZ = pivotZ ?? (nz - 1) / 2;
    this.data = new Uint8Array(nx * ny * nz);
  }

  public inBounds(x: number, y: number, z: number): boolean {
    return (
      x >= 0 &&
      x < this.nx &&
      y >= 0 &&
      y < this.ny &&
      z >= 0 &&
      z < this.nz
    );
  }

  public get(x: number, y: number, z: number): number {
    if (!this.inBounds(x, y, z)) return VoxelToken.EMPTY;
    return this.data[(y * this.nz + z) * this.nx + x];
  }

  public set(x: number, y: number, z: number, token: VoxelTokenId): void {
    const ix = Math.round(x);
    const iy = Math.round(y);
    const iz = Math.round(z);
    if (!this.inBounds(ix, iy, iz)) return;
    this.data[(iy * this.nz + iz) * this.nx + ix] = token;
  }

  public setSym(x: number, y: number, z: number, token: VoxelTokenId): void {
    const ix = Math.round(x);
    const iy = Math.round(y);
    const iz = Math.round(z);
    this.set(ix, iy, iz, token);
    const mx = this.nx - 1 - ix;
    if (mx !== ix) {
      this.set(mx, iy, iz, token);
    }
  }

  public fillBox(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    token: VoxelTokenId,
    onlyIfEmpty = false,
  ): void {
    const minX = Math.max(0, Math.floor(Math.min(x0, x1)));
    const maxX = Math.min(this.nx - 1, Math.ceil(Math.max(x0, x1)));
    const minY = Math.max(0, Math.floor(Math.min(y0, y1)));
    const maxY = Math.min(this.ny - 1, Math.ceil(Math.max(y0, y1)));
    const minZ = Math.max(0, Math.floor(Math.min(z0, z1)));
    const maxZ = Math.min(this.nz - 1, Math.ceil(Math.max(z0, z1)));
    for (let y = minY; y <= maxY; y++) {
      for (let z = minZ; z <= maxZ; z++) {
        for (let x = minX; x <= maxX; x++) {
          if (onlyIfEmpty && this.get(x, y, z) !== VoxelToken.EMPTY) continue;
          this.data[(y * this.nz + z) * this.nx + x] = token;
        }
      }
    }
  }

  public fillEllipsoid(
    cx: number,
    cy: number,
    cz: number,
    rx: number,
    ry: number,
    rz: number,
    token: VoxelTokenId,
    predicate?: (
      x: number,
      y: number,
      z: number,
      nx: number,
      ny: number,
      nz: number,
    ) => VoxelTokenId | null,
  ): void {
    const minX = Math.max(0, Math.floor(cx - rx));
    const maxX = Math.min(this.nx - 1, Math.ceil(cx + rx));
    const minY = Math.max(0, Math.floor(cy - ry));
    const maxY = Math.min(this.ny - 1, Math.ceil(cy + ry));
    const minZ = Math.max(0, Math.floor(cz - rz));
    const maxZ = Math.min(this.nz - 1, Math.ceil(cz + rz));
    const irx = rx > 0.001 ? 1 / rx : 0;
    const iry = ry > 0.001 ? 1 / ry : 0;
    const irz = rz > 0.001 ? 1 / rz : 0;

    for (let y = minY; y <= maxY; y++) {
      const dy = (y - cy) * iry;
      const dy2 = dy * dy;
      if (dy2 > 1.02) continue;
      for (let z = minZ; z <= maxZ; z++) {
        const dz = (z - cz) * irz;
        const dz2 = dz * dz;
        if (dy2 + dz2 > 1.02) continue;
        for (let x = minX; x <= maxX; x++) {
          const dx = (x - cx) * irx;
          if (dx * dx + dy2 + dz2 <= 1.0) {
            const t = predicate ? predicate(x, y, z, dx, dy, dz) : token;
            if (t !== null) {
              this.data[(y * this.nz + z) * this.nx + x] = t;
            }
          }
        }
      }
    }
  }

  public fillTaperedTube(
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    rStartX: number,
    rStartY: number,
    rEndX: number,
    rEndY: number,
    token: VoxelTokenId,
    steps?: number,
    tokenFn?: (
      t: number,
      x: number,
      y: number,
      z: number,
      dy: number,
    ) => VoxelTokenId | null,
  ): void {
    const dist = Math.hypot(bx - ax, by - ay, bz - az);
    const n = steps ?? Math.max(6, Math.ceil(dist * 2.4));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const cx = ax + (bx - ax) * t;
      const cy = ay + (by - ay) * t;
      const cz = az + (bz - az) * t;
      const rx = rStartX + (rEndX - rStartX) * t;
      const ry = rStartY + (rEndY - rStartY) * t;
      const rz = Math.max(rx, ry) * 0.92;
      this.fillEllipsoid(
        cx,
        cy,
        cz,
        rx,
        ry,
        rz,
        token,
        tokenFn ? (x, y, z, _dx, dy) => tokenFn(t, x, y, z, dy) : undefined,
      );
    }
  }

  /**
   * VDM-style Structural Plating Brush:
   * Stamps a beveled, terraced osteoderm / armor shield plate with raised central keel.
   */
  public stampVdmPlate(
    cx: number,
    cy: number,
    cz: number,
    rx: number,
    ry: number,
    rz: number,
    plateToken: VoxelTokenId = VoxelToken.SECONDARY,
    ridgeToken: VoxelTokenId = VoxelToken.ACCENT,
  ): void {
    this.vdmPlatesStamped++;
    const minX = Math.max(0, Math.floor(cx - rx));
    const maxX = Math.min(this.nx - 1, Math.ceil(cx + rx));
    const minY = Math.max(0, Math.floor(cy - ry));
    const maxY = Math.min(this.ny - 1, Math.ceil(cy + ry));
    const minZ = Math.max(0, Math.floor(cz - rz));
    const maxZ = Math.min(this.nz - 1, Math.ceil(cz + rz));
    const irx = rx > 0.01 ? 1 / rx : 0;
    const iry = ry > 0.01 ? 1 / ry : 0;
    const irz = rz > 0.01 ? 1 / rz : 0;

    for (let y = minY; y <= maxY; y++) {
      const dy = (y - cy) * iry;
      for (let z = minZ; z <= maxZ; z++) {
        const dz = (z - cz) * irz;
        for (let x = minX; x <= maxX; x++) {
          const dx = (x - cx) * irx;
          const bevel =
            Math.abs(dx) * 0.72 + Math.abs(dz) * 0.72 + Math.max(0, dy) * 0.85;
          if (bevel <= 1.0 && dy >= -0.45) {
            const isKeel = Math.abs(dx) < 0.34 && dy > 0.25;
            this.data[(y * this.nz + z) * this.nx + x] = isKeel
              ? ridgeToken
              : plateToken;
          }
        }
      }
    }
  }

  /**
   * Directional Slash Brush (Erosion, Weathering & Battle-Scar Layering):
   * Carves crisp surface grooves or layered strata along a 3D stroke without breaking silhouettes.
   */
  public carveSlashErosion(
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    radius = 0.9,
    scarToken: VoxelTokenId = VoxelToken.SECONDARY,
    shallowCarve = false,
  ): void {
    this.slashCarvesApplied++;
    const dist = Math.hypot(bx - ax, by - ay, bz - az);
    const steps = Math.max(4, Math.ceil(dist * 2.5));
    const rCeil = Math.ceil(radius);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const sx = Math.round(ax + (bx - ax) * t);
      const sy = Math.round(ay + (by - ay) * t);
      const sz = Math.round(az + (bz - az) * t);
      for (let dy = -rCeil; dy <= rCeil; dy++) {
        for (let dz = -rCeil; dz <= rCeil; dz++) {
          for (let dx = -rCeil; dx <= rCeil; dx++) {
            const d = Math.hypot(dx, dy, dz);
            if (d > radius) continue;
            const vx = sx + dx;
            const vy = sy + dy;
            const vz = sz + dz;
            const cur = this.get(vx, vy, vz);
            if (
              cur === VoxelToken.EMPTY ||
              cur === VoxelToken.EYE ||
              cur === VoxelToken.BONE
            ) {
              continue;
            }
            if (shallowCarve && d < radius * 0.55) {
              let solidNeighbors = 0;
              if (this.get(vx + 1, vy, vz) !== VoxelToken.EMPTY) solidNeighbors++;
              if (this.get(vx - 1, vy, vz) !== VoxelToken.EMPTY) solidNeighbors++;
              if (this.get(vx, vy + 1, vz) !== VoxelToken.EMPTY) solidNeighbors++;
              if (this.get(vx, vy - 1, vz) !== VoxelToken.EMPTY) solidNeighbors++;
              if (this.get(vx, vy, vz + 1) !== VoxelToken.EMPTY) solidNeighbors++;
              if (this.get(vx, vy, vz - 1) !== VoxelToken.EMPTY) solidNeighbors++;
              if (solidNeighbors >= 4 && solidNeighbors <= 5) {
                this.set(vx, vy, vz, VoxelToken.EMPTY);
                continue;
              }
            }
            this.set(vx, vy, vz, scarToken);
          }
        }
      }
    }
  }

  /**
   * Resamples a vertically compressed horizontal-slice grid (vy !== vx) into a
   * true 1:1:1 cubic voxel grid (vx === vy === vz) while preserving exact
   * world-space bounds, bottom-grounding, joint pivots, and fine detail tokens
   * (eyes, slit pupils, fangs, claws, crests).
   */
  public toCubicVoxelGrid(): SliceGrid {
    if (Math.abs(this.vx - this.vy) < 1e-4) {
      return this;
    }

    const cubeSize = this.vx;
    const scaleY = this.vy / cubeSize;
    const nyCube = Math.max(1, Math.round(this.ny * scaleY));
    const pivotYCube = this.pivotY * scaleY;

    const out = new SliceGrid(
      this.nx,
      nyCube,
      this.nz,
      cubeSize,
      cubeSize,
      this.pivotX,
      pivotYCube,
      this.pivotZ,
    );
    out.vdmPlatesStamped = this.vdmPlatesStamped;
    out.slashCarvesApplied = this.slashCarvesApplied;
    out.subtractedVoxels = this.subtractedVoxels;

    const invScaleY = 1 / scaleY;
    const tokenWeight = (tok: number): number => {
      switch (tok) {
        case VoxelToken.EYE:
        case VoxelToken.DARK:
          return 2.3;
        case VoxelToken.BONE:
          return 1.9;
        case VoxelToken.HIGHLIGHT:
          return 1.65;
        case VoxelToken.ACCENT:
          return 1.4;
        case VoxelToken.SECONDARY:
          return 1.1;
        case VoxelToken.BELLY:
          return 1.05;
        case VoxelToken.PRIMARY:
          return 1.0;
        default:
          return 0;
      }
    };

    for (let cy = 0; cy < nyCube; cy++) {
      const yMin = cy * invScaleY;
      const yMax = Math.min(this.ny, (cy + 1) * invScaleY);
      const srcY0 = Math.max(0, Math.floor(yMin));
      const srcY1 = Math.min(this.ny - 1, Math.floor(Math.max(yMin, yMax - 1e-5)));

      for (let z = 0; z < this.nz; z++) {
        for (let x = 0; x < this.nx; x++) {
          let bestToken: VoxelTokenId = VoxelToken.EMPTY;
          let bestScore = 0;
          let solidOverlap = 0;
          let hasFocalToken = false;

          for (let sy = srcY0; sy <= srcY1; sy++) {
            const tok = this.data[(sy * this.nz + z) * this.nx + x];
            if (tok === VoxelToken.EMPTY) continue;

            const ov = Math.min(sy + 1, yMax) - Math.max(sy, yMin);
            if (ov <= 1e-5) continue;

            solidOverlap += ov;
            if (
              tok === VoxelToken.EYE ||
              tok === VoxelToken.BONE ||
              tok === VoxelToken.HIGHLIGHT ||
              tok === VoxelToken.ACCENT
            ) {
              hasFocalToken = true;
            }
            const score = ov * tokenWeight(tok);
            if (score > bestScore) {
              bestScore = score;
              bestToken = tok as VoxelTokenId;
            }
          }

          if (
            bestToken !== VoxelToken.EMPTY &&
            (hasFocalToken || solidOverlap >= 0.36 * invScaleY)
          ) {
            out.data[(cy * this.nz + z) * this.nx + x] = bestToken;
          }
        }
      }
    }

    return out;
  }

  /**
   * Strategic Subtraction Pass:
   * Strips isolated single-neighbor noisy voxels to enforce a crisp, iconic silhouette
   * while preserving deliberate focal accents (eyes, fangs/claws, crest highlights).
   */
  public applyStrategicSubtractionPass(): number {
    const toRemove: number[] = [];
    for (let y = 1; y < this.ny - 1; y++) {
      for (let z = 1; z < this.nz - 1; z++) {
        for (let x = 1; x < this.nx - 1; x++) {
          const idx = (y * this.nz + z) * this.nx + x;
          const tok = this.data[idx];
          if (
            tok === VoxelToken.EMPTY ||
            tok === VoxelToken.EYE ||
            tok === VoxelToken.BONE ||
            tok === VoxelToken.HIGHLIGHT
          ) {
            continue;
          }
          let n = 0;
          if (this.data[idx + 1] !== VoxelToken.EMPTY) n++;
          if (this.data[idx - 1] !== VoxelToken.EMPTY) n++;
          if (this.data[idx + this.nx] !== VoxelToken.EMPTY) n++;
          if (this.data[idx - this.nx] !== VoxelToken.EMPTY) n++;
          if (this.data[idx + this.nx * this.nz] !== VoxelToken.EMPTY) n++;
          if (this.data[idx - this.nx * this.nz] !== VoxelToken.EMPTY) n++;
          if (n <= 1) {
            toRemove.push(idx);
          }
        }
      }
    }
    for (let i = 0; i < toRemove.length; i++) {
      this.data[toRemove[i]] = VoxelToken.EMPTY;
    }
    this.subtractedVoxels += toRemove.length;
    return toRemove.length;
  }
}
