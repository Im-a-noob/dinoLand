import type { Metadata } from 'next';
import ThreeAssetBoilerplateViewer from '@/components/ThreeAssetBoilerplateViewer';
import { SPECIES_CATALOG, type SpeciesId } from '@/lib/dino/types';

export const metadata: Metadata = {
  title: 'Three.js 3D Asset Boilerplate | Dino Simulator',
  description:
    'Minimal Three.js WebGL2 boilerplate structure rendering Dinosaur Simulator 3D rigs and sculpted environment assets with optimized PBR texture mapping.',
};

export default async function ThreeBoilerplatePage({
  searchParams,
}: {
  searchParams: Promise<{ species?: string; skin?: string }>;
}) {
  const params = await searchParams;
  const rawSpecies = params?.species as SpeciesId | undefined;
  const initialSpecies: SpeciesId =
    rawSpecies && rawSpecies in SPECIES_CATALOG ? rawSpecies : 'trex';
  const initialSkinId =
    typeof params?.skin === 'string' && params.skin.trim().length > 0
      ? params.skin.trim()
      : undefined;

  return (
    <ThreeAssetBoilerplateViewer
      initialSpecies={initialSpecies}
      initialSkinId={initialSkinId}
    />
  );
}
