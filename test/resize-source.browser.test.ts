import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { startFidelityServer } from './helpers/fidelity-server';

const original = `export default function Page() {
 return <main className="p-8">
<section id="resize-box" className="w-[18rem] min-h-[6rem] rounded-xl bg-green-100">
<p id="resize-text" className="max-w-[12rem]">Text wraps inside this box as the available space changes.</p>
</section>
</main>;
}`;
const server = await startFidelityServer(false, root => writeFileSync(join(root, 'fixtures/1-plain-static.tsx'), original));
const browser = await chromium.launch();
try {
  const fixture = join(server.root, 'fixtures/1-plain-static.tsx');


  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  await page.goto(server.url + '/editor?view=full');
  await page.locator('[data-source-ready=true]').waitFor();
  await page.request.get(server.url + '/api/slightnudge/preview', { timeout: 120000 });
  const frame = page.frameLocator('iframe[title="Actual project"]');
  const box = frame.locator('#resize-box');
  await frame.locator('#resize-box').waitFor({ timeout: 90000 });
  await box.click({ position: { x: 240, y: 84 } });
  const selected = page.getByLabel('Selected source element', { exact: true });
  await selected.waitFor();
  assert.equal(await selected.locator('[data-resize-handle="n"]').count(), 0);
  await selected.getByLabel('Adjust corner radius').waitFor();
  for (const [direction, x, y, property] of [['e', 36, 0, 'width'], ['s', 0, 24, 'minHeight']] as const) {
    const grip = selected.locator('[data-resize-handle="' + direction + '"]');
    const bounds = await grip.boundingBox();
    assert.ok(bounds);
    const cx = bounds.x + bounds.width / 2, cy = bounds.y + bounds.height / 2;
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx + x, cy + y, { steps: 4 });
    const response = page.waitForResponse(r => r.url().endsWith('/preview') && r.request().postDataJSON()?.property === property);
    await page.mouse.up();
    const result = await (await response).json();
    assert.equal(result.success, true, JSON.stringify(result));
    await page.getByLabel('Draft status', { exact: true }).filter({ hasText: /pending/ }).waitFor();
    assert.equal(readFileSync(fixture, 'utf8'), original);
    await page.getByRole('button', { name: 'Save changes', exact: true }).click();
    await page.getByLabel('Draft status', { exact: true }).filter({ hasText: /^Saved$/ }).waitFor();
    assert.ok(readFileSync(fixture, 'utf8').includes(result.newValue));
    const rendered = await box.evaluate((el, p) => parseFloat(getComputedStyle(el)[p]), property);
    assert.ok(rendered > (property === 'width' ? 288 : 96));
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('[aria-label="Visual editing workspace"]')?.getAttribute('aria-busy') === 'false');
    assert.equal(readFileSync(fixture, 'utf8'), original);
    await box.click({ position: { x: 240, y: 84 } });
  }
  // One-sided padding uses the same review and save workflow as a size change.
  const modes = page.getByRole('combobox', { name: 'Resize handles', exact: true });
  if (!await modes.isVisible()) await page.getByRole('button', { name: 'Layout and display', exact: true }).click();
  await modes.selectOption('padding');
  const paddingHandle = selected.getByRole('button', { name: 'Adjust paddingLeft', exact: true });
  await paddingHandle.focus();
  const spacingResponse = page.waitForResponse(r => r.url().endsWith('/preview') && r.request().postDataJSON()?.property === 'paddingLeft');
  await paddingHandle.press('ArrowRight');
  const spacing = await (await spacingResponse).json();
  assert.equal(spacing.success, true, JSON.stringify(spacing));
  await page.getByLabel('Draft status', { exact: true }).filter({ hasText: /pending/ }).waitFor();
  assert.equal(readFileSync(fixture, 'utf8'), original);
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await page.getByLabel('Draft status', { exact: true }).filter({ hasText: /^Saved$/ }).waitFor();
  assert.ok(readFileSync(fixture, 'utf8').includes(spacing.newValue));
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('[aria-label="Visual editing workspace"]')?.getAttribute('aria-busy') === 'false');
  assert.equal(readFileSync(fixture, 'utf8'), original);
  await box.click({ position: { x: 240, y: 84 } });
  await modes.selectOption('size');
  await frame.locator('#resize-text').click();
  await page.locator('[data-source-key$="#resize-text"] [data-selection-variant=text] [data-resize-handle=e]').waitFor();
  assert.equal(await selected.locator('[data-resize-handle=s]').count(), 0);
  console.log('PASS canvas width/min-height drags, source Save and byte-exact Undo, text reflow handles and radius control');
} catch (error) {
  console.error(server.output().slice(-3500));
  throw error;
} finally {
  await browser.close();
  await server.close();
}
