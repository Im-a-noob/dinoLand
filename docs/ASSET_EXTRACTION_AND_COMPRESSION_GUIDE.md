# Dino Simulator — WebGL Asset Extraction & Compression Guide (`.ktx2` & `.webp`)

This guide explains how to extract raster and procedural PBR textures from **Dino Simulator**, compress them into **WebGL-optimized `.ktx2` (Basis Universal)** and **`.webp`** formats, and load them through `GameAssetManager` for faster startup, lower GPU VRAM usage, and zero first-frame texture hitches.

---

## 1. Why `.ktx2` + `.webp`?

| Format | Download Size | GPU VRAM Usage (1024×1024 w/ Mips) | Main-Thread Decode | Best Use Case |
| --- | --- | --- | --- | --- |
| **PNG (Uncompressed RGBA8)** | ~900 KB | **5.33 MB** | Slow (blocks main thread) | Authoring / source master only |
| **WebP (`.webp`)** | ~120 KB (**-86%**) | **5.33 MB** *(decompresses to RGBA8 on GPU)* | Fast browser decode | Universal fallback, UI sprites, quick web delivery |
| **KTX2 Basis Universal (`.ktx2`)** | ~140–240 KB (**-78%**) | **0.67–1.33 MB** (**-75% to -87% VRAM**) | Worker thread transcode | **Primary WebGL 3D textures** (transcodes directly to GPU-native BC7, ASTC, or ETC2) |

> **Key WebGL Insight:** `.webp` shrinks network transfer, but the GPU still expands it to 32-bit uncompressed RGBA8 in VRAM. **`.ktx2` stays compressed inside GPU VRAM** and includes pre-baked mipmaps, cutting texture memory bandwidth by 4×–8× on both desktop and mobile GPUs.

---

## 2. PBR Channel & Color-Space Rules

Never compress all PBR maps with the same encoder preset:

1. **Albedo / Diffuse / Emissive Maps (`map`, `emissiveMap`)**
   - **Color Space:** `THREE.SRGBColorSpace` (`--assign_oetf srgb`)
   - **KTX2 Mode:** **ETC1S** (`--encode etc1s --clevel 3 --qlevel 180 --genmipmap`) — smallest file size and ~0.5 bytes/pixel in VRAM.
   - **WebP Mode:** Lossy `-q 84 -m 6`.

2. **Normal Maps (`normalMap`)**
   - **Color Space:** Linear (`THREE.NoColorSpace`, `--assign_oetf linear`)
   - **KTX2 Mode:** **UASTC + Zstd** (`--encode uastc --uastc_quality 2 --zcmp 18 --genmipmap --normal_mode --normalize`) — preserves smooth tangent-space lighting without blocky compression artifacts.
   - **WebP Mode:** **Lossless** (`-lossless -z 9`) — lossy chroma subsampling corrupts normal vectors.

3. **Roughness / Metalness / Cavity AO / Masks (`roughnessMap`, `aoMap`, `alphaMap`)**
   - **Color Space:** Linear (`THREE.NoColorSpace`, `--assign_oetf linear`)
   - **KTX2 Mode:** **UASTC + Zstd** (`--encode uastc --uastc_quality 2 --zcmp 18 --genmipmap`).
   - **WebP Mode:** Lossless or high-quality (`-q 95`).

4. **Dimensions:** Always enforce **Power-of-Two (PoT)** dimensions (`256`, `512`, `1024`) for repeating terrain/skin maps so WebGL2 mipmapping and anisotropic filtering work at peak hardware efficiency.

---

## 3. Extracting Assets from Dino Simulator

Dino Simulator combines two texture sources:

### A. Bundled World & Botanical Assets (`@dgreenheck/ez-tree` & custom folders)
The CLI script `scripts/extract-and-compress-assets.mjs` automatically scans `node_modules/@dgreenheck/ez-tree` (including base64-inlined bark and leaf cutout maps) as well as any custom folder passed via `--input`.

### B. Live Procedural Dinosaur PBR Maps (Skin, Normal, Roughness, AO)
Dinosaur skins and terrain maps are generated onto HTML5 Canvases at runtime. To export them from the live 3D scene for offline `.ktx2` baking, use `lib/dino/assetExtractor.ts`:

```ts
import {
  extractSceneTextures,
  downloadExtractedTexture,
} from '@/lib/dino/assetExtractor';

// Export as lossless PNGs to feed into toktx (.ktx2) or directly as .webp
const report = await extractSceneTextures(engine.core.scene, {
  format: 'png', // or 'webp'
  maxSize: 1024,
});

console.log(
  `Extracted ${report.textures.length} textures — KTX2 saves ~${report.estimatedVramSavingsPct}% VRAM`,
);

// Download extracted textures into a local `raw-assets/` folder
report.textures.forEach(downloadExtractedTexture);
```

---

## 4. Compressing Assets with the CLI Script

### Step 1: Install Compression Binaries (Local Machine / CI)
- **KTX2 (`toktx`)**: Install [Khronos KTX-Software](https://github.com/KhronosGroup/KTX-Software/releases)
  - macOS: `brew install ktx-software`
  - Linux/Windows: Download release package and add `toktx` to `PATH`.
- **WebP (`cwebp` or `ffmpeg`)**:
  - macOS: `brew install webp`
  - Ubuntu/Debian: `sudo apt-get install webp`

### Step 2: Audit Assets First (`--dry-run`)
Inspect dimensions, color-space classification, and projected GPU VRAM savings without writing files:

```bash
node scripts/extract-and-compress-assets.mjs --dry-run
```

### Step 3: Extract & Compress to `.ktx2` + `.webp`
```bash
# Extract bundled tree textures + any PNGs in ./raw-assets
node scripts/extract-and-compress-assets.mjs \
  --input raw-assets \
  --output public/assets/compressed \
  --formats ktx2,webp \
  --max-size 1024 \
  --quality 84
```

This generates:
- `public/assets/compressed/**/*.ktx2` (GPU-compressed Basis Universal textures with mipmaps)
- `public/assets/compressed/**/*.webp` (universal lightweight fallback textures)
- `public/assets/compressed/asset-manifest.json` (typed metadata manifest for `GameAssetManager`)

---

## 5. Loading Compressed `.ktx2` / `.webp` Textures in `GameAssetManager`

`GameAssetManager` (`lib/dino/assetManager.ts`) supports Three.js `KTX2Loader` with automatic fallback to `.webp` when a `.ktx2` transcoder or file is unavailable:

```ts
import { GameAssetManager, CompressedAssetManifest } from '@/lib/dino/assetManager';

const assets = new GameAssetManager();

// 1. Detect GPU compressed texture support (BC7 / ASTC / ETC2 / S3TC)
// Copy Three.js basis transcoder files from:
//   node_modules/three/examples/jsm/libs/basis/ -> public/basis/
assets.configureKtx2(renderer, '/basis/');

// 2. Load the generated manifest and queue all compressed textures
const manifest: CompressedAssetManifest = await fetch(
  '/assets/compressed/asset-manifest.json',
).then((r) => r.json());

assets.queueCompressedManifest(manifest, renderer.capabilities.getMaxAnisotropy());

// 3. Preload before starting the game loop
await assets.preloadAll((progress) => {
  console.log(`${Math.round(progress.progress * 100)}% — ${progress.currentAsset}`);
});

// 4. Access ready-to-bind GPU textures by key
const barkAlbedo = assets.getTexture('ez-tree/bark/pine_color_1k');
```

### Deploying the Basis Universal Transcoder Files
To enable `.ktx2` decoding in production without external CDN dependencies, copy the WASM transcoder shipped inside Three.js into `public/basis/`:

```bash
mkdir -p public/basis
cp node_modules/three/examples/jsm/libs/basis/basis_transcoder.js public/basis/
cp node_modules/three/examples/jsm/libs/basis/basis_transcoder.wasm public/basis/
```
