import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, type Page, type Request } from 'playwright';
import { startFidelityServer } from './helpers/fidelity-server';

const fixture = 'fixtures/1-plain-static.tsx';
const source = `export default function Page() {
  return <main className="space-y-16 p-24">
    <p id="first" className="text-xl">First copy</p>
    <p id="second" className="text-xl">Second copy</p>
    <p id="third" className="text-xl">Third copy</p>
  </main>;
}`;
const server = await startFidelityServer(false, root => writeFileSync(join(root, fixture), source), { warmup: false });
const browser = await chromium.launch();
let release!: () => void;
const hold = new Promise<void>(resolve => { release = resolve; });
const earlierFormatting = Promise.withResolvers<void>();
const laterText = Promise.withResolvers<void>();
const formattingWhileTyping = Promise.withResolvers<void>();
const reloadDraft = Promise.withResolvers<void>();
let activePage: Page | undefined;
try {
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  activePage = page;
  await page.goto(`${server.url}/editor?view=full`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.locator('[data-source-ready="true"]').waitFor({ timeout: 90000 });
  const frame = page.frameLocator('iframe[title="Actual project"]');
  const first = frame.locator('#first');
  const second = frame.locator('#second');
  const editText = page.getByRole('toolbar', { name: 'Selection formatting' }).getByRole('button', { name: 'Edit text', exact: true });
  const textbox = frame.getByRole('textbox', { name: 'Edit selected text' });
  const status = page.getByLabel('Draft status', { exact: true }).first();
  const secondLine = await second.getAttribute('data-source-line');
  const selectSecond = page.locator(`[data-sn-selection-box="true"][data-sn-line="${secondLine}"]`);
  assert.equal((await page.request.get(`${server.url}/api/slightnudge/preview`, { timeout: 90000 })).status(), 405);

  const requests: Array<{ kind: string; parentPreviewId?: string }> = [];
  await page.route('**/api/slightnudge/preview', async route => {
    if (route.request().method() === 'POST') {
      const payload = route.request().postDataJSON();
      requests.push(payload);
      if (payload.kind === 'text' && payload.value === 'First updated') await hold;
      if (payload.kind === 'text-span') {
        await (requests.filter(request => request.kind === 'text-span').length === 1
          ? earlierFormatting.promise : formattingWhileTyping.promise);
      }
      if (payload.kind === 'text' && payload.value === 'Second stays visible') await laterText.promise;
    }
    await route.continue();
  });
  await first.click();
  await editText.click();
  await textbox.fill('First updated');
  const started = page.waitForRequest(request => request.method() === 'POST' && request.url().endsWith('/preview') && request.postDataJSON()?.kind === 'text');
  await textbox.press('Enter');
  await started;
  await status.filter({ hasText: 'Updating draft' }).waitFor();
  await second.click();
  await selectSecond.waitFor({ timeout: 4000 });
  const font = page.getByRole('toolbar', { name: 'Selection formatting' }).getByRole('combobox', { name: 'Font size', exact: true });
  await font.selectOption('text-2xl');
  const nativeMove = frame.locator('[data-sn-desktop-control="move"]:visible');
  const move = await nativeMove.isVisible() ? nativeMove : selectSecond.getByRole('button', { name: 'Move element' });
  await move.press('ArrowDown');
  assert.equal(requests.length, 1, 'A second same-file edit must wait for the first draft revision');
  release();
  await status.filter({ hasText: '3 changes' }).waitFor({ timeout: 90000 });
  await frame.locator('#second.text-2xl').waitFor();
  assert.equal(await first.textContent(), 'First updated');
  assert.deepEqual(requests.map(request => request.kind), ['text', 'style', 'nudge']);
  assert.ok(requests[1].parentPreviewId, 'The style edit must extend the first verified revision');
  assert.ok(requests[2].parentPreviewId && requests[2].parentPreviewId !== requests[1].parentPreviewId,
    'The keyboard layout edit must extend the verified style revision');

  await first.click();
  await editText.click();
  await textbox.evaluate(element => {
    const node = element.firstChild!;
    const range = document.createRange();
    range.setStart(node, 0);
    range.setEnd(node, 'First'.length);
    window.getSelection()?.removeAllRanges();
    window.getSelection()?.addRange(range);
  });
  await page.locator('[data-sn-selection-chip="true"]').filter({ hasText: 'First' }).waitFor();
  const isEdit = (kind: string, value?: string) => (request: Request) => request.method() === 'POST' &&
    request.url().endsWith('/preview') && request.postDataJSON()?.kind === kind && (value === undefined || request.postDataJSON()?.value === value);
  await Promise.all([
    page.waitForRequest(isEdit('text-span')),
    page.getByRole('toolbar', { name: 'Selection formatting' }).getByRole('button', { name: 'Toggle bold' }).click(),
  ]);
  await second.click();
  await editText.click();
  await textbox.fill('Second stays visible');
  await textbox.press('Enter');
  assert.equal(await second.textContent(), 'Second stays visible');
  const laterRequest = page.waitForRequest(isEdit('text', 'Second stays visible'), { timeout: 60000 });
  earlierFormatting.resolve();
  await laterRequest;
  assert.equal(await second.textContent(), 'Second stays visible', 'A formatting draft cannot roll newer wording back on the canvas');
  laterText.resolve();
  await status.filter({ hasText: '5 changes' }).waitFor({ timeout: 90000 });
  assert.equal(await second.textContent(), 'Second stays visible');
  assert.equal(await first.locator('span.font-bold').textContent(), 'First');
  assert.equal(readFileSync(join(server.root, fixture), 'utf8'), source);

  await second.click();
  await editText.click();
  await textbox.evaluate(element => {
    const range = document.createRange();
    range.setStart(element.firstChild!, 0);
    range.setEnd(element.firstChild!, 'Second'.length);
    window.getSelection()?.removeAllRanges();
    window.getSelection()?.addRange(range);
  });
  await page.locator('[data-sn-selection-chip="true"]').filter({ hasText: 'Second' }).waitFor();
  await Promise.all([
    page.waitForRequest(isEdit('text-span')),
    page.getByRole('toolbar', { name: 'Selection formatting' }).getByRole('button', { name: 'Toggle bold' }).click(),
  ]);
  const third = frame.locator('#third');
  await third.click();
  await page.locator('[data-sn-selection-box="true"][data-sn-id="third"]').waitFor();
  await editText.click();
  await textbox.fill('Keep typing during verification');
  formattingWhileTyping.resolve();
  await second.locator('span.font-bold').waitFor({ timeout: 90000 });
  await status.filter({ hasText: 'Editing text' }).waitFor({ timeout: 90000 });
  assert.equal(await second.locator('span.font-bold').textContent(), 'Second');
  assert.equal(await textbox.textContent(), 'Keep typing during verification');
  assert.equal(await textbox.evaluate(element => element.ownerDocument.activeElement === element), true);
  await textbox.press('Enter');
  await status.filter({ hasText: '7 changes' }).waitFor({ timeout: 90000 });
  await page.route('**/api/slightnudge/draft-view', async route => {
    await reloadDraft.promise;
    await route.continue();
  });
  const draftRead = page.waitForRequest(request => request.method() === 'POST' && request.url().endsWith('/draft-view'), { timeout: 90000 });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await draftRead;
  const preview = page.locator('iframe[title="Actual project"]');
  assert.equal(await preview.isVisible(), false, 'Do not expose the previous source while waiting for a saved draft on reload');
  reloadDraft.resolve();
  await preview.waitFor();
  await status.filter({ hasText: '7 changes' }).waitFor({ timeout: 90000 });
  assert.equal(await second.textContent(), 'Second stays visible');
  assert.equal(await third.textContent(), 'Keep typing during verification');
  for (const operation of ['apply', 'undo']) {
    assert.equal((await page.request.get(`${server.url}/api/slightnudge/${operation}`, { timeout: 90000 })).status(), 405);
  }
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await page.getByLabel('Editor notice').filter({ hasText: /^Changes saved$/ }).waitFor({ timeout: 90000 });
  const savedSource = readFileSync(join(server.root, fixture), 'utf8');
  assert.match(savedSource, /<span className="font-bold">Second<\/span> stays visible/);
  assert.match(savedSource, /Keep typing during verification/);
  await page.keyboard.press('Control+z');
  await page.getByLabel('Editor notice').filter({ hasText: /^Undid / }).waitFor({ timeout: 90000 });
  assert.equal(readFileSync(join(server.root, fixture), 'utf8'), source);
  console.log('PASS active and submitted text survive draft verification, reload, Save and Undo');
} catch (error) {
  console.error('Editor notices', await activePage?.getByLabel('Editor notice').allTextContents().catch(() => []));
  console.error('Draft status', await activePage?.getByLabel('Draft status').allTextContents().catch(() => []));
  console.error('Preview frames', activePage?.frames().map(frame => frame.url()));
  console.error('Source contains the latest edit:', readFileSync(join(server.root, fixture), 'utf8').includes('Keep typing during verification'));
  console.error(server.output().slice(-5000));
  throw error;
} finally {
  release();
  earlierFormatting.resolve();
  laterText.resolve();
  formattingWhileTyping.resolve();
  reloadDraft.resolve();
  await browser.close();
  await server.close();
}
