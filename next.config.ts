import type {NextConfig} from 'next';
import {PHASE_DEVELOPMENT_SERVER} from 'next/constants';

const nextConfig = (phase: string): NextConfig => {
  const isDev = phase === PHASE_DEVELOPMENT_SERVER;
  const assetCacheControl = isDev
    ? 'no-cache, no-store, must-revalidate'
    : 'public, max-age=31536000, immutable';

  return {
    distDir: isDev ? '.next-dev' : '.next',
    reactStrictMode: true,
    eslint: {
      ignoreDuringBuilds: true,
    },
    typescript: {
      ignoreBuildErrors: false,
    },
    // Allow access to remote image placeholder.
    images: {
      remotePatterns: [
        {
          protocol: 'https',
          hostname: 'picsum.photos',
          port: '',
          pathname: '/**', // This allows any path under the hostname
        },
      ],
    },
    output: 'standalone',
    transpilePackages: ['motion'],
    async headers() {
      return [
        {
          source: '/assets/:path*',
          headers: [
            {
              key: 'Cache-Control',
              value: assetCacheControl,
            },
          ],
        },
        {
          source: '/basis/:path*',
          headers: [
            {
              key: 'Cache-Control',
              value: assetCacheControl,
            },
          ],
        },
        {
          source: '/wasm/:path*',
          headers: [
            {
              key: 'Cache-Control',
              value: assetCacheControl,
            },
            {
              key: 'Content-Type',
              value: 'application/wasm',
            },
          ],
        },
      ];
    },
    webpack: (
      config: { watchOptions?: { ignored: RegExp } },
      { dev }: { dev: boolean },
    ) => {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      if (dev && process.env.DISABLE_HMR === 'true') {
        config.watchOptions = {
          ignored: /.*/,
        };
      }
      return config;
    },
  };
};

export default nextConfig;
