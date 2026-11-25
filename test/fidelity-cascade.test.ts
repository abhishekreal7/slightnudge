import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { getBridgeClient } from '../lib/slightnudge/next-source-adapter';

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.addInitScript('globalThis.__name = value => value');
  const origin = 'http://127.0.0.1:46111';
  const utility = '.font-bold{font-weight:700}';
  let context = '';
  let inline = '';
  await page.route(origin + '/**', route => route.fulfill({ contentType: 'text/html', body: route.request().url().includes('/frame')
    ? `<style>.font-normal{font-weight:400}${utility}${context}</style><h1 class="font-normal project" style="${inline}" data-source-file="app/page.tsx" data-source-line="1" data-source-column="1">Heading</h1><script>${getBridgeClient()}</script>`
    : '<iframe src="/frame?__slightnudge_session=test&__slightnudge_parent=' + origin + '"></iframe>' }));
  for (const [name, rules, style, accepted] of [
    ['equal specificity', '.project{font-weight:500}', '', false],
    ['higher specificity', 'h1.project{font-weight:500}', '', false],
    ['important', '.project{font-weight:500!important}', '', false],
    ['inline', '', 'font-weight:500', false],
    ['valid', '', '', true],
    ['valid slow transition', 'h1{transition:font-weight 5s}', '', true],
  ] as const) {
    context = rules; inline = style;
    await page.goto(origin);
    const target = page.frameLocator('iframe').locator('h1');
    await target.waitFor({ state: 'visible' });
    const result = await page.evaluate(async ({ utility }) => {
      const frame = document.querySelector('iframe')!;
      const selected = await new Promise<{ path: string; line: number; column: number }>(resolve => {
        addEventListener('message', function selection(event) {
          if (event.data?.type !== 'source-selection') return;
          removeEventListener('message', selection);
          resolve(event.data.selection);
        });
        frame.contentDocument!.querySelector('h1')!.click();
      });
      return await new Promise<{ success: boolean; reason: string }>(resolve => {
        addEventListener('message', function reply(event) {
          if (event.data?.type !== 'edit-result' || event.data.requestId !== 'one') return;
          removeEventListener('message', reply);
          resolve(event.data);
        });
        frame.contentWindow!.postMessage({
          channel: 'slightnudge', session: 'test', type: 'source-edit', requestId: 'one', operation: 'preview',
          selection: selected, kind: 'style', property: 'fontWeight', utility: 'font-bold',
          value: 'font-bold project', css: utility, probeCss: utility,
        }, location.origin);
      });
    }, { utility });
    assert.equal(result.success, accepted, name);
    assert.equal(await target.getAttribute('class'), accepted ? 'font-bold project' : 'font-normal project');
    assert.equal(await target.evaluate(element => getComputedStyle(element).fontWeight), accepted ? '700' : '500');
    if (!accepted) assert.match(result.reason, /project.*overrides.*font weight/i);
  }
  console.log('PASS equal-specificity, higher-specificity, important and inline overrides refuse, valid utility accepts');
} finally { await browser.close(); }
