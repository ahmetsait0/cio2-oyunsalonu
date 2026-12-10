import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@kafe101/okey-engine', '@kafe101/shared'],
  images: {
    unoptimized: true,
  },
  env: {
    // Vercel üzerinde VITE_WS_URL tanımlanmışsa istemci tarafında NEXT_PUBLIC_WS_URL yedeği olarak aktar
    VITE_WS_URL: process.env.VITE_WS_URL ?? '',
  },
};

export default nextConfig;
