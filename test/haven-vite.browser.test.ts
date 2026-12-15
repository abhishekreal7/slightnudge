import assert from 'node:assert/strict';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, type Browser, type Locator, type Page, type Route } from 'playwright';
import { findProjectCssEntry, verifyTailwindClass } from '../lib/slightnudge/tailwind-verifier';
import { startFidelityServer } from './helpers/fidelity-server';
import { findFreePort } from './helpers/test-server';

const id = 'local-haven-saas';
const originalRoot = resolve(process.env.SLIGHTNUDGE_HAVEN_PROJECT || '.slightnudge/repositories/' + id);
const sourcePath = 'src/components/Hero.tsx';
const copyClass = 'font-body-lg text-on-surface-variant max-w-lg';
const originalSource = readFileSync(join(originalRoot, sourcePath));
const revision = (source: Buffer) => createHash('sha256').update(source.toString('utf8').replace(/^\uFEFF/, '')).digest('hex');
const configBackup = join(originalRoot, 'vite.config.slightnudge-original.ts');
const originalConfig = existsSync(configBackup) ? configBackup : join(originalRoot, 'vite.config.ts');
const port = await findFreePort(56100);
const projectUrl = 'http://127.0.0.1:' + port;
let server: Awaited<ReturnType<typeof startFidelityServer>> | undefined;
let vite: ChildProcess | undefined;
let browser: Browser | undefined;
let viteLog = '';
const canvasErrors: string[] = [];
const throughputOnly = process.argv.includes('--draft-throughput');

async function until<T>(read: () => Promise<T>, predicate: (result: T) => boolean, description: string, timeout = 15000) {
  const deadline = Date.now() + timeout;
  do {
    const result = await read();
    if (predicate(result)) return result;
    await delay(30);
  } while (Date.now() < deadline);
  assert.fail(description);
}

function waitPost(page: Page, endpoint: string, kind?: string) {
  const response = page.waitForResponse(result =>
    new URL(result.url()).pathname === '/api/slightnudge/' + endpoint && result.request().method() === 'POST'
    && (!kind || result.request().postDataJSON()?.kind === kind), { timeout: 90000 });
  void response.catch(() => {}); // Preserve the initiating action's error if it fails and closes the page.
  return response;
}

async function checkDraftThroughput(page: Page, editorUrl: string, project: string) {
  const file = join(project, 'src/components/MilestonesPreview.tsx');
  const original = readFileSync(file);
  const workspace = page.getByLabel('Visual editing workspace');
  const status = page.getByLabel('Draft status', { exact: true }).first();
  const notice = page.getByLabel('Editor notice');
  const ready = () => page.locator('[data-source-ready="true"]').waitFor({ timeout: 90000 });
  const idle = () => workspace.and(page.locator('[aria-busy="false"]')).waitFor({ timeout: 90000 });
  const frame = page.frameLocator('iframe[title="Actual project"]');
  const card = (value: string) => frame.locator('#milestones').getByRole('heading', { name: value, exact: true }).locator('..');
  const padding = page.getByRole('toolbar', { name: 'Selection formatting' }).getByRole('combobox', { name: 'Padding' });
  const values = ['50+', '1M+', '240k', '12k'];
  const readPadding = (value: string) => card(value).evaluate(element => getComputedStyle(element).padding);
  const readCards = () => Promise.all(values.map(readPadding));
  const selectCard = async (value: string) => {
    const target = card(value);
    const location = await target.evaluate(element => [element.dataset.sourceFile, element.dataset.sourceLine, element.dataset.sourceColumn, 'div'].join(':'));
    await target.click({ position: { x: 65, y: 20 } });
    await workspace.and(page.locator(`[data-selected-source="${location}"]`)).waitFor();
    await until(() => padding.isEnabled(), Boolean, `Padding is unavailable for ${value}`, 45000);
  };

  await page.goto(editorUrl, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await ready();
  for (const value of values) await selectCard(value);
  assert.deepEqual(await readCards(), values.map(() => '32px'));
  await selectCard('50+');

  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  const previewUrl = '**/api/slightnudge/preview';
  const pausePreview = async (route: Route) => {
    await held;
    await route.continue();
  };
  await page.route(previewUrl, pausePreview, { times: 1 });
  try {
    await Promise.all([page.waitForRequest(previewUrl, { timeout: 15000 }), padding.selectOption('p-4')]);
    await status.filter({ hasText: 'Updating draft…' }).waitFor();
    await until(() => readPadding('50+'), value => value === '16px', 'Padding must preview while source verification is pending');
    await padding.selectOption('p-3');
    await selectCard('12k');
    await padding.selectOption('p-6');
    await selectCard('240k');
    await padding.selectOption('p-12');
    const expected = ['12px', '32px', '48px', '24px'];
    await until(readCards, actual => actual.every((value, index) => value === expected[index]), 'All queued edits must render while the first request is held');
  } finally { release(); }
  await idle();
  await status.filter({ hasText: /Draft saved · 4 changes/ }).waitFor();

  for (let index = 0; index < 46; index++) {
    await padding.selectOption(index % 2 === 0 ? 'p-6' : 'p-12');
    await idle();
  }
  await status.filter({ hasText: /Draft saved · 50 changes/ }).waitFor();
  const checkpoint = await page.evaluate(projectId => {
    const raw = localStorage.getItem(`slightnudge:studio:continuous-draft:v1:${projectId}`);
    return raw ? { bytes: new Blob([raw]).size, cursor: JSON.parse(raw).cursor } : null;
  }, id);
  assert.equal(checkpoint?.cursor, 50);
  console.log(`Haven stored all 50 edits in ${checkpoint?.bytes} bytes`);
  assert.deepEqual(readFileSync(file), original);

  await page.reload({ waitUntil: 'domcontentloaded', timeout: 90000 });
  await ready();
  await idle();
  const expected = ['12px', '32px', '48px', '24px'];
  await until(readCards, actual => actual.every((value, index) => value === expected[index]), 'The latest draft must restore after reload');
  const save = waitPost(page, 'apply');
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  assert.equal((await (await save).json()).success, true);
  await notice.filter({ hasText: /^Changes saved$/ }).waitFor({ timeout: 90000 });
  assert.notDeepEqual(readFileSync(file), original);
  const undo = waitPost(page, 'undo');
  await page.keyboard.press('Control+z');
  assert.equal((await (await undo).json()).success, true);
  await notice.filter({ hasText: /^Undid / }).waitFor({ timeout: 90000 });
  assert.deepEqual(readFileSync(file), original);
  console.log('PASS Haven previews queued edits immediately and restores all 50 edits before Save and exact Undo');
}

browserChecks: try {
  server = await startFidelityServer(false, workspace => {
    const project = join(workspace, '.slightnudge/repositories', id);
    mkdirSync(project, { recursive: true });
    for (const directory of throughputOnly ? ['src', 'public'] : ['src', 'public', 'node_modules']) {
      cpSync(join(originalRoot, directory), join(project, directory), { recursive: true,
        filter: file => !['.vite', '.vite-temp', '.cache'].includes(basename(file)) });
    }
    for (const file of ['index.html', 'package.json', 'package-lock.json', 'postcss.config.js', 'tsconfig.json', 'tsconfig.app.json', 'tsconfig.node.json']) {
      copyFileSync(join(originalRoot, file), join(project, file));
    }
    if (throughputOnly) {
      const cache = JSON.stringify(join(workspace, '.slightnudge', 'draft-vite-cache'));
      const config = readFileSync(originalConfig, 'utf8');
      assert.match(config, /defineConfig\(\{/);
      writeFileSync(join(project, 'vite.config.ts'), config.replace('defineConfig({', `defineConfig({ cacheDir: ${cache},`));
      symlinkSync(join(originalRoot, 'node_modules'), join(project, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
    } else copyFileSync(originalConfig, join(project, 'vite.config.ts'));
    execFileSync('git', ['init', '--quiet'], { cwd: project, windowsHide: true, stdio: 'pipe' });
    execFileSync('git', ['add', '--intent-to-add', '--', 'src', 'index.html', 'package.json'], { cwd: project, windowsHide: true, stdio: 'pipe' });
    writeFileSync(join(workspace, '.slightnudge/repositories.json'), JSON.stringify([{
      id, name: 'Haven SaaS', owner: 'local', url: projectUrl, defaultBranch: 'main', localPath: project, importedAt: new Date().toISOString(),
    }]));
  }, { warmup: false });
  const project = join(server.root, '.slightnudge/repositories', id);
  const sourceFile = join(project, sourcePath);
  assert.equal(findProjectCssEntry(project)?.filePath, join(project, 'src/index.css'));
  for (const [token, declaration] of [['text-body-lg', '--text-body-lg'], ['bg-primary-container', '--color-primary-container'], ['w-container-max', '--spacing-container-max']] as const) {
    const result = await verifyTailwindClass(token, project);
    assert.equal(result.verified, true, result.error || 'The project compiler did not verify ' + token);
    assert.ok(result.css?.includes(declaration));
    assert.equal(await verifyTailwindClass(token, project), result, 'Repeated requests must reuse this project’s cached design system');
  }
  console.log('PASS Haven CSS-first Tailwind 4 tokens compile and cache from src/index.css');

  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  await page.addInitScript(() => {
    if (window.parent === window) return;
    window.addEventListener('message', event => {
      const root = document.documentElement;
      if (event.source !== window.parent || event.data?.channel !== 'slightnudge' || event.data.operation !== 'cancel-gesture' ||
          !root.hasAttribute('data-test-drop-cancel-gesture')) return;
      root.removeAttribute('data-test-drop-cancel-gesture');
      root.setAttribute('data-test-cancel-gesture-dropped', '');
      event.stopImmediatePropagation();
    }, true);
  });
  await page.route(url => /^https?:$/.test(url.protocol) && url.hostname !== '127.0.0.1', route =>
    ['image', 'font', 'stylesheet'].includes(route.request().resourceType()) ? route.fulfill({ status: 204 }) : route.continue());
  await page.goto(server.url + '/studio/' + id, { waitUntil: 'domcontentloaded', timeout: 90000 });
  const configBeforeInstall = readFileSync(join(project, 'vite.config.ts'));
  const install = waitPost(page, 'repositories/' + id + '/adapter');
  await page.getByRole('button', { name: 'Enable source mapping', exact: true }).click({ timeout: 90000 });
  const installed = await (await install).json();
  assert.equal(installed.success, true, installed.error);
  assert.deepEqual(readFileSync(join(project, 'vite.config.slightnudge-original.ts')), configBeforeInstall);
  const { token } = await (await page.request.get(server.url + '/api/slightnudge/token')).json();
  const scopesResponse = await page.request.post(server.url + '/api/slightnudge/responsive', {
    headers: { origin: server.url, 'x-slightnudge-token': token },
    data: { repositoryId: id, filePath: sourcePath }, timeout: 90000,
  });
  const scopes = await scopesResponse.json();
  assert.equal(scopesResponse.status(), 200, scopes.error);
  assert.ok(scopes.breakpoints.some((scope: { name: string }) => scope.name === 'lg'));

  vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
    cwd: project, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
  });
  vite.stdout?.on('data', data => { viteLog += String(data); });
  vite.stderr?.on('data', data => { viteLog += String(data); });
  await until(async () => viteLog, log => log.includes(projectUrl), 'Vite did not start', 60000);
  for (const route of ['preview', 'apply', 'undo', `repositories/${id}/inspect`]) {
    assert.equal((await page.request.get(server.url + '/api/slightnudge/' + route, { timeout: 90000 })).status(), 405);
  }

  const editor = new URL('/editor/' + id, server.url);
  editor.searchParams.set('preview', projectUrl + '/');
  editor.searchParams.set('view', 'full');
  if (throughputOnly) {
    await checkDraftThroughput(page, editor.href, project);
    break browserChecks;
  }
  // Exercise the outer overlay's queue and dropped-cancel recovery path.
  // The shared preview controls are covered by test:editor-parity.
  editor.searchParams.set('desktopGestures', '0');
  page.on('pageerror', error => canvasErrors.push(error.stack || error.message));
  let releaseHeroInspection!: () => void;
  const pendingHeroInspection = new Promise<void>(resolve => { releaseHeroInspection = resolve; });
  await page.route(`**/api/slightnudge/repositories/${id}/inspect`, async route => {
    if (route.request().postDataJSON()?.path === sourcePath) await pendingHeroInspection;
    await route.continue();
  });
  await page.goto(editor.href, { waitUntil: 'domcontentloaded', timeout: 90000 });
  const ready = () => page.locator('[data-source-ready=true]').waitFor({ timeout: 90000 });
  const idle = () => page.locator('[aria-label="Visual editing workspace"][aria-busy=false]').waitFor({ timeout: 90000 });
  await ready();
  const frame = page.frameLocator('iframe[title="Actual project"]');
  const selected = page.locator('[aria-label="Visual editing workspace"]');
  const heroLines = originalSource.toString('utf8').split(/\r?\n/);
  const cta = frame.getByRole('link', { name: /Enter the Haven/ });
  const badgeIcon = frame.locator('span.material-symbols-outlined').filter({ hasText: /^colors_spark$/ });
  const heading = frame.getByRole('heading', { name: /A quiet place for the modern student/ });
  const headingSelection = page.locator('[data-sn-selection-box][data-sn-tag="h1"]');
  const selectionToolbar = page.getByRole('toolbar', { name: 'Selection formatting' });
  try {
    await heading.click({ position: { x: 26, y: 26 } });
    await headingSelection.waitFor();
    await selectionToolbar.waitFor();
    assert.equal(await selectionToolbar.getAttribute('aria-busy'), 'true');
    assert.ok(await selectionToolbar.getByRole('button', { name: 'Typeface' }).isDisabled());
  } finally {
    releaseHeroInspection();
  }
  await until(() => selectionToolbar.getByRole('button', { name: 'Typeface' }).isEnabled(), Boolean, 'Verified headline controls become enabled', 30000);
  const heroPhoto = frame.getByAltText('Interior of a high-end minimalist library lounge');
  await heroPhoto.click();
  await page.locator('[data-sn-selection-box][data-sn-tag="img"]').waitFor();
  const freeMove = page.getByRole('button', { name: 'Free Move', exact: true }).first();
  await freeMove.click();
  await selectionToolbar.waitFor();
  assert.ok(await selectionToolbar.getByRole('button', { name: 'More formatting options' }).isEnabled());
  await heroPhoto.evaluate(() => window.scrollBy({ top: 28, behavior: 'instant' }));
  await page.locator('[data-preview-scrolling]').waitFor();
  assert.ok(await selectionToolbar.isVisible(), 'The selected image keeps its formatting toolbar during scrolling');
  await page.locator('[data-preview-scrolling]').waitFor({ state: 'detached' });
  await freeMove.click();
  await heading.click({ position: { x: 26, y: 26 } });
  await headingSelection.waitFor();
  console.log('PASS Haven keeps the toolbar visible during ownership checks, Free Move, and scrolling');
  const icon = await badgeIcon.boundingBox();
  assert.ok(icon);
  await page.mouse.click(icon.x + icon.width / 4, icon.y + icon.height / 2);
  const badgeLine = heroLines.findIndex(source => source.includes('<div className="inline-flex items-center px-4')) + 1;
  await page.locator(`[data-sn-selection-box][data-sn-line="${badgeLine}"]`).waitFor();

  const italic = heading.locator('span.italic');
  const italicBox = await italic.boundingBox();
  assert.ok(italicBox);
  const italicPoint = await italic.evaluate(element => {
    const box = element.getBoundingClientRect(), firstLine = element.getClientRects()[0];
    return { x: (firstLine.left - box.left + firstLine.width / 2) / box.width,
      y: (firstLine.top - box.top + firstLine.height / 2) / box.height };
  });
  await page.mouse.click(italicBox.x + italicBox.width * italicPoint.x, italicBox.y + italicBox.height * italicPoint.y);
  await page.locator('[data-sn-selection-box][data-sn-tag="h1"]').waitFor();
  const headingBox = await heading.boundingBox();
  assert.ok(headingBox);
  await page.mouse.dblclick(headingBox.x + 26, headingBox.y + 26);
  const textField = frame.getByRole('textbox', { name: 'Edit selected text' });
  await textField.waitFor({ timeout: 30000 });
  assert.ok(await textField.isEditable());
  await textField.press('Escape');
  console.log('PASS neighboring text stays clickable with the toolbar open, and the formatted headline edits in place');

  for (const [hit, opener, tag] of [
    [cta, '<Link to="/auth"', 'a'],
    [badgeIcon, '<div className="inline-flex items-center px-4', 'div'],
    [frame.getByRole('button', { name: 'Explore Features', exact: true }), '<button className="border border-outline', 'button'],
    [cta.locator('span'), '<Link to="/auth"', 'a'],
  ] as const) {
    const line = heroLines.findIndex(source => source.includes(opener)) + 1;
    const column = heroLines[line - 1].indexOf(opener) + 1;
    await hit.click();
    await selected.and(page.locator(`[data-selected-source="${sourcePath}:${line}:${column}:${tag}"]`)).waitFor();
  }
  assert.equal(await cta.evaluate(element => element.ownerDocument.location.pathname), '/', 'Edit clicks must not navigate');
  console.log('PASS Haven link and native button pick their exact source, including clicks on the link arrow and badge icon');
  const navbar = frame.getByRole('navigation');
  const login = navbar.getByRole('link', { name: 'Member Login', exact: true });
  const journey = navbar.getByRole('link', { name: 'Begin Journey', exact: true });
  const controls = page.getByRole('toolbar', { name: 'Selection formatting' });
  for (const link of [login, journey, login]) {
    const source = await link.evaluate(element =>
      [element.getAttribute('data-source-file'), element.getAttribute('data-source-line'), element.getAttribute('data-source-column'), 'a'].join(':'));
    const bounds = await link.boundingBox();
    assert.ok(bounds);
    const toolbarWatch = await page.evaluateHandle(() => {
      const state = { showedSharedControls: false };
      const observer = new MutationObserver(() => {
        const toolbar = document.querySelector('[role="toolbar"][aria-label="Selection formatting"]');
        if (toolbar?.textContent?.includes('Edit definition') && getComputedStyle(toolbar).visibility === 'visible') {
          state.showedSharedControls = true;
        }
      });
      observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['style'] });
      return { observer, state };
    });
    // The rounded transparent corner is inside the button’s layout box.
    await page.mouse.click(bounds.x + 4, bounds.y + 4);
    await selected.and(page.locator(`[data-selected-source="${source}"]`)).waitFor();
    await controls.getByRole('button', { name: 'Edit definition', exact: true }).waitFor({ state: 'hidden' });
    await controls.getByRole('button', { name: 'Edit text', exact: true }).waitFor({ timeout: 90000 });
    const sharedFlash = await toolbarWatch.evaluate(({ observer, state }) => {
      observer.disconnect();
      return state.showedSharedControls;
    });
    await toolbarWatch.dispose();
    assert.equal(sharedFlash, false, 'Ownership checks must not flash shared controls for a single-use component');
  }
  console.log('PASS Navbar links select independently and open verified edit controls directly');
  const solutions = navbar.getByRole('link', { name: 'Solutions', exact: true });
  const group = solutions.locator('..');
  const groupHit = await group.evaluate(el => ({
    x: el.firstElementChild!.getBoundingClientRect().width + parseFloat(getComputedStyle(el).columnGap) / 2,
    y: el.getBoundingClientRect().height / 2,
  }));
  const groupSource = await group.evaluate(el => [el.getAttribute('data-source-file'), el.getAttribute('data-source-line'),
    el.getAttribute('data-source-column'), 'div'].join(':'));
  await group.click({ position: groupHit });
  await selected.and(page.locator(`[data-selected-source="${groupSource}"]`)).waitFor();
  await controls.getByRole('button', { name: 'Edit text', exact: true }).waitFor({ state: 'hidden' });

  const colorAfterTransition = () => solutions.evaluate(async el => {
    await new Promise(resolve => requestAnimationFrame(resolve));
    await Promise.allSettled(el.getAnimations().map(animation => animation.finished));
    return getComputedStyle(el).color;
  });
  const navbarFile = join(project, 'src/components/Navbar.tsx');
  const originalNavbar = readFileSync(navbarFile);
  const baseColor = await colorAfterTransition();
  await solutions.hover();
  const hoverColor = await colorAfterTransition();
  assert.notEqual(hoverColor, baseColor);
  await solutions.click();
  await controls.getByRole('button', { name: 'Edit text', exact: true }).waitFor();
  await controls.getByRole('button', { name: 'More formatting options', exact: true }).click();
  const linkColorPreview = waitPost(page, 'preview', 'style');
  await page.getByRole('button', { name: 'Text color: Black', exact: true }).click();
  const linkColor = await (await linkColorPreview).json();
  assert.equal(linkColor.success, true, linkColor.error);
  await page.getByRole('button', { name: 'Preview draft', exact: true }).click();
  await controls.waitFor({ state: 'hidden' });
  assert.equal(await colorAfterTransition(), 'rgb(0, 0, 0)');
  await solutions.hover();
  assert.equal(await colorAfterTransition(), hoverColor);
  const linkColorSave = waitPost(page, 'apply');
  await page.getByRole('button', { name: 'Save changes', exact: true }).first().click();
  const savedLinkColor = await (await linkColorSave).json();
  assert.equal(savedLinkColor.success, true, savedLinkColor.error);
  assert.deepEqual(readFileSync(navbarFile), Buffer.from(originalNavbar.toString().replace(
    'text-slate-600 dark:text-slate-400 font-medium hover:text-amber-700',
    'text-black dark:text-slate-400 font-medium hover:text-amber-700',
  )));
  await page.getByLabel('Editor notice').filter({ hasText: /^Changes saved$/ }).waitFor({ timeout: 60000 });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await ready();
  await idle();
  assert.equal(await colorAfterTransition(), 'rgb(0, 0, 0)');
  await solutions.hover();
  assert.equal(await colorAfterTransition(), hoverColor);
  const linkColorUndo = waitPost(page, 'undo');
  await page.keyboard.press('Control+z');
  const undoneLinkColor = await (await linkColorUndo).json();
  assert.equal(undoneLinkColor.success, true, undoneLinkColor.error);
  await page.getByLabel('Editor notice').filter({ hasText: /^Undid / }).waitFor({ timeout: 60000 });
  await ready();
  await idle();
  assert.deepEqual(readFileSync(navbarFile), originalNavbar);
  console.log('PASS Haven navbar group withholds Edit text; link default color preserves hover through Save, reload and exact Ctrl+Z');

  await verifyQueuedMoves(page, server.url, sourceFile);
  await verifySurfaceAndContentResize(page, server.url, project);

  const heroBadge = badgeIcon.locator('..');
  await heroBadge.click({ position: { x: 130, y: 18 } });
  const badgeOverlay = page.getByLabel('Selected source element', { exact: true });
  const badgeMove = badgeOverlay.getByRole('button', { name: 'Move element', exact: true });
  const badgeResize = badgeOverlay.locator('[data-resize-handle]:enabled').first();
  await badgeMove.waitFor();
  await badgeResize.waitFor();
  assert.equal(await badgeResize.getAttribute('data-resize-handle'), 'se');
  await controls.getByRole('button', { name: 'Edit text', exact: true }).waitFor();
  await controls.getByRole('combobox', { name: 'Font size', exact: true }).waitFor();
  const [badgeBox, moveBox, dotBox, liveBox, outlineMetrics] = await Promise.all([
    badgeOverlay.boundingBox(), badgeMove.boundingBox(), badgeResize.locator('span').boundingBox(), heroBadge.boundingBox(),
    heroBadge.evaluate(element => {
      const style = getComputedStyle(element);
      const { width, height } = element.getBoundingClientRect();
      const inset = parseFloat(style.outlineOffset) + parseFloat(style.outlineWidth) / 2;
      const radius = Math.min(parseFloat(style.borderBottomRightRadius) || 0, width / 2, height / 2);
      const effectiveRadius = Math.max(0, radius + inset);
      const arcInset = 1 - Math.SQRT1_2;
      return { inset, arcDelta: effectiveRadius * arcInset };
    }),
  ]);
  assert.ok(badgeBox && moveBox && dotBox && liveBox);
  assert.ok(Math.max(badgeBox.y - moveBox.y - moveBox.height, moveBox.y - badgeBox.y - badgeBox.height) <= 9);
  assert.ok(Math.abs(dotBox.x + dotBox.width / 2 - (liveBox.x + liveBox.width + outlineMetrics.inset - outlineMetrics.arcDelta)) <= 1.5,
    'The badge resize dot must be centered on the live rounded outline');
  const badgeX = () => heroBadge.evaluate(element => element.getBoundingClientRect().left);
  const baselineBadgeX = await badgeX();
  await badgeMove.click();
  const flow = waitPost(page, 'preview', 'nudge');
  await page.getByRole('button', { name: 'Move right', exact: true }).click();
  const flowDraft = await (await flow).json();
  assert.equal(flowDraft.success, true, flowDraft.error);
  await idle();
  assert.match(await heroBadge.getAttribute('class') || '', /\bml-1\b/);
  assert.doesNotMatch(await heroBadge.getAttribute('class') || '', /translate-[xy]-/);
  assert.ok((await badgeX()) > baselineBadgeX + .5);
  await page.getByRole('button', { name: 'Discard draft', exact: true }).first().click();
  await idle();
  await until(badgeX, value => Math.abs(value - baselineBadgeX) <= .5, 'Discard did not restore the badge position');
  assert.deepEqual(readFileSync(sourceFile), originalSource);
  console.log('PASS the Haven badge resize dot sits on the live outline, and flow arrows stage a real movement');

  const ctaLink = frame.getByRole('link', { name: /Enter the Haven/ });
  await ctaLink.click();
  await page.mouse.move(10, 10);
  await badgeOverlay.locator('xpath=self::*[@data-resize-measured="true"]').waitFor({ timeout: 30000 });
  const ctaEdges = () => badgeOverlay.locator('[data-resize-handle]:enabled').evaluateAll(els => els.map(el => el.getAttribute('data-resize-handle')));
  await until(ctaEdges, list => JSON.stringify(list) === JSON.stringify(['e', 's']), 'Haven capsule CTA must expose e and s without crowded se');
  const ctaEast = await badgeOverlay.locator('[data-resize-handle="e"]').boundingBox();
  assert.ok(ctaEast);
  const ctaPreview = waitPost(page, 'preview', 'style');
  await page.mouse.move(ctaEast.x + ctaEast.width / 2, ctaEast.y + ctaEast.height / 2);
  await page.mouse.down();
  await page.mouse.move(ctaEast.x + ctaEast.width / 2 + 32, ctaEast.y + ctaEast.height / 2, { steps: 3 });
  await page.mouse.up();
  assert.deepEqual(await ctaEdges(), ['e', 's'], 'Capsule handles must remain present immediately after resize pointerup');
  const ctaDraft = await (await ctaPreview).json();
  assert.equal(ctaDraft.success, true, ctaDraft.error);
  await idle();
  await until(ctaEdges, list => JSON.stringify(list) === JSON.stringify(['e', 's']), 'Capsule handles must remain present after resize draft settles');
  await page.getByRole('button', { name: 'Discard draft', exact: true }).first().click();
  await idle();
  console.log('PASS Haven capsule CTA keeps clean cardinal handles without post-edit loss');

  const target = frame.locator('p').filter({ hasText: 'Haven provides an elevated digital space' });
  await target.waitFor();
  const appearance = () => target.evaluate(element => {
    const style = getComputedStyle(element);
    const bounds = element.getBoundingClientRect();
    return { classes: element.className, revision: element.getAttribute('data-slightnudge-revision'), fontSize: style.fontSize,
      x: Math.round(bounds.x), y: Math.round(bounds.y), width: Math.round(bounds.width), height: Math.round(bounds.height), translate: style.translate };
  });
  const baseline = await appearance();
  assert.equal(baseline.revision, revision(originalSource));
  const sourceLine = heroLines.findIndex(line => line.includes('<p className="' + copyClass + '"')) + 1;
  const sourceColumn = heroLines[sourceLine - 1].indexOf('<p') + 1;
  assert.equal(await target.getAttribute('data-source-file'), sourcePath);
  assert.equal(await target.getAttribute('data-source-line'), String(sourceLine));
  assert.equal(await target.getAttribute('data-source-column'), String(sourceColumn));
  await target.click({ position: { x: 24, y: 16 } });
  const overlay = page.getByLabel('Selected source element', { exact: true });
  await overlay.and(page.locator(`[data-sn-file="${sourcePath}"][data-sn-line="${sourceLine}"]`)).waitFor();
  assert.equal(await overlay.getAttribute('data-sn-file'), sourcePath);
  assert.equal(await overlay.getAttribute('data-sn-line'), String(sourceLine));
  const inspected = await (await page.request.post(server.url + '/api/slightnudge/repositories/' + id + '/inspect', { data: {
    path: sourcePath, line: sourceLine, column: sourceColumn, tagName: 'p', sourceRevision: baseline.revision,
    instance: await target.getAttribute('data-slightnudge-callsite'), includeUndoTarget: false,
  }, timeout: 90000 })).json();
  assert.equal(inspected.safeToEdit, true, JSON.stringify(inspected));
  console.log('PASS exact JSX source selected in the Vite preview');

  const formatting = page.getByRole('toolbar', { name: 'Selection formatting' });
  const fontSize = formatting.getByRole('combobox', { name: 'Font size', exact: true });
  await fontSize.waitFor();
  const styled = waitPost(page, 'preview', 'style');
  await fontSize.selectOption('text-2xl');
  const styleDraft = await (await styled).json();
  assert.equal(styleDraft.success, true, styleDraft.error);
  await until(appearance, result => result.fontSize === '24px', 'Vite did not render the font edit');
  await idle();

  const east = overlay.locator('[data-resize-handle="e"]');
  await east.waitFor({ timeout: 30000 });
  const startWidth = (await appearance()).width;
  const resize = waitPost(page, 'preview', 'style');
  await drag(page, east, -64);
  const resizeDraft = await (await resize).json();
  assert.equal(resizeDraft.success, true, resizeDraft.error);
  const resized = await until(appearance, result => result.width < startWidth - 10, 'Vite did not render the narrower paragraph');
  await idle();

  const moveGrip = page.getByRole('button', { name: 'Move element', exact: true });
  const moveMode = page.getByLabel('Editor toolbar', { exact: true }).getByRole('button', { name: 'Free Move', exact: true });
  const moveOptions = page.getByRole('group', { name: 'Move selected element', exact: true });
  await moveMode.waitFor();
  assert.equal(await moveMode.getAttribute('aria-pressed'), 'false');
  await drag(page, moveGrip, 48);
  await moveOptions.waitFor();
  assert.match(await moveOptions.innerText(), /Drag up or down past a sibling to reorder/);
  const unshifted = await appearance();
  assert.equal(unshifted.x, resized.x);
  assert.equal(unshifted.classes, resized.classes);
  await moveMode.click();
  await moveOptions.waitFor({ state: 'hidden' });
  assert.equal(await moveMode.getAttribute('aria-pressed'), 'true');

  const moved = waitPost(page, 'preview', 'move');
  await page.keyboard.down('Control');
  try { await drag(page, moveGrip, 48); }
  finally { await page.keyboard.up('Control'); }
  const moveDraft = await (await moved).json();
  assert.equal(moveDraft.success, true, moveDraft.error);
  assert.match(moveDraft.newClassName, /translate-x-\[48px\]/);
  assert.doesNotMatch(moveDraft.newClassName, /translate-y-/);
  const staged = await until(appearance, result => result.classes === moveDraft.newClassName, 'Vite did not render the move');
  assert.match(staged.translate, /^48px(?: 0px)?$/);
  assert.equal(staged.x, resized.x + 48);
  assert.equal(staged.y, resized.y);
  assert.deepEqual(readFileSync(sourceFile), originalSource);
  await page.getByLabel('Draft status', { exact: true }).filter({ hasText: /3 changes/ }).first().waitFor();

  const save = waitPost(page, 'apply');
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  const saved = await (await save).json();
  assert.equal(saved.success, true, saved.error);
  await page.getByLabel('Editor notice').filter({ hasText: /^Changes saved$/ }).waitFor({ timeout: 90000 });
  const expected = Buffer.from(originalSource.toString('utf8').replace('className="' + copyClass + '"', 'className="' + staged.classes + '"'));
  assert.deepEqual(readFileSync(sourceFile), expected, 'Save must touch only the selected JSX className');
  assert.equal((await page.request.get(server.url + '/api/slightnudge/apply/status', { timeout: 120000 })).status(), 405);
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 90000 });
  await ready();
  await idle();
  await page.getByRole('dialog', { name: 'Recover previous source operation' }).waitFor({ state: 'hidden', timeout: 90000 });
  assert.deepEqual(await appearance(), { ...staged, revision: revision(expected) });
  console.log('PASS Vite style, resize, and Free Move match after Save and full reload');

  for (const endpoint of ['undo', 'undo/status']) {
    assert.equal((await page.request.get(server.url + '/api/slightnudge/' + endpoint, { timeout: 120000 })).status(), 405);
  }
  const undo = page.waitForRequest(req => new URL(req.url()).pathname === '/api/slightnudge/undo'
    && req.method() === 'POST', { timeout: 90000 });
  void undo.catch(() => {});
  await page.keyboard.press('Control+z');
  await undo;
  await page.getByLabel('Editor notice').filter({ hasText: /^Undid / }).waitFor({ timeout: 90000 });
  await ready();
  assert.deepEqual(await appearance(), baseline);
  assert.deepEqual(readFileSync(sourceFile), originalSource);
  assert.deepEqual(readFileSync(join(originalRoot, sourcePath)), originalSource);
  console.log('PASS Vite Ctrl+Z restores the original appearance and exact source bytes');

  const communityPath = 'src/components/CommunityPreview.tsx';
  const communityFile = join(project, communityPath);
  const originalCommunity = readFileSync(communityFile);
  const community = frame.locator('#community');
  const firstGen = community.getByRole('heading', { name: 'First-Gen Students', exact: true });
  const revisedTitle = community.getByRole('heading', { name: 'First-Generation Students', exact: true });
  const oldCount = community.locator('p').filter({ hasText: '890+ Members' });
  const revisedCount = community.locator('p').filter({ hasText: '900+ Members' });
  const unchanged = community.getByRole('heading', { name: 'Exam Anxiety', exact: true });
  const independentCards = ['Imposter Syndrome', 'First-Gen Students', 'Exam Anxiety']
    .every(title => originalCommunity.includes(`>${title}</h3>`));
  if (independentCards) {
    const card = community.getByRole('heading', { name: 'Imposter Syndrome', exact: true }).locator('..');
    const neighbors = [firstGen.locator('..'), unchanged.locator('..')];
    const readCard = (target: Locator) => target.evaluate(element => {
      const css = getComputedStyle(element);
      return { classes: element.getAttribute('class')!, background: css.backgroundColor, radius: css.borderRadius,
        padding: [css.paddingTop, css.paddingRight, css.paddingBottom, css.paddingLeft] };
    });
    const originalAppearance = await readCard(card);
    const untouchedNeighbors = await Promise.all(neighbors.map(readCard));
    const formatting = page.getByRole('toolbar', { name: 'Selection formatting' });
    const selectCard = async (target: Locator) => {
      const location = await target.evaluate(element => [element.getAttribute('data-source-file'),
        element.getAttribute('data-source-line'), element.getAttribute('data-source-column'), 'div'].join(':'));
      await target.click({ position: { x: 130, y: 16 } });
      await selected.and(page.locator(`[data-selected-source="${location}"]`)).waitFor();
      await formatting.getByRole('combobox', { name: 'Padding' }).waitFor();
      assert.equal(await formatting.getByRole('combobox', { name: 'Padding' }).isEnabled(), true);
    };
    for (const target of [...neighbors, card]) await selectCard(target);
    const change = async (click: () => Promise<unknown>) => {
      const response = waitPost(page, 'preview', 'style');
      await click();
      const result = await (await response).json();
      assert.equal(result.success, true, result.error);
      await idle();
    };
    await formatting.getByRole('button', { name: 'More formatting options' }).click();
    await change(() => page.getByRole('button', { name: 'Fill: Blue', exact: true }).click());
    const closeOptions = page.getByRole('button', { name: 'Close formatting options' });
    if (await closeOptions.isVisible()) await closeOptions.click();
    await change(() => formatting.getByRole('combobox', { name: 'Padding' }).selectOption('p-4'));
    await page.getByRole('button', { name: 'Borders and radius' }).click();
    const radius = page.getByRole('textbox', { name: 'Custom radius px' });
    await radius.fill('20');
    await change(() => radius.press('Enter'));
    await page.getByLabel('Draft status', { exact: true }).filter({ hasText: /3 changes/ }).first().waitFor();
    const drafted = await until(() => readCard(card), appearance => appearance.radius === '20px' && appearance.padding.every(value => value === '16px'), 'Card style did not settle');
    assert.match(drafted.classes, /\bbg-blue-600\b/);
    assert.notEqual(drafted.background, originalAppearance.background);
    assert.deepEqual(await Promise.all(neighbors.map(readCard)), untouchedNeighbors);
    assert.deepEqual(readFileSync(communityFile), originalCommunity);

    const saveCard = waitPost(page, 'apply');
    await page.getByRole('button', { name: 'Save changes', exact: true }).click();
    const savedCard = await (await saveCard).json();
    assert.equal(savedCard.success, true, savedCard.error);
    await page.getByLabel('Editor notice').filter({ hasText: /^Changes saved$/ }).waitFor({ timeout: 90000 });
    assert.deepEqual(readFileSync(communityFile), Buffer.from(originalCommunity.toString('utf8')
      .replace(`className="${originalAppearance.classes}"`, `className="${drafted.classes}"`)));
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 90000 });
    await ready();
    await idle();
    assert.deepEqual(await readCard(card), drafted);
    assert.deepEqual(await Promise.all(neighbors.map(readCard)), untouchedNeighbors);

    const undoCard = waitPost(page, 'undo');
    await page.keyboard.press('Control+z');
    const undoneCard = await (await undoCard).json();
    assert.equal(undoneCard.success, true, undoneCard.error);
    await page.getByLabel('Editor notice').filter({ hasText: /^Undid / }).waitFor({ timeout: 90000 });
    await ready();
    assert.deepEqual(await readCard(card), originalAppearance);
    assert.deepEqual(await Promise.all(neighbors.map(readCard)), untouchedNeighbors);
    assert.deepEqual(readFileSync(communityFile), originalCommunity);
    console.log('PASS all three Haven cards are editable. Background, radius and padding match after Save and reload, and Ctrl+Z restores exact bytes');

    const readOrder = () => community.getByRole('heading', { level: 3 }).allTextContents();
    const initialOrder = await readOrder();
    await selectCard(card);
    const [beforeCard, nextCard] = await Promise.all([card.boundingBox(), neighbors[0].boundingBox()]);
    assert.ok(beforeCard && nextCard);
    const reorder = waitPost(page, 'preview', 'reorder');
    await drag(page, page.getByRole('button', { name: 'Move element', exact: true }), nextCard.x - beforeCard.x, async () => {
      await page.locator('[data-sn-reorder-indicator]').waitFor();
      const [heldBox, heldCard] = await Promise.all([overlay.boundingBox(), card.boundingBox()]);
      assert.ok(heldBox && heldCard);
      assert.ok(Math.abs(heldCard.x - beforeCard.x) <= 1, 'The real card stays in flow until drop');
      assert.ok(Math.abs(heldBox.x - heldCard.x) <= 1 && Math.abs(heldBox.width - heldCard.width) <= 1, 'The outline stays on the card during reorder');
    });
    const reordered = await (await reorder).json();
    assert.equal(reordered.success, true, reordered.error);
    await idle();
    const expectedOrder = ['First-Gen Students', 'Imposter Syndrome', 'Exam Anxiety'];
    await until(readOrder, order => order.join('|') === expectedOrder.join('|'), 'Drag did not reorder the hover-transformed card');
    assert.equal((await readCard(card)).classes, originalAppearance.classes);
    const reorderSave = waitPost(page, 'apply');
    await page.getByRole('button', { name: 'Save changes', exact: true }).click();
    const savedOrder = await (await reorderSave).json();
    assert.equal(savedOrder.success, true, savedOrder.error);
    await page.getByLabel('Editor notice').filter({ hasText: /^Changes saved$/ }).waitFor({ timeout: 90000 });
    // Keep the dev route's compile time out of the tab's recovery request.
    assert.equal((await page.request.get(server.url + '/api/slightnudge/apply/status', { timeout: 120000 })).status(), 405);
    assert.equal((await page.request.get(server.url + '/api/slightnudge/token', { timeout: 120000 })).status(), 200);
    const recovery = waitPost(page, 'apply/status');
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 90000 });
    const recovered = await (await recovery).json();
    assert.equal(recovered.success, true, recovered.error);
    await ready();
    await idle();
    await page.getByRole('dialog', { name: 'Recover previous source operation' }).waitFor({ state: 'hidden', timeout: 90000 });
    assert.deepEqual(await readOrder(), expectedOrder);
    const reorderUndo = waitPost(page, 'undo');
    await page.keyboard.press('Control+z');
    const undoOrder = await (await reorderUndo).json();
    assert.equal(undoOrder.success, true, undoOrder.error);
    await page.getByLabel('Editor notice').filter({ hasText: /^Undid / }).waitFor({ timeout: 90000 });
    assert.deepEqual(await readOrder(), initialOrder);
    assert.deepEqual(readFileSync(communityFile), originalCommunity);
    console.log('PASS default drag reorders a hover-transformed Haven card through Save, reload and exact Ctrl+Z without adding translation utilities');
  } else {
    const itemTools = page.getByRole('toolbar', { name: 'List item data' });
    const editItem = async (target: Locator, value: string, decorated = false) => {
      await target.click();
      await itemTools.getByRole('button', { name: 'Edit text', exact: true }).click();
      const field = decorated ? itemTools.getByRole('textbox', { name: 'Item text' }) : frame.getByRole('textbox', { name: 'Edit selected text' });
      await field.fill(value);
      const review = waitPost(page, 'preview', 'list-data');
      if (decorated) await itemTools.getByRole('button', { name: 'Preview', exact: true }).click();
      else await field.press('Enter');
      const result = await (await review).json();
      assert.equal(result.success, true, result.error);
      await idle();
    };
    assert.equal(await firstGen.getAttribute('data-slightnudge-item-index'), '1');
    await editItem(firstGen, 'First-Generation Students');
    await revisedTitle.waitFor();
    await editItem(oldCount, '900+ Members', true);
    await revisedCount.waitFor();
    assert.equal(await revisedCount.locator('span').textContent(), 'group');
    await unchanged.waitFor();
    assert.deepEqual(readFileSync(communityFile), originalCommunity);
    assert.equal((await page.request.get(server.url + '/api/slightnudge/apply', { timeout: 90000 })).status(), 405);
    const listSave = waitPost(page, 'apply');
    await page.getByRole('button', { name: 'Save changes', exact: true }).click();
    assert.equal((await (await listSave).json()).success, true);
    await page.getByLabel('Editor notice').filter({ hasText: /^Changes saved$/ }).waitFor({ timeout: 45000 }).catch(async error => {
      console.error('List save notice', await page.getByLabel('Editor notice').allTextContents());
      console.error('List preview status', await page.locator('[data-source-ready]').getAttribute('data-source-ready'));
      throw error;
    });
    assert.deepEqual(readFileSync(communityFile), Buffer.from(originalCommunity.toString('utf8')
      .replace('"First-Gen Students"', '"First-Generation Students"').replace('"890+ Members"', '"900+ Members"')));
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 90000 });
    await ready();
    await idle();
    await revisedTitle.waitFor();
    await revisedCount.waitFor();
    await unchanged.waitFor();
    assert.equal((await page.request.get(server.url + '/api/slightnudge/undo', { timeout: 90000 })).status(), 405);
    const listUndo = waitPost(page, 'undo');
    await page.keyboard.press('Control+z');
    assert.equal((await (await listUndo).json()).success, true);
    await firstGen.waitFor();
    await oldCount.waitFor();
    assert.deepEqual(readFileSync(communityFile), originalCommunity);
    console.log('PASS Haven list title and member count preserve siblings and the icon through Save, reload and exact Undo');
  }
  assert.deepEqual(canvasErrors, []);
} catch (error) {
  console.error(canvasErrors);
  console.error(server?.output().slice(-6200));
  console.error(viteLog.slice(-3800));
  throw error;
} finally {
  await browser?.close();
  if (vite?.pid && vite.exitCode === null) {
    if (process.platform === 'win32') {
      try { execFileSync('taskkill.exe', ['/pid', String(vite.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); } catch { vite.kill(); }
    } else vite.kill();
  }
  await server?.close();
}

async function drag(page: Page, handle: Locator, dx: number, inspectHeld?: () => Promise<void>) {
  await handle.waitFor({ timeout: 15000 });
  const bounds = await handle.boundingBox();
  assert.ok(bounds, 'The handle must be present before dragging');
  const x = bounds.x + bounds.width / 2;
  const y = bounds.y + bounds.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  try {
    await page.mouse.move(x + dx, y, { steps: 5 });
    await inspectHeld?.();
  } finally {
    await page.mouse.up();
  }
}

async function verifyQueuedMoves(page: Page, host: string, file: string) {
  const frame = page.frameLocator('iframe[title="Actual project"]');
  const badge = frame.locator('span').filter({ hasText: /^colors_spark$/ }).locator('..');
  const paragraph = frame.getByText(/^Haven provides an elevated digital space/);
  const overlay = page.getByLabel('Selected source element', { exact: true });
  const handle = overlay.getByRole('button', { name: 'Move element', exact: true });
  const mode = page.getByLabel('Editor toolbar', { exact: true }).getByRole('button', { name: 'Free Move', exact: true });
  const notice = page.getByLabel('Editor notice');
  const x = (target: Locator) => target.evaluate(element => parseFloat(getComputedStyle(element).translate) || 0);
  const original = readFileSync(file);
  const [badgeClasses, paragraphClasses] = await Promise.all([badge.getAttribute('class'), paragraph.getAttribute('class')]);
  const moves: Array<() => void> = [];
  const pattern = '**/api/slightnudge/preview';
  const pauseMoves = async (route: Route) => {
    if (route.request().postDataJSON()?.kind !== 'move') { await route.continue(); return; }
    const response = await route.fetch();
    await new Promise<void>(resume => moves.push(resume));
    await route.fulfill({ response });
  };
  const waitForMove = (count: number) => until(async () => moves.length, length => length === count, `Move ${count} did not return from the draft API`, 45000);
  const select = async (target: Locator, tag: 'div' | 'p', path = sourcePath) => {
    await target.click({ position: { x: 125, y: 16 } });
    await overlay.and(page.locator(`[data-sn-file="${path}"][data-sn-tag="${tag}"]`)).waitFor();
  };
  const moveBy = async (distance: number) => {
    await page.keyboard.down('Control');
    try { await drag(page, handle, distance); } finally { await page.keyboard.up('Control'); }
  };
  await page.route(pattern, pauseMoves);
  try {
    await select(badge, 'div');
    await mode.click({ timeout: 90000 });
    await moveBy(48);
    await waitForMove(1);
    assert.equal(await x(badge), 48);
    await select(paragraph, 'p');
    await moveBy(64);
    await until(() => x(paragraph), value => value === 64, 'The paragraph did not reach the dropped position');
    assert.equal(await x(badge), 48, 'Starting a new move must leave the first drop visible');
    moves[0]();
    await waitForMove(2);
    assert.equal(await x(paragraph), 64, 'The older response must leave another pending element in place');
    assert.equal(await overlay.getAttribute('data-sn-tag'), 'p', 'An older drag cannot steal selection');
    moves[1]();
    const draft = page.getByLabel('Draft status', { exact: true });
    await draft.filter({ hasText: /2 changes/ }).first().waitFor();

    await select(badge, 'div');
    await moveBy(32);
    await waitForMove(3);
    await moveBy(36);
    await until(() => x(badge), value => value === 116, 'The badge did not reach its latest dropped position');
    moves[2]();
    await waitForMove(4);
    assert.equal(await x(badge), 116, 'An older edit to the same element must leave the latest drop visible');
    moves[3]();
    await draft.filter({ hasText: /4 changes/ }).first().waitFor();
    assert.deepEqual(readFileSync(file), original);
    console.log('PASS queued Haven moves stay at the latest dropped positions while older drafts are verified');

    assert.equal((await page.request.get(host + '/api/slightnudge/draft-view', { timeout: 90000 })).status(), 405);
    await select(paragraph, 'p');
    const iframe = page.locator('iframe[title="Actual project"]');
    const beforeReconnect = await iframe.getAttribute('src');
    await frame.locator('html').evaluate(element => element.setAttribute('data-test-drop-cancel-gesture', ''));
    await page.keyboard.down('Control');
    try {
      await drag(page, handle, 28, async () => {
        await until(() => x(paragraph), value => value === 92, 'The interrupted move did not preview');
        await page.keyboard.press('Escape');
      });
    } finally { await page.keyboard.up('Control'); }
    await frame.locator('html[data-test-cancel-gesture-dropped]').waitFor({ timeout: 4500 });
    await page.waitForFunction(previous => document.querySelector('iframe[title="Actual project"]')?.getAttribute('src') !== previous, beforeReconnect);
    await page.locator('[data-source-ready=true]').waitFor({ timeout: 90000 });
    await until(() => x(paragraph), value => value === 64, 'Reconnect did not restore the last verified move', 45000);
    assert.equal(await x(badge), 116);
    await draft.filter({ hasText: /4 changes/ }).first().waitFor();
    assert.equal(moves.length, 4, 'An interrupted drag must not create a draft');
    assert.deepEqual(readFileSync(file), original);
    console.log('PASS a lost cancel message reconnects Haven and restores all verified drafts');

    const save = waitPost(page, 'apply');
    await page.getByRole('button', { name: 'Save changes', exact: true }).click();
    const saved = await (await save).json();
    assert.equal(saved.success, true, saved.error);
    await notice.filter({ hasText: /^Changes saved$/ }).waitFor({ timeout: 90000 });
    assert.deepEqual(readFileSync(file), Buffer.from(original.toString('utf8')
      .replace(`className="${badgeClasses}"`, `className="${badgeClasses} translate-x-[116px]"`)
      .replace(`className="${paragraphClasses}"`, `className="${paragraphClasses} translate-x-[64px]"`)));
    assert.equal((await page.request.get(host + '/api/slightnudge/apply/status', { timeout: 120000 })).status(), 405);
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 90000 });
    await page.locator('[data-source-ready=true]').waitFor({ timeout: 90000 });
    await page.getByRole('dialog', { name: 'Recover previous source operation' }).waitFor({ state: 'hidden', timeout: 90000 });
    assert.deepEqual(await Promise.all([x(badge), x(paragraph)]), [116, 64]);
    for (const endpoint of ['undo', 'undo/status']) {
      assert.equal((await page.request.get(host + '/api/slightnudge/' + endpoint, { timeout: 120000 })).status(), 405);
    }
    const undo = page.waitForRequest(request => new URL(request.url()).pathname === '/api/slightnudge/undo'
      && request.method() === 'POST', { timeout: 90000 });
    void undo.catch(() => {});
    await page.keyboard.press('Control+z');
    await undo;
    await notice.filter({ hasText: /^Undid / }).waitFor({ timeout: 90000 });
    assert.deepEqual(await Promise.all([x(badge), x(paragraph)]), [0, 0]);
    assert.deepEqual(readFileSync(file), original);
    console.log('PASS queued Haven moves match after Save and full reload, and Ctrl+Z restores the exact source');

    const community = frame.getByText(/^Join micro-communities built around shared academic/);
    await select(badge, 'div');
    await mode.click();
    await moveBy(48);
    await waitForMove(5);
    await select(community, 'p', 'src/components/CommunityPreview.tsx');
    await moveBy(64);
    await waitForMove(6);
    moves[4]();
    moves[5]();
    await page.locator('[aria-label="Visual editing workspace"][aria-busy="false"]').waitFor();
    assert.deepEqual(await Promise.all([x(badge), x(community)]), [48, 64]);
    assert.match(await badge.getAttribute('class') || '', /translate-x-\[48px\]/);
    assert.match(await community.getAttribute('class') || '', /translate-x-\[64px\]/);
    await page.getByRole('button', { name: 'Discard draft', exact: true }).first().click();
    await notice.filter({ hasText: 'Draft discarded' }).waitFor();
    assert.deepEqual(await Promise.all([x(badge), x(community)]), [0, 0]);
    console.log('PASS simultaneous Haven responses preserve verified moves from both source files');
  } finally {
    for (const resume of moves) resume();
    await page.unroute(pattern, pauseMoves);
  }
}

async function verifySurfaceAndContentResize(page: Page, host: string, project: string) {
  const frame = page.frameLocator('iframe[title="Actual project"]');
  const overlay = page.getByLabel('Selected source element', { exact: true });
  const notice = page.getByLabel('Editor notice');
  const panel = frame.getByRole('heading', { name: /Your journey to a calmer academic life/ }).locator('xpath=../..');
  const badge = frame.locator('span').filter({ hasText: /^colors_spark$/ }).locator('..');
  const card = frame.getByRole('heading', { name: 'First-Gen Students', exact: true }).locator('..');
  assert.equal((await page.request.get(host + '/api/slightnudge/apply/status', { timeout: 120000 })).status(), 405);

  for (const [target, component, position, isRadius] of [
    [panel, 'CTA', { x: 95, y: 105 }, true],
    [badge, 'Hero', { x: 130, y: 18 }, false],
    [card, 'CommunityPreview', { x: 130, y: 18 }, false],
  ] as const) {
    const path = 'src/components/' + component + '.tsx';
    const file = join(project, path);
    const original = readFileSync(file);
    if (component === 'CommunityPreview' && !original.includes('>First-Gen Students</h3>')) continue;
    const read = () => target.evaluate(element => ({
      classes: element.getAttribute('class') || '',
      radius: parseFloat(getComputedStyle(element).borderTopLeftRadius),
      width: element.getBoundingClientRect().width,
      overflow: element.scrollWidth - element.clientWidth,
    }));
    const before = await read();
    const line = await target.getAttribute('data-source-line');
    const sourceLine = Number(line) - 1;
    const sourceLines = original.toString('utf8').split(/(?<=\n)/);
    assert.ok(sourceLines[sourceLine]?.includes(`className="${before.classes}"`));
    await target.click({ position });
    await overlay.and(page.locator(`[data-sn-file="${path}"][data-sn-line="${line}"]`)).waitFor();

    const handle = isRadius ? page.getByRole('slider', { name: 'Adjust corner radius', exact: true })
      : overlay.locator(component === 'Hero' ? '[data-resize-handle="se"]:enabled' : '[data-resize-handle="e"]:enabled');
    const changed = (result: Awaited<ReturnType<typeof read>>) => isRadius ? result.radius > before.radius + 24
      : result.width < before.width - 8 && result.overflow <= 1;
    const response = waitPost(page, 'preview', 'style');
    let held = before;
    await drag(page, handle, isRadius ? 145 : -450, async () => {
      held = await until(read, changed, component + ' did not render the requested edit while dragging');
      const bounds = await overlay.boundingBox();
      assert.ok(bounds && Math.abs(bounds.width - held.width) <= 1, 'The outline follows the rendered width');
    });
    const draft = await (await response).json();
    assert.equal(draft.success, true, draft.error);
    const staged = await until(read, result => result.classes === draft.newClassName, component + ' did not render the draft classes');
    assert.ok(changed(staged));
    assert.ok(Math.abs(staged.width - held.width) <= 1 && staged.radius === held.radius);
    assert.deepEqual(readFileSync(file), original);

    await page.getByRole('button', { name: 'Save changes', exact: true }).click();
    await notice.filter({ hasText: /^Changes saved$/ }).waitFor({ timeout: 90000 });
    sourceLines[sourceLine] = sourceLines[sourceLine].replace(`className="${before.classes}"`, `className="${staged.classes}"`);
    assert.deepEqual(readFileSync(file), Buffer.from(sourceLines.join('')), 'Save must edit the selected source even when siblings share the same classes');
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 90000 });
    await page.locator('[data-source-ready=true]').waitFor({ timeout: 90000 });
    await page.getByRole('dialog', { name: 'Recover previous source operation' }).waitFor({ state: 'hidden', timeout: 90000 });
    assert.deepEqual(await read(), staged);

    for (const endpoint of ['undo', 'undo/status']) {
      assert.equal((await page.request.get(host + '/api/slightnudge/' + endpoint, { timeout: 120000 })).status(), 405);
    }
    const undo = page.waitForRequest(request => new URL(request.url()).pathname === '/api/slightnudge/undo'
      && request.method() === 'POST', { timeout: 90000 });
    void undo.catch(() => {});
    await page.keyboard.press('Control+z');
    await undo;
    await notice.filter({ hasText: /^Undid / }).waitFor({ timeout: 90000 });
    assert.deepEqual(await read(), before);
    assert.deepEqual(readFileSync(file), original);
    console.log(`PASS Haven ${component} ${isRadius ? 'outer radius' : 'content width'} matches during drag, Save, full reload and exact Ctrl+Z`);
  }
}
