import type { NextConfig } from 'next';

const config: NextConfig = {
  // The workspace lint command covers Next.js rules in its own CI step.
  eslint: { ignoreDuringBuilds: true },
  poweredByHeader: false,
  transpilePackages: ['@bangla-mock-prep/domain'],
};

export default config;
