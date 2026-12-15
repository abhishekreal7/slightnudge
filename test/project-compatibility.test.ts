import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { inspectProjectCompatibility } from '../lib/slightnudge/project-compatibility';
import { editingCapabilities, nextDevCommand } from '../lib/slightnudge/editing-capabilities';

const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'sn-compatibility-'));
async function sample(name: string, pkg: unknown, versions: Record<string, string> = {}) {
  const root = path.join(temp, name);
  await fs.mkdir(root, { recursive: true });
  await fs.writeFile(path.join(root, 'package.json'), JSON.stringify(pkg));
  for (const [dependency, version] of Object.entries(versions)) {
    const directory = path.join(root, 'node_modules', dependency);
    await fs.mkdir(directory, { recursive: true });
    await fs.writeFile(path.join(directory, 'package.json'), JSON.stringify({ name: dependency, version }));
  }
  // Inspection must never execute repository config or package entry points.
  await fs.writeFile(path.join(root, 'next.config.js'), 'throw new Error("Do not execute project configuration")');
  return root;
}
try {
  const current = await sample('current', { dependencies: { next: '^16', tailwindcss: '^4' } }, { next: '16.4.3', tailwindcss: '4.3.3' });
  const result = await inspectProjectCompatibility(current, ['src/app/(marketing)/page.tsx']);
  assert.equal(result.router, 'app');
  assert.equal(result.sourceMapping, true);
  assert.equal(result.nextVersion, '16.4.3');
  assert.equal(result.checks.find(check => check.id === 'styles')?.state, 'available');
  const capabilities = editingCapabilities(result);
  assert.equal(capabilities.items.find(item => item.id === 'text')?.state, 'available');
  assert.equal(capabilities.items.find(item => item.id === 'responsive')?.state, 'available');
  assert.equal(capabilities.items.find(item => item.id === 'generated')?.state, 'limited');
  assert.match(capabilities.nextStep, /connect its local preview/);
  const pages = await sample('pages', { dependencies: { next: '^14', tailwindcss: '^3' } }, { next: '14.2.35', tailwindcss: '3.4.17' });
  assert.equal((await inspectProjectCompatibility(pages, ['pages/index.tsx'])).router, 'pages');
  assert.equal((await inspectProjectCompatibility(pages, ['pages/index.tsx', 'app/page.jsx'])).router, 'mixed');
  assert.equal((await inspectProjectCompatibility(pages, ['pages/api/hello.ts', 'pages/_app.tsx'])).router, 'unknown');
  const old = await sample('old', { dependencies: { next: '^12' } }, { next: '12.3.4' });
  assert.equal((await inspectProjectCompatibility(old, [])).sourceMapping, false);
  const pending = await sample('pending', { dependencies: { next: '^16', tailwindcss: '^4' } });
  const setup = await inspectProjectCompatibility(pending, ['app/page.tsx']);
  assert.equal(setup.nextVersion, undefined, 'Declared ranges are not installed versions');
  assert.equal(setup.checks.find(check => check.id === 'framework')?.state, 'setup');
  assert.equal(setup.checks.find(check => check.id === 'styles')?.state, 'setup');
  assert.equal(editingCapabilities(setup).items.find(item => item.id === 'text')?.state, 'setup');
  assert.match(editingCapabilities(setup).nextStep, /Install dependencies/);
  await fs.mkdir(path.join(temp, 'node_modules/next'), { recursive: true });
  await fs.writeFile(path.join(temp, 'node_modules/next/package.json'), JSON.stringify({ version: '16.4.3' }));
  assert.equal((await inspectProjectCompatibility(pending, [])).nextVersion, undefined, 'Never borrow the editor or ancestor installation');
  const vite = await sample('vite', { devDependencies: { vite: '^7' }, dependencies: { react: '^19' } });
  assert.equal((await inspectProjectCompatibility(vite, ['src/App.tsx'])).sourceMapping, false);
  assert.equal(editingCapabilities(await inspectProjectCompatibility(vite, ['src/App.tsx'])).items.find(item => item.id === 'styles')?.state, 'unsupported');
  const viteReactNoTailwind = await sample('vite-react-css', { devDependencies: { vite: '^7' }, dependencies: { react: '^19', 'react-dom': '^19' } }, { vite: '7.3.1', react: '19.2.4', 'react-dom': '19.2.4' });
  const viteNoTwReport = await inspectProjectCompatibility(viteReactNoTailwind, ['src/App.tsx']);
  assert.equal(viteNoTwReport.sourceAdapter, 'vite-react');
  assert.equal(viteNoTwReport.sourceMapping, true);
  const htmlStatic = await sample('html-static', {});
  const htmlReport = await inspectProjectCompatibility(htmlStatic, ['index.html', 'styles.css']);
  assert.equal(htmlReport.framework, 'HTML / Static');
  assert.equal(htmlReport.sourceAdapter, 'vite-template');
  assert.equal(htmlReport.sourceMapping, true);
  assert.equal((await inspectProjectCompatibility(await sample('blade', {}), ['resources/views/home.blade.php'])).framework, 'Blade');
  assert.equal((await inspectProjectCompatibility(await sample('wp', {}), ['index.php'])).framework, 'WordPress');
  const viteReactManifest = { devDependencies: { vite: '^7', tailwindcss: '^4' }, dependencies: { react: '^19', 'react-dom': '^19' } };
  const viteReact = await sample('vite-react', viteReactManifest, { vite: '7.3.1', react: '19.2.4', 'react-dom': '19.2.4', tailwindcss: '4.1.18' });
  const viteReport = await inspectProjectCompatibility(viteReact, ['src/main.tsx']);
  assert.equal(viteReport.sourceAdapter, 'vite-react');
  assert.equal(viteReport.sourceMapping, true);
  assert.equal(viteReport.checks[0].state, 'available');
  assert.match(editingCapabilities(viteReport).nextStep, /restart the Vite dev server/);
  const viteSetup = await sample('vite-setup', viteReactManifest);
  assert.equal((await inspectProjectCompatibility(viteSetup, [])).checks[0].state, 'setup');
  for (const framework of ['vue', 'svelte', 'astro']) {
    const other = await sample(framework, { ...viteReactManifest, dependencies: { ...viteReactManifest.dependencies, [framework]: '1' } });
    const compat = await inspectProjectCompatibility(other, []);
    assert.equal(compat.sourceMapping, true);
    assert.equal(compat.sourceAdapter, 'vite-template');
  }
  const solid = await sample('solid', { ...viteReactManifest, dependencies: { ...viteReactManifest.dependencies, 'solid-js': '1' } });
  assert.equal((await inspectProjectCompatibility(solid, [])).sourceMapping, false);
  const vanilla = await sample('vanilla', { devDependencies: { vite: '^7', tailwindcss: '^4' } });
  assert.equal((await inspectProjectCompatibility(vanilla, ['src/main.js'])).sourceMapping, false);
  const workspace = await sample('workspace', { workspaces: ['apps/*'] });
  assert.match((await inspectProjectCompatibility(workspace, ['apps/web/app/page.tsx'])).checks[0].detail, /app as the project root/);
  const css = await sample('css', { dependencies: { next: '^16' } }, { next: '16.4.3' });
  assert.match((await inspectProjectCompatibility(css, ['app/page.tsx'])).checks.find(check => check.id === 'styles')!.detail, /Static text can be edited/);
  assert.equal(editingCapabilities(await inspectProjectCompatibility(css, ['app/page.tsx'])).items.find(item => item.id === 'styles')?.state, 'limited');
  assert.equal(nextDevCommand('14.2.35'), 'npx next dev --hostname 127.0.0.1 --port 3001');
  assert.equal(nextDevCommand('15.5.0'), 'npx next dev --hostname 127.0.0.1 --port 3001');
  assert.equal(nextDevCommand('15.6.0-canary.59'), 'npx next dev --hostname 127.0.0.1 --port 3001');
  assert.equal(nextDevCommand('16.4.3'), 'npx next dev --hostname 127.0.0.1 --port 3001');
  assert.equal(editingCapabilities(await inspectProjectCompatibility(pages, ['pages/index.tsx'])).items.find(item => item.id === 'text')?.state, 'available');
  const future = await sample('future', { dependencies: { next: '^16', tailwindcss: '^5' } }, { next: '16.4.3', tailwindcss: '5.0.0' });
  assert.equal((await inspectProjectCompatibility(future, [])).checks.find(check => check.id === 'styles')?.state, 'limited');
  await fs.writeFile(path.join(vite, 'package.json'), '{malformed');
  assert.equal((await inspectProjectCompatibility(vite, [])).sourceMapping, false);
  console.log('PASS compatibility metadata matrix: App/Pages/mixed routers, Next 12/14/16, Tailwind 3/4/5, missing dependencies, CSS-only, Vite, monorepo and malformed manifest; no project code executed.');
} finally {
  await fs.rm(temp, { recursive: true, force: true });
}
