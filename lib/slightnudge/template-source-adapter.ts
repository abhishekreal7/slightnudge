import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { lstat, mkdir, readFile, rename, rmdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { resolveRepositoryRoot } from './repository-store';
import { getProjectPreviewBridge } from './project-preview-bridge';
import { SOURCE_CANVAS_BRIDGE_REVISION, SOURCE_CANVAS_PROTOCOL } from './source-canvas-contract';
import { syncPreviewBridge } from './sync-preview-bridge';

const directoryName = '.slightnudge-template-adapter';
const configNames = [
  'vite.config.js', 'vite.config.mjs', 'vite.config.ts', 'vite.config.cjs', 'vite.config.mts', 'vite.config.cts',
  'astro.config.mjs', 'astro.config.ts', 'astro.config.js',
  'nuxt.config.ts', 'nuxt.config.js', 'nuxt.config.mjs',
];
const artifacts = ['plugin.mjs', 'template-markers.cjs', 'jsx-markers.cjs', 'parser.cjs', 'parser-license.txt', 'bridge-client.mjs'];
const nuxtClient = 'nuxt-client.mjs';
const stateName = 'state.json';
const digest = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');

interface State {
  version: 1;
  config: string;
  preservedConfig: boolean;
  protocol: number;
  bridgeRevision: number;
  hashes: Record<string, string>;
}

const backupName = (config: string) => `${path.basename(config, path.extname(config))}.slightnudge-original${path.extname(config)}`;

function templateDependencies(root: string): Record<string, string> {
  try {
    const pkg = existsSync(path.join(root, 'package.json'))
      ? JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'))
      : {};
    return { ...pkg.devDependencies, ...pkg.dependencies };
  } catch {
    return {};
  }
}

export function isTemplateFrameworkRoot(root: string) {
  const deps = templateDependencies(root);
  return Boolean(deps.astro || deps.vue || deps.nuxt || deps.svelte || deps['@sveltejs/kit'] || deps.ejs || deps.handlebars || existsSync(path.join(root, 'index.html')));
}

async function exists(file: string) {
  try { await lstat(file); return true; }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false; throw error; }
}

async function regularFile(file: string) {
  const entry = await lstat(file);
  if (!entry.isFile() || entry.isSymbolicLink()) throw new Error(`Expected a regular file at ${path.basename(file)}.`);
  return readFile(file);
}

async function readState(root: string): Promise<State | undefined> {
  const directory = path.join(root, directoryName);
  if (!await exists(directory)) return;
  const entry = await lstat(directory);
  if (!entry.isDirectory() || entry.isSymbolicLink()) throw new Error('The template adapter folder was replaced.');
  const state = JSON.parse((await regularFile(path.join(directory, stateName))).toString('utf8')) as State;
  if (state?.version !== 1 || !configNames.includes(state.config) || typeof state.preservedConfig !== 'boolean'
      || ![...artifacts, state.config].every(name => /^[a-f0-9]{64}$/.test(state.hashes?.[name] || ''))) {
    throw new Error('The template adapter state is invalid. Preserve the original config before repairing the adapter.');
  }
  return state;
}

function bridgeClient(repositoryId: string) {
  return `if (typeof window !== 'undefined' && window !== window.parent) {
  const start = () => {
    if (!document.querySelector('[data-source-file][data-slightnudge-revision]')) return false;
    window.__slightnudge_hydrated = true;
    ${getProjectPreviewBridge(repositoryId)}
    return true;
  };
  if (!start()) {
    const firstCommit = new MutationObserver(() => { if (start()) firstCommit.disconnect(); });
    firstCommit.observe(document.documentElement, { childList: true, subtree: true });
  }
  import.meta.hot?.on('vite:afterUpdate', () => {
    if (window.__slightnudge_bridge_active) window.location.reload();
  });
}
`;
}

async function adapterCode() {
  const lib = path.join(process.cwd(), 'lib', 'slightnudge');
  const [plugin, templateMarkers, jsxSource] = await Promise.all([
    readFile(path.join(lib, 'template-source-plugin.mjs'), 'utf8'),
    readFile(path.join(lib, 'template-markers.cjs'), 'utf8'),
    readFile(path.join(lib, 'next-source-loader.cjs'), 'utf8'),
  ]);
  const parserImport = "require('next/dist/compiled/babel/parser')";
  const jsxMarkers = jsxSource.split(parserImport).length === 2 ? jsxSource.replace(parserImport, "require('./parser.cjs')") : '';
  return { plugin, templateMarkers, jsxMarkers };
}

export async function getTemplateSourceAdapterStatus(repositoryId: string) {
  const root = await resolveRepositoryRoot(repositoryId);
  const state = await readState(root);
  if (!state) return { enabled: false, needsUpdate: false };
  const { plugin, templateMarkers, jsxMarkers } = await adapterCode();
  return {
    enabled: true,
    needsUpdate: state.protocol !== SOURCE_CANVAS_PROTOCOL || state.bridgeRevision !== SOURCE_CANVAS_BRIDGE_REVISION
      || state.hashes['plugin.mjs'] !== digest(plugin)
      || state.hashes['template-markers.cjs'] !== digest(templateMarkers)
      || (Boolean(jsxMarkers) && state.hashes['jsx-markers.cjs'] !== digest(jsxMarkers)),
  };
}

export async function syncTemplateSourceAdapter(repositoryId: string) {
  const root = await resolveRepositoryRoot(repositoryId);
  if (!await readState(root)) return { updated: false };
  return syncPreviewBridge(path.join(root, directoryName), 'hashes', () => bridgeClient(repositoryId));
}

export async function installTemplateSourceAdapter(repositoryId: string) {
  const root = await resolveRepositoryRoot(repositoryId);
  if (!isTemplateFrameworkRoot(root)) {
    throw new Error('Source mapping requires an Astro, Vue/Nuxt, Svelte/SvelteKit, or static HTML project.');
  }
  if (await readState(root)) return { success: true as const, alreadyInstalled: true, restartRequired: true };

  const present = configNames.filter(name => existsSync(path.join(root, name)));
  const dependencies = templateDependencies(root);
  const originalName = present.find(name => name.startsWith('astro.config.') || name.startsWith('nuxt.config.') || name.startsWith('vite.config.'));
  const config = originalName || (dependencies.astro ? 'astro.config.mjs' : dependencies.nuxt ? 'nuxt.config.mjs' : 'vite.config.mjs');
  const configPath = path.join(root, config);
  const original = originalName ? await regularFile(configPath) : undefined;
  const backup = path.join(root, backupName(config));
  if (original && await exists(backup)) throw new Error('The preserved config path already exists.');

  const parserRoot = path.join(process.cwd(), 'node_modules', '@babel', 'parser');
  const [{ plugin, templateMarkers, jsxMarkers }, parser, license] = await Promise.all([
    adapterCode(),
    readFile(path.join(parserRoot, 'lib', 'index.js')),
    readFile(path.join(parserRoot, 'LICENSE')),
  ]);
  const isAstro = config.startsWith('astro.config.');
  const isNuxt = config.startsWith('nuxt.config.');
  const tsPrefix = /\.[cm]?ts$/.test(config) ? '// @ts-nocheck\n' : '';
  const importOriginal = original ? `import baseConfig from './${backupName(config)}';` : 'const baseConfig = {};';
  const wrapper = isAstro
    ? `${tsPrefix}// SlightNudge development adapter (Astro)\nimport { fileURLToPath } from 'node:url';\nimport slightNudgeTemplateSource from './${directoryName}/plugin.mjs';\n${importOriginal}\nconst cfg = await (typeof baseConfig === 'function' ? baseConfig() : baseConfig);\nconst sourcePreview = { name: 'slightnudge-source-preview', hooks: {\n  'astro:config:setup': ({ command, injectScript, updateConfig }) => {\n    if (command !== 'dev') return;\n    updateConfig({ vite: { plugins: [slightNudgeTemplateSource(fileURLToPath(new URL('.', import.meta.url)))] } });\n    injectScript('page', 'import "virtual:slightnudge-vite-bridge";');\n  },\n} };\nexport default { ...cfg, integrations: [...(cfg.integrations || []), sourcePreview] };\n`
    : isNuxt
      ? `${tsPrefix}// SlightNudge development adapter (Nuxt)\nimport { fileURLToPath } from 'node:url';\nimport slightNudgeTemplateSource from './${directoryName}/plugin.mjs';\n${importOriginal}\nconst resolved = await (typeof baseConfig === 'function' ? baseConfig() : baseConfig);\nfunction sourcePreview(_options, nuxt) {\n  if (!nuxt.options.dev) return;\n  nuxt.options.plugins.push({ src: fileURLToPath(new URL('./${directoryName}/${nuxtClient}', import.meta.url)), mode: 'client' });\n  nuxt.hook('vite:extendConfig', config => {\n    config.plugins = [slightNudgeTemplateSource(fileURLToPath(new URL('.', import.meta.url))), ...(config.plugins || [])];\n  });\n}\nexport default { ...resolved, modules: [...(resolved.modules || []), sourcePreview] };\n`
      : `${tsPrefix}// SlightNudge development adapter\nimport { fileURLToPath } from 'node:url';\nimport slightNudgeTemplateSource from './${directoryName}/plugin.mjs';\n${importOriginal}\nexport default async function (env) {\n  const projectConfig = await (typeof baseConfig === 'function' ? baseConfig(env) : baseConfig);\n  if (env?.command && (env.command !== 'serve' || env.isPreview)) return projectConfig;\n  return { ...projectConfig, plugins: [slightNudgeTemplateSource(fileURLToPath(new URL('.', import.meta.url)), { svelteKit: ${Boolean(dependencies['@sveltejs/kit'])} }), ...(projectConfig.plugins || [])] };\n}\n`;

  const generated = {
    'plugin.mjs': plugin,
    'template-markers.cjs': templateMarkers,
    'jsx-markers.cjs': jsxMarkers,
    'parser.cjs': parser,
    'parser-license.txt': license,
    'bridge-client.mjs': bridgeClient(repositoryId),
    ...(isNuxt ? { [nuxtClient]: `export default function (app) { app.hook('app:mounted', () => import('./bridge-client.mjs')); }\n` } : {}),
  };
  const state: State = {
    version: 1,
    config,
    preservedConfig: Boolean(original),
    protocol: SOURCE_CANVAS_PROTOCOL,
    bridgeRevision: SOURCE_CANVAS_BRIDGE_REVISION,
    hashes: Object.fromEntries(Object.entries({ ...generated, [config]: wrapper }).map(([name, value]) => [name, digest(value)])),
  };

  const directory = path.join(root, directoryName);
  await mkdir(directory);
  const created: string[] = [];
  async function create(file: string, value: string | Buffer) {
    await writeFile(file, value, { flag: 'wx' });
    created.push(file);
  }
  try {
    for (const [name, value] of Object.entries(generated)) await create(path.join(directory, name), value);
    if (original) await create(backup, original);
    await create(path.join(directory, stateName), JSON.stringify(state, null, 2));
    if (original) {
      const staged = path.join(directory, 'config.tmp');
      await create(staged, wrapper);
      if (!(await regularFile(configPath)).equals(original)) throw new Error('The config changed during install. Try again.');
      await rename(staged, configPath);
    } else {
      await create(configPath, wrapper);
    }
    return { success: true as const, alreadyInstalled: false, restartRequired: true };
  } catch (error) {
    for (const file of created.reverse()) await unlink(file).catch(() => undefined);
    await rmdir(directory).catch(() => undefined);
    throw error;
  }
}

export async function removeTemplateSourceAdapter(repositoryId: string) {
  const root = await resolveRepositoryRoot(repositoryId);
  const state = await readState(root);
  if (!state) return { success: true as const, removed: false, restartRequired: false };
  const directory = path.join(root, directoryName);
  const config = path.join(root, state.config);
  const backup = path.join(root, backupName(state.config));
  const generatedArtifacts = state.hashes[nuxtClient] ? [...artifacts, nuxtClient] : artifacts;
  for (const file of [config, ...generatedArtifacts.map(name => path.join(directory, name))]) {
    if (digest(await regularFile(file)) !== state.hashes[path.basename(file)]) {
      throw new Error(`The template adapter file ${path.basename(file)} has local changes.`);
    }
  }
  if (state.preservedConfig) {
    await regularFile(backup);
    await rename(backup, config);
  } else {
    await unlink(config);
  }
  for (const name of [...generatedArtifacts, stateName]) await unlink(path.join(directory, name));
  await rmdir(directory).catch(() => undefined);
  return { success: true as const, removed: true, restartRequired: true };
}
