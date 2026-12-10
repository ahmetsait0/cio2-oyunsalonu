import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@kafe101/okey-engine', '@kafe101/shared'],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
