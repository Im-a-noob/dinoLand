#!/usr/bin/env npx tsx
/**
 * Automated Dino Mesh Inspector CLI Capture Blueprint
 * Usage:
 *   node ./node_modules/tsx/dist/cli.mjs scripts/capture-mesh.ts --target=trex
 */

import * as THREE from 'three';
import {
  ALL_INSPECTOR_TARGETS,
  getInspectorTarget,
} from '../lib/dino/inspector/registry';
import { createDinosaurRig } from '../lib/dino/model/rigAssembler';
import { getSkinById, SPECIES_CATALOG } from '../lib/dino/types';

function parseFlag(name: string, fallback: string): string {
  const prefix = `--${name}=`;
  const hit = process.argv.find((a) => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : fallback;
}

const targetId = parseFlag('target', 'trex');
const variantFlag = parseFlag('variant', '');
const target = getInspectorTarget(targetId);

if (targetId === 'all') {
  console.log(
    JSON.stringify(
      ALL_INSPECTOR_TARGETS.map((t) => ({
        id: t.id,
        category: t.category,
        variants: t.variants.map((v) => v.id),
      })),
      null,
      2,
    ),
  );
  process.exit(0);
}

if (target.isDinoSpecies && target.speciesId) {
  const sp = target.speciesId;
  const skinId = variantFlag || SPECIES_CATALOG[sp].defaultSkinId;
  const rig = createDinosaurRig(sp, getSkinById(skinId), 1, false);
  const box = new THREE.Box3().setFromObject(rig.root);
  const size = new THREE.Vector3();
  box.getSize(size);
  console.log(
    JSON.stringify(
      {
        target: sp,
        variant: skinId,
        tris: rig.proceduralBindings[0]?.triangleCount ?? 0,
        verts: rig.proceduralBindings[0]?.vertexCount ?? 0,
        minY: Number(box.min.y.toFixed(4)),
        dimensions: size.toArray().map((n) => Number(n.toFixed(3))),
        inspectorUrl: `http://localhost:3000/design?target=${sp}&variant=${skinId}`,
      },
      null,
      2,
    ),
  );
  rig.dispose();
} else if (target.create) {
  const variant = variantFlag || target.variants[0]?.id || 'default';
  const inst = target.create(variant, 1, false);
  const box = new THREE.Box3().setFromObject(inst.group);
  const size = new THREE.Vector3();
  box.getSize(size);
  console.log(
    JSON.stringify(
      {
        target: target.id,
        variant,
        layers: inst.layers.length,
        minY: Number(box.min.y.toFixed(4)),
        dimensions: size.toArray().map((n) => Number(n.toFixed(3))),
        inspectorUrl: `http://localhost:3000/design?target=${target.id}&variant=${variant}`,
      },
      null,
      2,
    ),
  );
  inst.dispose();
}
