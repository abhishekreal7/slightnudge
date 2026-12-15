import { readFile, realpath } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const bridgeId = 'virtual:slightnudge-vite-bridge';
// Keep the bridge in Vite's file graph so adapter upgrades invalidate the cached module.
const bridgeFile = fileURLToPath(new URL('./bridge-client.mjs', import.meta.url)).replaceAll('\\', '/');
const requireFromAdapter = createRequire(import.meta.url);

export default function slightNudgeViteSource(projectRoot) {
  let root;
  let base;
  let markJsx;
  return {
    name: 'slightnudge-vite-source',
    apply: 'serve',
    enforce: 'pre',
    async configResolved(config) {
      root = await realpath(projectRoot);
      base = config.base;
      markJsx = requireFromAdapter('./jsx-markers.cjs');
    },
    async transform(code, id, options) {
      if (options?.ssr || !/\.[jt]sx$/i.test(id) || !path.isAbsolute(id)) return null;
      const relative = path.relative(root, id);
      if (relative.startsWith('..') || path.isAbsolute(relative) ||
          relative.split(path.sep).some(segment => ['node_modules', '.git', 'dist', '.slightnudge-vite-adapter'].includes(segment))) return null;
      const resourcePath = path.normalize(id);
      if (await realpath(resourcePath).catch(() => undefined) !== resourcePath) return null;
      const source = await readFile(resourcePath, 'utf8');
      if (code !== source && code !== source.replace(/^\uFEFF/, '')) return null;
      let result = markJsx.call({
        resourcePath,
        getOptions: () => ({ development: true, root, reactRouterLinks: true }),
        addDependency: file => this.addWatchFile(file),
      }, code);
      const normalizedRel = relative.split(path.sep).join('/');
      if (/^(?:src|app)\/(?:root|routes\/__root|entry[.-]client)\.[jt]sx?$/.test(normalizedRel) && !result.includes(bridgeId)) {
        result = `import ${JSON.stringify(bridgeId)};\n` + result;
      }
      return result === code ? null : { code: result, map: null };
    },
    resolveId(id) {
      if (id === bridgeId) return bridgeFile;
    },
    transformIndexHtml: {
      order: 'post',
      handler() {
        return [{ tag: 'script', attrs: { type: 'module', src: base + '@id/' + bridgeId }, injectTo: 'body' }];
      },
    },
  };
}
