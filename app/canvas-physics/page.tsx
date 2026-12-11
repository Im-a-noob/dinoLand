'use client';

import React, { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import CanvasPhysicsSimulator from '@/components/CanvasPhysicsSimulator';
import type { CanvasDinoSpeciesId } from '@/lib/dino/canvasPhysicsLoop';

function parseSpecies(raw: string | null): CanvasDinoSpeciesId {
  if (raw === 'raptor' || raw === 'triceratops' || raw === 'spinosaurus') {
    return raw;
  }
  return 'trex';
}

function CanvasPhysicsRouteContent() {
  const searchParams = useSearchParams();
  const species = parseSpecies(searchParams.get('species'));
  return <CanvasPhysicsSimulator initialSpecies={species} />;
}

export default function CanvasPhysicsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-dvh w-screen items-center justify-center bg-[#0D0A09] text-xs text-[#A8967E]">
          Initializing HTML5 Canvas Physics Loop…
        </div>
      }
    >
      <CanvasPhysicsRouteContent />
    </Suspense>
  );
}
