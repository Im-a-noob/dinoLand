import * as THREE from 'three';
import type { BiomeZoneId, BiomeZoneStatus, QualityTier } from '../types';
import {
  type BerryNode,
  type DynamicTreeState,
  type FoliageContactActor,
  ISLAND_SIZE,
  type PropImpactEvent,
  type PropPlacement,
  RIDGE_CENTER,
  WATER_LEVEL,
  type WaterWaveRipple,
  type WorldCollider,
  type WorldEnvironment,
  type ZoneEvictResult,
  type ZoneLoadResult,
  type ZoneManifest,
  type ZoneRuntimeState,
} from './terrainTypes';
import { getTerrainHeight, hash2 } from './heightfield';
import { buildIslandZoneManifests, ZONE_ORDER } from './zoneManifests';
import { createSharedWorldPropAssets } from './propGeometries';
import {
  createCinematicWaterMaterial,
  createPrehistoricTerrainMaterial,
} from './worldMaterials';
import {
  stoneLanternTarget,
  waterfallCascadeTarget,
  wisteriaArborTarget,
} from '../inspector/botanicalTargets';
import type { TargetInstance } from '../inspector/types';

export function buildPrehistoricWorld(
  initialGroundTexture: THREE.CanvasTexture,
  initialShadowsEnabled: boolean,
  qualityTier: QualityTier = 'balanced',
): WorldEnvironment {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const colliders: WorldCollider[] = [];
  const berryNodes: BerryNode[] = [];
  let shadowsEnabled = initialShadowsEnabled;
  const waterRipples: WaterWaveRipple[] = Array.from({ length: 18 }, () => ({
    x: 0,
    z: 0,
    age: 0,
    maxAge: 1.8,
    amplitude: 0,
    maxRadius: 9,
    active: false,
  }));
  let nextRippleSlot = 0;

  const segs = 112;
  const terrainGeo = new THREE.PlaneGeometry(ISLAND_SIZE, ISLAND_SIZE, segs, segs);
  terrainGeo.rotateX(-Math.PI / 2);

  const pos = terrainGeo.attributes.position;
  const colors = new Uint8Array(pos.count * 3);
  const cSand = new THREE.Color('#D4BC88');
  const cWetSand = new THREE.Color('#9F8A61');
  const cGrass = new THREE.Color('#5E8F50');
  const cLush = new THREE.Color('#42703C');
  const cRock = new THREE.Color('#596066');
  const cBasalt = new THREE.Color('#3F454C');
  const cTemp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = getTerrainHeight(x, z);
    pos.setY(i, y);
  }
  terrainGeo.computeVertexNormals();
  const normAttr = terrainGeo.attributes.normal;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = pos.getY(i);
    const slopeNy = normAttr.getY(i);

    const ridgeDist = Math.hypot(x - RIDGE_CENTER.x, z - RIDGE_CENTER.z);
    const grain =
      (hash2(Math.floor(x * 0.5), Math.floor(z * 0.5)) - 0.5) * 0.06;

    if (y < -0.25) {
      cTemp.copy(cWetSand);
    } else if (y < 1.15) {
      const t = THREE.MathUtils.clamp((y + 0.25) / 1.4, 0, 1);
      cTemp.copy(cWetSand).lerp(cSand, t);
    } else if (ridgeDist < 34 && y > 4.6) {
      const t = THREE.MathUtils.clamp((y - 4.6) / 6.5, 0, 1);
      cTemp.copy(cRock).lerp(cBasalt, t);
    } else if (y > 6.5) {
      const t = THREE.MathUtils.clamp((y - 6.5) / 4.0, 0, 1);
      cTemp.copy(cLush).lerp(cRock, t);
    } else {
      const t = THREE.MathUtils.clamp((y - 1.15) / 3.4, 0, 1);
      cTemp.copy(cSand).lerp(cGrass, Math.min(1, t * 1.45));
      if (t > 0.55) {
        cTemp.lerp(cLush, (t - 0.55) * 0.9);
      }
    }

    if (slopeNy < 0.87 && y > 0.8) {
      const cliffT = THREE.MathUtils.clamp((0.87 - slopeNy) / 0.22, 0, 1);
      cTemp.lerp(ridgeDist < 42 ? cBasalt : cRock, cliffT * 0.78);
    }

    cTemp.offsetHSL(0, 0, grain);
    colors[i * 3] = Math.max(0, Math.min(255, Math.round(cTemp.r * 255)));
    colors[i * 3 + 1] = Math.max(0, Math.min(255, Math.round(cTemp.g * 255)));
    colors[i * 3 + 2] = Math.max(0, Math.min(255, Math.round(cTemp.b * 255)));
  }

  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3, true));

  const terrainMat = createPrehistoricTerrainMaterial(
    initialGroundTexture,
    disposables,
    qualityTier,
  );

  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = shadowsEnabled;
  group.add(terrainMesh);
  disposables.push(terrainGeo, terrainMat);

  // GPU shader displaces waves & splash ripples in vertex shader — zero per-frame CPU buffer uploads
  const waterSegs = qualityTier === 'lite' ? 40 : 64;
  const waterGeo = new THREE.PlaneGeometry(580, 580, waterSegs, waterSegs);
  waterGeo.rotateX(-Math.PI / 2);
  const waterBundle = createCinematicWaterMaterial(disposables, qualityTier);
  const waterMat = waterBundle.material;
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.position.y = WATER_LEVEL;
  waterMesh.receiveShadow = shadowsEnabled;
  group.add(waterMesh);
  disposables.push(waterGeo, waterMat);

  // ============================================================================
  // WABI-SABI & SAKUTEIKI SANCTUARY LANDMARKS (7-LAW INSPECTED WORLD ARCHITECTURE)
  // ============================================================================
  const sanctuaryGroup = new THREE.Group();
  sanctuaryGroup.name = 'wabi_sabi_sanctuary_landmarks';
  group.add(sanctuaryGroup);
  const sanctuaryInstances: TargetInstance[] = [];

  const sanctuaryPlacements: Array<{
    target: typeof wisteriaArborTarget;
    variant: string;
    x: number;
    z: number;
    scale: number;
    rotY: number;
    colliderRadius: number;
    colliderKind: WorldCollider['kind'];
  }> = [
    {
      target: wisteriaArborTarget,
      variant: 'noda_violet',
      x: 24.5,
      z: 16.5,
      scale: 1.55,
      rotY: 0.42,
      colliderRadius: 1.85,
      colliderKind: 'monolith',
    },
    {
      target: wisteriaArborTarget,
      variant: 'white_alba',
      x: -2.5,
      z: 22.0,
      scale: 1.48,
      rotY: -0.68,
      colliderRadius: 1.75,
      colliderKind: 'monolith',
    },
    {
      target: stoneLanternTarget,
      variant: 'kasuga',
      x: 21.0,
      z: 12.8,
      scale: 1.65,
      rotY: 0.3,
      colliderRadius: 0.85,
      colliderKind: 'rock',
    },
    {
      target: stoneLanternTarget,
      variant: 'yukimi',
      x: 11.5,
      z: 18.2,
      scale: 1.58,
      rotY: -0.5,
      colliderRadius: 0.95,
      colliderKind: 'rock',
    },
    {
      target: stoneLanternTarget,
      variant: 'kasuga',
      x: -5.8,
      z: 19.2,
      scale: 1.6,
      rotY: 0.8,
      colliderRadius: 0.85,
      colliderKind: 'rock',
    },
    {
      target: stoneLanternTarget,
      variant: 'yukimi',
      x: -18.5,
      z: 3.5,
      scale: 1.55,
      rotY: 1.2,
      colliderRadius: 0.95,
      colliderKind: 'rock',
    },
    {
      target: waterfallCascadeTarget,
      variant: 'taki_gumi',
      x: -5.5,
      z: 4.5,
      scale: 1.75,
      rotY: -0.85,
      colliderRadius: 1.95,
      colliderKind: 'rock',
    },
    {
      target: waterfallCascadeTarget,
      variant: 'gogan_cairn',
      x: 28.0,
      z: 9.5,
      scale: 1.65,
      rotY: 0.55,
      colliderRadius: 1.75,
      colliderKind: 'rock',
    },
    {
      target: waterfallCascadeTarget,
      variant: 'taki_gumi',
      x: -22.5,
      z: 18.5,
      scale: 1.7,
      rotY: 1.35,
      colliderRadius: 1.9,
      colliderKind: 'rock',
    },
  ];

  const aniso = qualityTier === 'ultra' ? 8 : 4;
  sanctuaryPlacements.forEach((sp, idx) => {
    if (!sp.target.create) return;
    const inst = sp.target.create(sp.variant, aniso, shadowsEnabled);
    const groundY = Math.max(WATER_LEVEL + 0.05, getTerrainHeight(sp.x, sp.z));
    // Law 4: Seat flush with minor organic embed (-0.03m) so stone bases anchor into terrain slope
    inst.group.position.set(sp.x, groundY - 0.03, sp.z);
    inst.group.rotation.y = sp.rotY;
    inst.group.scale.setScalar(sp.scale);
    sanctuaryGroup.add(inst.group);
    sanctuaryInstances.push(inst);
    disposables.push({ dispose: () => inst.dispose() });

    colliders.push({
      x: sp.x,
      y: groundY,
      z: sp.z,
      radius: sp.colliderRadius,
      kind: sp.colliderKind,
      zoneId: ZONE_ORDER[0],
      propIndex: 9000 + idx,
    });
  });

  const manifests = buildIslandZoneManifests();
  const {
    trunkGeo,
    trunkMat,
    canopyGeo,
    canopyMat,
    canopyDepthMat,
    broadleafTrunkGeo,
    broadleafTrunkMat,
    broadleafCanopyGeo,
    broadleafCanopyMat,
    broadleafCanopyDepthMat,
    palmTrunkGeo,
    palmTrunkMat,
    palmCrownGeo,
    palmCrownMat,
    palmCrownDepthMat,
    fernGeo,
    fernMat,
    rockGeos,
    rockMat,
    monolithGeo,
    monolithMat,
    magmaCrackGeo,
    magmaCrackMat,
    bushGeo,
    bushMat,
    fruitGeo,
    fruitMat,
    updatePropShaders,
  } = createSharedWorldPropAssets(disposables, qualityTier);

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  const updateBerryInstance = (node: BerryNode) => {
    if (!node.bushMesh || !node.fruitMesh) return;
    dummy.position.set(node.x, node.y - 0.08, node.z);
    dummy.rotation.set(0, node.rotY, 0);
    const bushScale = node.available ? node.baseScale : node.baseScale * 0.55;
    dummy.scale.setScalar(bushScale);
    dummy.updateMatrix();
    node.bushMesh.setMatrixAt(node.index, dummy.matrix);
    node.bushMesh.instanceMatrix.needsUpdate = true;

    const fruitScale = node.available ? node.baseScale : 0.001;
    dummy.scale.setScalar(fruitScale);
    dummy.updateMatrix();
    node.fruitMesh.setMatrixAt(node.index, dummy.matrix);
    node.fruitMesh.instanceMatrix.needsUpdate = true;
  };

  const zones: Record<BiomeZoneId, ZoneRuntimeState> = {} as Record<
    BiomeZoneId,
    ZoneRuntimeState
  >;
  ZONE_ORDER.forEach((id) => {
    zones[id] = {
      manifest: manifests[id],
      state: 'unloaded',
      loadTimeMs: 0,
      pinnedByUser: false,
      group: null,
      ownedMeshes: [],
      shadowCasters: [],
      shadowReceivers: [],
      loadPromise: null,
      coniferTrunksMesh: null,
      coniferCanopyMesh: null,
      coniferPlacements: [],
      coniferStates: [],
      broadleafTrunksMesh: null,
      broadleafCanopyMesh: null,
      broadleafPlacements: [],
      broadleafStates: [],
      palmTrunksMesh: null,
      palmCrownsMesh: null,
      palmStates: [],
      fernMesh: null,
      fernStates: [],
    };
  });

  const getManifestPropCount = (m: ZoneManifest) =>
    m.conifers.length +
    m.palms.length +
    m.ferns.length +
    m.rocks.length +
    m.monoliths.length +
    m.berries.length;

  const hydrateZoneSync = (zoneId: BiomeZoneId): ZoneLoadResult => {
    const z = zones[zoneId];
    const m = z.manifest;
    const t0 = performance.now();
    if (typeof performance !== 'undefined' && performance.mark) {
      performance.mark(`dino-zone-start:${zoneId}`);
    }

    // Reset per-zone runtime collections cleanly so re-hydrating an evicted zone never duplicates state
    z.ownedMeshes.length = 0;
    z.shadowCasters.length = 0;
    z.shadowReceivers.length = 0;
    z.coniferPlacements.length = 0;
    z.coniferStates.length = 0;
    z.broadleafPlacements.length = 0;
    z.broadleafStates.length = 0;
    z.palmStates.length = 0;
    z.fernStates.length = 0;
    z.coniferTrunksMesh = null;
    z.coniferCanopyMesh = null;
    z.broadleafTrunksMesh = null;
    z.broadleafCanopyMesh = null;
    z.palmTrunksMesh = null;
    z.palmCrownsMesh = null;
    z.fernMesh = null;

    const zGroup = new THREE.Group();
    zGroup.name = `biome_zone_${zoneId}`;

    const findTreeCollider = (
      kind: 'conifer' | 'palm',
      idx: number,
    ): WorldCollider => {
      for (let i = 0; i < m.colliders.length; i++) {
        const c = m.colliders[i];
        if (c.kind === kind && c.propIndex === idx) return c;
      }
      const p = kind === 'conifer' ? m.conifers[idx] : m.palms[idx];
      return {
        x: p.x,
        y: p.y,
        z: p.z,
        radius: 0.72 * p.scale,
        kind,
        zoneId,
        propIndex: idx,
        disabled: false,
      };
    };

    if (m.conifers.length > 0) {
      // Partition forest trees deterministically into Ancient Pines & Gnarled Broadleaf Oaks
      const pineItems: Array<{ p: PropPlacement; origIdx: number }> = [];
      const oakItems: Array<{ p: PropPlacement; origIdx: number }> = [];
      m.conifers.forEach((p, origIdx) => {
        const pick = hash2(p.x * 0.37 + origIdx * 1.13, p.z * 0.37);
        // Highlands favor conifers slightly; lush valleys & bluffs mix broadleaf oaks generously
        const oakChance = p.y > 6.2 ? 0.28 : 0.44;
        if (pick < oakChance) {
          oakItems.push({ p, origIdx });
        } else {
          pineItems.push({ p, origIdx });
        }
      });

      if (pineItems.length > 0) {
        const cTrunks = new THREE.InstancedMesh(
          trunkGeo,
          trunkMat,
          pineItems.length,
        );
        const cCanopy = new THREE.InstancedMesh(
          canopyGeo,
          canopyMat,
          pineItems.length,
        );
        pineItems.forEach(({ p, origIdx }, i) => {
          dummy.position.set(p.x, p.y - 0.15, p.z);
          dummy.rotation.set(0, p.rot, 0);
          dummy.scale.set(
            p.scale,
            p.scale * (0.92 + (i % 5) * 0.05),
            p.scale,
          );
          dummy.updateMatrix();
          cTrunks.setMatrixAt(i, dummy.matrix);
          cCanopy.setMatrixAt(i, dummy.matrix);

          // High-value botanical multiplier so photographic pine needle texture stays rich & sunlit
          color
            .set('#D2E6C4')
            .offsetHSL(
              (hash2(origIdx + p.x, 1) - 0.5) * 0.045,
              (hash2(origIdx, p.z) - 0.5) * 0.08,
              (hash2(origIdx + p.z, 2) - 0.5) * 0.1,
            );
          cCanopy.setColorAt(i, color);
          z.coniferPlacements.push(p);
          z.coniferStates.push({
            tiltX: 0,
            tiltZ: 0,
            velX: 0,
            velZ: 0,
            felled: false,
            fallAngle: 0,
            fallVel: 0,
            fallDirX: 1,
            fallDirZ: 0,
            regrowTimer: 0,
            dirty: false,
            collider: findTreeCollider('conifer', origIdx),
          });
        });
        cTrunks.instanceMatrix.needsUpdate = true;
        cCanopy.instanceMatrix.needsUpdate = true;
        if (cCanopy.instanceColor) cCanopy.instanceColor.needsUpdate = true;
        cTrunks.castShadow = shadowsEnabled;
        cTrunks.receiveShadow = shadowsEnabled;
        cCanopy.castShadow = shadowsEnabled;
        cCanopy.receiveShadow = shadowsEnabled;
        cCanopy.customDepthMaterial = canopyDepthMat;
        cTrunks.computeBoundingSphere();
        cCanopy.computeBoundingSphere();
        zGroup.add(cTrunks, cCanopy);
        z.ownedMeshes.push(cTrunks, cCanopy);
        z.coniferTrunksMesh = cTrunks;
        z.coniferCanopyMesh = cCanopy;
        z.shadowCasters.push(cTrunks, cCanopy);
        z.shadowReceivers.push(cTrunks, cCanopy);
      }

      if (oakItems.length > 0) {
        const bTrunks = new THREE.InstancedMesh(
          broadleafTrunkGeo,
          broadleafTrunkMat,
          oakItems.length,
        );
        const bCanopy = new THREE.InstancedMesh(
          broadleafCanopyGeo,
          broadleafCanopyMat,
          oakItems.length,
        );
        oakItems.forEach(({ p, origIdx }, i) => {
          dummy.position.set(p.x, p.y - 0.15, p.z);
          dummy.rotation.set(0, p.rot, 0);
          dummy.scale.set(
            p.scale,
            p.scale * (0.92 + (i % 5) * 0.05),
            p.scale,
          );
          dummy.updateMatrix();
          bTrunks.setMatrixAt(i, dummy.matrix);
          bCanopy.setMatrixAt(i, dummy.matrix);

          // Warm sunlit prehistoric canopy greens & occasional golden-olive foliage shift
          const warmShift = hash2(origIdx + p.x * 0.7, p.z * 0.7) > 0.72;
          color
            .set(warmShift ? '#E6EEBA' : '#D4E8BD')
            .offsetHSL(
              (hash2(origIdx + p.x, 21) - 0.5) * 0.05,
              0,
              (hash2(origIdx + p.z, 22) - 0.5) * 0.1,
            );
          bCanopy.setColorAt(i, color);
          z.broadleafPlacements.push(p);
          z.broadleafStates.push({
            tiltX: 0,
            tiltZ: 0,
            velX: 0,
            velZ: 0,
            felled: false,
            fallAngle: 0,
            fallVel: 0,
            fallDirX: 1,
            fallDirZ: 0,
            regrowTimer: 0,
            dirty: false,
            collider: findTreeCollider('conifer', origIdx),
          });
        });
        bTrunks.instanceMatrix.needsUpdate = true;
        bCanopy.instanceMatrix.needsUpdate = true;
        if (bCanopy.instanceColor) bCanopy.instanceColor.needsUpdate = true;
        bTrunks.castShadow = shadowsEnabled;
        bTrunks.receiveShadow = shadowsEnabled;
        bCanopy.castShadow = shadowsEnabled;
        bCanopy.receiveShadow = shadowsEnabled;
        bCanopy.customDepthMaterial = broadleafCanopyDepthMat;
        bTrunks.computeBoundingSphere();
        bCanopy.computeBoundingSphere();
        zGroup.add(bTrunks, bCanopy);
        z.ownedMeshes.push(bTrunks, bCanopy);
        z.broadleafTrunksMesh = bTrunks;
        z.broadleafCanopyMesh = bCanopy;
        z.shadowCasters.push(bTrunks, bCanopy);
        z.shadowReceivers.push(bTrunks, bCanopy);
      }
    }

    if (m.palms.length > 0) {
      const pTrunks = new THREE.InstancedMesh(
        palmTrunkGeo,
        palmTrunkMat,
        m.palms.length,
      );
      const pCrowns = new THREE.InstancedMesh(
        palmCrownGeo,
        palmCrownMat,
        m.palms.length,
      );
      m.palms.forEach((p, i) => {
        dummy.position.set(p.x, p.y - 0.12, p.z);
        dummy.rotation.set(
          (hash2(i + p.x, 9) - 0.5) * 0.16,
          p.rot,
          (hash2(i + p.z, 10) - 0.5) * 0.16,
        );
        dummy.scale.setScalar(p.scale);
        dummy.updateMatrix();
        pTrunks.setMatrixAt(i, dummy.matrix);
        pCrowns.setMatrixAt(i, dummy.matrix);
        // Bright tropical multiplier so feathered palm frond texture gleams naturally
        color
          .set('#D2EEB4')
          .offsetHSL(
            (hash2(i + p.x, 3) - 0.5) * 0.04,
            0,
            (hash2(i + p.z, 4) - 0.5) * 0.08,
          );
        pCrowns.setColorAt(i, color);
        z.palmStates.push({
          tiltX: 0,
          tiltZ: 0,
          velX: 0,
          velZ: 0,
          felled: false,
          fallAngle: 0,
          fallVel: 0,
          fallDirX: 1,
          fallDirZ: 0,
          regrowTimer: 0,
          dirty: false,
          collider: findTreeCollider('palm', i),
        });
      });
      pTrunks.instanceMatrix.needsUpdate = true;
      pCrowns.instanceMatrix.needsUpdate = true;
      if (pCrowns.instanceColor) pCrowns.instanceColor.needsUpdate = true;
      pTrunks.castShadow = shadowsEnabled;
      pTrunks.receiveShadow = shadowsEnabled;
      pCrowns.castShadow = shadowsEnabled;
      pCrowns.receiveShadow = shadowsEnabled;
      pCrowns.customDepthMaterial = palmCrownDepthMat;
      pTrunks.computeBoundingSphere();
      pCrowns.computeBoundingSphere();
      zGroup.add(pTrunks, pCrowns);
      z.ownedMeshes.push(pTrunks, pCrowns);
      z.palmTrunksMesh = pTrunks;
      z.palmCrownsMesh = pCrowns;
      z.shadowCasters.push(pTrunks, pCrowns);
      z.shadowReceivers.push(pTrunks, pCrowns);
    }

    if (m.ferns.length > 0) {
      const fMesh = new THREE.InstancedMesh(fernGeo, fernMat, m.ferns.length);
      m.ferns.forEach((p, i) => {
        dummy.position.set(p.x, p.y - 0.05, p.z);
        dummy.rotation.set(0, p.rot, 0);
        dummy.scale.setScalar(p.scale);
        dummy.updateMatrix();
        fMesh.setMatrixAt(i, dummy.matrix);
        color
          .set('#CBE8A8')
          .offsetHSL(
            (hash2(i + p.x, 5) - 0.5) * 0.045,
            0,
            (hash2(i + p.z, 6) - 0.5) * 0.1,
          );
        fMesh.setColorAt(i, color);
        z.fernStates.push({
          tiltX: 0,
          tiltZ: 0,
          velX: 0,
          velZ: 0,
          squash: 0,
          dirty: false,
        });
      });
      fMesh.instanceMatrix.needsUpdate = true;
      if (fMesh.instanceColor) fMesh.instanceColor.needsUpdate = true;
      fMesh.receiveShadow = shadowsEnabled;
      fMesh.computeBoundingSphere();
      zGroup.add(fMesh);
      z.ownedMeshes.push(fMesh);
      z.fernMesh = fMesh;
      z.shadowReceivers.push(fMesh);
    }

    if (m.rocks.length > 0) {
      // Distribute across 3 distinct geological rock variants (Cluster, Stratified Slab, Cliff Crag)
      const rockBuckets: Array<Array<{ p: PropPlacement; origIdx: number }>> = [
        [],
        [],
        [],
      ];
      m.rocks.forEach((p, origIdx) => {
        const isRidge =
          Math.hypot(p.x - RIDGE_CENTER.x, p.z - RIDGE_CENTER.z) < 38;
        const rPick = hash2(p.x * 0.41 + origIdx * 2.1, p.z * 0.41);
        const variantIdx = isRidge
          ? rPick < 0.45
            ? 2
            : rPick < 0.78
              ? 0
              : 1
          : rPick < 0.42
            ? 0
            : rPick < 0.76
              ? 1
              : 2;
        rockBuckets[variantIdx].push({ p, origIdx });
      });

      rockBuckets.forEach((bucket, variantIdx) => {
        if (bucket.length === 0) return;
        const rMesh = new THREE.InstancedMesh(
          rockGeos[variantIdx],
          rockMat,
          bucket.length,
        );
        bucket.forEach(({ p, origIdx }, i) => {
          dummy.position.set(p.x, p.y - 0.18, p.z);
          dummy.rotation.set(
            (hash2(origIdx + p.x, 12) - 0.5) * 0.24,
            p.rot,
            (hash2(origIdx + p.z, 13) - 0.5) * 0.24,
          );
          dummy.scale.set(
            p.scale * (0.88 + hash2(origIdx + p.x, 14) * 0.26),
            p.scale * (0.82 + hash2(origIdx + p.z, 15) * 0.34),
            p.scale * (0.88 + hash2(origIdx + p.x, 16) * 0.26),
          );
          dummy.updateMatrix();
          rMesh.setMatrixAt(i, dummy.matrix);

          const isRidge =
            Math.hypot(p.x - RIDGE_CENTER.x, p.z - RIDGE_CENTER.z) < 38;
          const isCoast = p.y < 1.55;
          const tintHex = isRidge
            ? '#646B76'
            : isCoast
              ? '#B6AE9C'
              : '#949A92';
          color
            .set(tintHex)
            .offsetHSL(
              (hash2(origIdx + p.z, 19) - 0.5) * 0.025,
              0,
              (hash2(origIdx + p.x, 7) - 0.5) * 0.1,
            );
          rMesh.setColorAt(i, color);
        });
        rMesh.instanceMatrix.needsUpdate = true;
        if (rMesh.instanceColor) rMesh.instanceColor.needsUpdate = true;
        rMesh.castShadow = shadowsEnabled;
        rMesh.receiveShadow = shadowsEnabled;
        rMesh.computeBoundingSphere();
        zGroup.add(rMesh);
        z.ownedMeshes.push(rMesh);
        z.shadowCasters.push(rMesh);
        z.shadowReceivers.push(rMesh);
      });
    }

    if (m.monoliths.length > 0) {
      const mMesh = new THREE.InstancedMesh(
        monolithGeo,
        monolithMat,
        m.monoliths.length,
      );
      const isVolcanicZone = zoneId === 'basalt_ridge';
      const magmaMesh = isVolcanicZone
        ? new THREE.InstancedMesh(
            magmaCrackGeo,
            magmaCrackMat,
            m.monoliths.length,
          )
        : null;
      m.monoliths.forEach((p, i) => {
        dummy.position.set(p.x, p.y - 0.16, p.z);
        dummy.rotation.set(0, p.rot, 0);
        dummy.scale.set(p.scale, p.scale * (0.95 + (i % 4) * 0.14), p.scale);
        dummy.updateMatrix();
        mMesh.setMatrixAt(i, dummy.matrix);
        if (magmaMesh) {
          magmaMesh.setMatrixAt(i, dummy.matrix);
        }
      });
      mMesh.instanceMatrix.needsUpdate = true;
      mMesh.castShadow = shadowsEnabled;
      mMesh.receiveShadow = shadowsEnabled;
      mMesh.computeBoundingSphere();
      zGroup.add(mMesh);
      z.ownedMeshes.push(mMesh);
      z.shadowCasters.push(mMesh);
      z.shadowReceivers.push(mMesh);
      if (magmaMesh) {
        magmaMesh.instanceMatrix.needsUpdate = true;
        magmaMesh.computeBoundingSphere();
        zGroup.add(magmaMesh);
        z.ownedMeshes.push(magmaMesh);
      }
    }

    if (m.berries.length > 0) {
      const bMesh = new THREE.InstancedMesh(bushGeo, bushMat, m.berries.length);
      const frMesh = new THREE.InstancedMesh(
        fruitGeo,
        fruitMat,
        m.berries.length,
      );
      m.berries.forEach((b, i) => {
        const node: BerryNode = {
          index: i,
          zoneId,
          x: b.x,
          y: b.y,
          z: b.z,
          baseScale: b.baseScale,
          rotY: b.rotY,
          available: true,
          regrowTimer: 0,
          bushMesh: bMesh,
          fruitMesh: frMesh,
        };
        berryNodes.push(node);
        updateBerryInstance(node);
      });
      bMesh.castShadow = shadowsEnabled;
      bMesh.receiveShadow = shadowsEnabled;
      bMesh.computeBoundingSphere();
      frMesh.computeBoundingSphere();
      bMesh.frustumCulled = false;
      frMesh.frustumCulled = false;
      zGroup.add(bMesh, frMesh);
      z.ownedMeshes.push(bMesh, frMesh);
      z.shadowCasters.push(bMesh);
      z.shadowReceivers.push(bMesh);
    }

    for (let i = 0; i < m.colliders.length; i++) {
      m.colliders[i].disabled = false;
      colliders.push(m.colliders[i]);
    }

    group.add(zGroup);
    z.group = zGroup;
    z.state = 'loaded';
    z.loadTimeMs = Number((performance.now() - t0).toFixed(2));

    if (typeof performance !== 'undefined' && performance.mark) {
      performance.mark(`dino-zone-end:${zoneId}`);
      try {
        performance.measure(
          `dino-zone-load:${zoneId}`,
          `dino-zone-start:${zoneId}`,
          `dino-zone-end:${zoneId}`,
        );
      } catch {
        // ignore missing mark
      }
    }

    return {
      zoneId,
      loadedNow: true,
      loadTimeMs: z.loadTimeMs,
      propCount: getManifestPropCount(m),
    };
  };

  hydrateZoneSync('core_valley');

  const loadZone = (
    zoneId: BiomeZoneId,
    pinByUser = false,
  ): Promise<ZoneLoadResult> => {
    const z = zones[zoneId];
    if (pinByUser) {
      z.pinnedByUser = true;
    }
    if (z.state === 'loaded') {
      return Promise.resolve({
        zoneId,
        loadedNow: false,
        loadTimeMs: z.loadTimeMs,
        propCount: getManifestPropCount(z.manifest),
      });
    }
    if (z.loadPromise) {
      return z.loadPromise;
    }
    z.state = 'loading';
    z.loadPromise = new Promise<ZoneLoadResult>((resolve) => {
      window.setTimeout(() => {
        const res = hydrateZoneSync(zoneId);
        z.loadPromise = null;
        resolve(res);
      }, 0);
    });
    return z.loadPromise;
  };

  const evictZone = (
    zoneId: BiomeZoneId,
    force = false,
  ): ZoneEvictResult => {
    const z = zones[zoneId];
    const m = z.manifest;
    if (m.essential || z.state !== 'loaded' || (z.pinnedByUser && !force)) {
      return {
        zoneId,
        evictedNow: false,
        reclaimedProps: 0,
      };
    }

    if (z.group) {
      group.remove(z.group);
      z.group = null;
    }

    // Release GPU instanceMatrix & instanceColor buffers while keeping shared archetype geos/mats
    for (let i = 0; i < z.ownedMeshes.length; i++) {
      z.ownedMeshes[i].dispose();
    }
    z.ownedMeshes.length = 0;
    z.shadowCasters.length = 0;
    z.shadowReceivers.length = 0;
    z.coniferTrunksMesh = null;
    z.coniferCanopyMesh = null;
    z.coniferPlacements.length = 0;
    z.coniferStates.length = 0;
    z.broadleafTrunksMesh = null;
    z.broadleafCanopyMesh = null;
    z.broadleafPlacements.length = 0;
    z.broadleafStates.length = 0;
    z.palmTrunksMesh = null;
    z.palmCrownsMesh = null;
    z.palmStates.length = 0;
    z.fernMesh = null;
    z.fernStates.length = 0;

    // Remove zone's colliders & forage berry nodes
    for (let i = colliders.length - 1; i >= 0; i--) {
      if (colliders[i].zoneId === zoneId) {
        colliders.splice(i, 1);
      }
    }
    for (let i = berryNodes.length - 1; i >= 0; i--) {
      if (berryNodes[i].zoneId === zoneId) {
        berryNodes.splice(i, 1);
      }
    }

    z.state = 'evicted';
    z.pinnedByUser = false;

    return {
      zoneId,
      evictedNow: true,
      reclaimedProps: getManifestPropCount(m),
    };
  };

  const computeDistanceToZone = (
    m: ZoneManifest,
    px: number,
    pz: number,
  ): number => {
    if (m.isOuterRing) {
      const distCenter = Math.hypot(px, pz);
      return Math.max(0, m.triggerRadius - distCenter);
    }
    return Math.hypot(px - m.centerX, pz - m.centerZ);
  };

  const checkProximityZones = (
    px: number,
    pz: number,
    onZoneLoaded: (result: ZoneLoadResult) => void,
    onZoneEvicted?: (result: ZoneEvictResult) => void,
  ): void => {
    const distCenter = Math.hypot(px, pz);
    for (let i = 0; i < ZONE_ORDER.length; i++) {
      const id = ZONE_ORDER[i];
      const z = zones[id];
      const m = z.manifest;

      if (z.state === 'unloaded' || z.state === 'evicted') {
        const shouldStream = m.isOuterRing
          ? distCenter >= m.triggerRadius
          : Math.hypot(px - m.centerX, pz - m.centerZ) <= m.triggerRadius;
        if (shouldStream) {
          loadZone(id, false).then((res) => {
            if (res.loadedNow) {
              onZoneLoaded(res);
            }
          });
        }
      } else if (z.state === 'loaded' && !m.essential && !z.pinnedByUser) {
        // Hysteresis eviction buffer prevents streaming thrash along zone borders
        const shouldEvict = m.isOuterRing
          ? distCenter < m.triggerRadius - 32
          : Math.hypot(px - m.centerX, pz - m.centerZ) > m.triggerRadius + 38;
        if (shouldEvict) {
          const evRes = evictZone(id, false);
          if (evRes.evictedNow) {
            onZoneEvicted?.(evRes);
          }
        }
      }
    }
  };

  const getZoneStatuses = (
    px: number,
    pz: number,
    dinoCounts: Record<BiomeZoneId, number>,
  ): BiomeZoneStatus[] =>
    ZONE_ORDER.map((id) => {
      const z = zones[id];
      const m = z.manifest;
      return {
        id,
        label: m.label,
        essential: m.essential,
        state: z.state,
        distanceToPlayer: Math.round(computeDistanceToZone(m, px, pz)),
        triggerRadius: m.triggerRadius,
        loadTimeMs: z.loadTimeMs,
        propCount: getManifestPropCount(m),
        dinoCount: dinoCounts[id] ?? 0,
      };
    });

  const updateGroundTexture = (tex: THREE.CanvasTexture) => {
    terrainMat.map = tex;
    terrainMat.needsUpdate = true;
  };

  const setShadowsEnabled = (enabled: boolean) => {
    shadowsEnabled = enabled;
    terrainMesh.receiveShadow = enabled;
    waterMesh.receiveShadow = enabled;
    sanctuaryGroup.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        obj.castShadow = enabled;
        obj.receiveShadow = enabled;
      }
    });
    ZONE_ORDER.forEach((id) => {
      const z = zones[id];
      z.shadowCasters.forEach((m) => {
        m.castShadow = enabled;
      });
      z.shadowReceivers.forEach((m) => {
        m.receiveShadow = enabled;
      });
    });
  };

  const addWaterRipple = (
    x: number,
    z: number,
    amplitude = 0.28,
    maxRadius = 9.5,
  ) => {
    for (let i = 0; i < waterRipples.length; i++) {
      const r = waterRipples[i];
      if (r.active && r.age < 0.14 && Math.hypot(r.x - x, r.z - z) < 1.35) {
        r.amplitude = Math.min(0.65, Math.max(r.amplitude, amplitude));
        return;
      }
    }
    const slot = waterRipples[nextRippleSlot];
    nextRippleSlot = (nextRippleSlot + 1) % waterRipples.length;
    slot.x = x;
    slot.z = z;
    slot.age = 0;
    slot.maxAge = 1.65;
    slot.amplitude = THREE.MathUtils.clamp(amplitude, 0.08, 0.65);
    slot.maxRadius = maxRadius;
    slot.active = true;
  };

  const updateWater = (elapsed: number, dt = 0.016) => {
    waterBundle.updateShaderTime(elapsed);
    updatePropShaders(elapsed);
    for (let i = 0; i < sanctuaryInstances.length; i++) {
      sanctuaryInstances[i].update?.(elapsed, dt);
    }

    for (let i = 0; i < waterRipples.length; i++) {
      const r = waterRipples[i];
      if (!r.active) continue;
      r.age += dt;
      if (r.age >= r.maxAge) {
        r.active = false;
      }
    }

    // Push up to 6 active splash ripples to GPU shader uniform array (zero CPU vertex uploads!)
    waterBundle.updateRipples(waterRipples);
  };

  const _upAxis = new THREE.Vector3(0, 1, 0);
  const _tiltAxis = new THREE.Vector3();
  const _qYaw = new THREE.Quaternion();
  const _qTilt = new THREE.Quaternion();

  const writeTreeMatrix = (
    p: PropPlacement,
    st: DynamicTreeState,
    idx: number,
    isPalm: boolean,
    trunksMesh: THREE.InstancedMesh,
    crownsMesh: THREE.InstancedMesh,
  ) => {
    const yOff = isPalm ? -0.12 : -0.15;
    dummy.position.set(p.x, p.y + yOff, p.z);

    _qYaw.setFromAxisAngle(_upAxis, p.rot);
    const totalTiltX =
      st.tiltX +
      (st.felled ? st.fallDirZ * st.fallAngle : 0) +
      (isPalm ? (hash2(idx + p.x, 9) - 0.5) * 0.16 : 0);
    const totalTiltZ =
      st.tiltZ -
      (st.felled ? st.fallDirX * st.fallAngle : 0) +
      (isPalm ? (hash2(idx + p.z, 10) - 0.5) * 0.16 : 0);

    const tiltMag = Math.hypot(totalTiltX, totalTiltZ);
    if (tiltMag > 0.0005) {
      _tiltAxis.set(totalTiltX / tiltMag, 0, totalTiltZ / tiltMag);
      _qTilt.setFromAxisAngle(_tiltAxis, tiltMag);
      dummy.quaternion.copy(_qTilt).multiply(_qYaw);
    } else {
      dummy.quaternion.copy(_qYaw);
    }

    const regrowScale =
      st.felled && st.regrowTimer < 2.5
        ? THREE.MathUtils.clamp(1 - st.regrowTimer / 2.5, 0.05, 1)
        : 1;
    const s = p.scale * regrowScale;
    if (isPalm) {
      dummy.scale.setScalar(s);
    } else {
      dummy.scale.set(s, s * (0.92 + (idx % 5) * 0.05), s);
    }
    dummy.updateMatrix();
    trunksMesh.setMatrixAt(idx, dummy.matrix);
    crownsMesh.setMatrixAt(idx, dummy.matrix);
  };

  const applyPropImpactInRadius = (
    cx: number,
    cz: number,
    radius: number,
    dirX: number,
    dirZ: number,
    force: number,
    canFellTrees: boolean,
    onImpact?: (evt: PropImpactEvent) => void,
  ): number => {
    let hitCount = 0;
    const rSq = radius * radius;

    for (let zIdx = 0; zIdx < ZONE_ORDER.length; zIdx++) {
      const z = zones[ZONE_ORDER[zIdx]];
      if (z.state !== 'loaded') continue;
      const m = z.manifest;

      const hitTreeList = (
        placements: PropPlacement[],
        states: DynamicTreeState[],
        kind: 'conifer' | 'palm',
      ) => {
        for (let i = 0; i < placements.length; i++) {
          const p = placements[i];
          const st = states[i];
          if (!st || st.felled) continue;
          const dx = p.x - cx;
          const dz = p.z - cz;
          const dSq = dx * dx + dz * dz;
          const maxD = radius + 0.8 * p.scale;
          if (dSq > maxD * maxD) continue;

          const d = Math.max(0.2, Math.sqrt(dSq));
          const pushX = Math.abs(dirX) + Math.abs(dirZ) > 0.05 ? dirX : dx / d;
          const pushZ = Math.abs(dirX) + Math.abs(dirZ) > 0.05 ? dirZ : dz / d;
          const pLen = Math.hypot(pushX, pushZ) || 1;
          const nx = pushX / pLen;
          const nz = pushZ / pLen;
          const effForce = force * (1 - d / (maxD * 1.25));

          st.velX += nz * effForce * 3.8;
          st.velZ += -nx * effForce * 3.8;
          st.dirty = true;
          hitCount++;

          const shouldFell = canFellTrees && effForce >= 0.72;
          if (shouldFell) {
            st.felled = true;
            st.fallDirX = nx;
            st.fallDirZ = nz;
            st.fallAngle = 0.08;
            st.fallVel = 1.65 + effForce * 0.9;
            st.regrowTimer = 32.0;
            st.collider.disabled = true;
          }

          if (onImpact) {
            onImpact({
              kind,
              x: p.x,
              y: p.y + 2.2 * p.scale,
              z: p.z,
              felled: shouldFell,
              intensity: THREE.MathUtils.clamp(effForce, 0.25, 1.5),
            });
          }
        }
      };

      hitTreeList(z.coniferPlacements, z.coniferStates, 'conifer');
      hitTreeList(z.broadleafPlacements, z.broadleafStates, 'conifer');
      hitTreeList(m.palms, z.palmStates, 'palm');

      if (onImpact && force >= 0.55) {
        for (let i = 0; i < m.rocks.length; i++) {
          const r = m.rocks[i];
          const dx = r.x - cx;
          const dz = r.z - cz;
          if (dx * dx + dz * dz <= rSq + r.scale * r.scale) {
            hitCount++;
            onImpact({
              kind: 'rock',
              x: r.x,
              y: r.y + 0.6 * r.scale,
              z: r.z,
              felled: false,
              intensity: THREE.MathUtils.clamp(force, 0.3, 1.2),
            });
          }
        }
        for (let i = 0; i < m.monoliths.length; i++) {
          const ml = m.monoliths[i];
          const dx = ml.x - cx;
          const dz = ml.z - cz;
          if (dx * dx + dz * dz <= rSq + ml.scale * ml.scale * 1.3) {
            hitCount++;
            onImpact({
              kind: 'monolith',
              x: ml.x,
              y: ml.y + 1.1 * ml.scale,
              z: ml.z,
              felled: false,
              intensity: THREE.MathUtils.clamp(force, 0.35, 1.3),
            });
          }
        }
      }
    }

    return hitCount;
  };

  const updateInteractiveFoliage = (
    dt: number,
    _elapsed: number,
    focusX: number,
    focusZ: number,
    actors: FoliageContactActor[],
    onImpact?: (evt: PropImpactEvent) => void,
  ): void => {
    const clampedDt = Math.min(0.05, dt);

    for (let zIdx = 0; zIdx < ZONE_ORDER.length; zIdx++) {
      const z = zones[ZONE_ORDER[zIdx]];
      if (z.state !== 'loaded') continue;
      const m = z.manifest;

      const stepTrees = (
        placements: PropPlacement[],
        states: DynamicTreeState[],
        isPalm: boolean,
        trunksMesh: THREE.InstancedMesh | null,
        crownsMesh: THREE.InstancedMesh | null,
      ) => {
        if (!trunksMesh || !crownsMesh) return;
        let meshDirty = false;
        const kind: 'conifer' | 'palm' = isPalm ? 'palm' : 'conifer';

        for (let i = 0; i < placements.length; i++) {
          const p = placements[i];
          const st = states[i];
          if (
            !st.felled &&
            Math.abs(p.x - focusX) < 38 &&
            Math.abs(p.z - focusZ) < 38
          ) {
            const trunkR = (isPalm ? 0.68 : 0.78) * p.scale;
            for (let aIdx = 0; aIdx < actors.length; aIdx++) {
              const act = actors[aIdx];
              const dx = p.x - act.x;
              const dz = p.z - act.z;
              const touchD = trunkR + act.radius + 0.32;
              const dSq = dx * dx + dz * dz;
              if (dSq < touchD * touchD && dSq > 0.001) {
                const spd = Math.hypot(act.vx, act.vz);
                if (spd > 1.2) {
                  const d = Math.sqrt(dSq);
                  const nx = dx / d;
                  const nz = dz / d;
                  const bump = Math.min(1.6, (spd / 9.5) * (act.radius / 1.1));
                  st.velX += nz * bump * 16 * clampedDt;
                  st.velZ += -nx * bump * 16 * clampedDt;
                  st.dirty = true;

                  if (spd > 11.2 && act.radius >= 0.95 && !st.felled) {
                    st.felled = true;
                    st.fallDirX = nx;
                    st.fallDirZ = nz;
                    st.fallAngle = 0.06;
                    st.fallVel = 2.1;
                    st.regrowTimer = 32.0;
                    st.collider.disabled = true;
                    if (onImpact) {
                      onImpact({
                        kind,
                        x: p.x,
                        y: p.y + 2.2 * p.scale,
                        z: p.z,
                        felled: true,
                        intensity: 1.25,
                      });
                    }
                  } else if (
                    spd > 4.5 &&
                    Math.hypot(st.tiltX, st.tiltZ) < 0.06 &&
                    onImpact
                  ) {
                    onImpact({
                      kind,
                      x: p.x,
                      y: p.y + 2.4 * p.scale,
                      z: p.z,
                      felled: false,
                      intensity: 0.45,
                    });
                  }
                }
              }
            }
          }

          if (st.felled) {
            st.dirty = true;
            if (st.fallAngle < 1.44) {
              st.fallVel += 4.8 * clampedDt;
              st.fallAngle += st.fallVel * clampedDt;
              if (st.fallAngle >= 1.44) {
                st.fallAngle = 1.44;
                if (st.fallVel > 1.2) {
                  st.fallVel = -st.fallVel * 0.22;
                } else {
                  st.fallVel = 0;
                }
              }
            }
            st.regrowTimer -= clampedDt;
            if (st.regrowTimer <= 0) {
              st.felled = false;
              st.fallAngle = 0;
              st.fallVel = 0;
              st.tiltX = 0;
              st.tiltZ = 0;
              st.velX = 0;
              st.velZ = 0;
              st.collider.disabled = false;
            }
          }

          if (st.dirty) {
            const springK = 36;
            const dampC = 5.2;
            st.velX += (-springK * st.tiltX - dampC * st.velX) * clampedDt;
            st.velZ += (-springK * st.tiltZ - dampC * st.velZ) * clampedDt;
            st.tiltX = THREE.MathUtils.clamp(
              st.tiltX + st.velX * clampedDt,
              -0.42,
              0.42,
            );
            st.tiltZ = THREE.MathUtils.clamp(
              st.tiltZ + st.velZ * clampedDt,
              -0.42,
              0.42,
            );

            writeTreeMatrix(p, st, i, isPalm, trunksMesh, crownsMesh);
            meshDirty = true;

            if (
              !st.felled &&
              Math.abs(st.tiltX) < 0.002 &&
              Math.abs(st.tiltZ) < 0.002 &&
              Math.abs(st.velX) < 0.005 &&
              Math.abs(st.velZ) < 0.005
            ) {
              st.tiltX = 0;
              st.tiltZ = 0;
              st.velX = 0;
              st.velZ = 0;
              st.dirty = false;
            }
          }
        }

        if (meshDirty) {
          trunksMesh.instanceMatrix.needsUpdate = true;
          crownsMesh.instanceMatrix.needsUpdate = true;
        }
      };

      stepTrees(
        z.coniferPlacements,
        z.coniferStates,
        false,
        z.coniferTrunksMesh,
        z.coniferCanopyMesh,
      );
      stepTrees(
        z.broadleafPlacements,
        z.broadleafStates,
        false,
        z.broadleafTrunksMesh,
        z.broadleafCanopyMesh,
      );
      stepTrees(
        m.palms,
        z.palmStates,
        true,
        z.palmTrunksMesh,
        z.palmCrownsMesh,
      );

      if (z.fernMesh && m.ferns.length > 0) {
        let fernDirty = false;
        for (let i = 0; i < m.ferns.length; i++) {
          const p = m.ferns[i];
          const st = z.fernStates[i];
          if (Math.abs(p.x - focusX) < 32 && Math.abs(p.z - focusZ) < 32) {
            for (let aIdx = 0; aIdx < actors.length; aIdx++) {
              const act = actors[aIdx];
              const dx = p.x - act.x;
              const dz = p.z - act.z;
              const touchR = act.radius + 0.95 * p.scale;
              const dSq = dx * dx + dz * dz;
              if (dSq < touchR * touchR) {
                const d = Math.max(0.12, Math.sqrt(dSq));
                const overlap = 1 - d / touchR;
                const nx = dx / d;
                const nz = dz / d;
                const targetX = nz * overlap * 0.78;
                const targetZ = -nx * overlap * 0.78;
                st.velX += (targetX - st.tiltX) * 28 * clampedDt;
                st.velZ += (targetZ - st.tiltZ) * 28 * clampedDt;
                st.squash = Math.max(st.squash, overlap * 0.36);
                st.dirty = true;
              }
            }
          }

          if (st.dirty) {
            st.velX += (-26 * st.tiltX - 4.8 * st.velX) * clampedDt;
            st.velZ += (-26 * st.tiltZ - 4.8 * st.velZ) * clampedDt;
            st.tiltX = THREE.MathUtils.clamp(
              st.tiltX + st.velX * clampedDt,
              -0.85,
              0.85,
            );
            st.tiltZ = THREE.MathUtils.clamp(
              st.tiltZ + st.velZ * clampedDt,
              -0.85,
              0.85,
            );
            st.squash = Math.max(0, st.squash - clampedDt * 1.8);

            dummy.position.set(p.x, p.y - 0.05, p.z);
            _qYaw.setFromAxisAngle(_upAxis, p.rot);
            const tiltMag = Math.hypot(st.tiltX, st.tiltZ);
            if (tiltMag > 0.001) {
              _tiltAxis.set(st.tiltX / tiltMag, 0, st.tiltZ / tiltMag);
              _qTilt.setFromAxisAngle(_tiltAxis, tiltMag);
              dummy.quaternion.copy(_qTilt).multiply(_qYaw);
            } else {
              dummy.quaternion.copy(_qYaw);
            }
            const sx = p.scale * (1 + st.squash * 0.25);
            const sy = p.scale * (1 - st.squash);
            dummy.scale.set(sx, sy, sx);
            dummy.updateMatrix();
            z.fernMesh.setMatrixAt(i, dummy.matrix);
            fernDirty = true;

            if (
              st.squash < 0.005 &&
              Math.abs(st.tiltX) < 0.003 &&
              Math.abs(st.tiltZ) < 0.003 &&
              Math.abs(st.velX) < 0.006 &&
              Math.abs(st.velZ) < 0.006
            ) {
              st.tiltX = 0;
              st.tiltZ = 0;
              st.velX = 0;
              st.velZ = 0;
              st.squash = 0;
              st.dirty = false;
            }
          }
        }
        if (fernDirty) {
          z.fernMesh.instanceMatrix.needsUpdate = true;
        }
      }
    }
  };

  return {
    group,
    waterMesh,
    berryNodes,
    colliders,
    updateWater,
    addWaterRipple,
    updateInteractiveFoliage,
    applyPropImpactInRadius,
    updateBerryInstance,
    updateGroundTexture,
    setShadowsEnabled,
    loadZone,
    evictZone,
    checkProximityZones,
    getZoneStatuses,
    dispose: () => {
      ZONE_ORDER.forEach((id) => {
        const z = zones[id];
        if (z.group) {
          group.remove(z.group);
          z.group = null;
        }
        for (let i = 0; i < z.ownedMeshes.length; i++) {
          z.ownedMeshes[i].dispose();
        }
        z.ownedMeshes.length = 0;
      });
      disposables.forEach((d) => d.dispose());
    },
  };
}
