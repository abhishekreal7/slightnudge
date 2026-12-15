import { createHash } from 'node:crypto';
import { lstat, mkdir, readFile, rename, rmdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { resolveRepositoryRoot } from './repository-store';
import { getProjectPreviewBridge } from './project-preview-bridge';
import { SOURCE_CANVAS_BRIDGE_REVISION, SOURCE_CANVAS_PROTOCOL } from './source-canvas-contract';
import { isViteReactTailwindRoot } from './vite-source-project';

const directoryName = '.slightnudge-vite-adapter';
const configNames = ['vite.config.js', 'vite.config.mjs', 'vite.config.ts', 'vite.config.cjs', 'vite.config.mts', 'vite.config.cts'];
const artifacts = ['plugin.mjs', 'jsx-markers.cjs', 'parser.cjs', 'parser-license.txt', 'bridge-client.mjs'];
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

const backupName = (config: string) => `vite.config.slightnudge-original${path.extname(config)}`;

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
  if (!entry.isDirectory() || entry.isSymbolicLink()) throw new Error('The Vite adapter folder was replaced.');
  const state = JSON.parse((await regularFile(path.join(directory, stateName))).toString('utf8')) as State;
  if (state?.version !== 1 || !configNames.includes(state.config) || typeof state.preservedConfig !== 'boolean'
      || ![...artifacts, state.config].every(name => /^[a-f0-9]{64}$/.test(state.hashes?.[name] || ''))) {
    throw new Error('The Vite adapter state is invalid. Preserve the original config before repairing the adapter.');
  }
  return state;
}

async function adapterCode() {
  const lib = path.join(process.cwd(), 'lib', 'slightnudge');
  const [plugin, markerSource] = await Promise.all([
    readFile(path.join(lib, 'vite-source-plugin.mjs'), 'utf8'),
    readFile(path.join(lib, 'next-source-loader.cjs'), 'utf8'),
  ]);
  // Run the same JSX marker and guarded call-site transform with a standalone
  // parser. The Webpack loader and Next.js configuration stay separate.
  const parserImport = "require('next/dist/compiled/babel/parser')";
  if (markerSource.split(parserImport).length !== 2) throw new Error('The shared JSX marker parser could not be wired.');
  return { plugin, markers: markerSource.replace(parserImport, "require('./parser.cjs')") };
}

function bridgeClient(repositoryId: string) {
  return `if (window !== window.parent) {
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
  import.meta.hot?.on('vite:afterUpdate', ({ updates }) => {
    if (window.__slightnudge_bridge_active && updates.some(update => update.type === 'js-update')) {
      // Fresh DOM and source coordinates after Fast Refresh in the editor.
      window.location.reload();
    }
  });
}
`;
}

export async function getViteSourceAdapterStatus(repositoryId: string) {
  const root = await resolveRepositoryRoot(repositoryId);
  const state = await readState(root);
  if (!state) return { enabled: false, needsUpdate: false };
  const { plugin, markers } = await adapterCode();
  return { enabled: true, needsUpdate: state.protocol !== SOURCE_CANVAS_PROTOCOL || state.bridgeRevision !== SOURCE_CANVAS_BRIDGE_REVISION
    || state.hashes['plugin.mjs'] !== digest(plugin) || state.hashes['jsx-markers.cjs'] !== digest(markers) };
}

export async function syncViteSourceAdapter(repositoryId: string) {
  const root = await resolveRepositoryRoot(repositoryId);
  const state = await readState(root);
  if (!state) return { updated: false };
  const { plugin, markers } = await adapterCode();
  // Bundlers serialize the same runtime differently. Its revision controls updates.
  const runtimeChanged = state.protocol !== SOURCE_CANVAS_PROTOCOL || state.bridgeRevision !== SOURCE_CANVAS_BRIDGE_REVISION;
  const nextEntries = { 'plugin.mjs': plugin, 'jsx-markers.cjs': markers,
    ...(runtimeChanged ? { 'bridge-client.mjs': bridgeClient(repositoryId) } : {}) };
  const needsUpdate = runtimeChanged || Object.entries(nextEntries).some(([name, content]) => state.hashes[name] !== digest(content));
  if (!needsUpdate) return { updated: false };
  const directory = path.join(root, directoryName);
  for (const name of Object.keys(nextEntries)) {
    const current = await regularFile(path.join(directory, name));
    if (digest(current) !== state.hashes[name]) {
      throw new Error(`The Vite adapter file ${name} has local changes.`);
    }
  }
  const nextHashes = { ...state.hashes };
  for (const [name, content] of Object.entries(nextEntries)) {
    const hash = digest(content);
    if (state.hashes[name] !== hash) await writeFile(path.join(directory, name), content);
    nextHashes[name] = hash;
  }
  const nextState: State = {
    ...state,
    protocol: SOURCE_CANVAS_PROTOCOL,
    bridgeRevision: SOURCE_CANVAS_BRIDGE_REVISION,
    hashes: nextHashes,
  };
  await writeFile(path.join(directory, stateName), JSON.stringify(nextState, null, 2));
  return { updated: true };
}

export async function installViteSourceAdapter(repositoryId: string) {
  const root = await resolveRepositoryRoot(repositoryId);
  if (!isViteReactTailwindRoot(root)) throw new Error('Source mapping requires a Vite project with React and React DOM.');
  if (await readState(root)) return { success: true as const, alreadyInstalled: true, restartRequired: true };
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8')) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
  const hasDeclaredTailwind = Boolean(pkg.dependencies?.tailwindcss || pkg.devDependencies?.tailwindcss);
  const installed = await Promise.all(['vite', 'react', 'react-dom'].map(name =>
    readFile(path.join(root, 'node_modules', name, 'package.json'), 'utf8').then(value => JSON.parse(value).version).catch(() => undefined)));
  const tailwindVersion = await readFile(path.join(root, 'node_modules', 'tailwindcss', 'package.json'), 'utf8').then(value => JSON.parse(value).version).catch(() => undefined);
  if (installed.some(version => typeof version !== 'string')) throw new Error('Install Vite, React, and React DOM in this project first.');
  if (hasDeclaredTailwind && (!tailwindVersion || !/^[34]\./.test(tailwindVersion))) {
    throw new Error('Install Tailwind CSS 3 or 4 in this project first.');
  }

  const configs = (await Promise.all(configNames.map(async name => await exists(path.join(root, name)) ? name : undefined))).filter(Boolean);
  if (configs.length > 1) throw new Error('Choose one Vite config before enabling source mapping.');
  const originalName = configs.at(0);
  const config = originalName || 'vite.config.mjs';
  const configPath = path.join(root, config);
  const original = originalName ? await regularFile(configPath) : undefined;
  const backup = path.join(root, backupName(config));
  if (original && await exists(backup)) throw new Error('The preserved Vite config path already exists.');

  const parserRoot = path.join(process.cwd(), 'node_modules', '@babel', 'parser');
  const [{ plugin, markers }, parser, license] = await Promise.all([
    adapterCode(), readFile(path.join(parserRoot, 'lib', 'index.js')), readFile(path.join(parserRoot, 'LICENSE')),
  ]);
  const wrapper = `${/\.[cm]?ts$/.test(config) ? '// @ts-nocheck\n' : ''}// SlightNudge development adapter
import { fileURLToPath } from 'node:url';
import slightNudgeViteSource from './${directoryName}/plugin.mjs';
${original ? `import baseConfig from './${backupName(config)}';` : 'const baseConfig = {};'}
export default async function (env) {
  const projectConfig = await (typeof baseConfig === 'function' ? baseConfig(env) : baseConfig);
  if (env.command !== 'serve' || env.isPreview) return projectConfig;
  return { ...projectConfig, plugins: [slightNudgeViteSource(fileURLToPath(new URL('.', import.meta.url))), ...(projectConfig.plugins || [])] };
}
`;
  const generated = { 'plugin.mjs': plugin, 'jsx-markers.cjs': markers, 'parser.cjs': parser, 'parser-license.txt': license, 'bridge-client.mjs': bridgeClient(repositoryId) };
  const state: State = { version: 1, config, preservedConfig: Boolean(original), protocol: SOURCE_CANVAS_PROTOCOL,
    bridgeRevision: SOURCE_CANVAS_BRIDGE_REVISION, hashes: Object.fromEntries(Object.entries({ ...generated, [config]: wrapper }).map(([name, value]) => [name, digest(value)])) };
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
      if (!(await regularFile(configPath)).equals(original)) throw new Error('The Vite config changed during install. Try again.');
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

export async function removeViteSourceAdapter(repositoryId: string) {
  const root = await resolveRepositoryRoot(repositoryId);
  const state = await readState(root);
  if (!state) return { success: true as const, removed: false, restartRequired: false };
  const directory = path.join(root, directoryName);
  const config = path.join(root, state.config);
  const backup = path.join(root, backupName(state.config));
  for (const file of [config, ...artifacts.map(name => path.join(directory, name))]) {
    if (digest(await regularFile(file)) !== state.hashes[path.basename(file)]) throw new Error(`The Vite adapter file ${path.basename(file)} has local changes.`);
  }
  if (state.preservedConfig) {
    await regularFile(backup);
    await rename(backup, config);
  } else {
    await unlink(config);
  }
  for (const name of [...artifacts, stateName]) await unlink(path.join(directory, name));
  await rmdir(directory).catch(() => undefined);
  return { success: true as const, removed: true, restartRequired: true };
}
