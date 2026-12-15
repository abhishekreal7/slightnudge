import assert from 'node:assert/strict';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, type APIResponse, type Browser, type Locator, type Page } from 'playwright';
import sharp from 'sharp';
import { startFidelityServer } from './helpers/fidelity-server';
import { findFreePort } from './helpers/test-server';

// Runs the real KeyMail page with a separate source copy and edit history.
// Run from SlightNudge after importing KeyMail and installing its dependencies.
const id = 'abhishekreal7-keymail';
const textStylesOnly = process.env.SN_KEYMAIL_TEXT_STYLES_ONLY === '1';
const sourcePath = 'src/components/landing/HeroSection.tsx';
const imported = resolve(process.env.SLIGHTNUDGE_KEYMAIL_PROJECT || join('.slightnudge/repositories', id));
const originalConfig = join(imported, 'next.config.slightnudge-original.ts');
assert.ok(existsSync(join(imported, 'node_modules/next/dist/bin/next')),
  `Install the KeyMail dependencies in ${imported} or set SLIGHTNUDGE_KEYMAIL_PROJECT to a checkout with dependencies installed.`);
const original = readFileSync(join(imported, sourcePath));
const originalText = original.toString('utf8');
const revision = (source: Buffer) => createHash('sha256').update(source.toString('utf8').replace(/^\uFEFF/, '')).digest('hex');
const headlineLine = originalText.split(/\r?\n/).findIndex(line => line.includes('{/* Headline */}')) + 2;
const dashboardLine = originalText.split(/\r?\n/).findIndex(line => line.includes('rounded-[24px] shadow-2xl border')) + 1;
assert.ok(headlineLine > 1, 'KeyMail must have its landing page headline');
assert.ok(dashboardLine > 1, 'KeyMail must have its rounded dashboard preview');
const port = await findFreePort(56000);
const projectUrl = 'http://127.0.0.1:' + port;
let server: Awaited<ReturnType<typeof startFidelityServer>> | undefined;
let keymail: ChildProcess | undefined;
let keymailLog = '';
let browser: Browser | undefined;
let releaseInspection: (() => void) | undefined;
const previewFailures: string[] = [];

async function stopKeymail() {
  if (!keymail?.pid || keymail.exitCode !== null) return;
  if (process.platform === 'win32') {
    try { execFileSync('taskkill.exe', ['/pid', String(keymail.pid), '/T', '/F'], { stdio: 'ignore' }); }
    catch { keymail.kill(); }
  } else keymail.kill();
}

async function until<T>(read: () => Promise<T>, accept: (value: T) => boolean, label: string, timeout = 10000) {
  const deadline = Date.now() + timeout;
  let value: T;
  do {
    value = await read();
    if (accept(value)) return value;
    await delay(16);
  } while (Date.now() < deadline);
  assert.fail(`${label}: ${JSON.stringify(value)}`);
}

type Bounds = NonNullable<Awaited<ReturnType<Locator['boundingBox']>>>;
const close = (a: Bounds, b: Bounds, tolerance = 1) =>
  (['x', 'y', 'width', 'height'] as const).every(axis => Math.abs(a[axis] - b[axis]) <= tolerance);
const waitPost = (page: Page, endpoint: string, kind?: string) => page.waitForResponse(response =>
  new URL(response.url()).pathname === '/api/slightnudge/' + endpoint && response.request().method() === 'POST' &&
  (!kind || response.request().postDataJSON()?.kind === kind), { timeout: 90000 });

keymailSmoke: try {
  server = await startFidelityServer(false, workspace => {
    const testProject = join(workspace, '.slightnudge/repositories', id);
    mkdirSync(testProject, { recursive: true });
    for (const directory of ['src', 'public']) cpSync(join(imported, directory), join(testProject, directory), { recursive: true });
    for (const file of ['package.json', 'package-lock.json', 'tsconfig.json', 'postcss.config.mjs']) copyFileSync(join(imported, file), join(testProject, file));
    copyFileSync(existsSync(originalConfig) ? originalConfig : join(imported, 'next.config.ts'), join(testProject, 'next.config.ts'));
    symlinkSync(join(imported, 'node_modules'), join(testProject, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
    execFileSync('git', ['init', '--quiet'], { cwd: testProject, windowsHide: true });
    execFileSync('git', ['add', '--', 'src', 'public', 'package.json', 'tsconfig.json'], { cwd: testProject, windowsHide: true, stdio: 'pipe' });
    writeFileSync(join(workspace, '.slightnudge/repositories.json'), JSON.stringify([{
      id, name: 'keymail', owner: 'abhishekreal7', url: 'https://github.com/abhishekreal7/keymail', defaultBranch: 'master',
      localPath: testProject, importedAt: new Date().toISOString(),
    }]));
    execFileSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e',
      `const {installNextSourceAdapter}=await import('./lib/slightnudge/next-source-adapter.ts');await installNextSourceAdapter(${JSON.stringify(id)});`],
      { cwd: workspace, timeout: 30000, windowsHide: true });
    keymail = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'dev', '--webpack', '-H', '127.0.0.1', '-p', String(port)], {
      cwd: testProject, windowsHide: true, env: { ...process.env, NODE_ENV: 'development', NEXT_TELEMETRY_DISABLED: '1',
        ...(textStylesOnly ? { NEXT_FONT_GOOGLE_MOCKED_RESPONSES: join(workspace, 'test-fidelity-fonts.cjs') } : {}) },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    keymail.stdout?.on('data', data => { keymailLog += String(data); });
    keymail.stderr?.on('data', data => { keymailLog += String(data); });
  }, { warmup: !textStylesOnly });
  const testSource = join(server.root, '.slightnudge/repositories', id, sourcePath);
  assert.deepEqual(readFileSync(testSource), original);
  await until(async () => keymailLog, log => /Ready in/.test(log), 'KeyMail did not start', 60000);
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  page.on('console', message => {
    const text = message.text();
    if (text.startsWith('KeyMail preview refusal:')) previewFailures.push(text);
    if (text.startsWith('KeyMail browser error:')) console.error(text);
  });
  await page.addInitScript(() => {
    window.addEventListener('error', event => {
      if (event.message) console.error(`KeyMail browser error: ${event.message} at ${event.filename}:${event.lineno}:${event.colno}`);
    });
    window.addEventListener('message', ({ data }) => {
      if (data?.channel === 'slightnudge' && data.type === 'edit-result' && data.success === false && data.reason) {
        console.log('KeyMail preview refusal:', data.reason);
      }
    });
  });
  await Promise.all([
    page.request.get(projectUrl, { timeout: 120000 }).then(result => assert.ok(result.ok(), 'KeyMail should serve its real landing page')),
    page.request.get(server.url + '/api/slightnudge/repositories/' + id, { timeout: 120000 }).then(async result => {
      assert.ok(result.ok(), await result.text());
    }),
  ]);

  const editor = new URL('/editor/' + id, server.url);
  editor.searchParams.set('preview', projectUrl + '/');
  editor.searchParams.set('view', 'full');
  const iframe = page.frameLocator('iframe[title="Actual project"]');
  const headline = iframe.locator(`[data-source-file="${sourcePath}"][data-source-line="${headlineLine}"]`);
  const dashboard = iframe.locator(`[data-source-file="${sourcePath}"][data-source-line="${dashboardLine}"]`);
  const workspace = page.locator('[aria-label="Visual editing workspace"]');
  const overlay = page.getByLabel('Selected source element', { exact: true });
  const selectedLine = (line: string | null) => until(() => overlay.getAttribute('data-sn-line'), value => value === line, 'Selected the wrong source element');
  const toolbar = page.getByRole('banner', { name: 'Editor toolbar' });
  const notice = page.getByLabel('Editor notice');
  const idle = async () => {
    await page.locator('[data-source-ready="true"]').waitFor({ timeout: 90000 });
    await workspace.locator('xpath=self::*[@aria-busy="false"]').waitFor({ timeout: 90000 });
    await headline.waitFor();
    await until(() => headline.evaluate(el => getComputedStyle(el).opacity), opacity => opacity === '1', 'Headline animation did not settle');
  };
  const boxes = async () => {
    const [live, outline] = await Promise.all([headline.boundingBox(), overlay.boundingBox()]);
    return { live, outline };
  };
  const aligned = (value: Awaited<ReturnType<typeof boxes>>) => Boolean(value.live && value.outline && close(value.live, value.outline));
  const appearance = async () => ({
    box: await headline.boundingBox(),
    classes: await headline.getAttribute('class'),
    content: await headline.textContent(),
    revision: await headline.getAttribute('data-slightnudge-revision'),
    translate: await headline.evaluate(element => getComputedStyle(element).translate),
  });
  let delayedInspections = 0;
  let selectionInspectionHasInstance = false;
  const holdInspection = new Promise<void>(resolve => { releaseInspection = resolve; });
  await page.route(`**/api/slightnudge/repositories/${id}/inspect`, async route => {
    const target = route.request().postDataJSON();
    if (target.path === sourcePath && target.line === headlineLine && delayedInspections++ === 0) {
      selectionInspectionHasInstance = Boolean(target.instance);
      await holdInspection;
      await route.fulfill({ json: { found: false, safeToEdit: false, filePath: sourcePath } });
      return;
    }
    await route.continue();
  });

  await page.goto(editor.href, { waitUntil: 'domcontentloaded' });
  await idle();

  if (textStylesOnly) {
    const navSource = join(server.root, '.slightnudge/repositories', id, 'src/components/landing/LandingNavbar.tsx');
    const originalNav = readFileSync(navSource);
    for (const operation of ['preview', 'draft-view', 'apply', 'undo']) {
      const warmed: APIResponse = await page.request.get(`${server.url}/api/slightnudge/${operation}`, { timeout: 90000 });
      assert.equal(warmed.status(), 405);
    }
    const paragraph = iframe.locator(`p[data-source-file="${sourcePath}"]`).filter({ hasText: /^Stress-free lead management/ });
    const link = iframe.locator('a[href="#how-it-works"]');
    const formatting = page.getByRole('toolbar', { name: 'Selection formatting' });
    const select = async (target: Locator) => {
      await target.click({ position: { x: 20, y: 10 } });
      await selectedLine(await target.getAttribute('data-source-line'));
    };
    const check = async (target: Locator, css: 'fontSize' | 'fontWeight' | 'overflowWrap', value: string, action: () => Promise<unknown>) => {
      const style = () => target.evaluate((element, property) => getComputedStyle(element)[property], css);
      const gate = Promise.withResolvers<void>();
      const pattern = '**/api/slightnudge/preview';
      const handler: Parameters<Page['route']>[1] = async route => {
        if (route.request().method() === 'POST') await gate.promise;
        await route.continue();
      };
      await page.route(pattern, handler);
      const response = waitPost(page, 'preview', 'style');
      void response.catch(() => {});
      try {
        await action();
        await until(style, actual => actual === value, `${css} must paint while draft preparation is blocked`, 3000);
      } finally { gate.resolve(); await page.unroute(pattern, handler); }
      const result = await (await response).json();
      assert.ok(result.success && result.changed !== false, result.error);
      await idle();
      assert.equal(await style(), value, `${css} should match after draft verification`);
      console.log(`PASS KeyMail ${css} ${value} before and after draft verification`);
    };
    await select(paragraph);
    const size = formatting.getByRole('combobox', { name: 'Font size' });
    await check(paragraph, 'fontSize', '24px', async () => {
      await size.selectOption('text-2xl');
      await until(() => size.inputValue(), value => value === 'text-2xl', 'The font size control reverted while updating', 3000);
    });
    await check(paragraph, 'overflowWrap', 'break-word', () => formatting.getByRole('button', { name: 'Wrap long words' }).click());
    await select(link);
    assert.ok(await formatting.getByRole('button', { name: 'Typeface', exact: true }).isEnabled());
    assert.ok(await formatting.getByRole('combobox', { name: 'Text alignment' }).isEnabled());
    const bold = formatting.getByRole('button', { name: 'Toggle bold' });
    await check(link, 'fontWeight', '700', async () => {
      await bold.click({ timeout: 5000 });
      await until(() => bold.getAttribute('aria-pressed'), value => value === 'true', 'Bold must show the pending value', 3000);
    });
    assert.deepEqual(readFileSync(testSource), original);
    assert.deepEqual(readFileSync(navSource), originalNav);
    const verifyTypography = async () => {
      assert.equal(await paragraph.evaluate(element => getComputedStyle(element).fontSize), '24px');
      assert.equal(await paragraph.evaluate(element => getComputedStyle(element).overflowWrap), 'break-word');
      assert.equal(await link.evaluate(element => getComputedStyle(element).fontWeight), '700');
    };
    await page.reload({ waitUntil: 'domcontentloaded' });
    await idle();
    await verifyTypography();
    await toolbar.getByRole('button', { name: 'Save changes', exact: true }).click();
    await notice.filter({ hasText: /^Change set saved$/ }).waitFor({ timeout: 90000 });
    await verifyTypography();
    await page.keyboard.press('Control+z');
    await notice.filter({ hasText: /^Change set undone$/ }).waitFor({ timeout: 90000 });
    assert.deepEqual(readFileSync(testSource), original);
    assert.deepEqual(readFileSync(navSource), originalNav);
    console.log('PASS KeyMail paragraph and navigation typography survive Save and reload, and Undo restores the original file');
    break keymailSmoke;
  }

  if (process.env.SN_KEYMAIL_DRAFT_RESIZE_ONLY === '1') {
    const paragraph = iframe.locator(`p[data-source-file="${sourcePath}"]`).filter({ hasText: /^Stress-free lead management/ });
    await paragraph.click({ position: { x: 52, y: 12 } });
    await selectedLine(await paragraph.getAttribute('data-source-line'));
    const edge = iframe.locator('[data-resize-handle="e"]');
    await edge.waitFor({ timeout: 30000 });
    const attachedEdge = async () => {
      const [box, dot] = await Promise.all([paragraph.boundingBox(), edge.locator('.dot').boundingBox()]);
      return Boolean(box && dot && Math.abs(dot.x + dot.width / 2 - (box.x + box.width)) < 5 &&
        Math.abs(dot.y + dot.height / 2 - (box.y + box.height / 2)) < 3);
    };
    const status = page.getByLabel('Draft status', { exact: true }).first();
    let releaseDraft!: () => void;
    const heldDraft = new Promise<void>(resolve => { releaseDraft = resolve; });
    await page.route('**/api/slightnudge/preview', async route => {
      if (route.request().method() === 'POST') await heldDraft;
      await route.continue();
    });
    try {
      const grip = await edge.boundingBox();
      assert.ok(grip);
      const x = grip.x + grip.width / 2, y = grip.y + grip.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x - 48, y, { steps: 4 });
      await page.mouse.up();
      await status.filter({ hasText: 'Updating draft' }).waitFor({ timeout: 15000 });
      assert.ok(await edge.isVisible(), 'The right resize dot must remain visible while the paragraph draft is updating');
      await headline.click({ position: { x: 80, y: 16 } });
      await selectedLine(await headline.getAttribute('data-source-line'));
      await paragraph.click({ position: { x: 52, y: 12 } });
      await selectedLine(await paragraph.getAttribute('data-source-line'));
      await until(attachedEdge, Boolean, 'Returning to the paragraph must keep its verified resize dot attached while its draft is pending', 3000);
    } finally { releaseDraft(); }
    await status.filter({ hasText: 'Draft saved · 1 change' }).waitFor({ timeout: 60000 });
    await until(attachedEdge, Boolean, 'The right resize dot must remain attached after the update');
    console.log('PASS KeyMail paragraph keeps its right resize handle during and after a deferred draft update');
    break keymailSmoke;
  }

  const splitPath = 'src/components/landing/HowItWorksSection.tsx';
  const splitFile = join(server.root, '.slightnudge/repositories', id, splitPath);
  const originalSplit = readFileSync(splitFile);
  const splitHeadline = iframe.locator(`h2[data-source-file="${splitPath}"]`).filter({ hasText: /More showings,/ });
  await splitHeadline.click({ position: { x: 34, y: 18 } });
  await selectedLine(await splitHeadline.getAttribute('data-source-line'));
  await page.getByRole('toolbar', { name: 'Selection formatting' }).getByRole('button', { name: 'Edit text', exact: true }).click();
  const splitField = iframe.getByRole('textbox', { name: 'Edit selected text' });
  await splitField.waitFor();
  const originalBreak = await splitField.locator('br').evaluate(node => node.outerHTML);
  await splitField.evaluate(node => {
    const first = node.firstChild!;
    const selection = window.getSelection()!;
    selection.collapse(first, first.textContent!.length);
  });
  await page.keyboard.insertText(' today');
  await splitField.evaluate(node => {
    const range = document.createRange();
    range.selectNodeContents(node.querySelector('br')!.nextSibling!);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
  });
  await page.keyboard.insertText('fewer emails!');
  const splitPreview = waitPost(page, 'preview', 'text');
  await splitField.press('Enter');
  const splitDraft = await (await splitPreview).json();
  assert.equal(splitDraft.success, true, splitDraft.error);
  await page.getByLabel('Draft status', { exact: true }).filter({ hasText: /Draft saved · 1 change/ }).first().waitFor({ timeout: 60000 });
  assert.equal(await splitHeadline.textContent(), 'More showings, todayfewer emails!');
  assert.equal(await splitHeadline.locator('br').evaluate(node => node.outerHTML), originalBreak);
  assert.deepEqual(readFileSync(splitFile), originalSplit);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await idle();
  await page.getByLabel('Draft status', { exact: true }).filter({ hasText: /Draft saved · 1 change/ }).first().waitFor({ timeout: 60000 });
  assert.equal(await splitHeadline.textContent(), 'More showings, todayfewer emails!');
  const splitSave = waitPost(page, 'apply');
  await toolbar.getByRole('button', { name: 'Save changes', exact: true }).click();
  const savedSplit = await (await splitSave).json();
  assert.equal(savedSplit.success, true, savedSplit.error);
  await notice.filter({ hasText: /^Changes saved$/ }).waitFor({ timeout: 90000 });
  assert.deepEqual(readFileSync(splitFile), Buffer.from(originalSplit.toString('utf8')
    .replace('More showings,', '{"More showings, today"}').replace('less typing!', '{"fewer emails!"}')));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await idle();
  assert.equal(await splitHeadline.textContent(), 'More showings, todayfewer emails!');
  assert.equal(await splitHeadline.locator('br').count(), 1);
  const splitUndo = waitPost(page, 'undo');
  await page.keyboard.press('Control+z');
  assert.equal((await (await splitUndo).json()).success, true);
  await notice.filter({ hasText: /^Undid / }).waitFor({ timeout: 90000 });
  assert.deepEqual(readFileSync(splitFile), originalSplit);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await idle();
  assert.equal(await splitHeadline.textContent(), 'More showings,less typing!');
  console.log('PASS both KeyMail headline lines edit, survive draft reload and Save, and Undo restores the exact source');
  if (process.env.SN_KEYMAIL_SPLIT_HEADING_ONLY === '1') break keymailSmoke;

  const caption = iframe.getByText("Drag to compare a standard draft with KeyMail's AI-optimized copy.", { exact: true });
  const canvasZoom = page.getByRole('combobox', { name: 'Canvas zoom' });
  await canvasZoom.selectOption('1.25');
  await caption.evaluate(element => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await caption.click({ position: { x: 24, y: 18 } });
  const nativeCaption = caption.locator('xpath=self::*[@data-slightnudge-native-selection]');
  await nativeCaption.waitFor();
  assert.equal(await caption.evaluate(element => getComputedStyle(element).outlineStyle), 'solid');
  await overlay.locator('xpath=self::*[@data-selection-native-outline="true"]').waitFor();
  assert.equal(await overlay.locator(':scope > svg').count(), 0, 'The editor must not paint a second outline using stale iframe geometry');
  const captionBeforeScroll = await caption.boundingBox();
  assert.ok(captionBeforeScroll);
  await page.mouse.move(captionBeforeScroll.x - 42, captionBeforeScroll.y + 10);
  const scrollingChrome = page.waitForFunction(() => {
    const scrollingCanvas = document.querySelector('[data-preview-scrolling]');
    const box = scrollingCanvas?.querySelector('[data-sn-selection-box]');
    return box && getComputedStyle(box).visibility === 'visible';
  });
  await page.mouse.wheel(0, 122);
  await scrollingChrome;
  await nativeCaption.waitFor();
  await page.locator('[data-preview-scrolling]').waitFor({ state: 'detached' });
  await until(async () => ({ live: await caption.boundingBox(), outline: await overlay.boundingBox() }),
    ({ live, outline }) => Boolean(live && outline && live.y < captionBeforeScroll.y - 20 && close(live, outline)),
    'The resize controls must stay attached to the caption through scrolling');
  await page.getByRole('button', { name: 'Browse', exact: true }).click();
  await nativeCaption.waitFor({ state: 'detached' });
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await canvasZoom.selectOption('1');
  console.log('PASS KeyMail caption keeps its native outline and visible selection controls through scrolling at 125% zoom');

  for (const endpoint of ['preview', 'apply', 'undo']) {
    const response: APIResponse = await page.request.get(server.url + '/api/slightnudge/' + endpoint, { timeout: 120000 });
    assert.equal(response.status(), 405);
  }
  const calculatorPath = 'src/components/landing/ROICalculatorSection.tsx';
  const calculatorFile = join(server.root, '.slightnudge/repositories', id, calculatorPath);
  const originalCalculator = readFileSync(calculatorFile);
  const ranges = iframe.locator('input[type="range"][data-source-file="' + calculatorPath + '"]');
  const emails = ranges.first();
  const minutes = ranges.nth(1);
  const sliderMetrics = () => emails.evaluate((input: HTMLInputElement) => {
    const style = getComputedStyle(input);
    return { value: input.value, min: input.min, max: input.max, step: input.step,
      width: style.width, height: style.height, fill: style.backgroundColor };
  });
  const sliderLabel = () => emails.evaluate(input => input.previousElementSibling?.querySelector('span')?.textContent);
  const thumbPixels = async (target: Locator, rgb: number[]) => {
    await target.evaluate(input => input.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await until(() => target.evaluate(input => {
      for (let node: Element | null = input; node; node = node.parentElement) if (getComputedStyle(node).opacity !== '1') return false;
      return true;
    }), Boolean, 'Calculator fade-in did not settle');
    const box = await target.boundingBox();
    assert.ok(box);
    const fraction = await target.evaluate((input: HTMLInputElement) => (input.valueAsNumber - Number(input.min)) / (Number(input.max) - Number(input.min)));
    const clip = { x: Math.round(box.x + box.width * fraction) - 35, y: Math.round(box.y + box.height / 2) - 23, width: 70, height: 46 };
    const png = await page.screenshot({ clip, scale: 'css' });
    const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    let minX = info.width, minY = info.height, maxX = -1, maxY = -1;
    for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) {
      const index = (y * info.width + x) * info.channels;
      if (rgb.some((channel, i) => Math.abs(data[index + i] - channel) > 2)) continue;
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    }
    assert.ok(maxX >= minX && maxY >= minY, 'The expected thumb color should be painted');
    return { width: maxX - minX + 1, height: maxY - minY + 1, x: clip.x + (minX + maxX) / 2, y: clip.y + (minY + maxY) / 2 };
  };
  const orange = [212, 82, 42], blue = [37, 99, 235];
  const baselineSlider = await sliderMetrics();
  const minutesClass = await minutes.getAttribute('class');
  const originalThumb = await thumbPixels(emails, orange);
  await page.mouse.click(originalThumb.x, originalThumb.y);
  const sliderLine = await emails.getAttribute('data-source-line');
  await until(() => overlay.getAttribute('data-sn-line'), value => value === sliderLine, 'Selected the wrong slider source');
  assert.deepEqual(await sliderMetrics(), baselineSlider, 'Selecting the knob must leave the range value and track alone');
  await page.getByRole('toolbar', { name: 'Selection formatting' }).getByRole('button', { name: 'Thumb', exact: true }).click();
  const thumbDialog = page.getByRole('dialog', { name: 'Slider thumb' });
  await thumbDialog.getByLabel('Thumb color', { exact: true }).fill('#2563eb');
  await thumbDialog.getByLabel('Thumb size (px)', { exact: true }).fill('28');

  // A stylesheet taking over a thumb property must refuse the preview.
  await emails.evaluate(input => {
    const conflict = input.ownerDocument.createElement('style');
    conflict.id = 'test-thumb-override';
    conflict.textContent = 'input[type=range]::-webkit-slider-thumb { background-color: magenta !important }';
    input.ownerDocument.head.append(conflict);
  });
  await thumbDialog.getByRole('button', { name: 'Preview thumb', exact: true }).click();
  await notice.filter({ hasText: /could not verify the slider thumb/i }).waitFor();
  assert.deepEqual(readFileSync(calculatorFile), originalCalculator);
  await emails.evaluate(input => input.ownerDocument.getElementById('test-thumb-override')?.remove());

  const thumbPreview = waitPost(page, 'preview', 'class-token');
  await thumbDialog.getByRole('button', { name: 'Preview thumb', exact: true }).click();
  const thumbResponse = await thumbPreview;
  const thumbDraft = await thumbResponse.json();
  assert.equal(thumbDraft.success, true, thumbDraft.error);
  assert.equal(thumbResponse.request().postDataJSON().line, Number(await emails.getAttribute('data-source-line')));
  await page.getByLabel('Draft status', { exact: true }).filter({ hasText: /Draft saved · 1 change/ }).first().waitFor({ timeout: 60000 });
  assert.deepEqual(readFileSync(calculatorFile), originalCalculator, 'The staged thumb edit must leave the file untouched');
  const expectedClass = thumbDraft.oldClassName
    .replace(/(\[&::-(?:webkit-slider-thumb|moz-range-thumb)\]:)bg-\[#d4522a\]/g, '$1bg-[#2563eb]')
    .replace(/(\[&::-(?:webkit-slider-thumb|moz-range-thumb)\]:[wh])-5\b/g, '$1-[28px]');
  assert.equal(thumbDraft.newClassName, expectedClass);
  await page.getByRole('button', { name: 'Preview draft', exact: true }).click();
  await overlay.waitFor({ state: 'hidden' });
  await page.getByLabel('Draft status', { exact: true }).filter({ hasText: /Draft saved · 1 change/ }).first().waitFor();
  const stagedThumb = await thumbPixels(emails, blue);
  assert.ok(stagedThumb.width > originalThumb.width + 5 && stagedThumb.height > originalThumb.height + 5);
  assert.deepEqual(await sliderMetrics(), baselineSlider);
  assert.equal(await minutes.getAttribute('class'), minutesClass);
  await thumbPixels(minutes, orange);
  await page.getByRole('button', { name: 'Edit', exact: true }).click();

  const thumbApply = waitPost(page, 'apply');
  await toolbar.getByRole('button', { name: 'Save changes', exact: true }).click();
  const savedThumb = await (await thumbApply).json();
  assert.equal(savedThumb.success, true, savedThumb.error);
  await notice.filter({ hasText: /^Changes saved$/ }).waitFor({ timeout: 90000 });
  const calculatorText = originalCalculator.toString('utf8');
  const firstLiteral = 'className="' + thumbDraft.oldClassName + '"';
  assert.ok(calculatorText.indexOf(firstLiteral) > calculatorText.indexOf('<input'));
  assert.deepEqual(readFileSync(calculatorFile), Buffer.from(calculatorText.replace(firstLiteral, 'className="' + expectedClass + '"')),
    'Save must change only the two browser thumb styles on the first input');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await idle();
  const reloadedThumb = await thumbPixels(emails, blue);
  assert.ok(Math.abs(reloadedThumb.width - stagedThumb.width) <= 1 && Math.abs(reloadedThumb.height - stagedThumb.height) <= 1);
  assert.deepEqual(await sliderMetrics(), baselineSlider);
  assert.equal(await minutes.getAttribute('class'), minutesClass);
  await page.getByRole('button', { name: 'Browse', exact: true }).click();
  await page.mouse.move(reloadedThumb.x, reloadedThumb.y);
  await page.mouse.down();
  await page.mouse.move(reloadedThumb.x + 36, reloadedThumb.y, { steps: 4 });
  await page.mouse.up();
  const draggedValue = Number(await emails.inputValue());
  assert.ok(draggedValue > Number(baselineSlider.value), 'The saved knob must still respond to dragging');
  await emails.press('ArrowRight');
  await until(sliderLabel, value => value === String(draggedValue + 1), 'The saved thumb must still update the calculator');
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  const thumbUndo = waitPost(page, 'undo');
  await page.keyboard.press('Control+z');
  const undoneThumb = await (await thumbUndo).json();
  assert.equal(undoneThumb.success, true, undoneThumb.error);
  await notice.filter({ hasText: /^Undid / }).waitFor({ timeout: 90000 });
  assert.deepEqual(readFileSync(calculatorFile), originalCalculator);
  const restoredThumb = await thumbPixels(emails, orange);
  assert.ok(Math.abs(restoredThumb.width - originalThumb.width) <= 1 && Math.abs(restoredThumb.height - originalThumb.height) <= 1);
  assert.deepEqual(readFileSync(join(imported, calculatorPath)), originalCalculator, 'The live KeyMail slider source must remain unchanged');
  console.log('PASS KeyMail range thumb selection, conflicting CSS refusal, color and size parity through Save and reload, live range input, and byte-exact Ctrl+Z');

  const pricingDot = iframe.locator('#pricing span[class~="w-1.5"][class~="h-1.5"]');
  const pricingBadge = pricingDot.locator('xpath=..');
  await pricingDot.scrollIntoViewIfNeeded();
  await until(() => pricingBadge.evaluate(el => getComputedStyle(el).opacity), opacity => opacity === '1', 'Pricing badge animation did not settle');
  for (const [label, target, position] of [['pricing dot', pricingDot, undefined], ['pricing badge', pricingBadge, { x: 53, y: 12 }]] as const) {
    await target.click({ position });
    const line = await target.getAttribute('data-source-line');
    await until(() => overlay.getAttribute('data-sn-line'), value => value === line, `Wrong ${label} source selected`);
    await overlay.locator('xpath=self::*[@data-resize-measured="true"]').waitFor();
    assert.equal(await overlay.getAttribute('data-selection-compact'), 'true');
    const grips = overlay.locator('[data-resize-handle]');
    assert.ok(await grips.count() <= 1, `Resize handles crowded the ${label}`);
    assert.equal(await overlay.locator('[data-radius-grip], [data-scrub-zone]').count(), 0);
    const rect = await target.boundingBox();
    assert.ok(rect);
    if (await grips.count()) {
      const center = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
      assert.equal(await grips.evaluate((grip, { x, y }) => grip.contains(document.elementFromPoint(x, y)), center), false,
        `The ${label} resize hit area blocked the center of the selected element`);
    }
    const moveAnchor = overlay.locator('[data-sn-move-anchor]');
    if (await moveAnchor.count()) {
      await until(() => moveAnchor.evaluate(anchor => {
        const face = anchor.querySelector('button > span[aria-hidden="true"]')?.getBoundingClientRect();
        const box = anchor.closest('[data-sn-selection-box]')!;
        const outline = (box.querySelector(':scope > svg > path:last-child') ?? box).getBoundingClientRect();
        if (!face) return Infinity;
        return Math.abs(anchor.getAttribute('data-move-placement') === 'below' ? face.top - outline.bottom : outline.top - face.bottom);
      }), seam => seam <= 2, 'The flat Move tab stays attached to the selection outline');
    }
  }
  console.log('PASS pricing badge and 6px flex dot have compact, separated selection controls');

  const featureCard = (name: string) => iframe.locator('div[data-source-file$="/EmailTypesSection.tsx"][data-source-motion="div"]')
    .filter({ has: iframe.getByRole('heading', { name, exact: true }) });
  const firstCard = featureCard('AI Listing Announcements');
  const secondCard = featureCard('Stress-Free Follow-ups');
  await firstCard.scrollIntoViewIfNeeded();
  const settled = (card: Locator) => card.evaluate(element => {
    const style = getComputedStyle(element);
    return style.opacity === '1' && style.transform === 'none';
  });
  await until(() => Promise.all([settled(firstCard), settled(secondCard)]), values => values.every(Boolean), 'Feature card animations did not settle');
  await page.locator('[data-preview-scrolling]').waitFor({ state: 'detached' });
  const readOnlyNotice = page.getByText('This source element renders more than once. Edit the item or its data in source.', { exact: true });
  const cardLine = await firstCard.getAttribute('data-source-line');
  assert.ok(cardLine);
  assert.equal(await secondCard.getAttribute('data-source-line'), cardLine, 'The cards must share one JSX location');
  const cardBoxes = async (card: Locator) => ({ live: await card.boundingBox(), outline: await overlay.boundingBox() });
  for (const card of [firstCard, secondCard]) {
    await card.click({ position: { x: 8, y: 12 } });
    await until(() => cardBoxes(card), aligned, 'The outline must follow the clicked copy of the repeated feature card');
    assert.equal(await overlay.getAttribute('data-sn-line'), cardLine);
    await readOnlyNotice.waitFor({ state: 'visible' });
  }

  const frameBounds = await page.getByTitle('Actual project', { exact: true }).boundingBox();
  assert.ok(frameBounds);
  const cardScroll = () => secondCard.evaluate(card => card.ownerDocument.defaultView!.scrollY);
  const beforeCardWheel = await cardScroll();
  await page.mouse.move(frameBounds.x + frameBounds.width * .55, frameBounds.y + frameBounds.height * .65);
  await page.mouse.wheel(0, 160);
  await until(async () => ({ ...await cardBoxes(secondCard), scroll: await cardScroll() }),
    value => value.scroll > beforeCardWheel && aligned(value), 'The outline must track the same card while scrolling');

  const followingSection = iframe.getByRole('heading', { name: 'Sales in 4 quick steps' });
  await followingSection.scrollIntoViewIfNeeded();
  await until(() => overlay.boundingBox(), box => !box || box.y + box.height < frameBounds.y, 'The feature outline remained onscreen after scrolling to the next section');
  await readOnlyNotice.waitFor({ state: 'hidden' });
  await followingSection.click();
  await until(() => cardBoxes(followingSection), aligned, 'Selection must attach to the clicked heading in the next section');
  assert.match((await overlay.getAttribute('data-sn-file'))!, /\/HowItWorksSection\.tsx$/);
  console.log('PASS The outline switches between KeyMail copies of the same JSX, follows scrolling, and leaves the next section clear');

  const dashboardLabel = iframe.getByRole('heading', { name: 'Follow-up sequences' });
  await dashboardLabel.scrollIntoViewIfNeeded();
  assert.equal(await dashboardLabel.evaluate(el => getComputedStyle(el).pointerEvents), 'none');
  const labelBox = await dashboardLabel.boundingBox();
  assert.ok(labelBox);
  await page.mouse.click(labelBox.x + 12, labelBox.y + labelBox.height / 2);
  await dashboardLabel.locator('xpath=self::*[@data-slightnudge-native-selection]').waitFor({ timeout: 10000 });
  const labelFile = await dashboardLabel.getAttribute('data-source-file');
  const labelLine = await dashboardLabel.getAttribute('data-source-line');
  await until(async () => ({ file: await overlay.getAttribute('data-sn-file'), line: await overlay.getAttribute('data-sn-line') }),
    ({ file, line }) => file === labelFile && line === labelLine, 'The editor must receive the dashboard heading selection');
  assert.equal(await overlay.locator(':scope > svg').count(), 0, 'A tilt must have only the outline drawn by the preview');
  await page.evaluate(() => {
    window.addEventListener('message', ({ data }) => {
      if (data?.type === 'source-geometry') document.documentElement.dataset.compactGeometrySeen = 'true';
    });
  });
  const bar = page.getByRole('toolbar', { name: 'Selection formatting' });
  await bar.waitFor({ timeout: 10000 });
  const barBox = await bar.boundingBox();
  assert.ok(barBox);
  const dashboardScroll = await dashboardLabel.evaluate(el => el.ownerDocument.defaultView!.scrollY);
  await page.mouse.move(barBox.x + barBox.width / 2, barBox.y + barBox.height / 2);
  await page.mouse.wheel(0, 120);
  await until(() => dashboardLabel.evaluate(el => el.ownerDocument.defaultView!.scrollY), top => top > dashboardScroll, 'Wheel over the selection toolbar did not scroll KeyMail');
  await page.locator('html[data-compact-geometry-seen="true"]').waitFor({ timeout: 10000 });
  assert.equal(await dashboardLabel.evaluate(el => el.hasAttribute('data-slightnudge-native-selection')), true);
  const frameScroller = page.getByLabel('Actual project preview', { exact: true });
  assert.ok(await frameScroller.evaluate(el => el.scrollTop === 0 && el.scrollHeight <= el.clientHeight + 1), 'The selection must not create a second scroll area');
  await page.getByRole('button', { name: 'Browse', exact: true }).click();
  await dashboardLabel.locator('xpath=self::*[@data-slightnudge-native-selection]').waitFor({ state: 'detached' });
  assert.equal(await dashboardLabel.evaluate(el => getComputedStyle(el).pointerEvents), 'none');
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await headline.evaluate(el => el.ownerDocument.defaultView!.scrollTo({ top: 0, behavior: 'instant' }));
  await until(() => headline.evaluate(el => el.ownerDocument.defaultView!.scrollY), top => top === 0, 'Could not return to the hero');
  console.log('PASS KeyMail dashboard nested source selection, native 3D outline, and wheel scrolling over the toolbar');

  const baseline = await appearance();
  assert.equal(baseline.revision, revision(original));
  const selectedAt = Date.now();
  await headline.click({ position: { x: 40, y: 35 } });
  const corner = overlay.locator('[data-resize-handle="se"]');
  const rightEdge = overlay.locator('[data-resize-handle="e"]');
  await rightEdge.waitFor({ timeout: 4000 });
  assert.equal(await overlay.getAttribute('data-selection-archetype'), 'text');
  const headlineHandles = await overlay.locator('[data-resize-handle]').evaluateAll(nodes =>
    nodes.map(node => node.getAttribute('data-resize-handle')).sort());
  assert.deepEqual(headlineHandles, ['e', 'w'], 'A text-only headline should expose only width handles');
  console.log(`Resize controls available ${Date.now() - selectedAt}ms after selecting the headline`);
  const first = await until(boxes, aligned, 'Baseline outline does not line up');
  const east = await rightEdge.boundingBox();
  assert.ok(east && first.live);
  const edgeX = east.x + east.width / 2, edgeY = east.y + east.height / 2;
  await page.keyboard.down('Control');
  await page.mouse.move(edgeX, edgeY);
  await page.mouse.down();
  await page.mouse.move(edgeX, edgeY + 160);
  const unchangedHeight = await headline.evaluate(async el => {
    const preview = el.ownerDocument.defaultView!;
    for (let frame = 0; frame < 6; frame++) await new Promise(resolve => preview.requestAnimationFrame(resolve));
    return { height: el.getBoundingClientRect().height, maxWidth: el.style.maxWidth };
  });
  assert.equal(unchangedHeight.maxWidth, '', 'A vertical drag must leave the text width alone');
  assert.ok(Math.abs(unchangedHeight.height - first.live.height) < 1, 'A vertical drag must leave the text height alone');
  await page.mouse.move(edgeX + 280, edgeY);
  await until(() => headline.evaluate(el => el.style.maxWidth), value => Boolean(value), 'The edge drag did not reach the imported preview');
  const grown = await until(boxes, aligned, 'Headline outline drifted when dragged outwards');
  assert.ok(grown.live && close(grown.live, first.live), 'A text-only headline at its natural width must not grow empty space');
  await page.mouse.move(edgeX - 315, edgeY);
  const narrow = await until(boxes, value => aligned(value) && value.live!.width < first.live!.width - 100, 'The headline did not reflow during the inward drag');
  const fits = await headline.evaluate(el => {
    const box = el.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(el);
    const text = range.getBoundingClientRect();
    return text.left >= box.left - 1 && text.right <= box.right + 1;
  });
  assert.ok(fits, 'Narrowing the headline must keep unbroken words inside its selection');
  console.log(`PASS Hero resize kept the natural ${Math.round(grown.live.width)}px maximum and a ${Math.round(narrow.live!.width)}px minimum with no word spill`);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await page.keyboard.up('Control');
  await until(boxes, value => aligned(value) && close(value.live!, first.live!), 'Cancel did not restore the headline');
  const warmPreview = await page.request.get(server.url + '/api/slightnudge/preview', { timeout: 120000 });
  assert.equal(warmPreview.status(), 405);
  // Check the actual SVG and hit targets on the same message as the box update.
  // Comparing only the wrapper after React catches up misses the visible drift.
  await page.evaluate(() => {
    const root = document.documentElement;
    let measuredFrames = 0;
    window.addEventListener('message', ({ data }) => {
      if (data?.type !== 'source-rect' || data.measuredGesture !== true) return;
      const box = document.querySelector<HTMLElement>('[data-sn-selection-box]');
      const shape = box?.querySelector(':scope > svg > path');
    const handle = box?.querySelector('[data-resize-handle="e"]');
      if (!box || !shape || !handle || box.hasAttribute('data-selection-oriented')) return;
      const rect = box.getBoundingClientRect(), outline = shape.getBoundingClientRect(), grip = handle.getBoundingClientRect();
      const padX = Number(box.dataset.basePadX), padY = Number(box.dataset.basePadY);
      root.dataset.measuredResizeFrames = String(++measuredFrames);
      if (Math.max(
        Math.abs(outline.width - rect.width - 2 * padX),
        Math.abs(outline.height - rect.height - 2 * padY),
        Math.abs(outline.right - grip.left - grip.width / 2),
        Math.abs(rect.top + rect.height / 2 - grip.top - grip.height / 2),
      ) > 1) root.dataset.resizePaintMismatch = JSON.stringify({ rect, outline, grip });
    });
  });
  const resize = waitPost(page, 'preview', 'style');
  await page.keyboard.down('Control');
  await page.mouse.move(edgeX, edgeY);
  await page.mouse.down();
  let previousWidth = first.live.width;
  let lastMeasured = first.live;
  for (let step = 1; step <= 6; step++) {
    await page.mouse.move(edgeX - 16 * step, edgeY + 34 * step);
    const sample = await until(boxes, value => Boolean(aligned(value) && value.live!.width < previousWidth - 5), 'Resize outline diverged while pointer was held');
    assert.deepEqual(await headline.evaluate(el => [el.style.height, el.style.minHeight]), ['', ''],
      'The vertical part of the drag must never add empty height inside the headline');
    assert.deepEqual(readFileSync(testSource), original, 'A drag must stay in a draft until Save');
    previousWidth = sample.live!.width;
    lastMeasured = sample.live!;
    console.log(`Held resize step ${step}: ${sample.live!.width} × ${sample.live!.height}px, outline matches`);
  }
  assert.ok(lastMeasured.height > first.live.height, 'Narrowing the headline should grow it through text wrapping');
  const paint = await page.evaluate(() => ({ frames: document.documentElement.dataset.measuredResizeFrames, mismatch: document.documentElement.dataset.resizePaintMismatch }));
  assert.ok(Number(paint.frames) >= 6, 'The editor should measure every step while the pointer is held');
  assert.equal(paint.mismatch, undefined, 'Outline path and resize handles must paint together');
  await page.mouse.up();
  await page.keyboard.up('Control');
  const resizeResponse = await resize;
  const resizeRequest = resizeResponse.request().postDataJSON();
  assert.equal(resizeRequest.directDefinition, true, 'Preview must verify unique component ownership');
  assert.ok(resizeRequest.instance, 'A tentative edit must keep the instance marker');
  assert.equal(resizeRequest.sourceRevision, baseline.revision);
  assert.equal(resizeRequest.line, headlineLine);
  const resized = await resizeResponse.json();
  assert.equal(resized.success, true, resized.error);
  await page.getByLabel('Draft status', { exact: true }).filter({ hasText: /Draft saved · 1 change/ }).first().waitFor({ timeout: 60000 });
  const resizedAppearance = await appearance();
  assert.ok(resizedAppearance.box && close(resizedAppearance.box, lastMeasured), 'The staged resize must match the last live frame');
  assert.match(resized.newClassName, /(?:^|\s)max-w-\[\d+px\]/);
  assert.doesNotMatch(resized.newClassName, /(?:^|\s)(?:min-)?h-/);
  await until(async () => delayedInspections, count => count > 0, 'Background source inspection did not start');
  assert.equal(selectionInspectionHasInstance, false, 'Selection must not scan for component ownership');
  releaseInspection?.();
  console.log('PASS The resize staged before the background source inspection was released');

  const moveHandle = overlay.getByRole('button', { name: 'Move element', exact: true });
  const moveBounds = await moveHandle.boundingBox();
  assert.ok(moveBounds);
  const mx = moveBounds.x + moveBounds.width / 2;
  const my = moveBounds.y + moveBounds.height / 2;
  const move = waitPost(page, 'preview', 'move');
  await page.keyboard.down('Alt');
  await page.keyboard.down('Control');
  await page.mouse.move(mx, my);
  await page.mouse.down();
  for (const dx of [16, 32, 48]) {
    await page.mouse.move(mx + dx, my);
    await until(boxes, value => Boolean(aligned(value) && Math.abs(value.live!.x - lastMeasured.x - dx) < 1), 'Free Move outline diverged while pointer was held');
    assert.deepEqual(readFileSync(testSource), original);
    console.log(`Held Free Move step ${dx}px: outline matches`);
  }
  await page.mouse.up();
  await page.keyboard.up('Control');
  await page.keyboard.up('Alt');
  const moved = await (await move).json();
  assert.equal(moved.success, true, moved.error);
  assert.match(moved.newClassName, /translate-x-\[48px\]/);
  assert.doesNotMatch(moved.newClassName, /translate-y-/);
  await page.getByLabel('Draft status', { exact: true }).filter({ hasText: /Draft saved · 2 changes/ }).first().waitFor({ timeout: 60000 });
  const staged = await appearance();
  assert.equal(staged.revision, baseline.revision);
  assert.ok(staged.box && close(staged.box, { ...lastMeasured, x: lastMeasured.x + 48 }), 'The draft must match the held Free Move position');
  assert.equal(staged.content, baseline.content);
  assert.deepEqual(readFileSync(testSource), original);

  await idle();
  await dashboard.evaluate(async element => {
    const preview = element.ownerDocument.defaultView!;
    preview.scrollTo({ top: preview.scrollY + element.getBoundingClientRect().top - 270, behavior: 'instant' });
    await new Promise<void>(resolve => preview.requestAnimationFrame(() => preview.requestAnimationFrame(() => resolve())));
  });
  await page.locator('[data-preview-scrolling]').waitFor({ state: 'detached' });
  const dashboardHeader = dashboard.locator('header[data-source-file$="/TopNavbar.tsx"]');
  const headerBounds = await dashboardHeader.boundingBox();
  assert.ok(headerBounds);
  const headerPoint = { x: headerBounds.x + headerBounds.width * .46, y: headerBounds.y + headerBounds.height * .52 };
  const hit = await page.evaluate(({ x, y }) => {
    const receiver = document.elementFromPoint(x, y);
    return receiver?.getAttribute('title') || receiver?.getAttribute('aria-label') || receiver?.tagName;
  }, headerPoint);
  assert.equal(hit, 'Actual project', 'The dashboard click must reach the preview');
  await page.mouse.click(headerPoint.x, headerPoint.y);
  const headerSource = await dashboardHeader.evaluate(element =>
    [element.dataset.sourceFile, element.dataset.sourceLine, element.dataset.sourceColumn, 'header'].join(':'));
  await until(() => workspace.getAttribute('data-selected-source'), source => source === headerSource, `Click did not select ${headerSource}`);
  await dashboardHeader.locator('xpath=self::*[@data-slightnudge-native-selection]').waitFor({ timeout: 5000 });
  const headerRadius = () => dashboardHeader.evaluate(element => getComputedStyle(element).borderTopLeftRadius);
  const originalHeaderRadius = await headerRadius();
  const outerCorners = bar.getByRole('button', { name: 'Outer corners', exact: true });
  await outerCorners.click();
  await dashboard.locator('xpath=self::*[@data-slightnudge-native-selection]').waitFor();
  assert.equal(await overlay.getAttribute('data-sn-line'), String(dashboardLine));
  const dashboardRadius = () => dashboard.evaluate(element => getComputedStyle(element).borderTopLeftRadius);
  const cornerHits = () => dashboard.evaluate(element => {
    const document = element.ownerDocument;
    const origin = document.createElement('span');
    origin.style.cssText = 'position:absolute;left:0;top:0;width:0;height:0;pointer-events:none';
    element.append(origin);
    const { left, top } = origin.getBoundingClientRect();
    origin.remove();
    let hits = 0;
    for (let x = 2; x <= 24; x += 2) {
      for (let y = 2; y <= 24; y += 2) {
        if (element.contains(document.elementFromPoint(left + x, top + y))) hits++;
      }
    }
    return hits;
  });
  const originalCornerHits = await cornerHits();
  const dashboardClass = await dashboard.getAttribute('class');
  const originalRadius = await dashboardRadius();
  assert.equal(originalRadius, '24px');
  const radiusControl = bar.getByRole('slider', { name: 'Adjust corner radius' });
  await radiusControl.waitFor();
  assert.equal(await radiusControl.getAttribute('aria-valuenow'), '24');
  assert.equal(await radiusControl.textContent(), 'Radius 24px');
  assert.equal(await overlay.getAttribute('data-selection-projected'), 'true');
  assert.equal(await overlay.locator('[data-resize-handle], :scope > svg').count(), 0);
  const radiusBounds = await radiusControl.boundingBox();
  assert.ok(radiusBounds);
  const rx = radiusBounds.x + radiusBounds.width / 2;
  const ry = radiusBounds.y + radiusBounds.height / 2;
  const radiusPreview = waitPost(page, 'preview', 'style');
  await page.mouse.move(rx, ry);
  await page.mouse.down();
  for (const delta of [10, 20]) {
    await page.mouse.move(rx + delta, ry);
    await until(dashboardRadius, value => value === `${24 + delta}px`, 'Radius did not match the held drag');
    assert.equal(await headerRadius(), originalHeaderRadius);
    assert.ok(await radiusControl.isVisible(), 'The projected radius control should keep pointer capture while dragging');
    assert.deepEqual(readFileSync(testSource), original);
  }
  assert.ok(await cornerHits() < originalCornerHits, 'Increasing the radius must clip the visible outer corner');
  await page.mouse.up();
  const radiusResponse = await radiusPreview;
  const radiusDraft = await radiusResponse.json();
  assert.equal(radiusDraft.success, true, radiusDraft.error);
  assert.equal(radiusResponse.request().postDataJSON().line, dashboardLine);
  assert.equal(radiusDraft.newClassName, dashboardClass!.replace('rounded-[24px]', 'rounded-[44px]'));
  await page.getByLabel('Draft status', { exact: true }).filter({ hasText: /Draft saved · 3 changes/ }).first().waitFor({ timeout: 60000 });
  assert.equal(await dashboardRadius(), '44px');
  assert.deepEqual(readFileSync(testSource), original);
  console.log('PASS Outer corners selected the dashboard frame from the header and clipped the visible corner during a 24px to 44px drag');

  const warmApply = await page.request.get(server.url + '/api/slightnudge/apply', { timeout: 120000 });
  assert.equal(warmApply.status(), 405);
  const applied = waitPost(page, 'apply');
  await toolbar.getByRole('button', { name: 'Save changes', exact: true }).click();
  const saved = await (await applied).json();
  assert.equal(saved.success, true, saved.error);
  await notice.filter({ hasText: /^Changes saved$/ }).waitFor({ timeout: 90000 });
  const savedSource = readFileSync(testSource);
  assert.notDeepEqual(savedSource, original);
  const beforeClass = `className="${baseline.classes}"`;
  const beforeDashboardClass = `className="${dashboardClass}"`;
  assert.equal(originalText.split(beforeClass).length, 2, 'The exact class literal should be unique');
  assert.equal(originalText.split(beforeDashboardClass).length, 2, 'The dashboard class literal should be unique');
  assert.deepEqual(savedSource, Buffer.from(originalText
    .replace(beforeClass, `className="${moved.newClassName}"`)
    .replace(beforeDashboardClass, `className="${radiusDraft.newClassName}"`)), 'Save should change only the two selected class literals');
  console.log(`Saved exact class diff:\n- ${beforeClass}\n+ className="${moved.newClassName}"`);

  await page.reload({ waitUntil: 'domcontentloaded' });
  await idle();
  const reloaded = await appearance();
  assert.equal(reloaded.revision, revision(savedSource));
  assert.equal(reloaded.classes, staged.classes);
  assert.equal(reloaded.translate, staged.translate);
  assert.equal(reloaded.content, staged.content);
  assert.ok(reloaded.box && staged.box && close(reloaded.box, staged.box), 'Saved CSS must reproduce the staged geometry after a full reload');
  assert.equal(await dashboardRadius(), '44px', 'Saved CSS must reproduce the staged radius after a full reload');
  console.log('PASS full reload matches the saved source and staged appearance');

  const warmUndo = await page.request.get(server.url + '/api/slightnudge/undo', { timeout: 120000 });
  assert.equal(warmUndo.status(), 405);
  const undo = waitPost(page, 'undo');
  await page.keyboard.press('Control+z');
  const undone = await (await undo).json();
  assert.equal(undone.success, true, undone.error);
  await idle();
  assert.deepEqual(readFileSync(testSource), original, 'Undo must restore the original file byte for byte');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await idle();
  const recovery = page.getByRole('dialog', { name: 'Recover previous source operation' });
  if (await recovery.isVisible()) {
    const status = await page.request.get(server.url + '/api/slightnudge/undo/status', { timeout: 120000 });
    assert.equal(status.status(), 405);
    await recovery.getByRole('button', { name: 'Check Undo status', exact: true }).click();
    await recovery.waitFor({ state: 'hidden', timeout: 60000 });
  }
  const restored = await appearance();
  assert.equal(restored.revision, baseline.revision);
  assert.equal(restored.classes, baseline.classes);
  assert.equal(restored.content, baseline.content);
  assert.equal(restored.translate, baseline.translate);
  assert.ok(restored.box && baseline.box && close(restored.box, baseline.box), 'Undo must restore the original rendered geometry');
  assert.equal(await dashboardRadius(), originalRadius, 'Undo must restore the dashboard radius after a full reload');
  const trialButton = iframe.locator(`button[data-source-file="${sourcePath}"]`).filter({ hasText: 'Get 14 days free trial' });
  await trialButton.click({ position: { x: 32, y: 18 } });
  await selectedLine(await trialButton.getAttribute('data-source-line'));
  assert.equal(await overlay.locator('[data-scrub-zone="font-size"]').count(), 0);
  await page.locator('main[data-editor-canvas]').evaluate(canvas => { canvas.scrollTop = canvas.scrollHeight; });
  const beforeWheel = await trialButton.evaluate(button => button.ownerDocument.defaultView!.scrollY);
  const gripBounds = await trialButton.boundingBox();
  assert.ok(gripBounds);
  await page.mouse.move(gripBounds.x + gripBounds.width / 2, gripBounds.y + gripBounds.height / 2);
  await page.mouse.wheel(0, 156);
  await until(async () => ({
    scroll: await trialButton.evaluate(button => button.ownerDocument.defaultView!.scrollY),
    live: await trialButton.boundingBox(), outline: await overlay.boundingBox(),
  }), result => Boolean(result.scroll > beforeWheel && result.live && result.outline && close(result.live, result.outline)),
  'Wheel input over the selected trial button must scroll the actual preview and keep the overlay attached');
  await iframe.getByText('AI Listing Announcements', { exact: true }).click();
  const repeatedItemNotice = page.getByText('This element repeats from a list. Edit the item or its data in source.', { exact: true });
  await readOnlyNotice.or(repeatedItemNotice).or(page.getByRole('button', { name: 'Edit item data', exact: true }))
    .first().waitFor({ timeout: 30000 });
  assert.equal(await corner.count(), 0, 'Repeated source must not expose resize handles');
  console.log('PASS Repeated list content leaves shared layout handles disabled');

  const steps = iframe.getByRole('heading', { name: 'Sales in 4 quick steps' });
  await steps.click();
  const stepsBox = await steps.boundingBox();
  assert.ok(stepsBox && stepsBox.width > 320);
  const stepsMid = stepsBox.x + stepsBox.width / 2;
  const leftGrip = overlay.locator('[data-resize-handle="w"]');
  await leftGrip.waitFor();
  const hitsGrip = (node: Element) => {
    const rect = node.getBoundingClientRect();
    return node.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2));
  };
  assert.ok(await leftGrip.evaluate(hitsGrip), 'The left grip must receive pointer input');
  const rightGrip = overlay.locator('[data-resize-handle="e"]');
  assert.ok(await rightGrip.evaluate(hitsGrip), 'Selecting a wide heading must keep its right grip clear of the Layout panel');
  const left = await leftGrip.boundingBox();
  assert.ok(left);
  const x = left.x + left.width / 2, y = left.y + left.height / 2;
  const stepsResize = waitPost(page, 'preview', 'style');
  await page.keyboard.down('Control');
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + Math.round((stepsBox.width - 320) / 2), y);
  const leftDrag = await until(() => steps.boundingBox(), next => Boolean(next && Math.abs(next.width - 320) < 3 && Math.abs(next.x + next.width / 2 - stepsMid) < 1), 'Left handle did not resize the centered heading around its midpoint');
  await page.mouse.up();
  await page.keyboard.up('Control');
  const stepsDraft = await (await stepsResize).json();
  assert.equal(stepsDraft.success, true, stepsDraft.error);
  assert.match(stepsDraft.newClassName, /(?:^|\s)mx-auto(?:\s|$)/);
  await page.getByLabel('Draft status', { exact: true }).filter({ hasText: /Draft saved · 1 change/ }).first().waitFor({ timeout: 60000 });
  assert.ok(close((await steps.boundingBox())!, leftDrag!), 'Left-handle resize changed after staging');

  const right = await rightGrip.boundingBox();
  assert.ok(right);
  const rightX = right.x + right.width / 2, rightY = right.y + right.height / 2;
  await page.keyboard.down('Control');
  await page.mouse.move(rightX, rightY);
  await page.mouse.down();
  await page.mouse.move(rightX + 36, rightY);
  await until(() => steps.boundingBox(), next => Boolean(next && next.width > 380 && Math.abs(next.x + next.width / 2 - stepsMid) < 1), 'Right handle did not widen the centered heading around its midpoint');
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await page.keyboard.up('Control');
  console.log('PASS Both heading handles resized around the same midpoint and the staged left drag kept it centered');

  const discard = toolbar.getByRole('button', { name: 'Discard draft', exact: true });
  await discard.click();
  await discard.waitFor({ state: 'hidden' });
  const pricingPath = 'src/components/landing/PricingSection.tsx';
  const pricingFile = join(server.root, '.slightnudge/repositories', id, pricingPath);
  const originalPricing = readFileSync(pricingFile);
  const track = iframe.locator(`button[data-source-file="${pricingPath}"][class*="shadow-inner"]`);
  const thumb = track.locator(':scope > div[data-source-file]');
  const badge = iframe.getByText('Save 20%', { exact: true });
  const yearly = badge.locator('xpath=..');
  const label = () => yearly.evaluate(element => [...element.childNodes].find(node => node.nodeType === 3 && node.textContent?.trim())?.textContent?.trim());
  await track.click({ position: { x: 39, y: 11 } });
  await selectedLine(await track.getAttribute('data-source-line'));
  await bar.getByRole('slider', { name: 'Adjust corner radius' }).waitFor();
  assert.equal(await overlay.locator('[data-radius-grip]').count(), 0, 'The track grip must not intercept clicks on the thumb');
  assert.equal(await overlay.locator('[data-scrub-zone="font-size"]').count(), 0, 'A switch without text must not have a font-size grip');
  await thumb.click();
  await selectedLine(await thumb.getAttribute('data-source-line'));
  const thumbPosition = () => thumb.evaluate(element => getComputedStyle(element).left);
  assert.equal(await thumbPosition(), '3px', 'Selecting the thumb must not activate the pricing toggle');

  await yearly.click({ position: { x: 12, y: 9 } });
  await selectedLine(await yearly.getAttribute('data-source-line'));
  const badgeMarkup = await badge.evaluate(element => element.outerHTML);
  await bar.getByRole('button', { name: 'Edit text', exact: true }).click();
  const textbox = iframe.getByRole('textbox', { name: 'Edit selected text' });
  assert.equal(await textbox.textContent(), 'Yearly', 'The nested badge must not be part of the editable label');
  await textbox.fill('Annual');
  const textPreview = waitPost(page, 'preview', 'text');
  await textbox.press('Enter');
  const textDraft = await (await textPreview).json();
  assert.equal(textDraft.success, true, textDraft.error);
  await page.getByLabel('Draft status', { exact: true }).filter({ hasText: /Draft saved · 1 change/ }).first().waitFor({ timeout: 60000 });
  assert.equal(await label(), 'Annual');
  assert.equal(await badge.evaluate(element => element.outerHTML), badgeMarkup);
  assert.deepEqual(readFileSync(pricingFile), originalPricing);

  await pricingBadge.click({ position: { x: 53, y: 12 } });
  await selectedLine(await pricingBadge.getAttribute('data-source-line'));
  const badgeCorner = overlay.locator('[data-resize-handle="se"]');
  await badgeCorner.waitFor();
  const pricingBadgeClass = await pricingBadge.getAttribute('class');
  const badgeBefore = await pricingBadge.boundingBox(), badgeGrip = await badgeCorner.boundingBox();
  assert.ok(pricingBadgeClass && badgeBefore && badgeGrip);
  const badgeX = badgeGrip.x + badgeGrip.width / 2, badgeY = badgeGrip.y + badgeGrip.height / 2;
  const badgePreview = waitPost(page, 'preview', 'style');
  await page.keyboard.down('Control');
  await page.mouse.move(badgeX, badgeY);
  await page.mouse.down();
  await page.mouse.move(badgeX + 18, badgeY + 18);
  const badgeHeld = await until(() => pricingBadge.boundingBox(), box => Boolean(box && box.width > badgeBefore.width + 15 && box.height > badgeBefore.height + 10),
    'The compact corner did not resize both dimensions of the pricing badge');
  await page.mouse.up();
  await page.keyboard.up('Control');
  const badgeDraft = await (await badgePreview).json();
  assert.equal(badgeDraft.success, true, badgeDraft.error);
  assert.match(badgeDraft.newClassName, /(?:^|\s)w-\[\d+px\]/);
  assert.match(badgeDraft.newClassName, /(?:^|\s)min-h-\[\d+px\]/);
  await page.getByLabel('Draft status', { exact: true }).filter({ hasText: /Draft saved · 2 changes/ }).first().waitFor({ timeout: 60000 });
  assert.deepEqual(readFileSync(pricingFile), originalPricing);

  const pricingApply = waitPost(page, 'apply');
  await toolbar.getByRole('button', { name: 'Save changes', exact: true }).click();
  const savedPricing = await (await pricingApply).json();
  assert.equal(savedPricing.success, true, savedPricing.error);
  await notice.filter({ hasText: /^Changes saved$/ }).waitFor({ timeout: 90000 });
  const pricingOriginalText = originalPricing.toString('utf8');
  const badgeLiteral = `className="${pricingBadgeClass}"`;
  assert.equal(pricingOriginalText.split(badgeLiteral).length, 2);
  assert.deepEqual(readFileSync(pricingFile), Buffer.from(pricingOriginalText
    .replace(/^([ \t]*)Yearly(?=\r?$)/m, '$1{"Annual"}')
    .replace(badgeLiteral, `className="${badgeDraft.newClassName}"`)),
  'Save must rewrite only the Yearly label and pricing badge class');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await idle();
  assert.equal(await label(), 'Annual');
  assert.equal(await badge.textContent(), 'Save 20%');
  const badgeReloaded = await pricingBadge.boundingBox();
  assert.ok(badgeHeld && badgeReloaded && Math.abs(badgeReloaded.width - badgeHeld.width) <= 1 && Math.abs(badgeReloaded.height - badgeHeld.height) <= 1);
  await page.getByRole('button', { name: 'Browse', exact: true }).click();
  await track.click();
  await until(thumbPosition, value => value === '25px', 'The saved label must not change how the switch works');
  assert.equal(await label(), 'Annual');
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  const pricingUndo = waitPost(page, 'undo');
  await page.keyboard.press('Control+z');
  const restoredPricing = await (await pricingUndo).json();
  assert.equal(restoredPricing.success, true, restoredPricing.error);
  await notice.filter({ hasText: /^Undid / }).waitFor({ timeout: 90000 });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await idle();
  assert.equal(await label(), 'Yearly');
  const badgeRestored = await pricingBadge.boundingBox();
  assert.ok(badgeRestored && Math.abs(badgeRestored.width - badgeBefore.width) <= 1 && Math.abs(badgeRestored.height - badgeBefore.height) <= 1);
  assert.deepEqual(readFileSync(pricingFile), originalPricing);
  assert.deepEqual(readFileSync(join(imported, pricingPath)), originalPricing, 'The live pricing source must remain unchanged');
  console.log('PASS compact pricing badge corner and Yearly label save and reload, and Ctrl+Z restores both byte for byte');

  const comparisonPath = 'src/components/landing/BeforeAfterSection.tsx';
  const comparisonFile = join(server.root, '.slightnudge/repositories', id, comparisonPath);
  const originalComparison = readFileSync(comparisonFile);
  const comparisonFrame = iframe.locator(`div[data-source-file="${comparisonPath}"][class~="md:flex"][class~="overflow-hidden"]`);
  const messageBar = comparisonFrame.locator(':scope > [class~="h-12"]');
  const messageTitle = messageBar.getByText('New Message', { exact: true });
  await messageTitle.click();
  await selectedLine(await messageTitle.getAttribute('data-source-line'));
  await bar.waitFor();
  assert.equal(await outerCorners.count(), 0, 'An interior selection should not offer the frame radius');

  await messageBar.click({ position: { x: 180, y: 20 } });
  await selectedLine(await messageBar.getAttribute('data-source-line'));
  assert.equal(await overlay.getAttribute('data-selection-projected'), null);
  await outerCorners.click();
  const comparisonLine = await comparisonFrame.getAttribute('data-source-line');
  await selectedLine(comparisonLine);
  await radiusControl.waitFor();
  const readRadius = (element: Locator) => element.evaluate(el => getComputedStyle(el).borderTopLeftRadius);
  const uncutCornerPixel = () => comparisonFrame.evaluate(el => {
    const { left, top } = el.getBoundingClientRect();
    return el.contains(el.ownerDocument.elementFromPoint(left + 10, top + 10));
  });
  assert.equal(await readRadius(comparisonFrame), '24px');
  assert.equal(await readRadius(messageBar), '0px');
  assert.equal(await uncutCornerPixel(), true);
  const comparisonClass = await comparisonFrame.getAttribute('class');
  assert.ok(comparisonClass);
  const comparisonGrip = await radiusControl.boundingBox();
  assert.ok(comparisonGrip);
  const gripX = comparisonGrip.x + comparisonGrip.width / 2;
  const gripY = comparisonGrip.y + comparisonGrip.height / 2;
  const comparisonPreview = waitPost(page, 'preview', 'style');
  await page.mouse.move(gripX, gripY);
  await page.mouse.down();
  await page.mouse.move(gripX + 20, gripY);
  await until(() => readRadius(comparisonFrame), radius => radius === '44px', 'The outer corner of the flat frame did not follow the drag');
  assert.equal(await uncutCornerPixel(), false, 'The frame must clip the visible corner immediately');
  assert.equal(await readRadius(messageBar), '0px', 'The header must keep its own radius');
  assert.deepEqual(readFileSync(comparisonFile), originalComparison);
  await page.mouse.up();
  const comparisonResponse = await comparisonPreview;
  const comparisonDraft = await comparisonResponse.json();
  assert.equal(comparisonDraft.success, true, comparisonDraft.error);
  assert.equal(comparisonResponse.request().postDataJSON().line, Number(comparisonLine));
  assert.equal(comparisonDraft.newClassName, comparisonClass.replace(/\brounded-xl\b/, 'rounded-[44px]'));
  await page.getByLabel('Draft status', { exact: true }).filter({ hasText: /Draft saved · 1 change/ }).first().waitFor({ timeout: 60000 });
  const comparisonApply = waitPost(page, 'apply');
  await toolbar.getByRole('button', { name: 'Save changes', exact: true }).click();
  const comparisonSaved = await (await comparisonApply).json();
  assert.equal(comparisonSaved.success, true, comparisonSaved.error);
  await notice.filter({ hasText: /^Changes saved$/ }).waitFor({ timeout: 90000 });
  const beforeComparisonClass = `className="${comparisonClass}"`;
  const comparisonText = originalComparison.toString('utf8');
  assert.equal(comparisonText.split(beforeComparisonClass).length, 2);
  assert.deepEqual(readFileSync(comparisonFile), Buffer.from(comparisonText.replace(beforeComparisonClass,
    `className="${comparisonDraft.newClassName}"`)), 'Save must change only the clipping frame class');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await idle();
  assert.equal(await readRadius(comparisonFrame), '44px');
  assert.equal(await readRadius(messageBar), '0px');
  const comparisonUndo = waitPost(page, 'undo');
  await page.keyboard.press('Control+z');
  const comparisonRestored = await (await comparisonUndo).json();
  assert.equal(comparisonRestored.success, true, comparisonRestored.error);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await idle();
  assert.equal(await readRadius(comparisonFrame), '24px');
  assert.deepEqual(readFileSync(comparisonFile), originalComparison);
  console.log('PASS flat outer corners select the clipping frame, preview the corner, save through reload, and undo byte for byte');

  assert.deepEqual(readFileSync(join(imported, sourcePath)), original, 'The live KeyMail checkout must remain unchanged');
  console.log(`PASS Ctrl+Z restored the file byte for byte and reload restored the original appearance (${revision(original)})`);
} catch (error) {
  console.error(previewFailures.slice(-10).join('\n'));
  console.error(server?.output().slice(-5000));
  console.error(keymailLog.slice(-5000));
  throw error;
} finally {
  releaseInspection?.();
  await browser?.close();
  await stopKeymail();
  await server?.close();
}
