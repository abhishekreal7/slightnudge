import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { getBridgeClient } from '../lib/slightnudge/next-source-adapter';
import { getSourceCanvasBridge } from '../lib/slightnudge/source-canvas-bridge';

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
    ['project rule that also matches a same-document probe', '*{font-weight:500!important}', '', false],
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
  const draft = await browser.newPage();
  let saved = false;
  let batchOverride = '';
  const anchor = { path: 'app/page.tsx', line: 1, column: 1 };
  const scopedPadding = '@layer utilities{.p-8:where([data-source-line="1"]){padding:32px}}';
  await draft.route(origin + '/**', route => route.fulfill({ contentType: 'text/html', body: route.request().url().includes('/frame')
    ? `<style>@layer utilities{${saved ? '.p-8{padding:32px}' : ''}.project{padding-right:2px}.project:hover{font-weight:500!important}}${batchOverride}</style><div class="project${saved ? ' p-8' : ''}" data-source-file="app/page.tsx" data-source-line="1" data-source-column="1">Card</div><script>${getSourceCanvasBridge(true)}</script>`
    : `<script>window.messages=[];addEventListener("message",e=>messages.push(e.data))</script><iframe src="/frame?__slightnudge_session=test&__slightnudge_parent=${origin}"></iframe>` }));
  const target = draft.frameLocator('iframe').locator('.project');
  let sequence = 0;
  const command = async (operation: string, extra: Record<string, unknown> = {}) => {
    const requestId = 'parity-' + ++sequence;
    await draft.evaluate(message => document.querySelector('iframe')!.contentWindow!.postMessage(message, window.location.origin), {
      channel: 'slightnudge', session: 'test', type: 'source-edit', requestId, operation, selection: anchor, ...extra,
    });
    await draft.waitForFunction(id => (window as any).messages.some((message: any) => message.requestId === id), requestId);
    return draft.evaluate(id => (window as any).messages.find((message: any) => message.requestId === id), requestId);
  };
  await draft.goto(origin);
  await target.waitFor();
  assert.equal((await command('select')).success, true);
  const variant = await command('preview', { kind: 'style', property: 'fontWeight', utility: 'hover:font-bold', value: 'project hover:font-bold' });
  assert.equal(variant.success, false);
  assert.equal(await target.getAttribute('class'), 'project');
  const patch = { before: anchor, after: anchor, beforeClassName: 'project', className: 'project p-8', css: scopedPadding };
  assert.equal((await command('preview', {
    kind: 'style', property: 'padding', utility: 'p-8', value: patch.className,
    replaceCss: true, patches: [patch], css: scopedPadding, probeCss: '.p-8{padding:32px}',
  })).success, true);
  const check = await command('check', { patches: [patch] });
  assert.equal(check.success, true);
  assert.deepEqual(check.selection.renderPatches[0].computed, {
    paddingTop: '32px', paddingRight: '32px', paddingBottom: '32px', paddingLeft: '32px',
  });
  saved = true;
  await draft.reload();
  await target.waitFor();
  assert.equal(await target.evaluate(element => getComputedStyle(element).paddingRight), '2px');
  const verification = await command('verify-batch', { patches: check.selection.renderPatches });
  assert.equal(verification.success, false);
  assert.match(verification.reason, /padding right differs/);
  saved = false;
  await draft.reload();
  await target.waitFor();
  assert.equal((await command('select')).success, true);
  for (const [property, utility, css, expected] of [
    ['flexBasis', 'basis-52', '.basis-52{flex-basis:208px}', '208px'],
    ['aspectRatio', 'aspect-square', '.aspect-square{aspect-ratio:1 / 1}', '1 / 1'],
  ]) {
    const classes = 'project ' + utility;
    assert.equal((await command('preview', { kind: 'style', property, utility, value: classes, css, probeCss: css })).success, true);
    const result = await command('check', { patches: [{ before: anchor, after: anchor, className: classes }] });
    const computed = result.selection.renderPatches[0].computed;
    assert.equal(computed[property], expected);
    assert.ok(computed.width && computed.height, 'Resize verification must include used dimensions');
  }
  const batch = (utilities: Array<{ property: string; utility: string }>, css: string) => command('preview', {
    kind: 'style', ...utilities[0], utilities, value: 'project ' + utilities.map(item => item.utility).join(' '), css, probeCss: css,
  });
  const width = { property: 'width', utility: 'w-48' };
  const padding = { property: 'padding', utility: 'p-8' };
  const height = { property: 'height', utility: 'h-20' };
  const widthCss = '.w-48{width:192px}';
  for (const [rule, secondary, css, label] of [
    ['.project{padding-right:2px!important}', padding, '.p-8{padding:32px}', 'padding'],
    ['.project{height:22px!important}', height, '.h-20{height:80px}', 'height'],
  ] as const) {
    batchOverride = rule;
    await draft.reload();
    await target.waitFor();
    const original = await target.evaluate(element => ({ classes: element.className, style: element.getAttribute('style') }));
    const rejected = await batch([width, secondary], widthCss + css);
    assert.equal(rejected.success, false);
    assert.match(rejected.reason, new RegExp(`overrides this ${label} utility`, 'i'));
    assert.deepEqual(await target.evaluate(element => ({ classes: element.className, style: element.getAttribute('style') })), original);
  }
  batchOverride = '';
  await draft.reload();
  await target.waitFor();
  const css = '@layer utilities{' + widthCss + '.p-8{padding:32px}.h-20{height:80px}.font-bold{font-weight:700}}';
  const font = { property: 'fontWeight', utility: 'font-bold' };
  const accepted = await batch([width, padding, height, font], css);
  assert.equal(accepted.success, true, accepted.reason);
  const result = await command('check', { patches: [{ before: anchor, after: anchor, className: 'project w-48 p-8 h-20 font-bold' }] });
  assert.deepEqual(result.selection.renderPatches[0].computed, {
    width: '192px', paddingTop: '32px', paddingRight: '32px', paddingBottom: '32px', paddingLeft: '32px', height: '80px', fontWeight: '700',
  });
  console.log('PASS state refusal, all-side spacing parity, flex basis and aspect ratio verification, and batch cascade checks');

  const imported = await browser.newPage();
  const projectOrigin = 'http://127.0.0.1:46112';
  await imported.route(origin + '/**', route => route.fulfill({ contentType: 'text/html', body:
    `<script>window.messages=[];addEventListener("message",e=>messages.push(e.data))</script>
    <iframe src="${projectOrigin}/?__slightnudge_session=imported&__slightnudge_parent=${origin}"></iframe>` }));
  await imported.route(projectOrigin + '/**', route => route.fulfill({ contentType: 'text/html', body:
    `<div style="display:flex;justify-content:center">
       <div class="card" style="width:160px;height:40px" data-source-file="app/page.tsx" data-source-line="1" data-source-column="1">Card</div>
     </div><script>window.__slightnudge_hydrated=true; document.querySelector('.card').__reactFiber$fixture={}; ${getSourceCanvasBridge(true, 'resize-fixture')}</script>` }));
  await imported.goto(origin);
  const importedTarget = imported.frameLocator('iframe').locator('.card');
  await importedTarget.click();
  await imported.waitForFunction(() => (window as any).messages.some((event: any) => event.type === 'source-selection'));
  const before = await importedTarget.boundingBox();
  const crossCommand = (operation: string, options: Record<string, unknown> = {}) =>
    imported.evaluate(({ targetOrigin, data }) => document.querySelector('iframe')!.contentWindow!.postMessage(data, targetOrigin), {
      targetOrigin: projectOrigin, data: { channel: 'slightnudge', session: 'imported', type: 'source-edit', operation, requestId: operation, selection: anchor, ...options },
    });
  await crossCommand('gesture', { measureGeometry: true, width: 100, height: 72, borderRadius: 12 });
  const measured = await imported.waitForFunction(() => (window as any).messages.find((event: any) => event.measuredGesture));
  const feedback = await measured.jsonValue();
  assert.equal(feedback.selection.rect.width, 100);
  assert.equal(feedback.selection.rect.height, 72);
  assert.equal(feedback.selection.computed.borderRadius, '12px');
  const resized = await importedTarget.boundingBox();
  assert.equal(resized!.x - before!.x, 30, 'Centered elements move as the width changes');
  await crossCommand('cancel-gesture');
  await imported.waitForFunction(() => (window as any).messages.some((event: any) => event.requestId === 'cancel-gesture'));
  assert.deepEqual(await importedTarget.boundingBox(), before);
  await crossCommand('preview', { kind: 'style', property: 'maxWidth', utility: 'max-w-52', value: 'card max-w-52',
    resizeAxis: 'width', css: '.max-w-52{max-width:208px}', probeCss: '.max-w-52{max-width:208px}' });
  const refused = await imported.waitForFunction(() => (window as any).messages.find((event: any) => event.requestId === 'preview'));
  assert.match((await refused.jsonValue()).reason, /width unchanged/);
  assert.equal(await importedTarget.getAttribute('class'), 'card');
  await crossCommand('gesture', { measureGeometry: true, x: 48, y: 0 });
  await imported.waitForFunction(() => (window as any).messages.some((event: any) =>
    event.measuredGesture && event.selection?.computed.translate?.startsWith('48px')));
  const moved = await importedTarget.boundingBox();
  assert.equal(moved!.x - before!.x, 48);
  assert.equal(moved!.y, before!.y);
  assert.equal(await importedTarget.getAttribute('class'), 'card');
  console.log('PASS imported gestures report the measured box, cancel restores both axes, and no-op resize drafts are refused');
} finally { await browser.close(); }
