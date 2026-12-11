#!/usr/bin/env npx tsx
/**
 * Dino Mesh Inspector MCP CLI Tooling (`window.__dino_bridge` / `window.__dino_inspector`)
 *
 * Commands:
 *   inspect_list_targets
 *   inspect_get_scene_info
 *   inspect_switch_target '{"targetId":"trex","variant":"mossback"}'
 *   inspect_set_diagnostics '{"shadingMode":"uv_checker","wireframe":true}'
 *   inspect_set_spline_point '{"pointId":"muscleBulk","value":1.15}'
 */

import * as THREE from 'three';
import {
  ALL_INSPECTOR_TARGETS,
  getInspectorTarget,
} from '../lib/dino/inspector/registry';
import { runSevenUniversalLawsAudit } from '../lib/dino/inspector/sevenLawsAudit';
import { createDinosaurRig } from '../lib/dino/model/rigAssembler';
import { getSkinById, SPECIES_CATALOG } from '../lib/dino/types';

const [toolName, payloadRaw] = process.argv.slice(2);
const payload = payloadRaw ? (JSON.parse(payloadRaw) as Record<string, unknown>) : {};

if (!toolName || toolName === 'help') {
  console.log(
    `Dino Mesh Inspector MCP CLI
Tools:
  inspect_list_targets
  inspect_get_scene_info '{"targetId":"trex"}'
  inspect_switch_target '{"targetId":"raptor","variant":"ember_ridge"}'
  inspect_set_diagnostics '{"shadingMode":"soft_regions","wireframe":true,"skeleton":true}'
  inspect_set_spline_point '{"pointId":"height_1","value":1.18}'`,
  );
  process.exit(0);
}

if (toolName === 'inspect_list_targets') {
  console.log(
    JSON.stringify(
      {
        totalTargets: ALL_INSPECTOR_TARGETS.length,
        targets: ALL_INSPECTOR_TARGETS.map((t) => ({
          id: t.id,
          name: t.name,
          category: t.category,
          variants: t.variants.map((v) => v.id),
        })),
      },
      null,
      2,
    ),
  );
} else if (toolName === 'inspect_get_scene_info') {
  const tid = typeof payload.targetId === 'string' ? payload.targetId : 'trex';
  const target = getInspectorTarget(tid);
  if (target.isDinoSpecies && target.speciesId) {
    const sp = target.speciesId;
    const varId =
      typeof payload.variant === 'string'
        ? payload.variant
        : SPECIES_CATALOG[sp].defaultSkinId;
    const rig = createDinosaurRig(sp, getSkinById(varId), 1, false);
    const audit = runSevenUniversalLawsAudit(rig.root, target, varId, 0);
    console.log(JSON.stringify({ targetId: tid, variant: varId, audit }, null, 2));
    rig.dispose();
  } else if (target.create) {
    const varId =
      typeof payload.variant === 'string'
        ? payload.variant
        : target.variants[0]?.id ?? 'default';
    const inst = target.create(varId, 1, false);
    const audit = runSevenUniversalLawsAudit(inst.group, target, varId, 0);
    console.log(JSON.stringify({ targetId: tid, variant: varId, audit }, null, 2));
    inst.dispose();
  }
} else if (toolName === 'inspect_switch_target') {
  const tid = typeof payload.targetId === 'string' ? payload.targetId : 'trex';
  const varId = typeof payload.variant === 'string' ? payload.variant : undefined;
  console.log(
    `window.__dino_bridge.switchTarget(${JSON.stringify(tid)}, ${varId ? JSON.stringify(varId) : 'undefined'})`,
  );
} else if (toolName === 'inspect_set_diagnostics') {
  console.log(`window.__dino_bridge.setDiagnostics(${JSON.stringify(payload)})`);
} else if (toolName === 'inspect_set_spline_point') {
  console.log(
    `window.__dino_bridge.updatePoint(${JSON.stringify(payload.pointId)}, ${Number(payload.value ?? 1)})`,
  );
} else {
  const target = getInspectorTarget('trex');
  console.log(
    JSON.stringify({
      error: `Unknown MCP tool: ${toolName}`,
      defaultTarget: target.id,
      threeVersion: THREE.REVISION,
    }),
  );
  process.exit(1);
}
