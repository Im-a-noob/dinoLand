#!/usr/bin/env npx tsx
/**
 * ============================================================================
 * REALTIME 3D REFERENCE BRIDGE CLI CLIENT
 * ============================================================================
 * Automates `window.__dino_bridge` / `window.__koi_bridge` commands from CLI:
 *   npx tsx scripts/bridge-client.ts get-points
 *   npx tsx scripts/bridge-client.ts set-point height_2 1.18
 *   npx tsx scripts/bridge-client.ts eval-iou
 *   npx tsx scripts/bridge-client.ts export-code
 */

import * as THREE from 'three';
import {
  ALL_INSPECTOR_TARGETS,
  buildDinoSplineControlPoints,
  getInspectorTargetById,
} from '../lib/dino/inspector/registry';
import { DEFAULT_ANATOMY_TUNING } from '../lib/dino/model/anatomyTuning';
import { exportSplinePointsToTypeScript } from '../lib/dino/inspector/referenceBridge';

const [cmd, arg1, arg2] = process.argv.slice(2);
const targetId = process.env.TARGET_ID || 'trex';
const target = getInspectorTargetById(targetId);

if (!cmd || cmd === 'help') {
  console.log(`Realtime 3D Reference Bridge CLI (window.__dino_bridge)
Commands:
  get-points                 List all 3D spline control points for target (${target.id})
  set-point <id> <val>       Generate bridge mutation command for spline point
  eval-iou                   Generate Silhouette IoU % evaluation command
  export-code [targetId]     Export TypeScript spline constants for target
  list-targets               List all ${ALL_INSPECTOR_TARGETS.length} registered 3D targets`);
  process.exit(0);
}

if (cmd === 'list-targets') {
  console.log(
    JSON.stringify(
      ALL_INSPECTOR_TARGETS.map((t) => ({
        id: t.id,
        name: t.name,
        category: t.category,
        variants: t.variants.map((v) => v.id),
      })),
      null,
      2,
    ),
  );
} else if (cmd === 'export-code') {
  const t = getInspectorTargetById(arg1 || targetId);
  const defVar = t.variants[0]?.id ?? 'default';
  const points =
    t.isDinoSpecies && t.speciesId
      ? buildDinoSplineControlPoints(
          t.speciesId,
          DEFAULT_ANATOMY_TUNING,
          new THREE.Box3(
            new THREE.Vector3(-1, 0, -2.2),
            new THREE.Vector3(1, 2.4, 2.2),
          ),
        )
      : t.create
        ? t.create(defVar, 4, false).controlPoints
        : [];
  console.log(exportSplinePointsToTypeScript(t.id, defVar, points));
} else if (cmd === 'get-points') {
  const defVar = target.variants[0]?.id ?? 'default';
  const points =
    target.isDinoSpecies && target.speciesId
      ? buildDinoSplineControlPoints(
          target.speciesId,
          DEFAULT_ANATOMY_TUNING,
          new THREE.Box3(
            new THREE.Vector3(-1, 0, -2.2),
            new THREE.Vector3(1, 2.4, 2.2),
          ),
        )
      : target.create
        ? target.create(defVar, 4, false).controlPoints
        : [];
  console.log(JSON.stringify(points, null, 2));
} else if (cmd === 'set-point') {
  console.log(
    `window.__dino_bridge.updatePoint(${JSON.stringify(arg1)}, ${Number(arg2)})`,
  );
} else if (cmd === 'eval-iou') {
  console.log(`await window.__dino_bridge.evaluateSilhouetteMatch()`);
}
