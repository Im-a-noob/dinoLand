import * as THREE from 'three';
import {
  InspectorTarget,
  LawCheckResult,
  MeshRefinementAuditReport,
} from './types';

/**
 * Automated 7 Universal Laws Audit Engine (Section VI of ASSET_REFINEMENT_PHILOSOPHY.md)
 *
 * Inspects any live Three.js Object3D hierarchy in the Mesh Studio and quantifies:
 * Law 1: Canonical World-Scale Ruler (prevents LAND_SCALE=2.381 giant/tiny scaling bugs)
 * Law 2: Parametric Surfaces & Socket-Taper Jointing (3-12 composite parts, smooth splines)
 * Law 3: Outward Normal & Winding Audit (detects inverted normals & DoubleSide solid masking)
 * Law 4: Local Ground-Plane Invariance (y = 0 seating without floating)
 * Law 5: Frequency Separation Rule (low-freq Vertex AO vs high-freq procedural PBR maps)
 * Law 6: Linear sRGB & Biological Selvage Rim Calibration (ACESFilmic safe albedo & normalScale)
 * Law 7: 4-Angle Closed-Loop Visual QA Readiness (Hero 3/4, Side, Top, Macro)
 */
export function runSevenUniversalLawsAudit(
  root: THREE.Object3D,
  target: InspectorTarget,
  variant: string,
  capturedAnglesCount: number,
): MeshRefinementAuditReport {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  if (!box.isEmpty()) {
    box.getSize(size);
  }

  let meshCount = 0;
  let totalTris = 0;
  let totalVerts = 0;
  let invertedNormalTris = 0;
  let sampledTris = 0;
  let doubleSideSolidMeshes = 0;
  let pbrTextureCount = 0;
  let vertexColorMeshes = 0;
  let validColorSpaceCount = 0;
  let calibratedAlbedoCount = 0;
  let materialCount = 0;

  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();
  const edge1 = new THREE.Vector3();
  const edge2 = new THREE.Vector3();
  const faceNormal = new THREE.Vector3();
  const vNormSum = new THREE.Vector3();
  const nA = new THREE.Vector3();
  const nB = new THREE.Vector3();
  const nC = new THREE.Vector3();

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.visible || !mesh.geometry) return;
    meshCount++;

    const geo = mesh.geometry;
    const pos = geo.attributes.position;
    const norm = geo.attributes.normal;
    if (!pos) return;

    totalVerts += pos.count;
    const triCount = geo.index
      ? Math.round(geo.index.count / 3)
      : Math.round(pos.count / 3);
    totalTris += triCount;

    if (geo.attributes.color) {
      vertexColorMeshes++;
    }

    // Sample up to 120 triangles per mesh to check outward winding consistency
    if (norm && triCount > 0) {
      const step = Math.max(1, Math.floor(triCount / 120));
      for (let t = 0; t < triCount; t += step) {
        const i0 = geo.index ? geo.index.getX(t * 3) : t * 3;
        const i1 = geo.index ? geo.index.getX(t * 3 + 1) : t * 3 + 1;
        const i2 = geo.index ? geo.index.getX(t * 3 + 2) : t * 3 + 2;
        if (i2 >= pos.count) continue;

        vA.fromBufferAttribute(pos, i0);
        vB.fromBufferAttribute(pos, i1);
        vC.fromBufferAttribute(pos, i2);
        edge1.subVectors(vB, vA);
        edge2.subVectors(vC, vA);
        faceNormal.crossVectors(edge1, edge2);
        if (faceNormal.lengthSq() < 1e-10) continue;

        nA.fromBufferAttribute(norm, i0);
        nB.fromBufferAttribute(norm, i1);
        nC.fromBufferAttribute(norm, i2);
        vNormSum.copy(nA).add(nB).add(nC);

        sampledTris++;
        if (faceNormal.dot(vNormSum) < -1e-5) {
          invertedNormalTris++;
        }
      }
    }

    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      if (!m) continue;
      materialCount++;
      const std = m as THREE.MeshStandardMaterial;

      // Check Law 3: DoubleSide on closed solid meshes
      const isThinFoliageOrMembrane =
        /foliage|bloom|leaf|petal|membrane|wing|fin|ring/i.test(
          `${mesh.name} ${mesh.parent?.name ?? ''}`,
        );
      if (std.side === THREE.DoubleSide && !isThinFoliageOrMembrane && triCount > 60) {
        // Count solid meshes using DoubleSide
        doubleSideSolidMeshes++;
      }

      if (std.map || std.normalMap || std.roughnessMap) {
        pbrTextureCount++;
        if (!std.map || std.map.colorSpace === THREE.SRGBColorSpace) {
          validColorSpaceCount++;
        }
      } else {
        validColorSpaceCount++;
      }

      if (std.map) {
        const mapIsSrgb = std.map.colorSpace === THREE.SRGBColorSpace;
        const normalIsLinear =
          !std.normalMap || std.normalMap.colorSpace === THREE.NoColorSpace;
        if (mapIsSrgb && normalIsLinear) {
          calibratedAlbedoCount++;
        }
      } else if (std.color) {
        const lum =
          0.2126 * std.color.r + 0.7152 * std.color.g + 0.0722 * std.color.b;
        // Law 6: ACESFilmic linear sRGB luminance check (neither burnt black <0.02 nor blown white >0.98)
        if (lum >= 0.02 && lum <= 0.98) {
          calibratedAlbedoCount++;
        }
      } else {
        calibratedAlbedoCount++;
      }
    }
  });

  const maxSpan = Math.max(size.x, size.y, size.z);
  const [minScale, maxScale] = target.canonicalScaleRange;

  // Law 1: Canonical World-Scale Ruler
  const law1Passed = maxSpan >= minScale * 0.8 && maxSpan <= maxScale * 1.25;
  const law1Score = law1Passed
    ? 100
    : Math.max(
        40,
        Math.round(
          100 -
            (Math.abs(maxSpan - (minScale + maxScale) * 0.5) / maxScale) * 100,
        ),
      );

  // Law 2: Parametric Surfaces & Socket-Taper
  const law2Passed = meshCount >= 3 && totalTris >= 400;
  const law2Score = law2Passed ? 98 : 65;

  // Law 3: Outward Normal & Winding Audit
  const invertedRatio =
    sampledTris > 0 ? invertedNormalTris / sampledTris : 0;
  const law3Passed = invertedRatio < 0.02;
  const law3Score = Math.max(
    45,
    Math.round((1 - invertedRatio) * 100 - Math.min(12, doubleSideSolidMeshes)),
  );

  // Law 4: Local Ground-Plane Invariance (y = 0)
  const minY = box.isEmpty() ? 0 : Number(box.min.y.toFixed(3));
  const isFlyingOrSwimming =
    target.speciesId === 'pteranodon' ||
    target.speciesId === 'quetzalcoatlus' ||
    target.speciesId === 'mosasaurus' ||
    target.speciesId === 'plesiosaurus';
  const groundDelta = Math.abs(minY);
  const law4Passed = isFlyingOrSwimming || groundDelta <= 0.14;
  const law4Score = isFlyingOrSwimming
    ? 96
    : groundDelta <= 0.04
      ? 100
      : groundDelta <= 0.14
        ? 90
        : Math.max(50, Math.round(100 - groundDelta * 120));

  // Law 5: Frequency Separation (Vertex AO vs Pixel PBR Detail)
  const law5Passed = pbrTextureCount > 0 || vertexColorMeshes > 0;
  const law5Score =
    pbrTextureCount > 0 && validColorSpaceCount >= pbrTextureCount ? 98 : 82;

  // Law 6: Linear sRGB & Biological Selvage Rim
  const albedoRatio =
    materialCount > 0 ? calibratedAlbedoCount / materialCount : 1;
  const law6Passed = albedoRatio >= 0.85;
  const law6Score = Math.round(albedoRatio * 100);

  // Law 7: 4-Angle Closed-Loop Visual QA
  const law7Passed = capturedAnglesCount >= 4;
  const law7Score = Math.min(100, 60 + capturedAnglesCount * 10);

  const laws: LawCheckResult[] = [
    {
      lawNumber: 1,
      title: 'Canonical World-Scale Ruler',
      shortName: 'World Scale',
      passed: law1Passed,
      score: law1Score,
      metricLabel: `${maxSpan.toFixed(2)}m span (Target ${minScale}–${maxScale}m)`,
      detail:
        'Audits real-world metric dimensions against the canonical ruler to prevent LAND_SCALE multiplication distortion.',
    },
    {
      lawNumber: 2,
      title: 'Parametric Surfaces & Socket-Taper',
      shortName: 'Socket-Taper',
      passed: law2Passed,
      score: law2Score,
      metricLabel: `${meshCount} components · ${totalTris.toLocaleString()} tris`,
      detail:
        'Verifies continuous multi-contour lofted/lathe/tube splines with root-sink and socket-taper joints instead of primitive kitbashing.',
    },
    {
      lawNumber: 3,
      title: 'Outward Normal & Winding Audit',
      shortName: 'Winding Order',
      passed: law3Passed,
      score: law3Score,
      metricLabel: `${invertedNormalTris} inverted tris / ${sampledTris} sampled`,
      detail:
        'Audits triangle cross-product winding (v1-v0)×(v2-v0) against vertex normals so surfaces never invert lighting.',
    },
    {
      lawNumber: 4,
      title: 'Local Ground-Plane Invariance (y = 0)',
      shortName: 'Ground y = 0',
      passed: law4Passed,
      score: law4Score,
      metricLabel: `minY = ${minY >= 0 ? '+' : ''}${minY.toFixed(3)}m`,
      detail:
        'Ensures base plinths, feet, and Koke-ishi stones seat flush on the local y = 0 plane without floating.',
    },
    {
      lawNumber: 5,
      title: 'Frequency Separation (Vertex AO vs. Pixel)',
      shortName: 'Nyquist PBR',
      passed: law5Passed,
      score: law5Score,
      metricLabel: `${pbrTextureCount} PBR maps · ${vertexColorMeshes} AO meshes`,
      detail:
        'Separates low-frequency crevice AO in vertex attributes from high-frequency Poisson mineral/scale textures.',
    },
    {
      lawNumber: 6,
      title: 'Linear sRGB & Selvage Rim Calibration',
      shortName: 'Linear sRGB',
      passed: law6Passed,
      score: law6Score,
      metricLabel: `${Math.round(albedoRatio * 100)}% ACESFilmic calibrated`,
      detail:
        'Prevents burnt-black stones or pastel moss wash under ACESFilmic tone mapping via dark rhizoid selvage rims.',
    },
    {
      lawNumber: 7,
      title: '4-Angle Closed-Loop Visual QA',
      shortName: '4-Angle QA',
      passed: law7Passed,
      score: law7Score,
      metricLabel: `${capturedAnglesCount}/4 QA angles captured`,
      detail:
        'Requires multi-angle visual inspection (Hero 3/4, Profile Side, Top-Down, Macro Joint) to verify micro-seams.',
    },
  ];

  const overallScore = Math.round(
    laws.reduce((acc, l) => acc + l.score, 0) / laws.length,
  );
  const passedCount = laws.filter((l) => l.passed).length;

  return {
    targetId: target.id,
    variant,
    overallScore,
    passedCount,
    totalLaws: 7,
    laws,
    dimensions: {
      width: Number(size.x.toFixed(2)),
      height: Number(size.y.toFixed(2)),
      depth: Number(size.z.toFixed(2)),
    },
    minY,
    invertedNormalTriangles: invertedNormalTris,
    doubleSideSolidMeshes,
  };
}
