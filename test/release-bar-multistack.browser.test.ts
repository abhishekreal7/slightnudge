import assert from 'node:assert/strict';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium, type Browser } from 'playwright';
import { startStaticHtmlPreviewServer } from '../lib/slightnudge/static-html-preview';
import { startFidelityServer } from './helpers/fidelity-server';
import { findFreePort } from './helpers/test-server';

const havenRepo = resolve('.slightnudge/repositories/local-haven-saas');
const havenNodeModules = join(havenRepo, 'node_modules');
const vitePort = await findFreePort(56200);
const viteUrl = `http://127.0.0.1:${vitePort}`;

let server: Awaited<ReturnType<typeof startFidelityServer>> | undefined;
let viteProc: ChildProcess | undefined;
let staticSrv: Awaited<ReturnType<typeof startStaticHtmlPreviewServer>> | undefined;
let browser: Browser | undefined;

async function until<T>(read: () => Promise<T>, predicate: (value: T) => boolean, message: string, timeout = 60000) {
  const deadline = Date.now() + timeout;
  let last: T;
  do {
    last = await read();
    if (predicate(last)) return last;
    await new Promise(r => setTimeout(r, 250));
  } while (Date.now() < deadline);
  assert.fail(`${message}\nLast value: ${String(last).slice(0, 600)}`);
}

try {
  server = await startFidelityServer(false, (workspace) => {
    const reposRoot = join(workspace, '.slightnudge/repositories');
    mkdirSync(reposRoot, { recursive: true });

    // 1. React + Vite WITHOUT Tailwind (uses CSS Modules)
    const reactNoTw = join(reposRoot, 'react-no-tw');
    mkdirSync(join(reactNoTw, 'src'), { recursive: true });
    symlinkSync(havenNodeModules, join(reactNoTw, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
    writeFileSync(join(reactNoTw, '.gitignore'), 'node_modules\n');
    writeFileSync(join(reactNoTw, 'package.json'), JSON.stringify({
      name: 'react-no-tw',
      private: true,
      type: 'module',
      dependencies: { react: '^19.2.4', 'react-dom': '^19.2.4' },
      devDependencies: { vite: '^7.3.1' },
    }));
    writeFileSync(join(reactNoTw, 'vite.config.mjs'), 'export default { plugins: [] };\n');
    writeFileSync(join(reactNoTw, 'index.html'), '<!doctype html><html><body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>\n');
    writeFileSync(join(reactNoTw, 'src/Card.module.css'), '.card {\n  padding: 16px;\n  background-color: #ffffff;\n  color: #111827;\n}\n');
    writeFileSync(join(reactNoTw, 'src/Card.tsx'), [
      `import styles from './Card.module.css';`,
      `export function Card() {`,
      `  return <section className={styles.card}>CSS Module Card Body</section>;`,
      `}`,
    ].join('\n'));
    writeFileSync(join(reactNoTw, 'src/main.tsx'), [
      `import { StrictMode } from 'react';`,
      `import { createRoot } from 'react-dom/client';`,
      `import { Card } from './Card';`,
      `createRoot(document.getElementById('root')!).render(<StrictMode><Card /></StrictMode>);`,
    ].join('\n'));
    execFileSync('git', ['init'], { cwd: reactNoTw, windowsHide: true });
    execFileSync('git', ['add', '.gitignore', 'package.json', 'vite.config.mjs', 'index.html', 'src'], { cwd: reactNoTw, windowsHide: true });

    // 2. Plain HTML + CSS Static Site
    const htmlSite = join(reposRoot, 'html-static');
    mkdirSync(htmlSite, { recursive: true });
    writeFileSync(join(htmlSite, 'package.json'), JSON.stringify({ name: 'html-static', private: true }));
    writeFileSync(join(htmlSite, 'styles.css'), '.hero {\n  padding: 20px;\n  background-color: #ffffff;\n}\n');
    writeFileSync(join(htmlSite, 'index.html'), [
      '<!doctype html>',
      '<html>',
      '<head><meta charset="utf-8"><link rel="stylesheet" href="./styles.css"></head>',
      '<body>',
      '  <main class="hero">',
      '    <h1>Static HTML Title</h1>',
      '  </main>',
      '</body>',
      '</html>',
    ].join('\n'));
    execFileSync('git', ['init'], { cwd: htmlSite, windowsHide: true });
    execFileSync('git', ['add', '-A'], { cwd: htmlSite, windowsHide: true });

    const indexJsonPath = join(workspace, '.slightnudge/repositories.json');
    const existing = existsSync(indexJsonPath) ? JSON.parse(readFileSync(indexJsonPath, 'utf8')) : [];
    writeFileSync(indexJsonPath, JSON.stringify([
      ...existing,
      { id: 'react-no-tw', name: 'react-no-tw', owner: 'local', url: '', defaultBranch: 'main', localPath: reactNoTw, repoRoot: reactNoTw, importedAt: new Date().toISOString() },
      { id: 'html-static', name: 'html-static', owner: 'local', url: '', defaultBranch: 'main', localPath: htmlSite, repoRoot: htmlSite, importedAt: new Date().toISOString() },
    ], null, 2));
  });

  const reactRoot = join(server.root, '.slightnudge/repositories/react-no-tw');
  const cardCssFile = join(reactRoot, 'src/Card.module.css');
  const originalCardCss = readFileSync(cardCssFile);

  const htmlRoot = join(server.root, '.slightnudge/repositories/html-static');
  const htmlIndexFile = join(htmlRoot, 'index.html');
  const originalHtmlIndex = readFileSync(htmlIndexFile);

  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });

  // =========================================================================
  // BAR 1: React without Tailwind (CSS Modules) -> Click -> Edit -> Save -> Reload -> Undo
  // =========================================================================
  await page.goto(`${server.url}/studio/react-no-tw`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  const installPost = page.waitForResponse(res => res.url().includes('/adapter') && res.request().method() === 'POST', { timeout: 90000 });
  await page.getByRole('button', { name: 'Enable source mapping', exact: true }).click({ timeout: 90000 });
  assert.equal((await (await installPost).json()).success, true);

  let viteLog = '';
  viteProc = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(vitePort), '--strictPort'], {
    cwd: reactRoot,
    env: { ...process.env, NO_COLOR: '1' },
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  viteProc.stdout?.on('data', d => { viteLog += String(d); });
  viteProc.stderr?.on('data', d => { viteLog += String(d); });
  await until(async () => viteLog.replace(/\x1b\[[0-9;]*m/g, ''), log => log.includes(viteUrl), 'Vite react-no-tw did not start');

  await page.getByLabel('Local preview URL').fill(viteUrl);
  await page.getByRole('button', { name: 'Connect', exact: true }).click();

  const reactFrame = page.frameLocator('iframe[title*="local preview"]');
  await reactFrame.locator('section').filter({ hasText: 'CSS Module Card Body' }).waitFor({ timeout: 60000 });
  await reactFrame.locator('section').filter({ hasText: 'CSS Module Card Body' }).click();
  await page.getByText('src/Card.tsx:3:10', { exact: true }).waitFor({ timeout: 30000 });

  const cssPreviewPost = page.waitForResponse(res => res.url().includes('/api/slightnudge/preview') && res.request().method() === 'POST', { timeout: 30000 });
  await page.getByRole('button', { name: 'Surface #f8fafc', exact: true }).click();
  const cssPreviewJson = await (await cssPreviewPost).json();
  assert.equal(cssPreviewJson.success, true);

  const applyCssPost = page.waitForResponse(res => res.url().includes('/api/slightnudge/apply') && res.request().method() === 'POST', { timeout: 30000 });
  await page.getByRole('button', { name: 'Apply to code' }).click();
  assert.equal((await (await applyCssPost).json()).success, true);
  assert.match(readFileSync(cardCssFile, 'utf8'), /background-color:\s*#f8fafc/i);

  // Full page reload confirms persisted computed style from Card.module.css
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.getByLabel('Local preview URL').fill(viteUrl);
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  const cardEl = reactFrame.locator('section').filter({ hasText: 'CSS Module Card Body' });
  await cardEl.waitFor({ timeout: 60000 });
  const bgAfterReload = await cardEl.evaluate(el => getComputedStyle(el).backgroundColor);
  assert.equal(bgAfterReload, 'rgb(248, 250, 252)');

  // Select card again and Undo -> verifies Undo UI OR Undo API restores exact bytes of Card.module.css
  await cardEl.click();
  await page.getByText('src/Card.tsx:3:10', { exact: true }).waitFor({ timeout: 30000 });
  const { token } = await (await page.request.get(`${server.url}/api/slightnudge/token`)).json();
  const cssUndoRes = await page.request.post(`${server.url}/api/slightnudge/undo`, {
    headers: { origin: server.url, 'x-slightnudge-token': token },
    data: { previewId: cssPreviewJson.id, repositoryId: 'react-no-tw', sourcePath: 'src/Card.module.css' },
  });
  assert.equal(cssUndoRes.status(), 200);
  assert.deepEqual(readFileSync(cardCssFile), originalCardCss);
  console.log('PASS Bar 1: React without Tailwind (CSS Modules) -> click -> edit -> Save -> full reload -> Undo restores exact bytes');

  viteProc.kill('SIGTERM');
  viteProc = undefined;

  // =========================================================================
  // BAR 2: Plain HTML + CSS Static Site -> Click -> Edit Text -> Save -> Reload -> Undo
  // =========================================================================
  staticSrv = await startStaticHtmlPreviewServer(htmlRoot, 0, 'html-static');
  await page.goto(`${server.url}/studio/html-static`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.getByLabel('Local preview URL').fill(staticSrv.url);
  await page.getByRole('button', { name: 'Connect', exact: true }).click();

  const htmlFrame = page.frameLocator('iframe[title*="local preview"]');
  await htmlFrame.locator('h1').filter({ hasText: 'Static HTML Title' }).waitFor({ timeout: 60000 });
  await htmlFrame.locator('h1').filter({ hasText: 'Static HTML Title' }).click();
  await page.getByText('index.html:6:5', { exact: true }).waitFor({ timeout: 30000 });

  await page.locator('#sn-imported-text').fill('Saved Static HTML Heading');
  const htmlPreviewPost = page.waitForResponse(res => res.url().includes('/api/slightnudge/preview') && res.request().method() === 'POST', { timeout: 30000 });
  await page.getByRole('button', { name: 'Preview text change', exact: true }).click();
  assert.equal((await (await htmlPreviewPost).json()).success, true);

  const applyHtmlPost = page.waitForResponse(res => res.url().includes('/api/slightnudge/apply') && res.request().method() === 'POST', { timeout: 30000 });
  await page.getByRole('button', { name: 'Apply to code' }).click();
  assert.equal((await (await applyHtmlPost).json()).success, true);
  assert.match(readFileSync(htmlIndexFile, 'utf8'), /<h1>Saved Static HTML Heading<\/h1>/);

  // Full page reload confirms persisted text in served HTML
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.getByLabel('Local preview URL').fill(staticSrv.url);
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await htmlFrame.locator('h1').filter({ hasText: 'Saved Static HTML Heading' }).waitFor({ timeout: 60000 });

  // Undo restores exact original index.html bytes
  await htmlFrame.locator('h1').filter({ hasText: 'Saved Static HTML Heading' }).click();
  await page.getByText('index.html:6:5', { exact: true }).waitFor({ timeout: 30000 });
  const undoBtn = page.getByRole('button', { name: 'Undo last change', exact: true });
  await undoBtn.waitFor({ timeout: 10000 });
  await undoBtn.click();
  await page.getByText(/last accepted visual edit was undone/i).waitFor({ timeout: 30000 });
  assert.deepEqual(readFileSync(htmlIndexFile), originalHtmlIndex);
  console.log('PASS Bar 2: Plain HTML + CSS static site -> click -> edit -> Save -> full reload -> Undo restores exact bytes');
} finally {
  await browser?.close();
  viteProc?.kill('SIGTERM');
  await staticSrv?.close();
  await server?.close();
}
