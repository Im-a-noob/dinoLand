#!/usr/bin/env node
/**
 * Dino Simulator — WebGL Asset Extraction & Compression Pipeline
 *
 * Extracts raster textures from Dino Simulator (bundled @dgreenheck/ez-tree bark/leaf
 * assets, browser-exported procedural PBR maps, or custom raw texture folders) and
 * compresses them into WebGL-optimized `.ktx2` (Basis Universal ETC1S / UASTC) and
 * `.webp` formats, emitting a ready-to-load `asset-manifest.json`.
 *
 * Usage:
 *   node scripts/extract-and-compress-assets.mjs [options]
 *
 * Options:
 *   --input <dir>        Source directory of PNG/JPG/TGA/BMP textures (optional; repeatable)
 *   --output <dir>       Output directory (default: public/assets/compressed)
 *   --formats <list>     Comma-separated formats: ktx2,webp (default: ktx2,webp)
 *   --max-size <px>      Max power-of-two edge length for resizing (default: 1024)
 *   --quality <1-100>    WebP lossy quality for sRGB albedo maps (default: 84)
 *   --no-eztree          Skip extracting bundled @dgreenheck/ez-tree textures
 *   --dry-run            Audit assets & estimate VRAM savings without writing files
 *   --help               Show this help message
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const SUPPORTED_RASTER_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.bmp', '.tga']);

const DATA_MAP_PATTERNS = [
  /normal/i,
  /nrm/i,
  /bump/i,
  /rough/i,
  /metal/i,
  /orm/i,
  /arm/i,
  /ao/i,
  /occlusion/i,
  /cavity/i,
  /height/i,
  /disp/i,
  /mask/i,
  /thickness/i,
];

const NORMAL_MAP_PATTERNS = [/normal/i, /nrm/i, /_n\./i];

function parseArgs(argv) {
  const opts = {
    inputs: [],
    output: 'public/assets/compressed',
    formats: new Set(['ktx2', 'webp']),
    maxSize: 1024,
    quality: 84,
    extractEzTree: true,
    dryRun: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      opts.help = true;
    } else if (arg === '--dry-run') {
      opts.dryRun = true;
    } else if (arg === '--no-eztree') {
      opts.extractEzTree = false;
    } else if (arg === '--input' && argv[i + 1]) {
      opts.inputs.push(argv[++i]);
    } else if (arg.startsWith('--input=')) {
      opts.inputs.push(arg.slice('--input='.length));
    } else if (arg === '--output' && argv[i + 1]) {
      opts.output = argv[++i];
    } else if (arg.startsWith('--output=')) {
      opts.output = arg.slice('--output='.length);
    } else if (arg === '--formats' && argv[i + 1]) {
      opts.formats = new Set(
        argv[++i]
          .split(',')
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean),
      );
    } else if (arg.startsWith('--formats=')) {
      opts.formats = new Set(
        arg
          .slice('--formats='.length)
          .split(',')
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean),
      );
    } else if (arg === '--max-size' && argv[i + 1]) {
      opts.maxSize = clampInt(Number(argv[++i]), 64, 4096, 1024);
    } else if (arg.startsWith('--max-size=')) {
      opts.maxSize = clampInt(Number(arg.slice('--max-size='.length)), 64, 4096, 1024);
    } else if (arg === '--quality' && argv[i + 1]) {
      opts.quality = clampInt(Number(argv[++i]), 1, 100, 84);
    } else if (arg.startsWith('--quality=')) {
      opts.quality = clampInt(Number(arg.slice('--quality='.length)), 1, 100, 84);
    }
  }
  return opts;
}

function clampInt(val, min, max, fallback) {
  if (!Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, Math.round(val)));
}

function hasBinary(binName) {
  try {
    execFileSync(process.platform === 'win32' ? 'where' : 'which', [binName], {
      stdio: 'ignore',
    });
    return true;
  } catch {
    return false;
  }
}

function isPowerOfTwo(n) {
  return n > 0 && (n & (n - 1)) === 0;
}

function nearestPowerOfTwo(n, maxSize) {
  const clamped = Math.max(64, Math.min(maxSize, n));
  let p = 64;
  while (p * 2 <= clamped) {
    p *= 2;
  }
  return p;
}

/**
 * Lightweight header reader for PNG & JPEG dimensions (zero external dependencies).
 */
function readImageDimensions(filePath) {
  try {
    const fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(64);
    fs.readSync(fd, buf, 0, 64, 0);
    fs.closeSync(fd);

    // PNG signature: 89 50 4E 47 0D 0A 1A 0A, IHDR width/height at offset 16..23
    if (
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47
    ) {
      return {
        width: buf.readUInt32BE(16),
        height: buf.readUInt32BE(20),
      };
    }

    // JPEG SOF marker scan
    if (buf[0] === 0xff && buf[1] === 0xd8) {
      const full = fs.readFileSync(filePath);
      let offset = 2;
      while (offset + 9 < full.length) {
        if (full[offset] !== 0xff) break;
        const marker = full[offset + 1];
        const segLen = full.readUInt16BE(offset + 2);
        if (
          (marker >= 0xc0 && marker <= 0xc3) ||
          (marker >= 0xc5 && marker <= 0xc7) ||
          (marker >= 0xc9 && marker <= 0xcb) ||
          (marker >= 0xcd && marker <= 0xcf)
        ) {
          return {
            height: full.readUInt16BE(offset + 5),
            width: full.readUInt16BE(offset + 7),
          };
        }
        offset += 2 + segLen;
      }
    }
  } catch {
    // Fallback unknown dimensions
  }
  return { width: 512, height: 512 };
}

function classifyTextureRole(relPath) {
  const isNormal = NORMAL_MAP_PATTERNS.some((rx) => rx.test(relPath));
  if (isNormal) {
    return {
      role: 'normal',
      colorSpace: 'linear',
      ktxMode: 'uastc',
      webpLossless: true,
    };
  }
  const isData = DATA_MAP_PATTERNS.some((rx) => rx.test(relPath));
  if (isData) {
    return {
      role: 'data',
      colorSpace: 'linear',
      ktxMode: 'uastc',
      webpLossless: true,
    };
  }
  return {
    role: 'albedo',
    colorSpace: 'srgb',
    ktxMode: 'etc1s',
    webpLossless: false,
  };
}

function walkRasterFiles(rootDir, baseDir = rootDir, out = []) {
  if (!fs.existsSync(rootDir)) return out;
  const entries = fs.readdirSync(rootDir, { withFileTypes: true });
  for (const entry of entries) {
    const abs = path.join(rootDir, entry.name);
    if (entry.isDirectory()) {
      walkRasterFiles(abs, baseDir, out);
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (SUPPORTED_RASTER_EXTS.has(ext)) {
        out.push({
          absPath: abs,
          relPath: path.relative(baseDir, abs).replace(/\\/g, '/'),
          sourceGroup: path.basename(baseDir),
        });
      }
    }
  }
  return out;
}

/**
 * Extracts inline base64 data-URI PNG/JPEG textures bundled inside JS files
 * (such as @dgreenheck/ez-tree's Vite/Rollup inlined bark & leaf textures)
 * into a staging directory so toktx & cwebp can compress them.
 */
function extractEmbeddedEzTreeTextures(stagingDir, dryRun) {
  const ezTreeDir = path.resolve('node_modules/@dgreenheck/ez-tree');
  if (!fs.existsSync(ezTreeDir)) {
    return [];
  }

  const extracted = [];

  // 1. Prefer clean source library assets (bark & leaves) when shipped directly
  const libAssetsDir = path.join(ezTreeDir, 'src/lib/assets');
  if (fs.existsSync(libAssetsDir)) {
    const directFiles = walkRasterFiles(libAssetsDir, libAssetsDir);
    for (const f of directFiles) {
      extracted.push({
        absPath: f.absPath,
        relPath: `ez-tree/${f.relPath}`,
        sourceGroup: 'ez-tree',
      });
    }
    if (extracted.length > 0) {
      return extracted;
    }
  }

  // 2. Fallback: scan bundled JS modules for data:image/(png|jpeg|webp);base64,... assets
  const bundleCandidates = [
    path.join(ezTreeDir, 'build/ez-tree.es.js'),
    path.join(ezTreeDir, 'dist/ez-tree.es.js'),
    path.join(ezTreeDir, 'build/ez-tree.umd.js'),
  ].filter((p) => fs.existsSync(p));

  const dataUriRegex =
    /data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]{128,})/g;

  let embedIndex = 0;
  for (const bundlePath of bundleCandidates) {
    const src = fs.readFileSync(bundlePath, 'utf8');
    let match;
    while ((match = dataUriRegex.exec(src)) !== null) {
      const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
      const b64 = match[2];
      // Attempt to infer semantic name from nearby source identifier
      const lookback = src.slice(Math.max(0, match.index - 140), match.index);
      const nameMatch = lookback.match(
        /([a-zA-Z0-9_-]*(?:bark|leaf|leaves|pine|oak|birch|willow|ash|aspen|normal|rough|ao|color)[a-zA-Z0-9_-]*)/i,
      );
      const baseName = nameMatch
        ? nameMatch[1].toLowerCase()
        : `ez_tree_embedded_${String(++embedIndex).padStart(2, '0')}`;
      const relPath = `ez-tree/${baseName}_${embedIndex}.${ext}`;
      const destPath = path.join(stagingDir, relPath);

      if (!dryRun) {
        fs.mkdirSync(path.dirname(destPath), { recursive: true });
        fs.writeFileSync(destPath, Buffer.from(b64, 'base64'));
      }
      extracted.push({
        absPath: destPath,
        relPath,
        sourceGroup: 'ez-tree-embedded',
        estimatedBytes: Math.floor((b64.length * 3) / 4),
      });
    }
    if (extracted.length > 0) break; // Avoid duplicating ES + UMD bundles
  }

  return extracted;
}

function toAssetKey(relPath) {
  return relPath
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-zA-Z0-9/_-]+/g, '_')
    .replace(/^\/+/, '');
}

function estimateRgbaVramBytes(width, height, withMipmaps = true) {
  const base = width * height * 4;
  return withMipmaps ? Math.round(base * 1.333) : base;
}

function estimateKtx2VramBytes(width, height, ktxMode) {
  // ETC1S / BC1 / ETC2 (~0.5 bytes/px) vs UASTC / BC7 / ASTC 4x4 (~1 byte/px) + mipmaps
  const bpp = ktxMode === 'etc1s' ? 0.5 : 1.0;
  return Math.round(width * height * bpp * 1.333);
}

function compressToKtx2(srcPath, outPath, meta, targetW, targetH) {
  const args = [
    '--t2', // KTX2 container
    '--genmipmap',
    '--assign_oetf',
    meta.colorSpace === 'srgb' ? 'srgb' : 'linear',
  ];

  if (meta.ktxMode === 'uastc') {
    args.push(
      '--encode',
      'uastc',
      '--uastc_quality',
      '2',
      '--zcmp',
      '18',
    );
    if (meta.role === 'normal') {
      args.push('--normal_mode', '--normalize');
    }
  } else {
    args.push(
      '--encode',
      'etc1s',
      '--clevel',
      '3',
      '--qlevel',
      '180',
    );
  }

  if (targetW && targetH) {
    args.push('--resize', `${targetW}x${targetH}`);
  }

  args.push(outPath, srcPath);
  execFileSync('toktx', args, { stdio: 'pipe' });
}

function compressToWebp(
  srcPath,
  outPath,
  meta,
  quality,
  targetW,
  targetH,
  backend,
) {
  if (backend === 'cwebp') {
    const args = [];
    if (meta.webpLossless) {
      args.push('-lossless', '-z', '9');
    } else {
      args.push('-q', String(quality), '-m', '6');
    }
    if (targetW && targetH) {
      args.push('-resize', String(targetW), String(targetH));
    }
    args.push(srcPath, '-o', outPath);
    execFileSync('cwebp', args, { stdio: 'pipe' });
    return;
  }

  if (backend === 'ffmpeg') {
    const args = ['-y', '-i', srcPath];
    if (targetW && targetH) {
      args.push('-vf', `scale=${targetW}:${targetH}:flags=lanczos`);
    }
    if (meta.webpLossless) {
      args.push('-lossless', '1', '-compression_level', '6');
    } else {
      args.push('-quality', String(quality), '-compression_level', '6');
    }
    args.push(outPath);
    execFileSync('ffmpeg', args, { stdio: 'pipe' });
  }
}

function formatKb(bytes) {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function printHelp() {
  console.log(`
Dino Simulator — WebGL Asset Extraction & Compression CLI

Usage:
  node scripts/extract-and-compress-assets.mjs [options]

Options:
  --input <dir>        Source directory of PNG/JPG/BMP/TGA textures (repeatable)
  --output <dir>       Output directory (default: public/assets/compressed)
  --formats <list>     Comma-separated: ktx2,webp (default: ktx2,webp)
  --max-size <px>      Max power-of-two dimension (default: 1024)
  --quality <1-100>    WebP quality for sRGB color textures (default: 84)
  --no-eztree          Skip extracting bundled @dgreenheck/ez-tree bark/leaf maps
  --dry-run            Audit & print VRAM/size estimates without writing outputs
  --help               Display this help text

Examples:
  node scripts/extract-and-compress-assets.mjs --dry-run
  node scripts/extract-and-compress-assets.mjs --input raw-assets --formats ktx2,webp
  node scripts/extract-and-compress-assets.mjs --input exported-dino-textures --max-size 512
`);
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return;
  }

  const hasToktx = hasBinary('toktx');
  const hasCwebp = hasBinary('cwebp');
  const hasFfmpeg = hasBinary('ffmpeg');
  const webpBackend = hasCwebp ? 'cwebp' : hasFfmpeg ? 'ffmpeg' : null;

  console.log('\n=== Dino Simulator WebGL Asset Compression Pipeline ===');
  console.log(
    `Encoders detected: toktx (KTX2)=${hasToktx ? 'YES' : 'NO'}, cwebp=${hasCwebp ? 'YES' : 'NO'}, ffmpeg=${hasFfmpeg ? 'YES' : 'NO'}`,
  );

  const outputRoot = path.resolve(opts.output);
  const stagingDir = path.join(outputRoot, '.staging-extracted');

  const discovered = [];

  if (opts.extractEzTree) {
    const ezAssets = extractEmbeddedEzTreeTextures(stagingDir, opts.dryRun);
    discovered.push(...ezAssets);
  }

  // Also check default raw-assets folder if no --input was provided
  const inputDirs =
    opts.inputs.length > 0
      ? opts.inputs
      : fs.existsSync(path.resolve('raw-assets'))
        ? ['raw-assets']
        : [];

  for (const dir of inputDirs) {
    const absDir = path.resolve(dir);
    discovered.push(...walkRasterFiles(absDir, absDir));
  }

  if (discovered.length === 0) {
    console.log('\nNo raster source textures found.');
    console.log(
      'Tip: Export live procedural dinosaur PBR maps via extractSceneTextures() or pass --input <folder-with-pngs>.',
    );
    return;
  }

  if (!opts.dryRun) {
    fs.mkdirSync(outputRoot, { recursive: true });
  }

  const manifestEntries = [];
  let totalSourceBytes = 0;
  let totalWebpBytes = 0;
  let totalKtx2Bytes = 0;
  let totalRgbaVramBytes = 0;
  let totalKtx2VramBytes = 0;

  for (const item of discovered) {
    const existsOnDisk = fs.existsSync(item.absPath);
    const srcBytes = existsOnDisk
      ? fs.statSync(item.absPath).size
      : item.estimatedBytes ?? 0;
    const dims = existsOnDisk
      ? readImageDimensions(item.absPath)
      : { width: 512, height: 512 };
    const meta = classifyTextureRole(item.relPath);
    const key = toAssetKey(item.relPath);

    const needsResize =
      dims.width > opts.maxSize ||
      dims.height > opts.maxSize ||
      !isPowerOfTwo(dims.width) ||
      !isPowerOfTwo(dims.height);
    const targetW = needsResize
      ? nearestPowerOfTwo(dims.width, opts.maxSize)
      : dims.width;
    const targetH = needsResize
      ? nearestPowerOfTwo(dims.height, opts.maxSize)
      : dims.height;

    const rgbaVram = estimateRgbaVramBytes(targetW, targetH, true);
    const ktx2Vram = estimateKtx2VramBytes(targetW, targetH, meta.ktxMode);

    totalSourceBytes += srcBytes;
    totalRgbaVramBytes += rgbaVram;
    totalKtx2VramBytes += ktx2Vram;

    const entry = {
      key,
      role: meta.role,
      colorSpace: meta.colorSpace,
      width: targetW,
      height: targetH,
      ktxMode: meta.ktxMode,
      sourceBytes: srcBytes,
      rgbaVramBytes: rgbaVram,
      ktx2VramBytes: ktx2Vram,
      ktx2Url: null,
      webpUrl: null,
    };

    const publicRelBase = path
      .relative(path.resolve('public'), outputRoot)
      .replace(/\\/g, '/');
    const urlPrefix = publicRelBase.startsWith('..')
      ? ''
      : `/${publicRelBase}`;

    if (opts.formats.has('ktx2') && hasToktx && !opts.dryRun && existsOnDisk) {
      const ktxOut = path.join(outputRoot, `${key}.ktx2`);
      fs.mkdirSync(path.dirname(ktxOut), { recursive: true });
      try {
        compressToKtx2(
          item.absPath,
          ktxOut,
          meta,
          needsResize ? targetW : null,
          needsResize ? targetH : null,
        );
        const ktxSize = fs.statSync(ktxOut).size;
        totalKtx2Bytes += ktxSize;
        entry.ktx2Url = `${urlPrefix}/${key}.ktx2`;
        entry.ktx2Bytes = ktxSize;
      } catch (err) {
        console.warn(`  [warn] toktx failed for ${key}: ${err.message}`);
      }
    }

    if (opts.formats.has('webp') && webpBackend && !opts.dryRun && existsOnDisk) {
      const webpOut = path.join(outputRoot, `${key}.webp`);
      fs.mkdirSync(path.dirname(webpOut), { recursive: true });
      try {
        compressToWebp(
          item.absPath,
          webpOut,
          meta,
          opts.quality,
          needsResize ? targetW : null,
          needsResize ? targetH : null,
          webpBackend,
        );
        const webpSize = fs.statSync(webpOut).size;
        totalWebpBytes += webpSize;
        entry.webpUrl = `${urlPrefix}/${key}.webp`;
        entry.webpBytes = webpSize;
      } catch (err) {
        console.warn(`  [warn] ${webpBackend} failed for ${key}: ${err.message}`);
      }
    }

    manifestEntries.push(entry);
    console.log(
      `  • ${key} [${meta.role}/${meta.colorSpace}] ${dims.width}x${dims.height} -> ${targetW}x${targetH} | src=${formatKb(srcBytes)} | VRAM: ${formatKb(rgbaVram)} -> ${formatKb(ktx2Vram)} (${meta.ktxMode.toUpperCase()})`,
    );
  }

  // Clean up temporary extracted staging folder
  if (!opts.dryRun && fs.existsSync(stagingDir)) {
    fs.rmSync(stagingDir, { recursive: true, force: true });
  }

  const vramSavingsPct =
    totalRgbaVramBytes > 0
      ? (((totalRgbaVramBytes - totalKtx2VramBytes) / totalRgbaVramBytes) * 100).toFixed(1)
      : '0.0';

  if (!opts.dryRun) {
    const manifestPath = path.join(outputRoot, 'asset-manifest.json');
    const manifest = {
      version: 1,
      generatedAt: new Date().toISOString(),
      summary: {
        textureCount: manifestEntries.length,
        totalSourceBytes,
        totalWebpBytes,
        totalKtx2Bytes,
        totalRgbaVramBytes,
        totalKtx2VramBytes,
        estimatedVramSavingsPct: Number(vramSavingsPct),
      },
      textures: manifestEntries,
    };
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');
    console.log(`\nWrote manifest: ${manifestPath}`);
  }

  console.log('\n--- Compression & VRAM Summary ---');
  console.log(`Textures audited:   ${manifestEntries.length}`);
  console.log(`Source disk total:  ${formatKb(totalSourceBytes)}`);
  if (totalWebpBytes > 0) {
    console.log(`WebP disk total:    ${formatKb(totalWebpBytes)}`);
  }
  if (totalKtx2Bytes > 0) {
    console.log(`KTX2 disk total:    ${formatKb(totalKtx2Bytes)}`);
  }
  console.log(
    `Estimated GPU VRAM: ${formatKb(totalRgbaVramBytes)} (RGBA8) -> ${formatKb(totalKtx2VramBytes)} (KTX2 GPU-compressed, -${vramSavingsPct}%)`,
  );

  if (opts.formats.has('ktx2') && !hasToktx) {
    console.log(
      '\n[Install toktx for .ktx2]: https://github.com/KhronosGroup/KTX-Software/releases (macOS: `brew install ktx-software`)',
    );
  }
  if (opts.formats.has('webp') && !webpBackend) {
    console.log(
      '[Install cwebp for .webp]: https://developers.google.com/speed/webp/download (macOS: `brew install webp`, Ubuntu: `apt install webp`)',
    );
  }
}

main();
