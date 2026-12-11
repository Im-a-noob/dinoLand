#!/usr/bin/env npx tsx
/**
 * ============================================================================
 * AUTOMATED 3D MESH & ANIMATION VISUAL QA CAPTURE CLI
 * ============================================================================
 * Usage:
 *   npx tsx scripts/capture-mesh.ts --list
 *   npx tsx scripts/capture-mesh.ts --target stone_lantern --variant yukimi
 *   npx tsx scripts/capture-mesh.ts --target wisteria_arbor --all-cameras
 */

import * as THREE from 'three';
import {
  ALL_INSPECTOR_TARGETS,
  getInspectorTargetById,
} from '../lib/dino/inspector/registry';
import { runSevenUniversalLawsAudit } from '../lib/dino/inspector/sevenLawsAudit';
import { createDinosaurRig } from '../lib/dino/model';
import { SKIN_CATALOG } from '../lib/dino/types';

function printHelpAndTargets(): void {
  console.log(
    `=== Universal 3D Mesh Inspector — Registered Targets (${ALL_INSPECTOR_TARGETS.length}) ===\n`,
  );
  for (const t of ALL_INSPECTOR_TARGETS) {
    const variants = t.variants.map((v) => v.id).join(', ');
    console.log(
      `• ${t.id.padEnd(20)} [${t.category.toUpperCase().padEnd(12)}]  Variants: ${variants}`,
    );
  }
}

function runHeadlessAuditForTarget(targetId: string, variantId?: string): void {
  const target = getInspectorTargetById(targetId);
  const variant = variantId ?? target.variants[0]?.id ?? 'default';

  let rootGroup: THREE.Object3D;
  let cleanup: () => void;

  if (target.isDinoSpecies && target.speciesId) {
    const skin =
      SKIN_CATALOG.find((s) => s.id === variant) ?? SKIN_CATALOG[0];
    const rig = createDinosaurRig(target.speciesId, skin, 4, true);
    rootGroup = rig.root;
    cleanup = () => {
      rig.root.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.isMesh && mesh.geometry) {
          mesh.geometry.dispose();
        }
      });
    };
  } else if (target.create) {
    const instance = target.create(variant, 4, true);
    rootGroup = instance.group;
    cleanup = () => instance.dispose();
  } else {
    throw new Error(`Target ${target.id} has no create() method or speciesId`);
  }

  const report = runSevenUniversalLawsAudit(rootGroup, target, variant, 4);
  const lawsLine = report.laws
    .map((l) => `L${l.lawNumber}:${l.passed ? 'PASS' : `WARN(${l.score})`}`)
    .join(' ');
  const triLabel = report.laws[1]?.metricLabel ?? '';
  console.log(
    `[${String(report.overallScore).padStart(3, ' ')}/100] ${target.id.padEnd(20)} (${variant.padEnd(18)}) | ${triLabel.padEnd(28)} | minY=${report.minY.toFixed(3)}m | ${lawsLine}`,
  );
  for (const l of report.laws) {
    if (!l.passed) {
      console.log(
        `   ↳ Law ${l.lawNumber} (${l.shortName}): [${l.score}/100] ${l.metricLabel}`,
      );
    }
  }
  cleanup();
}

const args = process.argv.slice(2);
if (args.includes('--list') || args.includes('-l') || args.length === 0) {
  printHelpAndTargets();
  process.exit(0);
}

if (args.includes('--audit-all')) {
  console.log('=== 7 Universal Laws Automated Mesh & Scenery Audit ===\n');
  for (const t of ALL_INSPECTOR_TARGETS) {
    runHeadlessAuditForTarget(t.id, t.variants[0]?.id);
  }
  process.exit(0);
}

const targetIdx = args.indexOf('--target');
const variantIdx = args.indexOf('--variant');
const targetId = targetIdx >= 0 ? args[targetIdx + 1] : 'trex';
const target = getInspectorTargetById(targetId);
const variant =
  variantIdx >= 0 ? args[variantIdx + 1] : target.variants[0]?.id ?? 'default';

if (args.includes('--audit')) {
  runHeadlessAuditForTarget(target.id, variant);
  process.exit(0);
}

const studioUrl = process.env.STUDIO_URL || 'http://localhost:3000/design';
console.log(
  JSON.stringify(
    {
      targetId: target.id,
      targetName: target.name,
      category: target.category,
      variant,
      inspectionUrl: `${studioUrl}?target=${encodeURIComponent(target.id)}&variant=${encodeURIComponent(variant)}`,
      bridgeCall: `window.__dino_bridge.captureViewport('overview', '${target.id}-${variant}-overview.png')`,
    },
    null,
    2,
  ),
);
