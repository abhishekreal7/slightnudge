import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { getBridgeClient } from '../lib/slightnudge/next-source-adapter';
import { getSourceCanvasBridge } from '../lib/slightnudge/source-canvas-bridge';

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.route('http://127.0.0.1:46111/**', route => route.fulfill({ contentType: 'text/html', body: route.request().url().includes('/frame')
    ? `<style>.font-normal{font-weight:400}.font-bold{font-weight:700}.forced{font-weight:400!important}.mt-1{margin-top:4px}</style><h1 data-source-file="app/page.tsx" data-source-line="2" data-source-column="1" class="font-normal">First</h1><p data-source-file="app/page.tsx" data-source-line="3" data-source-column="1" class="font-normal forced">Second</p><script>${getBridgeClient()}</script>`
    : '<iframe src="/frame?__slightnudge_session=test&__slightnudge_parent=http://127.0.0.1:46111"></iframe><script>window.messages=[];addEventListener("message",e=>messages.push(e.data))</script>' }));
  await page.goto('http://127.0.0.1:46111/');
  const frame = page.frames()[1];
  await frame.locator('h1').click();
  await page.waitForFunction(() => (window as any).messages.some((m: any) => m.type === 'source-selection'));
  const selection = await page.evaluate(() => (window as any).messages.find((m: any) => m.type === 'source-selection').selection);
  assert.equal(selection.computed.fontWeight, '400');
  let passed = 1;
  assert.equal(await frame.evaluate(() => { const form = document.createElement('form'); document.body.append(form); const submit = new Event('submit', { cancelable: true, bubbles: true }); form.dispatchEvent(submit); return submit.defaultPrevented; }), true); passed++;
  let id = 0;
  async function command(operation: string, extra: Record<string, unknown> = {}) {
    const requestId = String(++id);
    await page.evaluate(data => (document.querySelector('iframe') as HTMLIFrameElement).contentWindow!.postMessage(data, location.origin), { channel: 'slightnudge', session: 'test', type: 'source-edit', requestId, operation, selection, kind: 'style', property: 'fontWeight', utility: 'font-bold', value: 'font-normal font-bold', probeCss: '.font-bold{font-weight:700}', ...extra });
    await page.waitForFunction(id => (window as any).messages.some((m: any) => m.type === 'edit-result' && m.requestId === id), requestId);
    return page.evaluate(id => (window as any).messages.find((m: any) => m.type === 'edit-result' && m.requestId === id), requestId);
  }
  assert.equal((await command('set-mode', { edit: false })).success, true); passed++;
  assert.equal(await frame.evaluate(() => { const key = new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }); document.body.dispatchEvent(key); return key.defaultPrevented; }), false, 'Browse mode must preserve website shortcuts'); passed++;
  assert.equal(await frame.evaluate(() => { const submit = new Event('submit', { cancelable: true, bubbles: true }); document.querySelector('form')!.dispatchEvent(submit); return submit.defaultPrevented; }), false, 'Browse mode must let the real page handle its forms'); passed++;
  const selectionsBeforeBrowse = await page.evaluate(() => (window as any).messages.filter((message: any) => message.type === 'source-selection').length);
  await frame.locator('h1').click();
  assert.equal(await page.evaluate(() => (window as any).messages.filter((message: any) => message.type === 'source-selection').length), selectionsBeforeBrowse, 'Browse clicks must not select source elements'); passed++;
  assert.equal((await command('set-mode', { edit: true })).success, true); passed++;
  await frame.locator('h1').click();
  assert.equal((await command('verify', { expectedClass: 'font-normal' })).success, true); passed++;
  assert.equal((await command('verify', { expectedClass: 'font-bold' })).success, false); passed++;
  await frame.evaluate(() => {
    window.addEventListener('message', event => {
      if (event.data?.operation !== 'verify-batch') return;
      const headline = document.querySelector('h1')!;
      headline.style.transform = 'translateY(24px)';
      setTimeout(() => { headline.style.removeProperty('transform'); }, 200);
    }, { capture: true, once: true });
  });
  const reloadPatch = { after: selection, className: 'font-normal', computed: { transform: 'none' } };
  assert.equal((await command('verify-batch', { patches: [reloadPatch] })).success, true, 'Reload verification allows the entrance transform to settle'); passed++;
  const wrongTransform = { ...reloadPatch, computed: { transform: 'matrix(1, 0, 0, 1, 24, 0)' } };
  assert.equal((await command('verify-batch', { patches: [wrongTransform] })).success, false, 'A permanent transform mismatch still fails verification'); passed++;
  await frame.locator('h1').evaluate(element => { const duplicate = element.cloneNode(true) as HTMLElement; duplicate.id = 'duplicate-marker'; document.body.append(duplicate); });
  assert.equal((await command('preview')).success, false, 'A source marker rendered more than once must be refused before preview'); passed++;
  assert.equal(await frame.locator('h1').first().getAttribute('class'), 'font-normal'); passed++;
  await frame.locator('#duplicate-marker').evaluate(element => element.remove());
  assert.equal((await command('preview')).success, true); passed++;
  assert.equal(await frame.locator('h1').evaluate(e => getComputedStyle(e).fontWeight), '700'); passed++;
  assert.equal((await command('check')).success, true); passed++;
  await frame.locator('h1').evaluate(element => { element.textContent = 'Updated runtime caption'; });
  assert.equal((await command('check')).success, true, 'A style edit must not confuse an unrelated runtime caption with a new source target'); passed++;
  assert.equal((await command('preview')).success, false); passed++;
  assert.equal((await command('discard')).success, true); passed++;
  assert.equal(await frame.locator('h1').getAttribute('class'), 'font-normal'); passed++;
  assert.equal(await frame.locator('h1').textContent(), 'Updated runtime caption', 'Discarding a style must preserve unrelated runtime text'); passed++;
  assert.equal((await command('preview', { utility: 'font-missing', value: 'font-normal font-missing', probeCss: '' })).success, false); passed++;
  assert.equal(await frame.locator('h1').getAttribute('class'), 'font-normal'); passed++;
  assert.equal((await command('preview', { selection: { ...selection, column: 99 } })).success, false); passed++;
  const initialMargin = await frame.locator('h1').evaluate(element => getComputedStyle(element).marginTop);
  assert.equal((await command('preview', { kind: 'nudge', property: 'marginTop', utility: 'mt-1', value: 'font-normal mt-1', probeCss: '.mt-1{margin-top:4px}' })).success, true); passed++;
  assert.equal(await frame.locator('h1').evaluate(element => getComputedStyle(element).marginTop), '4px'); passed++;
  assert.equal((await command('discard')).success, true); passed++;
  assert.equal(await frame.locator('h1').evaluate(element => getComputedStyle(element).marginTop), initialMargin); passed++;
  await frame.locator('h1').evaluate(element => {
    const parent = document.createElement('div'); parent.id = 'width-context'; parent.style.cssText = 'box-sizing:content-box;width:300px;padding:24px;border:1px solid';
    element.replaceWith(parent); parent.append(element);
    (element as HTMLElement).style.cssText = 'box-sizing:border-box;padding:16px;border:1px solid';
    const style = document.createElement('style'); style.textContent = '.width-half{width:50%} .width-full{width:100%}'; document.head.append(style);
  });
  assert.equal((await command('preview', { property: 'width', utility: 'width-half', value: 'font-normal width-half', probeCss: '.width-half{width:50%}' })).success, true, 'Percentage sizing uses the padded parent content box, not the viewport'); passed++;
  assert.equal(await frame.locator('h1').evaluate(element => element.getBoundingClientRect().width), 150); passed++;
  await command('discard');
  await frame.locator('h1').evaluate(element => element.classList.add('aos-init', 'aos-animate'));
  assert.equal((await command('preview')).success, true, 'Known AOS state classes do not invalidate the authored source'); passed++;
  assert.equal(await frame.locator('h1').getAttribute('class'), 'font-normal font-bold aos-init aos-animate'); passed++;
  await frame.locator('h1').evaluate(element => element.classList.remove('aos-animate'));
  assert.equal((await command('check')).success, true, 'AOS may change its own state while a draft is pending'); passed++;
  assert.equal((await command('discard')).success, true); passed++;
  assert.equal(await frame.locator('h1').getAttribute('class'), 'font-normal aos-init', 'Discard restores authored classes and retains the current animation state'); passed++;
  assert.equal((await command('verify', { expectedClass: 'font-normal' })).success, true); passed++;
  await frame.locator('h1').evaluate(element => element.classList.remove('aos-init'));
  assert.equal((await command('preview', { property: 'width', utility: 'width-full', value: 'font-normal width-full', css: '.width-full{width:100%}', probeCss: '.width-full{width:100%}' })).success, true); passed++;
  assert.equal(await frame.locator('h1').evaluate(element => element.getBoundingClientRect().width), 300); passed++;
  await command('discard');
  await command('preview');
  await frame.locator('h1').evaluate(e => { if (!(e instanceof HTMLElement)) throw Error('Expected an HTML heading'); e.className = 'outside-change'; });
  assert.equal((await command('check')).success, false); passed++;
  assert.equal((await command('discard')).success, false); passed++;
  assert.equal(await frame.locator('h1').getAttribute('class'), 'outside-change'); passed++;
  await page.reload();
  await page.frames()[1].locator('p').click();
  await page.waitForFunction(() => (window as any).messages.some((m: any) => m.type === 'source-selection'));
  const forced = await page.evaluate(() => (window as any).messages.find((m: any) => m.type === 'source-selection').selection);
  assert.equal((await command('preview', { selection: forced, value: 'font-normal forced font-bold' })).success, false); passed++;
  // Layered Tailwind v4 preview CSS must stay after document @layer order even when a later patch has empty or unlayered CSS.
  const continuousPage = await browser.newPage();
  await continuousPage.route('http://127.0.0.1:46112/**', route => route.fulfill({ contentType: 'text/html', body: route.request().url().includes('/frame')
    ? `<style>@layer theme, base, components, utilities; @layer base { h1 { font-size: inherit; } } @layer utilities { .text-4xl { font-size: 36px; } .mt-1 { margin-top: 4px; } }</style><h1 data-source-file="app/page.tsx" data-source-line="2" data-source-column="1" class="text-4xl">First</h1><script>${getSourceCanvasBridge(true)}</script>`
    : '<iframe src="/frame?__slightnudge_session=test&__slightnudge_parent=http://127.0.0.1:46112"></iframe><script>window.messages=[];addEventListener("message",e=>messages.push(e.data))</script>' }));
  await continuousPage.goto('http://127.0.0.1:46112/');
  const cFrame = continuousPage.frames()[1];
  await continuousPage.waitForFunction(() => (window as any).messages.some((m: any) => m.type === 'bridge-ready'));
  await continuousPage.evaluate(() => {
    (document.querySelector('iframe') as HTMLIFrameElement).contentWindow!.postMessage({
      channel: 'slightnudge', session: 'test', type: 'bridge-ack',
    }, location.origin);
  });
  const heading = cFrame.locator('h1');
  const headingSource = { path: 'app/page.tsx', line: 2, column: 1, tagName: 'h1' };
  const sendContinuous = (operation: string, extra: Record<string, unknown>) => continuousPage.evaluate(data => {
    (document.querySelector('iframe') as HTMLIFrameElement).contentWindow!.postMessage(data, location.origin);
  }, { channel: 'slightnudge', session: 'test', type: 'source-edit', operation, selection: headingSource, ...extra });
  const intent = (styleIntentId: number, size?: string) => sendContinuous('style-intent', { styleIntentId, styles: size && [['font-size', size]] });
  const fontSize = () => heading.evaluate(element => getComputedStyle(element).fontSize);
  const sendAndCheck = async (operation: string, requestId: string, extra: Record<string, unknown>) => {
    await sendContinuous(operation, { requestId, ...extra });
    const result = await continuousPage.waitForFunction(id => (window as any).messages.find((m: any) => m.requestId === id && m.type === 'edit-result'), requestId);
    return result.jsonValue();
  };
  const draftText = { before: headingSource, beforeText: 'First', text: 'Reconnected draft' };
  assert.equal((await sendAndCheck('restore', 'draft-after-reconnect', { patches: [draftText] })).success, true);
  await heading.evaluate(element => { (element as HTMLElement).style.transform = 'translateY(3px)'; });
  const resumed = await sendAndCheck('preview', 'edit-after-motion', { kind: 'text', value: 'Recovered wording' });
  assert.equal(resumed.success, true, resumed.reason || 'Runtime motion must not invalidate a text draft');
  assert.equal(await heading.textContent(), 'Recovered wording');
  assert.equal((await sendAndCheck('restore', 'clear-motion-draft', { patches: [] })).success, true);
  assert.equal(await heading.evaluate(element => (element as HTMLElement).style.transform), 'translateY(3px)', 'Restoring text preserves a running animation');
  await heading.evaluate(element => { element.removeAttribute('style'); });
  const widthChange = { ...draftText, inlineLayout: { width: { before: '', after: '100px' } } };
  assert.equal((await sendAndCheck('restore', 'owned-width', { patches: [widthChange] })).success, true);
  await heading.evaluate(element => { (element as HTMLElement).style.width = '200px'; });
  assert.equal((await sendAndCheck('preview', 'changed-owned-width', { kind: 'text', value: 'Must be refused' })).success, false, 'External changes to a draft-owned inline property still block editing');
  await heading.evaluate(element => {
    (element as HTMLElement).style.width = '100px';
    (element as HTMLElement).style.opacity = '0.8';
  });
  assert.equal((await sendAndCheck('restore', 'clear-width-draft', { patches: [] })).success, true);
  assert.equal(await heading.getAttribute('style'), 'opacity: 0.8;', 'Discard clears the owned width and leaves the latest runtime opacity');
  await heading.evaluate(element => { element.removeAttribute('style'); });
  await sendContinuous('style-intent', { styleIntentId: 8, styles: [['overflow-wrap', 'break-word'], ['word-break', 'normal']] });
  assert.equal(await heading.evaluate(element => getComputedStyle(element).overflowWrap), 'break-word', 'Wrapping must preview before the draft request returns');
  await intent(8);
  assert.equal(await heading.evaluate(element => getComputedStyle(element).overflowWrap), 'normal'); passed++;
  assert.equal((await sendAndCheck('select', 'select-style-target', {})).success, true);
  await intent(1, '44px');
  assert.equal(await fontSize(), '44px', 'An imported style is visible with no server draft'); passed++;
  assert.equal(await heading.getAttribute('style'), null);
  assert.equal(await heading.getAttribute('class'), 'text-4xl'); passed++;
  await intent(2, '56px');
  await intent(1);
  assert.equal(await fontSize(), '56px', 'Finishing an earlier style leaves the later one visible'); passed++;
  await sendContinuous('preview', { requestId: 'verified-style', kind: 'style', property: 'fontSize', utility: 'text-4xl', value: 'text-4xl', probeCss: '.text-4xl{font-size:36px}', css: '.text-4xl{font-size:36px}' });
  await sendContinuous('check', { requestId: 'verified-style-check', patches: [{ before: headingSource, className: 'text-4xl' }] });
  const verification = await continuousPage.waitForFunction(() => (window as any).messages.find((m: any) => m.requestId === 'verified-style-check' && m.type === 'edit-result'));
  const verified = await verification.jsonValue();
  assert.equal(verified.selection?.renderPatches[0]?.computed.fontSize, '36px', 'Pending feedback cannot mask the computed draft result'); passed++;
  assert.equal(verified.selection?.computed.fontSize, '56px', 'The editor controls still describe the newer visible style');
  assert.equal(await fontSize(), '56px');
  await intent(2);
  assert.equal(await fontSize(), '36px', 'Rejecting a pending style reveals the verified class'); passed++;
  const importantRule = await cFrame.evaluateHandle(() => {
    const style = document.createElement('style');
    style.textContent = '@layer utilities { .text-4xl { font-size: 36px !important } }';
    document.head.append(style);
    return style;
  });
  const overriddenInline = await sendAndCheck('preview', 'overridden-inline-font', {
    kind: 'inline-style', property: 'fontSize', cssProperty: 'font-size', cssValue: '42px',
  });
  assert.equal(overriddenInline.success, false, 'An inline edit must surface a conflicting font rule');
  assert.equal(await fontSize(), '36px'); passed++;
  await intent(3, '52px');
  assert.equal(await fontSize(), '52px', 'Pending feedback remains visible over an accepted layered important utility'); passed++;
  await intent(3);
  await importantRule.evaluate(style => style.remove());
  await heading.evaluate(node => { const duplicate = node.cloneNode(true) as HTMLElement; node.after(duplicate); });
  await intent(4, '72px');
  assert.deepEqual(await cFrame.locator('h1').evaluateAll(items => items.map(item => getComputedStyle(item).fontSize)), ['36px', '36px'], 'Ambiguous source markers receive no temporary styles'); passed++;
  await cFrame.locator('h1').last().evaluate(node => node.remove());
  await continuousPage.evaluate(data => (document.querySelector('iframe') as HTMLIFrameElement).contentWindow!.postMessage(data, location.origin), {
    channel: 'slightnudge',
    session: 'test',
    type: 'source-edit',
    requestId: 'restore-layer-order',
    operation: 'restore',
    patches: [
      {
        before: { path: 'app/page.tsx', line: 2, column: 1 },
        after: { path: 'app/page.tsx', line: 2, column: 1 },
        className: 'text-4xl font-bold',
        css: '@layer theme { :where(:root) { --font-weight-bold: 700; } }\n@layer utilities { .font-bold:where([data-source-file="app/page.tsx"][data-source-line="2"][data-source-column="1"]) { font-weight: 700; } }',
      },
      {
        before: { path: 'app/page.tsx', line: 2, column: 1 },
        after: { path: 'app/page.tsx', line: 2, column: 1 },
        css: '',
      },
      {
        before: { path: 'app/page.tsx', line: 2, column: 1 },
        after: { path: 'app/page.tsx', line: 2, column: 1 },
        className: 'text-4xl font-bold width-full',
        css: '.width-full{width:100%}',
      },
    ],
  });
  await continuousPage.waitForFunction(() => (window as any).messages.some((m: any) => m.type === 'edit-result' && m.requestId === 'restore-layer-order'));
  const restoreRes = await continuousPage.evaluate(() => (window as any).messages.find((m: any) => m.type === 'edit-result' && m.requestId === 'restore-layer-order'));
  assert.equal(restoreRes.success, true, restoreRes.reason);
  assert.equal(await cFrame.locator('h1').evaluate(e => getComputedStyle(e).fontSize), '36px', 'Empty or unlayered CSS must not prepend layered draft sheet before document @layer base');
  assert.equal(await cFrame.locator('h1').evaluate(e => getComputedStyle(e).fontWeight), '700');
  await cFrame.evaluate(() => {
    const body = document.body;
    const query = body.querySelectorAll.bind(body);
    body.dataset.markerScans = '0';
    body.dataset.fontScans = '0';
    Object.defineProperty(body, 'querySelectorAll', { value(selector: string) {
      if (selector === '[data-source-file]') body.dataset.markerScans = String(Number(body.dataset.markerScans) + 1);
      if (selector === '[class*="font-["]') body.dataset.fontScans = String(Number(body.dataset.fontScans) + 1);
      return query(selector);
    } });
  });
  const sendGesture = async (requestId: string, operation: 'gesture' | 'cancel-gesture', width?: number) => {
    await continuousPage.evaluate(data => (document.querySelector('iframe') as HTMLIFrameElement).contentWindow!.postMessage(data, location.origin), {
      channel: 'slightnudge', session: 'test', type: 'source-edit', requestId, operation, width,
      measureGeometry: true, selection: { path: 'app/page.tsx', line: 2, column: 1 },
    });
    await continuousPage.waitForFunction(id => (window as any).messages.some((message: any) => message.type === 'edit-result' && message.requestId === id), requestId);
    return continuousPage.evaluate(id => (window as any).messages.find((message: any) => message.type === 'edit-result' && message.requestId === id), requestId);
  };
  for (const width of [120, 144, 168]) {
    assert.equal((await sendGesture(`resize-${width}`, 'gesture', width)).success, true);
  }
  assert.equal(await cFrame.locator('body').getAttribute('data-marker-scans'), '1', 'A stable held gesture should scan the source markers once'); passed++;
  await cFrame.evaluate(() => {
    const counter = document.createElement('output');
    document.body.append(counter);
    counter.textContent = '12';
    counter.id = 'live-counter';
  });
  assert.equal((await sendGesture('resize-during-live-counter', 'gesture', 180)).success, true);
  assert.equal(await cFrame.locator('body').getAttribute('data-marker-scans'), '1', 'Unmarked content updates must not rescan the source marker tree during a held gesture'); passed++;
  assert.equal(await cFrame.locator('body').getAttribute('data-font-scans'), '0', 'Live content updates must not scan the entire preview for fonts'); passed++;
  await cFrame.locator('h1').evaluate(element => {
    const duplicate = element.cloneNode() as HTMLElement;
    duplicate.id = 'changed-marker'; duplicate.dataset.sourceLine = '3';
    const wrapper = document.createElement('div');
    wrapper.append(duplicate);
    document.body.append(wrapper);
  });
  assert.equal((await sendGesture('resize-after-insertion', 'gesture', 192)).success, true); passed++;
  assert.equal(await cFrame.locator('body').getAttribute('data-marker-scans'), '2', 'An inserted subtree with source markers must invalidate the cached lookup'); passed++;
  await cFrame.locator('#changed-marker').evaluate(element => { element.setAttribute('data-source-line', '2'); });
  assert.equal((await sendGesture('resize-with-duplicate', 'gesture', 216)).success, false, 'A marker change must invalidate the unique target for the held gesture'); passed++;
  assert.equal(await cFrame.locator('h1').first().evaluate(element => element.style.width), '192px');
  assert.equal((await sendGesture('cancel-cached-gesture', 'cancel-gesture')).success, true); passed++;
  await cFrame.evaluate(() => {
    const wrapper = document.createElement('div');
    wrapper.className = 'slider-case';
    wrapper.innerHTML = '<input type="range" class="range-base" data-source-file="app/page.tsx" data-source-line="7" data-source-column="1">';
    document.body.append(wrapper);
    const style = document.createElement('style');
    style.textContent = '.range-base, .range-base::-webkit-slider-thumb { appearance: none }';
    document.head.append(style);
    const override = document.createElement('style');
    override.id = 'slider-override';
    override.textContent = '.slider-case ::-webkit-slider-thumb { background-color: red !important }';
    document.head.append(override);
  });
  const sliderToken = '[&::-webkit-slider-thumb]:bg-[#2563eb]';
  const sliderTarget = { path: 'app/page.tsx', line: 7, column: 1, className: 'range-base' };
  const previewThumb = async (requestId: string) => {
    await continuousPage.evaluate(data => (document.querySelector('iframe') as HTMLIFrameElement).contentWindow!.postMessage(data, location.origin), {
      channel: 'slightnudge', session: 'test', type: 'source-edit', requestId, operation: 'preview', kind: 'class-token',
      selection: sliderTarget, value: 'range-base ' + sliderToken,
      patches: [{ before: sliderTarget, after: sliderTarget, sliderThumb: [sliderToken] }],
      css: '.' + sliderToken.replace(/[^\w-]/g, '\\$&') + '::-webkit-slider-thumb { background-color: #2563eb }',
    });
    await continuousPage.waitForFunction(id => (window as any).messages.some((m: any) => m.type === 'edit-result' && m.requestId === id), requestId);
    return continuousPage.evaluate(id => (window as any).messages.find((m: any) => m.type === 'edit-result' && m.requestId === id), requestId);
  };
  assert.equal((await previewThumb('blocked-thumb')).success, false, 'A descendant thumb override must refuse the preview');
  assert.equal(await cFrame.locator('.range-base').getAttribute('class'), 'range-base');
  await cFrame.locator('#slider-override').evaluate(element => element.remove());
  const preciseThumb = await previewThumb('editable-thumb');
  assert.equal(preciseThumb.success, true, preciseThumb.reason);
  passed++;

  await cFrame.evaluate(() => {
    document.body.insertAdjacentHTML('beforeend', `
      <style>.nav-group-color,.nav-link-color { color: rgb(51, 65, 85) } .nav-link-color { transition: color 250ms }</style>
      <div id="nav-labels" data-source-file="app/page.tsx" data-source-line="51" data-source-column="1" class="nav-group-color">
        <a id="independent-link" data-source-file="app/page.tsx" data-source-line="52" data-source-column="1" class="nav-link-color">Solutions</a>
        <a id="neighbor-link" class="nav-link-color">Community</a>
      </div>
      <div id="inherited-labels" data-source-file="app/page.tsx" data-source-line="53" data-source-column="1" class="nav-group-color">
        <span>Shared</span> <strong>color</strong>
      </div>
      <span data-source-file="app/page.tsx" data-source-line="54" data-source-column="1" style="color: rgb(51, 65, 85); -webkit-text-fill-color: rgb(240, 40, 60)">Painted separately</span>
    `);
  });
  async function colorCommand(line: number, operation: 'select' | 'preview', value?: string) {
    const requestId = `color-${line}-${operation}`;
    const css = '.text-black { color: #000 !important }';
    await sendContinuous(operation, { requestId, selection: { ...headingSource, line, tagName: undefined },
      kind: 'style', property: 'textColor', utility: 'text-black', value, probeCss: css, css });
    const response = await continuousPage.waitForFunction(id => (window as any).messages.find((m: any) => m.requestId === id && m.type === 'edit-result'), requestId);
    return response.jsonValue();
  }
  const colorOf = (selector: string) => cFrame.locator(selector).evaluate(element => getComputedStyle(element).color);
  assert.equal((await colorCommand(51, 'select')).selection?.textColorEditable, false, 'Equal computed colors can still be owned by the links');
  const refused = await colorCommand(51, 'preview', 'nav-group-color text-black');
  assert.equal(refused.success, false, 'Changing the wrapper must not stage a no-op');
  assert.match(refused.reason, /uses its own color/);
  assert.equal(await cFrame.locator('#nav-labels').getAttribute('class'), 'nav-group-color');
  assert.equal(await colorOf('#nav-labels'), 'rgb(51, 65, 85)');
  assert.equal((await colorCommand(52, 'select')).selection?.textColorEditable, true);
  assert.equal((await colorCommand(52, 'preview', 'nav-link-color text-black')).success, true);
  await cFrame.waitForFunction(() => getComputedStyle(document.querySelector('#independent-link')!).color === 'rgb(0, 0, 0)');
  assert.equal(await colorOf('#neighbor-link'), 'rgb(51, 65, 85)');
  assert.equal((await colorCommand(53, 'select')).selection?.textColorEditable, true, 'Text that inherits a shared color remains editable');
  assert.equal(await colorOf('#inherited-labels strong'), 'rgb(51, 65, 85)', 'Selection restores the exact color after the probe');
  assert.equal((await colorCommand(53, 'preview', 'nav-group-color text-black')).success, true);
  assert.equal(await colorOf('#inherited-labels strong'), 'rgb(0, 0, 0)');
  assert.equal((await colorCommand(54, 'select')).selection?.textColorEditable, false, 'An independent text fill owns the painted color');
  passed += 4;

  await cFrame.evaluate(() => {
    document.body.insertAdjacentHTML('beforeend', `
      <div style="display:grid;grid-template-columns:180px 180px;gap:12px">
        <div id="outer-grid-peer" style="min-height:200px">Journaling</div>
        <div style="display:grid;grid-template-rows:repeat(2,minmax(0,1fr));gap:12px">
          <div id="nested-grid-card" data-source-file="app/page.tsx" data-source-line="61" data-source-column="1">Peer support</div>
          <div id="nested-grid-peer">Milestones</div>
        </div>
      </div>
      <div style="display:flex">
        <div id="flex-resize-card" data-source-file="app/page.tsx" data-source-line="62" data-source-column="1" style="min-height:60px;align-self:start">Resizable</div>
        <div id="flex-stretch-peer" style="min-height:100px">Peer</div>
      </div>
      <div id="block-resize-card" data-source-file="app/page.tsx" data-source-line="63" data-source-column="1">In flow</div>
      <div id="following-block">Below</div>
      <div style="display:flex;justify-content:space-between;width:400px">
        <div id="nav-brand" style="width:100px"></div>
        <div id="nav-links" data-source-file="app/page.tsx" data-source-line="64" data-source-column="1" style="display:flex;flex-shrink:0">
          <span style="width:120px">Features</span>
        </div>
        <div id="nav-actions" style="width:120px"></div>
      </div>
    `);
  });
  let resizeRequest = 0;
  async function resizeCommand(line: number, operation: string, extra: Record<string, unknown> = {}) {
    const requestId = `shared-resize-${++resizeRequest}`;
    await sendContinuous(operation, { requestId, selection: { path: headingSource.path, line, column: 1, tagName: 'div' }, ...extra });
    const response = await continuousPage.waitForFunction(id => (window as any).messages.find((m: any) => m.requestId === id && m.type === 'edit-result'), requestId);
    return response.jsonValue();
  }
  const box = (id: string) => cFrame.locator('#' + id).evaluate(element => {
    const { x, y, width, height } = element.getBoundingClientRect();
    return { x, y, width, height };
  });
  const height = async (id: string) => (await box(id)).height;
  await resizeCommand(61, 'select');
  const probe = await resizeCommand(61, 'measure-resize', { probe: { height: 'minHeight' } });
  assert.equal(probe.selection.resizeLayout.resize.sharedLayout, true);
  assert.equal(probe.selection.resizeLayout.resize.height, 'minHeight');
  assert.equal(probe.selection.resizeLayout.needsStartAlignment, true, 'The nested card can shorten inside its track');
  assert.equal(await cFrame.locator('#nested-grid-card').getAttribute('style'), null);
  const originalGrid = await Promise.all(['nested-grid-card', 'outer-grid-peer', 'nested-grid-peer'].map(height));
  await resizeCommand(61, 'gesture', { minHeight: 180 });
  const blocked = await resizeCommand(61, 'measure-resize', { current: true });
  assert.equal(blocked.selection.resizeLimited, true);
  assert.equal(blocked.selection.resizeCssHeight, undefined);
  assert.deepEqual(await Promise.all(['nested-grid-card', 'outer-grid-peer', 'nested-grid-peer'].map(height)), originalGrid);
  await resizeCommand(61, 'cancel-gesture');
  const sizeUtility = { kind: 'style', property: 'minHeight', value: 'test-min-height', utility: 'test-min-height',
    css: '.test-min-height { min-height: 180px }', probeCss: '.test-min-height { min-height: 180px }' };
  const refusedResize = await resizeCommand(61, 'preview', sizeUtility);
  assert.equal(refusedResize.success, false);
  assert.match(refusedResize.reason, /nearby elements/);
  assert.equal(await cFrame.locator('#nested-grid-card').getAttribute('class'), null);
  assert.deepEqual(await Promise.all(['nested-grid-card', 'outer-grid-peer', 'nested-grid-peer'].map(height)), originalGrid);
  await resizeCommand(61, 'gesture', { minHeight: 70, alignStart: true });
  assert.deepEqual(await Promise.all(['nested-grid-card', 'outer-grid-peer', 'nested-grid-peer'].map(height)), [70, ...originalGrid.slice(1)]);
  await resizeCommand(61, 'cancel-gesture');

  await resizeCommand(62, 'select');
  await resizeCommand(62, 'gesture', { minHeight: 150 });
  const flex = await resizeCommand(62, 'measure-resize', { current: true });
  assert.equal(flex.selection.resizeLimited, true);
  assert.equal(flex.selection.resizeCssHeight, 100, 'A fast drag uses the available space before the shared layout changes');
  assert.equal(await height('flex-resize-card'), 100);
  assert.equal(await height('flex-stretch-peer'), 100);
  await resizeCommand(62, 'gesture', { minHeight: 84 });
  const flexRetreat = await resizeCommand(62, 'measure-resize', { current: true });
  assert.equal(flexRetreat.selection.resizeLimited, false);
  assert.equal(flexRetreat.selection.resizeCssHeight, 84);
  await resizeCommand(62, 'cancel-gesture');
  assert.equal(await height('flex-resize-card'), 60);

  await resizeCommand(63, 'select');
  const following = await box('following-block');
  const independent = await resizeCommand(63, 'preview', sizeUtility);
  assert.equal(independent.success, true, independent.reason);
  assert.equal(await height('block-resize-card'), 180);
  const movedBlock = await box('following-block');
  assert.equal(movedBlock.height, following.height);
  assert.equal(movedBlock.width, following.width);
  assert.ok(movedBlock.y > following.y, 'Ordinary reflow can still reposition following elements');

  await resizeCommand(64, 'select');
  const linksBefore = await box('nav-links');
  const center = (rect: { x: number; width: number }) => rect.x + rect.width / 2;
  const navProbe = await resizeCommand(64, 'measure-resize', { probe: { width: 'width' } });
  assert.equal(navProbe.selection.resizeLayout.resize.width, 'width');
  assert.equal(navProbe.selection.resizeLayout.resize.centered, true, 'Distributed spacing can anchor the middle flex item at its center');
  await resizeCommand(64, 'gesture', { width: 260 });
  const navSize = await resizeCommand(64, 'measure-resize', { current: true });
  assert.equal(navSize.selection.resizeLimited, true);
  assert.equal(navSize.selection.resizeCssWidth, 180);
  assert.equal(center(await box('nav-links')), center(linksBefore));
  assert.equal((await box('nav-brand')).width, 100);
  assert.equal((await box('nav-actions')).width, 120);
  await resizeCommand(64, 'cancel-gesture');
  assert.deepEqual(await box('nav-links'), linksBefore);
  passed += 4;
  await continuousPage.close();

  const remotePage = await browser.newPage();
  const editorOrigin = 'http://127.0.0.1:46113';
  const previewOrigin = 'http://127.0.0.1:46114';
  const previewUrl = `${previewOrigin}/?__slightnudge_session=remote&__slightnudge_parent=${encodeURIComponent(editorOrigin)}&__slightnudge_draft=1`;
  await remotePage.route(`${editorOrigin}/`, route => route.fulfill({ contentType: 'text/html', body:
    `<iframe src="${previewUrl}"></iframe><script>window.messages=[];addEventListener('message',event=>messages.push(event.data));</script>` }));
  await remotePage.route(`${previewOrigin}/**`, route => route.fulfill({ contentType: 'text/html', body:
    `<section id="remote-box" data-source-file="src/page.tsx" data-source-line="1" data-source-column="1"
      style="position:absolute;left:20px;top:20px;width:100px;height:48px;border-radius:8px">Preview</section>
    <p id="previous-copy" data-source-file="index.html" data-source-line="1" data-source-column="1" style="position:absolute;top:90px;margin:0">Previous copy</p>
    <p id="active-copy" data-source-file="index.html" data-source-line="2" data-source-column="1" style="position:absolute;top:112px;margin:0">Active copy</p>
    <p id="formatted-copy" data-source-file="index.html" data-source-line="3" data-source-column="1" style="position:absolute;top:134px;margin:0">Keep <span data-source-file="index.html" data-source-line="3" data-source-column="2" class="emphasis">this</span></p>
    <script>window.__slightnudge_hydrated=true;${getSourceCanvasBridge(false, 'remote-test')}</script>` }));
  await remotePage.goto(`${editorOrigin}/`);
  await remotePage.waitForFunction(() => (window as any).messages.some((message: any) => message.type === 'bridge-ready'));
  const remoteSource = { path: 'src/page.tsx', line: 1, column: 1, elementId: 'remote-box' };
  const postRemote = (data: Record<string, unknown>) => remotePage.evaluate(({ data, targetOrigin }) => {
    document.querySelector('iframe')!.contentWindow!.postMessage(data, targetOrigin);
  }, { data: { channel: 'slightnudge', session: 'remote', type: 'source-edit', selection: remoteSource, ...data }, targetOrigin: previewOrigin });
  const remoteReply = async (requestId: string) => (await remotePage.waitForFunction(id => (window as any).messages.find((message: any) =>
    message.type === 'edit-result' && message.requestId === id), requestId)).jsonValue();
  const remoteBox = remotePage.frameLocator('iframe').locator('#remote-box');
  assert.equal(await remoteBox.evaluate(element => '__slightnudgeDirectLayoutGesture' in element.ownerDocument.defaultView!), false);
  await postRemote({ type: 'bridge-ack', measuredSelection: true });
  await remoteBox.click();
  await remotePage.waitForFunction(() => (window as any).messages.some((message: any) => message.type === 'source-selection' && message.selection.nativeOutline));

  const liveResize = async (width: number) => {
    await postRemote({ operation: 'gesture', width, measureGeometry: true });
    return (await remotePage.waitForFunction(width => (window as any).messages.find((message: any) =>
      message.measuredGesture && message.selection?.rect?.width === width), width)).jsonValue();
  };
  const firstFrame = await liveResize(160);
  const nextFrame = await liveResize(200);
  assert.equal(firstFrame.type, 'source-geometry');
  assert.equal(nextFrame.type, 'source-geometry');
  assert.equal(nextFrame.selection.resizeLimited, false);
  const remoteSelection = await remotePage.evaluate(() => (window as any).messages.find((message: any) => message.type === 'source-selection' && message.selection.nativeOutline));
  assert.ok(JSON.stringify(firstFrame).length < JSON.stringify(remoteSelection).length / 3, 'The first resize frame carries just the measured box and its layout limit');
  await remoteBox.evaluate(element => { element.style.rotate = '15deg'; });
  await postRemote({ operation: 'gesture', width: 210, measureGeometry: true });
  await remotePage.waitForFunction(() => (window as any).messages.some((message: any) =>
    message.type === 'source-rect' && message.measuredGesture && message.selection?.resizedWidth === 210));
  await postRemote({ operation: 'cancel-gesture', requestId: 'resize-cancel' });
  assert.equal((await remoteReply('resize-cancel')).success, true);
  assert.equal(await remoteBox.evaluate(element => element.getBoundingClientRect().width), 100);

  const previousCopy = { path: 'index.html', line: 1, column: 1, elementId: 'previous-copy' };
  const activeCopy = { path: 'index.html', line: 2, column: 1, elementId: 'active-copy' };
  await postRemote({ operation: 'begin-text', selection: activeCopy, requestId: 'start-template-text' });
  assert.equal((await remoteReply('start-template-text')).success, true);
  const templateText = remotePage.frameLocator('iframe').locator('#active-copy');
  await templateText.fill('Updated active copy');
  await templateText.press('ArrowLeft');
  const caret = () => templateText.evaluate(element => element.ownerDocument.getSelection()?.focusOffset);
  const beforeRestore = await caret();
  const earlierSiblingPatch = { before: previousCopy, beforeText: 'Previous copy', text: 'A verified draft' };
  await postRemote({ operation: 'restore', requestId: 'settled-while-typing', patches: [earlierSiblingPatch] });
  assert.equal((await remoteReply('settled-while-typing')).success, true);
  assert.equal(await remotePage.frameLocator('iframe').locator('#previous-copy').textContent(), 'A verified draft');
  assert.equal(await templateText.getAttribute('contenteditable'), 'plaintext-only', 'An earlier draft for another element must not close the active editor');
  assert.equal(await templateText.textContent(), 'Updated active copy');
  assert.equal(await caret(), beforeRestore, 'A background draft must preserve the active caret');
  assert.equal(await templateText.evaluate(element => element.ownerDocument.activeElement === element), true);
  passed++;
  for (const operation of ['finish-text', 'cancel-text']) {
    await postRemote({ operation, selection: previousCopy, requestId: 'stale-' + operation });
    assert.equal((await remoteReply('stale-' + operation)).success, true);
    assert.equal(await templateText.getAttribute('contenteditable'), 'plaintext-only');
    assert.equal(await templateText.textContent(), 'Updated active copy');
  }
  await postRemote({ operation: 'finish-text', selection: activeCopy, requestId: 'finish-template-text' });
  assert.equal((await remoteReply('finish-template-text')).success, true);
  await postRemote({ operation: 'preview', selection: activeCopy, requestId: 'refused-earlier-style', kind: 'style', property: 'fontWeight', utility: 'font-bold', value: 'font-bold' });
  assert.equal((await remoteReply('refused-earlier-style')).success, false);
  assert.equal(await templateText.textContent(), 'Updated active copy', 'A refused style must leave a newer text edit visible');
  const olderTextPatch = { before: activeCopy, beforeText: 'Active copy', text: 'Earlier draft' };
  await postRemote({ operation: 'restore', requestId: 'earlier-draft-response', patches: [olderTextPatch] });
  assert.equal((await remoteReply('earlier-draft-response')).success, true);
  assert.equal(await templateText.textContent(), 'Updated active copy', 'Applying an older draft must keep the submitted wording visible');
  await postRemote({ operation: 'check', requestId: 'verify-earlier-draft', patches: [olderTextPatch] });
  assert.equal((await remoteReply('verify-earlier-draft')).success, true, 'The earlier revision verifies against its own wording');
  assert.equal(await templateText.textContent(), 'Updated active copy');
  const latestTextPatch = { ...olderTextPatch, text: 'Updated active copy' };
  await postRemote({ operation: 'restore', requestId: 'latest-draft-response', stagedTextTarget: activeCopy, patches: [latestTextPatch] });
  assert.equal((await remoteReply('latest-draft-response')).success, true);
  await postRemote({ operation: 'cancel-text', selection: activeCopy, requestId: 'cancel-after-confirmation' });
  assert.equal((await remoteReply('cancel-after-confirmation')).success, true);
  assert.equal(await templateText.textContent(), 'Updated active copy', 'Undoing pending input cannot restore an earlier verified revision');

  const formattedCopy = { path: 'index.html', line: 3, column: 1, elementId: 'formatted-copy' };
  const formatted = remotePage.frameLocator('iframe').locator('#formatted-copy');
  await postRemote({ operation: 'begin-text', selection: formattedCopy, requestId: 'begin-formatted-copy' });
  assert.equal((await remoteReply('begin-formatted-copy')).success, true);
  await formatted.fill('Keep the new wording');
  await postRemote({ operation: 'finish-text', selection: formattedCopy, requestId: 'finish-formatted-copy' });
  assert.equal((await remoteReply('finish-formatted-copy')).success, true);
  const spanStyle = { before: { path: 'index.html', line: 3, column: 2, tagName: 'span' }, beforeClassName: 'emphasis', className: 'older-emphasis' };
  await postRemote({ operation: 'restore', requestId: 'style-detached-span', patches: [spanStyle] });
  assert.equal((await remoteReply('style-detached-span')).success, true);
  assert.equal(await formatted.textContent(), 'Keep the new wording');
  await postRemote({ operation: 'check', requestId: 'check-detached-span', patches: [spanStyle] });
  assert.equal((await remoteReply('check-detached-span')).success, true);
  assert.equal(await formatted.textContent(), 'Keep the new wording');
  await postRemote({ operation: 'cancel-text', selection: formattedCopy, requestId: 'cancel-formatted-copy' });
  assert.equal((await remoteReply('cancel-formatted-copy')).success, true);
  assert.equal(await formatted.locator('span.older-emphasis').textContent(), 'this', 'Cancel restores the current verified markup');
  await remoteBox.evaluate(element => element.ownerDocument.defaultView?.scrollTo(0, 0));
  await remoteBox.click();
  passed += 4;

  // The queued text edit is waiting for hydration of its exact source element.
  await postRemote({ operation: 'begin-text', requestId: 'awaiting-hydration' });
  await postRemote({ operation: 'gesture', width: 180, measureGeometry: true });
  await postRemote({ operation: 'measure-resize', current: true, requestId: 'release-size' });
  const releasedSize = await remoteReply('release-size');
  assert.equal(releasedSize.selection.resizedWidth, 180);
  assert.equal(await remotePage.evaluate(() => (window as any).messages.some((message: any) => message.requestId === 'awaiting-hydration')), false,
    'Releasing resize can confirm the last size before an unrelated draft command completes');
  await postRemote({ operation: 'cancel-gesture', requestId: 'release-cancel' });
  await remoteReply('release-cancel');

  await postRemote({ operation: 'gesture', x: 20, y: 12, measureGeometry: true });
  await postRemote({ operation: 'gesture', x: 40, y: 20, measureGeometry: true });
  await remotePage.waitForFunction(() => (window as any).messages.some((message: any) =>
    message.type === 'source-geometry' && message.measuredGesture && message.selection?.rect?.left === 60 && message.selection?.rect?.top === 40));
  assert.equal(await remoteBox.evaluate(element => element.getBoundingClientRect().left), 60);
  await postRemote({ operation: 'cancel-gesture', requestId: 'move-cancel' });
  await remoteReply('move-cancel');
  assert.equal(await remoteBox.evaluate(element => element.getBoundingClientRect().left), 20);
  await remotePage.close();
  passed += 3;

  const directPage = await browser.newPage();
  const directOrigin = 'http://127.0.0.1:46119';
  const directPreview = `${directOrigin}/preview?__slightnudge_session=local-drag&__slightnudge_parent=${encodeURIComponent(directOrigin)}&__slightnudge_draft=1`;
  await directPage.route(`${directOrigin}/`, route => route.fulfill({ contentType: 'text/html', body:
    `<script>window.messages=[];addEventListener('message',event=>messages.push(event.data));</script><iframe src="${directPreview}"></iframe>` }));
  await directPage.route(`${directOrigin}/preview?*`, route => route.fulfill({ contentType: 'text/html', body:
    `<section id="box" data-source-file="index.html" data-source-line="1" data-source-column="1" style="position:absolute;left:20px;top:20px;width:100px;height:48px">Preview</section>
    <script>window.__slightnudge_hydrated=true;${getSourceCanvasBridge(false, 'same-origin-import')}</script>` }));
  await directPage.goto(`${directOrigin}/`);
  await directPage.waitForFunction(() => (window as any).messages.some((message: any) => message.type === 'bridge-ready'));
  const direct = await directPage.evaluate(() => {
    const frame = document.querySelector('iframe')!;
    const preview = frame.contentWindow as any;
    const element = frame.contentDocument!.getElementById('box')!;
    const { documentId } = (window as any).messages.find((message: any) => message.type === 'bridge-ready');
    const command = { channel: 'slightnudge', session: 'local-drag', type: 'source-edit', operation: 'gesture', measureGeometry: true,
      selection: { path: 'index.html', line: 1, column: 1, elementId: 'box' } };
    const stale = preview.__slightnudgeDirectLayoutGesture('old-document', { ...command, x: 10, y: 10 });
    const foreignSession = preview.__slightnudgeDirectLayoutGesture(documentId, { ...command, session: 'old-session', x: 10, y: 10 });
    const originalLeft = element.getBoundingClientRect().left;
    const moved = preview.__slightnudgeDirectLayoutGesture(documentId, { ...command, x: 24, y: 0 });
    const movedLeft = element.getBoundingClientRect().left;
    preview.__slightnudgeDirectLayoutGesture(documentId, { ...command, operation: 'cancel-gesture' });
    const cancelledLeft = element.getBoundingClientRect().left;
    const resized = preview.__slightnudgeDirectLayoutGesture(documentId, { ...command, width: 160 });
    const resizedWidth = element.getBoundingClientRect().width;
    preview.__slightnudgeDirectLayoutGesture(documentId, { ...command, operation: 'cancel-gesture' });
    return { stale, foreignSession, moved, resized, originalLeft, movedLeft, cancelledLeft, resizedWidth, cancelledWidth: element.getBoundingClientRect().width };
  });
  assert.deepEqual(direct, { stale: false, foreignSession: false, moved: true, resized: true, originalLeft: 20, movedLeft: 44, cancelledLeft: 20, resizedWidth: 160, cancelledWidth: 100 });
  await directPage.close();
  passed += 3;
  passed++;
  console.log(`PASS: ${passed} source-rendered bridge cases`);
} finally { await browser.close(); }
