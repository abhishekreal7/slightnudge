import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { startFidelityServer } from './helpers/fidelity-server';

const pageSource = `export default function Page() {
  return <main style={{textAlign:'center',padding:'100px 24px'}}>
    <div id="headline" style={{font:'700 72px/1.1 Arial'}}>
      AI Email<br/>Automation<br/><span id="accent" style={{color:'#cf4d27'}}>For Real Estate Pros</span>
    </div>
    <p style={{margin:'48px auto',fontSize:18,maxWidth:700}}>Stress-free lead management for real estate teams.</p>
    <p id="inline-transform" className="translate-x-[8px]" style={{translate:'4px'}}>Combined translation</p>
    <p id="utility-transform" className="rotate-2">Authored rotation</p>
  </main>;
}`;
const server = await startFidelityServer(false, root => writeFileSync(join(root, 'fixtures/1-plain-static.tsx'), pageSource), { warmup: false });
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  await page.goto(server.url + '/editor?view=full', { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.locator('[data-source-ready="true"]').waitFor({ timeout: 90000 });
  const iframe = page.locator('iframe[title="Actual project"]');
  const headline = iframe.contentFrame().locator('#headline');
  const accent = headline.locator('#accent');
  const toolbar = page.getByRole('toolbar', { name: 'Selection formatting' });
  await accent.click({ position: { x: 20, y: 30 } });
  await toolbar.getByRole('button', { name: 'Edit text', exact: true }).waitFor();
  const screenText = async () => {
    const lines = await headline.evaluate(element => {
      const range = document.createRange();
      return Array.from(element.childNodes).flatMap(node => {
        if (node.nodeType !== Node.TEXT_NODE || !node.textContent?.trim()) return [];
        range.selectNodeContents(node);
        return [...range.getClientRects()].map(({ x, y, width, height }) => ({ x, y, width, height }));
      });
    });
    const frame = await iframe.boundingBox();
    assert.ok(frame);
    const scale = await iframe.evaluate((element: HTMLIFrameElement) => ({ x: element.getBoundingClientRect().width / element.offsetWidth,
      y: element.getBoundingClientRect().height / element.offsetHeight }));
    return lines.map(line => ({ x: frame.x + line.x * scale.x, y: frame.y + line.y * scale.y,
      width: line.width * scale.x, height: line.height * scale.y }));
  };
  const overlaps = (a: { x: number; y: number; width: number; height: number }, b: typeof a) =>
    Math.min(a.x + a.width, b.x + b.width) > Math.max(a.x, b.x) + .5 &&
    Math.min(a.y + a.height, b.y + b.height) > Math.max(a.y, b.y) + .5;
  const verifyPlacement = async (description: string) => {
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const lines = await screenText();
    const bar = await toolbar.boundingBox();
    assert.ok(bar && lines.length >= 2);
    assert.ok(lines.every(line => !overlaps(bar, line)), `${description}: toolbar obscures headline text ${JSON.stringify({ bar, lines })}`);
  };
  await verifyPlacement('Selected inline text');
  await page.setViewportSize({ width: 920, height: 900 });
  await verifyPlacement('Selected inline text at a narrower editor width');
  await toolbar.getByRole('button', { name: 'Edit text', exact: true }).click();
  await iframe.contentFrame().getByRole('textbox', { name: 'Edit selected text', exact: true }).waitFor();
  await verifyPlacement('Inline text editing');
  console.log('PASS the floating toolbar clears the headline while selecting and editing its inline span');

  const canvas = iframe.contentFrame();
  await canvas.getByRole('textbox', { name: 'Edit selected text', exact: true }).press('Escape');
  for (const id of ['inline-transform', 'utility-transform']) {
    const target = canvas.locator('#' + id);
    const before = await target.getAttribute(id === 'inline-transform' ? 'style' : 'class');
    const line = await target.getAttribute('data-source-line');
    assert.match(line || '', /^\d+$/);
    const selection = page.locator(`[data-sn-selection-box="true"][data-sn-line="${line}"]`);
    const interruption = page.getByRole('heading', { name: 'Visual Editor Interrupted' });
    await target.click();
    await selection.or(interruption).first().waitFor();
    assert.equal(await interruption.count(), 0, `${id} must not crash the editor when selected`);
    await selection.getByRole('button', { name: 'Move element', exact: true }).click({ modifiers: ['Alt'] });
    await page.getByLabel('Editor notice').filter({ hasText: 'transform that Move cannot merge safely' }).waitFor();
    await toolbar.getByRole('button', { name: 'Edit text', exact: true }).click();
    const textbox = canvas.getByRole('textbox', { name: 'Edit selected text', exact: true });
    await textbox.waitFor();
    await textbox.press('Escape');
    assert.equal(await target.getAttribute(id === 'inline-transform' ? 'style' : 'class'), before);
  }
  assert.equal(readFileSync(join(server.root, 'fixtures/1-plain-static.tsx'), 'utf8'), pageSource);
  console.log('PASS elements with authored transforms stay selectable and editable');
} finally {
  await browser.close();
  await server.close();
}
