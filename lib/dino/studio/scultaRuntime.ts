import type { ScultaEngine } from 'sculta-3d';
import {
  parseScultaGlb,
  type ScultaParsedPart,
} from '../model/scultaGlbParser';

export interface ScultaPartSummary {
  name: string;
  verts: number;
  faces: number;
  watertight: boolean;
  nonManifold: number;
}

export interface ScultaEvalResult {
  ok: boolean;
  error?: string;
  glbBytes?: Uint8Array;
  parts?: ScultaParsedPart[];
  previewPngUrl?: string;
  elapsedMs: number;
  totalVerts: number;
  totalFaces: number;
  watertight: boolean;
  nonManifold: number;
  lintIssues: string[];
  partSummaries: ScultaPartSummary[];
}

let enginePromise: Promise<ScultaEngine> | null = null;
let evalQueue: Promise<unknown> = Promise.resolve();

/**
 * Lazily loads and caches the ~0.8 MB zero-dependency Sculta WASM kernel in the browser.
 */
export async function getBrowserScultaEngine(): Promise<ScultaEngine> {
  if (!enginePromise) {
    enginePromise = (async () => {
      const { loadSculta } = await import('sculta-3d/edge');
      return loadSculta(fetch('/wasm/sculta.wasm'));
    })().catch((err) => {
      enginePromise = null;
      throw err;
    });
  }
  return enginePromise;
}

/**
 * Replaces leading scalar assignments (`key = <number>`) in a Sculta-Pipe script
 * so UI sliders drive the exact same `.sculta` source cleanly.
 */
export function applyScultaParamsToScript(
  script: string,
  params: Record<string, number>,
): string {
  const lines = script.split(/\r?\n/);
  const updated = lines.map((line) => {
    const match = line.match(/^(\s*)([a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*(-?\d+(?:\.\d+)?)\s*(#.*)?$/);
    if (!match) return line;
    const [, indent, key, , comment] = match;
    if (!Object.prototype.hasOwnProperty.call(params, key)) return line;
    const val = params[key];
    const formatted = Number.isInteger(val) ? String(val) : Number(val.toFixed(4)).toString();
    return `${indent}${key} = ${formatted}${comment ? ` ${comment}` : ''}`;
  });
  return updated.join('\n');
}

function pngBytesToDataUrl(bytes: Uint8Array): string {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return `data:image/png;base64,${btoa(bin)}`;
}

async function runSerializedEval(
  script: string,
  params?: Record<string, number>,
  options?: { renderPreview?: boolean; previewSize?: number },
): Promise<ScultaEvalResult> {
  const t0 = performance.now();
  const source = params ? applyScultaParamsToScript(script, params) : script;

  try {
    const engine = await getBrowserScultaEngine();
    const session = engine.createSession();

    try {
      const obs = session.eval(source, { strict: true });
      const partEntries = Object.entries(obs.parts ?? {});
      const partSummaries: ScultaPartSummary[] = partEntries.map(([name, inv]) => ({
        name,
        verts: inv.verts,
        faces: inv.faces,
        watertight: inv.watertight,
        nonManifold: inv.non_manifold_edges,
      }));

      const totalVerts = partSummaries.reduce((acc, p) => acc + p.verts, 0);
      const totalFaces = partSummaries.reduce((acc, p) => acc + p.faces, 0);
      const watertight = partSummaries.length > 0 && partSummaries.every((p) => p.watertight);
      const nonManifold = partSummaries.reduce((acc, p) => acc + p.nonManifold, 0);

      let lintIssues: string[] = [];
      try {
        const lintReport = session.lint();
        lintIssues = (lintReport.findings ?? []).map(
          (f) => `[${f.code}] ${f.part}: ${f.message}`,
        );
      } catch {
        lintIssues = [];
      }

      if (!obs.ok) {
        return {
          ok: false,
          error: obs.text || 'Sculta evaluation failed',
          elapsedMs: Math.round(performance.now() - t0),
          totalVerts,
          totalFaces,
          watertight,
          nonManifold,
          lintIssues,
          partSummaries,
        };
      }

      const glbBytes = session.exportSceneBytes('glb');
      const parts = parseScultaGlb(glbBytes);

      let previewPngUrl: string | undefined;
      if (options?.renderPreview) {
        const pngBytes = session.exportScenePngBytes(options.previewSize ?? 440, 'quad');
        previewPngUrl = pngBytesToDataUrl(pngBytes);
      }

      return {
        ok: true,
        glbBytes,
        parts,
        previewPngUrl,
        elapsedMs: Math.round(performance.now() - t0),
        totalVerts,
        totalFaces,
        watertight,
        nonManifold,
        lintIssues,
        partSummaries,
      };
    } finally {
      session.free();
    }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
      elapsedMs: Math.round(performance.now() - t0),
      totalVerts: 0,
      totalFaces: 0,
      watertight: false,
      nonManifold: 0,
      lintIssues: [],
      partSummaries: [],
    };
  }
}

/**
 * Evaluates a Sculta-Pipe script safely in the browser WASM runtime (serialized queue).
 */
export function evaluateScultaInBrowser(
  script: string,
  params?: Record<string, number>,
  options?: { renderPreview?: boolean; previewSize?: number },
): Promise<ScultaEvalResult> {
  const next = evalQueue.then(
    () => runSerializedEval(script, params, options),
    () => runSerializedEval(script, params, options),
  );
  evalQueue = next.catch(() => undefined);
  return next;
}
