import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { inspectElement, nudgeElement, updateStaticInlineStyle, updateStaticJsxText, updateStaticTailwindClass } from '../lib/slightnudge/ast-nudger';

for (const extension of ['html', 'astro', 'vue', 'svelte']) {
  const markup = '<p>Read &amp; <span class="italic">both sides</span> first.</p>';
  const source = extension === 'vue' ? `<template>\n${markup}\n</template>` : markup;
  const target = { filePath: `formatted.${extension}`, sourceText: source, line: extension === 'vue' ? 2 : 1, column: 1, tagName: 'p' };
  const segments = { before: ['Read & ', 'both sides', ' first.'], after: ['Review <both> ', 'sides', ' first.'] };
  assert.deepEqual(inspectElement(target).textSegments?.map(part => part.text), segments.before);
  const result = updateStaticJsxText({ ...target, value: segments.after.join(''), segments, dryRun: true });
  assert.ok(result.success);
  assert.ok(result.updatedSource?.includes('Review &lt;both&gt; <span class="italic">sides</span> first.'));
  const changed = { ...target, sourceText: result.updatedSource };
  assert.deepEqual(inspectElement(changed).textSegments?.map(part => part.text), segments.after);
  assert.equal(updateStaticJsxText({ ...changed, value: segments.after.join(''), segments, dryRun: true }).success, false);
  assert.equal(inspectElement({ ...target, sourceText: source.replace('both sides', '<strong>both sides</strong>') }).textSegments, undefined);
}
import { inspectTemplateComponentProps, updateTemplateComponentProp } from '../lib/slightnudge/template-source';
import { inspectProjectCompatibility } from '../lib/slightnudge/project-compatibility';

const editorRoot = process.cwd();
const originalCwd = process.cwd();
const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'sn-template-adapters-'));

async function seedDeps(dir: string, deps: Record<string, string>) {
  for (const [name, version] of Object.entries(deps)) {
    const modDir = path.join(dir, 'node_modules', ...name.split('/'));
    await fs.mkdir(modDir, { recursive: true });
    await fs.writeFile(path.join(modDir, 'package.json'), JSON.stringify({ name, version }));
  }
}

try {
  // 1. AST/scanner inspection & mutation on .astro, .vue, and .svelte
  const astroPath = path.join(temp, 'astro/src/pages/index.astro');
  const astroSource = [
    `---`,
    `const title = 'Haven';`,
    `---`,
    `<section class="p-6 bg-white">`,
    `  <h1 class="text-2xl font-semibold">Quiet Sanctuary</h1>`,
    `  <p class={title}>Dynamic class protected</p>`,
    `</section>`,
  ].join('\n');
  await fs.mkdir(path.dirname(astroPath), { recursive: true });
  await fs.writeFile(astroPath, astroSource);
  const astroH1 = inspectElement({ filePath: astroPath, sourceText: astroSource, line: 5, column: 3, tagName: 'h1' });
  assert.equal(astroH1.safeToEdit, true);
  assert.equal(astroH1.className, 'text-2xl font-semibold');
  assert.equal(astroH1.textEditable, true);
  const astroClassEdit = updateStaticTailwindClass({ filePath: astroPath, sourceText: astroSource, line: 5, column: 3, property: 'fontSize', value: 'text-4xl', dryRun: true });
  assert.equal(astroClassEdit.success, true);
  assert.match(astroClassEdit.updatedSource!, /<h1 class="text-4xl font-semibold">Quiet Sanctuary<\/h1>/);
  const astroTextEdit = updateStaticJsxText({ filePath: astroPath, sourceText: astroSource, line: 5, column: 3, value: 'Peaceful Studio', dryRun: true });
  assert.equal(astroTextEdit.success, true);
  assert.match(astroTextEdit.updatedSource!, />Peaceful Studio<\/h1>/);
  const astroBlocked = inspectElement({ filePath: astroPath, sourceText: astroSource, line: 6, column: 3, tagName: 'p' });
  assert.equal(astroBlocked.safeToEdit, false);

  const vuePath = path.join(temp, 'vue/src/App.vue');
  const vueSource = [
    `<script setup lang="ts">`,
    `const items = ['A', 'B'];`,
    `</script>`,
    `<template>`,
    `  <main class="max-w-4xl mx-auto p-6">`,
    `    <h2 class="text-xl text-slate-900">Vue Heading</h2>`,
    `    <li v-for="item in items" class="text-sm">{{ item }}</li>`,
    `    <span :class="{ active: true }" class="text-xs">Mixed</span>`,
    `  </main>`,
    `</template>`,
  ].join('\n');
  await fs.mkdir(path.dirname(vuePath), { recursive: true });
  await fs.writeFile(vuePath, vueSource);
  const vueH2 = inspectElement({ filePath: vuePath, sourceText: vueSource, line: 6, column: 5, tagName: 'h2' });
  assert.equal(vueH2.safeToEdit, true);
  const vueUpdated = updateStaticTailwindClass({ filePath: vuePath, sourceText: vueSource, line: 6, column: 5, property: 'fontSize', value: 'text-3xl', dryRun: true });
  assert.equal(vueUpdated.success, true);
  assert.match(vueUpdated.updatedSource!, /<h2 class="text-3xl text-slate-900">Vue Heading<\/h2>/);
  const vueMove = nudgeElement({ filePath: vuePath, sourceText: vueSource, line: 6, column: 5, direction: 'right', translation: { x: 17, y: -4 }, dryRun: true });
  assert.equal(vueMove.success, true);
  assert.match(vueMove.updatedSource!, /class="text-xl text-slate-900 translate-x-\[17px\] translate-y-\[-4px\]"/);
  const htmlPath = path.join(temp, 'index.html');
  const inline = '<h2 style="background-image: url(data:image/png;base64,AAAA); width: 240px">HTML heading</h2>';
  const inlineResize = updateStaticInlineStyle({ filePath: htmlPath, sourceText: inline, line: 1, column: 1, property: 'width', value: '190px' });
  assert.equal(inlineResize.success, true);
  assert.equal(inlineResize.updatedSource, inline.replace('240px', '190px'));
  const vueLoop = inspectElement({ filePath: vuePath, sourceText: vueSource, line: 7, column: 5, tagName: 'li' });
  assert.equal(vueLoop.safeToEdit, false);
  const vueDynamic = inspectElement({ filePath: vuePath, sourceText: vueSource, line: 8, column: 5, tagName: 'span' });
  assert.equal(vueDynamic.safeToEdit, false);

  const sveltePath = path.join(temp, 'svelte/src/routes/+page.svelte');
  const svelteSource = [
    `<script>let name = 'Svelte';</script>`,
    `<div class="p-4 rounded-lg">`,
    `  <p class="text-base text-gray-700">Static Svelte Copy</p>`,
    `  {#each [1, 2] as n}<span class="text-xs">Row {n}</span>{/each}`,
    `</div>`,
  ].join('\n');
  await fs.mkdir(path.dirname(sveltePath), { recursive: true });
  await fs.writeFile(sveltePath, svelteSource);
  const svelteP = inspectElement({ filePath: sveltePath, sourceText: svelteSource, line: 3, column: 3, tagName: 'p' });
  assert.equal(svelteP.safeToEdit, true);
  const svelteTextEdit = updateStaticJsxText({ filePath: sveltePath, sourceText: svelteSource, line: 3, column: 3, value: 'Updated Svelte Copy', dryRun: true });
  assert.equal(svelteTextEdit.success, true);
  assert.match(svelteTextEdit.updatedSource!, />Updated Svelte Copy<\/p>/);
  assert.equal(inspectElement({ filePath: sveltePath, sourceText: svelteSource, line: 4, column: 20, tagName: 'span' }).safeToEdit, false);

  // 2. Reversible template adapter install/transform/remove across Vue & Astro.
  const storeRoot = path.join(temp, '.slightnudge/repositories');
  const vueRepo = path.join(storeRoot, 'vue-app');
  const astroRepo = path.join(storeRoot, 'astro-app');
  await fs.mkdir(path.join(vueRepo, 'src'), { recursive: true });
  await fs.mkdir(path.join(astroRepo, 'src/pages'), { recursive: true });
  await fs.symlink(path.join(editorRoot, 'lib'), path.join(temp, 'lib'), process.platform === 'win32' ? 'junction' : 'dir');
  await fs.symlink(path.join(editorRoot, 'node_modules'), path.join(temp, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');

  await seedDeps(vueRepo, { vite: '6.3.0', vue: '3.5.0', tailwindcss: '4.1.18' });
  await fs.writeFile(path.join(vueRepo, 'package.json'), JSON.stringify({ dependencies: { vue: '^3.5', tailwindcss: '^4' }, devDependencies: { vite: '^6' } }));
  const origVueConfig = 'export default { plugins: [] };\n';
  await fs.writeFile(path.join(vueRepo, 'vite.config.mjs'), origVueConfig);
  await fs.writeFile(path.join(vueRepo, 'src/App.vue'), vueSource);

  await seedDeps(astroRepo, { astro: '5.5.0', tailwindcss: '4.1.18' });
  await fs.writeFile(path.join(astroRepo, 'package.json'), JSON.stringify({ dependencies: { astro: '^5', tailwindcss: '^4' } }));
  const origAstroConfig = 'export default { output: "static" };\n';
  await fs.writeFile(path.join(astroRepo, 'astro.config.mjs'), origAstroConfig);
  await fs.writeFile(path.join(astroRepo, 'src/pages/index.astro'), astroSource);

  await fs.writeFile(path.join(temp, '.slightnudge/repositories.json'), JSON.stringify([
    { id: 'vue-app', name: 'vue-app', owner: 'local', url: '', defaultBranch: 'main', localPath: vueRepo, importedAt: new Date().toISOString() },
    { id: 'astro-app', name: 'astro-app', owner: 'local', url: '', defaultBranch: 'main', localPath: astroRepo, importedAt: new Date().toISOString() },
  ]));

  const vueCompat = await inspectProjectCompatibility(vueRepo, ['src/App.vue']);
  const astroCompat = await inspectProjectCompatibility(astroRepo, ['src/pages/index.astro']);
  assert.equal(vueCompat.sourceAdapter, 'vite-template');
  assert.equal(astroCompat.sourceAdapter, 'vite-template');

  process.chdir(temp);
  const { installTemplateSourceAdapter, getTemplateSourceAdapterStatus, removeTemplateSourceAdapter } =
    await import(pathToFileURL(path.join(editorRoot, 'lib/slightnudge/template-source-adapter.ts')).href);

  assert.equal((await installTemplateSourceAdapter('vue-app')).restartRequired, true);
  assert.equal((await getTemplateSourceAdapterStatus('vue-app')).enabled, true);
  const vueCfg = (await import(pathToFileURL(path.join(vueRepo, 'vite.config.mjs')).href)).default;
  const vueDev = await vueCfg({ command: 'serve', mode: 'development' });
  const vuePlugin = vueDev.plugins[0];
  await vuePlugin.configResolved(vueDev);
  const vueBridge = vuePlugin.resolveId('virtual:slightnudge-vite-bridge');
  assert.equal(path.normalize(vueBridge), path.join(vueRepo, '.slightnudge-template-adapter', 'bridge-client.mjs'));
  const markedVue = await vuePlugin.transform(vueSource, path.join(vueRepo, 'src/App.vue'));
  assert.match(markedVue.code, /<h2 data-source-file="src\/App\.vue" data-source-line="6" data-source-column="5"/);
  assert.equal((await removeTemplateSourceAdapter('vue-app')).removed, true);
  assert.equal(await fs.readFile(path.join(vueRepo, 'vite.config.mjs'), 'utf8'), origVueConfig);

  assert.equal((await installTemplateSourceAdapter('astro-app')).restartRequired, true);
  const astroCfg = (await import(pathToFileURL(path.join(astroRepo, 'astro.config.mjs')).href)).default;
  const configureAstro = astroCfg.integrations[0].hooks['astro:config:setup'];
  let astroPlugin: typeof vuePlugin;
  let astroScript = '';
  const astroHooks = {
    updateConfig: (config: { vite: { plugins: [typeof vuePlugin] } }) => { astroPlugin = config.vite.plugins[0]; },
    injectScript: (stage: string, code: string) => { assert.equal(stage, 'page'); astroScript = code; },
  };
  configureAstro({ ...astroHooks, command: 'build' });
  assert.equal(astroScript, '');
  configureAstro({ ...astroHooks, command: 'dev' });
  assert.match(astroScript, /virtual:slightnudge-vite-bridge/);
  await astroPlugin!.configResolved({});
  const markedAstro = await astroPlugin!.transform(astroSource, path.join(astroRepo, 'src/pages/index.astro'), { ssr: true });
  assert.match(markedAstro.code, /<h1 data-source-file="src\/pages\/index\.astro" data-source-line="5" data-source-column="3"/);
  assert.equal((await removeTemplateSourceAdapter('astro-app')).removed, true);
  assert.equal(await fs.readFile(path.join(astroRepo, 'astro.config.mjs'), 'utf8'), origAstroConfig);

  // Vue 3 <script setup> AST prop inspection + updateTemplateComponentProp write-back
  const vueWithProps = `<script setup lang="ts">\ninterface Props {\n  variant?: 'primary' | 'secondary' | 'ghost';\n}\n</script>\n<template>\n  <Badge variant="primary" class="badge">New</Badge>\n</template>\n`;
  const inspectedVueProps = inspectTemplateComponentProps({
    sourceText: vueWithProps,
    filePath: path.join(vueRepo, 'src/App.vue'),
    line: 7,
    column: 3,
  });
  assert.deepEqual(inspectedVueProps.variants, [{ name: 'variant', options: ['primary', 'secondary', 'ghost'], currentValue: 'primary' }]);
  const updatedVueProp = updateTemplateComponentProp({
    filePath: path.join(vueRepo, 'src/App.vue'),
    sourceText: vueWithProps,
    line: 7,
    column: 3,
    property: 'variant',
    value: 'ghost',
  });
  assert.equal(updatedVueProp.success, true);
  if (updatedVueProp.success) {
    assert.match(updatedVueProp.updatedSource, /<Badge variant="ghost" class="badge">New<\/Badge>/);
  }

  console.log('PASS Astro, Vue/Nuxt, and Svelte/SvelteKit template adapters, source markers, and AST-safe mutations');
} finally {
  process.chdir(originalCwd);
  await fs.rm(temp, { recursive: true, force: true });
}
