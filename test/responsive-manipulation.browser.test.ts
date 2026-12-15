import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, type Locator, type Page } from 'playwright';
import { startFidelityServer } from './helpers/fidelity-server';

const fixture = `export default function Page() {
  return <main className="relative min-h-[640px] bg-slate-50">
    <header id="strip" className="h-8 bg-emerald-200" />
    <div id="card" className="absolute left-12 top-32 h-24 w-32 rounded-lg bg-sky-200 md:w-40" />
    <div id="right-box" className="absolute right-0 top-[270px] h-24 w-32 rounded-lg bg-amber-200" />
    <div id="micro" className="absolute left-36 top-[420px] size-1.5 rounded-full bg-emerald-500" />
  </main>;
}`;

async function until(check: () => Promise<boolean>, description: string) {
  const deadline = Date.now() + 7500;
  do {
    if (await check()) return;
    await delay(25);
  } while (Date.now() < deadline);
  assert.fail(description);
}

const renderedBox = (locator: Locator) => locator.evaluate(element => {
  const { x, y, width, height } = element.getBoundingClientRect();
  return { x, y, width, height };
});

async function bringIntoView(canvas: Locator, target: Locator) {
  const view = await canvas.boundingBox(), box = await target.boundingBox();
  assert.ok(view && box);
  const x = box.x + box.width / 2 - view.x - view.width / 2;
  const y = box.y < view.y || box.y + box.height > view.y + view.height - 64
    ? box.y + box.height / 2 - view.y - view.height / 2 : 0;
  await canvas.evaluate(async (element, delta) => {
    element.scrollBy(delta.x, delta.y);
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  }, { x, y });
}

async function checkHandle(handle: Locator, description: string) {
  const box = await handle.boundingBox();
  assert.ok(box, `${description} has a box`);
  assert.ok(box.width >= 17 && box.height >= 17, `${description} must stay reachable at this zoom`);
  const reachable = await handle.evaluate(element => {
    const rect = element.getBoundingClientRect();
    return element.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
  });
  assert.ok(reachable, `${description} must receive pointer input`);
  return box;
}

async function exercise(page: Page, url: string, view: 'fit' | 'full', width: number, preset: string) {
  const workspace = page.getByLabel('Visual editing workspace', { exact: true });
  const iframe = page.locator('iframe[title="Actual project"]');
  const frame = iframe.contentFrame();
  const zoomControl = page.getByLabel('Canvas zoom', { exact: true });
  const canvas = page.locator(view === 'fit' ? '[data-canvas-stage]' : '[data-editor-canvas]');
  const pendingEdits: string[] = [];
  await page.route('**/api/slightnudge/preview', async route => {
    if (route.request().method() !== 'POST') return route.continue();
    pendingEdits.push(route.request().postDataJSON().kind);
    await route.fulfill({ json: { success: false, error: 'Canceled gestures must not submit a preview.' } });
  });
  await page.goto(`${url}/editor?view=${view}`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.locator('[data-source-ready="true"]').waitFor({ timeout: 90000 });
  await workspace.locator('xpath=self::*[@aria-busy="false"]').waitFor({ timeout: 90000 });
  await page.getByRole('button', { name: 'Canvas settings and responsive viewport' }).click();
  const panel = page.getByRole('dialog', { name: 'settings controls' });
  await panel.getByRole('button', { name: preset, exact: true }).click();
  await until(() => iframe.evaluate((element: HTMLIFrameElement, size) => element.contentWindow?.innerWidth === size, width), `${preset} viewport must be ${width}px`);
  const panelBox = await panel.boundingBox();
  assert.ok(panelBox && panelBox.x >= 0 && panelBox.x + panelBox.width <= page.viewportSize()!.width, 'Viewport controls stay inside the editor');
  await panel.getByRole('button', { name: 'Close panel' }).click();
  const modeBox = await page.getByRole('group', { name: 'Page interaction' }).boundingBox();
  const zoomBox = await zoomControl.boundingBox();
  assert.ok(modeBox && zoomBox && (modeBox.y >= zoomBox.y + zoomBox.height || modeBox.x >= zoomBox.x + zoomBox.width), 'The mode switch clears the zoom control');

  const selected = (id: string) => page.locator(`[data-sn-selection-box="true"][data-sn-id="${id}"]`);
  const select = async (id: string) => {
    const target = frame.locator('#' + id);
    await bringIntoView(canvas, target);
    if (!(await selected(id).count())) {
      const box = await target.boundingBox();
      assert.ok(box);
      const point = await iframe.evaluate((element, rect) => {
        for (const y of [.5, .25, .75]) for (const x of [.5, .25, .75]) {
          const left = rect.x + rect.width * x, top = rect.y + rect.height * y;
          if (document.elementFromPoint(left, top) === element) return { x: left, y: top };
        }
      }, box);
      assert.ok(point, `${id} is visible on the canvas`);
      await page.mouse.click(point.x, point.y);
    }
    await selected(id).locator('xpath=self::*[@data-resize-measured="true"]').waitFor();
    return target;
  };
  const scale = () => iframe.evaluate((element: HTMLIFrameElement) => element.getBoundingClientRect().width / element.clientWidth);
  const zooms = view === 'fit' ? ['fit', '0.5', '0.75', '1', '1.5', '2'] : ['0.5', '1', '2'];
  await zoomControl.selectOption(zooms[0]);
  const strip = await select('strip');
  for (const zoom of zooms) {
    await zoomControl.selectOption(zoom);
    const renderedScale = await scale();
    if (zoom !== 'fit') assert.ok(Math.abs(renderedScale - Number(zoom)) < .01);
    await bringIntoView(canvas, strip);
    await until(async () => (await selected('strip').getAttribute('data-selection-compact') === 'true') === (32 * renderedScale < 48), 'Handles should follow zoom on the current selection');
    const moveGrip = selected('strip').getByRole('button', { name: 'Move element', exact: true });
    const move = await checkHandle(moveGrip, `${preset} ${zoom} Move grip`);
    await checkHandle(selected('strip').locator('[data-resize-handle="s"]'), `${preset} ${zoom} bottom handle`);
    assert.ok(Math.abs(move.height - 18) < 1 && Math.abs(move.width - 34) < 1, 'Move grip keeps its screen size');
    assert.ok(await moveGrip.evaluate(element => {
      const anchor = element.closest('[data-sn-move-anchor]')!;
      const selection = anchor.closest('[data-sn-selection-box]')!;
      const outline = selection.querySelector(':scope > svg > path:last-child') ?? selection;
      const tab = element.querySelector(':scope > span[aria-hidden="true"]');
      if (!tab) return false;
      const face = tab.getBoundingClientRect(), border = outline.getBoundingClientRect();
      const below = anchor.getAttribute('data-move-placement') === 'below';
      const dot = selection.querySelector('[data-resize-handle="s"] > span')?.getBoundingClientRect();
      const hit = dot && document.elementFromPoint(dot.x + dot.width / 2, dot.y + dot.height / 2);
      const icon = element.querySelector('svg')?.getBoundingClientRect();
      const seam = below ? face.top - border.bottom : border.top - face.bottom;
      const style = getComputedStyle(tab);
      return Math.abs(seam) <= 2 && face.width < element.getBoundingClientRect().width
        && face.height <= 16
        && Boolean(dot && icon && hit?.matches('[data-resize-handle="s"]') && (!below || icon.top >= dot.bottom - 1))
        && (below ? style.borderTopWidth : style.borderBottomWidth) === '0px'
        && style.pointerEvents === 'none';
    }), 'The compact Move tab shares a flat edge with the selection border');
  }

  if (view === 'fit') {
    const viewBox = await canvas.boundingBox(), stripBox = await strip.boundingBox();
    assert.ok(viewBox && stripBox);
    const scrollLeft = await canvas.evaluate(element => element.scrollLeft);
    const grip = selected('strip').getByRole('button', { name: 'Move element', exact: true });
    const viewRight = viewBox.x + viewBox.width;
    const scrollOffsets = [
      stripBox.x + stripBox.width * .75 - viewBox.x,
      stripBox.x + stripBox.width * .25 - viewRight,
    ];
    for (const [index, offset] of scrollOffsets.entries()) {
      await canvas.evaluate((element, left) => element.scrollTo({ left, behavior: 'instant' }), scrollLeft + offset);
      const clipped = await strip.boundingBox();
      assert.ok(clipped);
      const left = Math.max(viewBox.x, clipped.x);
      const right = Math.min(viewRight, clipped.x + clipped.width);
      assert.ok(right - left > 34 && right - left < clipped.width / 2, 'Only the edge of the selection is visible');
      await until(async () => {
        const box = await grip.boundingBox();
        return Boolean(box && Math.abs(box.x + box.width / 2 - (left + right) / 2) < 1);
      }, 'The Move grip centers on the visible part of the selection');
      const button = await checkHandle(grip, `${preset} Move grip when the selection is partly outside the canvas`);
      if (index === 0) {
        const start = { x: button.x + button.width / 2, y: button.y + button.height / 2 };
        await page.keyboard.down('Control');
        await page.keyboard.down('Alt');
        await page.mouse.move(start.x, start.y);
        await page.mouse.down();
        await page.mouse.move(start.x + 48, start.y, { steps: 4 });
        await until(async () => (await strip.boundingBox())!.x > clipped.x + 40, 'The clipped selection moves while the grip is held');
        await until(async () => {
          const [moved, liveGrip, frameBox] = await Promise.all([strip.boundingBox(), grip.boundingBox(), iframe.boundingBox()]);
          if (!moved || !liveGrip || !frameBox) return false;
          const left = Math.max(viewBox.x, moved.x, frameBox.x);
          const right = Math.min(viewRight, moved.x + moved.width, frameBox.x + frameBox.width);
          return right > left && Math.abs(liveGrip.x + liveGrip.width / 2 - (left + right) / 2) < 1;
        }, 'The grip stays centered on the visible outline during drag');
        await page.keyboard.press('Escape');
        await page.mouse.up();
        await page.keyboard.up('Alt');
        await page.keyboard.up('Control');
        await until(async () => Math.abs((await strip.boundingBox())!.x - clipped.x) < 1, 'Cancel restores the clipped selection');
      }
    }
    await canvas.evaluate((element, left) => element.scrollTo({ left, behavior: 'instant' }), scrollLeft);
  }

  for (const zoom of ['0.5', '1.5', '2']) {
    await zoomControl.selectOption(zoom);
    const target = await select('card');
    const zoomed = await scale();
    for (const kind of ['resize', 'move'] as const) {
      const before = await renderedBox(target);
      assert.equal(before.width, width >= 768 ? 160 : 128, 'Zoom preserves responsive CSS widths');
      const control = kind === 'resize' ? selected('card').locator('[data-resize-handle="e"]') : selected('card').getByRole('button', { name: 'Move element', exact: true });
      const handle = await checkHandle(control, `${preset} ${zoom} ${kind}`);
      const x = handle.x + handle.width / 2, y = handle.y + handle.height / 2;
      await page.keyboard.down('Control');
      if (kind === 'move') await page.keyboard.down('Alt');
      await page.mouse.move(x, y);
      await page.mouse.down();
      const dx = kind === 'resize' ? -24 : 24, dy = kind === 'move' ? 16 : 0;
      await page.mouse.move(x + dx * zoomed, y + dy * zoomed, { steps: 4 });
      await until(async () => {
        const held = await renderedBox(target);
        return kind === 'resize' ? Math.abs(held.width - before.width - dx) < 1
          : Math.abs(held.x - before.x - dx) < 1 && Math.abs(held.y - before.y - dy) < 1;
      }, `${preset} ${zoom} ${kind} follows the pointer in canvas pixels`);
      const label = await page.locator('[class*="cursorTag"]').boundingBox();
      const screen = page.viewportSize()!;
      assert.ok(label && label.x >= 0 && label.y >= 0 && label.x + label.width <= screen.width && label.y + label.height <= screen.height,
        'The live dimensions or position stay inside the editor window');
      await page.keyboard.press('Escape');
      await page.mouse.up();
      if (kind === 'move') await page.keyboard.up('Alt');
      await page.keyboard.up('Control');
      await until(async () => JSON.stringify(await renderedBox(target)) === JSON.stringify(before), 'Escape restores the original box');
      assert.equal(await page.getByRole('group', { name: 'Move selected element' }).count(), 0);
    }
  }

  await zoomControl.selectOption('1');
  if (view === 'fit' && width === 375) {
    const target = await select('micro');
    const grip = selected('micro').locator('[data-resize-handle]:enabled');
    const dot = grip.locator(':scope > span');
    await dot.waitFor();
    const box = await target.boundingBox(), face = await dot.boundingBox();
    assert.ok(box && face);
    const center = (rect: typeof box) => ({ x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 });
    assert.ok(await grip.evaluate((element, point) => element.contains(document.elementFromPoint(point.x, point.y)), center(face)),
      'The micro element resize dot is grabbable');
    assert.ok(await iframe.evaluate((element, point) => document.elementFromPoint(point.x, point.y) === element, center(box)),
      'The micro element center remains selectable next to the resize dot');
  }
  await select('right-box');
  const leftHandle = selected('right-box').locator('[data-resize-handle="w"]');
  const leftHandleBox = await checkHandle(leftHandle, 'Right-positioned box can resize from its left edge');
  if (view === 'fit' && width === 375) {
    const rail = page.getByRole('complementary', { name: 'Navigation tools dock' });
    const wrapperStyle = await rail.evaluate((element, point) => {
      const old = element.getAttribute('style');
      // Put the transparent corner of the dock over a resize dot, as can happen when the canvas is panned.
      Object.assign(element.style, { left: `${point.x - 1}px`, top: `${point.y - 1}px`, transform: 'none', transition: 'none' });
      return old;
    }, { x: leftHandleBox.x + leftHandleBox.width / 2, y: leftHandleBox.y + leftHandleBox.height / 2 });
    try {
      await checkHandle(leftHandle, 'The transparent dock corner lets the resize handle receive the pointer');
      assert.ok(await rail.getByRole('button', { name: 'Layers', exact: true }).evaluate(button => {
        const rect = button.getBoundingClientRect();
        return button.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
      }), 'The visible navigation button still receives the pointer');
    } finally {
      await rail.evaluate((element, style) => {
        if (style === null) element.removeAttribute('style');
        else element.setAttribute('style', style);
      }, wrapperStyle);
    }
  }
  const moveGrip = selected('right-box').getByRole('button', { name: 'Move element', exact: true });
  await moveGrip.click();
  const menu = await page.getByRole('group', { name: 'Move selected element' }).boundingBox();
  const screen = page.viewportSize()!;
  assert.ok(menu && menu.x >= 0 && menu.y >= 0 && menu.x + menu.width <= screen.width && menu.y + menu.height <= screen.height, 'Move menu must stay inside the viewport');
  assert.deepEqual(pendingEdits, []);
  console.log(`PASS ${preset} ${width}px in ${view} view at ${zooms.join(', ')} zoom`);
}

const server = await startFidelityServer(false, root => writeFileSync(join(root, 'fixtures/1-plain-static.tsx'), fixture), { warmup: false });
const browser = await chromium.launch();
try {
  for (const { host, width, preset } of [{ host: 390, width: 375, preset: 'Mobile' }, { host: 820, width: 768, preset: 'Tablet' }]) {
    for (const view of ['fit', 'full'] as const) {
      const page = await browser.newPage({ viewport: { width: host, height: 900 } });
      try { await exercise(page, server.url, view, width, preset); }
      finally { await page.close(); }
    }
  }
} finally {
  await browser.close();
  await server.close();
}
