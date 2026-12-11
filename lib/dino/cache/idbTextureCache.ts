import type { CacheTelemetrySnapshot } from '../types';

/**
 * Schema-Versioned IndexedDB Binary Texture Cache (48 MB LRU Budget)
 *
 * Persists compiled procedural PBR textures (sRGB WebP albedos + linear ORM/normal
 * binary maps) across sessions so repeat visits skip main-thread / Worker noise
 * baking completely. Gracefully degrades to no-op memory-only mode when IndexedDB
 * is unavailable (SSR or restricted private browsing).
 */

const DB_NAME = 'dino_sim_asset_cache_v1';
const STORE_NAME = 'textures';
const DB_VERSION = 1;
export const TEXTURE_CACHE_SCHEMA_VERSION = 4;

const SOFT_BUDGET_BYTES = 48 * 1024 * 1024; // 48 MB soft cap
const TRIM_TARGET_BYTES = 36 * 1024 * 1024; // Trim down to 36 MB when exceeded

export type CachedTextureCategory = 'world' | 'skin' | 'foliage' | 'membrane';
export type CachedTextureFormat = 'webp' | 'raw_rgba';

export interface CachedTextureRecord {
  key: string;
  schemaVersion: number;
  category: CachedTextureCategory;
  format: CachedTextureFormat;
  width: number;
  height: number;
  byteSize: number;
  payload: Blob | ArrayBuffer;
  lastAccessedAt: number;
}

class AssetCacheTelemetryBus {
  public memoryHits = 0;
  public idbHits = 0;
  public httpHits = 0;
  public workerBakes = 0;
  public activeWorkerJobs = 0;
  public idbBytes = 0;
  public idbEntryCount = 0;
  public idbAvailable = false;

  public resetCounters(): void {
    this.memoryHits = 0;
    this.idbHits = 0;
    this.httpHits = 0;
    this.workerBakes = 0;
    this.idbBytes = 0;
    this.idbEntryCount = 0;
  }

  public getSnapshot(): CacheTelemetrySnapshot {
    const totalLookups =
      this.memoryHits + this.idbHits + this.httpHits + this.workerBakes;
    const cacheHits = this.memoryHits + this.idbHits + this.httpHits;
    const hitRatePercent =
      totalLookups > 0
        ? Number(((cacheHits / totalLookups) * 100).toFixed(1))
        : 100;

    return {
      memoryHits: this.memoryHits,
      idbHits: this.idbHits,
      httpHits: this.httpHits,
      workerBakes: this.workerBakes,
      activeWorkerJobs: this.activeWorkerJobs,
      idbBytes: this.idbBytes,
      idbEntryCount: this.idbEntryCount,
      idbBudgetBytes: SOFT_BUDGET_BYTES,
      idbAvailable: this.idbAvailable,
      hitRatePercent,
      ormSavingsPercent: 50,
    };
  }
}

export const assetCacheTelemetry = new AssetCacheTelemetryBus();

class IdbTextureCacheStore {
  private dbPromise: Promise<IDBDatabase | null> | null = null;
  private initializedStats = false;
  private trimming = false;

  private openDb(): Promise<IDBDatabase | null> {
    if (typeof window === 'undefined' || typeof indexedDB === 'undefined') {
      assetCacheTelemetry.idbAvailable = false;
      return Promise.resolve(null);
    }
    if (this.dbPromise) return this.dbPromise;

    this.dbPromise = new Promise<IDBDatabase | null>((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            const store = db.createObjectStore(STORE_NAME, { keyPath: 'key' });
            store.createIndex('lastAccessedAt', 'lastAccessedAt', {
              unique: false,
            });
            store.createIndex('schemaVersion', 'schemaVersion', {
              unique: false,
            });
          }
        };
        req.onsuccess = () => {
          const db = req.result;
          assetCacheTelemetry.idbAvailable = true;
          db.onversionchange = () => {
            db.close();
            this.dbPromise = null;
          };
          resolve(db);
          void this.reconcileAndMeasure(db);
        };
        req.onerror = () => {
          assetCacheTelemetry.idbAvailable = false;
          resolve(null);
        };
        req.onblocked = () => {
          assetCacheTelemetry.idbAvailable = false;
          resolve(null);
        };
      } catch {
        assetCacheTelemetry.idbAvailable = false;
        resolve(null);
      }
    });

    return this.dbPromise;
  }

  private async reconcileAndMeasure(db: IDBDatabase): Promise<void> {
    if (this.initializedStats) return;
    this.initializedStats = true;
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      let totalBytes = 0;
      let count = 0;

      await new Promise<void>((resolve) => {
        const cursorReq = store.openCursor();
        cursorReq.onsuccess = () => {
          const cursor = cursorReq.result;
          if (!cursor) {
            resolve();
            return;
          }
          const rec = cursor.value as CachedTextureRecord;
          if (rec.schemaVersion !== TEXTURE_CACHE_SCHEMA_VERSION) {
            cursor.delete();
          } else {
            totalBytes += rec.byteSize || 0;
            count++;
          }
          cursor.continue();
        };
        cursorReq.onerror = () => resolve();
      });

      assetCacheTelemetry.idbBytes = totalBytes;
      assetCacheTelemetry.idbEntryCount = count;
    } catch {
      // Non-fatal: cache stats remain best-effort
    }
  }

  public async warmup(): Promise<boolean> {
    const db = await this.openDb();
    return db !== null;
  }

  public async get(key: string): Promise<CachedTextureRecord | null> {
    const db = await this.openDb();
    if (!db) return null;

    return new Promise<CachedTextureRecord | null>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(key);
        req.onsuccess = () => {
          const rec = req.result as CachedTextureRecord | undefined;
          if (!rec || rec.schemaVersion !== TEXTURE_CACHE_SCHEMA_VERSION) {
            if (rec) {
              store.delete(key);
            }
            resolve(null);
            return;
          }
          // Touch LRU timestamp asynchronously
          rec.lastAccessedAt = Date.now();
          try {
            store.put(rec);
          } catch {
            // Ignore write-back contention
          }
          assetCacheTelemetry.idbHits++;
          resolve(rec);
        };
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  public async put(
    key: string,
    payload: Blob | ArrayBuffer,
    meta: {
      category: CachedTextureCategory;
      format: CachedTextureFormat;
      width: number;
      height: number;
    },
  ): Promise<void> {
    const db = await this.openDb();
    if (!db) return;

    const byteSize =
      payload instanceof Blob ? payload.size : payload.byteLength;
    if (byteSize <= 0 || byteSize > 8 * 1024 * 1024) return;

    const record: CachedTextureRecord = {
      key,
      schemaVersion: TEXTURE_CACHE_SCHEMA_VERSION,
      category: meta.category,
      format: meta.format,
      width: meta.width,
      height: meta.height,
      byteSize,
      payload,
      lastAccessedAt: Date.now(),
    };

    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const existingReq = store.get(key);
        existingReq.onsuccess = () => {
          const prev = existingReq.result as CachedTextureRecord | undefined;
          if (prev) {
            assetCacheTelemetry.idbBytes = Math.max(
              0,
              assetCacheTelemetry.idbBytes - (prev.byteSize || 0),
            );
          } else {
            assetCacheTelemetry.idbEntryCount++;
          }
          assetCacheTelemetry.idbBytes += byteSize;
          store.put(record);
        };
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      } catch {
        resolve();
      }
    });

    if (assetCacheTelemetry.idbBytes > SOFT_BUDGET_BYTES && !this.trimming) {
      void this.trimLru(db);
    }
  }

  private async trimLru(db: IDBDatabase): Promise<void> {
    this.trimming = true;
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const index = store.index('lastAccessedAt');

      await new Promise<void>((resolve) => {
        const cursorReq = index.openCursor();
        cursorReq.onsuccess = () => {
          const cursor = cursorReq.result;
          if (!cursor || assetCacheTelemetry.idbBytes <= TRIM_TARGET_BYTES) {
            resolve();
            return;
          }
          const rec = cursor.value as CachedTextureRecord;
          assetCacheTelemetry.idbBytes = Math.max(
            0,
            assetCacheTelemetry.idbBytes - (rec.byteSize || 0),
          );
          assetCacheTelemetry.idbEntryCount = Math.max(
            0,
            assetCacheTelemetry.idbEntryCount - 1,
          );
          cursor.delete();
          cursor.continue();
        };
        cursorReq.onerror = () => resolve();
      });
    } catch {
      // Non-fatal
    } finally {
      this.trimming = false;
    }
  }

  public async clearAll(): Promise<void> {
    const db = await this.openDb();
    if (!db) {
      assetCacheTelemetry.idbBytes = 0;
      assetCacheTelemetry.idbEntryCount = 0;
      return;
    }

    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).clear();
        tx.oncomplete = () => {
          assetCacheTelemetry.idbBytes = 0;
          assetCacheTelemetry.idbEntryCount = 0;
          resolve();
        };
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
}

export const idbTextureCache = new IdbTextureCacheStore();

/**
 * Encodes an RGBA pixel buffer into a compact WebP Blob off-screen when supported,
 * or falls back to the raw ArrayBuffer for lossless linear data maps.
 */
export async function encodeRgbaToCachePayload(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  preferWebp: boolean,
): Promise<{ payload: Blob | ArrayBuffer; format: CachedTextureFormat }> {
  if (preferWebp && typeof OffscreenCanvas !== 'undefined') {
    try {
      const canvas = new OffscreenCanvas(width, height);
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const imgData = new ImageData(
          new Uint8ClampedArray(rgba),
          width,
          height,
        );
        ctx.putImageData(imgData, 0, 0);
        const blob = await canvas.convertToBlob({
          type: 'image/webp',
          quality: 0.86,
        });
        if (blob && blob.size > 0) {
          return { payload: blob, format: 'webp' };
        }
      }
    } catch {
      // Fallback to raw RGBA below
    }
  }
  const copy = new Uint8Array(rgba.byteLength);
  copy.set(rgba);
  return { payload: copy.buffer, format: 'raw_rgba' };
}

/**
 * Decodes a cached IndexedDB texture record into raw RGBA bytes or an ImageBitmap
 * ready for immediate GPU upload with zero main-thread procedural computation.
 */
export async function decodeCachedTextureRecord(
  record: CachedTextureRecord,
): Promise<{
  bitmap?: ImageBitmap;
  rgba?: Uint8Array;
  width: number;
  height: number;
} | null> {
  if (record.format === 'webp' && record.payload instanceof Blob) {
    if (typeof createImageBitmap === 'function') {
      try {
        const bitmap = await createImageBitmap(record.payload);
        return { bitmap, width: record.width, height: record.height };
      } catch {
        return null;
      }
    }
    return null;
  }

  if (record.payload instanceof ArrayBuffer) {
    return {
      rgba: new Uint8Array(record.payload),
      width: record.width,
      height: record.height,
    };
  }
  if (record.payload instanceof Blob) {
    const ab = await record.payload.arrayBuffer();
    return {
      rgba: new Uint8Array(ab),
      width: record.width,
      height: record.height,
    };
  }
  return null;
}
