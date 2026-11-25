import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, type Browser, type Page } from 'playwright';
import { startFidelityServer } from './helpers/fidelity-server';

const workspace = await startFidelityServer();
let browser: Browser | undefined;
try {
  browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, serviceWorkers: 'block' });
  await context.route('**/*', route => new URL(route.request().url()).origin === workspace.url ? route.continue() : route.abort());
  const open = async () => {
    const page = await context.newPage();
    try {
      await page.goto(workspace.url + '/editor?view=fit', { waitUntil: 'domcontentloaded' });
      await page.locator('[data-source-ready=true]').waitFor({ timeout: 45_000 });
      await page.locator('[aria-label="Visual editing workspace"][aria-busy=false]').waitFor();
      return page;
    } catch {
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.locator('[data-source-ready=true]').waitFor({ timeout: 45_000 });
      await page.locator('[aria-label="Visual editing workspace"][aria-busy=false]').waitFor();
      return page;
    }
  };
  const heading = (page: Page) => page.frameLocator('iframe[title="Actual project"]').locator('#target');
  const first = await open();
  for (const route of ['preview', 'apply/status', 'inspect']) {
    await first.request.get(workspace.url + '/api/slightnudge/' + route, { timeout: 120_000 });
  }
  await heading(first).click();
  const zoom = first.getByRole('combobox', { name: 'Canvas zoom', exact: true });
  for (const scale of ['3','4']) {
    await zoom.selectOption(scale);
    const handles = first.getByRole('slider', { name: /resize width/i });
    await handles.first().waitFor();
    for (const handle of await handles.all()) {
      await handle.scrollIntoViewIfNeeded();
      const bounds = await handle.boundingBox();
      assert.ok(bounds && bounds.width >= 16 && bounds.height >= 16, 'resize hit area at ' + scale);
      await handle.click({ trial: true });
    }
  }
  await zoom.selectOption('fit');
  await heading(first).click();
  const second = await open();
  const edit = async (page: Page, value: string) => {
    await heading(page).click();
    await page.getByRole('toolbar', { name: 'Selection formatting' }).getByRole('combobox', { name: 'Font size' }).selectOption(value);
    await page.getByLabel('Draft status', { exact: true }).filter({ hasText: '1 change pending' }).waitFor({ timeout: 120_000 });
  };
  const path = join(workspace.root, 'fixtures/1-plain-static.tsx');
  const original = readFileSync(path, 'utf8');
  await edit(first, 'text-4xl');
  await edit(second, 'text-3xl');
  assert.equal(readFileSync(path, 'utf8'), original);
  const apply = (page: Page) => page.waitForResponse(response => new URL(response.url()).pathname.endsWith('/apply') && response.request().method() === 'POST');
  const save = (page: Page) => page.getByRole('button', { name: 'Save changes', exact: true }).click();
  const firstWrite = apply(first);
  await save(first);
  assert.equal((await (await firstWrite).json()).success, true);
  const secondWrite = apply(second);
  await save(second);
  const conflict: { success?: boolean; code?: string; error?: string } = await (await secondWrite).json();
  assert.equal(conflict.success, false);
  assert.equal(conflict.code, 'SOURCE_CHANGED');
  await second.getByLabel('Editor notice').filter({ hasText: /source changed/i }).waitFor();
  const saved = original.replace('text-2xl', 'text-4xl');
  assert.equal(readFileSync(path, 'utf8'), saved);

  const tabs = await Promise.all([open(), open()]);
  const values = ['text-3xl', 'text-5xl'];
  await Promise.all(tabs.map((tab, index) => edit(tab, values[index])));
  const simultaneous = tabs.map(apply);
  await Promise.all(tabs.map(save));
  const responses = await Promise.all(simultaneous.map(async response => {
    const outcome: { success?: boolean; code?: string } = await (await response).json();
    return outcome;
  }));
  const winner = responses.findIndex(response => response.success === true);
  assert.notEqual(winner, -1);
  const loser = 1 - winner;
  assert.equal(responses[loser].success, false);
  assert.equal(responses[loser].code, 'SOURCE_CHANGED');
  await tabs[loser].getByLabel('Editor notice').filter({ hasText: /source changed/i }).waitFor();
  assert.equal(readFileSync(path, 'utf8'), saved.replace('text-4xl', values[winner]));
  console.log('PASS 300% and 400% handle hits, ordered stale saves and overlapping saves from two tabs');
} catch (error) {
  console.error(workspace.output().slice(-5500));
  throw error;
} finally {
  await browser?.close();
  await workspace.close();
}
