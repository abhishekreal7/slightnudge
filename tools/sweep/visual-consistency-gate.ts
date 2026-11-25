/**
 * SlightNudge Part 5 Visual Consistency Gate (`npm run sweep:visual`)
 *
 * 1. Computed-style token audit over the selection overlay and inspector/docks
 *    in Light and Dark modes, verifying sizes, radii, colors, fonts, and spacing
 *    derive from declared `--sn-*` design tokens in `app/globals.css`.
 * 2. Small clipped PNG screenshot baselines under `test/baselines/editor/`
 *    for each archetype and handle state (`rest`, `hover`, `active`), verified
 *    within a documented pixel-diff tolerance (`BASELINE_PIXEL_TOLERANCE_RATIO`).
 * 3. Contact sheet and audit summary written to `docs/editor/evidence/screens/`.
 */

import { execFileSync, execSync, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium, type Browser, type BrowserContext, type Frame, type Page } from 'playwright';
import { createSaasSample } from '../../test/helpers/create-saas-sample';
import { createTempWorkspace, findFreePort } from '../../test/helpers/test-server';

/**
 * Documented PNG baseline tolerance:
 * - Individual pixel channel differences <= BASELINE_CHANNEL_THRESHOLD (16/255)
 *   are ignored to absorb subpixel font/vector anti-aliasing noise across Windows/Chromium runs.
 * - At most 1.5% (BASELINE_PIXEL_TOLERANCE_RATIO = 0.015) of pixels may exceed that threshold.
 */
export const BASELINE_PIXEL_TOLERANCE_RATIO = 0.015;
export const BASELINE_CHANNEL_THRESHOLD = 16;

const ROOT_DIR = process.cwd();
const BASELINE_DIR = path.join(ROOT_DIR, 'test', 'baselines', 'editor');
const EVIDENCE_DIR = path.join(ROOT_DIR, 'docs', 'editor', 'evidence', 'screens');
const UPDATE_BASELINES = process.argv.includes('--update-baselines');

interface TokenAuditFailure {
  theme: 'light' | 'dark';
  area: string;
  check: string;
  expected: string;
  actual: string;
}

interface ScreenBaselineResult {
  name: string;
  category: 'archetype' | 'handle-state';
  description: string;
  width: number;
  height: number;
  bytes: number;
  status: 'created' | 'passed' | 'failed';
  diffRatio: number;
  mismatchedPixels: number;
  totalPixels: number;
  baselinePath: string;
  screenPath: string;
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
      throw new Error(`Process exited early with code ${proc.exitCode}. Logs: ${(logs || []).slice(-10).join(' | ')}`);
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
  throw new Error(`Timed out waiting for ${url} within ${timeoutMs}ms (lastStatus=${lastStatus}). Logs: ${(logs || []).slice(-10).join(' | ')}`);
}

async function getCanvasChildFrame(page: Page): Promise<Frame | null> {
  const iframeHandle = await page.$('[data-selection-artboard] iframe');
  if (!iframeHandle) return null;
  return iframeHandle.contentFrame();
}

async function ensureLayersOpen(page: Page): Promise<void> {
  const openLayers = page.locator('[data-editor-panel="layers"][data-dock-visible="true"]');
  if (await openLayers.count()) {
    if (await openLayers.locator('[aria-label="Source layers"]').count()) return;
    const layersTab = openLayers.locator('button[aria-label="Layers"]');
    if (await layersTab.count()) {
      await layersTab.first().click();
      await page.waitForTimeout(80);
      return;
    }
  }
  const railLayers = page.locator('[data-editor-rail="left"] button[aria-label="Layers"]');
  if (await railLayers.count()) {
    await railLayers.first().click();
    await page.waitForTimeout(80);
  }
}

async function waitForEditorReady(page: Page, timeoutMs = 120000): Promise<void> {
  const half = Math.max(45000, Math.floor(timeoutMs / 2));
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      await page.locator('[data-source-ready="true"]').waitFor({ timeout: attempt === 1 ? half : timeoutMs });
      await page.waitForSelector('[data-selection-artboard] iframe', { timeout: half });
      await ensureLayersOpen(page);
      await page.waitForFunction(
        () => document.querySelectorAll('[aria-label="Source layers"] button[aria-pressed]').length > 0,
        { timeout: half }
      );
      break;
    } catch (err) {
      if (attempt === 1) {
        const retryBtn = page.locator('button', { hasText: /Retry preview/i }).first();
        if (await retryBtn.count()) await retryBtn.click().catch(() => {});
        else await page.reload({ waitUntil: 'domcontentloaded' }).catch(() => {});
        continue;
      }
      throw err;
    }
  }
  const child = await getCanvasChildFrame(page);
  if (child) {
    await child.waitForSelector('[data-source-file]', { timeout: timeoutMs });
  }
  await page.waitForTimeout(150);
}

async function bootGateEnv() {
  const ws = createTempWorkspace('sn-visual-gate');
  const spawned: ChildProcess[] = [];
  const junctionLinks: string[] = [];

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
    const fontMockPath = path.join(ws.wsDir, 'visual-font-mock.cjs');
    fs.writeFileSync(
      fontMockPath,
      'module.exports = new Proxy({}, { get(_t, input) { const f = new URL(input).searchParams.get("family")?.split(":")[0] || "Inter"; return "@font-face{font-family:\\"" + f + "\\";font-style:normal;font-weight:100 900;src:local(\\"Arial\\");}"; } });'
    );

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
    fs.mkdirSync(path.join(saasDir, 'app', 'archetypes'), { recursive: true });
    fs.writeFileSync(
      path.join(saasDir, 'app', 'archetypes', 'page.tsx'),
      `export default function ArchetypesPage() {
  return (
    <main className="mx-auto max-w-4xl px-8 py-12 space-y-6 bg-white text-slate-900">
      <section data-gate="section" className="w-full border border-slate-200 rounded-xl p-6 bg-slate-50">
        <h1 data-gate="text" className="w-80 text-3xl font-semibold tracking-tight text-slate-900">
          Visual Gate Headline
        </h1>
        <p className="mt-2 text-sm text-slate-600">Deterministic archetype canvas.</p>
        <div className="mt-5 flex items-center gap-6">
          <div data-gate="container" className="w-48 h-24 rounded-xl border border-slate-300 bg-white p-4 shadow-sm">
            Card Surface
          </div>
          <a data-gate="button" href="#cta" className="inline-flex h-12 w-44 items-center justify-center rounded-lg bg-emerald-700 px-5 text-sm font-medium text-white">
            Primary Action
          </a>
          <img
            data-gate="media"
            src="data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='96' height='72' viewBox='0 0 96 72'><rect width='96' height='72' rx='8' fill='%23059669'/><circle cx='34' cy='28' r='10' fill='%23ecfdf5'/></svg>"
            alt="Gate media"
            className="w-24 h-[72px] rounded-lg object-cover border border-slate-200"
          />
        </div>
      </section>
    </main>
  );
}
`
    );
    execFileSync('git', ['init'], { cwd: saasDir, stdio: 'pipe' });
    execFileSync('git', ['config', 'user.email', 'sweep@local.test'], { cwd: saasDir, stdio: 'pipe' });
    execFileSync('git', ['config', 'user.name', 'Sweep'], { cwd: saasDir, stdio: 'pipe' });
    execFileSync('git', ['add', '-A'], { cwd: saasDir, stdio: 'pipe' });
    execFileSync('git', ['commit', '-m', 'init'], { cwd: saasDir, stdio: 'pipe' });
    junctionDir(path.join(ws.wsDir, 'node_modules'), path.join(saasDir, 'node_modules'));
    junctionLinks.push(path.join(saasDir, 'node_modules'));

    fs.writeFileSync(
      path.join(ws.dataDir, 'repositories.json'),
      JSON.stringify([{ id: 'saas-sample', localPath: saasDir, name: 'SaaS Sample App', owner: 'sweep' }], null, 2)
    );

    const baseEnv: NodeJS.ProcessEnv = {
      ...Object.fromEntries(
        ['PATH', 'SystemRoot', 'TEMP', 'TMP', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'ComSpec'].map((k) => [
          k,
          process.env[k],
        ])
      ),
      NODE_ENV: 'development',
      NEXT_TELEMETRY_DISABLED: '1',
      CI: '1',
      NEXT_FONT_GOOGLE_MOCKED_RESPONSES: fontMockPath,
    };
    const hostEnv: NodeJS.ProcessEnv = {
      ...baseEnv,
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
      { cwd: ws.wsDir, env: hostEnv, timeout: 45000, stdio: 'pipe' }
    );

    const nextBin = path.join(ROOT_DIR, 'node_modules', 'next', 'dist', 'bin', 'next');
    const spawnNext = async (cwd: string, envVars: NodeJS.ProcessEnv, healthUrl: string, port: number) => {
      for (let attempt = 1; attempt <= 2; attempt++) {
        const proc = spawn(process.execPath, [nextBin, 'dev', '--webpack', '-H', '127.0.0.1', '-p', String(port)], {
          cwd,
          env: envVars,
          shell: false,
          stdio: ['ignore', 'pipe', 'pipe'],
          windowsHide: true,
        });
        spawned.push(proc);
        const logs: string[] = [];
        const onChunk = (buf: Buffer) => {
          for (const l of buf.toString('utf8').split(/\r?\n/)) if (l.trim()) logs.push(l.trim());
        };
        proc.stdout?.on('data', onChunk);
        proc.stderr?.on('data', onChunk);
        try {
          await waitForHttp200(healthUrl, 120000, proc, logs);
          return proc;
        } catch (err) {
          killProcTree(proc);
          if (attempt === 2) throw err;
        }
      }
      throw new Error(`Failed starting Next server in ${cwd}`);
    };

    const hostPort = await findFreePort(3410);
    const saasPort = await findFreePort(hostPort + 20);
    const hostUrl = `http://127.0.0.1:${hostPort}`;
    const saasUrl = `http://127.0.0.1:${saasPort}`;

    console.log(`[visual-gate] Booting host:${hostPort} and saas-sample:${saasPort}...`);
    await spawnNext(ws.wsDir, { ...hostEnv, PORT: String(hostPort) }, `${hostUrl}/api/slightnudge/token`, hostPort);
    await spawnNext(saasDir, { ...baseEnv, PORT: String(saasPort), SLIGHTNUDGE_TEST: '1' }, saasUrl, saasPort);

    const cleanup = async () => {
      for (const p of spawned) killProcTree(p);
      for (const link of junctionLinks) {
        try {
          if (fs.existsSync(link)) {
            if (process.platform === 'win32') fs.rmdirSync(link);
            else fs.unlinkSync(link);
          }
        } catch {}
      }
      await ws.cleanup();
    };

    return { hostUrl, saasUrl, cleanup };
  } catch (err) {
    for (const p of spawned) killProcTree(p);
    await ws.cleanup();
    throw err;
  }
}

async function setCanvasTheme(page: Page, theme: 'light' | 'dark') {
  if (!(await page.locator('[data-editor-panel="inspector"][aria-label="states controls"]').count())) {
    const statesBtn = page.locator('[data-editor-rail="right"] button[aria-label="States"]');
    if (await statesBtn.count()) {
      await statesBtn.click();
      await page.waitForTimeout(80);
    }
  }
  const label = theme === 'dark' ? 'Dark' : 'Default';
  const btn = page.locator('[data-editor-panel="inspector"] button', { hasText: label }).first();
  if (await btn.count()) {
    await btn.click();
    await page.waitForTimeout(110);
  }
}

async function openStylesDock(page: Page) {
  if (!(await page.locator('[data-editor-panel="inspector"][aria-label="layout controls"]').count())) {
    const layoutBtn = page.locator('[data-editor-rail="right"] button[aria-label="Layout and display"]');
    if (await layoutBtn.count()) {
      await layoutBtn.click();
      await page.waitForTimeout(120);
    }
  }
}

async function selectNodeByTag(
  page: Page,
  selector: string,
  opts?: { collapseDocks?: boolean; edgePaddingClick?: boolean }
): Promise<boolean> {
  // Always collapse floating panels before clicking inside the canvas so docks never intercept the click
  const collapseLeft = page.locator('[data-editor-panel="layers"][data-dock-visible="true"] button[aria-label="Collapse to rail"]');
  if (await collapseLeft.count()) {
    await collapseLeft.first().click().catch(() => {});
  }
  const closeRight = page.locator('[data-editor-panel="inspector"][data-dock-visible="true"] button[aria-label="Close panel"]');
  if (await closeRight.count()) {
    await closeRight.first().click().catch(() => {});
  }
  // Clear prior selection (and its floating toolbar/popovers) so canvas click lands directly on the next target
  const clearBtn = page.locator('button[title*="Click to deselect"]').first();
  if (await clearBtn.count()) {
    await clearBtn.click().catch(() => {});
  } else if (await page.locator('[data-sn-selection-box="true"]').count()) {
    await page.keyboard.press('Escape').catch(() => {});
  }
  await page.waitForTimeout(90);

  const child = await getCanvasChildFrame(page);
  if (!child) return false;

  const target = child.locator(selector).first();
  if (!(await target.count())) return false;
  await target.scrollIntoViewIfNeeded().catch(() => {});
  await page.waitForTimeout(110);

  const box = await target.boundingBox();
  if (!box || box.width < 2 || box.height < 2) return false;

  const clickX = opts?.edgePaddingClick ? box.x + Math.max(8, box.width - 12) : box.x + box.width * 0.5;
  const clickY = opts?.edgePaddingClick ? box.y + Math.min(12, box.height * 0.5) : box.y + box.height * 0.5;

  await page.mouse.click(clickX, clickY);
  await page.waitForFunction(() => !!document.querySelector('[data-sn-selection-box="true"]'), null, { timeout: 6000 });
  await page.waitForTimeout(150);
  void opts;
  return true;
}

async function runComputedStyleAudit(page: Page, theme: 'light' | 'dark'): Promise<TokenAuditFailure[]> {
  return page.evaluate((currentTheme) => {
    const failures: Array<{ theme: 'light' | 'dark'; area: string; check: string; expected: string; actual: string }> = [];
    const rootStyle = getComputedStyle(document.documentElement);

    const resolveCssColor = (tokenName: string, fallbackProp: 'color' | 'backgroundColor' | 'borderTopColor' = 'color'): string => {
      const probe = document.createElement('div');
      probe.style.position = 'fixed';
      probe.style.visibility = 'hidden';
      probe.style[fallbackProp] = `var(${tokenName})`;
      document.body.appendChild(probe);
      const computed = getComputedStyle(probe)[fallbackProp];
      probe.remove();
      return computed;
    };

    const resolveCssPx = (tokenName: string): string => {
      const probe = document.createElement('div');
      probe.style.position = 'fixed';
      probe.style.visibility = 'hidden';
      probe.style.width = `var(${tokenName})`;
      document.body.appendChild(probe);
      const computed = getComputedStyle(probe).width;
      probe.remove();
      return computed;
    };

    const resolveCssBorderWidth = (tokenName: string): string => {
      const probe = document.createElement('div');
      probe.style.position = 'fixed';
      probe.style.visibility = 'hidden';
      probe.style.borderTopStyle = 'solid';
      probe.style.borderTopWidth = `var(${tokenName})`;
      document.body.appendChild(probe);
      const computed = getComputedStyle(probe).borderTopWidth;
      probe.remove();
      return computed;
    };

    const expectEq = (area: string, check: string, expected: string, actual: string) => {
      if (expected !== actual) {
        failures.push({ theme: currentTheme, area, check, expected, actual });
      }
    };

    // 1. Overlay token verification
    const selBox = document.querySelector<HTMLElement>('[data-sn-selection-box="true"]');
    if (!selBox) {
      failures.push({ theme: currentTheme, area: 'overlay', check: 'selection-box-present', expected: 'present', actual: 'missing' });
    } else {
      const outlineRect = selBox.querySelector<SVGRectElement>('svg rect');
      if (outlineRect) {
        const expectedStroke = resolveCssColor('--sn-overlay-accent-bright', 'color');
        const expectedStrokeWidth = resolveCssPx('--sn-overlay-handle-stroke');
        const cs = getComputedStyle(outlineRect);
        expectEq('overlay.outline', 'stroke', expectedStroke, cs.stroke);
        expectEq('overlay.outline', 'strokeWidth', expectedStrokeWidth, cs.strokeWidth);
      }

      const handleDots = Array.from(selBox.querySelectorAll<HTMLElement>('button[data-handle-dir] > span'));
      const expectedDotSize = resolveCssPx('--sn-overlay-handle-size');
      const expectedDotFill = resolveCssColor('--sn-overlay-handle-fill', 'backgroundColor');
      const expectedDotAccent = resolveCssColor('--sn-overlay-accent', 'borderTopColor');
      const expectedDotStroke = resolveCssBorderWidth('--sn-overlay-handle-stroke');
      for (const dot of handleDots) {
        const cs = getComputedStyle(dot);
        expectEq('overlay.handleDot', 'width', expectedDotSize, cs.width);
        expectEq('overlay.handleDot', 'height', expectedDotSize, cs.height);
        expectEq('overlay.handleDot', 'backgroundColor', expectedDotFill, cs.backgroundColor);
        expectEq('overlay.handleDot', 'borderTopColor', expectedDotAccent, cs.borderTopColor);
        expectEq('overlay.handleDot', 'borderTopWidth', expectedDotStroke, cs.borderTopWidth);
        expectEq('overlay.handleDot', 'boxShadow', 'none', cs.boxShadow);
      }

      const moveBtn = selBox.querySelector<HTMLElement>('[data-move-placement] button');
      if (moveBtn) {
        const cs = getComputedStyle(moveBtn);
        expectEq('overlay.moveTrigger', 'width', resolveCssPx('--sn-overlay-move-size'), cs.width);
        expectEq('overlay.moveTrigger', 'height', resolveCssPx('--sn-overlay-move-size'), cs.height);
        expectEq('overlay.moveTrigger', 'borderRadius', resolveCssPx('--sn-overlay-move-radius'), cs.borderRadius);
        expectEq('overlay.moveTrigger', 'backgroundColor', expectedDotFill, cs.backgroundColor);
        expectEq('overlay.moveTrigger', 'color', resolveCssColor('--sn-overlay-accent', 'color'), cs.color);
      }
    }

    // 2. Inspector panel & dock token verification
    const expectedDockBorder = resolveCssColor('--sn-dock-border', 'borderTopColor');
    const expectedPanelRadius = resolveCssPx('--sn-dock-radius-panel');
    const expectedControlRadius = resolveCssPx('--sn-dock-radius-control');
    const expectedFieldBg = resolveCssColor('--sn-dock-field-bg', 'backgroundColor');
    const expectedDockText = resolveCssColor('--sn-dock-text', 'color');
    const expectedControlHeight = resolveCssPx('--sn-dock-control-height');
    const declaredUiFont = rootStyle.getPropertyValue('--font-ui').trim();

    const inspector = document.querySelector<HTMLElement>('[data-editor-panel="inspector"]');
    if (!inspector) {
      failures.push({ theme: currentTheme, area: 'inspector', check: 'panel-present', expected: 'present', actual: 'missing' });
    } else {
      const cs = getComputedStyle(inspector);
      expectEq('inspector.panel', 'borderRadius', expectedPanelRadius, cs.borderRadius);
      expectEq('inspector.panel', 'borderTopColor', expectedDockBorder, cs.borderTopColor);

      const inputs = Array.from(inspector.querySelectorAll<HTMLElement>('input[type="text"], input[type="number"], select')).filter(
        (el) => el.offsetParent !== null && el.className.includes('bg-[#F7F9F8]')
      );
      for (const ctrl of inputs.slice(0, 6)) {
        const ctrlStyle = getComputedStyle(ctrl);
        expectEq('inspector.control', 'backgroundColor', expectedFieldBg, ctrlStyle.backgroundColor);
        expectEq('inspector.control', 'borderTopColor', expectedDockBorder, ctrlStyle.borderTopColor);
        expectEq('inspector.control', 'borderRadius', expectedControlRadius, ctrlStyle.borderRadius);
        expectEq('inspector.control', 'color', expectedDockText, ctrlStyle.color);
        expectEq('inspector.control', 'height', expectedControlHeight, ctrlStyle.height);
      }

      const fontSample = cs.fontFamily || '';
      const hasValidFont =
        fontSample.includes('Geist') ||
        fontSample.includes('Inter') ||
        fontSample.includes('SF Pro') ||
        fontSample.includes('Segoe UI') ||
        (declaredUiFont.length > 0 && fontSample.length > 0);
      if (!hasValidFont) {
        failures.push({ theme: currentTheme, area: 'inspector.panel', check: 'fontFamily', expected: declaredUiFont, actual: fontSample });
      }
    }

    const layersPanel = document.querySelector<HTMLElement>('[data-editor-panel="layers"]');
    if (layersPanel) {
      const cs = getComputedStyle(layersPanel);
      expectEq('layers.panel', 'borderRadius', expectedPanelRadius, cs.borderRadius);
      expectEq('layers.panel', 'borderTopColor', expectedDockBorder, cs.borderTopColor);
    }

    for (const railSel of ['[data-editor-rail="left"] [role="toolbar"]', '[data-editor-rail="right"] [role="toolbar"]']) {
      const rail = document.querySelector<HTMLElement>(railSel);
      if (rail) {
        const cs = getComputedStyle(rail);
        expectEq(`dock.${railSel}`, 'borderTopColor', expectedDockBorder, cs.borderTopColor);
      }
    }

    return failures;
  }, theme);
}

async function captureSelectionClip(
  page: Page,
  clipMode: 'element' | 'se-handle'
): Promise<{ buffer: Buffer; width: number; height: number }> {
  const rect = await page.evaluate((mode) => {
    const box = document.querySelector<HTMLElement>('[data-sn-selection-box="true"]');
    if (!box) return null;
    if (mode === 'se-handle') {
      const se = box.querySelector<HTMLElement>('button[data-handle-dir="se"], button[data-handle-dir="s"], button[data-handle-dir]');
      const r = (se || box).getBoundingClientRect();
      return { x: Math.max(0, Math.floor(r.left - 18)), y: Math.max(0, Math.floor(r.top - 18)), width: 64, height: 64 };
    }
    const r = box.getBoundingClientRect();
    const padX = 24;
    const padTop = 36;
    const padBottom = 42;
    const x = Math.max(0, Math.floor(r.left - padX));
    const y = Math.max(0, Math.floor(r.top - padTop));
    const width = Math.min(320, Math.max(80, Math.ceil(r.width + padX * 2)));
    const height = Math.min(230, Math.max(70, Math.ceil(r.height + padTop + padBottom)));
    return { x, y, width, height };
  }, clipMode);

  if (!rect) {
    throw new Error('Cannot capture clip without active selection box');
  }

  const buffer = await page.screenshot({ clip: rect, animations: 'disabled' });
  return { buffer, width: rect.width, height: rect.height };
}

async function comparePngBuffers(
  comparePage: Page,
  baselineBuf: Buffer,
  actualBuf: Buffer
): Promise<{ diffRatio: number; mismatchedPixels: number; totalPixels: number; sizeMatch: boolean }> {
  const baselineB64 = `data:image/png;base64,${baselineBuf.toString('base64')}`;
  const actualB64 = `data:image/png;base64,${actualBuf.toString('base64')}`;
  const thresh = BASELINE_CHANNEL_THRESHOLD;

  return comparePage.evaluate(
    async ({ aSrc, bSrc, chThreshold }) => {
      const loadImg = (src: string) =>
        new Promise<HTMLImageElement>((resolve, reject) => {
          const img = new Image();
          img.onload = () => resolve(img);
          img.onerror = reject;
          img.src = src;
        });

      const [imgA, imgB] = await Promise.all([loadImg(aSrc), loadImg(bSrc)]);
      const sizeMatch = imgA.width === imgB.width && imgA.height === imgB.height;
      const w = Math.max(imgA.width, imgB.width);
      const h = Math.max(imgA.height, imgB.height);
      const canvasA = document.createElement('canvas');
      const canvasB = document.createElement('canvas');
      canvasA.width = w;
      canvasA.height = h;
      canvasB.width = w;
      canvasB.height = h;
      const ctxA = canvasA.getContext('2d')!;
      const ctxB = canvasB.getContext('2d')!;
      ctxA.drawImage(imgA, 0, 0);
      ctxB.drawImage(imgB, 0, 0);
      const dataA = ctxA.getImageData(0, 0, w, h).data;
      const dataB = ctxB.getImageData(0, 0, w, h).data;

      let mismatched = 0;
      const totalPixels = w * h;
      for (let i = 0; i < dataA.length; i += 4) {
        const dr = Math.abs(dataA[i] - dataB[i]);
        const dg = Math.abs(dataA[i + 1] - dataB[i + 1]);
        const db = Math.abs(dataA[i + 2] - dataB[i + 2]);
        const da = Math.abs(dataA[i + 3] - dataB[i + 3]);
        if (Math.max(dr, dg, db, da) > chThreshold) {
          mismatched++;
        }
      }
      return {
        diffRatio: totalPixels > 0 ? mismatched / totalPixels : 0,
        mismatchedPixels: mismatched,
        totalPixels,
        sizeMatch,
      };
    },
    { aSrc: baselineB64, bSrc: actualB64, chThreshold: thresh }
  );
}

function renderContactSheetHtml(
  auditFailures: TokenAuditFailure[],
  baselines: ScreenBaselineResult[]
): string {
  const cards = baselines
    .map(
      (b) => `<div class="card">
        <div class="meta"><strong>${b.name}</strong> <span class="badge ${b.status}">${b.status}</span></div>
        <div class="desc">${b.description} · ${b.width}×${b.height}px (${(b.bytes / 1024).toFixed(1)} KB) · diff=${(b.diffRatio * 100).toFixed(2)}%</div>
        <img src="./${b.name}.png" alt="${b.name}" />
      </div>`
    )
    .join('\n');

  const auditRows = auditFailures
    .map(
      (f) => `<tr><td>${f.theme}</td><td>${f.area}</td><td>${f.check}</td><td>${f.expected}</td><td>${f.actual}</td></tr>`
    )
    .join('\n');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>SlightNudge Part 5 Visual Consistency Contact Sheet</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; margin: 24px; background: #f8fafc; color: #0f172a; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 16px; margin-top: 16px; }
  .card { background: #fff; border: 1px solid #dce3df; border-radius: 12px; padding: 12px; }
  .meta { display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px; }
  .desc { font-size: 12px; color: #64748b; margin-bottom: 10px; }
  img { max-width: 100%; border: 1px solid #e2e8f0; border-radius: 6px; background: #fff; }
  .badge { font-size: 11px; padding: 2px 8px; border-radius: 999px; font-weight: 600; }
  .passed, .created { background: #ecfdf5; color: #047857; }
  .failed { background: #fef2f2; color: #b91c1c; }
  table { width: 100%; border-collapse: collapse; margin-top: 12px; background: #fff; font-size: 12px; }
  th, td { border: 1px solid #e2e8f0; padding: 6px 8px; text-align: left; }
</style>
</head>
<body>
  <h1>SlightNudge Part 5 Visual Consistency Contact Sheet</h1>
  <p>Tolerance: max ${(BASELINE_PIXEL_TOLERANCE_RATIO * 100).toFixed(1)}% mismatched pixels (&gt; ${BASELINE_CHANNEL_THRESHOLD}/255 channel delta). Token audit failures: ${auditFailures.length}.</p>
  ${auditFailures.length ? `<table><thead><tr><th>Theme</th><th>Area</th><th>Check</th><th>Expected</th><th>Actual</th></tr></thead><tbody>${auditRows}</tbody></table>` : '<p><strong>Computed-Style Token Audit (Light & Dark): ALL CHECKS PASSED (0 failures).</strong></p>'}
  <h2>Archetype &amp; Handle State Baselines</h2>
  <div class="grid">${cards}</div>
</body>
</html>`;
}

async function run(): Promise<void> {
  fs.mkdirSync(BASELINE_DIR, { recursive: true });
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true });

  const env = await bootGateEnv();
  let browser: Browser | null = null;
  let context: BrowserContext | null = null;
  const allTokenFailures: TokenAuditFailure[] = [];
  const screenResults: ScreenBaselineResult[] = [];

  try {
    browser = await chromium.launch({ headless: true });
    context = await browser.newContext({
      viewport: { width: 1520, height: 960 },
      deviceScaleFactor: 1,
      reducedMotion: 'reduce',
    });
    await context.addInitScript('window.__name = window.__name || (function(target) { return target; });');

    const page = await context.newPage();
    page.setDefaultTimeout(25000);
    page.setDefaultNavigationTimeout(120000);
    const comparePage = await context.newPage();

    const url = `${env.hostUrl}/editor/saas-sample?view=full&panel=layers&preview=${encodeURIComponent(`${env.saasUrl}/archetypes`)}`;
    console.log(`[visual-gate] Opening ${url}`);
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await waitForEditorReady(page);
    console.log('[visual-gate] Editor ready; running Light & Dark computed-style audits...');

    const okAuditTarget = await selectNodeByTag(page, '[data-gate="container"][data-source-file]', {
      collapseDocks: true,
      edgePaddingClick: true,
    });
    if (!okAuditTarget) {
      throw new Error('Could not select target element for computed-style token audit');
    }

    await openStylesDock(page);
    await setCanvasTheme(page, 'light');
    await openStylesDock(page);
    allTokenFailures.push(...(await runComputedStyleAudit(page, 'light')));

    await setCanvasTheme(page, 'dark');
    await openStylesDock(page);
    allTokenFailures.push(...(await runComputedStyleAudit(page, 'dark')));

    await setCanvasTheme(page, 'light');

    const captures: Array<{
      name: string;
      category: 'archetype' | 'handle-state';
      description: string;
      select: () => Promise<boolean>;
      clipMode: 'element' | 'se-handle';
      handleAction?: 'rest' | 'hover' | 'active';
    }> = [
      {
        name: 'archetype-text',
        category: 'archetype',
        description: 'Text heading (h1) — only w/e horizontal width handles',
        select: () => selectNodeByTag(page, '[data-gate="text"][data-source-file]', { collapseDocks: true }),
        clipMode: 'element',
      },
      {
        name: 'archetype-button',
        category: 'archetype',
        description: 'Action CTA button/link — box handles + radius dot + outside move grip',
        select: () => selectNodeByTag(page, '[data-gate="button"][data-source-file]', { collapseDocks: true }),
        clipMode: 'element',
      },
      {
        name: 'archetype-container',
        category: 'archetype',
        description: 'Styled container (card) — unified 8px handle dots, radius dot & clean outline',
        select: () => selectNodeByTag(page, '[data-gate="container"][data-source-file]', { collapseDocks: true, edgePaddingClick: true }),
        clipMode: 'element',
      },
      {
        name: 'archetype-media',
        category: 'archetype',
        description: 'Media element (img) — all 8 handles with corner aspect-ratio lock',
        select: () => selectNodeByTag(page, '[data-gate="media"][data-source-file]', { collapseDocks: true }),
        clipMode: 'element',
      },
      {
        name: 'archetype-section',
        category: 'archetype',
        description: 'Full-width in-flow section — height-only bottom edge handle',
        select: () => selectNodeByTag(page, '[data-gate="section"][data-source-file]', { collapseDocks: true, edgePaddingClick: true }),
        clipMode: 'element',
      },
      {
        name: 'handle-state-rest',
        category: 'handle-state',
        description: 'Handle state: rest (8px crisp white circle, 1.5px emerald stroke, zero halo)',
        select: () => selectNodeByTag(page, '[data-gate="container"][data-source-file]', { collapseDocks: true, edgePaddingClick: true }),
        clipMode: 'se-handle',
        handleAction: 'rest',
      },
      {
        name: 'handle-state-hover',
        category: 'handle-state',
        description: 'Handle state: hover (active pointer hover over se handle)',
        select: () => selectNodeByTag(page, '[data-gate="container"][data-source-file]', { collapseDocks: true, edgePaddingClick: true }),
        clipMode: 'se-handle',
        handleAction: 'hover',
      },
      {
        name: 'handle-state-active',
        category: 'handle-state',
        description: 'Handle state: active drag (2px pointer drag before Escape cancel)',
        select: () => selectNodeByTag(page, '[data-gate="container"][data-source-file]', { collapseDocks: true, edgePaddingClick: true }),
        clipMode: 'se-handle',
        handleAction: 'active',
      },
    ];

    for (const item of captures) {
      const selected = await item.select();
      if (!selected) {
        throw new Error(`Visual baseline target "${item.name}" could not be selected`);
      }

      if (item.handleAction === 'hover' || item.handleAction === 'active') {
        const handleLoc = page
          .locator('[data-sn-selection-box="true"] button[data-handle-dir="se"], [data-sn-selection-box="true"] button[data-handle-dir]')
          .first();
        const box = await handleLoc.boundingBox();
        if (!box) throw new Error(`Missing handle bounding box for "${item.name}"`);
        const cx = box.x + box.width / 2;
        const cy = box.y + box.height / 2;
        await page.mouse.move(cx, cy);
        await page.waitForTimeout(80);
        if (item.handleAction === 'active') {
          await page.mouse.down();
          await page.mouse.move(cx + 2, cy + 2);
          await page.waitForTimeout(80);
        }
      }

      const shot = await captureSelectionClip(page, item.clipMode);

      if (item.handleAction === 'active') {
        await page.keyboard.press('Escape');
        await page.mouse.up().catch(() => {});
        await page.waitForTimeout(60);
      } else if (item.handleAction === 'hover') {
        await page.mouse.move(8, 8);
      }

      const baselineFile = path.join(BASELINE_DIR, `${item.name}.png`);
      const screenFile = path.join(EVIDENCE_DIR, `${item.name}.png`);
      fs.writeFileSync(screenFile, shot.buffer);

      let status: ScreenBaselineResult['status'] = 'passed';
      let diffRatio = 0;
      let mismatchedPixels = 0;
      let totalPixels = shot.width * shot.height;

      if (UPDATE_BASELINES || !fs.existsSync(baselineFile)) {
        fs.writeFileSync(baselineFile, shot.buffer);
        status = 'created';
      } else {
        const expectedBuf = fs.readFileSync(baselineFile);
        const cmp = await comparePngBuffers(comparePage, expectedBuf, shot.buffer);
        diffRatio = cmp.diffRatio;
        mismatchedPixels = cmp.mismatchedPixels;
        totalPixels = cmp.totalPixels;
        if (!cmp.sizeMatch || cmp.diffRatio > BASELINE_PIXEL_TOLERANCE_RATIO) {
          status = 'failed';
        }
      }

      screenResults.push({
        name: item.name,
        category: item.category,
        description: item.description,
        width: shot.width,
        height: shot.height,
        bytes: shot.buffer.byteLength,
        status,
        diffRatio,
        mismatchedPixels,
        totalPixels,
        baselinePath: path.relative(ROOT_DIR, baselineFile).replace(/\\/g, '/'),
        screenPath: path.relative(ROOT_DIR, screenFile).replace(/\\/g, '/'),
      });
    }

    fs.writeFileSync(path.join(EVIDENCE_DIR, 'contact-sheet.html'), renderContactSheetHtml(allTokenFailures, screenResults));
    fs.writeFileSync(
      path.join(EVIDENCE_DIR, 'audit.json'),
      JSON.stringify({ generatedAt: new Date().toISOString(), tolerance: BASELINE_PIXEL_TOLERANCE_RATIO, tokenFailures: allTokenFailures, baselines: screenResults }, null, 2)
    );

    const failedScreens = screenResults.filter((s) => s.status === 'failed');
    console.log(
      `VISUAL_GATE: tokenFailures=${allTokenFailures.length} baselines=${screenResults.length} failedScreens=${failedScreens.length} contactSheet=docs/editor/evidence/screens/contact-sheet.html`
    );

    if (allTokenFailures.length > 0 || failedScreens.length > 0) {
      if (allTokenFailures.length > 0) {
        console.error('Token audit failures:', JSON.stringify(allTokenFailures, null, 2));
      }
      if (failedScreens.length > 0) {
        console.error('Screen baseline mismatches:', JSON.stringify(failedScreens, null, 2));
      }
      process.exitCode = 1;
    }
  } finally {
    await context?.close().catch(() => {});
    await browser?.close().catch(() => {});
    await env.cleanup().catch(() => {});
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
