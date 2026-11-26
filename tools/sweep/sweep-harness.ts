/**
 * SlightNudge Automated Invariant Sweep Harness (PART 3 / PART 6 Gate)
 *
 * Exercises the real latest SlightNudge editor shell (/editor & /editor/[project]
 * with LeftToolDock, RightToolDock, FramerControls, SourceProjectCanvas) as well as
 * /fixtures/1..5 and public app routes across zoom (50%, 100%, 200%), viewport widths
 * (375, 768, 1280, 1536), light & dark states, handle drag/Escape probes, real
 * committed edits + byte-for-byte Undo verification, and visible control probes.
 *
 * Usage:
 *   npm run sweep        (Full deterministic sweep <= 15 min)
 *   npm run sweep:quick  (Fast regression subset <= 5 min)
 *
 * Exit code: 0 only when totalFailures === 0 on the supported profile.
 */

import { createHash } from 'node:crypto';
import { execFileSync, execSync, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium, type Browser, type BrowserContext, type Frame, type Page } from 'playwright';
import { capabilitiesFor, hasVisibleBackgroundOrBorder } from '../../lib/editor/capabilities';
import { createSaasSample } from '../../test/helpers/create-saas-sample';
import { assertUnchanged, snapshot } from '../../test/helpers/real-state';
import { createTempWorkspace, findFreePort } from '../../test/helpers/test-server';

interface RectBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

interface SweepFailure {
  invariantId: string;
  fingerprint: string;
  severity: 'critical' | 'high' | 'medium';
  target: string;
  route: string;
  matrix: string;
  elementSummary: string;
  message: string;
  geometry?: Record<string, unknown>;
  screenshotPath?: string;
}

interface ClusterSummary {
  clusterKey: string;
  invariantId: string;
  fingerprint: string;
  severity: 'critical' | 'high' | 'medium';
  count: number;
  sampleTargets: string[];
  sampleMessages: string[];
  screenshotPaths: string[];
}

interface SweepReport {
  generatedAt: string;
  mode: 'full' | 'quick';
  seed: number;
  durationMs: number;
  targetsCovered: string[];
  summary: {
    elementsEnumerated: number;
    selectionChecks: number;
    handleDragEscapeProbes: number;
    realEditAttempted: number;
    realEditCommitted: number;
    realEditRefused: number;
    undoExactVerified: number;
    controlProbes: number;
    totalChecks: number;
    totalFailures: number;
    clusterCount: number;
    failuresByFamily: Record<string, number>;
    failuresByInvariant: Record<string, number>;
  };
  clusters: ClusterSummary[];
  failures: SweepFailure[];
}

interface RepoTarget {
  id: string;
  dir: string;
  port: number;
  baseUrl: string;
  proc: ChildProcess;
  logs: string[];
}

const QUICK_MODE = process.argv.includes('--quick');
const DETERMINISTIC_SEED = 20261125;
const ROOT_DIR = process.cwd();
const SWEEP_OUT_DIR = path.join(ROOT_DIR, 'docs', 'editor', 'sweep');
const SCREENSHOT_DIR = path.join(SWEEP_OUT_DIR, 'screenshots');

function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sha256File(filePath: string): string {
  return createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function hashDirectoryFiles(dir: string, exts = new Set(['.tsx', '.ts', '.jsx', '.js', '.css'])): Record<string, string> {
  const result: Record<string, string> = {};
  const walk = (curr: string) => {
    for (const entry of fs.readdirSync(curr, { withFileTypes: true })) {
      if (
        entry.name === 'node_modules' ||
        entry.name === '.next' ||
        entry.name === '.git' ||
        entry.name === '.slightnudge' ||
        entry.name === '.slightnudge-source-adapter'
      ) {
        continue;
      }
      const full = path.join(curr, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile() && exts.has(path.extname(entry.name))) {
        result[path.relative(dir, full).replace(/\\/g, '/')] = sha256File(full);
      }
    }
  };
  if (fs.existsSync(dir)) walk(dir);
  return result;
}

function snapshotRepoText(dir: string): Record<string, string> {
  const result: Record<string, string> = {};
  const exts = new Set(['.tsx', '.ts', '.jsx', '.js', '.css']);
  const walk = (curr: string) => {
    for (const entry of fs.readdirSync(curr, { withFileTypes: true })) {
      if (
        entry.name === 'node_modules' ||
        entry.name === '.next' ||
        entry.name === '.git' ||
        entry.name === '.slightnudge' ||
        entry.name === '.slightnudge-source-adapter'
      ) {
        continue;
      }
      const full = path.join(curr, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile() && exts.has(path.extname(entry.name))) {
        result[path.relative(dir, full).replace(/\\/g, '/')] = fs.readFileSync(full, 'utf8');
      }
    }
  };
  if (fs.existsSync(dir)) walk(dir);
  return result;
}

function copyDirFiltered(src: string, dest: string) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (
      entry.name === '.git' ||
      entry.name === '.next' ||
      entry.name === 'node_modules' ||
      entry.name === 'tsconfig.tsbuildinfo' ||
      entry.name.startsWith('.env')
    ) {
      continue;
    }
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDirFiltered(srcPath, destPath);
    else if (entry.isFile()) fs.copyFileSync(srcPath, destPath);
  }
}

function junctionDir(target: string, linkPath: string) {
  if (fs.existsSync(linkPath)) return;
  if (process.platform === 'win32') {
    execSync(`cmd.exe /c mklink /J "${linkPath}" "${target}"`, { stdio: 'ignore' });
  } else {
    fs.symlinkSync(target, linkPath, 'junction');
  }
}

async function waitForHttp200(url: string, timeoutMs = 150000, proc?: ChildProcess, logs?: string[]): Promise<void> {
  const started = Date.now();
  let lastStatus: number | string = 'no-response';
  while (Date.now() - started < timeoutMs) {
    if (proc && proc.exitCode !== null) {
      throw new Error(`Process for ${url} exited early (${proc.exitCode}): ${(logs || []).slice(-12).join(' | ')}`);
    }
    try {
      const ok = await new Promise<boolean>((resolve) => {
        const req = http.get(url, { timeout: 45000 }, (res) => {
          lastStatus = res.statusCode ?? 'none';
          res.resume();
          resolve(res.statusCode !== undefined && res.statusCode >= 200 && res.statusCode < 400);
        });
        req.on('error', (err) => {
          lastStatus = err.message;
          resolve(false);
        });
        req.on('timeout', () => {
          lastStatus = 'socket-timeout';
          req.destroy();
          resolve(false);
        });
      });
      if (ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Timed out waiting for ${url} within ${timeoutMs}ms (lastStatus=${lastStatus}). Logs: ${(logs || []).slice(-15).join(' | ')}`);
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

function rectsOverlapArea(a: RectBox, b: RectBox): number {
  const x = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
  const y = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  return x * y;
}

function invariantFamily(invariantId: string): string {
  const num = Number(invariantId.replace('INV-', ''));
  if (num <= 8) return 'selection';
  if (num <= 19) return 'handles';
  if (num <= 27) return 'overlays';
  if (num <= 35) return 'controls';
  if (num <= 41) return 'writes';
  if (num <= 46) return 'consistency';
  return 'accessibility';
}

function inferSeverity(invariantId: string): 'critical' | 'high' | 'medium' {
  if (['INV-01', 'INV-02', 'INV-03', 'INV-09', 'INV-14', 'INV-22', 'INV-37', 'INV-38', 'INV-39', 'INV-40'].includes(invariantId)) {
    return 'critical';
  }
  if (['INV-04', 'INV-06', 'INV-07', 'INV-08', 'INV-11', 'INV-13', 'INV-15', 'INV-16', 'INV-17', 'INV-18', 'INV-21', 'INV-23', 'INV-24', 'INV-28', 'INV-29', 'INV-30', 'INV-31', 'INV-32', 'INV-36'].includes(invariantId)) {
    return 'high';
  }
  return 'medium';
}

async function bootSweepEnvironment(): Promise<{
  hostUrl: string;
  wsDir: string;
  repos: RepoTarget[];
  cleanup: () => Promise<void>;
}> {
  const ws = createTempWorkspace('sn-sweep-host');
  const spawned: ChildProcess[] = [];
  const junctionLinks: string[] = [];

  try {
    // Prepare isolated host environment matching fidelity-server so google font fetches & upgrade checks don't stall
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
    const fontMockPath = path.join(ws.wsDir, 'sweep-font-mock.cjs');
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

    const initRepoGit = (dir: string) => {
      execFileSync('git', ['init'], { cwd: dir, stdio: 'pipe' });
      execFileSync('git', ['config', 'user.email', 'sweep@local.test'], { cwd: dir, stdio: 'pipe' });
      execFileSync('git', ['config', 'user.name', 'Sweep'], { cwd: dir, stdio: 'pipe' });
      execFileSync('git', ['add', '-A'], { cwd: dir, stdio: 'pipe' });
      execFileSync('git', ['commit', '-m', 'init'], { cwd: dir, stdio: 'pipe' });
    };

    const saasDir = path.join(repoRoot, 'saas-sample');
    createSaasSample(saasDir, versions);
    initRepoGit(saasDir);
    junctionDir(path.join(ws.wsDir, 'node_modules'), path.join(saasDir, 'node_modules'));
    junctionLinks.push(path.join(saasDir, 'node_modules'));

    const prepareLabCopy = (labName: 'm0-control-lab' | 'm0-overfit-lab') => {
      const destDir = path.join(repoRoot, labName);
      copyDirFiltered(path.join(ROOT_DIR, 'test', 'labs', labName), destDir);
      const backupCfg = path.join(destDir, 'next.config.slightnudge-original.mjs');
      if (fs.existsSync(backupCfg)) {
        fs.copyFileSync(backupCfg, path.join(destDir, 'next.config.mjs'));
        fs.rmSync(backupCfg, { force: true });
      }
      fs.rmSync(path.join(destDir, '.slightnudge-source-adapter'), { recursive: true, force: true });
      initRepoGit(destDir);
      junctionDir(path.join(ws.wsDir, 'node_modules'), path.join(destDir, 'node_modules'));
      junctionLinks.push(path.join(destDir, 'node_modules'));
      return destDir;
    };

    const controlDir = prepareLabCopy('m0-control-lab');
    const overfitDir = prepareLabCopy('m0-overfit-lab');

    fs.writeFileSync(
      path.join(ws.dataDir, 'repositories.json'),
      JSON.stringify(
        [
          { id: 'saas-sample', localPath: saasDir, name: 'SaaS Sample App', owner: 'sweep' },
          { id: 'm0-control-lab', localPath: controlDir, name: 'Control Lab', owner: 'sweep' },
          { id: 'm0-overfit-lab', localPath: overfitDir, name: 'Overfit Lab', owner: 'sweep' },
        ],
        null,
        2
      )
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

    for (const id of ['saas-sample', 'm0-control-lab', 'm0-overfit-lab']) {
      execFileSync(
        process.execPath,
        [
          '--import',
          'tsx',
          '--input-type=module',
          '-e',
          `const {installNextSourceAdapter}=await import('./lib/slightnudge/next-source-adapter.ts');await installNextSourceAdapter('${id}');`,
        ],
        { cwd: ws.wsDir, env: hostEnv, timeout: 45000, stdio: 'pipe' }
      );
    }

    const nextBin = path.join(ROOT_DIR, 'node_modules', 'next', 'dist', 'bin', 'next');
    const attachLogs = (proc: ChildProcess): string[] => {
      const lines: string[] = [];
      const push = (chunk: Buffer) => {
        for (const line of chunk.toString('utf8').split(/\r?\n/)) {
          if (line.trim()) {
            lines.push(line.trim());
            if (lines.length > 60) lines.shift();
          }
        }
      };
      proc.stdout?.on('data', push);
      proc.stderr?.on('data', push);
      return lines;
    };

    const spawnNextReady = async (
      cwd: string,
      envVars: NodeJS.ProcessEnv,
      port: number,
      healthUrl: string
    ): Promise<{ proc: ChildProcess; logs: string[] }> => {
      for (let attempt = 1; attempt <= 2; attempt++) {
        const proc = spawn(process.execPath, [nextBin, 'dev', '--webpack', '-H', '127.0.0.1', '-p', String(port)], {
          cwd,
          env: envVars,
          shell: false,
          stdio: ['ignore', 'pipe', 'pipe'],
          windowsHide: true,
        });
        spawned.push(proc);
        const logs = attachLogs(proc);
        try {
          await waitForHttp200(healthUrl, 120000, proc, logs);
          return { proc, logs };
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          killProcTree(proc);
          if (attempt === 1 && /Retry the same command to continue/i.test(msg)) {
            console.log(`[sweep] Next.js advisory shown for ${cwd}; retrying once.`);
            continue;
          }
          throw err;
        }
      }
      throw new Error(`Failed to start Next.js server in ${cwd}`);
    };

    const hostPort = await findFreePort(3310);
    const saasPort = await findFreePort(hostPort + 20);
    const controlPort = await findFreePort(saasPort + 20);
    const overfitPort = await findFreePort(controlPort + 20);

    const hostUrl = `http://127.0.0.1:${hostPort}`;
    await spawnNextReady(ws.wsDir, { ...hostEnv, PORT: String(hostPort) }, hostPort, `${hostUrl}/api/slightnudge/token`);

    const startRepo = async (id: string, dir: string, port: number): Promise<RepoTarget> => {
      const baseUrl = `http://127.0.0.1:${port}`;
      const { proc, logs } = await spawnNextReady(dir, { ...baseEnv, PORT: String(port), SLIGHTNUDGE_TEST: '1' }, port, baseUrl);
      // Confirm host Node process itself can fetch preview HTML (catches localhost/proxy/exit issues immediately)
      const checkRes = await fetch(baseUrl, { cache: 'no-store', headers: { accept: 'text/html' }, signal: AbortSignal.timeout(15000) });
      if (!checkRes.ok) {
        throw new Error(`Repo ${id} health check returned HTTP ${checkRes.status}: ${logs.slice(-10).join(' | ')}`);
      }
      await checkRes.body?.cancel().catch(() => {});
      return { id, dir, port, baseUrl, proc, logs };
    };

    const repos: RepoTarget[] = [];
    // Sequential startup prevents 3 parallel Next webpack compilations from timing out preview-check
    repos.push(await startRepo('saas-sample', saasDir, saasPort));
    repos.push(await startRepo('m0-control-lab', controlDir, controlPort));
    repos.push(await startRepo('m0-overfit-lab', overfitDir, overfitPort));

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

    return { hostUrl, wsDir: ws.wsDir, repos, cleanup };
  } catch (err) {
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
    throw err;
  }
}

interface HostChromeData {
  selectionFound: boolean;
  reason?: string;
  file: string;
  line: string;
  col: string;
  tag: string;
  id?: string;
  instance?: string;
  selectionBoxRect: RectBox;
  selectionVariant: string;
  selectionArchetype: string;
  selectionAspectLocked: boolean;
  iframeRect: RectBox | null;
  iframeScaleX: number;
  iframeScaleY: number;
  handles: Array<{
    dir: string;
    hitRect: RectBox;
    dotRect: RectBox | null;
    dotBoxShadow: string;
    hasMixedBar: boolean;
    ariaLabel: string;
    tabIndex: number;
  }>;
  mixedChromeCount: number;
  arcCount: number;
  barCount: number;
  legacyCornerDismissCount: number;
  legacyCornerSliderCount: number;
  radiusGrip: { present: boolean; hitRect?: RectBox; ariaLabel?: string } | null;
  moveAnchor: { present: boolean; buttonRect?: RectBox; ariaLabel?: string } | null;
  toolbar: { present: boolean; rect?: RectBox; ariaLabel?: string } | null;
  inspector: {
    present: boolean;
    typographyVisible: boolean;
    onlyScopeEnabled: boolean;
    disabledWithoutReason: string[];
    missingA11yNames: string[];
  };
  darkGuideIssues: string[];
  viewport: { width: number; height: number };
}

interface ChildDomData {
  found: boolean;
  tag: string;
  classes: string;
  computed: Record<string, string>;
  elRect: RectBox;
  parentComputedDisplay: string;
  parentRect: RectBox | null;
  hasNonTextChildren: boolean;
  isTextLineWrapped: boolean;
  siblingRects: RectBox[];
}

interface LiveChromeMeasurement {
  found: boolean;
  reason?: string;
  targetTag: string;
  targetClasses: string;
  targetFile: string;
  targetLine: string;
  targetCol: string;
  targetInstance?: string;
  targetComputed: Record<string, string>;
  targetHostRect: RectBox;
  parentComputedDisplay: string;
  parentRect: RectBox | null;
  hasNonTextChildren: boolean;
  selectionBoxRect: RectBox;
  selectionVariant: string;
  selectionArchetype: string;
  selectionAspectLocked: boolean;
  isTextLineWrapped: boolean;
  siblingOverlapsSelection: number;
  handles: HostChromeData['handles'];
  mixedChromeCount: number;
  arcCount: number;
  barCount: number;
  legacyCornerDismissCount: number;
  legacyCornerSliderCount: number;
  radiusGrip: HostChromeData['radiusGrip'];
  moveAnchor: HostChromeData['moveAnchor'];
  toolbar: HostChromeData['toolbar'];
  inspector: HostChromeData['inspector'] & { computedDisplay: string };
  darkGuideIssues: string[];
  viewport: { width: number; height: number };
}

async function getCanvasChildFrame(page: Page): Promise<Frame | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const iframeHandle = await page.$('[data-selection-artboard] iframe');
      if (!iframeHandle) return null;
      return await iframeHandle.contentFrame();
    } catch (err) {
      if (attempt === 0 && /Execution context was destroyed/i.test(String(err))) {
        await page.waitForLoadState('domcontentloaded').catch(() => {});
        await page.waitForTimeout(150);
        continue;
      }
      throw err;
    }
  }
  return null;
}

async function ensureLayersOpen(page: Page, recoveryUrl?: string): Promise<void> {
  const openLayers = page.locator('[data-editor-panel="layers"][data-dock-visible="true"]');
  if (await openLayers.count()) {
    if (await openLayers.locator('[aria-label="Source layers"]').count()) return;
    const layersTab = openLayers.locator('button[aria-label="Layers"]');
    if (await layersTab.count()) {
      await layersTab.first().click();
      await page.waitForSelector('[data-editor-panel="layers"][data-dock-visible="true"] [aria-label="Source layers"]', { timeout: 10000 }).catch(() => {});
      return;
    }
  }
  const railLayersBtn = page.locator('[data-editor-rail="left"][data-dock-visible="true"] button[aria-label="Layers"]');
  if (await railLayersBtn.count()) {
    await railLayersBtn.first().click();
    await page.waitForSelector('[data-editor-panel="layers"][data-dock-visible="true"] [aria-label="Source layers"]', { timeout: 10000 }).catch(() => {});
    return;
  }
  const legacyLayersTab = page.locator('button[aria-label="Source layers"], aside button:has-text("Layers")');
  if (await legacyLayersTab.count()) {
    await legacyLayersTab.first().click();
    return;
  }
  if (recoveryUrl) {
    await page.goto(recoveryUrl, { waitUntil: 'domcontentloaded' });
    await page.locator('[data-source-ready="true"]').waitFor({ timeout: 30000 });
    await page.waitForSelector('[aria-label="Source layers"] button[aria-pressed]', { timeout: 15000 });
  }
}

async function measureActiveSelection(page: Page, inIframeCanvas: boolean): Promise<LiveChromeMeasurement> {
  const host = await page.evaluate<HostChromeData>(() => {
    const toBox = (r: DOMRect): RectBox => ({
      left: r.left,
      top: r.top,
      right: r.right,
      bottom: r.bottom,
      width: r.width,
      height: r.height,
    });

    const viewport = { width: window.innerWidth, height: window.innerHeight };

    const darkGuideIssues: string[] = [];
    for (const sheet of Array.from(document.styleSheets)) {
      try {
        for (const rule of Array.from(sheet.cssRules || [])) {
          const cssRule = rule as CSSStyleRule;
          if (!cssRule.selectorText) continue;
          if (/smartGuide|dropInsertion|sn-drop-line|drop-line|spacing-guide|guideLine/i.test(cssRule.selectorText)) {
            const bg = cssRule.style.backgroundColor || cssRule.style.background || '';
            const stroke = cssRule.style.stroke || '';
            if (/#71717a|rgb\(113,\s*113,\s*122\)|#000\b|#000000\b|rgb\(0,\s*0,\s*0\)/i.test(bg + ' ' + stroke)) {
              darkGuideIssues.push(`${cssRule.selectorText}: ${bg || stroke}`);
            }
          }
        }
      } catch {}
    }

    const iframe = document.querySelector<HTMLIFrameElement>('[data-selection-artboard] iframe');
    const iframeRect = iframe ? toBox(iframe.getBoundingClientRect()) : null;
    const iframeScaleX = iframe && iframe.offsetWidth > 0 && iframeRect ? iframeRect.width / iframe.offsetWidth : 1;
    const iframeScaleY = iframe && iframe.offsetHeight > 0 && iframeRect ? iframeRect.height / iframe.offsetHeight : 1;

    const selBox = document.querySelector<HTMLElement>(
      '[data-sn-selection-box="true"], [aria-label="Selected source element"], .sn-selection-box'
    );
    if (!selBox) {
      return {
        selectionFound: false,
        reason: 'Selection box missing',
        file: '',
        line: '',
        col: '',
        tag: '',
        selectionBoxRect: { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 },
        selectionVariant: '',
        selectionArchetype: '',
        selectionAspectLocked: false,
        iframeRect,
        iframeScaleX,
        iframeScaleY,
        handles: [],
        mixedChromeCount: 0,
        arcCount: 0,
        barCount: 0,
        legacyCornerDismissCount: 0,
        legacyCornerSliderCount: 0,
        radiusGrip: null,
        moveAnchor: null,
        toolbar: null,
        inspector: {
          present: false,
          typographyVisible: false,
          onlyScopeEnabled: false,
          disabledWithoutReason: [],
          missingA11yNames: [],
        },
        darkGuideIssues,
        viewport,
      };
    }

    const handleBtns = Array.from(
      selBox.querySelectorAll<HTMLElement>('button[data-handle-dir], button[data-resize-handle]')
    );
    const handles = handleBtns.map((btn) => {
      const dot = btn.querySelector<HTMLElement>('[class*="handleDot"]');
      const edgeBar = btn.querySelector<HTMLElement>('[class*="handleEdge"], [class*="handleBar"]');
      const dotCs = dot ? getComputedStyle(dot) : null;
      return {
        dir: btn.dataset.handleDir || btn.dataset.resizeHandle || '',
        hitRect: toBox(btn.getBoundingClientRect()),
        dotRect: dot ? toBox(dot.getBoundingClientRect()) : null,
        dotBoxShadow: dotCs?.boxShadow || 'none',
        hasMixedBar: Boolean(edgeBar),
        ariaLabel: (btn.getAttribute('aria-label') || btn.getAttribute('title') || '').trim(),
        tabIndex: btn.tabIndex,
      };
    });

    const arcCount = selBox.querySelectorAll('[class*="handleArc"]').length;
    const barCount = selBox.querySelectorAll('[class*="handleEdge"], [class*="handleBar"]').length;
    const legacyCornerDismissCount = document.querySelectorAll('.sn-corner-dismiss').length;
    const legacyCornerSliderCount = document.querySelectorAll('.sn-corner-slider').length;

    const rgBtn = selBox.querySelector<HTMLElement>('[data-radius-grip="true"], [aria-label="Adjust corner radius"]');
    const mvWrap =
      selBox.querySelector<HTMLElement>('[data-sn-move-anchor="true"]') ||
      document.querySelector<HTMLElement>('.sn-drag-move-bar');
    const mvBtn = mvWrap?.querySelector<HTMLElement>('button') || mvWrap;
    const tb = document.querySelector<HTMLElement>(
      '[data-sn-toolbar="true"], [aria-label="Selection formatting"], .sn-editor-hud'
    );
    const tbVisible = Boolean(
      tb && getComputedStyle(tb).visibility !== 'hidden' && getComputedStyle(tb).display !== 'none'
    );

    const rightRail = document.querySelector<HTMLElement>('[data-editor-rail="right"]');
    const rightPanel = document.querySelector<HTMLElement>('[data-editor-panel="inspector"]');
    const typeToolBtn = rightRail?.querySelector<HTMLElement>('button[aria-label="Typography"]');
    const typoPanelVisible = Boolean(
      (typeToolBtn && getComputedStyle(typeToolBtn).display !== 'none') ||
        rightPanel?.querySelector('[aria-label="Typography section"]')
    );
    const editScopeSelect = document.querySelector<HTMLSelectElement>('select[aria-label="Edit scope"]');
    const onlyOption = editScopeSelect
      ? Array.from(editScopeSelect.options).find((o) => o.value === 'only')
      : undefined;

    const disabledWithoutReason: string[] = [];
    const missingA11yNames: string[] = [];

    const controlsToCheck = Array.from(
      document.querySelectorAll<HTMLElement>(
        '[aria-label="Selected source element"] button, [aria-label="Selection formatting"] button, [aria-label="Selection formatting"] select, [data-editor-panel="inspector"] button, [data-editor-panel="inspector"] select, [data-editor-panel="inspector"] input, [data-editor-rail="right"] button'
      )
    );
    for (const ctrl of controlsToCheck) {
      const style = getComputedStyle(ctrl);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      const r = ctrl.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) continue;

      const label =
        ctrl.getAttribute('aria-label') ||
        ctrl.getAttribute('title') ||
        ctrl.textContent ||
        (ctrl instanceof HTMLInputElement ? ctrl.placeholder : '') ||
        '';
      if (!label.trim()) missingA11yNames.push(ctrl.outerHTML.slice(0, 90));

      const isDisabled =
        (ctrl as HTMLButtonElement).disabled === true || ctrl.getAttribute('aria-disabled') === 'true';
      if (isDisabled) {
        const reason =
          ctrl.getAttribute('title') ||
          ctrl.getAttribute('aria-description') ||
          ctrl.getAttribute('aria-label') ||
          '';
        if (reason.trim().length < 3) disabledWithoutReason.push(ctrl.outerHTML.slice(0, 90));
      }
    }

    return {
      selectionFound: true,
      file: selBox.dataset.snFile || '',
      line: selBox.dataset.snLine || '',
      col: selBox.dataset.snCol || '',
      tag: selBox.dataset.snTag || '',
      id: selBox.dataset.snId || undefined,
      instance: selBox.dataset.snInstance || undefined,
      selectionBoxRect: toBox(selBox.getBoundingClientRect()),
      selectionVariant: selBox.dataset.selectionVariant || '',
      selectionArchetype: selBox.dataset.snArchetype || selBox.dataset.selectionArchetype || '',
      selectionAspectLocked: selBox.dataset.aspectLocked === 'true',
      iframeRect,
      iframeScaleX,
      iframeScaleY,
      handles,
      mixedChromeCount: arcCount + barCount + legacyCornerDismissCount + (legacyCornerSliderCount > 0 ? 1 : 0),
      arcCount,
      barCount,
      legacyCornerDismissCount,
      legacyCornerSliderCount,
      radiusGrip: rgBtn
        ? {
            present: true,
            hitRect: toBox(rgBtn.getBoundingClientRect()),
            ariaLabel: rgBtn.getAttribute('aria-label') || rgBtn.getAttribute('title') || '',
          }
        : null,
      moveAnchor: mvBtn
        ? {
            present: true,
            buttonRect: toBox(mvBtn.getBoundingClientRect()),
            ariaLabel: mvBtn.getAttribute('aria-label') || mvBtn.getAttribute('title') || '',
          }
        : null,
      toolbar: tbVisible && tb
        ? { present: true, rect: toBox(tb.getBoundingClientRect()), ariaLabel: tb.getAttribute('aria-label') || '' }
        : null,
      inspector: {
        present: Boolean(rightRail || rightPanel),
        typographyVisible: typoPanelVisible,
        onlyScopeEnabled: Boolean(onlyOption && !onlyOption.disabled),
        disabledWithoutReason,
        missingA11yNames,
      },
      darkGuideIssues,
      viewport,
    };
  });

  if (!host.selectionFound) {
    return {
      found: false,
      reason: host.reason,
      targetTag: '',
      targetClasses: '',
      targetFile: '',
      targetLine: '',
      targetCol: '',
      targetComputed: {},
      targetHostRect: { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 },
      parentComputedDisplay: 'block',
      parentRect: null,
      hasNonTextChildren: false,
      selectionBoxRect: host.selectionBoxRect,
      selectionVariant: '',
      selectionArchetype: '',
      selectionAspectLocked: false,
      isTextLineWrapped: false,
      siblingOverlapsSelection: 0,
      handles: [],
      mixedChromeCount: 0,
      arcCount: 0,
      barCount: 0,
      legacyCornerDismissCount: 0,
      legacyCornerSliderCount: 0,
      radiusGrip: null,
      moveAnchor: null,
      toolbar: null,
      inspector: { ...host.inspector, computedDisplay: '' },
      darkGuideIssues: host.darkGuideIssues,
      viewport: host.viewport,
    };
  }

  let childData: ChildDomData | null = null;
  if (inIframeCanvas) {
    const childFrame = await getCanvasChildFrame(page);
    if (childFrame) {
      childData = await childFrame.evaluate(
        ({ file, line, col, instance, id }) => {
          const toBox = (r: DOMRect): RectBox => ({
            left: r.left,
            top: r.top,
            right: r.right,
            bottom: r.bottom,
            width: r.width,
            height: r.height,
          });
          const matches = Array.from(document.querySelectorAll<HTMLElement>('[data-source-file]')).filter((el) => {
            if (file && el.dataset.sourceFile !== file) return false;
            if (line && el.dataset.sourceLine !== line) return false;
            if (col && el.dataset.sourceColumn && el.dataset.sourceColumn !== col) return false;
            if (id && el.id !== id) return false;
            if (instance && el.dataset.slightnudgeCallsite !== instance) return false;
            return true;
          });
          const targetEl = matches[0] || null;
          if (!targetEl) {
            const emptyComputed: Record<string, string> = {};
            return {
              found: false,
              tag: '',
              classes: '',
              computed: emptyComputed,
              elRect: { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 },
              parentComputedDisplay: 'block',
              parentRect: null,
              hasNonTextChildren: false,
              isTextLineWrapped: false,
              siblingRects: [],
            };
          }
          const cs = getComputedStyle(targetEl);
          const parentEl = targetEl.parentElement;
          const parentCs = parentEl ? getComputedStyle(parentEl) : null;
          let isTextLineWrapped = false;
          if (document.createRange) {
            const range = document.createRange();
            range.selectNodeContents(targetEl);
            isTextLineWrapped = range.getClientRects().length > 1;
          }
          const siblingRects: RectBox[] = [];
          if (parentEl) {
            for (const sib of Array.from(parentEl.children)) {
              if (sib !== targetEl && sib instanceof HTMLElement) {
                const sr = sib.getBoundingClientRect();
                if (sr.width > 0 && sr.height > 0) siblingRects.push(toBox(sr));
              }
            }
          }
          return {
            found: true,
            tag: targetEl.tagName.toLowerCase(),
            classes: targetEl.getAttribute('class') || '',
            computed: {
              display: cs.display,
              position: cs.position,
              backgroundColor: cs.backgroundColor,
              backgroundImage: cs.backgroundImage,
              borderWidth: cs.borderWidth,
              borderTopWidth: cs.borderTopWidth,
              borderRightWidth: cs.borderRightWidth,
              borderBottomWidth: cs.borderBottomWidth,
              borderLeftWidth: cs.borderLeftWidth,
              borderStyle: cs.borderStyle,
              borderRadius: cs.borderRadius,
              parentDisplay: parentCs?.display || 'block',
            },
            elRect: toBox(targetEl.getBoundingClientRect()),
            parentComputedDisplay: parentCs?.display || 'block',
            parentRect: parentEl ? toBox(parentEl.getBoundingClientRect()) : null,
            hasNonTextChildren: Array.from(targetEl.children).some((c) => /^(svg|img|div|section|span|i)$/i.test(c.tagName)),
            isTextLineWrapped,
            siblingRects,
          };
        },
        { file: host.file, line: host.line, col: host.col, instance: host.instance || '', id: host.id || '' }
      );
    }
  } else {
    childData = await page.evaluate(
      ({ file, line, col, instance, id }) => {
        const toBox = (r: DOMRect): RectBox => ({
          left: r.left,
          top: r.top,
          right: r.right,
          bottom: r.bottom,
          width: r.width,
          height: r.height,
        });
        const matches = Array.from(document.querySelectorAll<HTMLElement>('.sn-preview-content [data-source-file]')).filter(
          (el) => {
            if (file && el.dataset.sourceFile !== file) return false;
            if (line && el.dataset.sourceLine !== line) return false;
            if (col && el.dataset.sourceColumn && el.dataset.sourceColumn !== col) return false;
            if (id && el.id !== id) return false;
            if (instance && el.dataset.slightnudgeCallsite !== instance) return false;
            return true;
          }
        );
        const targetEl = matches[0] || null;
        if (!targetEl) {
          const emptyComputed: Record<string, string> = {};
          return {
            found: false,
            tag: '',
            classes: '',
            computed: emptyComputed,
            elRect: { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 },
            parentComputedDisplay: 'block',
            parentRect: null,
            hasNonTextChildren: false,
            isTextLineWrapped: false,
            siblingRects: [],
          };
        }
        const cs = getComputedStyle(targetEl);
        const parentEl = targetEl.parentElement;
        const parentCs = parentEl ? getComputedStyle(parentEl) : null;
        let isTextLineWrapped = false;
        if (document.createRange) {
          const range = document.createRange();
          range.selectNodeContents(targetEl);
          isTextLineWrapped = range.getClientRects().length > 1;
        }
        const siblingRects: RectBox[] = [];
        if (parentEl) {
          for (const sib of Array.from(parentEl.children)) {
            if (sib !== targetEl && sib instanceof HTMLElement) {
              const sr = sib.getBoundingClientRect();
              if (sr.width > 0 && sr.height > 0) siblingRects.push(toBox(sr));
            }
          }
        }
        return {
          found: true,
          tag: targetEl.tagName.toLowerCase(),
          classes: targetEl.getAttribute('class') || '',
          computed: {
            display: cs.display,
            position: cs.position,
            backgroundColor: cs.backgroundColor,
            backgroundImage: cs.backgroundImage,
            borderWidth: cs.borderWidth,
            borderTopWidth: cs.borderTopWidth,
            borderRightWidth: cs.borderRightWidth,
            borderBottomWidth: cs.borderBottomWidth,
            borderLeftWidth: cs.borderLeftWidth,
            borderStyle: cs.borderStyle,
            borderRadius: cs.borderRadius,
            parentDisplay: parentCs?.display || 'block',
          },
          elRect: toBox(targetEl.getBoundingClientRect()),
          parentComputedDisplay: parentCs?.display || 'block',
          parentRect: parentEl ? toBox(parentEl.getBoundingClientRect()) : null,
          hasNonTextChildren: Array.from(targetEl.children).some((c) => /^(svg|img|div|section|span|i)$/i.test(c.tagName)),
          isTextLineWrapped,
          siblingRects,
        };
      },
      { file: host.file, line: host.line, col: host.col, instance: host.instance || '', id: host.id || '' }
    );
  }

  if (!childData || !childData.found) {
    return {
      found: false,
      reason: `Could not resolve DOM target ${host.file}:${host.line}`,
      targetTag: host.tag,
      targetClasses: '',
      targetFile: host.file,
      targetLine: host.line,
      targetCol: host.col,
      targetComputed: {},
      targetHostRect: { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 },
      parentComputedDisplay: 'block',
      parentRect: null,
      hasNonTextChildren: false,
      selectionBoxRect: host.selectionBoxRect,
      selectionVariant: host.selectionVariant,
      selectionArchetype: host.selectionArchetype,
      selectionAspectLocked: host.selectionAspectLocked,
      isTextLineWrapped: false,
      siblingOverlapsSelection: 0,
      handles: host.handles,
      mixedChromeCount: host.mixedChromeCount,
      arcCount: host.arcCount,
      barCount: host.barCount,
      legacyCornerDismissCount: host.legacyCornerDismissCount,
      legacyCornerSliderCount: host.legacyCornerSliderCount,
      radiusGrip: host.radiusGrip,
      moveAnchor: host.moveAnchor,
      toolbar: host.toolbar,
      inspector: { ...host.inspector, computedDisplay: '' },
      darkGuideIssues: host.darkGuideIssues,
      viewport: host.viewport,
    };
  }

  const ir = inIframeCanvas && host.iframeRect ? host.iframeRect : { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
  const sx = inIframeCanvas ? host.iframeScaleX : 1;
  const sy = inIframeCanvas ? host.iframeScaleY : 1;

  const mapBox = (r: RectBox): RectBox => ({
    left: ir.left + r.left * sx,
    top: ir.top + r.top * sy,
    right: ir.left + r.right * sx,
    bottom: ir.top + r.bottom * sy,
    width: r.width * sx,
    height: r.height * sy,
  });

  const targetHostRect = mapBox(childData.elRect);
  const parentHostRect = childData.parentRect ? mapBox(childData.parentRect) : null;

  let siblingOverlapsSelection = 0;
  for (const sr of childData.siblingRects) {
    const sHost = mapBox(sr);
    const inter = rectsOverlapArea(host.selectionBoxRect, sHost);
    const interTarget = rectsOverlapArea(targetHostRect, sHost);
    if (inter - interTarget > 4 && inter > Math.max(16, sHost.width * sHost.height * 0.25)) {
      siblingOverlapsSelection += 1;
    }
  }

  return {
    found: true,
    targetTag: childData.tag,
    targetClasses: childData.classes,
    targetFile: host.file,
    targetLine: host.line,
    targetCol: host.col,
    targetInstance: host.instance,
    targetComputed: childData.computed,
    targetHostRect,
    parentComputedDisplay: childData.parentComputedDisplay,
    parentRect: parentHostRect,
    hasNonTextChildren: childData.hasNonTextChildren,
    selectionBoxRect: host.selectionBoxRect,
    selectionVariant: host.selectionVariant,
    selectionArchetype: host.selectionArchetype,
    selectionAspectLocked: host.selectionAspectLocked,
    isTextLineWrapped: childData.isTextLineWrapped,
    siblingOverlapsSelection,
    handles: host.handles,
    mixedChromeCount: host.mixedChromeCount,
    arcCount: host.arcCount,
    barCount: host.barCount,
    legacyCornerDismissCount: host.legacyCornerDismissCount,
    legacyCornerSliderCount: host.legacyCornerSliderCount,
    radiusGrip: host.radiusGrip,
    moveAnchor: host.moveAnchor,
    toolbar: host.toolbar,
    inspector: { ...host.inspector, computedDisplay: childData.computed.display || '' },
    darkGuideIssues: host.darkGuideIssues,
    viewport: host.viewport,
  };
}

class SweepRecorder {
  failures: SweepFailure[] = [];
  private screenshotCounts = new Map<string, number>();

  async record(
    page: Page | null,
    failure: Omit<SweepFailure, 'severity' | 'screenshotPath'>
  ): Promise<void> {
    const severity = inferSeverity(failure.invariantId);
    const clusterKey = `${failure.invariantId}::${failure.fingerprint}`;
    const shotCount = this.screenshotCounts.get(clusterKey) || 0;
    let screenshotPath: string | undefined;

    if (page && shotCount < 2) {
      try {
        fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
        const safeName = `${failure.invariantId}-${failure.fingerprint.replace(/[^a-z0-9._-]+/gi, '_')}-${shotCount + 1}.png`;
        const fullPath = path.join(SCREENSHOT_DIR, safeName);
        await page.screenshot({ path: fullPath });
        screenshotPath = `docs/editor/sweep/screenshots/${safeName}`;
        this.screenshotCounts.set(clusterKey, shotCount + 1);
      } catch {}
    }

    this.failures.push({ ...failure, severity, screenshotPath });
  }
}

async function auditMeasurement(
  m: LiveChromeMeasurement,
  ctx: {
    page: Page;
    recorder: SweepRecorder;
    target: string;
    route: string;
    matrixLabel: string;
    zoom: number;
    width: number;
    theme: 'light' | 'dark';
    isLegacyOverlay?: boolean;
  }
): Promise<number> {
  let checks = 0;
  const elemDesc = `<${m.targetTag}> (${m.targetFile}:${m.targetLine})`;
  const recordFail = async (invariantId: string, fingerprint: string, message: string, extra?: Record<string, unknown>) => {
    await ctx.recorder.record(ctx.page, {
      invariantId,
      fingerprint,
      target: ctx.target,
      route: ctx.route,
      matrix: ctx.matrixLabel,
      elementSummary: elemDesc,
      message,
      geometry: {
        sel: m.selectionBoxRect,
        target: m.targetHostRect,
        zoom: ctx.zoom,
        width: ctx.width,
        theme: ctx.theme,
        ...extra,
      },
    });
  };

  if (!m.found) {
    checks += 1;
    await recordFail('INV-01', 'selection.box-missing', m.reason || 'Selection box or target element missing');
    return checks;
  }

  // 1. Border box alignment (INV-01, INV-07, INV-08)
  checks += 1;
  const dl = Math.abs(m.selectionBoxRect.left - m.targetHostRect.left);
  const dt = Math.abs(m.selectionBoxRect.top - m.targetHostRect.top);
  const dw = Math.abs(m.selectionBoxRect.width - m.targetHostRect.width);
  const dh = Math.abs(m.selectionBoxRect.height - m.targetHostRect.height);
  const maxErr = Math.max(dl, dt, dw, dh);
  if (maxErr > 0.5) {
    const fp = m.selectionBoxRect.height - m.targetHostRect.height > 4
      ? 'selection.box-taller-than-content'
      : ctx.zoom !== 1
        ? 'selection.zoom-drift'
        : m.isTextLineWrapped
          ? 'selection.wrapped-text-overhang'
          : 'selection.box-mismatch';
    const inv = m.isTextLineWrapped ? 'INV-08' : ctx.zoom !== 1 ? 'INV-07' : 'INV-01';
    await recordFail(inv, fp, `Selection box drift ${maxErr.toFixed(2)}px (dl=${dl.toFixed(2)}, dt=${dt.toFixed(2)}, dw=${dw.toFixed(2)}, dh=${dh.toFixed(2)})`);
  }

  // 2. Sibling overhang check (INV-08)
  checks += 1;
  if (m.siblingOverlapsSelection > 0) {
    await recordFail('INV-08', 'selection.encloses-sibling', `Selection box unexpectedly encloses ${m.siblingOverlapsSelection} sibling element(s)`);
  }

  const expected = capabilitiesFor(
    {
      tag: m.targetTag,
      classes: m.targetClasses,
      computed: m.targetComputed,
      rect: {
        width: m.targetHostRect.width / ctx.zoom,
        height: m.targetHostRect.height / ctx.zoom,
        top: m.targetHostRect.top,
        left: m.targetHostRect.left,
      },
      hasNonTextChildren: m.hasNonTextChildren,
      instance: m.targetInstance,
      parentLayout: m.parentRect
        ? {
            display: m.parentComputedDisplay,
            rect: { width: m.parentRect.width / ctx.zoom, height: m.parentRect.height / ctx.zoom },
          }
        : undefined,
    },
    { zoom: ctx.zoom, viewportWidth: ctx.width, theme: ctx.theme, usesDrafts: !ctx.isLegacyOverlay }
  );

  // 3. Handle set by archetype (INV-09..12)
  checks += 1;
  const actualDirs = m.handles.map((h) => h.dir).sort();
  const expectedDirs = [...expected.handles.visible].sort();
  if (!ctx.isLegacyOverlay) {
    if (actualDirs.join(',') !== expectedDirs.join(',')) {
      const inv =
        expected.archetype === 'text'
          ? 'INV-09'
          : expected.archetype === 'media'
            ? 'INV-10'
            : expected.archetype === 'full-width-section'
              ? 'INV-11'
              : 'INV-12';
      await recordFail(
        inv,
        `handles.${expected.archetype}-mismatch`,
        `Expected handles [${expectedDirs.join(',')}] for ${expected.archetype} <${m.targetTag}>, rendered [${actualDirs.join(',')}]`
      );
    }
  } else {
    if (m.legacyCornerSliderCount > 0 && expected.archetype === 'text') {
      await recordFail('INV-09', 'handles.text-shows-legacy-corner-slider', 'Legacy overlay renders corner slider on text element');
    }
  }

  // 4. Radius grip bg/border gate (INV-13)
  checks += 1;
  const hasBgBorder = hasVisibleBackgroundOrBorder(m.targetComputed);
  if (m.radiusGrip?.present && !hasBgBorder) {
    await recordFail('INV-13', 'handles.radius-grip-without-bg-border', 'Radius grip rendered on element without background or border');
  }
  if (m.legacyCornerDismissCount > 0 && !hasBgBorder) {
    await recordFail('INV-13', 'handles.legacy-hollow-dismiss-circle', 'Hollow dismiss circle rendered on element without background');
  }

  // 5. Unified single handle family & rest-state uniformity (INV-14, INV-15)
  checks += 1;
  if (m.mixedChromeCount > 0) {
    await recordFail(
      'INV-14',
      'handles.mixed-handle-styles',
      `Mixed handle styles present: arc=${m.arcCount}, edgeBar=${m.barCount}, sn-corner-dismiss=${m.legacyCornerDismissCount}, sn-corner-slider=${m.legacyCornerSliderCount}`
    );
  }

  checks += 1;
  const dotSizes = m.handles.filter((h) => h.dotRect).map((h) => h.dotRect!);
  if (dotSizes.length > 1) {
    const widths = dotSizes.map((d) => d.width);
    const heights = dotSizes.map((d) => d.height);
    if (Math.max(...widths) - Math.min(...widths) > 0.5 || Math.max(...heights) - Math.min(...heights) > 0.5) {
      await recordFail('INV-15', 'handles.non-uniform-idle-size', 'Handle dots do not have uniform rest-state dimensions');
    }
    const shadowed = m.handles.filter((h) => h.dotBoxShadow && h.dotBoxShadow !== 'none');
    if (shadowed.length > 0) {
      await recordFail('INV-15', 'handles.idle-halo', `Handle(s) [${shadowed.map((s) => s.dir).join(',')}] show idle box-shadow halo without hover/drag`);
    }
  }

  // 6. Hit area >= 16px & zero overlap (INV-16, INV-17)
  checks += 1;
  for (const h of m.handles) {
    if (h.hitRect.width < 15.9 || h.hitRect.height < 15.9) {
      await recordFail('INV-16', 'handles.hit-area-too-small', `Handle '${h.dir}' hit box ${h.hitRect.width.toFixed(1)}x${h.hitRect.height.toFixed(1)} < 16px`);
    }
  }

  checks += 1;
  const dots = m.handles.filter((h) => h.dotRect).map((h) => ({ dir: h.dir, r: h.dotRect! }));
  for (let i = 0; i < dots.length; i++) {
    for (let j = i + 1; j < dots.length; j++) {
      if (rectsOverlapArea(dots[i].r, dots[j].r) > 0.5) {
        await recordFail('INV-17', 'handles.dot-overlap', `Handles '${dots[i].dir}' and '${dots[j].dir}' overlap visually`);
      }
    }
  }

  // 7. Side < 40px edge handle suppression (INV-18)
  checks += 1;
  if (m.selectionBoxRect.width < 40 && (actualDirs.includes('n') || actualDirs.includes('s'))) {
    await recordFail('INV-18', 'handles.short-edge-not-suppressed', `Top/bottom handle rendered on width ${m.selectionBoxRect.width.toFixed(1)}px < 40px`);
  }
  if (m.selectionBoxRect.height < 40 && (actualDirs.includes('w') || actualDirs.includes('e'))) {
    await recordFail('INV-18', 'handles.short-edge-not-suppressed', `Left/right handle rendered on height ${m.selectionBoxRect.height.toFixed(1)}px < 40px`);
  }

  // 8. Overlays inside viewport & dark guides & toolbar/move clearance (INV-20, INV-22, INV-23, INV-24)
  checks += 1;
  if (m.darkGuideIssues.length > 0) {
    await recordFail('INV-22', 'overlays.dark-guide-lines', `Dark/gray guide CSS detected: ${m.darkGuideIssues[0]}`);
  }

  if (m.moveAnchor?.present && m.moveAnchor.buttonRect) {
    checks += 1;
    const mr = m.moveAnchor.buttonRect;
    if (mr.top < m.selectionBoxRect.top && mr.bottom > m.selectionBoxRect.top - 1) {
      await recordFail(
        'INV-24',
        'overlays.move-grip-on-outline',
        `Move grip (${mr.top.toFixed(1)}..${mr.bottom.toFixed(1)}) straddles selection top outline (${m.selectionBoxRect.top.toFixed(1)})`
      );
    }
    for (const h of m.handles) {
      if (h.dotRect && rectsOverlapArea(mr, h.dotRect) > 1) {
        await recordFail('INV-17', 'handles.move-grip-overlap', `Move grip overlaps handle '${h.dir}'`);
      }
    }
  }

  if (m.toolbar?.present && m.toolbar.rect) {
    checks += 1;
    const tr = m.toolbar.rect;
    if (tr.left < -1 || tr.top < -1 || tr.right > m.viewport.width + 1 || tr.bottom > m.viewport.height + 1) {
      await recordFail('INV-20', 'overlays.toolbar-out-of-viewport', `Toolbar clipped outside viewport [${tr.left.toFixed(1)}, ${tr.top.toFixed(1)}, ${tr.right.toFixed(1)}, ${tr.bottom.toFixed(1)}]`);
    }
    for (const h of m.handles) {
      const checkRect = h.dotRect || h.hitRect;
      if (rectsOverlapArea(tr, checkRect) > 2) {
        await recordFail('INV-23', 'overlays.toolbar-obstructs-handle', `Toolbar overlaps handle '${h.dir}'`);
      }
    }
  }

  // 9. Inspector dock applicability & a11y (INV-29, INV-47, INV-50)
  if (m.inspector.present) {
    checks += 1;
    if (m.inspector.typographyVisible !== expected.inspector.tools.type.visible) {
      await recordFail(
        'INV-29',
        'controls.typography-visibility-mismatch',
        `Typography tool visible=${m.inspector.typographyVisible} on <${m.targetTag}>; expected ${expected.inspector.tools.type.visible}`
      );
    }
  }

  checks += 1;
  if (m.inspector.missingA11yNames.length > 0) {
    await recordFail('INV-47', 'accessibility.missing-name', `Control missing accessible name: ${m.inspector.missingA11yNames[0]}`);
  }
  if (m.inspector.disabledWithoutReason.length > 0) {
    await recordFail('INV-50', 'accessibility.disabled-without-reason', `Disabled control lacks plain reason: ${m.inspector.disabledWithoutReason[0]}`);
  }

  return checks;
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
      const diag = await page.evaluate(() => ({
        url: location.href,
        alerts: Array.from(document.querySelectorAll('[role="alert"]')).map((e) => e.textContent?.trim()),
        statuses: Array.from(document.querySelectorAll('[role="status"]')).map((e) => e.textContent?.trim()),
        previewSummary: document.querySelector('[aria-label="Actual project preview"], [aria-label="Actual project"]')?.getAttribute('data-source-ready'),
      })).catch(() => ({}));
      console.error('[sweep] waitForEditorReady failed:', JSON.stringify(diag));
      throw err;
    }
  }
  const child = await getCanvasChildFrame(page);
  if (child) {
    await child.waitForSelector('[data-source-file]', { timeout: timeoutMs });
  }
  await page.waitForTimeout(150);
}

async function waitForUiSettle(page: Page, ms = 85): Promise<void> {
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  if (ms > 0) await page.waitForTimeout(ms);
}

async function setPreviewWidth(page: Page, width: number): Promise<void> {
  const settingsBtn = page.locator('[data-editor-rail="right"] button[aria-label="Canvas settings and responsive viewport"]');
  if ((await settingsBtn.count()) && !(await page.locator('[data-editor-panel="inspector"][data-dock-visible="true"] input[aria-label="Preview width"]').count())) {
    await settingsBtn.click();
    await waitForUiSettle(page, 60);
  } else if (!(await page.locator('[data-editor-panel="inspector"][data-dock-visible="true"] input[aria-label="Preview width"]').count())) {
    const closeRight = page.locator('[data-editor-panel="inspector"][data-dock-visible="true"] button[aria-label="Close panel"]');
    if (await closeRight.count()) {
      await closeRight.first().click();
      await waitForUiSettle(page, 60);
      if (await settingsBtn.count()) {
        await settingsBtn.click();
        await waitForUiSettle(page, 60);
      }
    }
  }
  const widthInput = page.locator('input[aria-label="Preview width"]');
  if (await widthInput.count()) {
    await widthInput.fill(String(width));
    await widthInput.press('Enter');
    await waitForUiSettle(page, 180);
  }
}

async function setThemeVariant(page: Page, theme: 'light' | 'dark'): Promise<void> {
  const statesBtn = page.locator('[data-editor-rail="right"] button[aria-label="States"]');
  const closeRight = page.locator('[data-editor-panel="inspector"][data-dock-visible="true"] button[aria-label="Close panel"]');
  if (!(await statesBtn.count()) && (await closeRight.count())) {
    await closeRight.first().click();
    await waitForUiSettle(page, 60);
  }
  if (await statesBtn.count()) {
    await statesBtn.click();
    await waitForUiSettle(page, 60);
  }
  const label = theme === 'dark' ? 'Dark' : 'Default';
  const btn = page.locator(`[data-editor-panel="inspector"] button`, { hasText: label }).first();
  if (await btn.count()) {
    await btn.click();
    await waitForUiSettle(page, 80);
  }
}

async function setCanvasZoom(page: Page, zoom: number): Promise<void> {
  const zoomSelect = page.locator('select[aria-label="Canvas zoom"]');
  if (await zoomSelect.count()) {
    await zoomSelect.selectOption(String(zoom));
    await waitForUiSettle(page, 90);
  }
}

async function run(): Promise<void> {
  const startedAt = Date.now();
  const realBefore = snapshot(ROOT_DIR);
  const rng = createRng(DETERMINISTIC_SEED);
  const recorder = new SweepRecorder();

  let selectionChecks = 0;
  let elementsEnumerated = 0;
  let handleDragEscapeProbes = 0;
  let realEditAttempted = 0;
  let realEditCommitted = 0;
  let realEditRefused = 0;
  let undoExactVerified = 0;
  let controlProbes = 0;
  const targetsCovered: string[] = [];

  if (fs.existsSync(SCREENSHOT_DIR)) fs.rmSync(SCREENSHOT_DIR, { recursive: true, force: true });
  fs.mkdirSync(SWEEP_OUT_DIR, { recursive: true });

  const env = await bootSweepEnvironment();
  let browser: Browser | null = null;
  let context: BrowserContext | null = null;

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

    const saasRepo = env.repos.find((r) => r.id === 'saas-sample')!;
    const controlRepo = env.repos.find((r) => r.id === 'm0-control-lab')!;
    const overfitRepo = env.repos.find((r) => r.id === 'm0-overfit-lab')!;

    const editorTargets = QUICK_MODE
      ? [
          { name: 'saas-sample', url: `${env.hostUrl}/editor/saas-sample?view=full&panel=layers&preview=${encodeURIComponent(saasRepo.baseUrl)}`, repoDir: saasRepo.dir },
          { name: 'm0-control-lab', url: `${env.hostUrl}/editor/m0-control-lab?view=full&panel=layers&preview=${encodeURIComponent(controlRepo.baseUrl)}`, repoDir: controlRepo.dir },
          { name: 'm0-overfit-lab', url: `${env.hostUrl}/editor/m0-overfit-lab?view=full&panel=layers&preview=${encodeURIComponent(overfitRepo.baseUrl)}`, repoDir: overfitRepo.dir },
          { name: 'editor-fixture-1', url: `${env.hostUrl}/editor?view=full&panel=layers`, repoDir: undefined, pageTitle: 'Product overview' },
        ]
      : [
          { name: 'saas-sample', url: `${env.hostUrl}/editor/saas-sample?view=full&panel=layers&preview=${encodeURIComponent(saasRepo.baseUrl)}`, repoDir: saasRepo.dir },
          { name: 'm0-control-lab', url: `${env.hostUrl}/editor/m0-control-lab?view=full&panel=layers&preview=${encodeURIComponent(controlRepo.baseUrl)}`, repoDir: controlRepo.dir },
          { name: 'm0-overfit-lab', url: `${env.hostUrl}/editor/m0-overfit-lab?view=full&panel=layers&preview=${encodeURIComponent(overfitRepo.baseUrl)}`, repoDir: overfitRepo.dir },
          { name: 'editor-fixture-1', url: `${env.hostUrl}/editor?view=full&panel=layers`, repoDir: undefined, pageTitle: 'Product Overview' },
          { name: 'editor-fixture-2', url: `${env.hostUrl}/editor?view=full&panel=layers`, repoDir: undefined, pageTitle: 'Feature Section' },
          { name: 'editor-fixture-3', url: `${env.hostUrl}/editor?view=full&panel=layers`, repoDir: undefined, pageTitle: 'Pricing Panel' },
          { name: 'editor-fixture-4', url: `${env.hostUrl}/editor?view=full&panel=layers`, repoDir: undefined, pageTitle: 'Customer Cards' },
          { name: 'editor-fixture-5', url: `${env.hostUrl}/editor?view=full&panel=layers`, repoDir: undefined, pageTitle: 'Responsive Layout' },
        ];

    const zooms = [0.5, 1, 2];
    const widths = QUICK_MODE ? [375, 1280] : [375, 768, 1280, 1536];
    const themes: Array<'light' | 'dark'> = ['light', 'dark'];

    // ── STAGE A: Enumerate & sweep connected apps + editor fixtures across zooms/widths/themes ──
    for (const target of editorTargets) {
      console.log(`[sweep] Stage A target=${target.name} elapsed=${((Date.now() - startedAt) / 1000).toFixed(1)}s`);
      targetsCovered.push(target.name);
      await page.goto(target.url, { waitUntil: 'domcontentloaded' });
      await waitForEditorReady(page);

      if (target.pageTitle && !target.name.endsWith('fixture-1')) {
        await ensureLayersOpen(page);
        const pagesTab = page.locator('[data-editor-panel="layers"] button[aria-label="Pages"]');
        if (await pagesTab.count()) {
          await pagesTab.click();
          await waitForUiSettle(page, 60);
          const pageBtn = page.locator('[data-editor-panel="layers"] button', { hasText: target.pageTitle }).first();
          if (await pageBtn.count()) {
            await pageBtn.click();
            await waitForUiSettle(page, 250);
          }
          await page.locator('[data-editor-panel="layers"] button[aria-label="Layers"]').click().catch(() => {});
          await waitForEditorReady(page);
        }
      }

      const layerCount = await page.locator('[aria-label="Source layers"] button[aria-pressed]:not([disabled])').count();
      elementsEnumerated += await page.locator('[aria-label="Source layers"] button[aria-pressed]').count();

      const baseLayerLimit = QUICK_MODE ? Math.min(layerCount, 10) : layerCount;
      const cohortIndices: number[] = [];
      const seenArchetypeTags = new Set<string>();

      for (let i = 0; i < baseLayerLimit; i++) {
        await ensureLayersOpen(page);
        const btn = page.locator('[aria-label="Source layers"] button[aria-pressed]:not([disabled])').nth(i);
        if (!(await btn.count()) || !(await btn.isEnabled())) continue;
        await btn.click();
        await waitForUiSettle(page, 70);

        const m = await measureActiveSelection(page, true);
        selectionChecks += await auditMeasurement(m, {
          page,
          recorder,
          target: target.name,
          route: target.url,
          matrixLabel: 'z=100% w=1280 light [layers]',
          zoom: 1,
          width: 1280,
          theme: 'light',
        });

        const keySig = `${m.selectionArchetype}:${m.targetTag}:${m.targetComputed.backgroundColor === 'transparent' ? 'nobg' : 'bg'}`;
        if (!seenArchetypeTags.has(keySig) && cohortIndices.length < (QUICK_MODE ? 5 : 4)) {
          seenArchetypeTags.add(keySig);
          cohortIndices.push(i);
        }

        // Canvas click parity check (INV-06) using cross-origin contentFrame
        if (i < (QUICK_MODE ? 4 : 12) && m.found && m.targetHostRect.width >= 6 && m.targetHostRect.height >= 6) {
          const child = await getCanvasChildFrame(page);
          const iframeMeta = await page.evaluate(() => {
            const iframe = document.querySelector<HTMLIFrameElement>('[data-selection-artboard] iframe');
            if (!iframe) return null;
            const r = iframe.getBoundingClientRect();
            return { left: r.left, top: r.top, sx: iframe.offsetWidth > 0 ? r.width / iframe.offsetWidth : 1, sy: iframe.offsetHeight > 0 ? r.height / iframe.offsetHeight : 1 };
          });
          if (child && iframeMeta) {
            const cx = m.targetHostRect.left + m.targetHostRect.width / 2;
            const cy = m.targetHostRect.top + m.targetHostRect.height / 2;
            const ix = (cx - iframeMeta.left) / iframeMeta.sx;
            const iy = (cy - iframeMeta.top) / iframeMeta.sy;
            const canClickCenter = await child.evaluate(
              ({ px, py, file, line }) => {
                if (px < 0 || py < 0 || px > document.documentElement.clientWidth || py > window.innerHeight) return false;
                const hit = document.elementFromPoint(px, py);
                const interactive = hit?.closest<HTMLElement>('a[data-source-file], button[data-source-file]');
                const matched = interactive || hit?.closest<HTMLElement>('[data-source-file]');
                return Boolean(matched && matched.dataset.sourceFile === file && (!line || matched.dataset.sourceLine === line));
              },
              { px: ix, py: iy, file: m.targetFile, line: m.targetLine }
            );

            if (canClickCenter && cx >= 0 && cy >= 0 && cx <= m.viewport.width && cy <= m.viewport.height) {
              const collapseBtn = page.locator('[data-editor-panel="layers"][data-dock-visible="true"] button[aria-label="Collapse to rail"]');
              if (await collapseBtn.count()) {
                await collapseBtn.first().click();
                await waitForUiSettle(page, 60);
              }
              const clearBtn = page.locator('button[title*="Click to deselect"]').first();
              if (await clearBtn.count()) {
                await clearBtn.click();
                await waitForUiSettle(page, 50);
              }
              const occludedByDock = await page.evaluate(
                ({ x, y }) => {
                  const hit = document.elementFromPoint(x, y);
                  return Boolean(hit && hit.closest('header, [data-editor-panel], [data-editor-rail], [data-sn-hud]'));
                },
                { x: cx, y: cy }
              );
              if (!occludedByDock) {
                await page.mouse.click(cx, cy);
                await waitForUiSettle(page, 90);
                const clickedM = await measureActiveSelection(page, true);
                selectionChecks += 1;
                if (!clickedM.found || clickedM.targetFile !== m.targetFile || clickedM.targetLine !== m.targetLine) {
                  await recorder.record(page, {
                    invariantId: 'INV-06',
                    fingerprint: 'selection.layers-canvas-mismatch',
                    target: target.name,
                    route: target.url,
                    matrix: 'canvas-click',
                    elementSummary: `<${m.targetTag}> (${m.targetFile}:${m.targetLine})`,
                    message: `Canvas click selected (${clickedM.targetFile}:${clickedM.targetLine}) instead of Layers selection (${m.targetFile}:${m.targetLine})`,
                  });
                }
              }
            }
          }
        }
      }

      // Scroll invariant check (INV-04)
      if (cohortIndices.length > 0) {
        await ensureLayersOpen(page);
        await page.locator('[aria-label="Source layers"] button[aria-pressed]:not([disabled])').nth(cohortIndices[0]).click();
        await waitForUiSettle(page, 70);
        await page.evaluate(() => {
          const scroller = document.querySelector<HTMLElement>('[data-canvas-stage], [data-editor-canvas]');
          if (scroller) scroller.scrollTop = 140;
        });
        const child = await getCanvasChildFrame(page);
        if (child) await child.evaluate(() => window.scrollTo(0, 140)).catch(() => {});
        await waitForUiSettle(page, 100);

        const scrolledM = await measureActiveSelection(page, true);
        selectionChecks += 1;
        if (scrolledM.found) {
          const scrollErr = Math.max(
            Math.abs(scrolledM.selectionBoxRect.left - scrolledM.targetHostRect.left),
            Math.abs(scrolledM.selectionBoxRect.top - scrolledM.targetHostRect.top),
            Math.abs(scrolledM.selectionBoxRect.width - scrolledM.targetHostRect.width),
            Math.abs(scrolledM.selectionBoxRect.height - scrolledM.targetHostRect.height)
          );
          if (scrollErr > 0.5) {
            await recorder.record(page, {
              invariantId: 'INV-04',
              fingerprint: 'selection.stale-after-scroll',
              target: target.name,
              route: target.url,
              matrix: 'scroll dy=140',
              elementSummary: `<${scrolledM.targetTag}> (${scrolledM.targetFile}:${scrolledM.targetLine})`,
              message: `Selection box stale by ${scrollErr.toFixed(2)}px immediately after scroll`,
              geometry: { sel: scrolledM.selectionBoxRect, target: scrolledM.targetHostRect },
            });
          }
        }
        await page.evaluate(() => {
          const scroller = document.querySelector<HTMLElement>('[data-canvas-stage], [data-editor-canvas]');
          if (scroller) scroller.scrollTop = 0;
        });
        if (child) await child.evaluate(() => window.scrollTo(0, 0)).catch(() => {});
        await waitForUiSettle(page, 50);
      }

      // Full Matrix Sweep across Zoom x Width x Theme on archetype cohort
      const targetWidths = target.name.startsWith('editor-fixture-') && target.name !== 'editor-fixture-1' ? [375, 1280] : widths;
      const targetZooms = target.name.startsWith('editor-fixture-') && target.name !== 'editor-fixture-1' ? [0.5, 2] : zooms;
      for (const theme of themes) {
        await setThemeVariant(page, theme);
        for (const width of targetWidths) {
          await setPreviewWidth(page, width);
          for (const zoom of targetZooms) {
            await setCanvasZoom(page, zoom);
            const sampleLimit = QUICK_MODE
              ? cohortIndices.slice(0, 3)
              : target.name.startsWith('editor-fixture-') && target.name !== 'editor-fixture-1'
                ? cohortIndices.slice(0, 2)
                : cohortIndices;
            await ensureLayersOpen(page);
            for (const idx of sampleLimit) {
              await page.locator('[aria-label="Source layers"] button[aria-pressed]:not([disabled])').nth(idx).click();
              await waitForUiSettle(page, 60);
              const m = await measureActiveSelection(page, true);
              selectionChecks += await auditMeasurement(m, {
                page,
                recorder,
                target: target.name,
                route: target.url,
                matrixLabel: `z=${Math.round(zoom * 100)}% w=${width} ${theme}`,
                zoom,
                width,
                theme,
              });
            }
          }
        }
      }

      // Restore light / 1280 / zoom=1 before probes
      await setThemeVariant(page, 'light');
      await setPreviewWidth(page, 1280);
      await setCanvasZoom(page, 1);

      // ── STAGE B: Handle Probe (1-4 px drag + Escape -> 0 network writes, clean overlay) ──
      const writeRequests: string[] = [];
      const onReq = (req: { url: () => string; method: () => string; postData?: () => string | null }) => {
        if (req.method() !== 'GET' && /\/api\/slightnudge\/(edit|commit|restore|preview)/.test(req.url())) {
          const raw = typeof req.postData === 'function' ? req.postData() : null;
          let meta = '';
          if (raw && req.url().includes('/api/slightnudge/preview')) {
            try {
              const parsed = JSON.parse(raw) as { operation?: string; kind?: string; property?: string };
              if (parsed.operation === 'inspect') return; // Read-only source metadata query (no draft/file mutation)
              meta = ` (${parsed.kind || 'unknown'}:${parsed.property || parsed.operation || ''})`;
            } catch {}
          }
          writeRequests.push(`${req.method()} ${req.url()}${meta}`);
        }
      };
      page.on('request', onReq);

      const stageBCap = QUICK_MODE ? 3 : target.name.startsWith('editor-fixture-') && target.name !== 'editor-fixture-1' ? 2 : 5;
      for (const idx of cohortIndices.slice(0, stageBCap)) {
        await ensureLayersOpen(page, target.url);
        const targetLayerBtn = page.locator('[aria-label="Source layers"] button[aria-pressed]:not([disabled])').nth(idx);
        if (!(await targetLayerBtn.count()) || !(await targetLayerBtn.isEnabled())) continue;
        await targetLayerBtn.click();
        await waitForUiSettle(page, 60);
        // Collapse open floating panels back to their rails so handles cannot be occluded during drags.
        const collapseLeft = page.locator('[data-editor-panel="layers"][data-dock-visible="true"] button[aria-label="Collapse to rail"]');
        if (await collapseLeft.count()) await collapseLeft.first().click();
        const closeRight = page.locator('[data-editor-panel="inspector"][data-dock-visible="true"] button[aria-label="Close panel"]');
        if (await closeRight.count()) await closeRight.first().click();
        await waitForUiSettle(page, 60);

        const handles = page.locator('[data-sn-selection-box="true"] button[data-handle-dir]');
        const hCount = await handles.count();
        for (let h = 0; h < hCount; h++) {
          const liveCount = await handles.count();
          if (liveCount <= h) {
            await recorder.record(page, {
              invariantId: 'INV-21',
              fingerprint: 'overlays.escape-dropped-handles',
              target: target.name,
              route: target.url,
              matrix: `handle-index=${h} escape-probe`,
              elementSummary: `layer ${idx}`,
              message: `Expected >= ${h + 1} handles after prior Escape cancel, found ${liveCount} (selection/handles dropped)`,
            });
            break;
          }
          const handleEl = handles.nth(h);
          await handleEl.scrollIntoViewIfNeeded().catch(() => {});
          const dir = (await handleEl.getAttribute('data-handle-dir')) || 'e';
          const box = await handleEl.boundingBox();
          const vp = page.viewportSize() || { width: 1520, height: 960 };
          if (!box) continue;
          const sx = box.x + box.width / 2;
          const sy = box.y + box.height / 2;
          if (sy < 46 || sy > vp.height - 4 || sx < 4 || sx > vp.width - 4) continue;
          const hitSelf = await page.evaluate(
            ({ x, y, d }) => {
              const hit = document.elementFromPoint(x, y);
              return Boolean(hit && hit.closest(`button[data-handle-dir="${d}"]`));
            },
            { x: sx, y: sy, d: dir }
          );
          if (!hitSelf) continue;

          writeRequests.length = 0;
          await page.mouse.move(sx, sy);
          await page.mouse.down();
          await page.mouse.move(sx + 2, sy + 2, { steps: 2 });
          await page.keyboard.press('Escape');
          await page.mouse.up().catch(() => {});
          await waitForUiSettle(page, 80);

          const leftStranded = await page.evaluate(() => {
            const rail = document.querySelector('[data-editor-rail="left"][data-dock-visible="true"]');
            const panel = document.querySelector('[data-editor-panel="layers"][data-dock-visible="true"]');
            return !rail && !panel;
          });
          if (leftStranded) {
            await recorder.record(page, {
              invariantId: 'INV-21',
              fingerprint: 'overlays.escape-strands-left-dock',
              target: target.name,
              route: target.url,
              matrix: `handle=${dir} escape-probe`,
              elementSummary: `handle ${dir} at layer ${idx}`,
              message: `Escape during handle probe stranded the LeftToolDock (both rail and panel hidden with no re-open control)`,
            });
            break;
          }

          handleDragEscapeProbes += 1;
          if (writeRequests.length > 0) {
            await recorder.record(page, {
              invariantId: 'INV-39',
              fingerprint: 'writes.dirty-on-cancel',
              target: target.name,
              route: target.url,
              matrix: `handle=${dir} escape-probe`,
              elementSummary: `handle ${dir} at layer ${idx}`,
              message: `1-4px handle drag + Escape triggered write API request(s): ${writeRequests.join(', ')}`,
            });
          }

          const leftover = await page.evaluate(() => {
            return document.querySelectorAll('.sn-drop-line, [data-sn-drag-preview], [data-resizing="true"]').length;
          });
          if (leftover > 0) {
            await recorder.record(page, {
              invariantId: 'INV-21',
              fingerprint: 'overlays.leftover-after-cancel',
              target: target.name,
              route: target.url,
              matrix: `handle=${dir} escape-probe`,
              elementSummary: `handle ${dir} at layer ${idx}`,
              message: `${leftover} active drag/guide overlay node(s) leftover after Escape cancel`,
            });
          }
        }
      }
      page.off('request', onReq);
    }

    // ── STAGE A.2: Legacy Fixture Overlay Routes (/fixtures/1..5) ──
    const legacyRoutes = QUICK_MODE ? ['/fixtures/1'] : ['/fixtures/1', '/fixtures/2', '/fixtures/3', '/fixtures/4', '/fixtures/5'];
    for (const route of legacyRoutes) {
      targetsCovered.push(`legacy:${route}`);
      await page.goto(`${env.hostUrl}${route}`, { waitUntil: 'load' });
      await page.waitForSelector('.sn-preview-content [data-source-file]', { timeout: 20000 });
      await waitForUiSettle(page, 400);

      const nodeCount = await page.locator('.sn-preview-content [data-source-file]').count();
      elementsEnumerated += nodeCount;
      let audited = 0;
      const limit = QUICK_MODE ? 5 : 12;
      for (let i = 0; i < nodeCount && audited < limit; i++) {
        const el = page.locator('.sn-preview-content [data-source-file]').nth(i);
        const isClickable = await el.evaluate((node) => {
          const cs = getComputedStyle(node);
          return cs.pointerEvents !== 'none' && cs.display !== 'none' && cs.visibility !== 'hidden';
        }).catch(() => false);
        if (!isClickable) continue;
        await el.scrollIntoViewIfNeeded().catch(() => {});
        const r = await el.boundingBox();
        if (!r || r.width < 4 || r.height < 4) continue;
        audited += 1;
        await page.mouse.click(r.x + r.width / 2, r.y + Math.min(r.height / 2, 12));
        await waitForUiSettle(page, 120);
        const m = await measureActiveSelection(page, false);
        selectionChecks += await auditMeasurement(m, {
          page,
          recorder,
          target: `legacy:${route}`,
          route,
          matrixLabel: 'z=100% w=1520 light [legacy]',
          zoom: 1,
          width: 1520,
          theme: 'light',
          isLegacyOverlay: true,
        });
      }
    }

    // ── STAGE A.3: App Routes Render & Health Sweep ──
    const appRoutes = QUICK_MODE ? ['/', '/pricing', '/workspace'] : ['/', '/pricing', '/workspace', '/how-it-works', '/admin', '/dashboard', '/privacy', '/terms'];
    for (const route of appRoutes) {
      targetsCovered.push(`app:${route}`);
      const pageErrors: string[] = [];
      const errHandler = (e: Error) => pageErrors.push(e.message);
      page.on('pageerror', errHandler);
      const resp = await page.goto(`${env.hostUrl}${route}`, { waitUntil: 'domcontentloaded' });
      await waitForUiSettle(page, 80);
      page.off('pageerror', errHandler);
      selectionChecks += 1;
      if (!resp || resp.status() >= 400 || pageErrors.length > 0) {
        await recorder.record(page, {
          invariantId: 'INV-05',
          fingerprint: 'selection.route-error',
          target: `app:${route}`,
          route,
          matrix: 'route-health',
          elementSummary: route,
          message: `Route ${route} returned ${resp?.status() || 'no response'} errors=[${pageErrors.join('; ')}]`,
        });
      }
    }

    // ── STAGE C: Real Committed Edits (>= 150 elements in full, >= 30 in quick) + Surgical Diff + Exact Undo ──
    const targetEditCount = QUICK_MODE ? 30 : 152;
    const connectedRepos = editorTargets.filter((t) => Boolean(t.repoDir));
    const candidateActions: Array<{ toolAria: string; controlLabel: string; buttonText?: string; selectValues?: string[] }> = [
      { toolAria: 'Spacing and padding', controlLabel: 'padding', buttonText: '16px' },
      { toolAria: 'Layout and display', controlLabel: 'Width', selectValues: ['w-auto', 'w-full'] },
      { toolAria: 'Borders and radius', controlLabel: 'Corner Radius', buttonText: '8' },
      { toolAria: 'Shadows and effects', controlLabel: 'Shadow preset', selectValues: ['soft', 'medium'] },
    ];

    const poolEntries: Array<{ repo: typeof connectedRepos[0]; layerIdx: number }> = [];
    const perRepoCap = Math.max(1, Math.ceil(targetEditCount / Math.max(1, connectedRepos.length)));
    for (const repo of connectedRepos) {
      await page.goto(repo.url, { waitUntil: 'domcontentloaded' });
      await waitForEditorReady(page);
      const count = await page.locator('[aria-label="Source layers"] button[aria-pressed]:not([disabled])').count();
      const indices = Array.from({ length: count }, (_, idx) => idx);
      for (let i = indices.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [indices[i], indices[j]] = [indices[j], indices[i]];
      }
      for (let k = 0; k < Math.min(perRepoCap * 2, indices.length); k++) {
        poolEntries.push({ repo, layerIdx: indices[k] });
      }
    }

    let currentRepoUrl = '';
    let poolCursor = 0;

    const stageCStartedAt = Date.now();
    console.log(`[sweep] Stage C starting at elapsed=${((stageCStartedAt - startedAt) / 1000).toFixed(1)}s (target=${targetEditCount})...`);
    while (realEditAttempted < targetEditCount && poolEntries.length > 0 && poolCursor < poolEntries.length * 4 && Date.now() - stageCStartedAt < 600000) {
      const entry = poolEntries[poolCursor % poolEntries.length];
      poolCursor += 1;

      if (currentRepoUrl !== entry.repo.url) {
        await page.goto(entry.repo.url, { waitUntil: 'domcontentloaded' });
        await waitForEditorReady(page);
        currentRepoUrl = entry.repo.url;
      }

      await ensureLayersOpen(page, entry.repo.url);
      const layerBtn = page.locator('[aria-label="Source layers"] button[aria-pressed]:not([disabled])').nth(entry.layerIdx);
      if (!(await layerBtn.count()) || !(await layerBtn.isEnabled())) continue;
      await layerBtn.click();
      await waitForUiSettle(page, 60);

      const action = candidateActions[realEditAttempted % candidateActions.length];
      const closeInspectorFirst = page.locator('[data-editor-panel="inspector"][data-dock-visible="true"] button[aria-label="Close panel"]');
      if (await closeInspectorFirst.count()) {
        await closeInspectorFirst.first().click();
        await waitForUiSettle(page, 40);
      }
      const toolBtn = page.locator(`[data-editor-rail="right"] button[aria-label="${action.toolAria}"]`);
      if (!(await toolBtn.count()) || !(await toolBtn.isEnabled())) {
        realEditRefused += 1;
        continue;
      }
      await toolBtn.click();
      await waitForUiSettle(page, 50);

      const repoDir = entry.repo.repoDir!;
      const beforeHashes = hashDirectoryFiles(repoDir);
      const beforeText = snapshotRepoText(repoDir);
      realEditAttempted += 1;

      let lastPreviewStatus = 200;
      const onPreviewRes = (res: { url: () => string; status: () => number }) => {
        if (res.url().includes('/api/slightnudge/preview')) lastPreviewStatus = res.status();
      };
      page.on('response', onPreviewRes);

      if (action.toolAria === 'Shadows and effects') {
        const closedShadowDetails = page.locator('[data-editor-panel="inspector"] details:not([open]) > summary', { hasText: /Shadow/i });
        if (await closedShadowDetails.count()) {
          await closedShadowDetails.first().click();
          await waitForUiSettle(page, 40);
        }
      }

      if (action.selectValues) {
        const ctrl = page.locator(`[data-editor-panel="inspector"] select[aria-label="${action.controlLabel}"]`);
        if (!(await ctrl.count()) || !(await ctrl.isVisible()) || !(await ctrl.isEnabled())) {
          page.off('response', onPreviewRes);
          realEditRefused += 1;
          continue;
        }
        const cur = await ctrl.inputValue().catch(() => '');
        const nextVal = action.selectValues.find((v) => v !== cur) || action.selectValues[0];
        await ctrl.selectOption(nextVal);
      } else if (action.buttonText) {
        const candidates = action.buttonText === '16px' ? ['16px', '24px'] : ['8', '12'];
        let ctrl = page.locator(`[data-editor-panel="inspector"] button`, { hasText: new RegExp(`^${candidates[0]}$`) }).first();
        if (await ctrl.count()) {
          const cls = (await ctrl.getAttribute('class')) || '';
          if (cls.includes('bg-[#16845B]')) {
            ctrl = page.locator(`[data-editor-panel="inspector"] button`, { hasText: new RegExp(`^${candidates[1]}$`) }).first();
          }
        }
        if (!(await ctrl.count()) || !(await ctrl.isVisible()) || !(await ctrl.isEnabled())) {
          page.off('response', onPreviewRes);
          realEditRefused += 1;
          continue;
        }
        await ctrl.click();
      }
      await page.waitForFunction(
        () => document.querySelector('[aria-label="Visual editing workspace"]')?.getAttribute('aria-busy') !== 'true',
        { timeout: 10000 }
      ).catch(() => {});
      await waitForUiSettle(page, 180);
      page.off('response', onPreviewRes);

      if (lastPreviewStatus >= 400) {
        if (lastPreviewStatus === 400) {
          await recorder.record(page, {
            invariantId: 'INV-32',
            fingerprint: `controls.preview-400.${action.controlLabel.replace(/\s+/g, '-').toLowerCase()}`,
            target: entry.repo.name,
            route: entry.repo.url,
            matrix: `edit #${realEditAttempted} (${action.controlLabel})`,
            elementSummary: `layer ${entry.layerIdx}`,
            message: `Preview endpoint returned HTTP 400 Unsupported for '${action.controlLabel}'`,
          });
        } else {
          realEditRefused += 1;
        }
        continue;
      }

      const saveBtn = page.locator('button', { hasText: /^Save changes$/ }).first();
      if ((await saveBtn.count()) && (await saveBtn.isEnabled())) {
        await saveBtn.click();
        await page.waitForFunction(
          () => document.querySelector('[aria-label="Visual editing workspace"]')?.getAttribute('aria-busy') !== 'true',
          { timeout: 15000 }
        ).catch(() => {});
        await waitForUiSettle(page, 120);

        const afterEditHashes = hashDirectoryFiles(repoDir);
        const changedFiles = Object.keys(beforeHashes).filter((k) => beforeHashes[k] !== afterEditHashes[k]);

        if (changedFiles.length === 0) {
          realEditRefused += 1;
          const discardBtn = page.locator('button[aria-label="Discard draft"]').first();
          if ((await discardBtn.count()) && (await discardBtn.isEnabled())) {
            await discardBtn.click();
            await waitForUiSettle(page, 120);
          }
        } else {
          realEditCommitted += 1;
          if (changedFiles.length > 2) {
            await recorder.record(page, {
              invariantId: 'INV-37',
              fingerprint: 'writes.broad-diff',
              target: entry.repo.name,
              route: entry.repo.url,
              matrix: `edit #${realEditAttempted} (${action.controlLabel})`,
              elementSummary: `layer ${entry.layerIdx}`,
              message: `Committed edit modified unexpected number of files: [${changedFiles.join(', ')}]`,
            });
          } else {
            const afterText = snapshotRepoText(repoDir);
            if (beforeText[changedFiles[0]] === afterText[changedFiles[0]]) {
              await recorder.record(page, {
                invariantId: 'INV-37',
                fingerprint: 'writes.empty-diff',
                target: entry.repo.name,
                route: entry.repo.url,
                matrix: `edit #${realEditAttempted}`,
                elementSummary: changedFiles[0],
                message: `Changed hash without text diff`,
              });
            }
          }

          const undoBtn = page.locator('button[aria-label="Undo"]').first();
          if ((await undoBtn.count()) && (await undoBtn.isEnabled())) {
            await undoBtn.click();
          } else {
            await page.keyboard.press('Control+z');
          }
          await page.waitForFunction(
            () => document.querySelector('[aria-label="Visual editing workspace"]')?.getAttribute('aria-busy') !== 'true',
            { timeout: 15000 }
          ).catch(() => {});
          await waitForUiSettle(page, 140);
          const afterUndoHashes = hashDirectoryFiles(repoDir);
          const dirtyAfterUndo = Object.keys(beforeHashes).filter((k) => beforeHashes[k] !== afterUndoHashes[k]);
          if (dirtyAfterUndo.length === 0) {
            undoExactVerified += 1;
          } else {
            await recorder.record(page, {
              invariantId: 'INV-38',
              fingerprint: 'writes.undo-not-exact',
              target: entry.repo.name,
              route: entry.repo.url,
              matrix: `undo after edit #${realEditAttempted}`,
              elementSummary: dirtyAfterUndo.join(', '),
              message: `Undo did not restore exact bytes for: ${dirtyAfterUndo.join(', ')}`,
            });
          }
        }
      } else {
        const noticeText = await page.locator('[role="status"], [role="alert"]').allTextContents().catch(() => []);
        const previewErr = noticeText.some((t) => /supported|dynamic|refus|select|cannot|only|source|conflict|override|utility|unavailable|instance|same/i.test(t));
        if (previewErr) realEditRefused += 1;
        else {
          await recorder.record(page, {
            invariantId: 'INV-28',
            fingerprint: 'controls.preview-did-not-stage-or-refuse',
            target: entry.repo.name,
            route: entry.repo.url,
            matrix: `control=${action.controlLabel}`,
            elementSummary: `layer ${entry.layerIdx}`,
            message: `Control '${action.controlLabel}' neither staged a Save change nor displayed a plain refusal`,
          });
        }
      }
    }

    // ── STAGE D: Visible RightToolDock Control Probe ──
    await page.goto(editorTargets[0].url, { waitUntil: 'domcontentloaded' });
    await waitForEditorReady(page);

    const inspectCount = Math.min(4, await page.locator('[aria-label="Source layers"] button[aria-pressed]:not([disabled])').count());
    for (let idx = 0; idx < inspectCount; idx++) {
      await ensureLayersOpen(page);
      await page.locator('[aria-label="Source layers"] button[aria-pressed]:not([disabled])').nth(idx).click();
      await waitForUiSettle(page, 80);

      for (const toolAria of ['Layout and display', 'Borders and radius']) {
        const closeRightBtn = page.locator('[data-editor-panel="inspector"][data-dock-visible="true"] button[aria-label="Close panel"]');
        if (await closeRightBtn.count()) {
          await closeRightBtn.first().click();
          await waitForUiSettle(page, 40);
        }
        const tb = page.locator(`[data-editor-rail="right"] button[aria-label="${toolAria}"]`);
        if ((await tb.count()) && (await tb.isEnabled())) {
          await tb.click();
          await waitForUiSettle(page, 60);
        }
        const inspectorSelects = page.locator('[data-editor-panel="inspector"] select');
        const selCount = await inspectorSelects.count();
        for (let c = 0; c < selCount; c++) {
          const sel = inspectorSelects.nth(c);
          if (!(await sel.isVisible())) continue;
          const label = (await sel.getAttribute('aria-label')) || `select-${c}`;
          const enabled = await sel.isEnabled();
          controlProbes += 1;

          if (!enabled) {
            const reason = (await sel.getAttribute('title')) || '';
            if (!reason.trim()) {
              await recorder.record(page, {
                invariantId: 'INV-28',
                fingerprint: 'controls.disabled-no-reason',
                target: 'saas-sample',
                route: editorTargets[0].url,
                matrix: `control=${label}`,
                elementSummary: `layer ${idx}`,
                message: `Disabled control '${label}' lacks plain title/reason`,
              });
            }
            continue;
          }

          const opts = await sel.locator('option:not([disabled])').evaluateAll((els) =>
            els.map((e) => (e as HTMLOptionElement).value).filter((v) => Boolean(v))
          );
          if (opts.length === 0) continue;

          const currentVal = await sel.inputValue();
          const nextVal = opts.find((v) => v !== currentVal) || opts[0];

          let previewStatus = 0;
          const onRes = (res: { url: () => string; status: () => number }) => {
            if (res.url().includes('/api/slightnudge/preview')) previewStatus = res.status();
          };
          page.on('response', onRes);
          await sel.selectOption(nextVal);
          await waitForUiSettle(page, 180);
          page.off('response', onRes);

          if (previewStatus === 400) {
            await recorder.record(page, {
              invariantId: 'INV-32',
              fingerprint: `controls.preview-400.${label.replace(/\s+/g, '-').toLowerCase()}`,
              target: 'saas-sample',
              route: editorTargets[0].url,
              matrix: `control=${label}=${nextVal}`,
              elementSummary: `layer ${idx}`,
              message: `Control '${label}' (${nextVal}) returned HTTP 400 from /api/slightnudge/preview`,
            });
          }

          const discardBtn = page.locator('button[aria-label="Discard draft"]').first();
          if ((await discardBtn.count()) && (await discardBtn.isEnabled())) {
            await discardBtn.click();
            await waitForUiSettle(page, 80);
          }
        }
      }
    }
  } finally {
    if (context) await context.close().catch(() => {});
    if (browser) await browser.close().catch(() => {});
    await env.cleanup();
  }

  const realAfter = snapshot(ROOT_DIR);
  assertUnchanged(realBefore, realAfter);

  const clusterMap = new Map<string, ClusterSummary>();
  const failuresByFamily: Record<string, number> = {
    selection: 0,
    handles: 0,
    overlays: 0,
    controls: 0,
    writes: 0,
    consistency: 0,
    accessibility: 0,
  };
  const failuresByInvariant: Record<string, number> = {};

  for (const f of recorder.failures) {
    const fam = invariantFamily(f.invariantId);
    failuresByFamily[fam] = (failuresByFamily[fam] || 0) + 1;
    failuresByInvariant[f.invariantId] = (failuresByInvariant[f.invariantId] || 0) + 1;

    const clusterKey = `${f.invariantId}::${f.fingerprint}`;
    const existing = clusterMap.get(clusterKey);
    if (existing) {
      existing.count += 1;
      if (!existing.sampleTargets.includes(f.target) && existing.sampleTargets.length < 5) existing.sampleTargets.push(f.target);
      if (!existing.sampleMessages.includes(f.message) && existing.sampleMessages.length < 3) existing.sampleMessages.push(f.message);
      if (f.screenshotPath && existing.screenshotPaths.length < 2) existing.screenshotPaths.push(f.screenshotPath);
    } else {
      clusterMap.set(clusterKey, {
        clusterKey,
        invariantId: f.invariantId,
        fingerprint: f.fingerprint,
        severity: f.severity,
        count: 1,
        sampleTargets: [f.target],
        sampleMessages: [f.message],
        screenshotPaths: f.screenshotPath ? [f.screenshotPath] : [],
      });
    }
  }

  const severityRank: Record<string, number> = { critical: 0, high: 1, medium: 2 };
  const clusters = [...clusterMap.values()].sort(
    (a, b) => severityRank[a.severity] - severityRank[b.severity] || b.count - a.count
  );

  const report: SweepReport = {
    generatedAt: new Date().toISOString(),
    mode: QUICK_MODE ? 'quick' : 'full',
    seed: DETERMINISTIC_SEED,
    durationMs: Date.now() - startedAt,
    targetsCovered,
    summary: {
      elementsEnumerated,
      selectionChecks,
      handleDragEscapeProbes,
      realEditAttempted,
      realEditCommitted,
      realEditRefused,
      undoExactVerified,
      controlProbes,
      totalChecks: selectionChecks + handleDragEscapeProbes + realEditAttempted + controlProbes,
      totalFailures: recorder.failures.length,
      clusterCount: clusters.length,
      failuresByFamily,
      failuresByInvariant,
    },
    clusters,
    failures: recorder.failures,
  };

  fs.writeFileSync(path.join(SWEEP_OUT_DIR, 'report.json'), JSON.stringify(report, null, 2));
  fs.writeFileSync(path.join(SWEEP_OUT_DIR, 'report.html'), renderHtmlReport(report));

  const oneLiner = `SWEEP(${report.mode}): elements=${report.summary.elementsEnumerated} checks=${report.summary.totalChecks} handlesEsc=${report.summary.handleDragEscapeProbes} edits=${report.summary.realEditAttempted}(ok=${report.summary.realEditCommitted},undoExact=${report.summary.undoExactVerified}) controls=${report.summary.controlProbes} failures=${report.summary.totalFailures} clusters=${report.summary.clusterCount} duration=${(report.durationMs / 1000).toFixed(1)}s`;
  console.log(oneLiner);

  const minStageCEdits = QUICK_MODE ? 25 : 150;
  if (report.summary.totalFailures > 0 || report.summary.realEditAttempted < minStageCEdits || report.summary.realEditCommitted === 0) {
    if (report.summary.realEditAttempted < minStageCEdits || report.summary.realEditCommitted === 0) {
      console.error(`[sweep] FAIL: Stage C coverage insufficient (attempted=${report.summary.realEditAttempted}, committed=${report.summary.realEditCommitted}, minRequired=${minStageCEdits})`);
    }
    process.exitCode = 1;
  }
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function renderHtmlReport(report: SweepReport): string {
  const clusterRows = report.clusters
    .map(
      (c) => `<tr>
        <td><code>${escapeHtml(c.invariantId)}</code></td>
        <td><code>${escapeHtml(c.fingerprint)}</code></td>
        <td><strong>${escapeHtml(c.severity)}</strong></td>
        <td>${c.count}</td>
        <td>${escapeHtml(c.sampleTargets.join(', '))}</td>
        <td>${escapeHtml(c.sampleMessages.join(' | '))}</td>
        <td>${c.screenshotPaths.map((p) => `<a href="${escapeHtml(p.replace('docs/editor/sweep/', ''))}">shot</a>`).join(' ')}</td>
      </tr>`
    )
    .join('\n');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>SlightNudge Invariant Sweep Report</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; margin: 24px; color: #0f172a; background: #f8fafc; }
  .cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; margin-bottom: 24px; }
  .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px; }
  .card small { color: #64748b; display: block; font-size: 11px; }
  .card strong { font-size: 20px; }
  table { width: 100%; border-collapse: collapse; background: #fff; border: 1px solid #e2e8f0; font-size: 13px; }
  th, td { border-bottom: 1px solid #e2e8f0; padding: 8px 10px; text-align: left; vertical-align: top; }
  th { background: #f1f5f9; }
</style>
</head>
<body>
  <h1>SlightNudge Editor Invariant Sweep (${escapeHtml(report.mode)})</h1>
  <p>Generated ${escapeHtml(report.generatedAt)} · Seed ${report.seed} · Duration ${(report.durationMs / 1000).toFixed(1)}s</p>
  <div class="cards">
    <div class="card"><small>Elements Enumerated</small><strong>${report.summary.elementsEnumerated}</strong></div>
    <div class="card"><small>Total Checks</small><strong>${report.summary.totalChecks}</strong></div>
    <div class="card"><small>Handle Esc Probes</small><strong>${report.summary.handleDragEscapeProbes}</strong></div>
    <div class="card"><small>Real Edits / Undo</small><strong>${report.summary.realEditAttempted} / ${report.summary.undoExactVerified}</strong></div>
    <div class="card"><small>Control Probes</small><strong>${report.summary.controlProbes}</strong></div>
    <div class="card"><small>Failures / Clusters</small><strong>${report.summary.totalFailures} / ${report.summary.clusterCount}</strong></div>
  </div>
  <h2>Failure Clusters</h2>
  <table>
    <thead><tr><th>Invariant</th><th>Fingerprint</th><th>Severity</th><th>Count</th><th>Targets</th><th>Sample Messages</th><th>Evidence</th></tr></thead>
    <tbody>${clusterRows || '<tr><td colspan="7">Zero invariant failures!</td></tr>'}</tbody>
  </table>
</body>
</html>`;
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
