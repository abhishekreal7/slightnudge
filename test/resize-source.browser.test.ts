import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, type Locator } from 'playwright';
import { startFidelityServer } from './helpers/fidelity-server';

const original = `const dynamicClasses = 'w-32 h-16 bg-blue-100';
export default function Page() {
  return <main className="p-8 space-y-4">
    <section id="resize-box" className="w-[18rem] min-h-[6rem] rounded-xl bg-green-100">
      <p className="max-w-[12rem]">Text wraps inside this box as the available space changes.</p>
    </section>
    <div id="right-box" className="ml-auto w-56 h-24 rounded-xl bg-green-200" />
    <div className="flex items-start gap-2 w-96">
      <div id="flex-child" className="basis-[120px] shrink-0 h-[56px] min-h-[56px] max-h-[56px] bg-sky-100" />
      <div className="w-20 h-14 bg-sky-200" />
    </div>
    <div className="flex gap-2">
      <div id="stretch-resize" className="self-start w-24 min-h-[60px] bg-pink-200" />
      <div id="stretch-peer" className="w-24 min-h-[100px] bg-slate-900" />
    </div>
    <div className="grid grid-cols-2 w-96 gap-2">
      <div id="outer-grid-peer" className="min-h-[200px] bg-slate-900" />
      <div className="grid grid-rows-2 gap-2">
        <div id="nested-resize-card" className="bg-pink-200" />
        <div id="nested-grid-peer" className="bg-amber-100" />
      </div>
    </div>
    <h2 id="short-heading" className="w-64 text-lg">A short heading</h2>
    <div id="badge" className="inline-flex h-7 w-24 rounded-full bg-amber-200" />
    <div id="locked-size" className="w-24 min-w-24 max-w-24 h-14 min-h-14 max-h-14 bg-slate-300" />
    <style>{'#css-locked-size { width: 96px; height: 56px; } #css-height-only-lock { height: 56px; }'}</style>
    <div id="css-locked-size" className="w-24 h-14 bg-slate-300" />
    <div id="css-height-only-lock" className="w-24 bg-slate-300" />
    <div id="max-height-box" className="w-24 max-h-20 overflow-hidden bg-slate-200 py-6" />
    <div id="content-height-box" className="w-40 h-40 bg-indigo-100 p-4"><p className="pointer-events-none text-sm leading-6">Keep visible content inside the box when shrinking height.</p></div>
    <div id="rotated-box" className="w-24 h-14 rotate-12 bg-emerald-100" />
    <span id="inline-text" className="w-32 h-16">Inline text</span>
    <div id="dynamic-size" className={dynamicClasses} />
    {[1].map(item => <div id="single-item" key={item} className="w-32 h-16 bg-blue-200">{item}</div>)}
    <img id="ratio-image" className="block w-64 h-auto rounded-md" width={400} height={200} alt="Resize sample"
      src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='400' height='200'%3E%3Crect width='400' height='200' fill='%234f46e5'/%3E%3C/svg%3E" />
    <section className="relative">
      <p id="first-color" className="w-64 py-3 text-lg text-slate-700">First label</p>
      <p id="other-color" className="absolute left-[560px] top-0 w-64 py-3 text-lg text-slate-700">Second label</p>
    </section>
  </main>;
}`;

const server = await startFidelityServer(false, root => writeFileSync(join(root, 'fixtures/1-plain-static.tsx'), original));
const browser = await chromium.launch();
try {
  const fixture = join(server.root, 'fixtures/1-plain-static.tsx');
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  await page.goto(server.url + '/editor?view=full');
  const frame = page.frameLocator('iframe[title="Actual project"]');
  const workspace = page.getByLabel('Visual editing workspace', { exact: true });
  const selected = page.getByLabel('Selected source element', { exact: true });
  const status = page.getByLabel('Draft status', { exact: true });
  const edges = () => selected.locator('[data-resize-handle]').evaluateAll(nodes =>
    nodes.map(node => node.getAttribute('data-resize-handle')).sort());
  const idle = async () => {
    await page.locator('[data-source-ready=true]').waitFor({ timeout: 90000 });
    await workspace.locator('xpath=self::*[@aria-busy="false"]').waitFor({ timeout: 90000 });
  };
  const select = async (id: string) => {
    const target = frame.locator('#' + id);
    await target.click({ position: id === 'resize-box' ? { x: 240, y: 80 } : id === 'content-height-box' ? { x: 8, y: 8 } : undefined });
    await selected.locator(`xpath=self::*[@data-sn-id="${id}"]`).waitFor();
    return target;
  };
  const waitPost = (action: string) => page.waitForResponse(response =>
    new URL(response.url()).pathname === '/api/slightnudge/' + action && response.request().method() === 'POST', { timeout: 90000 });
  const warm = async (action: string) => assert.equal((await page.request.get(server.url + '/api/slightnudge/' + action, { timeout: 120000 })).status(), 405);
  const size = (target: Locator) => target.evaluate(el => {
    const { left, right, top, width, height } = el.getBoundingClientRect();
    return { left, right, top, width, height };
  });
  type Size = Awaited<ReturnType<typeof size>>;
  const close = (a: Size, b: Size) => Math.abs(a.width - b.width) <= 1 && Math.abs(a.height - b.height) <= 1;
  async function until<T>(read: () => Promise<T>, accept: (value: T) => boolean, message: string) {
    const end = Date.now() + 12000;
    let value: T;
    do { value = await read(); if (accept(value)) return value; await delay(20); } while (Date.now() < end);
    assert.fail(`${message} ${JSON.stringify(value)}`);
  }
  const assertResizeDotsOnOutline = () => until(() => selected.evaluate(box => {
    const outline = box.querySelector<SVGPathElement>(':scope > svg > path:last-child');
    const toLocal = outline?.getScreenCTM()?.inverse();
    if (!outline || !toLocal) return [];
    return Array.from(box.querySelectorAll('[data-resize-handle] > span'), dot => {
      const { x, y, width, height } = dot.getBoundingClientRect();
      const center = new DOMPoint(x + width / 2, y + height / 2).matrixTransform(toLocal);
      return { handle: dot.parentElement?.getAttribute('data-resize-handle'), onStroke: outline.isPointInStroke(center) };
    });
  }), values => values.length > 0 && values.every(value => value.onStroke), 'Resize dots must be centered on the painted outline');
  const saveAndRestore = async (target: Locator, originalSize: Size, staged: Size, token: string) => {
    await warm('apply');
    const saving = waitPost('apply');
    await page.getByRole('button', { name: 'Save changes', exact: true }).click();
    const saved = await (await saving).json();
    assert.equal(saved.success, true, saved.error);
    assert.ok(readFileSync(fixture, 'utf8').includes(token));
    await idle();
    await until(() => size(target), value => close(value, staged), 'The preview did not match the saved dimensions');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await idle();
    await until(() => size(target), value => close(value, staged), 'Full reload did not match the draft dimensions');
    await warm('undo');
    const undoing = waitPost('undo');
    await page.keyboard.press('Control+z');
    const undone = await (await undoing).json();
    assert.equal(undone.success, true, undone.error);
    assert.deepEqual(readFileSync(fixture), Buffer.from(original));
    await idle();
    await until(() => size(target), value => close(value, originalSize), 'Undo did not restore the preview dimensions');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await idle();
    assert.deepEqual(readFileSync(fixture), Buffer.from(original));
    await until(() => size(target), value => close(value, originalSize), 'Undo did not restore the original dimensions');
  };

  await idle();
  const resizeBoxChild = frame.locator('#resize-box > p');
  await resizeBoxChild.click();
  const childLine = await resizeBoxChild.getAttribute('data-source-line');
  await selected.locator(`xpath=self::*[@data-sn-line="${childLine}"]`).waitFor();
  await page.keyboard.press('Escape');
  await selected.locator('xpath=self::*[@data-sn-id="resize-box"]').waitFor();
  await until(edges, value => JSON.stringify(value) === JSON.stringify(['e', 's', 'se']), 'Selecting the parent must request resize handles when preview metadata arrives');

  for (const [id, available, handle, dx, dy, property] of [
    ['resize-box', ['e', 's', 'se'], 'e', 36, 0, 'width'],
    ['resize-box', ['e', 's', 'se'], 's', 0, 24, 'minHeight'],
    ['resize-box', ['e', 's', 'se'], 'se', 32, 24, 'width'],
    ['right-box', ['s', 'sw', 'w'], 'w', -36, 0, 'width'],
    ['right-box', ['s', 'sw', 'w'], 'sw', -32, 24, 'width'],
    ['flex-child', ['e'], 'e', 36, 0, 'flexBasis'],
    ['ratio-image', ['e', 's', 'se'], 'se', 40, 80, 'width'],
  ] as const) {
    const target = await select(id);
    if (id === 'ratio-image') {
      const lock = page.getByRole('button', { name: 'Lock aspect ratio', exact: true });
      await lock.waitFor();
      assert.equal(await lock.getAttribute('aria-pressed'), 'true');
      assert.deepEqual(await edges(), ['e', 'se']);
      await lock.click();
      assert.equal(await lock.getAttribute('aria-pressed'), 'false');
    }
    await until(edges, actual => JSON.stringify(actual) === JSON.stringify(available), `Wrong handles on ${id}`);
    await assertResizeDotsOnOutline();
    const bounds = await selected.locator(`[data-resize-handle="${handle}"]`).boundingBox();
    assert.ok(bounds);
    const before = await size(target);
    await warm('preview');
    const x = bounds.x + bounds.width / 2, y = bounds.y + bounds.height / 2;
    await page.keyboard.down('Control');
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 4 });
    const held = await until(() => size(target), value =>
      (!dx || value.width > before.width + 15) && (!dy || value.height > before.height + 15), `${handle} did not move its advertised edge`);
    if (id === 'ratio-image') {
      assert.ok(Math.abs(held.width - before.width - dx) <= 1);
      assert.ok(Math.abs(held.height - before.height - dy) <= 1);
    }
    assert.ok(Math.abs(handle.includes('w') ? held.right - before.right : held.left - before.left) <= 1);
    assert.ok(Math.abs(held.top - before.top) <= 1);
    await assertResizeDotsOnOutline();
    const previewing = waitPost('preview');
    await page.mouse.up();
    await page.keyboard.up('Control');
    assert.deepEqual(await edges(), available, `${id} ${handle} lost resize handles immediately after pointerup`);
    const response = await previewing;
    assert.equal(response.request().postDataJSON().property, property);
    if (id === 'ratio-image') assert.equal(response.request().postDataJSON().resizePair?.property, 'height');
    const result = await response.json();
    assert.equal(result.success, true, result.error);
    await status.filter({ hasText: /Draft saved · 1 change/ }).first().waitFor({ timeout: 60000 });
    await until(edges, actual => JSON.stringify(actual) === JSON.stringify(available), `${id} ${handle} lost resize handles after edit settled`);
    assert.deepEqual(readFileSync(fixture), Buffer.from(original));
    await until(() => size(target), value => close(value, held), 'Draft dimensions differed from the held drag');
    await saveAndRestore(target, before, held, result.newValue);
    console.log(`PASS demo ${id} ${handle} ${property} drag, Save, reload, byte-exact Ctrl+Z`);
  }

  for (const id of ['inline-text', 'dynamic-size', 'single-item', 'locked-size', 'css-locked-size']) {
    await select(id);
    if (id.endsWith('locked-size')) await selected.locator('xpath=self::*[@data-resize-measured="true"]').waitFor();
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.deepEqual(await edges(), [], `${id} should have no size handles`);
  }
  await select('css-height-only-lock');
  await selected.locator('xpath=self::*[@data-resize-measured="true"]').waitFor();
  await until(edges, value => JSON.stringify(value) === JSON.stringify(['e']), 'External CSS height lock without h-* class must withhold vertical handles');

  const maxHBox = await select('max-height-box');
  await selected.locator('xpath=self::*[@data-resize-measured="true"]').waitFor();
  await until(edges, value => JSON.stringify(value) === JSON.stringify(['e', 's', 'se']), 'max-height box should expose resize handles');
  const maxHBefore = await size(maxHBox);
  const maxHHandle = await selected.locator('[data-resize-handle="s"]').boundingBox();
  assert.ok(maxHHandle);
  await page.keyboard.down('Control');
  await page.mouse.move(maxHHandle.x + maxHHandle.width / 2, maxHHandle.y + maxHHandle.height / 2);
  await page.mouse.down();
  await page.mouse.move(maxHHandle.x + maxHHandle.width / 2, maxHHandle.y + maxHHandle.height / 2 + 76, { steps: 3 });
  const maxHGrown = await until(() => size(maxHBox), box => Math.abs(box.height - 80) < 1, 'The height should stop at the authored max-height');
  const maxHPreview = waitPost('preview');
  await page.mouse.up();
  await page.keyboard.up('Control');
  const maxHResult = await (await maxHPreview).json();
  assert.equal(maxHResult.success, true, maxHResult.error);
  assert.equal(maxHResult.newValue, 'h-[80px]');
  await status.filter({ hasText: /Draft saved · 1 change/ }).first().waitFor({ timeout: 60000 });
  await saveAndRestore(maxHBox, maxHBefore, maxHGrown, maxHResult.newValue);

  const contentBox = await select('content-height-box');
  await selected.locator('xpath=self::*[@data-resize-measured="true"]').waitFor();
  await until(edges, value => JSON.stringify(value) === JSON.stringify(['e', 's', 'se']), 'content-height box should expose resize handles');
  const contentBefore = await size(contentBox);
  const contentHandle = await selected.locator('[data-resize-handle="s"]').boundingBox();
  assert.ok(contentHandle);
  await page.keyboard.down('Control');
  await page.mouse.move(contentHandle.x + contentHandle.width / 2, contentHandle.y + contentHandle.height / 2);
  await page.mouse.down();
  await page.mouse.move(contentHandle.x + contentHandle.width / 2, contentHandle.y + contentHandle.height / 2 - 140, { steps: 3 });
  await until(() => contentBox.evaluate(el => el.getBoundingClientRect().height), h => h < 150, 'content-height box should shrink down to its content floor');
  const overflowCheck = await contentBox.evaluate(el => ({ scrollHeight: el.scrollHeight, clientHeight: el.clientHeight }));
  assert.ok(overflowCheck.scrollHeight <= overflowCheck.clientHeight + 1, 'Visible text must not overflow outside the resized box');
  const contentPreview = waitPost('preview');
  await page.mouse.up();
  await page.keyboard.up('Control');
  const contentResult = await (await contentPreview).json();
  assert.equal(contentResult.success, true, contentResult.error);
  const contentAfter = await size(contentBox);
  await saveAndRestore(contentBox, contentBefore, contentAfter, contentResult.newValue);

  await select('rotated-box');
  await selected.locator('xpath=self::*[@data-resize-measured="true"]').waitFor();
  await until(edges, value => JSON.stringify(value) === JSON.stringify(['e', 's', 'se']), 'Rotated element must retain valid resize handles');
  const gridCard = await select('nested-resize-card');
  await until(edges, value => value.includes('e') && value.includes('s'), 'A stretched card should admit both independent resize directions');
  await assertResizeDotsOnOutline();
  const gridPeers = ['#outer-grid-peer', '#nested-grid-peer'].map(id => frame.locator(id));
  const gridBefore = await size(gridCard);
  const peersBefore = await Promise.all(gridPeers.map(size));
  const gridHandle = await selected.locator('[data-resize-handle="s"]').boundingBox();
  assert.ok(gridHandle);
  const gridX = gridHandle.x + gridHandle.width / 2, gridY = gridHandle.y + gridHandle.height / 2;
  await page.keyboard.down('Control');
  await page.mouse.move(gridX, gridY);
  await page.mouse.down();
  await page.mouse.move(gridX, gridY - 24, { steps: 3 });
  const shortened = await until(() => size(gridCard), box => Math.abs(box.height - gridBefore.height + 24) < 1, 'A stretched card can shorten inside its track');
  const gridPreview = waitPost('preview');
  await page.mouse.up();
  await page.keyboard.up('Control');
  const gridResult = await (await gridPreview).json();
  assert.equal(gridResult.success, true, gridResult.error);
  assert.match(gridResult.newValue, /self-start/);
  await status.filter({ hasText: /Draft saved · 1 change/ }).first().waitFor({ timeout: 60000 });
  assert.ok((await Promise.all(gridPeers.map(size))).every((peer, index) => close(peer, peersBefore[index])));
  await saveAndRestore(gridCard, gridBefore, shortened, gridResult.newValue);
  assert.ok((await Promise.all(gridPeers.map(size))).every((peer, index) => close(peer, peersBefore[index])));
  console.log('PASS stretched grid card shortens independently through Save, reload, and byte-exact Ctrl+Z');

  // Verify 1-click "Keep only this card's height" + plain-English Align / Align Self labels on stretched cards.
  await select('nested-resize-card');
  await selected.locator('xpath=self::*[@data-resize-measured="true"]').waitFor();
  await page.getByRole('button', { name: 'Layout and display', exact: true }).click();
  const stretchedNote = page.getByText('All cards in this row stretch to the same height.', { exact: true });
  const keepHeightBtn = page.getByRole('button', { name: "Keep only this card's height", exact: true });
  await stretchedNote.waitFor();
  await keepHeightBtn.waitFor();
  const alignSelfSelect = page.getByLabel('Align Self', { exact: true });
  assert.equal(await alignSelfSelect.locator('option[value="self-start"]').textContent(), 'Own height (Start)');
  assert.equal(await alignSelfSelect.locator('option[value="self-stretch"]').textContent(), 'Equal row height (Stretch)');
  const selfStartPreview = waitPost('preview');
  await keepHeightBtn.click();
  const selfStartResult = await (await selfStartPreview).json();
  assert.equal(selfStartResult.success, true, selfStartResult.error);
  assert.match(selfStartResult.newValue, /self-start/);
  await stretchedNote.waitFor({ state: 'hidden' });
  const selfStartAfter = await until(() => size(gridCard), box => box.height < gridBefore.height - 1, 'Keep only this card height should release row stretch');
  assert.ok((await Promise.all(gridPeers.map(size))).every((peer, index) => close(peer, peersBefore[index])));
  await saveAndRestore(gridCard, gridBefore, selfStartAfter, selfStartResult.newValue);
  await select('nested-resize-card');
  const cardLine = await selected.getAttribute('data-sn-line');
  await page.keyboard.press('Escape');
  await until(() => selected.getAttribute('data-sn-line'), line => line !== null && line !== cardLine, 'Escape should step up to the parent grid container');
  await page.getByRole('button', { name: 'Layout and display', exact: true }).click();
  const parentAlignSelect = page.getByLabel('Align', { exact: true });
  assert.equal(await parentAlignSelect.locator('option[value="items-start"]').textContent(), 'Own height (Start)');
  assert.equal(await parentAlignSelect.locator('option[value="items-stretch"]').textContent(), 'Equal row height (Stretch)');
  await page.getByRole('button', { name: 'Close panel', exact: true }).click();
  console.log('PASS stretched card 1-click Keep only this card height + plain-English Align/Align Self labels');

  const flexCard = await select('stretch-resize');
  const flexPeer = frame.locator('#stretch-peer');
  const cardBefore = await size(flexCard);
  const peerBefore = await size(flexPeer);
  const bottomHandle = selected.locator('[data-resize-handle="s"]');
  await bottomHandle.waitFor();
  const bottom = await bottomHandle.boundingBox();
  assert.ok(bottom);
  const x = bottom.x + bottom.width / 2, y = bottom.y + bottom.height / 2;
  await page.keyboard.down('Control');
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 24);
  const safe = await until(() => size(flexCard), box => Math.abs(box.height - 84) < 1, 'Independent flex resize must work below the shared height');
  await page.mouse.move(x, y + 100);
  const limited = await until(() => size(flexCard), box => Math.abs(box.height - peerBefore.height) < 1,
    'A fast drag should use the available space before reaching the shared height');
  assert.ok(limited.height > safe.height);
  assert.ok(close(await size(flexPeer), peerBefore));
  const flexPreview = waitPost('preview');
  await page.mouse.up();
  await page.keyboard.up('Control');
  const flexResult = await (await flexPreview).json();
  assert.equal(flexResult.success, true, flexResult.error);
  assert.equal(flexResult.newValue, 'min-h-[100px]');
  await status.filter({ hasText: /Draft saved · 1 change/ }).first().waitFor({ timeout: 60000 });
  assert.equal(await page.getByText('That size would change nearby elements.', { exact: false }).count(), 0);
  await saveAndRestore(flexCard, cardBefore, limited, flexResult.newValue);
  assert.ok(close(await size(flexPeer), peerBefore));
  console.log('PASS nested grid guard and independent flex resize through Save, reload, and byte-exact Ctrl+Z');

  for (const [id, expected] of [['short-heading', ['e']], ['badge', ['se']]] as const) {
    await select(id);
    await until(edges, value => JSON.stringify(value) === JSON.stringify(expected), `Unclear compact handles on ${id}`);
    assert.equal(await selected.locator('[data-radius-grip], [data-scrub-zone]').count(), 0);
    await assertResizeDotsOnOutline();
    const move = await selected.locator('[data-sn-move-anchor]').boundingBox();
    const box = await selected.boundingBox();
    if (move && box) {
      const gap = Math.max(box.y - move.y - move.height, move.y - box.y - box.height);
      assert.ok(gap >= 7 && gap <= 16, 'Move stays close to the selection with clearance for resize');
    }
  }

  const box = await select('resize-box');
  const initial = await size(box);
  await page.getByRole('button', { name: 'Spacing and padding', exact: true }).click();
  const padding = page.getByLabel('Padding Left (px)', { exact: true });
  await padding.fill('8');
  const spacing = waitPost('preview');
  await padding.press('Enter');
  const padded = await (await spacing).json();
  assert.equal(padded.success, true, padded.error);
  await status.filter({ hasText: /Draft saved · 1 change/ }).first().waitFor({ timeout: 60000 });
  await saveAndRestore(box, initial, await size(box), 'pl-2');
  console.log('PASS demo dots on the outline for compact controls, no handles on locked selections, and padding Save + Ctrl+Z');

  const first = await select('first-color');
  const other = frame.locator('#other-color');
  const untouched = await other.getAttribute('class');
  await page.getByRole('button', { name: 'More formatting options', exact: true }).click();
  const picker = page.getByRole('dialog', { name: 'Quick actions' }).getByLabel('Text color: Custom color', { exact: true });
  const scheduled = await picker.evaluate(input => {
    const later = window.setTimeout;
    const state = window as Window & { releaseColor?: () => void };
    try {
      window.setTimeout = ((callback: () => void, delay?: number) => {
        if (delay === 150) { state.releaseColor = callback; return -1; }
        return later(callback, delay);
      }) as typeof window.setTimeout;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '#2f7c91');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
      return Boolean(state.releaseColor);
    } finally { window.setTimeout = later; }
  });
  assert.equal(scheduled, true);
  await other.click({ modifiers: ['Shift'] });
  await selected.locator('xpath=self::*[@data-sn-id="other-color"]').waitFor();
  await page.locator('[data-sn-multi-outline="true"]').first().waitFor();
  const recoloring = waitPost('preview');
  await page.evaluate(() => {
    const state = window as Window & { releaseColor?: () => void };
    state.releaseColor?.();
    delete state.releaseColor;
  });
  const colorResponse = await recoloring;
  assert.equal(colorResponse.request().postDataJSON().elementId, 'first-color');
  const color = await colorResponse.json();
  assert.equal(color.success, true, color.error);
  await status.filter({ hasText: /Draft saved · 1 change/ }).first().waitFor();
  assert.equal(await first.evaluate(el => getComputedStyle(el).color), 'rgb(47, 124, 145)');
  assert.equal(await other.getAttribute('class'), untouched);
  const savingColor = waitPost('apply');
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  const savedColor = await (await savingColor).json();
  assert.equal(savedColor.success, true, savedColor.error);
  assert.deepEqual(readFileSync(fixture), Buffer.from(original.replace(
    'id="first-color" className="w-64 py-3 text-lg text-slate-700"',
    'id="first-color" className="w-64 py-3 text-lg text-[#2f7c91]"',
  )));
  await idle();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await idle();
  assert.equal(await first.evaluate(el => getComputedStyle(el).color), 'rgb(47, 124, 145)');
  assert.equal(await other.getAttribute('class'), untouched);
  const undoColor = waitPost('undo');
  await page.keyboard.press('Control+z');
  const restoredColor = await (await undoColor).json();
  assert.equal(restoredColor.success, true, restoredColor.error);
  assert.deepEqual(readFileSync(fixture), Buffer.from(original));
  await idle();
  console.log('PASS delayed custom color commits only to the original selection after Shift-click, full reload and exact Ctrl+Z');
} catch (error) {
  console.error(server.output().slice(-4500));
  throw error;
} finally {
  await browser.close();
  await server.close();
}
