import assert from 'node:assert/strict';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, type Browser, type Locator, type Page } from 'playwright';
import { startFidelityServer } from './helpers/fidelity-server';
import { findFreePort } from './helpers/test-server';

const id = 'local-haven-saas';
const source = resolve(process.env.SLIGHTNUDGE_HAVEN_PROJECT || '.slightnudge/repositories/' + id);
const heroFile = 'src/components/Hero.tsx';
const navbarFile = 'src/components/Navbar.tsx';
const port = await findFreePort(56100);
const preview = `http://127.0.0.1:${port}`;

async function until(check: () => Promise<boolean>, detail: string) {
  const deadline = Date.now() + 8000;
  do {
    if (await check()) return;
    await delay(25);
  } while (Date.now() < deadline);
  assert.fail(detail);
}

function copyHaven(root: string) {
  const project = join(root, '.slightnudge/repositories', id);
  mkdirSync(project, { recursive: true });
  for (const dir of ['src', 'public']) cpSync(join(source, dir), join(project, dir), { recursive: true });
  for (const name of ['index.html', 'package.json', 'postcss.config.js', 'tsconfig.json', 'tsconfig.app.json', 'tsconfig.node.json']) {
    copyFileSync(join(source, name), join(project, name));
  }
  const original = join(source, 'vite.config.slightnudge-original.ts');
  const config = readFileSync(existsSync(original) ? original : join(source, 'vite.config.ts'), 'utf8');
  const cache = JSON.stringify(join(root, '.slightnudge', 'haven-vite-cache'));
  writeFileSync(join(project, 'vite.config.ts'), config.replace('defineConfig({', `defineConfig({ cacheDir: ${cache},`));
  symlinkSync(join(source, 'node_modules'), join(project, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
  execFileSync('git', ['init', '--quiet'], { cwd: project, windowsHide: true });
  execFileSync('git', ['add', '--intent-to-add', '--', 'src', 'index.html', 'package.json'], { cwd: project, windowsHide: true });
  writeFileSync(join(root, '.slightnudge/repositories.json'), JSON.stringify([{
    id, name: 'Haven SaaS', owner: 'local', url: preview, defaultBranch: 'main', localPath: project, importedAt: new Date().toISOString(),
  }]));
}

const frameLocator = (page: Page) => page.locator('iframe[title="Actual project"]');
const scaleOf = (iframe: Locator) => iframe.evaluate(element => element.getBoundingClientRect().width / element.clientWidth);

async function openEditor(page: Page, host: string, view: 'fit' | 'full', width: number | null, project?: string) {
  if (width !== null) {
    await page.addInitScript(({ width, project }) => {
      if (window === window.top) localStorage.setItem(`slightnudge:responsive:${project || 'local'}`, JSON.stringify({ width, scope: '' }));
    }, { width, project });
  }
  const url = new URL(project ? `/editor/${project}` : '/editor', host);
  url.searchParams.set('view', view);
  // These assertions measure the outer overlay when preview controls are unavailable.
  url.searchParams.set('desktopGestures', '0');
  if (project) url.searchParams.set('preview', preview);
  await page.goto(url.href, { waitUntil: 'commit', timeout: 150000 });
  await page.locator('[data-source-ready="true"]').waitFor({ timeout: 90000 });
  if (width !== null) {
    await until(() => frameLocator(page).evaluate((element, size) => element.clientWidth === size, width), 'The preview uses the requested CSS width');
  }
}

async function gesture(page: Page, start: { x: number; y: number }, dx: number, dy: number) {
  const input = await page.context().newCDPSession(page);
  await input.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...start, id: 1 }] });
  for (let step = 1; step <= 6; step++) {
    await input.send('Input.dispatchTouchEvent', {
      type: 'touchMove', touchPoints: [{ x: start.x + dx * step / 6, y: start.y + dy * step / 6, id: 1 }],
    });
    await delay(16);
  }
  return async (type: 'touchEnd' | 'touchCancel') => {
    await input.send('Input.dispatchTouchEvent', { type, touchPoints: [] });
    await input.detach();
  };
}

async function gripPoint(grip: Locator, xOffset: number, yOffset: number) {
  const box = await grip.boundingBox();
  assert.ok(box && box.width >= 43.9 && box.height >= 43.9, 'The touch target stays 44px in screen coordinates');
  const point = { x: box.x + box.width / 2 + xOffset, y: box.y + box.height / 2 + yOffset };
  assert.ok(await grip.evaluate((element, { x, y }) => element.contains(document.elementFromPoint(x, y)), point),
    `The touch target is reachable at ${JSON.stringify(point)}`);
  return point;
}

async function moveCenterError(canvas: Locator, iframe: Locator, target: Locator, move: Locator) {
  const [box, grip, stage, frame] = await Promise.all([target.boundingBox(), move.boundingBox(), canvas.boundingBox(), iframe.boundingBox()]);
  if (!box || !grip || !stage || !frame) return Infinity;
  const left = Math.max(box.x, stage.x, frame.x);
  const right = Math.min(box.x + box.width, stage.x + stage.width, frame.x + frame.width);
  return right > left ? Math.abs(grip.x + grip.width / 2 - (left + right) / 2) : Infinity;
}

async function checkMoveAttachment(view: 'fit' | 'full', canvas: Locator, iframe: Locator, heading: Locator, selection: Locator, move: Locator) {
  const anchor = selection.locator('[data-sn-move-anchor="true"]');
  const checkPlacement = async (side: 'above' | 'below') => {
    await until(async () => await anchor.getAttribute('data-move-placement') === side, `The Move grip follows the selection ${side}`);
    const [target, grip] = await Promise.all([heading.boundingBox(), move.boundingBox()]);
    assert.ok(target && grip);
    assert.ok(await moveCenterError(canvas, iframe, heading, move) < 2, 'The grip stays centered on the visible heading');
    assert.ok(side === 'above' ? grip.y + grip.height <= target.y + 1 : grip.y >= target.y + target.height - 1);
    await gripPoint(move, 0, 0);
  };
  await checkPlacement('above');
  if (view === 'fit') {
    const canvasBox = await canvas.boundingBox(), target = await heading.boundingBox();
    assert.ok(canvasBox && target);
    const scrollTop = await canvas.evaluate(el => el.scrollTop);
    await canvas.evaluate((element, top) => element.scrollTo({ top, behavior: 'instant' }), scrollTop + target.y - canvasBox.y - 16);
    await checkPlacement('below');
    await canvas.evaluate((element, top) => element.scrollTo({ top, behavior: 'instant' }), scrollTop);
  } else {
    const scrollTop = await heading.evaluate(el => {
      const original = scrollY;
      window.scrollTo({ top: scrollY + el.getBoundingClientRect().top - 16, behavior: 'instant' });
      return original;
    });
    await checkPlacement('below');
    await heading.evaluate((_el, top) => window.scrollTo({ top, behavior: 'instant' }), scrollTop);
  }
  await checkPlacement('above');
}

async function stageGesture(page: Page, kind: 'style' | 'move', finish: Awaited<ReturnType<typeof gesture>>) {
  const staged = page.waitForResponse(response => new URL(response.url()).pathname === '/api/slightnudge/preview' &&
    response.request().method() === 'POST' && response.request().postDataJSON().kind === kind);
  await finish('touchEnd');
  const response = await staged;
  assert.equal(response.request().postDataJSON().directDefinition, true, 'The draft requests source ownership verification');
  const draft = await response.json();
  assert.equal(draft.success, true, draft.error);
  assert.ok(draft.id, `The server verified the component owner and staged the ${kind} edit`);
  await page.locator('[aria-label="Visual editing workspace"][aria-busy="false"]').waitFor();
  return draft.newClassName as string;
}

async function checkBottomDot(selection: Locator, target: Locator) {
  const dot = selection.locator('[data-resize-handle="s"] > span');
  if (!await dot.count()) return;
  await until(async () => {
    const [elementBox, dotBox] = await Promise.all([target.boundingBox(), dot.boundingBox()]);
    return Boolean(elementBox && dotBox && Math.abs(dotBox.y + dotBox.height / 2 - elementBox.y - elementBox.height) < 2);
  }, 'The bottom dot stays on the rendered capsule edge');
}

async function checkActionResizeDots(page: Page, touch: boolean, beforeOwnership?: () => Promise<void>) {
  const iframe = frameLocator(page);
  const frame = iframe.contentFrame();
  for (const [role, name] of [['link', /^Enter the Haven/], ['button', /^Explore Features$/]] as const) {
    const target = frame.getByRole(role, { name });
    const sourceLine = await target.getAttribute('data-source-line');
    assert.ok(sourceLine);
    await target.scrollIntoViewIfNeeded();
    const bounds = await target.boundingBox();
    assert.ok(bounds);
    const pick = await iframe.evaluate((element, box) => {
      // Stay at the left of the link's nested arrow icon and clear of the other selection's chrome.
      for (const y of [.5, .25, .75]) for (const x of [.2, .13, .35]) {
        const point = { x: box.x + box.width * x, y: box.y + box.height * y };
        if (document.elementFromPoint(point.x, point.y) === element) return point;
      }
    }, bounds);
    assert.ok(pick, `${name} can be selected through the canvas`);
    if (touch) await page.touchscreen.tap(pick.x, pick.y);
    else await page.mouse.click(pick.x, pick.y);

    const selection = page.locator(`[data-sn-selection-box][data-sn-file="${heroFile}"][data-sn-line="${sourceLine}"]`);
    const handles = selection.locator('[data-resize-handle]:enabled');
    const handle = handles.first();
    await selection.waitFor({ timeout: 12000 });
    await handle.waitFor({ timeout: 15000 });
    const pendingHandle = role === 'link' && beforeOwnership ? await handle.elementHandle() : undefined;
    if (role === 'link') await beforeOwnership?.();
    await handle.locator(':scope > span').scrollIntoViewIfNeeded();
    assert.equal(await selection.locator('[data-radius-grip], [data-scrub-zone]').count(), 0);
    const toolbar = page.getByRole('toolbar', { name: 'Selection formatting' });
    const radius = toolbar.getByRole('slider', { name: 'Adjust corner radius' });
    await until(() => radius.isEnabled(), 'The pill radius remains editable from the selection toolbar');
    if (pendingHandle) {
      assert.ok(await pendingHandle.evaluate(element => element.isConnected), 'The Link resize dot stays mounted after ownership is confirmed');
      await pendingHandle.dispose();
    }
    await until(() => handles.evaluateAll(elements => elements.length > 0 && elements.every(element => {
      const dot = element.querySelector(':scope > span')!.getBoundingClientRect();
      const x = dot.x + dot.width / 2, y = dot.y + dot.height / 2, step = dot.width * .4;
      return !element.hasAttribute('title') && [[x, y], [x - step, y], [x + step, y], [x, y - step], [x, y + step]]
        .every(([px, py]) => element.contains(document.elementFromPoint(px, py)));
    })), 'Each painted pill dot receives pointer input across its face');

    const dot = await handle.locator(':scope > span').boundingBox();
    assert.ok(dot);
    assert.ok(Math.abs(dot.width - (touch ? 10 : 8)) < .25, 'The rendered dot keeps its screen size');
    const point = { x: dot.x + dot.width / 2, y: dot.y + dot.height / 2 };
    if (touch) {
      const finish = await gesture(page, point, 0, 0);
      await until(async () => await handle.getAttribute('data-resizing') === 'true', 'The touch reaches the resize gesture');
      await finish('touchEnd');
    } else {
      await page.mouse.move(point.x, point.y);
      await page.mouse.down();
      await until(async () => await handle.getAttribute('data-resizing') === 'true', 'The mouse reaches the resize gesture');
      await page.keyboard.press('Escape');
      await page.mouse.up();
    }
    await until(async () => await handle.getAttribute('data-resizing') === null, 'The dot returns to idle after the pointer is released');
    await checkBottomDot(selection, target);
    if (!touch && role === 'link') {
      const visibleDuringScroll = page.waitForFunction(({ file, line }) => {
        const preview = document.querySelector('[data-preview-scrolling]');
        const dot = preview?.querySelector(`[data-sn-selection-box][data-sn-file="${file}"][data-sn-line="${line}"] [data-resize-handle] > span`);
        return Boolean(dot && getComputedStyle(dot).visibility === 'visible');
      }, { file: heroFile, line: sourceLine }, { timeout: 10000 });
      await target.evaluate(() => window.scrollBy({ top: 28, behavior: 'instant' }));
      await visibleDuringScroll;
      await until(async () => {
        const [live, outline] = await Promise.all([target.boundingBox(), selection.boundingBox()]);
        return Boolean(live && outline && Math.abs(live.y - outline.y) < 2);
      }, 'The visible resize controls track the element when the preview scrolls');
      await page.locator('[data-preview-scrolling]').waitFor({ state: 'detached' });
      await handle.waitFor();
    }

    const fontSize = toolbar.getByRole('combobox', { name: 'Font size', exact: true });
    if (touch) {
      await fontSize.tap({ trial: true, timeout: 10000 });
    } else {
      const originalSize = await target.evaluate(element => getComputedStyle(element).fontSize);
      const staged = page.waitForResponse(response => new URL(response.url()).pathname === '/api/slightnudge/preview' &&
        response.request().method() === 'POST' && response.request().postDataJSON().property === 'fontSize');
      await fontSize.selectOption({ label: '24' }, { timeout: 10000 });
      const draft = await (await staged).json();
      assert.equal(draft.success, true, draft.error);
      assert.match(draft.newClassName, /\btext-2xl\b/);
      const workspace = page.locator('[aria-label="Visual editing workspace"][aria-busy="false"]');
      await workspace.waitFor();
      await until(() => target.evaluate(element => getComputedStyle(element).fontSize === '24px'), `${name} displays the selected font size`);
      await checkBottomDot(selection, target);
      await page.getByRole('button', { name: 'Discard draft', exact: true }).first().click();
      await workspace.waitFor();
      await until(() => target.evaluate((element, size) => getComputedStyle(element).fontSize === size, originalSize), `${name} restores its original font size`);
    }
  }
}

async function checkHaven(page: Page, host: string, view: 'fit' | 'full', width: number, frameworkScale: number) {
  let releaseInspections!: () => void;
  const inspectionGate = new Promise<void>(resolve => { releaseInspections = resolve; });
  let heldInspections = 0;
  await page.route(`**/api/slightnudge/repositories/${id}/inspect`, async route => {
    if (route.request().method() === 'POST') {
      heldInspections++;
      await inspectionGate;
    }
    await route.continue().catch(() => {});
  });
  try {
    await openEditor(page, host, view, width, id);
    const canvas = page.locator(view === 'fit' ? '[data-canvas-stage]' : '[data-editor-canvas]');
    const iframe = frameLocator(page);
    const heading = iframe.contentFrame().getByRole('heading', { level: 1 });
    await heading.waitFor();
    const scale = await scaleOf(iframe);
    const read = () => heading.evaluate(el => {
      const { x, y, width } = el.getBoundingClientRect();
      return { x, y, width, minHeight: parseFloat(getComputedStyle(el.closest('section')!).minHeight),
        fontSize: getComputedStyle(el).fontSize, pageWidth: document.documentElement.scrollWidth };
    });
    assert.equal((await read()).fontSize, '48px');
    assert.equal((await read()).pageWidth, width, 'The wider headline fits its responsive page');
    const stageHeight = await canvas.evaluate(el => el.clientHeight);
    await until(async () => Math.abs((await read()).minHeight - stageHeight) < 1, 'The full-height hero uses the visible preview height');

    if (view === 'fit') {
      assert.ok(Math.abs(scale - frameworkScale) < .001, 'Fit width uses the same scale for both pages');
      const frameHeight = await iframe.evaluate(el => el.clientHeight);
      await heading.evaluate(() => {
        const spacer = document.createElement('div');
        spacer.style.height = '900px';
        document.body.append(spacer);
      });
      await until(() => iframe.evaluate((el, height) => el.clientHeight > height + 500, frameHeight), 'Fit updates the scrollable page height');
      assert.equal(await scaleOf(iframe), scale, 'A longer page does not shrink Fit width');
      const zoom = page.getByLabel('Canvas zoom', { exact: true });
      await zoom.selectOption('fit-page');
      await until(async () => (await scaleOf(iframe)) < scale * .5, 'Fit page still shows the full document');
      await zoom.selectOption('fit');
      await until(async () => Math.abs((await scaleOf(iframe)) - scale) < .001, 'Fit width restores the working scale');
    } else {
      const viewBox = await canvas.boundingBox(), headingBox = await heading.boundingBox();
      assert.ok(viewBox && headingBox);
      const overhang = headingBox.x + headingBox.width - (viewBox.x + viewBox.width - 12);
      if (overhang > 0) await canvas.evaluate((element, distance) => element.scrollBy(distance, 0), overhang);
    }

    const coordinates = await heading.evaluate(el => {
      const box = el.getBoundingClientRect();
      for (const y of [.2, .3, .5]) for (const x of [.25, .1, .55]) {
        const px = box.x + x * box.width, py = box.y + y * box.height;
        if (document.elementFromPoint(px, py) === el) return { x: px, y: py };
      }
    });
    assert.ok(coordinates, 'The Haven headline is reachable in the preview');
    const frameBox = await iframe.boundingBox();
    assert.ok(frameBox);
    await page.touchscreen.tap(frameBox.x + coordinates.x * scale, frameBox.y + coordinates.y * scale);
    const selection = page.locator('[data-sn-selection-box][data-sn-tag="h1"]');
    if (width === 375 && view === 'fit') {
      const toolbar = page.getByRole('toolbar', { name: 'Selection formatting' });
      await toolbar.waitFor();
      assert.equal(await toolbar.getAttribute('aria-busy'), 'true');
      const paragraph = iframe.contentFrame().getByText(/^Haven provides an elevated digital space/);
      await paragraph.tap({ position: { x: 28, y: 10 }, timeout: 6000 });
      await page.locator('[data-sn-selection-box][data-sn-tag="p"]').waitFor();
      await toolbar.waitFor();
      await heading.tap({ position: { x: 26, y: 26 }, timeout: 6000 });
      await selection.waitFor();
    }
    const resize = selection.locator('[data-resize-handle="e"]:enabled');
    const move = selection.getByRole('button', { name: 'Move element', exact: true });
    await resize.waitFor({ timeout: 6000 });
    await move.waitFor({ timeout: 1000 });
    assert.ok(await move.isEnabled());
    assert.ok(heldInspections > 0, 'The resize and Move controls are available with ownership inspection still pending');
    await checkMoveAttachment(view, canvas, iframe, heading, selection, move);
    const viewport = async () => ({
      canvas: await canvas.evaluate(el => [el.scrollLeft, el.scrollTop, window.visualViewport?.scale]),
      document: await heading.evaluate(() => [scrollX, scrollY]),
    });
    const before = await read();
    const beforeViewport = await viewport();
    const finishResize = await gesture(page, await gripPoint(resize, -15, 5), -28 * scale, 0);
    await until(async () => (await read()).width < before.width - 12, 'Haven resizes live with touch while ownership inspection is pending');
    await until(async () => await moveCenterError(canvas, iframe, heading, move) < 2, 'The Move grip stays centered during touch resize');
    const feedback = page.locator('[data-sn-gesture-feedback]');
    await until(async () => {
      const label = await heading.evaluate(element => {
        const { width, height } = element.getBoundingClientRect();
        return `W: ${Math.round(width)}px × H: ${Math.round(height)}px`;
      });
      return await feedback.isVisible() && Boolean((await feedback.textContent())?.startsWith(label));
    }, 'Haven shows the same live resize dimensions as the playground, using the rendered box');
    assert.deepEqual(await viewport(), beforeViewport);
    await finishResize('touchCancel');
    await until(async () => Math.abs((await read()).width - before.width) < 1, 'Cancel restores the original width');
    await feedback.waitFor({ state: 'hidden' });

    const commitResize = await gesture(page, await gripPoint(resize, -15, 5), -28 * scale, 0);
    const resizedClasses = await stageGesture(page, 'style', commitResize);
    await until(async () => await heading.getAttribute('class') === resizedClasses && (await read()).width < before.width - 12,
      'The staged resize settles with the new classes and width');

    const freeMove = page.getByRole('button', { name: 'Free Move', exact: true });
    await freeMove.tap();
    await until(async () => await freeMove.getAttribute('aria-pressed') === 'true', 'Free Move is active');
    await selection.locator('xpath=self::*[@data-free-move="true"]').waitFor({ timeout: 5000 });
    const beforeMove = await read(), moveViewport = await viewport();
    const finishMove = await gesture(page, await gripPoint(move, 15, 10), -24 * scale, 32 * scale);
    await until(async () => {
      const moved = await read();
      return moved.x < beforeMove.x - 12 && moved.y > beforeMove.y + 12;
    }, 'Haven moves live with touch while ownership inspection is pending');
    await until(async () => await moveCenterError(canvas, iframe, heading, move) < 2, 'The Move grip stays centered during the touch drag');
    assert.deepEqual(await viewport(), moveViewport);
    await stageGesture(page, 'move', finishMove);
    await until(async () => (await read()).y > beforeMove.y + 12, 'The staged move keeps the new position');
    await freeMove.tap();
    const canvasBox = await canvas.boundingBox();
    assert.ok(canvasBox);
    const scrollStart = await viewport();
    const finishSwipe = await gesture(page, { x: canvasBox.x + canvasBox.width * .65, y: canvasBox.y + canvasBox.height * .82 }, 0, -115);
    await finishSwipe('touchEnd');
    await until(async () => {
      const current = await viewport();
      return current.canvas[1] !== scrollStart.canvas[1] || current.document[1] !== scrollStart.document[1];
    }, 'A regular swipe still scrolls the preview');
    console.log(`PASS Haven ${width}px ${view} at ${Math.round(scale * 100)}% with touch`);
  } finally {
    releaseInspections();
  }
}

async function checkHavenHeadlineText(page: Page) {
  const heading = frameLocator(page).contentFrame().getByRole('heading', { level: 1 });
  const original = await heading.textContent();
  const italic = await heading.locator('span.italic').elementHandle();
  assert.ok(italic);
  const toolbar = page.getByRole('toolbar', { name: 'Selection formatting' });
  await heading.click({ position: { x: 12, y: 12 } });
  await page.locator('[data-sn-selection-box][data-sn-tag="h1"]').waitFor();
  await toolbar.getByRole('button', { name: 'Edit text', exact: true }).click();
  const field = frameLocator(page).contentFrame().getByRole('textbox', { name: 'Edit selected text' });
  await field.waitFor();
  assert.equal(await field.textContent(), original);
  for (const [before, after] of [['A quiet place for the ', 'A welcoming space for '], ['modern student', 'every student'], [' to breathe.', ' to find balance.']]) {
    await field.evaluate((host, before) => {
      const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
      let node = walker.nextNode();
      while (node && !node.textContent?.includes(before)) node = walker.nextNode();
      if (!node) throw new Error('The expected text run is missing');
      const index = node.textContent!.indexOf(before);
      const range = document.createRange();
      range.setStart(node, index); range.setEnd(node, index + before.length);
      window.getSelection()?.removeAllRanges(); window.getSelection()?.addRange(range);
    }, before);
    await page.keyboard.insertText(after);
  }
  const staged = page.waitForResponse(response => new URL(response.url()).pathname === '/api/slightnudge/preview' &&
    response.request().method() === 'POST' && response.request().postDataJSON().kind === 'text');
  await field.press('Enter');
  const draft = await (await staged).json();
  assert.equal(draft.success, true, draft.error);
  await field.waitFor({ state: 'hidden' });
  assert.ok(await italic.evaluate(element => element.isConnected && element.textContent === 'every student' && getComputedStyle(element).fontStyle === 'italic'));
  const edited = 'A welcoming space for every student to find balance.';
  assert.equal(await heading.textContent(), edited);
  await toolbar.getByRole('button', { name: 'Edit text', exact: true }).click();
  await field.waitFor();
  assert.equal(await field.locator('span.italic').textContent(), 'every student');
  await field.press('Escape');
  await page.getByRole('button', { name: 'Save changes', exact: true }).first().click();
  const notice = page.getByLabel('Editor notice');
  await notice.filter({ hasText: /^Changes saved$/ }).waitFor({ timeout: 90000 });
  assert.equal(await heading.textContent(), edited);
  await page.keyboard.press('Control+z');
  await notice.filter({ hasText: /^Undid / }).waitFor({ timeout: 90000 });
  assert.equal(await heading.textContent(), original);
  await italic.dispose();
  console.log('PASS Haven headline copy stages, saves, and undoes with its styled span intact');
}

async function checkHavenFill(page: Page, host: string, scheme: 'light' | 'dark') {
  await openEditor(page, host, 'full', null, id);
  const navbar = frameLocator(page).contentFrame().locator('nav').first();
  await navbar.click({ position: { x: 15, y: 8 } });
  await page.locator('[data-sn-selection-box][data-sn-tag="nav"]').waitFor();
  await page.getByRole('button', { name: 'Colors and styles', exact: true }).click();
  const fill = page.getByRole('textbox', { name: 'Background Fill Hex' });
  const before = await navbar.evaluate(el => getComputedStyle(el).backgroundColor);
  await fill.fill('#336699');
  const preview = page.waitForResponse(response => new URL(response.url()).pathname === '/api/slightnudge/preview'
    && response.request().method() === 'POST' && response.request().postDataJSON().property === 'backgroundColor');
  await fill.press('Enter');
  const replacement = scheme === 'dark' ? 'dark:bg-[#336699]/50' : 'bg-[#336699]/50';
  const untouched = scheme === 'dark' ? 'bg-white/50' : 'dark:bg-slate-900/50';
  const draft = await (await preview).json();
  assert.equal(draft.success, true, draft.error);
  assert.equal(draft.utilities?.[0]?.utility, replacement);
  await page.getByLabel('Draft status', { exact: true }).filter({ hasText: 'Draft saved · 1 change' }).first().waitFor({ timeout: 12000 });
  await until(() => navbar.evaluate((el, token) => el.classList.contains(token), replacement), `${scheme} mode stages its own fill`);
  assert.ok(await navbar.evaluate((el, token) => el.classList.contains(token), untouched), 'The other theme retains its original fill');
  assert.notEqual(await navbar.evaluate(el => getComputedStyle(el).backgroundColor), before);
  console.log(`PASS Haven ${scheme} mode fill`);
}

const server = await startFidelityServer(false, copyHaven, { warmup: false });
let browser: Browser | undefined;
let vite: ChildProcess | undefined;
try {
  const project = join(server.root, '.slightnudge/repositories', id);
  execFileSync(process.execPath, ['--import', 'tsx', '-e',
    "require('./lib/slightnudge/vite-source-adapter.ts').installViteSourceAdapter('local-haven-saas').catch(error => { console.error(error); process.exitCode = 1; });"],
  { cwd: server.root, env: { ...process.env, SLIGHTNUDGE_TEST: '1' }, windowsHide: true, stdio: 'pipe' });
  const original = readFileSync(join(project, heroFile));
  const originalNavbar = readFileSync(join(project, navbarFile));
  vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
    cwd: project, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let viteLog = '';
  vite.stdout?.on('data', data => { viteLog += String(data); });
  vite.stderr?.on('data', data => { viteLog += String(data); });
  await until(async () => viteLog.includes(preview), viteLog || 'Haven Vite server did not start');
  browser = await chromium.launch();
  for (const { hostWidth, width } of [{ hostWidth: 390, width: 375 }, { hostWidth: 820, width: 768 }]) {
    const options = { viewport: { width: hostWidth, height: 900 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
    const framework = await browser.newPage(options);
    await openEditor(framework, server.url, 'fit', width);
    const frameworkScale = await scaleOf(frameLocator(framework));
    await framework.close();
    for (const view of ['fit', 'full'] as const) {
      const page = await browser.newPage(options);
      await page.route(url => /^https?:$/.test(url.protocol) && url.hostname !== '127.0.0.1', route => route.fulfill({ status: 204 }));
      let releaseInspection!: () => void;
      const inspectionGate = new Promise<void>(resolve => { releaseInspection = resolve; });
      let pendingInspections = 0;
      const holdOwnership = width === 375 && view === 'fit';
      if (holdOwnership) await page.route(`**/api/slightnudge/repositories/${id}/inspect`, async route => {
        if (route.request().method() === 'POST') {
          pendingInspections++;
          await inspectionGate;
        }
        await route.continue().catch(() => {});
      });
      try {
        await openEditor(page, server.url, view, width, id);
        await checkActionResizeDots(page, true, holdOwnership ? async () => {
          await until(async () => pendingInspections > 0, 'The mapped Link shows a resize dot while source ownership is pending');
          releaseInspection();
        } : undefined);
        console.log(`PASS Haven pill resize dots and font size control at ${width}px in ${view} with touch`);
        await checkHaven(page, server.url, view, width, frameworkScale);
      }
      finally { releaseInspection(); await page.close(); }
    }
  }
  for (const colorScheme of ['dark', 'light'] as const) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 }, colorScheme });
    await page.route(url => /^https?:$/.test(url.protocol) && url.hostname !== '127.0.0.1', route => route.fulfill({ status: 204 }));
    try {
      await openEditor(page, server.url, 'full', null, id);
      await page.getByLabel('Canvas zoom', { exact: true }).selectOption(colorScheme === 'dark' ? '1.5' : '1');
      await checkActionResizeDots(page, false);
      console.log(`PASS Haven pill resize dots and font size edits with mouse in ${colorScheme} mode`);
      if (colorScheme === 'light') await checkHavenHeadlineText(page);
      await checkHavenFill(page, server.url, colorScheme);
    }
    finally { await page.close(); }
  }
  assert.deepEqual(readFileSync(join(project, heroFile)), original, 'Undo restores the exact Haven source');
  assert.deepEqual(readFileSync(join(project, navbarFile)), originalNavbar, 'Changing the displayed fill only stages a draft');
} catch (error) {
  console.error(server.output().slice(-5000));
  throw error;
} finally {
  await browser?.close();
  if (vite?.pid && vite.exitCode === null) {
    if (process.platform === 'win32') {
      try { execFileSync('taskkill.exe', ['/pid', String(vite.pid), '/T', '/F'], { stdio: 'ignore' }); }
      catch { vite.kill(); }
    } else vite.kill();
  }
  await server.close();
}
