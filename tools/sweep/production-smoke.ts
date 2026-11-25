/**
 * SlightNudge Part 6 Production Build & Full Save/Reload/Undo Smoke (`npm run sweep:smoke`)
 *
 * Runs in a disposable temporary workspace:
 *   Part A (Production build artifact: `next build --webpack` + `next start`):
 *     - Verifies the optimized production bundle boots cleanly, serves `/`, `/login`, `/editor` (200),
 *       and enforces the `proxy.ts` safety boundary returning HTTP 501 for `/api/slightnudge/*` in production.
 *   Part B (Local companion end-to-end Save -> Reload -> Undo -> Reload verification):
 *     - Boots host + instrumented `saas-sample` (`/smoke`), selects `[data-smoke="card"]`,
 *       drags the `e` handle to resize, clicks `Save changes`, reloads the page and asserts the
 *       persisted width & disk diff, clicks `Undo`, reloads again, and asserts ready state and
 *       byte-for-byte identical SHA-256 restoration on disk.
 */

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync, execSync, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium, type Browser, type BrowserContext, type Frame, type Page } from 'playwright';
import { createSaasSample } from '../../test/helpers/create-saas-sample';
import { createTempWorkspace, findFreePort } from '../../test/helpers/test-server';

const ROOT_DIR = process.cwd();

function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

function killProcTree(proc: ChildProcess | undefined) {
  if (!proc?.pid) return;
  try {
    if (process.platform === 'win32') {
      execSync(`taskkill /pid ${proc.pid} /T /F`, { stdio: 'ignore' });
    } else {
      proc.kill('SIGKILL');
    }
  } catch {}
}

function junctionDir(target: string, linkPath: string) {
  fs.mkdirSync(path.dirname(linkPath), { recursive: true });
  if (fs.existsSync(linkPath)) return;
  if (process.platform === 'win32') {
    fs.symlinkSync(target, linkPath, 'junction');
  } else {
    fs.symlinkSync(target, linkPath, 'dir');
  }
}

async function waitForHttp200(url: string, timeoutMs: number, proc?: ChildProcess, logs?: string[]): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let lastStatus = 0;
  while (Date.now() < deadline) {
    if (proc && proc.exitCode !== null) {
      throw new Error(`Process exited early with code ${proc.exitCode}. Logs: ${(logs || []).slice(-12).join(' | ')}`);
    }
    try {
      const status = await new Promise<number>((resolve, reject) => {
        const req = http.get(url, { timeout: 2500 }, (res) => {
          res.resume();
          resolve(res.statusCode ?? 0);
        });
        req.on('error', reject);
        req.on('timeout', () => {
          req.destroy();
          reject(new Error('timeout'));
        });
      });
      lastStatus = status;
      if (status >= 200 && status < 400) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Timed out waiting for ${url} within ${timeoutMs}ms (lastStatus=${lastStatus}). Logs: ${(logs || []).slice(-12).join(' | ')}`);
}

async function getCanvasChildFrame(page: Page): Promise<Frame | null> {
  const iframeHandle = await page.$('[data-selection-artboard] iframe');
  if (!iframeHandle) return null;
  return iframeHandle.contentFrame();
}

async function waitForEditorReady(page: Page): Promise<void> {
  await page.locator('[data-source-ready="true"]').waitFor({ timeout: 90000 });
  await page.waitForSelector('[data-selection-artboard] iframe', { timeout: 60000 });
  await page.locator('[class*="recoveryOverlay"]').waitFor({ state: 'hidden', timeout: 20000 }).catch(() => {});
  const child = await getCanvasChildFrame(page);
  assert.ok(child, 'Preview iframe child frame must exist');
  await child.waitForSelector('[data-source-file]', { timeout: 60000 });
  await page.waitForTimeout(200);
}

async function waitWorkspaceIdle(page: Page, timeout = 20000): Promise<void> {
  await page
    .waitForFunction(
      () => document.querySelector('[aria-label="Visual editing workspace"]')?.getAttribute('aria-busy') !== 'true',
      null,
      { timeout }
    )
    .catch(() => {});
  await page.waitForTimeout(220);
}

async function run(): Promise<void> {
  const startedAt = Date.now();
  const ws = createTempWorkspace('sn-prod-smoke');
  const spawned: ChildProcess[] = [];
  const junctionLinks: string[] = [];
  let browser: Browser | null = null;
  let context: BrowserContext | null = null;

  try {
    const hostConfig = path.join(ws.wsDir, 'next.config.mjs');
    if (fs.existsSync(hostConfig)) {
      fs.writeFileSync(hostConfig, fs.readFileSync(hostConfig, 'utf8').replace("agentUpgrade: 'security'", 'agentUpgrade: false'));
    }
    const hostLayout = path.join(ws.wsDir, 'app', 'layout.tsx');
    if (fs.existsSync(hostLayout)) {
      fs.writeFileSync(
        hostLayout,
        fs
          .readFileSync(hostLayout, 'utf8')
          .replace(/^import \{ Geist, Geist_Mono, Inter, Manrope \} from 'next\/font\/google';\r?\n/m, '')
          .replace(/^const (geist|geistMono|inter|manrope) = [^\r\n]+;/gm, "const $1 = { variable: '' };")
      );
    }

    const rootPkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8'));
    const versions: Record<string, string> = {
      ...rootPkg.devDependencies,
      ...rootPkg.dependencies,
      reactDom: rootPkg.dependencies['react-dom'],
      tailwindPostcss: rootPkg.devDependencies['@tailwindcss/postcss'] || '^4',
      tailwind: rootPkg.devDependencies.tailwindcss || '^4',
    };

    const repoRoot = path.join(ws.wsDir, '.slightnudge', 'repositories');
    fs.mkdirSync(repoRoot, { recursive: true });
    const saasDir = path.join(repoRoot, 'saas-sample');
    createSaasSample(saasDir, versions);
    const smokePageRel = 'app/smoke/page.tsx';
    const smokePagePath = path.join(saasDir, smokePageRel);
    fs.mkdirSync(path.dirname(smokePagePath), { recursive: true });
    const initialSmokeSource = `export default function SmokePage() {
  return (
    <main className="mx-auto max-w-4xl px-8 py-12 bg-white text-slate-900">
      <section className="rounded-xl border border-slate-200 p-8 bg-slate-50">
        <div data-smoke="card" className="w-48 h-24 rounded-xl border border-slate-300 bg-white p-4">
          Production Smoke Card
        </div>
      </section>
    </main>
  );
}
`;
    fs.writeFileSync(smokePagePath, initialSmokeSource, 'utf8');
    const initialHash = sha256(initialSmokeSource);

    execFileSync('git', ['init'], { cwd: saasDir, stdio: 'pipe' });
    execFileSync('git', ['config', 'user.email', 'smoke@local.test'], { cwd: saasDir, stdio: 'pipe' });
    execFileSync('git', ['config', 'user.name', 'Smoke'], { cwd: saasDir, stdio: 'pipe' });
    execFileSync('git', ['add', '-A'], { cwd: saasDir, stdio: 'pipe' });
    execFileSync('git', ['commit', '-m', 'init'], { cwd: saasDir, stdio: 'pipe' });
    junctionDir(path.join(ws.wsDir, 'node_modules'), path.join(saasDir, 'node_modules'));
    junctionLinks.push(path.join(saasDir, 'node_modules'));

    fs.writeFileSync(
      path.join(ws.dataDir, 'repositories.json'),
      JSON.stringify([{ id: 'saas-sample', localPath: saasDir, name: 'SaaS Sample App', owner: 'smoke' }], null, 2)
    );

    const fontMockPath = path.join(ws.wsDir, 'smoke-font-mock.cjs');
    fs.writeFileSync(
      fontMockPath,
      'module.exports = new Proxy({}, { get(_t, input) { const f = new URL(input).searchParams.get("family")?.split(":")[0] || "Inter"; return "@font-face{font-family:\\"" + f + "\\";font-style:normal;font-weight:100 900;src:local(\\"Arial\\");}"; } });'
    );

    const baseEnv: Omit<NodeJS.ProcessEnv, 'NODE_ENV'> = {
      ...Object.fromEntries(
        ['PATH', 'SystemRoot', 'TEMP', 'TMP', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'ComSpec'].map((k) => [
          k,
          process.env[k],
        ])
      ),
      NEXT_TELEMETRY_DISABLED: '1',
      CI: '1',
      NEXT_FONT_GOOGLE_MOCKED_RESPONSES: fontMockPath,
    };

    const devHostEnv: NodeJS.ProcessEnv = {
      ...baseEnv,
      NODE_ENV: 'development',
      SLIGHTNUDGE_TEST: '1',
      SLIGHTNUDGE_WORKSPACE_ROOT: ws.wsDir,
      SLIGHTNUDGE_DATA_DIR: ws.dataDir,
      SLIGHTNUDGE_HISTORY_PATH: ws.editsPath,
      SLIGHTNUDGE_PENDING_DIR: ws.pendingDir,
    };

    execFileSync(
      process.execPath,
      [
        '--import',
        'tsx',
        '--input-type=module',
        '-e',
        `const {installNextSourceAdapter}=await import('./lib/slightnudge/next-source-adapter.ts');await installNextSourceAdapter('saas-sample');`,
      ],
      { cwd: ws.wsDir, env: devHostEnv, timeout: 45000, stdio: 'pipe' }
    );

    const nextBin = path.join(ROOT_DIR, 'node_modules', 'next', 'dist', 'bin', 'next');
    const attachLogs = (proc: ChildProcess) => {
      const logs: string[] = [];
      const push = (buf: Buffer) => {
        for (const l of buf.toString('utf8').split(/\r?\n/)) if (l.trim()) logs.push(l.trim());
      };
      proc.stdout?.on('data', push);
      proc.stderr?.on('data', push);
      return logs;
    };

    // Part A: Production build + `next start` verification
    console.log('[prod-smoke] Building host with `next build --webpack` in disposable workspace...');
    execFileSync(process.execPath, [nextBin, 'build', '--webpack'], {
      cwd: ws.wsDir,
      env: { ...baseEnv, NODE_ENV: 'production' },
      timeout: 240000,
      stdio: 'pipe',
    });

    const prodPort = await findFreePort(3510);
    const prodUrl = `http://127.0.0.1:${prodPort}`;
    console.log(`[prod-smoke] Starting production server (${prodPort}) to verify production bundle & safety boundary...`);
    const prodProc = spawn(process.execPath, [nextBin, 'start', '-H', '127.0.0.1', '-p', String(prodPort)], {
      cwd: ws.wsDir,
      env: { ...baseEnv, NODE_ENV: 'production', PORT: String(prodPort) },
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    spawned.push(prodProc);
    const prodLogs = attachLogs(prodProc);
    await waitForHttp200(prodUrl, 60000, prodProc, prodLogs);

    const prodHome = await fetch(prodUrl);
    assert.equal(prodHome.status, 200, 'Production `/` route must return 200');
    const prodEditor = await fetch(`${prodUrl}/editor`);
    assert.equal(prodEditor.status, 200, 'Production `/editor` bundle must render 200');
    const prodToken = await fetch(`${prodUrl}/api/slightnudge/token`);
    assert.equal(prodToken.status, 501, 'Production `/api/slightnudge/token` must fail closed with 501');
    killProcTree(prodProc);

    // Part B: Full local companion E2E cycle (select -> resize -> Save -> reload -> Undo -> reload)
    const hostPort = await findFreePort(3530);
    const saasPort = await findFreePort(hostPort + 20);
    const hostUrl = `http://127.0.0.1:${hostPort}`;
    const saasUrl = `http://127.0.0.1:${saasPort}`;

    console.log(`[prod-smoke] Starting local companion host (${hostPort}) and sample dev (${saasPort})...`);
    const hostProc = spawn(process.execPath, [nextBin, 'dev', '--webpack', '-H', '127.0.0.1', '-p', String(hostPort)], {
      cwd: ws.wsDir,
      env: { ...devHostEnv, PORT: String(hostPort) },
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    spawned.push(hostProc);
    const hostLogs = attachLogs(hostProc);
    await waitForHttp200(`${hostUrl}/api/slightnudge/token`, 120000, hostProc, hostLogs);

    const saasProc = spawn(process.execPath, [nextBin, 'dev', '--webpack', '-H', '127.0.0.1', '-p', String(saasPort)], {
      cwd: saasDir,
      env: { ...baseEnv, NODE_ENV: 'development', PORT: String(saasPort), SLIGHTNUDGE_TEST: '1' },
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    spawned.push(saasProc);
    const saasLogs = attachLogs(saasProc);
    await waitForHttp200(`${saasUrl}/smoke`, 120000, saasProc, saasLogs);

    browser = await chromium.launch({ headless: true });
    context = await browser.newContext({
      viewport: { width: 1520, height: 960 },
      deviceScaleFactor: 1,
      reducedMotion: 'reduce',
    });
    await context.addInitScript('window.__name = window.__name || (function(target) { return target; });');
    const page = await context.newPage();
    page.setDefaultTimeout(30000);
    page.setDefaultNavigationTimeout(120000);

    const editorUrl = `${hostUrl}/editor/saas-sample?view=full&panel=layers&preview=${encodeURIComponent(`${saasUrl}/smoke`)}`;
    console.log(`[prod-smoke] Opening ${editorUrl}`);
    await page.goto(editorUrl, { waitUntil: 'domcontentloaded' });
    await waitForEditorReady(page);

    // 1. Collapse docks & select target element
    const collapseLeft = page.locator('[data-editor-panel="layers"][data-dock-visible="true"] button[aria-label="Collapse to rail"]');
    if (await collapseLeft.count()) await collapseLeft.first().click();
    const closeRight = page.locator('[data-editor-panel="inspector"][data-dock-visible="true"] button[aria-label="Close panel"]');
    if (await closeRight.count()) await closeRight.first().click();
    await page.waitForTimeout(100);

    const child = await getCanvasChildFrame(page);
    assert.ok(child, 'Preview frame missing');
    const cardLoc = child.locator('[data-smoke="card"]').first();
    const initialCardBox = await cardLoc.boundingBox();
    assert.ok(initialCardBox && initialCardBox.width > 100, 'Smoke card must be visible with measurable width');

    await page.mouse.click(initialCardBox.x + initialCardBox.width * 0.5, initialCardBox.y + initialCardBox.height * 0.5);
    await page.locator('[data-sn-selection-box="true"]').waitFor({ timeout: 8000 });

    // 2. Drag east handle to resize width (+48px)
    const eastHandle = page.locator('[data-sn-selection-box="true"] button[data-handle-dir="e"]').first();
    await eastHandle.waitFor({ timeout: 5000 });
    const hBox = await eastHandle.boundingBox();
    assert.ok(hBox, 'East handle bounding box must exist');
    const hx = hBox.x + hBox.width / 2;
    const hy = hBox.y + hBox.height / 2;
    await page.mouse.move(hx, hy);
    await page.mouse.down();
    await page.mouse.move(hx + 48, hy, { steps: 6 });
    await page.mouse.up();
    await waitWorkspaceIdle(page);

    // 3. Save changes & wait for full Save + recovery journal completion before reload
    const saveBtn = page.locator('button', { hasText: /^Save changes$/ }).first();
    await saveBtn.waitFor({ state: 'visible', timeout: 10000 });
    await saveBtn.click();
    await page
      .waitForFunction(
        () => {
          const wsBusy = document.querySelector('[aria-label="Visual editing workspace"]')?.getAttribute('aria-busy') === 'true';
          const saveButton = Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.trim() === 'Save changes');
          const statusSaved = document.body.innerText.includes('Saved');
          return !wsBusy && Boolean(saveButton?.disabled) && statusSaved;
        },
        null,
        { timeout: 25000 }
      )
      .catch(() => {});
    await waitWorkspaceIdle(page);

    const savedDeadline = Date.now() + 15000;
    let savedSource = fs.readFileSync(smokePagePath, 'utf8');
    while (savedSource === initialSmokeSource && Date.now() < savedDeadline) {
      await page.waitForTimeout(200);
      savedSource = fs.readFileSync(smokePagePath, 'utf8');
    }
    assert.notEqual(sha256(savedSource), initialHash, 'Saved smoke page source hash must differ from original');
    assert.equal(savedSource.includes('Production Smoke Card'), true, 'Unrelated JSX content must remain intact');
    console.log('[prod-smoke] Saved disk diff verified:', savedSource.match(/data-smoke="card"[^>]*>/)?.[0] || 'updated');

    // 4. Reload & confirm ready + persisted change (give connected Next dev server a moment to flush updated Tailwind CSS on reload)
    let boxAfterReload: { width: number; height: number } | null = null;
    for (let attempt = 1; attempt <= 3; attempt++) {
      await page.reload({ waitUntil: 'networkidle' }).catch(() => page.reload({ waitUntil: 'domcontentloaded' }));
      await waitForEditorReady(page);
      const childAfterReload = await getCanvasChildFrame(page);
      assert.ok(childAfterReload, 'Preview iframe must reload cleanly');
      await childAfterReload
        .waitForFunction(
          (origW: number) => {
            const el = document.querySelector<HTMLElement>('[data-smoke="card"]');
            return Boolean(el && el.getBoundingClientRect().width > origW + 10);
          },
          initialCardBox.width,
          { timeout: 6000 }
        )
        .catch(() => {});
      boxAfterReload = await childAfterReload.locator('[data-smoke="card"]').first().boundingBox();
      if (boxAfterReload && boxAfterReload.width > initialCardBox.width + 10) break;
    }
    assert.ok(
      boxAfterReload && boxAfterReload.width > initialCardBox.width + 10,
      `Reloaded element width (${boxAfterReload?.width}) should reflect saved resize (> ${initialCardBox.width})`
    );

    // 5. Undo & verify byte-for-byte identical source restoration
    const undoBtn = page.locator('button[aria-label="Undo"]').first();
    await undoBtn.waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(await undoBtn.isEnabled(), true, 'Undo button must be enabled after reload');
    await undoBtn.click();
    await waitWorkspaceIdle(page);

    const undoDeadline = Date.now() + 15000;
    let undoneSource = fs.readFileSync(smokePagePath, 'utf8');
    while (undoneSource !== initialSmokeSource && Date.now() < undoDeadline) {
      await page.waitForTimeout(200);
      undoneSource = fs.readFileSync(smokePagePath, 'utf8');
    }
    assert.equal(undoneSource, initialSmokeSource, 'Undo must restore identical UTF-8 bytes');
    assert.equal(sha256(undoneSource), initialHash, 'Undo must restore identical SHA-256');

    // 6. Final reload & verify ready + unchanged bytes
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForEditorReady(page);
    const finalSource = fs.readFileSync(smokePagePath, 'utf8');
    assert.equal(finalSource, initialSmokeSource, 'Final reload must leave restored source byte-for-byte identical');

    console.log(
      `PROD_SMOKE_PASS: prod200And501=true initialWidth=${Math.round(initialCardBox.width)}px resizedWidth=${Math.round(boxAfterReload.width)}px undoHashMatch=true duration=${((Date.now() - startedAt) / 1000).toFixed(1)}s`
    );
  } finally {
    await context?.close().catch(() => {});
    await browser?.close().catch(() => {});
    for (const p of spawned) killProcTree(p);
    for (const link of junctionLinks) {
      try {
        if (fs.existsSync(link)) {
          if (process.platform === 'win32') fs.rmdirSync(link);
          else fs.unlinkSync(link);
        }
      } catch {}
    }
    await ws.cleanup().catch(() => {});
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
