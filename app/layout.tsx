import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Dino Simulator — Prehistoric Island 3D',
  description:
    'High-performance 60 FPS 3D WebGL dinosaur action-RPG & survival simulator with Diablo-inspired combat, dual resource orbs, elite predators, combo finishers, and CDP performance telemetry.',
  openGraph: {
    title: 'Dino Simulator — Prehistoric Island 3D',
    description:
      'Hatch, hunt, unleash combo finishers and war cries, slay elite predators, and rule the prehistoric island in 60 FPS 3D WebGL.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Dino Simulator — Prehistoric Island 3D',
    description:
      'High-performance 60 FPS 3D WebGL dinosaur action-RPG & survival simulator with Diablo-inspired HUD and combat engine.',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
  themeColor: '#0D0A09',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body
        className="font-sans bg-[#0D0A09] text-[#EFE4D1] antialiased overflow-hidden select-none"
        suppressHydrationWarning
      >
        {children}
      </body>
    </html>
  );
}
