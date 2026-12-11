#!/usr/bin/env node
/**
 * Dino3D — Procedural Island Map & Asset Bundle Generator CLI
 *
 * Generates a complete, self-contained map bundle matching the Dino Simulator architecture:
 *   - island.glb              (sculpted terrain + vertex-colored landmarks)
 *   - island_shadow.glb       (lightweight shadow-proxy geometry)
 *   - tile.json               (biomes, shrines, landmarks, zone manifests & stats)
 *   - tile.navmesh.start.txt  (connected walkable grid + A* height data)
 *
 * Usage:
 *   node scripts/generate-island-map.mjs [options]
 *
 * Options:
 *   --seed <number>       World generation seed (default: 133742)
 *   --preset <name>       classic | archipelago | volcanic_basin (default: classic)
 *   --segments <number>   Terrain grid subdivisions (default: 112)
 *   --out <dir>           Output directory (default: public/assets/maps/default)
 *   --help                Show usage help
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { registerHooks } from 'node:module';
import ts from 'typescript';

// 1. Node FileReader polyfill so Three.js GLTFExporter works outside the browser
if (typeof globalThis.FileReader === 'undefined') {
  globalThis.FileReader = class NodeFileReader {
    result = null;
    onloadend = null;
    onload = null;
    onerror = null;

    readAsArrayBuffer(blob) {
      blob
        .arrayBuffer()
        .then((buf) => {
          this.result = buf;
          this.onload?.({ target: this });
          this.onloadend?.({ target: this });
        })
        .catch((err) => {
          this.onerror?.(err);
        });
    }

    readAsDataURL(blob) {
      blob
        .arrayBuffer()
        .then((buf) => {
          const b64 = Buffer.from(buf).toString('base64');
          this.result = `data:${blob.type || 'application/octet-stream'};base64,${b64}`;
          this.onload?.({ target: this });
          this.onloadend?.({ target: this });
        })
        .catch((err) => {
          this.onerror?.(err);
        });
    }
  };
}

// 2. Synchronous TypeScript loader hook for importing lib/dino/terrain/*.ts directly
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      (specifier.startsWith('./') || specifier.startsWith('../')) &&
      context.parentURL?.startsWith('file://') &&
      !specifier.endsWith('.js') &&
      !specifier.endsWith('.mjs') &&
      !specifier.endsWith('.ts')
    ) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const tsCandidate = path.resolve(parentDir, `${specifier}.ts`);
      if (fs.existsSync(tsCandidate)) {
        return {
          shortCircuit: true,
          url: pathToFileURL(tsCandidate).href,
        };
      }
      const indexCandidate = path.resolve(parentDir, specifier, 'index.ts');
      if (fs.existsSync(indexCandidate)) {
        return {
          shortCircuit: true,
          url: pathToFileURL(indexCandidate).href,
        };
      }
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.startsWith('file://') && url.endsWith('.ts')) {
      const filePath = fileURLToPath(url);
      const source = fs.readFileSync(filePath, 'utf8');
      const transpiled = ts.transpileModule(source, {
        fileName: filePath,
        compilerOptions: {
          module: ts.ModuleKind.ESNext,
          target: ts.ScriptTarget.ES2022,
          moduleResolution: ts.ModuleResolutionKind.Bundler,
          esModuleInterop: true,
        },
      });
      return {
        shortCircuit: true,
        format: 'module',
        source: transpiled.outputText,
      };
    }
    return nextLoad(url, context);
  },
});

function parseArgs(argv) {
  const opts = {
    seed: 133742,
    preset: 'classic',
    segments: 112,
    out: path.join(projectRoot, 'public', 'assets', 'maps', 'default'),
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      opts.help = true;
    } else if (arg === '--seed' && argv[i + 1]) {
      opts.seed = Number(argv[++i]) || 133742;
    } else if (arg === '--preset' && argv[i + 1]) {
      opts.preset = argv[++i];
    } else if (arg === '--segments' && argv[i + 1]) {
      opts.segments = Math.max(32, Math.min(256, Number(argv[++i]) || 112));
    } else if (arg === '--out' && argv[i + 1]) {
      opts.out = path.resolve(projectRoot, argv[++i]);
    }
  }
  return opts;
}

const opts = parseArgs(process.argv.slice(2));
if (opts.help) {
  console.log(
    [
      'Dino3D Procedural Island Map Generator',
      'Usage: node scripts/generate-island-map.mjs [--seed 133742] [--preset classic|archipelago|volcanic_basin] [--segments 112] [--out public/assets/maps/default]',
    ].join('\n'),
  );
  process.exit(0);
}

const [{ GLTFExporter }, mapGen] = await Promise.all([
  import('three/examples/jsm/exporters/GLTFExporter.js'),
  import(pathToFileURL(path.join(projectRoot, 'lib', 'dino', 'terrain', 'mapGenerator.ts')).href),
]);

const config = {
  seed: opts.seed,
  preset:
    opts.preset === 'archipelago' || opts.preset === 'volcanic_basin'
      ? opts.preset
      : 'classic',
};

const t0 = performance.now();
const { manifest, navmesh, navmeshTxt } = mapGen.generateTileManifest(config);
const { islandScene, shadowScene, landmarks, dispose } =
  mapGen.buildExportableIslandScene(config, opts.segments);

const exporter = new GLTFExporter();
const [islandGlb, shadowGlb] = await Promise.all([
  exporter.parseAsync(islandScene, { binary: true }),
  exporter.parseAsync(shadowScene, { binary: true }),
]);
dispose();

fs.mkdirSync(opts.out, { recursive: true });
const islandPath = path.join(opts.out, 'island.glb');
const shadowPath = path.join(opts.out, 'island_shadow.glb');
const tilePath = path.join(opts.out, 'tile.json');
const navPath = path.join(opts.out, 'tile.navmesh.start.txt');

fs.writeFileSync(islandPath, Buffer.from(islandGlb));
fs.writeFileSync(shadowPath, Buffer.from(shadowGlb));
fs.writeFileSync(tilePath, JSON.stringify(manifest, null, 2), 'utf8');
fs.writeFileSync(navPath, navmeshTxt, 'utf8');

// Verify A* pathfinding from Spawn Nest to Basalt Ridge on the generated navmesh
const testPath = mapGen.findNavPath(
  navmesh,
  manifest.spawn.x,
  manifest.spawn.z,
  manifest.biomes.ridgeCenter.x,
  manifest.biomes.ridgeCenter.z,
);

const elapsedMs = Math.round(performance.now() - t0);
const kb = (n) => `${(n / 1024).toFixed(1)} KB`;

console.log(`Generated Dino3D map bundle in ${elapsedMs}ms -> ${opts.out}`);
console.log(`  config:             seed=${config.seed}, preset=${config.preset}, segments=${opts.segments}`);
console.log(`  island.glb:         ${kb(islandGlb.byteLength)}`);
console.log(`  island_shadow.glb:  ${kb(shadowGlb.byteLength)}`);
console.log(`  tile.json:          ${kb(Buffer.byteLength(JSON.stringify(manifest, null, 2)))} (${manifest.stats.totalProps} props, ${landmarks.boneYards.length} bone yards, ${landmarks.mudpools.length} mudpools)`);
console.log(`  navmesh:            ${kb(Buffer.byteLength(navmeshTxt))} (${navmesh.gridSize}x${navmesh.gridSize} grid, ${navmesh.walkableCount} walkable cells, A* nest->ridge=${testPath.length} waypoints)`);
