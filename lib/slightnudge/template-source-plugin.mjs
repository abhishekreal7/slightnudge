import { readFile, realpath } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const bridgeId = 'virtual:slightnudge-vite-bridge';
const bridgeFile = fileURLToPath(new URL('./bridge-client.mjs', import.meta.url)).replaceAll('\\', '/');
const requireFromAdapter = createRequire(import.meta.url);

export default function slightNudgeTemplateSource(projectRoot, { svelteKit = false } = {}) {
  let root;
  let base = '/';
  let markTemplate;
  let markJsx;
  let parseSvelte;
  async function projectSourceFile(id) {
    if (!root || !path.isAbsolute(id)) return;
    const file = path.normalize(id);
    const relative = path.relative(root, file);
    if (relative.startsWith('..') || path.isAbsolute(relative) ||
      relative.split(path.sep).some(segment => ['node_modules', '.git', 'dist', '.astro', '.svelte-kit', '.nuxt', '.slightnudge-template-adapter'].includes(segment))) return;
    if (await realpath(file).catch(() => undefined) === file) return file;
  }
  return {
    name: 'slightnudge-template-source',
    apply: 'serve',
    enforce: 'pre',
    async configResolved(config) {
      root = await realpath(projectRoot);
      base = config.base || '/';
      markTemplate = requireFromAdapter('./template-markers.cjs');
      try { markJsx = requireFromAdapter('./jsx-markers.cjs'); } catch { markJsx = undefined; }
      if (svelteKit) parseSvelte = createRequire(path.join(root, 'package.json'))('svelte/compiler').parse;
    },
    async transform(code, id, options) {
      if (!path.isAbsolute(id)) return null;
      const cleanId = id.split('?')[0];
      const isJsxIsland = markJsx && /\.[jt]sx$/i.test(cleanId);
      const isTemplate = /\.(?:astro|vue|svelte|html?|ejs|hbs|njk|php)$/i.test(cleanId);
      if (!isTemplate && (!isJsxIsland || options?.ssr)) return null;
      const resourcePath = await projectSourceFile(cleanId);
      if (!resourcePath) return null;
      const source = await readFile(resourcePath, 'utf8');
      if (code !== source && code !== source.replace(/^\uFEFF/, '')) return null;
      let result = isJsxIsland
        ? markJsx.call({ resourcePath, getOptions: () => ({ development: true, root, reactRouterLinks: true }), addDependency: file => this.addWatchFile(file) }, code)
        : markTemplate.injectTemplateSourceMarkers(code, root, resourcePath);
      // Kit bootstraps its own HTML rather than calling transformIndexHtml.
      // Add the client-only bridge to the compiled component module.
      if (parseSvelte && !options?.ssr && cleanId.endsWith('.svelte') && result !== code) {
        const moduleScript = parseSvelte(result).module;
        const entry = `\nimport ${JSON.stringify(bridgeId)};\n`;
        if (moduleScript) {
          const start = moduleScript.content.start;
          result = result.slice(0, start) + entry + result.slice(start);
        } else {
          result = `<script context="module">${entry}</script>\n` + result;
        }
      }
      return result === code ? null : { code: result, map: null };
    },
    resolveId(id) {
      if (id === bridgeId) return bridgeFile;
    },
    async load(id) {
      // Astro compiles its main modules before user transform hooks run.
      // Give its compiler the marked template at the file-loading boundary.
      if (/^[^?]+\.astro$/i.test(id)) {
        const resourcePath = await projectSourceFile(id);
        if (!resourcePath) return null;
        this.addWatchFile(resourcePath);
        const source = await readFile(resourcePath, 'utf8');
        return markTemplate.injectTemplateSourceMarkers(source, root, resourcePath);
      }
    },
    transformIndexHtml: {
      order: 'pre',
      handler(html, ctx) {
        let output = html;
        if (ctx?.filename && markTemplate && root) {
          const normalized = path.normalize(ctx.filename);
          const rel = path.relative(root, normalized);
          if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) {
            output = markTemplate.injectTemplateSourceMarkers(html, root, normalized);
          }
        }
        return {
          html: output,
          tags: [{ tag: 'script', attrs: { type: 'module', src: base + '@id/' + bridgeId }, injectTo: 'body' }],
        };
      },
    },
  };
}
