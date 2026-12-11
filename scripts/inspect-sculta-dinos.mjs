#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSculta } from 'sculta-3d';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const DINOS_DIR = path.join(ROOT, 'assets', 'sculta', 'dinos');
const OUT_RENDER_DIR =
  'C:\\Users\\Bao\\.gemini\\antigravity\\brain\\a055b3ac-f64e-4327-9e80-6db55f9c8164\\scratch\\sculta-dinos-v3';

const SPECIES_ORDER = [
  'trex',
  'raptor',
  'triceratops',
  'spinosaurus',
  'titanosaurus',
  'stegosaurus',
  'ankylosaurus',
  'parasaurolophus',
  'pteranodon',
  'quetzalcoatlus',
  'mosasaurus',
  'plesiosaurus',
];

async function main() {
  fs.mkdirSync(OUT_RENDER_DIR, { recursive: true });
  const engine = await loadSculta();

  let failCount = 0;
  for (const species of SPECIES_ORDER) {
    const filePath = path.join(DINOS_DIR, `${species}.sculta`);
    const src = fs.readFileSync(filePath, 'utf8');
    const session = engine.createSession();
    try {
      const obs = session.eval(src, { strict: true });
      if (!obs.ok) {
        console.error(`[FAIL] ${species}: eval failed:\n${obs.text}`);
        failCount++;
        continue;
      }

      const lint = session.lint();
      const parts = obs.parts ?? {};
      const hull = parts['body__skin__hull'];
      const hullComp = hull?.components ?? -1;

      const badTopo = [];
      let totalVerts = 0;
      let totalTris = 0;
      for (const [name, inv] of Object.entries(parts)) {
        totalVerts += inv.verts;
        totalTris += inv.tris;
        if (
          !inv.watertight ||
          inv.non_manifold_edges > 0 ||
          inv.degenerate_faces > 0 ||
          inv.nan_verts > 0 ||
          !inv.consistent_winding
        ) {
          badTopo.push(`${name}(WT=${inv.watertight},NM=${inv.non_manifold_edges},CW=${inv.consistent_winding})`);
        }
      }

      const floating = lint.findings.filter((f) => f.code === 'FLOATING_SHELL');
      const thinWall = lint.findings.filter((f) => f.code === 'THIN_WALL');
      const disjoint = lint.contacts.filter(
        (c) => c.kind === 'Disjoint' || c.kind === 'NearGap',
      );

      const pngBytes = session.exportScenePngBytes(720, 'quad');
      fs.writeFileSync(path.join(OUT_RENDER_DIR, `${species}.png`), pngBytes);

      const hullSize = hull
        ? hull.size.map((n) => n.toFixed(2)).join('x')
        : 'n/a';
      const ok =
        badTopo.length === 0 &&
        hullComp === 1 &&
        floating.length === 0 &&
        thinWall.length === 0 &&
        disjoint.length === 0;
      if (!ok) failCount++;

      console.log(
        `${ok ? '[PASS]' : '[WARN]'} ${species.padEnd(16)} ms=${obs.elapsed_ms
          .toFixed(0)
          .padStart(4)} parts=${Object.keys(parts).length} v=${totalVerts} tris=${totalTris} hullComp=${hullComp} size=${hullSize} float=${floating.length} thin=${thinWall.length} gap=${disjoint.length}`,
      );
      if (badTopo.length > 0) console.log('   badTopo:', badTopo.join(', '));
      for (const f of floating) console.log('   FLOATING_SHELL:', f.part, f.message);
      for (const f of thinWall) console.log('   THIN_WALL:', f.part, f.message);
      for (const c of disjoint) {
        console.log('   CONTACT:', c.kind, c.a, '<->', c.b, `d=${c.min_distance.toFixed(4)}`);
      }
    } catch (err) {
      failCount++;
      console.error(`[ERR] ${species}:`, err instanceof Error ? err.message : err);
    } finally {
      session.free();
    }
  }

  console.log(`\nInspect complete. Issues flagged: ${failCount}/${SPECIES_ORDER.length}`);
  process.exit(failCount > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
