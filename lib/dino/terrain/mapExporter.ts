import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  DEFAULT_ISLAND_CONFIG,
  type IslandMapConfig,
  type IslandNavmeshGrid,
  type IslandTileManifest,
} from './terrainTypes';
import {
  buildExportableIslandScene,
  generateTileManifest,
  parseNavmeshTxt,
} from './mapGenerator';

export type IslandExportTarget =
  | 'all'
  | 'island_glb'
  | 'shadow_glb'
  | 'tile_json'
  | 'navmesh';

export interface IslandExportBundle {
  islandGlb: ArrayBuffer;
  islandShadowGlb: ArrayBuffer;
  tileJson: string;
  navmeshTxt: string;
  manifest: IslandTileManifest;
  navmesh: IslandNavmeshGrid;
  stats: {
    islandGlbBytes: number;
    shadowGlbBytes: number;
    walkableCells: number;
    totalProps: number;
    landmarkCount: number;
  };
}

export interface LoadedIslandBundle {
  scene: THREE.Group;
  manifest: IslandTileManifest;
  navmesh: IslandNavmeshGrid;
}

/**
 * Exports any Three.js Object3D/Scene into a binary `.glb` ArrayBuffer using
 * Three.js GLTFExporter.
 */
export async function exportSceneToGlbArrayBuffer(
  object: THREE.Object3D,
): Promise<ArrayBuffer> {
  const exporter = new GLTFExporter();
  const result = await exporter.parseAsync(object, { binary: true });
  if (result instanceof ArrayBuffer) {
    return result;
  }
  throw new Error('Expected binary ArrayBuffer from GLTFExporter');
}

/**
 * Generates the complete 4-file island asset bundle:
 * - `island.glb` (sculpted terrain + vertex-colored landmarks)
 * - `island_shadow.glb` (lightweight shadow proxy mesh)
 * - `tile.json` (biome, shrine, landmark & zone prop manifest)
 * - `tile.navmesh.start.txt` (connected walkable grid + heights for A* AI)
 */
export async function generateIslandExportBundle(
  config: IslandMapConfig = DEFAULT_ISLAND_CONFIG,
  segments = 112,
): Promise<IslandExportBundle> {
  const { manifest, navmesh, navmeshTxt } = generateTileManifest(config);
  const { islandScene, shadowScene, landmarks, dispose } =
    buildExportableIslandScene(config, segments);

  try {
    const [islandGlb, islandShadowGlb] = await Promise.all([
      exportSceneToGlbArrayBuffer(islandScene),
      exportSceneToGlbArrayBuffer(shadowScene),
    ]);
    const tileJson = JSON.stringify(manifest, null, 2);
    const landmarkCount =
      1 +
      1 +
      landmarks.mudpools.length +
      landmarks.bridges.length +
      landmarks.boneYards.length +
      landmarks.passageArches.length;

    return {
      islandGlb,
      islandShadowGlb,
      tileJson,
      navmeshTxt,
      manifest,
      navmesh,
      stats: {
        islandGlbBytes: islandGlb.byteLength,
        shadowGlbBytes: islandShadowGlb.byteLength,
        walkableCells: navmesh.walkableCount,
        totalProps: manifest.stats.totalProps,
        landmarkCount,
      },
    };
  } finally {
    dispose();
  }
}

function triggerBrowserDownload(
  data: ArrayBuffer | string,
  filename: string,
  mimeType: string,
): void {
  if (typeof document === 'undefined') return;
  const blob = new Blob([data], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/**
 * Generates and downloads the selected map asset(s) in the browser.
 */
export async function downloadIslandMapBundle(
  config: IslandMapConfig = DEFAULT_ISLAND_CONFIG,
  which: IslandExportTarget = 'all',
  segments = 112,
): Promise<IslandExportBundle['stats']> {
  const bundle = await generateIslandExportBundle(config, segments);

  if (which === 'all' || which === 'island_glb') {
    triggerBrowserDownload(bundle.islandGlb, 'island.glb', 'model/gltf-binary');
  }
  if (which === 'all' || which === 'shadow_glb') {
    triggerBrowserDownload(
      bundle.islandShadowGlb,
      'island_shadow.glb',
      'model/gltf-binary',
    );
  }
  if (which === 'all' || which === 'tile_json') {
    triggerBrowserDownload(bundle.tileJson, 'tile.json', 'application/json');
  }
  if (which === 'all' || which === 'navmesh') {
    triggerBrowserDownload(
      bundle.navmeshTxt,
      'tile.navmesh.start.txt',
      'text/plain;charset=utf-8',
    );
  }

  return bundle.stats;
}

/**
 * Loads a pre-exported map bundle (`island.glb`, `tile.json`, `tile.navmesh.start.txt`)
 * from a static public URL directory (e.g. `/assets/maps/default`).
 */
export async function loadExportedIslandBundle(
  baseUrl: string,
): Promise<LoadedIslandBundle> {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const loader = new GLTFLoader();

  const [tileRes, navRes, gltf] = await Promise.all([
    fetch(`${cleanBase}/tile.json`).then((r) => {
      if (!r.ok) throw new Error(`Failed to fetch ${cleanBase}/tile.json`);
      return r.json() as Promise<IslandTileManifest>;
    }),
    fetch(`${cleanBase}/tile.navmesh.start.txt`).then((r) => {
      if (!r.ok) throw new Error(`Failed to fetch ${cleanBase}/tile.navmesh.start.txt`);
      return r.text();
    }),
    loader.loadAsync(`${cleanBase}/island.glb`),
  ]);

  return {
    scene: gltf.scene,
    manifest: tileRes,
    navmesh: parseNavmeshTxt(navRes),
  };
}
