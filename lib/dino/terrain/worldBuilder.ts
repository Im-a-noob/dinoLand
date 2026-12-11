import * as THREE from 'three';
import type { BiomeZoneId, BiomeZoneStatus, QualityTier } from '../types';
import {
  getActiveIslandLayout,
  getIslandConfig,
  setIslandConfig,
} from './heightfield';
import {
  buildIslandLandmarksGroup,
  computeIslandLandmarks,
  updateExoticFoodNode,
} from './landmarkBuilder';
import { buildTerrainGeometryData } from './mapGenerator';
import { createSharedWorldPropAssets } from './propGeometries';
import {
  BerryNode,
  FoliageContactActor,
  ISLAND_SIZE,
  IslandMapConfig,
  PropImpactEvent,
  PropPlacement,
  DynamicTreeState,
  WATER_LEVEL,
  WaterWaveRipple,
  WorldCollider,
  WorldEnvironment,
  ZoneEvictResult,
  ZoneLoadResult,
  ZoneRuntimeState,
} from './terrainTypes';
import {
  createCinematicWaterMaterial,
  createPrehistoricTerrainMaterial,
} from './worldMaterials';
import { buildIslandZoneManifests, ZONE_ORDER } from './zoneManifests';

/**
 * Builds the Prehistoric Island 3D World Environment:
 * - Sculpted heightfield island with vertex-colored elevation/slope biomes
 * - Stylized Dino Simulator-inspired landmarks (plateau, waterfall, mudpools, bridge, bone yards, arches)
 * - Animated lagoon & ocean water with dynamic ripple injection
 * - Proximity-streamed biome zones (conifers, palms, ferns, basalt monoliths, boulders, berry bushes)
 * - Interactive tree sway, felling, and fern trampling physics
 */
export function buildPrehistoricWorld(
  groundTex: THREE.CanvasTexture,
  shadowsEnabled: boolean,
  qualityTier: QualityTier = 'balanced',
  mapConfig?: IslandMapConfig,
): WorldEnvironment {
  if (mapConfig) {
    setIslandConfig(mapConfig);
  }
  const activeMapConfig = getIslandConfig();
  const layout = getActiveIslandLayout();

  const group = new THREE.Group();
  group.name = 'prehistoric_island_world';

  const disposables: Array<{ dispose: () => void }> = [];

  // 1. Heightfield Terrain Mesh (shared single source of truth with GLB map exporter)
  const segs = qualityTier === 'ultra' ? 200 : qualityTier === 'balanced' ? 168 : 120;
  const { terrainGeometry: terrainGeo, shadowGeometry } = buildTerrainGeometryData(
    activeMapConfig,
    segs,
  );
  shadowGeometry.dispose();
  disposables.push(terrainGeo);

  groundTex.wrapS = THREE.RepeatWrapping;
  groundTex.wrapT = THREE.RepeatWrapping;
  groundTex.repeat.set(44, 44);

  const terrainMat = createPrehistoricTerrainMaterial(
    groundTex,
    disposables,
    qualityTier,
    {
      nestX: layout.nestPos.x,
      nestZ: layout.nestPos.z,
      lagoonX: layout.lagoonCenter.x,
      lagoonZ: layout.lagoonCenter.z,
      ridgeX: layout.ridgeCenter.x,
      ridgeZ: layout.ridgeCenter.z,
      shrineX: layout.shrineSpots[0]?.[0] ?? 24,
      shrineZ: layout.shrineSpots[0]?.[1] ?? 21,
      mud0X: layout.mudpools[0]?.x ?? -2,
      mud0Z: layout.mudpools[0]?.z ?? 30,
      mud1X: layout.mudpools[1]?.x ?? -28,
      mud1Z: layout.mudpools[1]?.z ?? -2,
    },
  );
  disposables.push(terrainMat);

  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.name = 'island_terrain_mesh';
  terrainMesh.receiveShadow = true;
  terrainMesh.castShadow = false;
  group.add(terrainMesh);

  // 1b. Prehistoric Landmarks (Waterfall, Mudpools, Timber Bridge, Bone Yards, Passage Arch, Exotic Flora)
  const landmarks = computeIslandLandmarks(activeMapConfig);
  const landmarksBundle = buildIslandLandmarksGroup(
    landmarks,
    shadowsEnabled,
    disposables,
  );
  group.add(landmarksBundle.group);

  // 2. Animated Prehistoric Ocean & Lagoon Water
  const ripples: WaterWaveRipple[] = Array.from({ length: 6 }, () => ({
    x: 0,
    z: 0,
    age: 0,
    maxAge: 1.5,
    amplitude: 0,
    maxRadius: 6,
    active: false,
  }));
  const waterBundle = createCinematicWaterMaterial(disposables, qualityTier);
  const waterGeo = new THREE.PlaneGeometry(ISLAND_SIZE * 1.8, ISLAND_SIZE * 1.8, 64, 64);
  waterGeo.rotateX(-Math.PI / 2);
  const waterMesh = new THREE.Mesh(waterGeo, waterBundle.material);
  waterMesh.position.y = WATER_LEVEL;
  waterMesh.name = 'prehistoric_ocean_water';
  waterMesh.receiveShadow = true;
  group.add(waterMesh);
  disposables.push(waterGeo, waterBundle.material);

  // 3. Zone Manifests & Prop Assets
  const manifests = buildIslandZoneManifests(activeMapConfig.seed);
  const propAssets = createSharedWorldPropAssets(disposables, qualityTier);

  const berryNodes: BerryNode[] = [];
  const activeColliders: WorldCollider[] = [];
  const zones = new Map<BiomeZoneId, ZoneRuntimeState>();

  for (const zId of ZONE_ORDER) {
    const manifest = manifests[zId];
    zones.set(zId, {
      manifest,
      state: 'unloaded',
      pinnedByUser: false,
      loadTimeMs: 0,
      group: null,
      ownedMeshes: [],
      shadowCasters: [],
      shadowReceivers: [],
      loadPromise: null,
      coniferTrunksMesh: null,
      coniferCanopyMesh: null,
      coniferPlacements: manifest.conifers,
      coniferStates: manifest.conifers.map((p, idx) => ({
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
        collider:
          manifest.colliders.find(
            (c) =>
              c.kind === 'conifer' &&
              c.propIndex === idx &&
              Math.hypot(c.x - p.x, c.z - p.z) < 0.1,
          ) ?? {
            x: p.x,
            y: p.y,
            z: p.z,
            radius: 0.78 * p.scale,
            kind: 'conifer',
            zoneId: zId,
            propIndex: idx,
            disabled: false,
          },
      })),
      broadleafTrunksMesh: null,
      broadleafCanopyMesh: null,
      broadleafPlacements: manifest.broadleafs,
      broadleafStates: manifest.broadleafs.map((p, idx) => ({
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
        collider:
          manifest.colliders.find(
            (c) =>
              c.kind === 'conifer' &&
              c.propIndex === idx &&
              Math.hypot(c.x - p.x, c.z - p.z) < 0.1,
          ) ?? {
            x: p.x,
            y: p.y,
            z: p.z,
            radius: 0.82 * p.scale,
            kind: 'conifer',
            zoneId: zId,
            propIndex: idx,
            disabled: false,
          },
      })),
      palmTrunksMesh: null,
      palmCrownsMesh: null,
      palmStates: manifest.palms.map((p, idx) => ({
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
        collider:
          manifest.colliders.find((c) => c.kind === 'palm' && c.propIndex === idx) ?? {
            x: p.x,
            y: p.y,
            z: p.z,
            radius: 0.68 * p.scale,
            kind: 'palm',
            zoneId: zId,
            propIndex: idx,
            disabled: false,
          },
      })),
      fernMesh: null,
      fernStates: manifest.ferns.map(() => ({
        tiltX: 0,
        tiltZ: 0,
        velX: 0,
        velZ: 0,
        squash: 0,
        dirty: false,
      })),
    });

    for (const b of manifest.berries) {
      berryNodes.push({
        index: berryNodes.length,
        zoneId: zId,
        x: b.x,
        y: b.y,
        z: b.z,
        baseScale: b.baseScale,
        rotY: b.rotY,
        available: true,
        regrowTimer: 0,
      });
    }
  }

  let currentShadows = shadowsEnabled;
  const dummy = new THREE.Object3D();

  const rebuildActiveColliders = () => {
    activeColliders.length = 0;
    for (const lc of landmarksBundle.colliders) {
      activeColliders.push(lc);
    }
    zones.forEach((zr) => {
      if (zr.state === 'loaded') {
        for (const c of zr.manifest.colliders) {
          activeColliders.push(c);
        }
      }
    });
  };

  const makeInstanced = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    placements: PropPlacement[],
    castShadow: boolean,
    receiveShadow: boolean,
    customDepth?: THREE.Material,
  ): THREE.InstancedMesh | null => {
    if (placements.length === 0) return null;
    const im = new THREE.InstancedMesh(geo, mat, placements.length);
    im.castShadow = castShadow && currentShadows;
    im.receiveShadow = receiveShadow;
    if (customDepth) im.customDepthMaterial = customDepth;
    for (let i = 0; i < placements.length; i++) {
      const p = placements[i];
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, p.rot, 0);
      dummy.scale.setScalar(p.scale);
      dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix);
    }
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    return im;
  };

  const loadZone = async (
    zoneId: BiomeZoneId,
    pinByUser = false,
  ): Promise<ZoneLoadResult> => {
    const zr = zones.get(zoneId);
    if (!zr) {
      return { zoneId, loadedNow: false, loadTimeMs: 0, propCount: 0 };
    }
    if (pinByUser) zr.pinnedByUser = true;
    if (zr.state === 'loaded') {
      return {
        zoneId,
        loadedNow: false,
        loadTimeMs: zr.loadTimeMs,
        propCount:
          zr.manifest.conifers.length +
          zr.manifest.broadleafs.length +
          zr.manifest.palms.length +
          zr.manifest.ferns.length +
          zr.manifest.grassTufts.length +
          zr.manifest.rocks.length,
      };
    }

    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const zGroup = new THREE.Group();
    zGroup.name = `biome_zone_${zoneId}`;

    const { manifest } = zr;
    const owned: THREE.InstancedMesh[] = [];
    const casters: THREE.InstancedMesh[] = [];
    const receivers: THREE.InstancedMesh[] = [];

    const addIm = (im: THREE.InstancedMesh | null, cast: boolean, rec: boolean) => {
      if (!im) return;
      zGroup.add(im);
      owned.push(im);
      if (cast) casters.push(im);
      if (rec) receivers.push(im);
    };

    const conTrunks = makeInstanced(propAssets.trunkGeo, propAssets.trunkMat, manifest.conifers, true, true);
    const conCanopy = makeInstanced(propAssets.canopyGeo, propAssets.canopyMat, manifest.conifers, true, true, propAssets.canopyDepthMat);
    zr.coniferTrunksMesh = conTrunks;
    zr.coniferCanopyMesh = conCanopy;
    addIm(conTrunks, true, true);
    addIm(conCanopy, true, true);

    const broadTrunks = makeInstanced(propAssets.broadleafTrunkGeo, propAssets.broadleafTrunkMat, manifest.broadleafs, true, true);
    const broadCanopy = makeInstanced(propAssets.broadleafCanopyGeo, propAssets.broadleafCanopyMat, manifest.broadleafs, true, true, propAssets.broadleafCanopyDepthMat);
    zr.broadleafTrunksMesh = broadTrunks;
    zr.broadleafCanopyMesh = broadCanopy;
    addIm(broadTrunks, true, true);
    addIm(broadCanopy, true, true);

    const palmTrunks = makeInstanced(propAssets.palmTrunkGeo, propAssets.palmTrunkMat, manifest.palms, true, true);
    const palmCrowns = makeInstanced(propAssets.palmCrownGeo, propAssets.palmCrownMat, manifest.palms, true, true, propAssets.palmCrownDepthMat);
    zr.palmTrunksMesh = palmTrunks;
    zr.palmCrownsMesh = palmCrowns;
    addIm(palmTrunks, true, true);
    addIm(palmCrowns, true, true);

    const ferns = makeInstanced(propAssets.fernGeo, propAssets.fernMat, manifest.ferns, false, true);
    zr.fernMesh = ferns;
    addIm(ferns, false, true);

    const grassTufts = makeInstanced(
      propAssets.grassGeo,
      propAssets.grassMat,
      manifest.grassTufts.map((g) => ({ ...g, y: g.y - 0.04 })),
      false,
      true,
    );
    addIm(grassTufts, false, true);

    // Split geological boulders across all 3 sculpted rock variants (clustered, flat slab, jagged crag)
    const rockBuckets: [PropPlacement[], PropPlacement[], PropPlacement[]] = [[], [], []];
    for (let i = 0; i < manifest.rocks.length; i++) {
      const rp = manifest.rocks[i];
      rockBuckets[i % 3].push({ ...rp, y: rp.y - 0.12 });
    }
    const rockColor = new THREE.Color();
    for (let v = 0; v < 3; v++) {
      const bucket = rockBuckets[v];
      if (bucket.length === 0) continue;
      const im = makeInstanced(propAssets.rockGeos[v], propAssets.rockMat, bucket, true, true);
      if (im) {
        for (let i = 0; i < bucket.length; i++) {
          const rp = bucket[i];
          const warm = ((i * 73 + v * 19) % 10) / 10;
          const lum = 0.88 + warm * 0.14;
          const isRidge =
            Math.hypot(rp.x - layout.ridgeCenter.x, rp.z - layout.ridgeCenter.z) < 72;
          if (isRidge) {
            rockColor.setRGB(lum * 0.78, lum * 0.76, lum * 0.75);
          } else {
            rockColor.setRGB(lum, lum * (0.98 + warm * 0.04), lum * 0.94);
          }
          im.setColorAt(i, rockColor);
        }
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
      }
      addIm(im, true, true);
    }

    const monoliths = makeInstanced(
      propAssets.monolithGeo,
      propAssets.monolithMat,
      manifest.monoliths.map((m) => ({ ...m, y: m.y - 0.14 })),
      true,
      true,
    );
    addIm(monoliths, true, true);

    if (zoneId === 'basalt_ridge' && manifest.monoliths.length > 0) {
      const magmaCollars = makeInstanced(
        propAssets.magmaCrackGeo,
        propAssets.magmaCrackMat,
        manifest.monoliths.map((m) => ({ ...m, y: m.y - 0.06, scale: m.scale * 1.08 })),
        false,
        false,
      );
      addIm(magmaCollars, false, false);
    }

    const zoneBerries = berryNodes.filter((b) => b.zoneId === zoneId);
    if (zoneBerries.length > 0) {
      const bushIm = new THREE.InstancedMesh(propAssets.bushGeo, propAssets.bushMat, zoneBerries.length);
      const fruitIm = new THREE.InstancedMesh(propAssets.fruitGeo, propAssets.fruitMat, zoneBerries.length);
      bushIm.castShadow = currentShadows;
      bushIm.receiveShadow = true;
      fruitIm.castShadow = false;
      zoneBerries.forEach((bn, idx) => {
        bn.bushMesh = bushIm;
        bn.fruitMesh = fruitIm;
        dummy.position.set(bn.x, bn.y, bn.z);
        dummy.rotation.set(0, bn.rotY, 0);
        dummy.scale.setScalar(bn.baseScale);
        dummy.updateMatrix();
        bushIm.setMatrixAt(idx, dummy.matrix);
        dummy.scale.setScalar(bn.available ? bn.baseScale : 0.001);
        dummy.updateMatrix();
        fruitIm.setMatrixAt(idx, dummy.matrix);
      });
      bushIm.instanceMatrix.needsUpdate = true;
      fruitIm.instanceMatrix.needsUpdate = true;
      addIm(bushIm, true, true);
      addIm(fruitIm, false, false);
    }

    group.add(zGroup);
    zr.group = zGroup;
    zr.ownedMeshes = owned;
    zr.shadowCasters = casters;
    zr.shadowReceivers = receivers;
    zr.state = 'loaded';
    zr.loadTimeMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
    rebuildActiveColliders();

    const propCount =
      manifest.conifers.length +
      manifest.broadleafs.length +
      manifest.palms.length +
      manifest.ferns.length +
      manifest.grassTufts.length +
      manifest.rocks.length +
      manifest.monoliths.length +
      zoneBerries.length;

    return {
      zoneId,
      loadedNow: true,
      loadTimeMs: zr.loadTimeMs,
      propCount,
    };
  };

  const evictZone = (zoneId: BiomeZoneId, force = false): ZoneEvictResult => {
    const zr = zones.get(zoneId);
    if (!zr || zr.state !== 'loaded' || (zr.manifest.essential && !force)) {
      return { zoneId, evictedNow: false, reclaimedProps: 0 };
    }
    if (zr.pinnedByUser && !force) {
      return { zoneId, evictedNow: false, reclaimedProps: 0 };
    }
    const count = zr.ownedMeshes.reduce((acc, m) => acc + m.count, 0);
    if (zr.group) {
      group.remove(zr.group);
    }
    zr.ownedMeshes.forEach((m) => m.dispose());
    zr.ownedMeshes = [];
    zr.shadowCasters = [];
    zr.shadowReceivers = [];
    zr.group = null;
    zr.coniferTrunksMesh = null;
    zr.coniferCanopyMesh = null;
    zr.broadleafTrunksMesh = null;
    zr.broadleafCanopyMesh = null;
    zr.palmTrunksMesh = null;
    zr.palmCrownsMesh = null;
    zr.fernMesh = null;
    zr.state = 'evicted';
    rebuildActiveColliders();
    return { zoneId, evictedNow: true, reclaimedProps: count };
  };

  void loadZone('core_valley', true);
  void loadZone('lagoon_basin', false);

  return {
    group,
    waterMesh,
    berryNodes,
    exoticFoodNodes: landmarksBundle.exoticFoodNodes,
    bananaTreeNodes: landmarksBundle.bananaTreeNodes,
    bounceMushrooms: landmarksBundle.bounceMushrooms,
    flowerGates: landmarksBundle.flowerGates,
    secretRocks: landmarksBundle.secretRocks,
    wildEggs: landmarksBundle.wildEggs,
    colliders: activeColliders,
    landmarks,
    config: activeMapConfig,
    updateExoticFoodNode,
    spawnDroppedBanana: landmarksBundle.spawnDroppedBanana,
    updateWater: (elapsed: number, dt = 0.016) => {
      let hasActiveRipple = false;
      for (let i = 0; i < ripples.length; i++) {
        const r = ripples[i];
        if (!r.active) continue;
        r.age += dt;
        if (r.age >= r.maxAge) {
          r.active = false;
        }
        hasActiveRipple = true;
      }
      waterBundle.updateShaderTime(elapsed);
      if (hasActiveRipple) {
        waterBundle.updateRipples(ripples);
      }
      propAssets.updatePropShaders(elapsed);
      landmarksBundle.update(elapsed, dt);
    },
    addWaterRipple: (x: number, z: number, amplitude = 0.28, maxRadius = 7.5) => {
      let slot = ripples.find((r) => !r.active);
      if (!slot) {
        slot = ripples.reduce((oldest, curr) =>
          curr.age > oldest.age ? curr : oldest,
        );
      }
      slot.x = x;
      slot.z = z;
      slot.age = 0;
      slot.maxAge = 1.65;
      slot.amplitude = amplitude;
      slot.maxRadius = maxRadius;
      slot.active = true;
      waterBundle.updateRipples(ripples);
    },
    updateInteractiveFoliage: (
      dt: number,
      _elapsed: number,
      _focusX: number,
      _focusZ: number,
      actors: FoliageContactActor[],
      onImpact?: (evt: PropImpactEvent) => void,
    ) => {
      zones.forEach((zr) => {
        if (zr.state !== 'loaded' || !zr.fernMesh) return;
        let fernDirty = false;
        const ferns = zr.manifest.ferns;
        for (let i = 0; i < ferns.length; i++) {
          const f = ferns[i];
          const st = zr.fernStates[i];
          for (let a = 0; a < actors.length; a++) {
            const act = actors[a];
            const dx = f.x - act.x;
            const dz = f.z - act.z;
            const distSq = dx * dx + dz * dz;
            const hitR = act.radius + 0.85 * f.scale;
            if (distSq < hitR * hitR && distSq > 1e-4) {
              const dist = Math.sqrt(distSq);
              const push = (1 - dist / hitR) * 0.65;
              st.velX += (dz / dist) * push * 18 * dt;
              st.velZ += (-dx / dist) * push * 18 * dt;
              st.squash = Math.min(0.45, st.squash + push * 0.5);
              st.dirty = true;
            }
          }
          if (st.dirty || Math.abs(st.tiltX) > 0.002 || Math.abs(st.tiltZ) > 0.002 || st.squash > 0.002) {
            st.velX += (-st.tiltX * 36 - st.velX * 6) * dt;
            st.velZ += (-st.tiltZ * 36 - st.velZ * 6) * dt;
            st.tiltX += st.velX * dt;
            st.tiltZ += st.velZ * dt;
            st.squash = Math.max(0, st.squash - dt * 1.4);
            dummy.position.set(f.x, f.y, f.z);
            dummy.rotation.set(st.tiltX, f.rot, st.tiltZ);
            dummy.scale.set(f.scale * (1 + st.squash * 0.25), f.scale * (1 - st.squash * 0.35), f.scale * (1 + st.squash * 0.25));
            dummy.updateMatrix();
            zr.fernMesh.setMatrixAt(i, dummy.matrix);
            fernDirty = true;
            if (Math.abs(st.tiltX) < 0.002 && Math.abs(st.tiltZ) < 0.002 && st.squash < 0.002) {
              st.dirty = false;
            }
          }
        }
        if (fernDirty) zr.fernMesh.instanceMatrix.needsUpdate = true;

        const updateTreeArray = (
          placements: PropPlacement[],
          states: DynamicTreeState[],
          trunkIm: THREE.InstancedMesh | null,
          canopyIm: THREE.InstancedMesh | null,
        ) => {
          if (!trunkIm || !canopyIm) return;
          let dirty = false;
          for (let i = 0; i < placements.length; i++) {
            const st = states[i];
            if (!st.dirty) continue;
            const p = placements[i];
            if (st.felled) {
              if (st.fallAngle < Math.PI * 0.48) {
                st.fallVel += 4.2 * dt;
                st.fallAngle = Math.min(Math.PI * 0.48, st.fallAngle + st.fallVel * dt);
              } else {
                st.regrowTimer += dt;
                if (st.regrowTimer > 28) {
                  st.felled = false;
                  st.fallAngle = 0;
                  st.fallVel = 0;
                  st.regrowTimer = 0;
                  st.collider.disabled = false;
                  st.dirty = false;
                }
              }
            }
            dummy.position.set(p.x, p.y, p.z);
            dummy.rotation.set(st.fallDirZ * st.fallAngle, p.rot, -st.fallDirX * st.fallAngle);
            dummy.scale.setScalar(p.scale);
            dummy.updateMatrix();
            trunkIm.setMatrixAt(i, dummy.matrix);
            canopyIm.setMatrixAt(i, dummy.matrix);
            dirty = true;
          }
          if (dirty) {
            trunkIm.instanceMatrix.needsUpdate = true;
            canopyIm.instanceMatrix.needsUpdate = true;
          }
        };

        updateTreeArray(zr.manifest.conifers, zr.coniferStates, zr.coniferTrunksMesh, zr.coniferCanopyMesh);
        updateTreeArray(zr.manifest.broadleafs, zr.broadleafStates, zr.broadleafTrunksMesh, zr.broadleafCanopyMesh);
        updateTreeArray(zr.manifest.palms, zr.palmStates, zr.palmTrunksMesh, zr.palmCrownsMesh);
      });
      void onImpact;
    },
    applyPropImpactInRadius: (
      cx: number,
      cz: number,
      radius: number,
      dirX: number,
      dirZ: number,
      force: number,
      canFellTrees: boolean,
      onImpact?: (evt: PropImpactEvent) => void,
    ): number => {
      if (!canFellTrees) return 0;
      let hitCount = 0;
      const rSq = radius * radius;
      const len = Math.max(0.001, Math.hypot(dirX, dirZ));
      const nx = dirX / len;
      const nz = dirZ / len;

      zones.forEach((zr) => {
        if (zr.state !== 'loaded') return;
        const fellList = (placements: PropPlacement[], states: DynamicTreeState[], kind: 'conifer' | 'palm') => {
          for (let i = 0; i < placements.length; i++) {
            const p = placements[i];
            const st = states[i];
            if (st.felled) continue;
            const dx = p.x - cx;
            const dz = p.z - cz;
            if (dx * dx + dz * dz <= rSq) {
              st.felled = true;
              st.fallDirX = nx;
              st.fallDirZ = nz;
              st.fallVel = 0.6;
              st.dirty = true;
              st.collider.disabled = true;
              hitCount++;
              onImpact?.({ kind, x: p.x, y: p.y, z: p.z, felled: true, intensity: force });
            }
          }
        };
        fellList(zr.manifest.conifers, zr.coniferStates, 'conifer');
        fellList(zr.manifest.broadleafs, zr.broadleafStates, 'conifer');
        fellList(zr.manifest.palms, zr.palmStates, 'palm');
      });
      return hitCount;
    },
    updateBerryInstance: (node: BerryNode) => {
      if (!node.fruitMesh) return;
      const zoneList = berryNodes.filter((b) => b.zoneId === node.zoneId);
      const localIdx = zoneList.indexOf(node);
      if (localIdx < 0) return;
      dummy.position.set(node.x, node.y, node.z);
      dummy.rotation.set(0, node.rotY, 0);
      dummy.scale.setScalar(node.available ? node.baseScale : 0.001);
      dummy.updateMatrix();
      node.fruitMesh.setMatrixAt(localIdx, dummy.matrix);
      node.fruitMesh.instanceMatrix.needsUpdate = true;
    },
    updateGroundTexture: (tex: THREE.CanvasTexture) => {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(44, 44);
      terrainMat.map = tex;
      terrainMat.needsUpdate = true;
    },
    setShadowsEnabled: (enabled: boolean) => {
      currentShadows = enabled;
      zones.forEach((zr) => {
        zr.shadowCasters.forEach((m) => {
          m.castShadow = enabled;
        });
      });
    },
    loadZone,
    evictZone,
    checkProximityZones: (
      px: number,
      pz: number,
      onZoneLoaded: (result: ZoneLoadResult) => void,
      _onZoneEvicted?: (result: ZoneEvictResult) => void,
    ) => {
      zones.forEach((zr, zId) => {
        if (zr.state !== 'unloaded') return;
        const d = Math.hypot(px - zr.manifest.centerX, pz - zr.manifest.centerZ);
        if (zr.manifest.isOuterRing ? Math.hypot(px, pz) > 96 : d <= zr.manifest.triggerRadius) {
          void loadZone(zId, false).then((res) => {
            if (res.loadedNow) onZoneLoaded(res);
          });
        }
      });
    },
    getZoneStatuses: (
      px: number,
      pz: number,
      dinoCounts: Record<BiomeZoneId, number>,
    ): BiomeZoneStatus[] => {
      return ZONE_ORDER.map((zId) => {
        const zr = zones.get(zId)!;
        const dist = zr.manifest.isOuterRing
          ? Math.max(0, Math.round(156 - Math.hypot(px, pz)))
          : Math.round(Math.hypot(px - zr.manifest.centerX, pz - zr.manifest.centerZ));
        return {
          id: zId,
          label: zr.manifest.label,
          essential: zr.manifest.essential,
          state: zr.state,
          distanceToPlayer: dist,
          triggerRadius: zr.manifest.triggerRadius,
          loadTimeMs: Math.round(zr.loadTimeMs),
          propCount:
            zr.manifest.conifers.length +
            zr.manifest.broadleafs.length +
            zr.manifest.palms.length +
            zr.manifest.ferns.length +
            zr.manifest.grassTufts.length +
            zr.manifest.rocks.length,
          dinoCount: dinoCounts[zId] ?? 0,
        };
      });
    },
    dispose: () => {
      ZONE_ORDER.forEach((zId) => evictZone(zId, true));
      disposables.forEach((d) => d.dispose());
    },
  };
}
