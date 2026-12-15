import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { startFidelityServer } from './helpers/fidelity-server';

const fixture = `export default function Page() {
  return <main className="min-h-screen p-24">
    <div id="row" className="flex items-start gap-4">
      <button id="first" className="h-14 w-32 shrink-0 rounded-full bg-emerald-100">Open</button>
      <button id="second" className="h-14 w-32 shrink-0 rounded-full bg-emerald-100">Open</button>
      <div id="card" className="h-24 w-40 shrink-0 rounded-lg bg-sky-100" />
      <div id="peer" className="h-24 w-40 shrink-0 rounded-lg bg-slate-100" />
    </div>
  </main>;
}`;

const server = await startFidelityServer(false, root => writeFileSync(join(root, 'fixtures/1-plain-static.tsx'), fixture), { warmup: false });
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1360, height: 880 } });
  await page.goto(`${server.url}/editor?view=full`, { waitUntil: 'commit', timeout: 120000 });
  await page.locator('[data-source-ready="true"]').waitFor({ timeout: 90000 });
  await page.getByLabel('Visual editing workspace', { exact: true }).locator('xpath=self::*[@aria-busy="false"]').waitFor();
  const frame = page.frameLocator('iframe[title="Actual project"]');
  const selection = page.getByLabel('Selected source element', { exact: true });
  await page.evaluate(() => {
    window.addEventListener('message', event => {
      if (event.origin !== location.origin || event.data?.channel !== 'slightnudge') return;
      if (event.data.type === 'edit-result' && event.data.selection?.resizeLayout) {
        const dataset = document.documentElement.dataset;
        dataset.testResizeMeasurements = String(Number(dataset.testResizeMeasurements || 0) + 1);
      }
      if (event.data.type === 'source-tree') {
        const updated = event.data.layers?.find((layer: { elementId?: string }) => layer.elementId === 'peer');
        if (updated) document.documentElement.dataset.testPeerWidth = String(updated.rect.width);
      }
    });
  });

  const handles = () => selection.locator('[data-resize-handle]:enabled').evaluateAll(nodes =>
    nodes.map(node => node.getAttribute('data-resize-handle')).sort());

  for (const [id, peerWidth, expected] of [
    ['first', 176, ['e', 's']], ['second', 192, ['e', 's']], ['first', 208, ['e', 's']], ['card', 224, ['e', 's', 'se']],
  ] as const) {
    await frame.locator('#' + id).click({ position: { x: 24, y: 18 } });
    await selection.locator(`xpath=self::*[@data-sn-id="${id}"]`).waitFor();
    await selection.locator(`xpath=self::*[@data-sn-id="${id}"][@data-resize-measured="true"]`).waitFor();
    await selection.locator('[data-resize-handle="s"]:enabled').waitFor();
    assert.deepEqual(await handles(), [...expected], `${id} displays its independent resize edges`);
    const measured = await page.locator('html').getAttribute('data-test-resize-measurements');

    // A resize event refreshes the layers list. The selected button itself does not move or resize.
    await frame.locator('#peer').evaluate((peer, width) => {
      peer.style.width = `${width}px`;
      window.dispatchEvent(new Event('resize'));
    }, peerWidth);
    await page.locator(`html[data-test-peer-width="${peerWidth}"]`).waitFor();
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.deepEqual(await handles(), [...expected], 'Refreshing sibling layout must not remove the selected resize dots');
    await page.waitForFunction(count => Number(document.documentElement.dataset.testResizeMeasurements || 0) > Number(count), measured);
    assert.deepEqual(await handles(), [...expected], 'The resize edges stay consistent after remeasurement');
  }
  console.log('PASS equivalent pills and a card retain their handles across layout updates and reselection');
} catch (error) {
  console.error(server.output().slice(-4500));
  throw error;
} finally {
  await browser.close();
  await server.close();
}
