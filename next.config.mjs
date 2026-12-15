import path from 'node:path';
import { fileURLToPath } from 'node:url';
import AtomicBuildManifestPlugin from './lib/slightnudge/atomic-build-manifest.cjs';

const projectRoot = path.dirname(fileURLToPath(import.meta.url));
const previewGestureSources = [
  './tsconfig.json', './lib/editor/geometry/*.ts', './lib/slightnudge/desktop-*.ts', './lib/slightnudge/direct-manipulation.ts',
  './components/slightnudge/canvas-gesture.ts', './components/slightnudge/direct-manipulation-engine.ts',
  './components/slightnudge/selection-style.ts', './components/slightnudge/text-size-scrubber.ts',
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  devIndicators: false,
  serverExternalPackages: ['esbuild'],
  outputFileTracingIncludes: {
    '/editor/**': previewGestureSources,
    '/api/slightnudge/repositories/**': previewGestureSources,
  },
  logging: { incomingRequests: { ignore: [/^\/api\/slightnudge\/session\/callback(?:\?|$)/] } },
  webpack(config, { dev, isServer }) {
    // Resolve project-owned compiler packages at runtime, from their project.
    if (isServer) config.module.rules.push({
      test: /[\\/]tailwind-verifier\.ts$/,
      parser: { createRequire: false },
    });
    if (dev) {
      config.plugins.push(new AtomicBuildManifestPlugin());
      if (!isServer) config.module.rules.push({
        test: /[\\/]next[\\/]dist[\\/]client[\\/]dev[\\/]hot-reloader[\\/]app[\\/]web-socket\.js$/,
        enforce: 'pre',
        use: [{ loader: path.join(projectRoot, 'lib/slightnudge/next-hmr-sync-loader.cjs') }],
      });
      config.module.rules.push({
        test: /\.[jt]sx?$/,
        include: [projectRoot],
        // Editor controls are not editable source. Their transient HMR hashes
        // must not become hydration attributes on the editor's own DOM.
        // Preserve the real local-preview component and customer fixtures.
        exclude: resource => {
          const relative = path.relative(projectRoot, resource).replaceAll('\\', '/');
          return relative.startsWith('components/slightnudge/') && relative !== 'components/slightnudge/LocalSourcePreview.tsx';
        },
        enforce: 'pre',
        use: [{ loader: path.join(projectRoot, 'lib/slightnudge/next-source-loader.cjs'), options: { development: true, root: projectRoot } }],
      });
    } else if (process.env.SLIGHTNUDGE_HOSTED_STAGING === '1') {
      config.module.rules.push({
        test: /[\\/]fixtures[\\/]1-plain-static\.tsx$/,
        enforce: 'pre',
        use: [{ loader: path.join(projectRoot, 'lib/slightnudge/next-source-loader.cjs'), options: { development: true, root: projectRoot } }],
      });
    }
    return config;
  },
};

export default nextConfig;
