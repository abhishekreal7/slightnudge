import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { getSourceCanvasBridge } from '../lib/slightnudge/source-canvas-bridge';

const browser = await chromium.launch();
try {
  for (const legacy of [false, true]) {
    const page = await browser.newPage();
    const rules = (x: number, y: number) => { const selector = `.translate-x-\\[${x}px\\].translate-y-\\[${y}px\\]`; return legacy ? `${selector}{transform:translate(${x}px,${y}px)}` : `${selector}{translate:${x}px ${y}px}`; };
    await page.route('http://127.0.0.1:46113/**', route => route.fulfill({ contentType: 'text/html', body: route.request().url().includes('/frame') ? `<style>body{margin:0}h1{margin:0;width:100px;height:30px}.custom{transform:rotate(12deg)}${rules(4, 8)}</style><h1 class="translate-x-[4px] translate-y-[8px]" data-source-file="page.tsx" data-source-line="1" data-source-column="1">Move</h1><script>window.__slightnudge_hydrated=true;document.querySelector('h1')['__reactFiber$fixture']={};${getSourceCanvasBridge(true, 'sample')}</script>` : '<iframe src="/frame?__slightnudge_session=test&__slightnudge_parent=http://127.0.0.1:46113&__slightnudge_draft=1"></iframe><script>window.messages=[];addEventListener("message",e=>messages.push(e.data))</script>' }));
    await page.goto('http://127.0.0.1:46113/'); const frame = page.frames()[1]; await frame.locator('h1').click(); await page.waitForFunction(() => (window as any).messages.some((message: any) => message.type === 'source-selection'));
    const selection = await page.evaluate(() => (window as any).messages.find((message: any) => message.type === 'source-selection').selection); let count = 0;
    const command = async (operation: string, extra = {}) => { const requestId = String(++count); await page.evaluate(data => (document.querySelector('iframe') as HTMLIFrameElement).contentWindow!.postMessage(data, location.origin), { channel: 'slightnudge', session: 'test', type: 'source-edit', requestId, operation, selection, ...extra }); await page.waitForFunction(id => (window as any).messages.some((message: any) => message.type === 'edit-result' && message.requestId === id), requestId); return page.evaluate(id => (window as any).messages.find((message: any) => message.type === 'edit-result' && message.requestId === id), requestId); };
    for (const [x, y] of [[24, 20], [40, 32]]) { assert.equal((await command('gesture', { x, y })).success, true); const rect = await frame.locator('h1').boundingBox(); const offset = await page.locator('iframe').boundingBox(); assert.ok(rect && offset); assert.ok(Math.abs(rect.x - offset.x - 2 - x) < 1); assert.ok(Math.abs(rect.y - offset.y - 2 - y) < 1); }
    assert.equal((await command('cancel-gesture')).success, true);
    assert.equal((await command('preview', { kind: 'move', x: 24, y: 20, value: 'translate-x-[24px] translate-y-[20px]', css: rules(24, 20) })).success, true);
    assert.equal((await command('restore', { patches: [] })).success, true);
    const transitions = await frame.addStyleTag({ content: 'h1{transition:translate 2s,transform 2s}' });
    const heading = frame.locator('h1');
    const inline = await heading.getAttribute('style');
    assert.equal((await command('gesture', { x: 40, y: 32 })).success, true);
    const position = await heading.evaluate(element => ({ x: element.getBoundingClientRect().x, y: element.getBoundingClientRect().y }));
    assert.ok(Math.abs(position.x - 40) < 1 && Math.abs(position.y - 32) < 1, 'Project transitions must not lag behind an active gesture');
    const finished = await command('preview', { kind: 'move', x: 24, y: 20, value: 'translate-x-[24px] translate-y-[20px]', css: rules(24, 20) });
    assert.equal(finished.success, true, finished.reason);
    assert.equal(await heading.getAttribute('style'), inline, 'The accepted preview must release the gesture’s inline styles');

    const at = () => heading.evaluate(element => ({ x: Math.round(element.getBoundingClientRect().x), y: Math.round(element.getBoundingClientRect().y) }));
    assert.equal((await command('gesture', { x: 40, y: 32, holdMoveId: 1 })).success, true);
    assert.equal((await command('gesture', { x: 56, y: 48, holdMoveId: 2 })).success, true);
    assert.deepEqual(await at(), { x: 56, y: 48 });
    assert.equal(await heading.getAttribute('style'), inline, 'Dropped moves leave the source inline styles intact');
    const earlier = await command('preview', { kind: 'move', x: 40, y: 32, styleIntentId: 1,
      selection: { ...selection, className: 'translate-x-[24px] translate-y-[20px]' }, value: 'translate-x-[40px] translate-y-[32px]', css: rules(40, 32) });
    assert.equal(earlier.success, true, earlier.reason);
    assert.deepEqual(await at(), { x: 56, y: 48 }, 'An earlier CSS commit leaves the newer drop visible');
    const latest = await command('preview', { kind: 'move', x: 56, y: 48, styleIntentId: 2,
      selection: { ...selection, className: 'translate-x-[40px] translate-y-[32px]' }, value: 'translate-x-[56px] translate-y-[48px]', css: rules(56, 48) });
    assert.equal(latest.success, true, latest.reason);
    assert.deepEqual(await at(), { x: 56, y: 48 });
    assert.equal(await heading.getAttribute('data-slightnudge-style-intent'), null);

    await transitions.evaluate(style => style.parentNode?.removeChild(style));
    assert.equal((await command('restore', { patches: [] })).success, true);
    if (!legacy) {
      const override = await frame.addStyleTag({ content: 'h1[class*="24px"]{width:200px;translate:24% 20px!important}' });
      const rejected = await command('preview', { kind: 'move', x: 24, y: 20, value: 'translate-x-[24px] translate-y-[20px]', css: rules(24, 20) });
      assert.equal(rejected.success, false, 'A numeric percentage must not be accepted as a pixel offset');
      assert.equal(await frame.locator('h1').getAttribute('class'), 'translate-x-[4px] translate-y-[8px]');
      await override.evaluate(style => style.parentNode?.removeChild(style));
      const scale = await frame.addStyleTag({ content: 'h1{scale:1.2}' });
      assert.equal((await command('gesture', { x: 24, y: 20 })).success, false, 'Independent CSS scale must refuse Free Move');
      await scale.evaluate(style => style.parentNode?.removeChild(style));
    }
    await frame.locator('h1').evaluate(element => { element.classList.add('custom'); (element as HTMLElement).style.setProperty('transform', 'rotate(12deg)', 'important'); });
    assert.equal((await command('gesture', { x: 24, y: 20 })).success, false, 'Custom transforms must be refused before a gesture');
    await page.close();
  }
  console.log('PASS move CSS compatibility: imported bridge supports individual translate and legacy matrix transforms, consecutive gestures do not double offsets, exact cancel/preview, custom transforms refused');
} finally { await browser.close(); }
