import type { NextConfig } from 'next';
import { resolve } from 'node:path';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./i18n/request.ts');

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Racine du monodépôt (les scripts pnpm s'exécutent depuis apps/web).
  outputFileTracingRoot: resolve(process.cwd(), '../..'),
  // La lint est lancée séparément (`pnpm lint`, config ESLint 9 à plat).
  eslint: { ignoreDuringBuilds: true },
};

export default withNextIntl(nextConfig);
