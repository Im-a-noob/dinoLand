import * as THREE from 'three';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { assetCacheTelemetry } from './cache';

/**
 * Lightweight Asset Management System for Prehistoric Dinosaur Simulator
 *
 * Preloads textures (both procedural Canvas/Data textures and external URLs),
 * Web Audio buffers (decoded clips & procedural SFX buffers), and async module
 * dependencies before the Three.js game loop starts — preventing black-texture
 * flashes, foliage pop-in, or audio stutter on the opening frames.
 */

export type AssetKind = 'texture' | 'audio' | 'task';

export type AssetPhase = 'idle' | 'loading' | 'ready' | 'error';

export interface AssetLoadProgress {
  loaded: number;
  total: number;
  /** Normalized completion progress from 0 to 1 */
  progress: number;
  /** Human-readable label of the current or most recently completed asset */
  currentAsset: string;
  phase: AssetPhase;
  ready: boolean;
  elapsedMs: number;
  failedAssets: string[];
}

export interface TextureAssetOptions {
  /** Color space for the texture (defaults to SRGBColorSpace for color maps) */
  colorSpace?: THREE.ColorSpace;
  wrapS?: THREE.Wrapping;
  wrapT?: THREE.Wrapping;
  repeat?: [number, number];
  anisotropy?: number;
  generateMipmaps?: boolean;
  flipY?: boolean;
  /** Whether the manager should dispose this texture when dispose() is called (default true) */
  ownedByManager?: boolean;
}

export interface TextureAssetEntry {
  key: string;
  label?: string;
  url?: string;
  factory?: () => THREE.Texture | Promise<THREE.Texture>;
  options?: TextureAssetOptions;
}

export interface AudioAssetEntry {
  key: string;
  label?: string;
  url?: string;
  factory?: (ctx: BaseAudioContext) => AudioBuffer | Promise<AudioBuffer>;
}

export interface AsyncTaskEntry {
  key: string;
  label?: string;
  run: () => Promise<unknown> | unknown;
}

export interface AssetManifest {
  textures?: TextureAssetEntry[];
  audio?: AudioAssetEntry[];
  tasks?: AsyncTaskEntry[];
}

export type CompressedTextureRole =
  | 'albedo'
  | 'normal'
  | 'data'
  | 'roughness'
  | 'ao'
  | 'mask';

export interface CompressedTextureEntry {
  key: string;
  role: CompressedTextureRole;
  colorSpace: 'srgb' | 'linear';
  width: number;
  height: number;
  ktxMode: 'etc1s' | 'uastc';
  sourceBytes?: number;
  rgbaVramBytes?: number;
  ktx2VramBytes?: number;
  ktx2Url: string | null;
  webpUrl: string | null;
  ktx2Bytes?: number;
  webpBytes?: number;
  repeat?: [number, number];
  wrapS?: THREE.Wrapping;
  wrapT?: THREE.Wrapping;
}

export interface CompressedAssetManifest {
  version: number;
  generatedAt: string;
  summary?: {
    textureCount: number;
    totalSourceBytes: number;
    totalWebpBytes: number;
    totalKtx2Bytes: number;
    totalRgbaVramBytes: number;
    totalKtx2VramBytes: number;
    estimatedVramSavingsPct: number;
  };
  textures: CompressedTextureEntry[];
}

export interface AssetManagerStats {
  textureCount: number;
  audioCount: number;
  ready: boolean;
  loadTimeMs: number;
  failedCount: number;
}

interface QueuedAssetItem {
  kind: AssetKind;
  key: string;
  label: string;
  run: () => Promise<void>;
}

const MATERIAL_TEXTURE_SLOTS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'aoMap',
  'emissiveMap',
  'alphaMap',
  'bumpMap',
  'lightMap',
  'specularMap',
  'clearcoatMap',
  'clearcoatNormalMap',
  'clearcoatRoughnessMap',
  'sheenColorMap',
  'sheenRoughnessMap',
  'envMap',
] as const;

function applyTextureOptions(
  texture: THREE.Texture,
  options?: TextureAssetOptions,
): THREE.Texture {
  if (!options) return texture;
  if (options.colorSpace !== undefined) {
    texture.colorSpace = options.colorSpace;
  }
  if (options.wrapS !== undefined) {
    texture.wrapS = options.wrapS;
  }
  if (options.wrapT !== undefined) {
    texture.wrapT = options.wrapT;
  }
  if (options.repeat) {
    texture.repeat.set(options.repeat[0], options.repeat[1]);
  }
  if (typeof options.anisotropy === 'number' && Number.isFinite(options.anisotropy)) {
    texture.anisotropy = Math.max(1, options.anisotropy);
  }
  if (typeof options.generateMipmaps === 'boolean') {
    texture.generateMipmaps = options.generateMipmaps;
  }
  if (typeof options.flipY === 'boolean') {
    texture.flipY = options.flipY;
  }
  texture.needsUpdate = true;
  return texture;
}

/**
 * Waits for an HTMLImageElement attached to a THREE.Texture to finish downloading
 * and decoding, with a hard timeout so a broken image never deadlocks boot.
 */
async function waitForTextureImageReady(
  texture: THREE.Texture,
  timeoutMs = 3500,
): Promise<boolean> {
  const img = texture.image as
    | HTMLImageElement
    | HTMLCanvasElement
    | ImageBitmap
    | { width?: number; height?: number }
    | null
    | undefined;

  if (!img) return true;

  // HTMLCanvasElement, ImageBitmap, or DataTexture buffers are already synchronous
  if (typeof HTMLImageElement === 'undefined' || !(img instanceof HTMLImageElement)) {
    return true;
  }

  if (img.complete && img.naturalWidth > 0) {
    if (typeof img.decode === 'function') {
      try {
        await Promise.race([
          img.decode(),
          new Promise<void>((resolve) => window.setTimeout(resolve, 600)),
        ]);
      } catch {
        // Already loaded or non-decodable image; safe to proceed
      }
    }
    return true;
  }

  if (img.complete && img.naturalWidth === 0) {
    // Already failed or empty placeholder image
    return false;
  }

  return new Promise<boolean>((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      img.removeEventListener('load', onLoad);
      img.removeEventListener('error', onError);
      if (ok) {
        texture.needsUpdate = true;
      }
      resolve(ok);
    };
    const onLoad = () => finish(true);
    const onError = () => finish(false);
    const timer = window.setTimeout(() => finish(false), timeoutMs);

    img.addEventListener('load', onLoad, { once: true });
    img.addEventListener('error', onError, { once: true });
  });
}

/**
 * Creates a lightweight OfflineAudioContext strictly for decoding/synthesizing
 * AudioBuffers without triggering browser autoplay suspension blocks.
 */
function createDecoderAudioContext(): BaseAudioContext | null {
  if (typeof window === 'undefined') return null;
  const OfflineCtx =
    window.OfflineAudioContext ||
    (
      window as unknown as {
        webkitOfflineAudioContext?: typeof OfflineAudioContext;
      }
    ).webkitOfflineAudioContext;
  if (OfflineCtx) {
    try {
      return new OfflineCtx(1, 1, 44100);
    } catch {
      // Fallback below
    }
  }
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (AudioCtx) {
    try {
      return new AudioCtx();
    } catch {
      return null;
    }
  }
  return null;
}

export class GameAssetManager {
  private readonly loadingManager: THREE.LoadingManager;
  private readonly textureLoader: THREE.TextureLoader;
  private ktx2Loader: KTX2Loader | null = null;

  private readonly textures = new Map<string, THREE.Texture>();
  private readonly ownedTextureKeys = new Set<string>();
  private readonly audioBuffers = new Map<string, AudioBuffer>();
  private readonly queue: QueuedAssetItem[] = [];
  private readonly listeners = new Set<(state: AssetLoadProgress) => void>();

  private decoderCtx: BaseAudioContext | null = null;
  private preloadPromise: Promise<AssetLoadProgress> | null = null;
  private disposed = false;

  private state: AssetLoadProgress = {
    loaded: 0,
    total: 0,
    progress: 0,
    currentAsset: 'Initializing',
    phase: 'idle',
    ready: false,
    elapsedMs: 0,
    failedAssets: [],
  };

  constructor() {
    this.loadingManager = new THREE.LoadingManager();
    this.textureLoader = new THREE.TextureLoader(this.loadingManager);
  }

  /**
   * Initializes Three.js KTX2Loader with Basis Universal GPU transcoding
   * (BC7 / ASTC / ETC2 / S3TC) so `.ktx2` textures remain compressed in VRAM.
   * Requires the transcoder files (`basis_transcoder.js` and `.wasm`) to be
   * hosted under `transcoderPath` (default `/basis/`).
   */
  public configureKtx2(
    renderer: THREE.WebGLRenderer,
    transcoderPath = '/basis/',
  ): this {
    if (this.ktx2Loader) {
      this.ktx2Loader.dispose();
    }
    this.ktx2Loader = new KTX2Loader(this.loadingManager)
      .setTranscoderPath(transcoderPath)
      .detectSupport(renderer);
    return this;
  }

  public onProgress(listener: (state: AssetLoadProgress) => void): () => void {
    this.listeners.add(listener);
    listener({ ...this.state, failedAssets: [...this.state.failedAssets] });
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emitProgress(): void {
    const snapshot: AssetLoadProgress = {
      ...this.state,
      failedAssets: [...this.state.failedAssets],
    };
    this.listeners.forEach((fn) => fn(snapshot));
  }

  /**
   * Registers a texture asset (either an external URL or a procedural factory)
   * to be preloaded and cached under `key`.
   */
  public registerTexture(entry: TextureAssetEntry): this {
    const label = entry.label ?? `Texture: ${entry.key}`;
    const owned = entry.options?.ownedByManager ?? true;
    this.queue.push({
      kind: 'texture',
      key: entry.key,
      label,
      run: async () => {
        if (this.textures.has(entry.key)) return;
        let tex: THREE.Texture;
        if (entry.factory) {
          tex = await entry.factory();
          applyTextureOptions(tex, entry.options);
        } else if (entry.url) {
          tex = await this.loadTextureFromUrl(entry.url, entry.options);
        } else {
          throw new Error(`Texture asset "${entry.key}" requires a url or factory.`);
        }
        if (this.disposed) {
          if (owned) tex.dispose();
          return;
        }
        this.textures.set(entry.key, tex);
        if (owned) {
          this.ownedTextureKeys.add(entry.key);
        }
      },
    });
    return this;
  }

  /**
   * Registers a compressed WebGL texture entry from `asset-manifest.json`.
   * Prefers GPU-compressed `.ktx2` via `KTX2Loader` when configured, and
   * automatically falls back to `.webp` via `TextureLoader` if unavailable.
   */
  public registerCompressedTexture(
    entry: CompressedTextureEntry,
    anisotropy?: number,
  ): this {
    const label = `Compressed Texture: ${entry.key}`;
    const options: TextureAssetOptions = {
      colorSpace:
        entry.colorSpace === 'linear'
          ? THREE.NoColorSpace
          : THREE.SRGBColorSpace,
      anisotropy,
      wrapS: entry.wrapS,
      wrapT: entry.wrapT,
      repeat: entry.repeat,
      ownedByManager: true,
    };

    this.queue.push({
      kind: 'texture',
      key: entry.key,
      label,
      run: async () => {
        if (this.textures.has(entry.key)) return;

        let tex: THREE.Texture | null = null;
        if (this.ktx2Loader && entry.ktx2Url) {
          try {
            tex = await this.loadKtx2FromUrl(entry.ktx2Url, options);
          } catch {
            // Fall back to .webp below if KTX2 transcoder or file fails
          }
        }

        if (!tex && entry.webpUrl) {
          tex = await this.loadTextureFromUrl(entry.webpUrl, options);
        }

        if (!tex) {
          throw new Error(
            `Compressed texture "${entry.key}" has no loadable .ktx2 or .webp source.`,
          );
        }

        if (this.disposed) {
          tex.dispose();
          return;
        }
        this.textures.set(entry.key, tex);
        this.ownedTextureKeys.add(entry.key);
      },
    });
    return this;
  }

  /**
   * Queues all entries from an `asset-manifest.json` produced by
   * `scripts/extract-and-compress-assets.mjs`.
   */
  public queueCompressedManifest(
    manifest: CompressedAssetManifest,
    anisotropy?: number,
  ): this {
    if (!manifest || !Array.isArray(manifest.textures)) return this;
    for (const entry of manifest.textures) {
      if (entry.ktx2Url || entry.webpUrl) {
        this.registerCompressedTexture(entry, anisotropy);
      }
    }
    return this;
  }

  /**
   * Registers a Web Audio asset (either an external audio URL or a procedural
   * AudioBuffer factory) to be preloaded and cached under `key`.
   */
  public registerAudio(entry: AudioAssetEntry): this {
    const label = entry.label ?? `Audio: ${entry.key}`;
    this.queue.push({
      kind: 'audio',
      key: entry.key,
      label,
      run: async () => {
        if (this.audioBuffers.has(entry.key)) return;
        const ctx = this.getOrCreateDecoderContext();
        if (!ctx) return;

        let buffer: AudioBuffer;
        if (entry.factory) {
          buffer = await entry.factory(ctx);
        } else if (entry.url) {
          const response = await fetch(entry.url);
          if (!response.ok) {
            throw new Error(`Failed to fetch audio "${entry.url}" (${response.status})`);
          }
          const arrayBuf = await response.arrayBuffer();
          buffer = await ctx.decodeAudioData(arrayBuf.slice(0));
        } else {
          throw new Error(`Audio asset "${entry.key}" requires a url or factory.`);
        }

        if (!this.disposed) {
          this.audioBuffers.set(entry.key, buffer);
        }
      },
    });
    return this;
  }

  /**
   * Registers a generic async preload task (e.g., botanical library hydration
   * or shader/geometry warmup) that must finish before the game loop starts.
   */
  public registerTask(entry: AsyncTaskEntry): this {
    const label = entry.label ?? entry.key;
    this.queue.push({
      kind: 'task',
      key: entry.key,
      label,
      run: async () => {
        await entry.run();
      },
    });
    return this;
  }

  /**
   * Registers a batch of textures, audio buffers, and preload tasks at once.
   */
  public queueManifest(manifest: AssetManifest): this {
    if (manifest.tasks) {
      for (const task of manifest.tasks) {
        this.registerTask(task);
      }
    }
    if (manifest.textures) {
      for (const tex of manifest.textures) {
        this.registerTexture(tex);
      }
    }
    if (manifest.audio) {
      for (const aud of manifest.audio) {
        this.registerAudio(aud);
      }
    }
    return this;
  }

  private getOrCreateDecoderContext(): BaseAudioContext | null {
    if (!this.decoderCtx) {
      this.decoderCtx = createDecoderAudioContext();
    }
    return this.decoderCtx;
  }

  private loadTextureFromUrl(
    url: string,
    options?: TextureAssetOptions,
  ): Promise<THREE.Texture> {
    return new Promise<THREE.Texture>((resolve, reject) => {
      this.textureLoader.load(
        url,
        async (texture) => {
          applyTextureOptions(texture, {
            colorSpace: THREE.SRGBColorSpace,
            ...options,
          });
          await waitForTextureImageReady(texture);
          assetCacheTelemetry.httpHits++;
          resolve(texture);
        },
        undefined,
        (err) => {
          reject(err instanceof Error ? err : new Error(`Failed to load texture: ${url}`));
        },
      );
    });
  }

  private loadKtx2FromUrl(
    url: string,
    options?: TextureAssetOptions,
  ): Promise<THREE.CompressedTexture> {
    return new Promise<THREE.CompressedTexture>((resolve, reject) => {
      if (!this.ktx2Loader) {
        reject(new Error('KTX2Loader is not configured. Call configureKtx2(renderer) first.'));
        return;
      }
      this.ktx2Loader.load(
        url,
        (texture) => {
          applyTextureOptions(texture, options);
          assetCacheTelemetry.httpHits++;
          resolve(texture);
        },
        undefined,
        (err) => {
          reject(err instanceof Error ? err : new Error(`Failed to load KTX2 texture: ${url}`));
        },
      );
    });
  }

  /**
   * Preloads all queued textures, audio buffers, and tasks, reporting progress
   * incrementally. Safe to call multiple times; returns the same promise while
   * loading or resolves immediately if already loaded and queue is empty.
   */
  public async preloadAll(
    onProgress?: (state: AssetLoadProgress) => void,
  ): Promise<AssetLoadProgress> {
    if (onProgress) {
      this.listeners.add(onProgress);
    }

    if (this.preloadPromise && this.queue.length === 0) {
      return this.preloadPromise;
    }

    const batch = this.queue.splice(0, this.queue.length);
    const startTime = performance.now();

    if (batch.length === 0) {
      this.state = {
        ...this.state,
        progress: 1,
        phase: 'ready',
        ready: true,
        currentAsset: 'Ready',
      };
      this.emitProgress();
      this.preloadPromise = Promise.resolve({ ...this.state });
      return this.preloadPromise;
    }

    const runPromise = (async (): Promise<AssetLoadProgress> => {
      const total = batch.length;
      let loaded = 0;
      const failedAssets: string[] = [...this.state.failedAssets];

      this.state = {
        loaded: 0,
        total,
        progress: 0,
        currentAsset: batch[0].label,
        phase: 'loading',
        ready: false,
        elapsedMs: 0,
        failedAssets,
      };
      this.emitProgress();

      // Run queued items concurrently in small cooperative batches so browser
      // stays responsive while decoding textures & synthesizing audio buffers
      const concurrency = 4;
      let cursor = 0;

      const worker = async () => {
        while (cursor < batch.length && !this.disposed) {
          const item = batch[cursor++];
          this.state = {
            ...this.state,
            currentAsset: item.label,
            elapsedMs: Number((performance.now() - startTime).toFixed(1)),
          };
          this.emitProgress();

          try {
            await item.run();
          } catch {
            failedAssets.push(item.key);
          } finally {
            loaded++;
            this.state = {
              loaded,
              total,
              progress: total > 0 ? loaded / total : 1,
              currentAsset: item.label,
              phase: loaded >= total ? 'ready' : 'loading',
              ready: loaded >= total,
              elapsedMs: Number((performance.now() - startTime).toFixed(1)),
              failedAssets: [...failedAssets],
            };
            this.emitProgress();
          }
        }
      };

      const workers = Array.from(
        { length: Math.min(concurrency, batch.length) },
        () => worker(),
      );
      await Promise.all(workers);

      this.state = {
        ...this.state,
        loaded,
        total,
        progress: 1,
        phase: 'ready',
        ready: true,
        currentAsset: 'Assets Preloaded',
        elapsedMs: Number((performance.now() - startTime).toFixed(1)),
        failedAssets: [...failedAssets],
      };
      this.emitProgress();
      return { ...this.state };
    })();

    this.preloadPromise = runPromise;
    return runPromise;
  }

  /**
   * Scans every material inside a Three.js scene graph, waits for all async
   * HTMLImageElement-backed textures (such as dynamically imported bark/foliage
   * maps) to finish decoding, and optionally uploads them to the GPU via
   * `renderer.initTexture()` so the opening game loop frame has zero glitches.
   */
  public async awaitSceneTexturesReady(
    root: THREE.Object3D,
    renderer?: THREE.WebGLRenderer,
    isSoftwareGl = false,
    timeoutMs = 3500,
  ): Promise<number> {
    if (this.disposed) return 0;

    const uniqueTextures = new Set<THREE.Texture>();
    const collectFromMaterial = (mat: THREE.Material | null | undefined) => {
      if (!mat) return;
      const rec = mat as unknown as Record<string, unknown>;
      for (let i = 0; i < MATERIAL_TEXTURE_SLOTS.length; i++) {
        const tex = rec[MATERIAL_TEXTURE_SLOTS[i]];
        if (tex && tex instanceof THREE.Texture) {
          uniqueTextures.add(tex);
        }
      }
    };

    root.traverse((obj) => {
      const renderable = obj as THREE.Mesh;
      if (renderable.material) {
        if (Array.isArray(renderable.material)) {
          for (let i = 0; i < renderable.material.length; i++) {
            collectFromMaterial(renderable.material[i]);
          }
        } else {
          collectFromMaterial(renderable.material);
        }
      }
    });

    if (root instanceof THREE.Scene && root.environment instanceof THREE.Texture) {
      uniqueTextures.add(root.environment);
    }

    const textureList = Array.from(uniqueTextures);
    await Promise.all(
      textureList.map((tex) => waitForTextureImageReady(tex, timeoutMs)),
    );

    if (this.disposed) return textureList.length;

    // Pre-upload decoded textures to VRAM on hardware GPUs to eliminate first-frame hitch
    if (renderer && !isSoftwareGl && typeof renderer.initTexture === 'function') {
      for (let i = 0; i < textureList.length; i++) {
        const tex = textureList[i];
        if (tex.image) {
          try {
            renderer.initTexture(tex);
          } catch {
            // Ignore non-uploadable render target textures
          }
        }
      }
    }

    return textureList.length;
  }

  public waitUntilReady(): Promise<AssetLoadProgress> {
    if (this.state.ready && this.queue.length === 0) {
      return Promise.resolve({ ...this.state });
    }
    return this.preloadAll();
  }

  public isReady(): boolean {
    return this.state.ready && this.queue.length === 0;
  }

  public getProgress(): AssetLoadProgress {
    return { ...this.state, failedAssets: [...this.state.failedAssets] };
  }

  public getTexture<T extends THREE.Texture = THREE.Texture>(
    key: string,
  ): T | undefined {
    return this.textures.get(key) as T | undefined;
  }

  public hasTexture(key: string): boolean {
    return this.textures.has(key);
  }

  public getAudioBuffer(key: string): AudioBuffer | undefined {
    return this.audioBuffers.get(key);
  }

  public hasAudioBuffer(key: string): boolean {
    return this.audioBuffers.has(key);
  }

  public getAllAudioBuffers(): ReadonlyMap<string, AudioBuffer> {
    return this.audioBuffers;
  }

  public getStats(): AssetManagerStats {
    return {
      textureCount: this.textures.size,
      audioCount: this.audioBuffers.size,
      ready: this.isReady(),
      loadTimeMs: this.state.elapsedMs,
      failedCount: this.state.failedAssets.length,
    };
  }

  /**
   * Releases ownership of a cached texture (e.g., when another system such as
   * WebGLRenderCore takes lifecycle ownership for dynamic quality resizing).
   */
  public releaseTextureOwnership(key: string): void {
    this.ownedTextureKeys.delete(key);
  }

  public dispose(): void {
    this.disposed = true;
    this.queue.length = 0;
    this.listeners.clear();

    this.ownedTextureKeys.forEach((key) => {
      const tex = this.textures.get(key);
      if (tex) {
        tex.dispose();
      }
    });
    this.ownedTextureKeys.clear();
    this.textures.clear();
    this.audioBuffers.clear();

    if (this.ktx2Loader) {
      this.ktx2Loader.dispose();
      this.ktx2Loader = null;
    }

    if (
      this.decoderCtx &&
      'close' in this.decoderCtx &&
      typeof this.decoderCtx.close === 'function'
    ) {
      const closable = this.decoderCtx as AudioContext;
      closable.close().catch(() => {});
    }
    this.decoderCtx = null;
  }
}
