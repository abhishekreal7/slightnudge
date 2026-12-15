import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { Module } from 'node:module';
import path from 'node:path';

type Dependencies = Record<string, string | undefined>;

export function isViteReactTailwindProject(deps: Dependencies) {
  return Boolean(deps.vite && deps.react && deps['react-dom'])
    && !['next', 'astro', 'vue', '@vitejs/plugin-vue', '@vitejs/plugin-vue-jsx',
      'nuxt', 'svelte', '@sveltejs/kit', '@sveltejs/vite-plugin-svelte', 'solid-js'].some(name => Boolean(deps[name]));
}

export function isViteReactTailwindRoot(root: string) {
  try {
    const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
    return isViteReactTailwindProject({ ...pkg.devDependencies, ...pkg.dependencies });
  } catch {
    return false;
  }
}

function localFile(root: string, directory: string, specifier: string) {
  if (!/^(?:\.{1,2}\/|\/)[^\\?#]+$/.test(specifier) || specifier.startsWith('//')) return;
  try {
    const file = realpathSync(specifier.startsWith('/') ? path.join(root, specifier.slice(1)) : path.resolve(directory, specifier));
    const relative = path.relative(root, file);
    if (relative && relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative) && statSync(file).isFile()) return file;
  } catch {}
}

/** Follow literal stylesheet imports from the Vite HTML or SSR framework entry without executing app config. */
export function viteStylesheetEntries(projectDir: string) {
  const entries: string[] = [];
  const collectModuleCss = (root: string, modulePath: string) => {
    for (const [, specifier] of readFileSync(modulePath, 'utf8').matchAll(/(?:^|\n)[\t ]*import[\t ]*(?:[^"'\r\n]*from[\t ]*)?["']([^"']+\.css)(?:\?[^"']*)?["']/g)) {
      const style = localFile(root, path.dirname(modulePath), specifier);
      if (style) entries.push(style);
    }
  };
  try {
    const root = realpathSync(projectDir);
    const htmlFile = localFile(root, root, '/index.html');
    if (htmlFile) {
      const html = readFileSync(htmlFile, 'utf8');
      for (const [, tag, attrs] of html.matchAll(/<(script|link)\s+([^>]+)>/gi)) {
        const attributes = new Map([...attrs.matchAll(/(?:^|\s)([\w-]+)\s*=\s*["']([^"']+)["']/g)]
          .map(([, name, value]) => [name.toLowerCase(), value]));
        if (tag.toLowerCase() === 'link' && attributes.get('rel') === 'stylesheet') {
          const style = localFile(root, root, attributes.get('href') || '');
          if (style?.endsWith('.css')) entries.push(style);
        } else if (tag.toLowerCase() === 'script' && attributes.get('type') === 'module') {
          const module = localFile(root, root, attributes.get('src') || '');
          if (!module || !/\.[cm]?[jt]sx?$/.test(module)) continue;
          collectModuleCss(root, module);
        }
      }
    }
    for (const candidate of [
      '/app/root.tsx', '/app/root.jsx', '/src/root.tsx', '/src/root.jsx',
      '/app/routes/__root.tsx', '/app/routes/__root.jsx', '/src/routes/__root.tsx', '/src/routes/__root.jsx',
      '/app/entry.client.tsx', '/app/entry.client.jsx', '/src/entry-client.tsx', '/src/entry-client.jsx',
    ]) {
      const module = localFile(root, root, candidate);
      if (module) collectModuleCss(root, module);
    }
  } catch {}
  return [...new Set(entries)];
}

/** Resolve the v4 compiler from the installed Vite/PostCSS integration, including nested dependencies. */
export function loadViteTailwindNode(root: string) {
  // Use the Module export so Webpack leaves project-owned compiler resolution to Node.
  const requireFromProject = Module.createRequire(path.join(root, 'package.json'));
  for (const integration of ['@tailwindcss/vite', '@tailwindcss/postcss', '@tailwindcss/node']) {
    if (!existsSync(path.join(root, 'node_modules', integration, 'package.json'))) continue;
    try {
      const requireFromIntegration = Module.createRequire(requireFromProject.resolve(integration));
      return requireFromIntegration('@tailwindcss/node');
    } catch {}
  }
}
