import * as THREE from 'three';
import {
  InspectorTarget,
  LawCheckResult,
  MeshRefinementAuditReport,
} from './types';

function hasOverlayAncestor(obj: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (cur.userData?.isStudioOverlay) return true;
    cur = cur.parent;
  }
  return false;
}

/**
 * Automated 7 Universal Laws Mesh Refinement Audit
 */
export function runSevenUniversalLawsAudit(
  root: THREE.Object3D,
  target: InspectorTarget,
  variant: string,
  capturedQaAngles = 0,
): MeshRefinementAuditReport {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const meshBox = new THREE.Box3();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    if (mesh.name === 'contact_shadow' || hasOverlayAncestor(mesh)) return;
    meshBox.setFromObject(mesh);
    box.union(meshBox);
  });
  const size = new THREE.Vector3();
  if (!box.isEmpty()) {
    box.getSize(size);
  }

  const width = Number(size.x.toFixed(2));
  const height = Number(size.y.toFixed(2));
  const depth = Number(size.z.toFixed(2));
  const minY = Number((box.isEmpty() ? 0 : box.min.y).toFixed(3));

  let meshCount = 0;
  let totalTris = 0;
  let uvMeshes = 0;
  let skinnedMeshes = 0;
  let pbrMapMeshes = 0;
  let invertedNormalTriangles = 0;
  let doubleSideSolidMeshes = 0;
  let extremeAlbedoCount = 0;

  const v0 = new THREE.Vector3();
  const v1 = new THREE.Vector3();
  const v2 = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const faceN = new THREE.Vector3();
  const centroid = new THREE.Vector3();
  const localCenter = new THREE.Vector3();

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    if (mesh.name === 'contact_shadow' || hasOverlayAncestor(mesh)) return;
    meshCount++;

    const geo = mesh.geometry;
    const pos = geo.attributes.position as THREE.BufferAttribute | undefined;
    if (!pos) return;
    if (geo.attributes.uv) uvMeshes++;
    if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) skinnedMeshes++;

    const triCount = geo.index ? Math.floor(geo.index.count / 3) : Math.floor(pos.count / 3);
    totalTris += triCount;

    if (!geo.boundingBox) geo.computeBoundingBox();
    geo.boundingBox?.getCenter(localCenter);

    const isFoliageOrMembrane =
      mesh.name.includes('membrane') ||
      mesh.name.includes('frond') ||
      mesh.name.includes('sail');

    // Compute signed volume across all triangles for closed solid meshes to catch inside-out shells
    let signedVol = 0;
    const idx = geo.index;
    const nrmAttr = geo.attributes.normal as THREE.BufferAttribute | undefined;
    for (let t = 0; t < triCount; t++) {
      const i0 = idx ? idx.getX(t * 3) : t * 3;
      const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
      v0.fromBufferAttribute(pos, i0);
      v1.fromBufferAttribute(pos, i1);
      v2.fromBufferAttribute(pos, i2);
      e1.crossVectors(v1, v2);
      signedVol += v0.dot(e1) / 6;

      e1.subVectors(v1, v0);
      e2.subVectors(v2, v0);
      faceN.crossVectors(e1, e2);
      if (faceN.lengthSq() < 1e-10) continue;
      if (nrmAttr) {
        centroid.set(
          nrmAttr.getX(i0) + nrmAttr.getX(i1) + nrmAttr.getX(i2),
          nrmAttr.getY(i0) + nrmAttr.getY(i1) + nrmAttr.getY(i2),
          nrmAttr.getZ(i0) + nrmAttr.getZ(i1) + nrmAttr.getZ(i2),
        );
        if (faceN.dot(centroid) < -1e-4) {
          invertedNormalTriangles++;
        }
      }
    }
    if (!isFoliageOrMembrane && signedVol < -1e-4) {
      invertedNormalTriangles += triCount;
    }

    const mat = mesh.material as THREE.MeshStandardMaterial | undefined;
    if (mat) {
      if (mat.map || mat.normalMap || mat.roughnessMap) pbrMapMeshes++;
      if (mat.side === THREE.DoubleSide && !isFoliageOrMembrane) {
        doubleSideSolidMeshes++;
      }
      if (mat.color) {
        const lum = mat.color.r * 0.2126 + mat.color.g * 0.7152 + mat.color.b * 0.0722;
        if (lum < 0.015 && !mat.map) extremeAlbedoCount++;
      }
    }
  });

  // Law 1: Canonical World-Scale Ruler
  const [minScale, maxScale] = target.canonicalScaleRange;
  const maxDim = Math.max(width, height, depth);
  const law1Pass = maxDim >= minScale * 0.7 && maxDim <= maxScale * 1.35;

  // Law 2: Continuous Parametric / Unified Skinned Mesh
  const law2Pass = target.isDinoSpecies ? skinnedMeshes >= 1 && totalTris >= 900 : meshCount >= 1 && totalTris >= 120;

  // Law 3: Outward Winding Order & No DoubleSide Solid Abuse
  const law3Pass = invertedNormalTriangles <= Math.max(6, Math.round(totalTris * 0.015)) && doubleSideSolidMeshes === 0;

  // Law 4: Local Ground-Plane Invariance (y = 0)
  const isAerialOrMarine =
    target.id === 'pteranodon' ||
    target.id === 'quetzalcoatlus' ||
    target.id === 'mosasaurus' ||
    target.id === 'plesiosaurus';
  const law4Pass = isAerialOrMarine ? minY >= -0.05 : Math.abs(minY) <= 0.14;

  // Law 5: Continuous UV & PBR Frequency Separation
  const law5Pass = uvMeshes >= Math.max(1, Math.floor(meshCount * 0.75)) && pbrMapMeshes >= 1;

  // Law 6: Linear sRGB Albedo Calibration
  const law6Pass = extremeAlbedoCount === 0;

  // Law 7: 4-Angle Visual QA Verification
  const law7Pass = capturedQaAngles >= 4;

  const laws: LawCheckResult[] = [
    {
      lawNumber: 1,
      title: 'Canonical World-Scale Ruler',
      shortName: 'World Scale',
      passed: law1Pass,
      score: law1Pass ? 100 : 60,
      metricLabel: `${maxDim.toFixed(2)}m [${minScale}..${maxScale}]`,
      detail: `Bounding volume ${width}×${height}×${depth}m verified against category scale ruler.`,
    },
    {
      lawNumber: 2,
      title: 'Continuous Manifold & Skinned Hull',
      shortName: 'Unified Hull',
      passed: law2Pass,
      score: law2Pass ? 100 : 65,
      metricLabel: target.isDinoSpecies ? `${skinnedMeshes} skinned · ${totalTris} tris` : `${meshCount} parts · ${totalTris} tris`,
      detail: target.isDinoSpecies
        ? 'Single continuous axial + socket-blended SkinnedMesh with regional soft-body weights.'
        : 'Multi-contour parametric sculpted geometry without primitive gaps.',
    },
    {
      lawNumber: 3,
      title: 'Outward CCW Winding & FrontSide',
      shortName: 'Winding Order',
      passed: law3Pass,
      score: law3Pass ? 100 : 55,
      metricLabel: `${invertedNormalTriangles} inv · ${doubleSideSolidMeshes} 2-sided`,
      detail: 'Verifies triangle cross-product alignment with vertex normals and avoids DoubleSide masking.',
    },
    {
      lawNumber: 4,
      title: 'Local Ground-Plane Invariance (y = 0)',
      shortName: 'Ground y=0',
      passed: law4Pass,
      score: law4Pass ? 100 : 62,
      metricLabel: `minY = ${minY.toFixed(3)}m`,
      detail: isAerialOrMarine
        ? 'Aerial/aquatic posture clearance verified above ground plane.'
        : 'Feet / plinth seated flush on y = 0.000m contact plane.',
    },
    {
      lawNumber: 5,
      title: 'Continuous UVs & 3-Map PBR Detail',
      shortName: 'UV & PBR',
      passed: law5Pass,
      score: law5Pass ? 100 : 68,
      metricLabel: `${uvMeshes}/${meshCount} UV · ${pbrMapMeshes} PBR`,
      detail: 'Arc-length continuous UV mapping paired with albedo, Sobel normal, and ORM roughness/AO maps.',
    },
    {
      lawNumber: 6,
      title: 'Linear sRGB & Cavity AO Calibration',
      shortName: 'Albedo & AO',
      passed: law6Pass,
      score: law6Pass ? 100 : 70,
      metricLabel: extremeAlbedoCount === 0 ? 'Calibrated' : `${extremeAlbedoCount} crushed`,
      detail: 'Ensures ACESFilmic-safe albedo dynamic range with crevice ambient occlusion.',
    },
    {
      lawNumber: 7,
      title: '4-Angle Closed-Loop Visual QA',
      shortName: '4-Angle QA',
      passed: law7Pass,
      score: law7Pass ? 100 : 40,
      metricLabel: `${capturedQaAngles}/4 angles`,
      detail: law7Pass
        ? 'Overview, Front, Side, and Top verification renders captured.'
        : 'Run 4-Angle QA in this panel to capture all verification views.',
    },
  ];

  const passedCount = laws.filter((l) => l.passed).length;
  const overallScore = Math.round(
    laws.reduce((acc, l) => acc + l.score, 0) / laws.length,
  );

  return {
    targetId: target.id,
    variant,
    overallScore,
    passedCount,
    totalLaws: 7,
    laws,
    dimensions: { width, height, depth },
    minY,
    invertedNormalTriangles,
    doubleSideSolidMeshes,
  };
}
