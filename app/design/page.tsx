'use client';

import React, { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import DinoDesignStudio from '@/components/design/DinoDesignStudio';

function DesignStudioRouteContent() {
  const searchParams = useSearchParams();
  const species = searchParams.get('species');
  const skin = searchParams.get('skin');
  const target = searchParams.get('target');
  const variant = searchParams.get('variant');
  return (
    <DinoDesignStudio
      initialSpecies={species}
      initialSkin={skin}
      initialTarget={target}
      initialVariant={variant}
    />
  );
}

export default function DesignStudioPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-dvh w-screen items-center justify-center bg-[#1B1E23] text-xs text-[#8F96A3]">
          Loading 3D Mesh Studio…
        </div>
      }
    >
      <DesignStudioRouteContent />
    </Suspense>
  );
}
