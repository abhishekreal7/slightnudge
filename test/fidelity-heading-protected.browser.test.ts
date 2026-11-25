import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, type Browser } from 'playwright';
import { startFidelityServer } from './helpers/fidelity-server';

const workspace = await startFidelityServer();
let browser: Browser | undefined;
try {
  browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, serviceWorkers: 'block' });
  await context.route('**/*', route => new URL(route.request().url()).origin === workspace.url ? route.continue() : route.abort());
  const page = await context.newPage();
  const frame = page.frameLocator('iframe[title="Actual project"]');
  const heading = frame.locator('#target');
  const paragraph = frame.locator('.sn-playground-description');
  const toolbar = page.getByRole('toolbar', { name: 'Selection formatting' });
  const fixture = join(workspace.root, 'fixtures/1-plain-static.tsx');
  const original = readFileSync(fixture, 'utf8');
  const save = page.getByRole('button', { name: 'Save changes', exact: true });
  const ready = () => page.locator('[data-source-ready=true]').waitFor({ timeout: 45_000 });
  const reload = async () => {
    await page.reload({ waitUntil: 'domcontentloaded' });
    await ready();
  };
  const pixels = async () => {
    const hideChrome = await page.addStyleTag({ content: 'body * { visibility:hidden!important } iframe[title="Actual project"] { visibility:visible!important }' });
    try {
      return await heading.screenshot({ animations: 'disabled', scale: 'css' });
    } finally {
      await hideChrome.evaluate(style => style.parentNode?.removeChild(style));
    }
  };
  const size = () => heading.evaluate(element => getComputedStyle(element).fontSize);
  const edit = async (value: string) => {
    const proposal = page.waitForResponse(response => response.request().method() === 'POST' &&
      new URL(response.url()).pathname.endsWith('/preview') && response.request().postDataJSON()?.property === 'fontSize');
    await toolbar.getByRole('combobox', { name: 'Font size' }).selectOption(value);
    assert.equal((await (await proposal).json()).success, true);
  };

  await page.goto(workspace.url + '/editor?view=full', { waitUntil: 'domcontentloaded' });
  await ready();
  for (const route of ['preview', 'inspect', 'apply/status', 'undo/status']) {
    await page.request.get(workspace.url + '/api/slightnudge/' + route, { timeout: 120_000 });
  }
  const baselinePixels = await pixels();
  const baselineSize = await size();
  await heading.click();
  await edit('text-4xl');
  await frame.locator('#target.text-4xl').waitFor();
  const draftPixels = await pixels();
  assert.notDeepEqual(draftPixels, baselinePixels);
  assert.equal(await size(), '36px');
  assert.equal(readFileSync(fixture, 'utf8'), original);

  const beforeRefusal = await paragraph.evaluate(element => [element.className, getComputedStyle(element).fontSize]);
  const inspectParagraph = page.waitForResponse(r => r.url().includes('/inspect') && r.status() === 200);
  await paragraph.click();
  await inspectParagraph;
  await edit('text-3xl');
  await page.getByLabel('Editor notice').filter({ hasText: /another rule in the project overrides font size/i }).waitFor();
  assert.deepEqual(await paragraph.evaluate(element => [element.className, getComputedStyle(element).fontSize]), beforeRefusal);
  assert.equal(readFileSync(fixture, 'utf8'), original);
  await page.getByLabel('Draft status', { exact: true }).filter({ hasText: '1 change pending' }).waitFor();

  await save.click();
  await page.getByLabel('Draft status', { exact: true }).filter({ hasText: /^Saved$/ }).waitFor();
  assert.equal(readFileSync(fixture, 'utf8'), original.replace('mt-1 text-2xl', 'mt-1 text-4xl'));
  await reload();
  await frame.locator('#target.text-4xl').waitFor();
  assert.equal(await size(), '36px');
  assert.deepEqual(await pixels(), draftPixels);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await frame.locator('#target.text-2xl').waitFor();
  await reload();
  assert.equal(readFileSync(fixture, 'utf8'), original);
  assert.equal(await size(), baselineSize);
  assert.deepEqual(await pixels(), baselinePixels);
  console.log('PASS heading draft and saved pixels, exact source Undo, and live cascade refusal preserving the earlier draft');
} catch (error) {
  console.error(workspace.output().slice(-5500));
  throw error;
} finally {
  await browser?.close();
  await workspace.close();
}
