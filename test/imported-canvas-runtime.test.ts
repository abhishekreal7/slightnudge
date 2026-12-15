import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { importedCanvasRuntime } from '../lib/slightnudge/imported-canvas-runtime';

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 720 } });
  await page.setContent(`<style>#hero{min-height:100vh;--space100vh:12px;padding-bottom:var(--space100vh)}#hero::before{content:"100vh"}body{margin:0}</style><main id="hero">Viewport-aware page</main><footer style="height:1000px">Footer</footer>`);
  await page.addScriptTag({ content: `(() => { const __name = value => value; window.setCanvasViewportHeight = (${importedCanvasRuntime.toString()})(() => {}); })();` });
  await page.waitForFunction(() => (document.styleSheets[0].cssRules[0] as CSSStyleRule).style.minHeight === '720px');
  const inspect = () => page.locator('#hero').evaluate(element => ({ padding: getComputedStyle(element).paddingBottom, height: getComputedStyle(element).minHeight, content: getComputedStyle(element, '::before').content }));
  assert.deepEqual(await inspect(), { padding: '12px', height: '720px', content: '"100vh"' });
  await page.setViewportSize({ width: 1200, height: 4000 });
  assert.deepEqual(await inspect(), { padding: '12px', height: '720px', content: '"100vh"' });
  await page.locator('#hero').evaluate(element => { (element as HTMLElement).style.minHeight = '50vh'; });
  await page.waitForFunction(() => getComputedStyle(document.querySelector('#hero')!).minHeight === '360px');
  assert.equal((await inspect()).padding, '12px');
  await page.evaluate(() => {
    const descriptor = Object.getOwnPropertyDescriptor(CSSStyleSheet.prototype, 'cssRules')!;
    const root = document.documentElement;
    root.dataset.stylesheetReads = '0';
    Object.defineProperty(CSSStyleSheet.prototype, 'cssRules', { ...descriptor, get() {
      root.dataset.stylesheetReads = String(Number(root.dataset.stylesheetReads) + 1);
      return descriptor.get!.call(this);
    } });
  });
  await page.locator('#hero').evaluate(async element => {
    for (let index = 1; index <= 12; index++) {
      (element as HTMLElement).style.transform = `translateX(${index}px)`;
      await new Promise(resolve => requestAnimationFrame(resolve));
    }
  });
  assert.equal(await page.locator('html').getAttribute('data-stylesheet-reads'), '0', 'Inline animation frames should reuse the stylesheet scan');
  await page.evaluate(() => {
    const style = document.createElement('style'); style.textContent = '#hero{padding-top:10vh}'; document.head.append(style);
    const extra = document.createElement('section'); extra.id = 'responsive-block'; extra.style.width = '20vmax'; document.body.append(extra);
  });
  await page.waitForFunction(() => getComputedStyle(document.querySelector('#hero')!).paddingTop === '72px');
  await page.waitForFunction(() => getComputedStyle(document.querySelector('#responsive-block')!).width === '240px');
  await page.setViewportSize({ width: 1400, height: 4000 });
  await page.waitForFunction(() => getComputedStyle(document.querySelector('#responsive-block')!).width === '280px');
  await page.evaluate(() => (window as Window & { setCanvasViewportHeight?(height: number): void }).setCanvasViewportHeight?.(856));
  await page.waitForFunction(() => getComputedStyle(document.querySelector('#hero')!).minHeight === '428px');
  assert.equal(await page.locator('#hero').evaluate(el => getComputedStyle(el).paddingTop), '85.6px');
  assert.equal(await page.locator('html').evaluate(el => getComputedStyle(el).height), '856px');
  await page.setViewportSize({ width: 1400, height: 5000 });
  assert.equal((await inspect()).height, '428px');
  console.log('PASS imported canvas runtime: pinned viewport units, unchanged custom-property identifiers and quoted content, stable iframe expansion and dynamically authored viewport styles.');
} finally { await browser.close(); }
