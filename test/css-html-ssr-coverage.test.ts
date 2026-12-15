import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { inspectElement, updateStaticInlineStyle, updateStaticJsxText } from '../lib/slightnudge/ast-nudger';
import { resolveCandidateStylesheets, updateStylesheetDeclaration } from '../lib/slightnudge/css-stylesheet-edit';
import { startStaticHtmlPreviewServer } from '../lib/slightnudge/static-html-preview';
import { inspectTemplateComponentProps } from '../lib/slightnudge/template-source';

const editorRoot = process.cwd();
const originalCwd = process.cwd();
const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'sn-css-html-ssr-'));

async function seedDeps(dir: string, deps: Record<string, string>) {
  for (const [name, version] of Object.entries(deps)) {
    const modDir = path.join(dir, 'node_modules', ...name.split('/'));
    await fs.mkdir(modDir, { recursive: true });
    await fs.writeFile(path.join(modDir, 'package.json'), JSON.stringify({ name, version }));
  }
}

try {
  await fs.symlink(path.join(editorRoot, 'lib'), path.join(temp, 'lib'), process.platform === 'win32' ? 'junction' : 'dir');
  await fs.symlink(path.join(editorRoot, 'node_modules'), path.join(temp, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
  const reposDir = path.join(temp, '.slightnudge/repositories');

  // 1. React without Tailwind: Vite adapter install succeeds + CSS Module safe write-back
  const reactCssRepo = path.join(reposDir, 'react-css');
  await fs.mkdir(path.join(reactCssRepo, 'src'), { recursive: true });
  await seedDeps(reactCssRepo, { vite: '7.3.1', react: '19.2.4', 'react-dom': '19.2.4' });
  await fs.writeFile(path.join(reactCssRepo, 'package.json'), JSON.stringify({
    dependencies: { react: '^19.2.4', 'react-dom': '^19.2.4' },
    devDependencies: { vite: '^7.3.1' },
  }));
  await fs.writeFile(path.join(reactCssRepo, 'vite.config.mjs'), 'export default { plugins: [] };\n');
  const cardCssPath = path.join(reactCssRepo, 'src/Card.module.css');
  await fs.writeFile(cardCssPath, '.card {\n  padding: 16px;\n  background-color: #ffffff;\n}\n.card:hover {\n  opacity: 0.9;\n}\n.guarded {\n  color: var(--brand);\n}\n');
  const cardTsxPath = path.join(reactCssRepo, 'src/Card.tsx');
  const cardTsxSource = `import styles from './Card.module.css';\nexport function Card() { return <section className={styles.card}>CSS Module Card</section>; }\n`;
  await fs.writeFile(cardTsxPath, cardTsxSource);

  const candidates = resolveCandidateStylesheets(reactCssRepo, cardTsxPath, cardTsxSource);
  assert.deepEqual(candidates, [await fs.realpath(cardCssPath)]);
  const updatedRule = updateStylesheetDeclaration({
    projectRoot: reactCssRepo,
    stylesheetPath: cardCssPath,
    selector: '.card',
    property: 'padding',
    value: '24px',
  });
  assert.equal(updatedRule.success, true);
  assert.match(updatedRule.after!, /padding:\s*24px/);
  assert.match(updatedRule.after!, /\.card:hover/);
  const varProtected = updateStylesheetDeclaration({
    projectRoot: reactCssRepo,
    stylesheetPath: cardCssPath,
    selector: '.guarded',
    property: 'textColor',
    value: '#000000',
  });
  assert.equal(varProtected.success, false);

  // 2. Plain HTML + CSS: static markers server, text + inline style + CSS write-back
  const htmlRepo = path.join(reposDir, 'static-site');
  await fs.mkdir(htmlRepo, { recursive: true });
  const indexHtmlPath = path.join(htmlRepo, 'index.html');
  const indexHtml = `<!doctype html>\n<html>\n<head><link rel="stylesheet" href="./styles.css"></head>\n<body>\n  <main class="hero-card">\n    <h1 id="title" class="hero-title">Static HTML Heading</h1>\n  </main>\n</body>\n</html>\n`;
  const stylesCssPath = path.join(htmlRepo, 'styles.css');
  await fs.writeFile(indexHtmlPath, indexHtml);
  await fs.writeFile(stylesCssPath, `.hero-card {\n  padding: 20px;\n  background-color: #ffffff;\n}\n`);

  const h1 = inspectElement({ filePath: indexHtmlPath, sourceText: indexHtml, line: 6, column: 5, tagName: 'h1' });
  assert.equal(h1.safeToEdit, true);
  assert.equal(h1.inlineStyleEditable, true);
  const htmlTextUpdate = updateStaticJsxText({ filePath: indexHtmlPath, sourceText: indexHtml, line: 6, column: 5, value: 'Edited Static Heading', dryRun: true });
  assert.equal(htmlTextUpdate.success, true);
  assert.match(htmlTextUpdate.updatedSource!, />Edited Static Heading<\/h1>/);
  const htmlInlineUpdate = updateStaticInlineStyle({ filePath: indexHtmlPath, sourceText: indexHtml, line: 6, column: 5, property: 'textColor', value: '#176b55', dryRun: true });
  assert.equal(htmlInlineUpdate.success, true);
  assert.match(htmlInlineUpdate.updatedSource!, /style="color: #176b55"/);

  const staticServer = await startStaticHtmlPreviewServer(htmlRepo, 0, 'static-site');
  try {
    const htmlRes = await fetch(`${staticServer.url}/`);
    assert.equal(htmlRes.status, 200);
    const body = await htmlRes.text();
    assert.match(body, /data-source-file="index\.html"/);
    assert.match(body, /__slightnudge-static-bridge\.mjs/);
    assert.equal((await fetch(`${staticServer.url}/.git/config`)).status, 403);
    assert.equal((await fetch(`${staticServer.url}/missing.html`)).status, 404);
  } finally {
    await staticServer.close();
  }

  // 3. Astro interactive island (JSX + Astro in same adapter) + Vue/Svelte union props
  const astroRepo = path.join(reposDir, 'astro-islands');
  await fs.mkdir(path.join(astroRepo, 'src/components'), { recursive: true });
  await fs.mkdir(path.join(astroRepo, 'src/pages'), { recursive: true });
  await seedDeps(astroRepo, { astro: '5.5.0', react: '19.2.4', 'react-dom': '19.2.4', tailwindcss: '4.1.18' });
  await fs.writeFile(path.join(astroRepo, 'package.json'), JSON.stringify({ dependencies: { astro: '^5', react: '^19', 'react-dom': '^19', tailwindcss: '^4' } }));
  await fs.writeFile(path.join(astroRepo, 'astro.config.mjs'), 'export default {};\n');
  const counterTsx = `export default function Counter() { return <button className="px-4 py-2">Count</button>; }\n`;
  await fs.writeFile(path.join(astroRepo, 'src/components/Counter.tsx'), counterTsx);
  const astroIslandPage = `---\nimport Counter from '../components/Counter.tsx';\n---\n<main class="p-8">\n  <Counter client:load />\n</main>\n`;
  await fs.writeFile(path.join(astroRepo, 'src/pages/index.astro'), astroIslandPage);

  const islandMeta = inspectTemplateComponentProps({ sourceText: astroIslandPage, filePath: path.join(astroRepo, 'src/pages/index.astro'), line: 5, column: 3 });
  assert.equal(islandMeta.islandDirective, 'client:load');

  const vueSfc = `<script setup lang="ts">\ndefineProps<{ variant?: 'primary' | 'secondary' | 'ghost' }>();\n</script>\n<template>\n  <button class="px-3">Click</button>\n</template>\n`;
  const vueProps = inspectTemplateComponentProps({ sourceText: vueSfc, filePath: 'Btn.vue', line: 5, column: 3 });
  assert.deepEqual(vueProps.variants, [{ name: 'variant', options: ['primary', 'secondary', 'ghost'] }]);

  // 4. SSR templates (EJS, Blade, WordPress PHP, Handlebars, Django/Nunjucks)
  const ejsSource = `<div class="banner">\n  <h1>Static EJS Header</h1>\n  <p>User: <%= user.name %></p>\n  <% items.forEach(item => { %><span class="row"><%= item %></span><% }); %>\n</div>`;
  assert.equal(inspectElement({ filePath: 'home.ejs', sourceText: ejsSource, line: 2, column: 3, tagName: 'h1' }).textEditable, true);
  assert.equal(inspectElement({ filePath: 'home.ejs', sourceText: ejsSource, line: 3, column: 3, tagName: 'p' }).textEditable, false);
  assert.equal(inspectElement({ filePath: 'home.ejs', sourceText: ejsSource, line: 4, column: 32, tagName: 'span' }).safeToEdit, false);

  const bladeSource = `<section class="card">\n  <h2>Static Blade Title</h2>\n  @foreach($posts as $post)\n    <p class="post">{{ $post->title }}</p>\n  @endforeach\n</section>`;
  assert.equal(inspectElement({ filePath: 'home.blade.php', sourceText: bladeSource, line: 2, column: 3, tagName: 'h2' }).textEditable, true);
  assert.equal(inspectElement({ filePath: 'home.blade.php', sourceText: bladeSource, line: 4, column: 5, tagName: 'p' }).safeToEdit, false);

  await fs.writeFile(path.join(temp, '.slightnudge/repositories.json'), JSON.stringify([
    { id: 'react-css', name: 'react-css', owner: 'local', url: '', defaultBranch: 'main', localPath: reactCssRepo, importedAt: new Date().toISOString() },
    { id: 'astro-islands', name: 'astro-islands', owner: 'local', url: '', defaultBranch: 'main', localPath: astroRepo, importedAt: new Date().toISOString() },
  ]));

  process.chdir(temp);
  const { installViteSourceAdapter, removeViteSourceAdapter } = await import(pathToFileURL(path.join(editorRoot, 'lib/slightnudge/vite-source-adapter.ts')).href);
  const { installTemplateSourceAdapter, removeTemplateSourceAdapter } = await import(pathToFileURL(path.join(editorRoot, 'lib/slightnudge/template-source-adapter.ts')).href);

  assert.equal((await installViteSourceAdapter('react-css')).restartRequired, true);
  assert.equal((await removeViteSourceAdapter('react-css')).removed, true);

  assert.equal((await installTemplateSourceAdapter('astro-islands')).restartRequired, true);
  const astroCfg = (await import(pathToFileURL(path.join(astroRepo, 'astro.config.mjs')).href)).default;
  const sourcePreview = astroCfg.integrations.find((integration: { name: string }) => integration.name === 'slightnudge-source-preview');
  assert.ok(sourcePreview);
  let plugin: any;
  await sourcePreview.hooks['astro:config:setup']({ command: 'dev', updateConfig(config: any) { plugin = config.vite.plugins[0]; }, injectScript() {} });
  assert.ok(plugin);
  await plugin.configResolved({});
  const markedTsx = await plugin.transform(counterTsx, path.join(astroRepo, 'src/components/Counter.tsx'));
  assert.match(markedTsx.code, /data-source-file="src\/components\/Counter\.tsx"/);
  assert.equal((await removeTemplateSourceAdapter('astro-islands')).removed, true);

  console.log('PASS React-without-Tailwind CSS Module write-back, Plain HTML+CSS static server, Astro JSX islands, Vue props, and SSR templates (EJS/Blade)');
} finally {
  process.chdir(originalCwd);
  await fs.rm(temp, { recursive: true, force: true }).catch(() => undefined);
}
