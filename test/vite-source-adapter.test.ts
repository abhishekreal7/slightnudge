import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const editorRoot = process.cwd();
const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-vite-adapter-'));
const project = path.join(workspace, '.slightnudge/repositories/react');
const previewOnly = path.join(workspace, '.slightnudge/repositories/vue');
const configPath = path.join(project, 'vite.config.mjs');
const backupPath = path.join(project, 'vite.config.slightnudge-original.mjs');
const adapterPath = path.join(project, '.slightnudge-vite-adapter');
const jsxPath = path.join(project, 'src/App.tsx');
const jsx = '<p className="px-4">Editable text</p>\n';
const original = Buffer.from('\uFEFFexport default ({ mode }) => ({ base: "/site/", plugins: [{ name: mode }] });\r\n');

try {
  fs.mkdirSync(path.join(project, 'src'), { recursive: true });
  fs.mkdirSync(previewOnly, { recursive: true });
  fs.symlinkSync(path.join(editorRoot, 'lib'), path.join(workspace, 'lib'), process.platform === 'win32' ? 'junction' : 'dir');
  fs.symlinkSync(path.join(editorRoot, 'node_modules'), path.join(workspace, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
  const dependencies = { vite: '7.3.1', react: '19.2.4', 'react-dom': '19.2.4', tailwindcss: '4.1.18' };
  for (const [name, version] of Object.entries(dependencies)) {
    const directory = path.join(project, 'node_modules', name);
    fs.mkdirSync(directory, { recursive: true });
    fs.writeFileSync(path.join(directory, 'package.json'), JSON.stringify({ version }));
  }
  fs.writeFileSync(path.join(project, 'package.json'), JSON.stringify({ dependencies }));
  fs.writeFileSync(path.join(previewOnly, 'package.json'), JSON.stringify({ dependencies: { ...dependencies, vue: '3.5.0' } }));
  fs.writeFileSync(path.join(workspace, '.slightnudge/repositories.json'), JSON.stringify([
    { id: 'react', localPath: project }, { id: 'vue', localPath: previewOnly },
  ]));
  fs.writeFileSync(configPath, original);
  fs.writeFileSync(jsxPath, jsx);

  process.chdir(workspace);
  const { installViteSourceAdapter, removeViteSourceAdapter, getViteSourceAdapterStatus, syncViteSourceAdapter } =
    await import(pathToFileURL(path.join(editorRoot, 'lib/slightnudge/vite-source-adapter.ts')).href);
  await assert.rejects(installViteSourceAdapter('vue'), /requires a Vite project with React/);
  assert.deepEqual(fs.readdirSync(previewOnly), ['package.json']);
  assert.equal((await installViteSourceAdapter('react')).restartRequired, true);
  assert.equal((await installViteSourceAdapter('react')).alreadyInstalled, true);
  assert.deepEqual(await getViteSourceAdapterStatus('react'), { enabled: true, needsUpdate: false });
  assert.deepEqual(fs.readFileSync(backupPath), original);

  const configure = (await import(pathToFileURL(configPath).href)).default;
  for (const options of [{ command: 'build', mode: 'production' }, { command: 'serve', isPreview: true, mode: 'preview' }]) {
    assert.deepEqual(await configure(options), { base: '/site/', plugins: [{ name: options.mode }] });
  }
  const dev = await configure({ command: 'serve', mode: 'development' });
  assert.deepEqual(dev.plugins.map((plugin: { name: string }) => plugin.name), ['slightnudge-vite-source', 'development']);
  const plugin = dev.plugins[0];
  await plugin.configResolved(dev);
  assert.equal(plugin.transformIndexHtml.handler()[0].attrs.src, '/site/@id/virtual:slightnudge-vite-bridge');
  const bridgePath = plugin.resolveId('virtual:slightnudge-vite-bridge');
  assert.equal(path.normalize(bridgePath), path.join(adapterPath, 'bridge-client.mjs'));
  const bridge = fs.readFileSync(bridgePath, 'utf8');
  assert.match(bridge, /vite:afterUpdate/);
  const marked = await plugin.transform(jsx, jsxPath);
  assert.match(marked.code, /data-source-file="src\/App\.tsx"/);
  assert.match(marked.code, /data-slightnudge-revision=/);
  assert.equal(await plugin.transform(jsx, jsxPath, { ssr: true }), null);
  assert.equal(await plugin.transform(jsx + '\n', jsxPath), null, 'Refuse already transformed code with unreliable coordinates');
  assert.equal(await plugin.transform(jsx, path.join(previewOnly, 'App.tsx')), null);
  assert.equal(fs.readFileSync(jsxPath, 'utf8'), jsx);

  const linksPath = path.join(project, 'src/Links.tsx');
  const links = [
    'import { Link as RouterLink, NavLink } from "react-router-dom";',
    'import { Link as UnrelatedLink } from "./components";',
    'export const links = <><RouterLink to="/auth">Sign in</RouterLink><NavLink to="/home">Home</NavLink><UnrelatedLink>Custom</UnrelatedLink></>;',
    'export const shadowed = (RouterLink) => <RouterLink>Local binding</RouterLink>;',
  ].join('\n');
  fs.writeFileSync(linksPath, links);
  const mappedLinks = (await plugin.transform(links, linksPath)).code;
  assert.match(mappedLinks, /<RouterLink data-source-file="src\/Links\.tsx"[^>]* data-slightnudge-mapped-link="true"[^>]* to="\/auth">/);
  assert.match(mappedLinks, /<NavLink data-source-file="src\/Links\.tsx"[^>]* data-slightnudge-mapped-link="true"[^>]* to="\/home">/);
  assert.doesNotMatch(mappedLinks, /<UnrelatedLink\s+data-source-file/);
  assert.match(mappedLinks, /<RouterLink>Local binding<\/RouterLink>/);

  const installedConfig = fs.readFileSync(configPath);
  fs.appendFileSync(configPath, '\n// Local change');
  await assert.rejects(removeViteSourceAdapter('react'), /local changes/);
  assert.deepEqual(fs.readFileSync(backupPath), original);
  fs.writeFileSync(configPath, installedConfig);
  const statePath = path.join(adapterPath, 'state.json');
  const state = JSON.parse(fs.readFileSync(statePath, 'utf8'));
  const differentlyBundledBridge = `${bridge}\n// Another bundler's formatting\n`;
  const bundledState = { ...state, hashes: { ...state.hashes,
    'bridge-client.mjs': createHash('sha256').update(differentlyBundledBridge).digest('hex') } };
  fs.writeFileSync(bridgePath, differentlyBundledBridge);
  fs.writeFileSync(statePath, JSON.stringify(bundledState));
  assert.equal((await getViteSourceAdapterStatus('react')).needsUpdate, false);
  assert.deepEqual(await syncViteSourceAdapter('react'), { updated: false });
  assert.equal(fs.readFileSync(bridgePath, 'utf8'), differentlyBundledBridge);
  fs.writeFileSync(statePath, JSON.stringify({ ...bundledState, bridgeRevision: -1 }));
  assert.equal((await getViteSourceAdapterStatus('react')).needsUpdate, true);
  assert.deepEqual(await syncViteSourceAdapter('react'), { updated: true });
  assert.equal(fs.readFileSync(bridgePath, 'utf8'), bridge);
  assert.equal((await removeViteSourceAdapter('react')).removed, true);
  assert.deepEqual(fs.readFileSync(configPath), original);
  assert.equal(fs.existsSync(adapterPath), false);
  fs.unlinkSync(configPath);
  await installViteSourceAdapter('react');
  assert.equal(fs.existsSync(backupPath), false);
  assert.equal((await removeViteSourceAdapter('react')).removed, true);
  assert.equal(fs.existsSync(configPath), false);
  console.log('PASS isolated Vite adapter install, dev-only JSX mapping, unchanged source, and reversible config');
} finally {
  process.chdir(editorRoot);
  assert.equal(path.dirname(path.resolve(workspace)), path.resolve(os.tmpdir()));
  assert.match(path.basename(workspace), /^sn-vite-adapter-/);
  fs.rmSync(workspace, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
