import assert from 'node:assert/strict';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, type Browser, type Locator, type Page } from 'playwright';
import { startFidelityServer } from './helpers/fidelity-server';
import { prepareSourceProject } from './helpers/prepare-source-project';
import { findFreePort } from './helpers/test-server';

const projects = [
  { name: 'next-saas', file: 'app/(dashboard)/page.tsx', classes: 'mt-3 text-base text-gray-500 sm:mt-5 sm:text-xl lg:text-lg xl:text-xl' },
  { name: 'open-react', file: 'components/features.tsx', classes: 'text-lg text-indigo-200/65' },
];
const revision = (bytes: Buffer) => createHash('sha256').update(bytes.toString('utf8').replace(/^\uFEFF/, '')).digest('hex');
type Rect = { x: number; y: number; width: number; height: number };
const rectError = (a: Rect, b: Rect) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y), Math.abs(a.width - b.width), Math.abs(a.height - b.height));
const readAppearance = (target: Locator) => target.evaluate(element => {
  const frameWindow = element.ownerDocument.defaultView!;
  const rect = element.getBoundingClientRect();
  const css = getComputedStyle(element);
  return {
    rect: { x: rect.x + frameWindow.scrollX, y: rect.y + frameWindow.scrollY, width: rect.width, height: rect.height },
    scrollY: frameWindow.scrollY,
    revision: element.getAttribute('data-slightnudge-revision'),
    className: element.getAttribute('class'),
    text: element.textContent,
    translate: css.translate,
    transform: css.transform,
  };
});

async function until<T>(read: () => Promise<T>, accept: (value: T) => boolean, label: string, timeout: number) {
  const start = performance.now();
  let value: T;
  do {
    value = await read();
    if (accept(value)) return { value, elapsed: Math.round(performance.now() - start) };
    await delay(16);
  } while (performance.now() - start < timeout);
  assert.fail(`${label}\nLast measurement: ${JSON.stringify(value)}`);
}

const waitPost = (page: Page, endpoint: string) => page.waitForResponse(response =>
  new URL(response.url()).pathname === `/api/slightnudge/${endpoint}` && response.request().method() === 'POST', { timeout: 60000 });

for (const project of projects) {
  test(`${project.name}: cold preview, physical selection, wheel and drag, Save, reload and keyboard Undo`, async () => {
    const port = await findFreePort(56500);
    const previewURL = `http://127.0.0.1:${port}/`;
    const env: NodeJS.ProcessEnv = { NODE_ENV: 'development', CI: '1', NEXT_TELEMETRY_DISABLED: '1', GIT_TERMINAL_PROMPT: '0' };
    for (const key of ['PATH', 'SystemRoot', 'TEMP', 'TMP', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA']) if (process.env[key]) env[key] = process.env[key];
    if (process.env.npm_config_offline === 'true') env.npm_config_offline = 'true';
    if (project.name === 'next-saas') {
      // The original layout imports these modules even on the public route.
      env.POSTGRES_URL = 'postgres://qualification:qualification@127.0.0.1:9/qualification';
      env.STRIPE_SECRET_KEY = 'sk_test_qualification_only';
      env.AUTH_SECRET = 'slightnudge-disposable-ui-qualification-only';
    }

    let repo = '';
    let projectLog = '';
    let phase = 'prepare isolated checkout';
    const statuses: number[] = [];
    const pageErrors: { phase: string; error: string }[] = [];
    let upstream: ChildProcess | undefined;
    let browser: Browser | undefined;
    let page: Page | undefined;
    let server: Awaited<ReturnType<typeof startFidelityServer>> | undefined;
    try {
      server = await startFidelityServer(false, workspace => {
        repo = join(workspace, '.slightnudge/repositories/source-proof');
        mkdirSync(repo, { recursive: true });
        const prepared = prepareSourceProject(workspace, workspace, repo, env, project.name);
        console.log(`${project.name} revision ${prepared.commit}`);
        upstream = spawn(process.execPath, [join(repo, 'node_modules/next/dist/bin/next'), 'dev', ...prepared.webpackArgs, '-H', '127.0.0.1', '-p', String(port)], {
          cwd: repo, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
        });
        for (const stream of [upstream.stdout, upstream.stderr]) stream?.on('data', chunk => { projectLog = (projectLog + chunk.toString()).slice(-12000); });
      }, { warmup: false });

      const tracked = execFileSync('git', ['ls-files'], { cwd: repo, env, encoding: 'utf8' }).split(/\r?\n/).filter(file =>
        /\.(?:[jt]sx?|css)$/.test(file) && !file.endsWith('next-env.d.ts') && existsSync(join(repo, file)));
      const originals = new Map(tracked.map(file => [file, readFileSync(join(repo, file))]));
      const original = originals.get(project.file);
      assert.ok(original, `Missing original application file ${project.file}`);
      const source = original.toString('utf8');
      const opening = `<p className="${project.classes}">`;
      const offset = source.indexOf(opening);
      assert.ok(offset >= 0 && source.lastIndexOf(opening) === offset, 'Use one original, unambiguous JSX element');
      const preceding = source.slice(0, offset).split(/\r\n|\n|\r/);
      const line = preceding.length;
      const column = preceding.at(-1)!.length + 1;
      const expectedSource = `${project.file}:${line}:${column}:p`;
      const assertFiles = (changed?: Buffer) => {
        for (const [file, bytes] of originals) assert.deepEqual(readFileSync(join(repo, file)), file === project.file && changed ? changed : bytes, file);
      };

      phase = 'connect cold preview';
      await until(async () => projectLog, log => /Ready in/.test(log), 'Imported dev server did not start', 60000);
      browser = await chromium.launch();
      page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      page.setDefaultNavigationTimeout(120000);
      page.on('pageerror', error => pageErrors.push({ phase, error: error.stack || error.message }));
      page.on('console', message => {
        if (message.text().startsWith('Preview browser error:')) console.error(message.text());
      });
      await page.addInitScript(() => {
        window.addEventListener('error', event => {
          if (event.message) console.error(`Preview browser error: ${event.message} at ${event.filename}:${event.lineno}:${event.colno}`);
        });
      });
      page.on('response', response => {
        if (new URL(response.url()).pathname === '/api/slightnudge/repositories/source-proof/preview-check') statuses.push(response.status());
      });
      const editor = new URL('/editor/source-proof', server.url);
      editor.searchParams.set('preview', previewURL);
      editor.searchParams.set('view', 'full');
      const frame = page.frameLocator('iframe[title="Actual project"]');
      const target = frame.locator(`p[data-source-file=${JSON.stringify(project.file)}][data-source-line="${line}"][data-source-column="${column}"]`);
      const overlay = page.getByLabel('Selected source element', { exact: true });
      const workspace = page.getByLabel('Visual editing workspace', { exact: true });
      const ready = async () => {
        await page!.locator('[data-source-ready="true"]').waitFor({ timeout: 90000 });
        await target.waitFor({ timeout: 60000 });
        await target.evaluate(element => element.ownerDocument.fonts.ready.then(() => undefined));
      };
      const started = performance.now();
      // The editor's preview check makes the first HTTP request to the imported app.
      assert.equal((await page.goto(editor.href, { waitUntil: 'domcontentloaded' }))?.status(), 200);
      await ready();
      assert.equal(statuses.at(-1), 200);
      console.log(`${project.name} cold preview connected in ${Math.round(performance.now() - started)}ms (preview check ${statuses.join(', ')})`);

      const select = async () => {
        await target.click();
        await workspace.locator(`xpath=self::*[@data-selected-source=${JSON.stringify(expectedSource)}]`).waitFor({ timeout: 5000 });
        await overlay.waitFor({ timeout: 5000 });
      };
      phase = 'click exact JSX and align outline';
      await select();
      assert.equal(await target.getAttribute('data-slightnudge-revision'), revision(original));
      console.log(`${project.name} physically selected ${expectedSource}`);
      const measure = async () => {
        const [live, outline, appearance] = await Promise.all([target.boundingBox(), overlay.boundingBox(), readAppearance(target)]);
        return { ...appearance, error: live && outline ? rectError(live, outline) : Infinity };
      };
      const baseline = (await until(measure, sample => sample.error <= 1, 'Initial outline missed the original element', 1000)).value;
      const wheelTimes: number[] = [];
      const wheelAnchor = await target.boundingBox();
      assert.ok(wheelAnchor);
      await page.mouse.move(wheelAnchor.x + 12, wheelAnchor.y + wheelAnchor.height / 2);
      const scrollRoom = await target.evaluate(element => element.ownerDocument.documentElement.scrollHeight - element.ownerDocument.defaultView!.innerHeight);
      const wheel = scrollRoom - baseline.scrollY >= 40 ? 40 : -40;
      for (const offset of [wheel, 0, wheel, 0]) {
        await page.mouse.wheel(0, offset ? wheel : -wheel);
        const sample = await until(measure, next => Math.abs(next.scrollY - baseline.scrollY - offset) <= 1 && next.error <= 1,
          'Wheel input did not move the preview and its outline together', 1000);
        wheelTimes.push(sample.elapsed);
      }
      assert.equal(await workspace.getAttribute('data-selected-source'), expectedSource);
      console.log(`${project.name} four wheel steps aligned within 1px, slowest sample ${Math.max(...wheelTimes)}ms`);

      phase = 'hold and release horizontal Alt-drag';
      const handle = overlay.getByRole('button', { name: 'Move element', exact: true });
      await handle.waitFor({ timeout: 5000 });
      const grip = await handle.boundingBox();
      assert.ok(grip);
      const mx = grip.x + grip.width / 2, my = grip.y + grip.height / 2;
      const scale = await page.locator('iframe[title="Actual project"]').evaluate(element => element.getBoundingClientRect().width / element.clientWidth);
      await page.keyboard.down('Alt');
      await page.keyboard.down('Control');
      await page.mouse.move(mx, my);
      await page.mouse.down();
      const dragTimes: number[] = [];
      let held = baseline;
      for (const dx of [16, 32, 48]) {
        await page.mouse.move(mx + dx * scale, my);
        const sample = await until(measure, next => next.error <= 1 && rectError(next.rect, { ...baseline.rect, x: baseline.rect.x + dx }) <= 1,
          `Held ${dx}px drag did not reach the expected position with an aligned outline`, 1000);
        held = sample.value;
        dragTimes.push(sample.elapsed);
      }
      assertFiles();
      const preview = waitPost(page, 'preview');
      await page.mouse.up();
      await page.keyboard.up('Control');
      await page.keyboard.up('Alt');
      const previewResponse = await preview;
      const draft = await previewResponse.json();
      assert.equal(draft.success, true, draft.error);
      const request = previewResponse.request().postDataJSON();
      assert.equal(request.kind, 'move');
      assert.equal(request.filePath, project.file);
      assert.equal(request.line, line);
      assert.equal(request.column, column);
      assert.equal(request.sourceRevision, revision(original));
      const newClasses = `${project.classes} translate-x-[48px]`;
      assert.equal(draft.newClassName, newClasses);
      await page.getByLabel('Draft status', { exact: true }).filter({ hasText: /Draft saved · 1 change/ }).first().waitFor({ timeout: 60000 });
      const staged = await readAppearance(target);
      assert.equal(staged.className, newClasses);
      assert.ok(rectError(held.rect, staged.rect) <= 1, 'Released draft changed the held position');
      assertFiles();
      console.log(`${project.name} 16/32/48px held drag steps aligned within 1px, slowest sample ${Math.max(...dragTimes)}ms`);

      const saved = Buffer.from(source.replace(opening, `<p className="${newClasses}">`));
      const matches = (actual: Awaited<ReturnType<typeof readAppearance>>, expected: typeof staged, bytes: Buffer) =>
        actual.revision === revision(bytes) && actual.className === expected.className && actual.text === expected.text &&
        actual.translate === expected.translate && actual.transform === expected.transform && rectError(actual.rect, expected.rect) <= 1;
      phase = 'Save and verify compiled preview';
      const save = waitPost(page, 'apply');
      await page.getByRole('banner', { name: 'Editor toolbar' }).getByRole('button', { name: 'Save changes', exact: true }).click();
      const receipt = await (await save).json();
      assert.equal(receipt.success, true, receipt.error);
      await page.getByLabel('Editor notice').filter({ hasText: /^Changes saved$/ }).waitFor({ timeout: 60000 });
      assertFiles(saved);
      await ready();
      await until(() => readAppearance(target), actual => matches(actual, staged, saved), 'Saved preview differs from the staged drag', 60000);

      phase = 'full browser reload and select saved JSX';
      await page.reload({ waitUntil: 'domcontentloaded' });
      await ready();
      await until(() => readAppearance(target), actual => matches(actual, staged, saved), 'Full reload differs from the staged drag', 10000);
      await select();
      console.log(`${project.name} Save and full reload matched the draft, with only ${project.file} changed`);

      phase = 'Ctrl+Z and verify original files and rendering';
      const undo = waitPost(page, 'undo');
      await page.keyboard.press('Control+z');
      const restored = await (await undo).json();
      assert.equal(restored.success, true, restored.error);
      await ready();
      await until(() => readAppearance(target), actual => matches(actual, baseline, original), 'Undo did not restore the original appearance', 60000);
      assertFiles();
      await page.reload({ waitUntil: 'domcontentloaded' });
      await ready();
      await until(() => readAppearance(target), actual => matches(actual, baseline, original), 'Reload after Undo did not render the original', 10000);
      assertFiles();
      console.log(`${project.name} Ctrl+Z restored the original rendering and all ${originals.size} tracked source files byte for byte`);
      phase = 'verify a clean browser session';
      assert.deepEqual(pageErrors, []);
    } catch (error) {
      const notices = await page?.getByLabel('Editor notice').allTextContents().catch(() => []);
      console.error(`${project.name} failed during ${phase}`, { statuses, notices, pageErrors });
      console.error(server?.output().slice(-4500), projectLog.slice(-4500));
      throw error;
    } finally {
      await browser?.close();
      if (upstream?.pid && upstream.exitCode === null && upstream.signalCode === null) {
        if (process.platform === 'win32') {
          try { execFileSync('taskkill.exe', ['/pid', String(upstream.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); }
          catch { upstream.kill(); }
        } else upstream.kill();
      }
      await server?.close();
    }
  });
}
