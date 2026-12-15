import assert from 'node:assert/strict';
import { readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, type Browser, type Page } from 'playwright';
import { startFidelityServer } from './helpers/fidelity-server';

const fixturePath = 'fixtures/1-plain-static.tsx';
const original = `'use client';
import { useState } from 'react';
import clsx, { type ClassValue } from 'clsx';
function cn(...inputs: ClassValue[]) { return clsx(inputs); }
export default function Page() {
  const [clicks, setClicks] = useState(0);
  return <main className="grid grid-cols-2 gap-8 p-12">
    <section data-testid="origin" className="space-y-4 overflow-hidden p-6">
      <p className="text-xl">Alpha</p>
      <p className="text-xl">Bravo</p>
      <button data-testid="action" className={cn("rounded bg-slate-200 px-5 py-3", clicks === 0 && "font-medium")} type="button" onClick={() => setClicks(clicks + 1)}>Move action</button>
    </section>
    <aside data-testid="destination" className="space-y-4 p-6"><p className="text-xl">Destination</p></aside>
    <output data-testid="clicks">{clicks}</output>
  </main>;
}
`;
const swapped = original.replace('>Alpha</p>\n      <p className="text-xl">Bravo<', '>Bravo</p>\n      <p className="text-xl">Alpha<');
assert.notEqual(swapped, original);
const server = await startFidelityServer(false, root => writeFileSync(join(root, fixturePath), original));
const fixture = join(server.root, fixturePath);
const editor = server.url + '/editor?view=full';
const editingFrame = (page: Page) => page.frameLocator('iframe[title="Actual project"]');
const formatting = (page: Page) => page.getByRole('toolbar', { name: 'Selection formatting' });
const toolbar = (page: Page) => page.getByRole('banner', { name: 'Editor toolbar' });
const twoChanges = (page: Page) => page.getByLabel('Draft status', { exact: true }).filter({ hasText: /2 changes/ }).first();
const idle = async (page: Page) => {
  await page.locator('[data-source-ready=true]').waitFor({ timeout: 60_000 });
  await page.locator('[aria-label="Visual editing workspace"][aria-busy=false]').waitFor({ timeout: 60_000 });
};
const waitPost = (page: Page, endpoint: string, kind?: string) => page.waitForResponse(response =>
  new URL(response.url()).pathname === '/api/slightnudge/' + endpoint
  && response.request().method() === 'POST'
  && (!kind || response.request().postDataJSON()?.kind === kind), { timeout: 90_000 });
const warmWriteRoute = async (page: Page, endpoint: string) => {
  const response = await page.request.get(server.url + '/api/slightnudge/' + endpoint, { timeout: 120_000 });
  assert.equal(response.status(), 405, `Expected POST-only ${endpoint} route to compile`);
};

let browser: Browser | undefined;
try {
  browser = await chromium.launch();
  const conflict = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  await conflict.goto(editor, { waitUntil: 'domcontentloaded' });
  await idle(conflict);
  const frame = editingFrame(conflict);
  const alpha = frame.getByText('Alpha', { exact: true });
  await alpha.click({ position: { x: 10, y: 10 } });
  // Prime each route immediately before use so Webpack cannot evict the
  // compilation during earlier browser steps and consume the client deadline.
  await warmWriteRoute(conflict, 'preview');
  const fontPreview = waitPost(conflict, 'preview', 'style');
  await formatting(conflict).getByRole('combobox', { name: 'Font size', exact: true }).selectOption('text-2xl');
  const fontResult = await (await fontPreview).json();
  assert.equal(fontResult.success, true, fontResult.error);
  await frame.locator('p.text-2xl').filter({ hasText: /^Alpha$/ }).waitFor({ timeout: 30_000 }).catch(async error => {
    console.log('Preview notice', await conflict.getByLabel('Editor notice').allTextContents());
    throw error;
  });
  await formatting(conflict).getByRole('button', { name: 'Edit text', exact: true }).click();
  const textbox = frame.getByRole('textbox', { name: 'Edit selected text' });
  await textbox.press('Control+a');
  await textbox.pressSequentially('Edited Alpha');
  await textbox.press('Enter');
  await twoChanges(conflict).waitFor({ timeout: 60_000 });
  assert.equal(readFileSync(fixture, 'utf8'), original);

  let applyRequests = 0;
  let replacementPreviews = 0;
  const watch = (request: import('playwright').Request) => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/slightnudge/preview') replacementPreviews++;
  };
  await warmWriteRoute(conflict, 'apply');
  conflict.on('request', watch);
  await conflict.route('**/api/slightnudge/apply', async route => {
    if (++applyRequests === 1) writeFileSync(fixture, swapped);
    await route.continue();
  });
  const refused = waitPost(conflict, 'apply');
  await toolbar(conflict).getByRole('button', { name: 'Save changes', exact: true }).click();
  assert.equal((await (await refused).json()).code, 'SOURCE_CHANGED');
  await conflict.getByLabel('Editor notice').filter({ hasText: /draft is preserved/i }).waitFor();
  assert.equal(applyRequests, 1);
  assert.equal(replacementPreviews, 0, 'A stale Save must not preview a replacement against the old coordinates');
  assert.equal(readFileSync(fixture, 'utf8'), swapped, 'The external order and both original labels must survive');
  await twoChanges(conflict).waitFor();
  await conflict.context().close();
  writeFileSync(fixture, original);
  console.log('PASS wrong-target Save preserves both draft changes and the external sibling order');

  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  await page.goto(editor, { waitUntil: 'domcontentloaded' });
  await idle(page);
  const canvas = editingFrame(page);
  const action = canvas.getByTestId('action');
  const destination = canvas.getByTestId('destination');
  const originalLine = await action.getAttribute('data-source-line');
  const originalRevision = await action.getAttribute('data-slightnudge-revision');
  assert.match(originalRevision || '', /^[a-f0-9]{64}$/);
  await action.click({ position: { x: 10, y: 12 } });
  await formatting(page).getByRole('button', { name: 'More formatting options', exact: true }).click();
  await page.getByRole('button', { name: 'Move to…', exact: true }).click();
  await page.getByLabel('Choose move destination').waitFor();
  await canvas.locator('html[data-slightnudge-destination]').waitFor({ state: 'attached' });
  await warmWriteRoute(page, 'preview');
  const [moved] = await Promise.all([
    waitPost(page, 'preview', 'reparent'),
    destination.click({ position: { x: 24, y: 64 } }),
  ]);
  const reparent = await moved.json();
  assert.equal(reparent.success, true, reparent.error);
  await destination.getByTestId('action').waitFor();
  await idle(page);
  assert.equal(await action.getAttribute('data-slightnudge-revision'), originalRevision);

  const handle = canvas.getByRole('button', { name: 'Move element', exact: true });
  await handle.waitFor();
  const iframe = page.locator('iframe[title="Actual project"]');
  const viewportWidth = await iframe.evaluate(frame => frame.clientWidth);
  await toolbar(page).getByRole('combobox', { name: 'Canvas zoom', exact: true }).selectOption('0.75');
  const scale = await iframe.evaluate(frame => frame.getBoundingClientRect().width / frame.clientWidth);
  assert.equal(scale, 0.75);
  assert.equal(await iframe.evaluate(frame => frame.clientWidth), viewportWidth);
  // Alt switches to Free Move. Control disables snapping and gives 1px precision.
  const bounds = await handle.boundingBox();
  assert.ok(bounds);
  const x = bounds.x + bounds.width / 2, y = bounds.y + bounds.height / 2;
  const translated = waitPost(page, 'preview', 'move');
  await page.keyboard.down('Alt');
  await page.keyboard.down('Control');
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 35, y, { steps: 5 });
  await page.mouse.up();
  await page.keyboard.up('Control');
  await page.keyboard.up('Alt');
  const translation = await (await translated).json();
  assert.equal(translation.success, true, translation.error);
  assert.match(translation.newClassName, /translate-x-\[47px\]/);
  assert.doesNotMatch(translation.newClassName, /translate-y-/);
  await canvas.locator('[data-testid="action"].translate-x-\\[47px\\]').waitFor();
  assert.match(await action.getAttribute('class') || '', /font-medium/, 'The active conditional class must survive the preview');
  await twoChanges(page).waitFor();
  assert.equal(readFileSync(fixture, 'utf8'), original);

  // Refreshing the preview iframe reloads the surface while preserving and replaying in-memory drafts.
  const refreshBtn = toolbar(page).getByRole('button', { name: 'Refresh preview', exact: true });
  await refreshBtn.click();
  await idle(page);
  await destination.getByTestId('action').waitFor();
  await canvas.locator('[data-testid="action"].translate-x-\\[47px\\]').waitFor();
  await twoChanges(page).waitFor();
  assert.equal(readFileSync(fixture, 'utf8'), original);
  console.log('PASS Refresh preview preserves and replays active in-memory draft changes');

  const draftAppearance = await action.evaluate(element => ({
    translate: getComputedStyle(element).translate,
    parent: element.parentElement?.getAttribute('data-testid'),
  }));
  await warmWriteRoute(page, 'apply');
  const applied = waitPost(page, 'apply');
  await toolbar(page).getByRole('button', { name: 'Save changes', exact: true }).click();
  const receipt = await (await applied).json();
  assert.equal(receipt.success, true, receipt.error);
  await page.getByLabel('Editor notice').filter({ hasText: /^Changes saved$/ }).waitFor({ timeout: 60_000 });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await idle(page);
  await destination.getByTestId('action').waitFor();
  assert.notEqual(await action.getAttribute('data-source-line'), originalLine);
  assert.notEqual(await action.getAttribute('data-slightnudge-revision'), originalRevision);
  assert.deepEqual(await action.evaluate(element => ({
    translate: getComputedStyle(element).translate,
    parent: element.parentElement?.getAttribute('data-testid'),
  })), draftAppearance);
  assert.match(readFileSync(fixture, 'utf8'), /onClick=\{\(\) => setClicks\(clicks \+ 1\)\}/);
  assert.match(readFileSync(fixture, 'utf8'), /clicks === 0 && "font-medium"/);

  const actual = await browser.newPage();
  // This route mounts the same source without the legacy fixture inspector,
  // which intentionally intercepts project clicks for selection.
  await actual.goto(server.url + '/studio/preview/fixture-1');
  const savedAction = actual.getByTestId('destination').getByTestId('action');
  assert.match(await savedAction.getAttribute('class') || '', /font-medium/);
  await savedAction.click();
  await actual.getByTestId('clicks').filter({ hasText: '1' }).waitFor();
  assert.doesNotMatch(await savedAction.getAttribute('class') || '', /font-medium/);
  await actual.context().close();
  await page.bringToFront();

  await warmWriteRoute(page, 'undo');
  const undo = waitPost(page, 'undo');
  await page.keyboard.press('Control+z');
  assert.equal((await (await undo).json()).success, true);
  await idle(page);
  assert.equal(readFileSync(fixture, 'utf8'), original);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await idle(page);
  await canvas.getByTestId('origin').getByTestId('action').waitFor();
  assert.equal(await action.getAttribute('data-source-line'), originalLine);
  assert.equal(await action.getAttribute('data-slightnudge-revision'), originalRevision);
  assert.equal(await action.evaluate(element => getComputedStyle(element).translate), 'none');
  console.log('PASS 75% Full view zoom, 47px Free Move, click binding, full reload, and exact keyboard Undo');

  // When Free Move is ON on an outer container, a clean tap without drag must still select inside children instead of trapping clicks.
  const originBox = canvas.getByTestId('origin');
  const originLine = await originBox.getAttribute('data-source-line');
  await originBox.click({ position: { x: 8, y: 8 } });
  const overlay = page.locator('[data-sn-selection-box="true"]');
  await overlay.waitFor();
  assert.equal(await overlay.getAttribute('data-sn-line'), originLine);
  const freeMoveBtn = toolbar(page).getByRole('button', { name: 'Free Move', exact: true });
  if ((await freeMoveBtn.getAttribute('aria-pressed')) !== 'true') {
    await freeMoveBtn.click();
  }
  await page.locator('[data-sn-selection-box="true"][data-free-move="true"]').waitFor();
  await formatting(page).getByRole('button', { name: 'More formatting options', exact: true }).waitFor();
  const actionBounds = await action.boundingBox();
  assert.ok(actionBounds);
  await page.mouse.click(actionBounds.x + actionBounds.width / 2, actionBounds.y + actionBounds.height / 2);
  await page.waitForFunction(expectedLine => {
    const el = document.querySelector('[data-sn-selection-box="true"]');
    return el?.getAttribute('data-sn-line') === expectedLine;
  }, originalLine, { timeout: 5000 });
  await page.keyboard.press('Escape');
  await page.waitForFunction(expectedLine => {
    const el = document.querySelector('[data-sn-selection-box="true"]');
    return el?.getAttribute('data-sn-line') === expectedLine;
  }, originLine, { timeout: 5000 });
  // Dragging a selected paragraph/typography element in Free Move must move it without being hijacked by textSizeCenterZone.
  const alphaParagraph = canvas.getByText('Alpha', { exact: true });
  const alphaStartBounds = await alphaParagraph.boundingBox();
  assert.ok(alphaStartBounds);
  await page.mouse.click(alphaStartBounds.x + 8, alphaStartBounds.y + 8);
  const alphaLine = await alphaParagraph.getAttribute('data-source-line');
  await page.waitForFunction(expectedLine => {
    const el = document.querySelector('[data-sn-selection-box="true"]');
    return el?.getAttribute('data-sn-line') === expectedLine && el?.getAttribute('data-free-move') === 'true';
  }, alphaLine, { timeout: 5000 });
  await formatting(page).getByRole('button', { name: 'Edit text', exact: true }).waitFor();
  const alphaBox = await page.locator('[data-sn-selection-box="true"]').boundingBox();
  assert.ok(alphaBox);
  const alphaMove = waitPost(page, 'preview', 'move');
  await page.mouse.move(alphaBox.x + alphaBox.width / 2, alphaBox.y + alphaBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(alphaBox.x + alphaBox.width / 2 + 24, alphaBox.y + alphaBox.height / 2, { steps: 5 });
  await page.mouse.up();
  const alphaMoved = await (await alphaMove).json();
  assert.equal(alphaMoved.success, true, alphaMoved.error);
  assert.match(alphaMoved.newClassName, /translate-x-\[\d+px\]/);
  console.log('PASS Free Move offers formatting, taps through cleanly, and drags text elements without scrub hijack');

  await idle(page);
  await canvas.getByText('Bravo', { exact: true }).click({ position: { x: 10, y: 10 }, modifiers: ['Shift'] });
  const batchFormatting = page.getByRole('toolbar', { name: 'Multi-selection batch controls' });
  await batchFormatting.getByText('2 selected', { exact: true }).waitFor();
  assert.ok(await batchFormatting.getByRole('button', { name: 'Colors', exact: true }).isEnabled());
  await alphaParagraph.click({ position: { x: 10, y: 10 } });
  await batchFormatting.waitFor({ state: 'hidden' });
  assert.equal(await freeMoveBtn.getAttribute('aria-pressed'), 'true');
  const wrapBtn = formatting(page).getByRole('button', { name: 'Wrap long words', exact: true });
  await wrapBtn.waitFor();
  assert.equal(await wrapBtn.getAttribute('aria-pressed'), 'false');
  await formatting(page).getByRole('button', { name: 'Edit text', exact: true }).click();
  const alphaBoxEdit = canvas.getByRole('textbox', { name: 'Edit selected text' });
  await alphaBoxEdit.waitFor();
  await alphaBoxEdit.press('Control+a');
  await alphaBoxEdit.pressSequentially('a'.repeat(140));
  const overflowPill = formatting(page).getByRole('button', { name: 'Text overflows box · Wrap long words', exact: true });
  await overflowPill.waitFor();
  assert.equal(await originBox.evaluate(el => el.scrollLeft), 0, 'overflow-hidden ancestor must keep scrollLeft=0 during overflowing inline edit');
  const textCommit = waitPost(page, 'preview', 'text');
  await alphaBoxEdit.press('Enter');
  assert.equal((await (await textCommit).json()).success, true);
  await overflowPill.waitFor();
  const wrapPreview = waitPost(page, 'preview', 'style');
  await overflowPill.click();
  const wrapResult = await (await wrapPreview).json();
  assert.equal(wrapResult.success, true, wrapResult.error);
  assert.match(wrapResult.newClassName, /\bbreak-words\b/);
  await overflowPill.waitFor({ state: 'hidden' });
  assert.equal(await wrapBtn.getAttribute('aria-pressed'), 'true');
  const wrappedMetrics = await canvas.locator('p.break-words').evaluate(el => ({ sw: el.scrollWidth, cw: el.clientWidth }));
  assert.ok(wrappedMetrics.sw <= wrappedMetrics.cw + 2, `Expected break-words to stop horizontal overflow, got ${JSON.stringify(wrappedMetrics)}`);
  console.log('PASS Floating Wrap toggle and 1-click overflow pill detect unspaced overflow and wrap it with break-words');

  assert.match(wrapResult.id, /^[0-9a-f-]{36}$/i);
  unlinkSync(join(server.root, '.slightnudge', 'pending', `${wrapResult.id}.json`));
  const draftAlert = page.getByRole('alert', { name: 'Draft unavailable' });
  const missingSave = waitPost(page, 'apply');
  await toolbar(page).getByRole('button', { name: 'Save changes', exact: true }).click();
  assert.equal((await (await missingSave).json()).code, 'PREVIEW_EXPIRED');
  await draftAlert.waitFor();
  assert.ok(await toolbar(page).getByRole('button', { name: 'Save changes', exact: true }).isDisabled());
  assert.equal(readFileSync(fixture, 'utf8'), original);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await idle(page);
  await draftAlert.waitFor();
  assert.match(await draftAlert.innerText(), /Use Undo/);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await twoChanges(page).waitFor();
  await draftAlert.waitFor({ state: 'hidden' });
  await canvas.getByText('a'.repeat(140), { exact: true }).waitFor();
  assert.equal(await canvas.locator('p.break-words').count(), 0);
  assert.ok(await toolbar(page).getByRole('button', { name: 'Save changes', exact: true }).isEnabled());
  assert.equal(readFileSync(fixture, 'utf8'), original, 'Undo restores an earlier draft without writing source');
  console.log('PASS Missing draft is identified during Save and reload, and Undo restores the earlier available revision');
} catch (error) {
  console.error(server.output().slice(-6500));
  throw error;
} finally {
  await browser?.close();
  await server.close();
}
