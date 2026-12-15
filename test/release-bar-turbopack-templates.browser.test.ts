import assert from 'node:assert/strict';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, parse as parsePath, resolve } from 'node:path';
import { chromium, type Browser } from 'playwright';
import { startFidelityServer } from './helpers/fidelity-server';
import { findFreePort } from './helpers/test-server';

const rootNodeModules = resolve('node_modules');
const havenNodeModules = resolve('.slightnudge/repositories/local-haven-saas/node_modules');
const vitePort = await findFreePort(56300);
const turboPort = await findFreePort(56400);
const pagesPort = await findFreePort(56500);

const viteUrl = `http://127.0.0.1:${vitePort}`;
const turboUrl = `http://127.0.0.1:${turboPort}`;
const pagesUrl = `http://127.0.0.1:${pagesPort}`;

let server: Awaited<ReturnType<typeof startFidelityServer>> | undefined;
const childProcs: ChildProcess[] = [];
let browser: Browser | undefined;

function killProc(proc: ChildProcess | undefined) {
  if (!proc?.pid || proc.exitCode !== null || proc.signalCode !== null) return;
  if (process.platform === 'win32') {
    try { execFileSync('taskkill.exe', ['/pid', String(proc.pid), '/T', '/F'], { stdio: 'ignore' }); } catch { proc.kill(); }
  } else {
    proc.kill('SIGTERM');
  }
}

async function waitForBridge(page: import('playwright').Page, originUrl: string, timeout = 90000) {
  await until(
    async () => {
      const f = page.frames().find(item => item.url().startsWith(originUrl));
      if (!f) return false;
      return f.evaluate(() => Boolean((window as any).__slightnudge_bridge_active)).catch(() => false);
    },
    Boolean,
    `Bridge never activated on ${originUrl}`,
    timeout
  );
}

async function until<T>(read: () => Promise<T>, predicate: (value: T) => boolean, message: string, timeout = 90000) {
  const deadline = Date.now() + timeout;
  let last: T;
  do {
    last = await read();
    if (predicate(last)) return last;
    await new Promise(r => setTimeout(r, 250));
  } while (Date.now() < deadline);
  assert.fail(`${message}\nLast value: ${String(last).slice(0, 800)}`);
}

function waitPost(page: import('playwright').Page, fragment: string, timeout = 90000) {
  const response = page.waitForResponse(
    res => res.url().includes(fragment) && res.request().method() === 'POST',
    { timeout }
  );
  void response.catch(() => {});
  return response;
}

try {
  server = await startFidelityServer(false, (workspace) => {
    const reposRoot = join(workspace, '.slightnudge/repositories');
    mkdirSync(reposRoot, { recursive: true });

    // 1. React + Vite WITHOUT Tailwind (for Full Visual Canvas /editor/[repoId] test)
    const reactNoTw = join(reposRoot, 'react-canvas-css');
    mkdirSync(join(reactNoTw, 'src'), { recursive: true });
    symlinkSync(havenNodeModules, join(reactNoTw, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
    writeFileSync(join(reactNoTw, '.gitignore'), 'node_modules\n');
    writeFileSync(join(reactNoTw, 'package.json'), JSON.stringify({
      name: 'react-canvas-css',
      private: true,
      type: 'module',
      dependencies: { react: '^19.2.4', 'react-dom': '^19.2.4' },
      devDependencies: { vite: '^7.3.1' },
    }));
    writeFileSync(join(reactNoTw, 'vite.config.mjs'), 'export default { plugins: [] };\n');
    writeFileSync(join(reactNoTw, 'index.html'), '<!doctype html><html><body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>\n');
    writeFileSync(join(reactNoTw, 'src/Card.module.css'), '.card {\n  padding: 24px;\n  background-color: #ffffff;\n  color: #111827;\n}\n');
    writeFileSync(join(reactNoTw, 'src/Card.tsx'), [
      `import styles from './Card.module.css';`,
      `export function Card() {`,
      `  return <section className={styles.card}>Full Canvas CSS Module Card</section>;`,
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

    // 2. Next.js 16 Turbopack App Router fixture
    const nextTurbo = join(reposRoot, 'next-turbopack');
    mkdirSync(join(nextTurbo, 'app'), { recursive: true });
    symlinkSync(rootNodeModules, join(nextTurbo, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
    writeFileSync(join(nextTurbo, '.gitignore'), 'node_modules\n.next\n');
    writeFileSync(join(nextTurbo, 'package.json'), JSON.stringify({
      name: 'next-turbopack',
      private: true,
      scripts: { dev: 'next dev', build: 'next build' },
      dependencies: { next: '16.4.6', react: '19.3.0', 'react-dom': '19.3.0', tailwindcss: '^4.3.3', '@tailwindcss/postcss': '^4.3.3' },
    }));
    writeFileSync(join(nextTurbo, 'postcss.config.mjs'), 'export default { plugins: { "@tailwindcss/postcss": {} } };\n');
    writeFileSync(join(nextTurbo, 'next.config.mjs'), `export default { turbopack: { root: ${JSON.stringify(parsePath(process.cwd()).root)} } };\n`);
    writeFileSync(join(nextTurbo, 'app/globals.css'), '@import "tailwindcss";\n');
    writeFileSync(join(nextTurbo, 'app/layout.tsx'), [
      `import './globals.css';`,
      `export default function RootLayout({ children }: { children: React.ReactNode }) {`,
      `  return <html lang="en"><body>{children}</body></html>;`,
      `}`,
    ].join('\n'));
    writeFileSync(join(nextTurbo, 'app/page.tsx'), [
      `export default function HomePage() {`,
      `  return <main className="p-8"><h1 className="text-2xl font-bold">Turbopack Release Bar</h1></main>;`,
      `}`,
    ].join('\n'));
    execFileSync('git', ['init'], { cwd: nextTurbo, windowsHide: true });
    execFileSync('git', ['add', '.gitignore', 'package.json', 'postcss.config.mjs', 'next.config.mjs', 'app'], { cwd: nextTurbo, windowsHide: true });

    // 3. Next.js 16 Pages Router fixture
    const nextPages = join(reposRoot, 'next-pages');
    mkdirSync(join(nextPages, 'pages'), { recursive: true });
    mkdirSync(join(nextPages, 'styles'), { recursive: true });
    symlinkSync(rootNodeModules, join(nextPages, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
    writeFileSync(join(nextPages, '.gitignore'), 'node_modules\n.next\n');
    writeFileSync(join(nextPages, 'package.json'), JSON.stringify({
      name: 'next-pages',
      private: true,
      scripts: { dev: 'next dev', build: 'next build' },
      dependencies: { next: '16.4.6', react: '19.3.0', 'react-dom': '19.3.0', tailwindcss: '^4.3.3', '@tailwindcss/postcss': '^4.3.3' },
    }));
    writeFileSync(join(nextPages, 'postcss.config.mjs'), 'export default { plugins: { "@tailwindcss/postcss": {} } };\n');
    writeFileSync(join(nextPages, 'next.config.mjs'), `export default { turbopack: { root: ${JSON.stringify(parsePath(process.cwd()).root)} } };\n`);
    writeFileSync(join(nextPages, 'styles/globals.css'), '@import "tailwindcss";\n');
    writeFileSync(join(nextPages, 'pages/_app.tsx'), [
      `import '../styles/globals.css';`,
      `export default function App({ Component, pageProps }: any) {`,
      `  return <Component {...pageProps} />;`,
      `}`,
    ].join('\n'));
    writeFileSync(join(nextPages, 'pages/index.tsx'), [
      `export default function PagesHome() {`,
      `  return <main className="p-8"><h1 className="text-2xl font-bold">Pages Router Release Bar</h1></main>;`,
      `}`,
    ].join('\n'));
    execFileSync('git', ['init'], { cwd: nextPages, windowsHide: true });
    execFileSync('git', ['add', '.gitignore', 'package.json', 'postcss.config.mjs', 'next.config.mjs', 'styles', 'pages'], { cwd: nextPages, windowsHide: true });

    const indexJsonPath = join(workspace, '.slightnudge/repositories.json');
    const existing = existsSync(indexJsonPath) ? JSON.parse(readFileSync(indexJsonPath, 'utf8')) : [];
    writeFileSync(indexJsonPath, JSON.stringify([
      ...existing,
      { id: 'react-canvas-css', name: 'react-canvas-css', owner: 'local', url: '', defaultBranch: 'main', localPath: reactNoTw, repoRoot: reactNoTw, importedAt: new Date().toISOString() },
      { id: 'next-turbopack', name: 'next-turbopack', owner: 'local', url: '', defaultBranch: 'main', localPath: nextTurbo, repoRoot: nextTurbo, importedAt: new Date().toISOString() },
      { id: 'next-pages', name: 'next-pages', owner: 'local', url: '', defaultBranch: 'main', localPath: nextPages, repoRoot: nextPages, importedAt: new Date().toISOString() },
    ], null, 2));
  }, { warmup: false });

  const reactRoot = join(server.root, '.slightnudge/repositories/react-canvas-css');
  const cardCssFile = join(reactRoot, 'src/Card.module.css');
  const originalCardCss = readFileSync(cardCssFile);

  const turboRoot = join(server.root, '.slightnudge/repositories/next-turbopack');
  const turboPageFile = join(turboRoot, 'app/page.tsx');
  const originalTurboPage = readFileSync(turboPageFile);

  const pagesRoot = join(server.root, '.slightnudge/repositories/next-pages');
  const pagesIndexFile = join(pagesRoot, 'pages/index.tsx');
  const originalPagesIndex = readFileSync(pagesIndexFile);

  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1360, height: 900 } });

  // =========================================================================
  // BAR 1: Full Visual Canvas (/editor/react-canvas-css?view=full) -> CSS Module write-back -> Save -> Reload -> Undo
  // =========================================================================
  await page.goto(`${server.url}/studio/react-canvas-css`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  const viteInstall = waitPost(page, '/adapter');
  await page.getByRole('button', { name: 'Enable source mapping', exact: true }).click({ timeout: 90000 });
  assert.equal((await (await viteInstall).json()).success, true);

  let viteLog = '';
  const viteProc = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(vitePort), '--strictPort'], {
    cwd: reactRoot, env: { ...process.env, NO_COLOR: '1' }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
  });
  childProcs.push(viteProc);
  viteProc.stdout?.on('data', d => { viteLog += String(d); });
  viteProc.stderr?.on('data', d => { viteLog += String(d); });
  await until(async () => viteLog.replace(/\x1b\[[0-9;]*m/g, ''), log => log.includes(viteUrl), 'Vite react-canvas-css failed to start');

  let lastInspect: unknown = null;
  page.on('response', async (res) => {
    if (res.url().includes('/inspect') && res.request().method() === 'POST') {
      try { lastInspect = await res.json(); } catch {}
    }
  });
  await page.goto(`${server.url}/editor/react-canvas-css?view=full&preview=${encodeURIComponent(viteUrl)}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.locator('[data-source-ready=true]').waitFor({ timeout: 90000 });
  await page.locator('[aria-label="Visual editing workspace"][aria-busy=false]').waitFor({ timeout: 90000 });
  const canvasFrame = page.frameLocator('iframe[title="Actual project"]');
  const cardNode = canvasFrame.locator('section').filter({ hasText: 'Full Canvas CSS Module Card' });
  await cardNode.waitFor({ timeout: 60000 });
  const inspectDone = page.waitForResponse(res => res.url().includes('/inspect') && res.request().method() === 'POST', { timeout: 30000 }).catch(() => null);
  await cardNode.click();
  await page.locator('[aria-label="Visual editing workspace"][data-selected-source="src/Card.tsx:3:10:section"][aria-busy=false]').waitFor({ timeout: 30000 });
  await inspectDone;

  // Wait for inspector inspection + capability unlock, open Colors and styles dock, and set Background Fill
  const colorsBtn = page.getByRole('button', { name: 'Colors and styles' });
  await colorsBtn.waitFor({ timeout: 30000 });
  await colorsBtn.click();
  const fillHex = page.getByLabel('Background Fill Hex');
  await fillHex.waitFor({ timeout: 15000 });
  await until(
    async () => {
      const dis = await fillHex.isDisabled();
      if (!dis) return 'ok';
      const tip = await page.getByLabel('colors controls').innerText().catch(() => '');
      const ws = page.locator('[aria-label="Visual editing workspace"]');
      const busy = await ws.getAttribute('aria-busy').catch(() => null);
      const sel = await ws.getAttribute('data-selected-source').catch(() => null);
      const rev = await cardNode.getAttribute('data-slightnudge-revision').catch(() => null);
      return `disabled: busy=${busy} sel=${sel} rev=${rev} inspect=${JSON.stringify(lastInspect)} panel=${tip}`;
    },
    v => v === 'ok',
    'Background Fill Hex remained disabled',
    20000
  );

  const canvasPreviewPost = page.waitForResponse(res => res.url().includes('/api/slightnudge/preview') && res.request().method() === 'POST', { timeout: 30000 });
  await fillHex.fill('#0f172a');
  await fillHex.press('Enter');
  const canvasPreviewJson = await (await canvasPreviewPost).json();
  assert.equal(canvasPreviewJson.success, true, JSON.stringify(canvasPreviewJson));

  const liveBg = await cardNode.evaluate(el => getComputedStyle(el).backgroundColor);
  assert.equal(liveBg, 'rgb(15, 23, 42)');

  const savePost = page.waitForResponse(res => res.url().includes('/api/slightnudge/apply') && res.request().method() === 'POST', { timeout: 30000 });
  await page.getByRole('button', { name: 'Save changes' }).click();
  assert.equal((await (await savePost).json()).success, true);
  assert.match(readFileSync(cardCssFile, 'utf8'), /background-color:\s*#0f172a/i);

  // Reload confirms CSS Module persistence in browser
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 90000 });
  await cardNode.waitFor({ timeout: 60000 });
  const persistedBg = await cardNode.evaluate(el => getComputedStyle(el).backgroundColor);
  assert.equal(persistedBg, 'rgb(15, 23, 42)');

  // Undo restores exact original CSS Module bytes
  const { token } = await (await page.request.get(`${server.url}/api/slightnudge/token`)).json();
  const undoCanvasRes = await page.request.post(`${server.url}/api/slightnudge/undo`, {
    headers: { origin: server.url, 'x-slightnudge-token': token },
    data: { previewId: canvasPreviewJson.id, repositoryId: 'react-canvas-css', sourcePath: 'src/Card.module.css' },
  });
  assert.equal(undoCanvasRes.status(), 200);
  assert.deepEqual(readFileSync(cardCssFile), originalCardCss);
  killProc(viteProc);
  console.log('PASS Bar 1: Full Visual Canvas (/editor/[repoId]) CSS Module edit -> Save -> full reload -> Undo restores exact bytes');

  // =========================================================================
  // BAR 2: Next.js 16 Turbopack App Router -> Click -> Edit -> Save -> Reload -> Undo
  // =========================================================================
  await page.goto(`${server.url}/studio/next-turbopack`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  const turboInstall = waitPost(page, '/adapter');
  await page.getByRole('button', { name: 'Enable source mapping', exact: true }).click({ timeout: 90000 });
  assert.equal((await (await turboInstall).json()).success, true);
  assert.match(readFileSync(join(turboRoot, 'next.config.mjs'), 'utf8'), /turbopack/);

  const nextBin = resolve('node_modules/next/dist/bin/next');
  let turboLog = '';
  const turboProc = spawn(process.execPath, [nextBin, 'dev', '-H', '127.0.0.1', '-p', String(turboPort)], {
    cwd: turboRoot,
    env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1', CI: '1' },
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  childProcs.push(turboProc);
  turboProc.stdout?.on('data', d => { turboLog += String(d); });
  turboProc.stderr?.on('data', d => { turboLog += String(d); });
  await until(async () => turboLog, log => log.includes('Ready in'), 'Next.js Turbopack dev server failed to start', 90000);
  assert.match(turboLog, /Turbopack/i);
  const turboProbe = await fetch(turboUrl);
  const turboProbeText = await turboProbe.text();
  assert.equal(turboProbe.status, 200, `Turbopack GET / returned ${turboProbe.status}:\n${turboProbeText.slice(0, 1200)}\nLOG:\n${turboLog}`);

  await page.getByLabel('Local preview URL').fill(turboUrl);
  const checkTurboPost = page.waitForResponse(res => res.url().includes('/preview-check') && res.request().method() === 'POST', { timeout: 60000 });
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  const checkTurboRes = await checkTurboPost;
  assert.equal(checkTurboRes.status(), 200, await checkTurboRes.text());
  const turboFrame = page.frameLocator('iframe[title*="local preview"]');
  try {
    await turboFrame.locator('h1').filter({ hasText: 'Turbopack Release Bar' }).waitFor({ timeout: 60000 });
  } catch (err) {
    const bodyText = await turboFrame.locator('body').innerText().catch(() => '');
    throw new Error(`Turbopack frame failed: body=${JSON.stringify(bodyText)}\nturboLog=${turboLog}`, { cause: err });
  }
  await waitForBridge(page, turboUrl);
  await turboFrame.locator('h1').filter({ hasText: 'Turbopack Release Bar' }).click();
  await page.getByText('app/page.tsx:2:32', { exact: true }).waitFor({ timeout: 30000 });

  await page.locator('#sn-imported-text').fill('Saved With Turbopack');
  const turboPreviewPost = page.waitForResponse(res => res.url().includes('/api/slightnudge/preview') && res.request().method() === 'POST', { timeout: 30000 });
  await page.getByRole('button', { name: 'Preview text change', exact: true }).click();
  assert.equal((await (await turboPreviewPost).json()).success, true);

  const applyTurboPost = page.waitForResponse(res => res.url().includes('/api/slightnudge/apply') && res.request().method() === 'POST', { timeout: 30000 });
  await page.getByRole('button', { name: 'Apply to code' }).click();
  assert.equal((await (await applyTurboPost).json()).success, true);
  assert.match(readFileSync(turboPageFile, 'utf8'), /Saved With Turbopack/);

  await page.reload({ waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.getByLabel('Local preview URL').fill(turboUrl);
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await turboFrame.locator('h1').filter({ hasText: 'Saved With Turbopack' }).waitFor({ timeout: 60000 });
  await waitForBridge(page, turboUrl);

  await turboFrame.locator('h1').filter({ hasText: 'Saved With Turbopack' }).click();
  await page.getByText('app/page.tsx:2:32', { exact: true }).waitFor({ timeout: 30000 });
  await page.getByRole('button', { name: 'Undo last change', exact: true }).click();
  await page.getByText(/last accepted visual edit was undone/i).waitFor({ timeout: 30000 });
  assert.deepEqual(readFileSync(turboPageFile), originalTurboPage);
  killProc(turboProc);
  console.log('PASS Bar 2: Next.js 16 Turbopack App Router -> click -> edit -> Save -> full reload -> Undo restores exact bytes');

  // =========================================================================
  // BAR 3: Next.js 16 Pages Router -> Click -> Edit -> Save -> Reload -> Undo
  // =========================================================================
  await page.goto(`${server.url}/studio/next-pages`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  const pagesInstall = waitPost(page, '/adapter');
  await page.getByRole('button', { name: 'Enable source mapping', exact: true }).click({ timeout: 90000 });
  assert.equal((await (await pagesInstall).json()).success, true);

  let pagesLog = '';
  const pagesProc = spawn(process.execPath, [nextBin, 'dev', '-H', '127.0.0.1', '-p', String(pagesPort)], {
    cwd: pagesRoot,
    env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1', CI: '1' },
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  childProcs.push(pagesProc);
  pagesProc.stdout?.on('data', d => { pagesLog += String(d); });
  pagesProc.stderr?.on('data', d => { pagesLog += String(d); });
  await until(async () => pagesLog, log => log.includes('Ready in'), 'Next.js Pages Router dev server failed to start', 90000);

  await page.getByLabel('Local preview URL').fill(pagesUrl);
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  const pagesFrame = page.frameLocator('iframe[title*="local preview"]');
  await pagesFrame.locator('h1').filter({ hasText: 'Pages Router Release Bar' }).waitFor({ timeout: 90000 });
  await waitForBridge(page, pagesUrl);
  await pagesFrame.locator('h1').filter({ hasText: 'Pages Router Release Bar' }).click();
  await page.getByText('pages/index.tsx:2:32', { exact: true }).waitFor({ timeout: 30000 });

  await page.locator('#sn-imported-text').fill('Saved Pages Router Title');
  const pagesPreviewPost = page.waitForResponse(res => res.url().includes('/api/slightnudge/preview') && res.request().method() === 'POST', { timeout: 30000 });
  await page.getByRole('button', { name: 'Preview text change', exact: true }).click();
  assert.equal((await (await pagesPreviewPost).json()).success, true);

  const applyPagesPost = page.waitForResponse(res => res.url().includes('/api/slightnudge/apply') && res.request().method() === 'POST', { timeout: 30000 });
  await page.getByRole('button', { name: 'Apply to code' }).click();
  assert.equal((await (await applyPagesPost).json()).success, true);
  assert.match(readFileSync(pagesIndexFile, 'utf8'), /Saved Pages Router Title/);

  await page.reload({ waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.getByLabel('Local preview URL').fill(pagesUrl);
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await pagesFrame.locator('h1').filter({ hasText: 'Saved Pages Router Title' }).waitFor({ timeout: 60000 });
  await waitForBridge(page, pagesUrl);

  await pagesFrame.locator('h1').filter({ hasText: 'Saved Pages Router Title' }).click();
  await page.getByText('pages/index.tsx:2:32', { exact: true }).waitFor({ timeout: 30000 });
  await page.getByRole('button', { name: 'Undo last change', exact: true }).click();
  await page.getByText(/last accepted visual edit was undone/i).waitFor({ timeout: 30000 });
  assert.deepEqual(readFileSync(pagesIndexFile), originalPagesIndex);
  killProc(pagesProc);
  console.log('PASS Bar 3: Next.js 16 Pages Router -> click -> edit -> Save -> full reload -> Undo restores exact bytes');
} finally {
  await browser?.close();
  for (const proc of childProcs) killProc(proc);
  await server?.close();
}
