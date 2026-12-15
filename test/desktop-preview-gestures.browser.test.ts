import assert from 'node:assert/strict';
import { chromium, type Locator } from 'playwright';
import { exactFontSizeStep } from '../components/slightnudge/text-size-scrubber';
import { CORNER_RADIUS_ICON_PATHS, CORNER_RADIUS_ICON_STROKE, FONT_SIZE_ICON_PATHS, MOVE_ICON_PATHS, type DesktopGestureEvent, type DesktopGestureModel } from '../lib/slightnudge/desktop-gesture-contract';
import { getProjectPreviewBridge } from '../lib/slightnudge/project-preview-bridge';

const parent = 'http://127.0.0.1:46320';
const preview = 'http://127.0.0.1:46321';
const url = `${preview}/?__slightnudge_session=desktop&__slightnudge_parent=${encodeURIComponent(parent)}&__slightnudge_draft=1`;
const browser = await chromium.launch({ args: ['--disable-gpu'] });
try {
  const page = await browser.newPage({ viewport: { width: 900, height: 700 } });
  await page.route(`${parent}/`, route => route.fulfill({ contentType: 'text/html', body: `
    <script>window.reports=[]; addEventListener('message', event => window.reports.push(event.data));</script>
    <iframe title="Project" style="width:800px;height:620px;border:0" src="${url.replaceAll('&','&amp;')}"></iframe>` }));
  await page.route(`${preview}/**`, route => route.fulfill({ contentType: 'text/html', body: `
    <style>main { padding: 32px 55px; } p { width:200px; height:72px; margin:0 0 20px;
      background:#dceee3; border-radius:8px; font-size:20px; }
      @layer project { #sample.transition-fixture > #detail { transition:width 1s linear!important; } }</style>
    <main><p data-source-file="index.html" data-source-line="1" data-source-column="1">First item</p>
    <p id="sample" style="position:relative" data-source-file="index.html" data-source-line="2" data-source-column="1">Selected item
      <span id="detail" style="position:absolute;right:16px;bottom:12px" data-source-file="index.html" data-source-line="4" data-source-column="1">Detail</span>
    </p>
    <p data-source-file="index.html" data-source-line="3" data-source-column="1">Last item</p>
    <ul><li id="list-label" data-source-file="index.html" data-source-line="5" data-source-column="1"><strong id="emphasis-label" data-source-file="index.html" data-source-line="6" data-source-column="1" onpointerup="event.stopPropagation()">Available now</strong></li></ul></main>
    <div id="wrap-owner" style="width:212px;margin-left:55px;text-align:center;font:700 28px/1.2 Arial"><span id="wrapped" data-source-file="index.html" data-source-line="7" data-source-column="1">For Real Estate Pros</span></div>
    <script>window.__slightnudge_hydrated=true; ${getProjectPreviewBridge('desktop-test')}</script>` }));
  await page.goto(parent);
  const messages = () => page.evaluate(() => (window as unknown as { reports: {
    type: string; documentId?: string; requestId?: string; success?: boolean; reason?: string; range?: { start: number; end: number; text: string };
    gestureEvent?: DesktopGestureEvent; selection?: { key: string; elementId?: string; styleVerified?: boolean };
  }[] }).reports);
  await page.waitForFunction(() => (window as any).reports.some((report: any) => report.type === 'bridge-ready'));
  const documentId = (await messages()).find(report => report.type === 'bridge-ready')?.documentId;
  assert.ok(documentId);
  await page.locator('iframe').evaluate((iframe: HTMLIFrameElement, preview) => {
    iframe.contentWindow!.postMessage({ channel: 'slightnudge', session: 'desktop', type: 'bridge-ack' }, preview);
  }, preview);
  const frame = page.frameLocator('iframe[title="Project"]');
  const sample = frame.locator('#sample');
  const box = await sample.boundingBox();
  assert.ok(box);
  await page.mouse.move(box.x + 36, box.y + 18);
  await page.mouse.down();
  await page.waitForFunction(() => (window as any).reports.some((report: any) => report.type === 'source-selection'));
  const key = (await messages()).find(report => report.type === 'source-selection')?.selection?.key;
  assert.ok(key);
  const siblings = await frame.locator('p').evaluateAll(items => items.map(item => {
    const { left, top, width, height } = item.getBoundingClientRect();
    return { rect: { left, top, width, height }, name: item.textContent ?? '' };
  }));
  const model: DesktopGestureModel = {
    id: 1, key, selection: { path: 'index.html', line: 2, column: 1, elementId: 'sample' }, scale: 1,
    clip: { left: 0, top: 0, width: 800, height: 620 }, siblings: [], paddedOutline: false, textOutline: false, widthOnlyHeight: false,
    move: { free: false, canTranslate: true, base: { x: 0, y: 0 }, title: 'Move', order: { siblingsInOrder: siblings, selfIndex: 1, isFlexRow: false, isGrid: false } },
    radius: { inset: 16, initial: 8, max: 36 }, toolbarRadius: { initial: 8, max: 36, bounds: { left: 320, top: 135, width: 56, height: 22 } },
    fontSize: exactFontSizeStep(20),
  };
  const configure = (model: DesktopGestureModel) => page.locator('iframe').evaluate((iframe: HTMLIFrameElement, args) => {
    iframe.contentWindow!.postMessage({ channel: 'slightnudge', type: 'source-edit', session: 'desktop', operation: 'desktop-gesture-controls',
      documentId: args.documentId, model: args.model }, args.preview);
  }, { documentId, model, preview });
  const line = { path: 'index.html', line: 1, column: 1 };
  const command = (operation: string, extra: Record<string, unknown> = {}) => page.locator('iframe').evaluate((iframe: HTMLIFrameElement, args) => {
    iframe.contentWindow!.postMessage({ channel: 'slightnudge', session: 'desktop', type: 'source-edit', operation: args.operation,
      documentId: args.documentId, selection: args.line, ...args.extra }, args.preview);
  }, { documentId, preview, operation, line, extra });
  const result = async (requestId: string) => {
    await page.waitForFunction(id => (window as any).reports.some((entry: any) => entry.requestId === id), requestId);
    const reply = (await messages()).find(entry => entry.requestId === requestId);
    assert.ok(reply, `Missing reply for ${requestId}`);
    assert.equal(reply.success, true, reply.reason ?? requestId);
  };
  await configure(model);

  const desktopControl = (name: string) => frame.locator(`[data-sn-desktop-control="${name}"]`);
  await desktopControl('fontSize').waitFor();
  await page.mouse.up();
  await sample.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal((await messages()).filter(report => report.type === 'selection-cleared').length, 0,
    'Mounting controls before pointer release preserves the source picked on pointerdown');
  assert.ok(await desktopControl('fontSize').isVisible());
  await page.mouse.click(box.x + 36, box.y + 18);
  await page.waitForFunction(() => (window as any).reports.some((report: any) => report.type === 'text-request'));
  assert.equal((await messages()).filter(report => report.type === 'text-request').length, 1,
    'Two separate clicks open text even if the size scrubber mounts between them');
  const radiusIcon = desktopControl('radius').locator('svg');
  assert.deepEqual(await radiusIcon.locator('path').evaluateAll(paths => paths.map(path => path.getAttribute('d'))), CORNER_RADIUS_ICON_PATHS);
  assert.equal(await radiusIcon.getAttribute('stroke-width'), String(CORNER_RADIUS_ICON_STROKE));
  assert.deepEqual(await desktopControl('move').locator('svg path').evaluateAll(paths => paths.map(path => path.getAttribute('d'))), MOVE_ICON_PATHS);
  const moveFace = desktopControl('move').locator('.face');
  const faceStyle = await moveFace.evaluate(node => {
    const style = getComputedStyle(node);
    const icon = node.querySelector('svg')!.getBoundingClientRect();
    return { width: style.width, height: style.height, radius: style.borderTopLeftRadius,
      edge: style.borderBottomWidth, border: style.borderTopColor, glyph: icon.width };
  });
  assert.deepEqual(faceStyle, { width: '36px', height: '20px', radius: '5px', edge: '0px', border: 'rgb(12, 203, 139)', glyph: 15 });
  assert.deepEqual(await desktopControl('fontSize').locator('svg path').evaluateAll(paths => paths.map(path => path.getAttribute('d'))), FONT_SIZE_ICON_PATHS);
  async function hold(handle: Locator, dx: number, dy: number) {
    await handle.waitFor();
    const position = await handle.boundingBox();
    assert.ok(position);
    const x = position.x + position.width / 2, y = position.y + position.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 3 });
  }
  for (const [control, dx, dy, property] of [
    ['radius', 16, 12, 'borderRadius'], ['toolbarRadius', 18, 0, 'borderRadius'], ['fontSize', 0, 21, 'fontSize'],
  ] as const) {
    const cssValue = () => sample.evaluate((node, property) => getComputedStyle(node)[property], property);
    const initial = await cssValue();
    await hold(desktopControl(control), dx, dy);
    assert.notEqual(await cssValue(), initial, `${control} applies changes before a release with no parent gesture command`);
    await page.keyboard.press('Escape');
    await page.mouse.up();
    assert.equal(await cssValue(), initial, 'Escape restores the layout');
    assert.equal((await messages()).filter(report => report.type === 'selection-cleared').length, 0, 'Releasing after Escape preserves the selected element');
  }

  const startsBeforeText = (await messages()).filter(report => report.gestureEvent?.type === 'start').length;
  const beforeTextClicks = (await messages()).length;
  await desktopControl('fontSize').dblclick();
  await page.waitForFunction(index => (window as any).reports.slice(index).some((report: any) => report.type === 'text-request'), beforeTextClicks);
  assert.equal((await messages()).slice(beforeTextClicks).filter(report => report.type === 'text-request').length, 1);
  assert.equal((await messages()).filter(report => report.gestureEvent?.type === 'start').length, startsBeforeText,
    'A text double-click does not start a layout gesture');

  await hold(desktopControl('move'), 0, 100);
  await page.mouse.up();
  await page.waitForFunction(() => (window as any).reports.some((report: any) => report.gestureEvent?.type === 'finish' && report.gestureEvent?.result?.kind === 'move'));
  const finish = (await messages()).find(report => report.gestureEvent?.type === 'finish' && report.gestureEvent.result?.kind === 'move')?.gestureEvent;
  assert.equal(finish?.type, 'finish');
  assert.equal(finish.result?.kind, 'move');
  assert.equal(finish.result.dropIndex, 2, 'Flow reorder computes its destination in the preview');

  const freeMove = { ...model.move!, free: true };
  await configure({ ...model, id: 2, move: freeMove, fontSize: undefined, paddedOutline: true, textOutline: true });
  const move = desktopControl('move');
  await move.locator('xpath=self::*[@data-free]').waitFor();
  const beforeMove = await sample.boundingBox();
  assert.ok(beforeMove);
  const chrome = frame.locator('[data-sn-desktop-canvas] .selectionChrome');
  const chromeHost = frame.locator('[data-sn-desktop-canvas]');
  assert.deepEqual(await chromeHost.evaluate(node => ({ width: node.clientWidth, height: node.clientHeight })),
    { width: 0, height: 0 }, 'An editor control cannot allocate a paint layer the size of the iframe');
  const outline = chrome.locator('.outline');
  const beforeOutline = await outline.boundingBox();
  assert.ok(beforeOutline && beforeOutline.width > beforeMove.width && beforeOutline.width < beforeMove.width + 32);
  await hold(move, 42, 23);
  const feedback = frame.locator('[data-sn-desktop-canvas] .feedback');
  const assertReadoutClear = async () => {
    await feedback.waitFor();
    const [label, box] = await Promise.all([feedback.boundingBox(), sample.boundingBox()]);
    assert.ok(label && box);
    const overlapWidth = Math.min(label.x + label.width, box.x + box.width) - Math.max(label.x, box.x);
    const overlapHeight = Math.min(label.y + label.height, box.y + box.height) - Math.max(label.y, box.y);
    assert.ok(overlapWidth <= .5 || overlapHeight <= .5,
      `The drag readout obscures the selection: ${JSON.stringify({ label, box })}`);
  };
  await assertReadoutClear();
  const tightClip = await sample.evaluate(element => {
    const { left, top, width, height } = element.getBoundingClientRect();
    return { left, top, width, height };
  });
  const moveModel = { ...model, id: 2, move: freeMove, fontSize: undefined, paddedOutline: true, textOutline: true };
  await configure({ ...moveModel, clip: tightClip });
  await feedback.waitFor({ state: 'hidden' });
  await configure(moveModel);
  await assertReadoutClear();
  const [moved, tab, movedOutline, chromeSize] = await Promise.all([
    sample.boundingBox(), move.locator('.face').boundingBox(), outline.boundingBox(),
    chrome.evaluate(node => {
      const { width, height } = node.getBoundingClientRect();
      return { width, height };
    }),
  ]);
  assert.ok(moved && tab && moved.x > beforeMove.x + 25);
  assert.deepEqual(chromeSize, { width: 0, height: 0 }, 'Translating the controls does not move a viewport-sized layer');
  assert.ok(movedOutline);
  assert.ok(Math.abs((movedOutline.x - beforeOutline.x) - (moved.x - beforeMove.x)) < 1, 'The bounded outline tracks the live page geometry');
  assert.ok(Math.abs(tab.x + tab.width / 2 - moved.x - moved.width / 2) < 2, 'The attached tab follows the live translation');
  assert.equal(await sample.evaluate(node => node.style.willChange), 'transform');
  const movingAncestor = await sample.evaluate(async node => {
    const parent = node.parentElement!;
    const face = document.querySelector('[data-sn-desktop-canvas]')!.shadowRoot!.querySelector('.move .face')!;
    const detail = node.querySelector('#detail')!;
    const relativeLeft = detail.getBoundingClientRect().left - node.getBoundingClientRect().left;
    let gap = 0;
    let childGap = 0;
    for (const x of [12, 27, 8, 42, 0]) {
      await new Promise<void>(resolve => requestAnimationFrame(() => {
        parent.style.translate = `${x}px 9px`;
        setTimeout(resolve, 0);
      }));
      const box = node.getBoundingClientRect(), tab = face.getBoundingClientRect();
      gap = Math.max(gap, Math.abs(tab.left + tab.width / 2 - box.left - box.width / 2));
      childGap = Math.max(childGap, Math.abs(detail.getBoundingClientRect().left - box.left - relativeLeft));
    }
    parent.style.removeProperty('translate');
    return { gap, childGap };
  });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  assert.deepEqual(await sample.boundingBox(), beforeMove);
  assert.equal(await sample.evaluate(node => node.style.willChange), '', 'Cancel restores the original style, including the rendering hint');

  await configure({ ...model, id: 3 });
  const fontSize = desktopControl('fontSize');
  await fontSize.waitFor();
  await page.keyboard.press('Tab');
  await fontSize.focus();
  const focus = await fontSize.evaluate(node => ({ outline: getComputedStyle(node).outlineStyle, icon: getComputedStyle(node.querySelector('svg')!).display }));
  assert.deepEqual(focus, { outline: 'none', icon: 'block' }, 'Keyboard focus shows a font-size indicator without outlining the text body');
  const detail = await frame.locator('#detail').boundingBox();
  assert.ok(detail);
  await page.mouse.click(detail.x + detail.width / 2, detail.y + detail.height / 2);
  await page.waitForFunction(() => (window as any).reports.some((report: any) => report.type === 'source-selection' && report.selection?.elementId === 'detail'));

  await sample.click({ position: { x: 15, y: 10 } });
  await configure({ ...model, id: 4, move: freeMove, touch: { compact: false, tiny: false } });
  await frame.locator('[data-sn-touch-controls]').waitFor({ state: 'attached' });
  await move.waitFor();
  assert.equal(await frame.locator('[data-sn-desktop-canvas] .outline').isVisible(), false, 'Touch grips never add an outline over the native one');
  const touch = await page.context().newCDPSession(page);
  await touch.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  const grip = await move.boundingBox();
  assert.ok(grip);
  const finger = { x: grip.x + grip.width / 2, y: grip.y + grip.height / 2, id: 1 };
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [finger] });
  try {
    await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...finger, x: finger.x + 24, y: finger.y + 24 }] });
    await assertReadoutClear();
    assert.ok(await frame.locator('[data-sn-desktop-canvas] .touchShield').evaluate(node => {
      const box = node.getBoundingClientRect();
      return box.left === 0 && box.top === 0 && box.width === innerWidth && box.height === innerHeight;
    }), 'The touch shield still covers the iframe when the controls host has no box');
  } finally {
    await touch.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
    await touch.send('Emulation.setTouchEmulationEnabled', { enabled: false });
    await touch.detach();
  }

  const resize: NonNullable<DesktopGestureModel['resize']> = {
    layout: { centered: false, anchorRight: false, needsAutoMargins: false, outOfFlow: false, left: 0, marginLeft: 0, widthInset: 0, rem: 16,
      resize: { width: 'width', centered: false, anchorRight: false, aspectFromWidth: false } },
    plans: { e: { property: 'width', axis: 'width', scope: '', centered: false, ratioLocked: false, authored: '' } },
    labels: { e: 'Resize width from right' }, lockedAspect: false,
  };
  await configure({ ...model, id: 5, resize });
  const edge = desktopControl('e');
  await edge.waitFor();
  await configure({ ...model, id: 50, resize, clip: { ...model.clip, width: 210 } });
  await edge.waitFor({ state: 'hidden' });
  await page.waitForFunction(() => (window as any).reports.some((report: any) => report.gestureEvent?.modelId === 50 &&
    report.gestureEvent.type === 'controls' && report.gestureEvent.controls.includes('e')));
  await configure({ ...model, id: 51, resize });
  await edge.waitFor();
  await sample.evaluate(node => {
    node.style.containerType = 'inline-size';
    const child = node.querySelector<HTMLElement>('#detail')!;
    child.style.width = '50cqw';
    void child.offsetWidth;
    node.classList.add('transition-fixture');
  });
  const nestedGeometry = () => sample.evaluate(node => {
    const child = node.querySelector('#detail')!;
    return { parent: node.getBoundingClientRect().width, child: child.getBoundingClientRect().width,
      transition: getComputedStyle(child).transitionProperty };
  });
  await hold(edge, 48, 0);
  await assertReadoutClear();
  const nestedResize = await nestedGeometry();
  await page.keyboard.press('Escape');
  await page.mouse.up();
  const nestedCancel = await nestedGeometry();
  const geometryFailures = [
    movingAncestor.gap < 1.5 && movingAncestor.childGap < .5 ? null : `Move drift with a moving ancestor: ${JSON.stringify(movingAncestor)}`,
    nestedResize.parent > 220 && Math.abs(nestedResize.child * 2 - nestedResize.parent) < 1 ? null : `Nested resize lag: ${JSON.stringify(nestedResize)}`,
    nestedCancel.parent === 200 && nestedCancel.child === 100 && nestedCancel.transition === 'width' ? null : `Nested resize cancel: ${JSON.stringify(nestedCancel)}`,
  ].filter(Boolean);
  assert.deepEqual(geometryFailures, [], 'The preview geometry and handles stay synchronized while manipulating nested content');

  await hold(edge, 48, 0);
  await page.mouse.up();
  await command('measure-resize', { selection: model.selection, current: true, holdResizeId: 200, requestId: 'hold-nested-size' });
  await result('hold-nested-size');
  assert.deepEqual(await nestedGeometry(), { parent: 248, child: 124, transition: 'none' });
  await command('preview', { selection: model.selection, kind: 'style', layoutDeclarations: { width: '248px' },
    resizeAxis: 'width', styleIntentId: 200, requestId: 'commit-nested-size' });
  await result('commit-nested-size');
  assert.deepEqual(await nestedGeometry(), { parent: 248, child: 124, transition: 'width' },
    'Staging the resize keeps the final child geometry and restores its authored transition');
  await sample.evaluate(node => {
    const child = node.querySelector<HTMLElement>('#detail')!;
    child.style.removeProperty('width');
  });
  await command('discard', { selection: model.selection, requestId: 'discard-nested-size' });
  await result('discard-nested-size');
  await sample.evaluate(node => {
    node.classList.remove('transition-fixture');
    node.style.removeProperty('container-type');
  });

  await page.keyboard.press('Tab');
  await edge.focus();
  const resizeFocus = await edge.evaluate(node => ({ visible: node.matches(':focus-visible'), outline: getComputedStyle(node).outlineStyle,
    dotShadow: getComputedStyle(node.querySelector('.dot')!).boxShadow }));
  assert.equal(resizeFocus.visible, true);
  assert.equal(resizeFocus.outline, 'none', 'The resize hit area does not draw a focus rectangle');
  assert.match(resizeFocus.dotShadow, /rgb\(5, 150, 105\)/, 'Keyboard focus stays visible on the dot');
  const beforeDot = await edge.locator('.dot').boundingBox();
  assert.ok(beforeDot);
  const x = beforeDot.x + beforeDot.width / 2, y = beforeDot.y + beforeDot.height / 2;
  await page.mouse.move(x, y);
  await sample.evaluate(node => {
    node.style.width = '184px';
    window.dispatchEvent(new Event('resize'));
  });
  const afterDot = await edge.locator('.dot').boundingBox();
  assert.ok(afterDot && Math.abs(beforeDot.x - afterDot.x - 16) < 1, 'The dot follows the live edge');
  await page.mouse.down();
  await page.mouse.move(x + 32, y, { steps: 4 });
  assert.ok((await sample.boundingBox())!.width > 200, 'The hovered grip remains draggable after its edge shifts');
  await page.keyboard.press('Escape');
  await page.mouse.up();
  assert.equal((await sample.boundingBox())!.width, 184);

  // Multiple input samples can arrive between paints. Only the newest
  // frame-local pointer position should perform project layout work.
  await sample.evaluate(element => {
    window.addEventListener('pointerdown', press => {
      requestAnimationFrame(() => {
        const style = (element as HTMLElement).style;
        const measure = element.getBoundingClientRect;
        let geometryReads = 0;
        Object.defineProperty(element, 'getBoundingClientRect', { configurable: true, value() {
          geometryReads++;
          return measure.call(element);
        } });
        for (const [type, dx] of [['pointermove', 12], ['pointermove', 30], ['pointerrawupdate', 150]] as const) {
          window.dispatchEvent(new PointerEvent(type, {
            pointerId: press.pointerId, pointerType: press.pointerType, buttons: 1,
            clientX: press.clientX + dx, clientY: press.clientY, ctrlKey: true,
          }));
        }
        const beforePaint = style.width;
        requestAnimationFrame(() => {
          Reflect.deleteProperty(element, 'getBoundingClientRect');
          element.setAttribute('data-test-resize-reads', String(geometryReads));
          element.setAttribute('data-test-resize-batch', `${beforePaint}/${style.width}`);
        });
      });
    }, { once: true, capture: true });
  });
  const gripBox = (await edge.boundingBox())!;
  await page.mouse.move(gripBox.x + gripBox.width / 2, gripBox.y + gripBox.height / 2);
  await page.mouse.down();
  await frame.locator('#sample[data-test-resize-batch]').waitFor({ timeout: 5000 });
  const batch = await sample.getAttribute('data-test-resize-batch');
  const geometryReads = await sample.getAttribute('data-test-resize-reads');
  const treeReportsBefore = (await messages()).filter(report => report.type === 'source-tree').length;
  await sample.evaluate(async () => {
    // A wrapped line can grow the iframe and fire resize while its handle is held.
    for (let index = 0; index < 3; index++) window.dispatchEvent(new Event('resize'));
    await new Promise(requestAnimationFrame);
  });
  const treesDuringDrag = (await messages()).filter(report => report.type === 'source-tree').length;
  await page.keyboard.press('Escape');
  await page.mouse.up();
  assert.equal(batch, '184px/214px', 'Use at most one layout update per paint with frame-local pointer events');
  assert.equal(geometryReads, '1', 'Writing a resize sample must not trigger a second measurement in the same frame');
  assert.equal(treesDuringDrag, treeReportsBefore, 'Frame resizes do not rebuild the project layer tree during a drag');
  await page.waitForFunction(count => (window as any).reports.filter((report: any) => report.type === 'source-tree').length === count + 1, treeReportsBefore);

  await page.mouse.move(790, 600);
  await page.locator('iframe').evaluate((iframe: HTMLIFrameElement, preview) => {
    iframe.contentWindow!.postMessage({ channel: 'slightnudge', session: 'desktop', type: 'bridge-ack', measuredSelection: true }, preview);
  }, preview);
  const measureMotion = () => sample.evaluate(async node => {
    const dot = document.querySelector('[data-sn-desktop-canvas]')!.shadowRoot!.querySelector('[data-resize-handle=e] .dot')!;
    const start = node.getBoundingClientRect().left;
    const animation = node.animate([{ transform: 'none' }, { transform: 'translate(120px, 32px)' }],
      { duration: 600, fill: 'forwards' });
    let distance = 0;
    let maxGap = 0;
    do {
      await new Promise(requestAnimationFrame);
      const rect = node.getBoundingClientRect();
      const handle = dot.getBoundingClientRect();
      distance = Math.max(distance, rect.left - start);
      maxGap = Math.max(maxGap, Math.hypot(handle.left + handle.width / 2 - (rect.right - 1),
        handle.top + handle.height / 2 - (rect.top + rect.height / 2)));
    } while (animation.playState === 'running');
    animation.cancel();
    let scriptGap = 0;
    for (let step = 1; step <= 8; step++) {
      await new Promise<void>(resolve => requestAnimationFrame(() => {
        node.style.translate = `${step * 12}px`;
        setTimeout(resolve, 0);
      }));
      const handle = dot.getBoundingClientRect();
      scriptGap = Math.max(scriptGap, Math.abs(handle.left + handle.width / 2 - (node.getBoundingClientRect().right - 1)));
    }
    node.style.translate = '';
    await new Promise(requestAnimationFrame);
    return { distance, maxGap, scriptGap };
  });
  for (const resizing of [false, true]) {
    if (resizing) await hold(edge, 28, 0);
    const motion = await measureMotion();
    if (resizing) {
      await page.keyboard.press('Escape');
      await page.mouse.up();
    }
    const phase = resizing ? 'while resizing' : 'while selected';
    assert.ok(motion.distance > 100 && motion.maxGap < 1.5, `Resize dot follows in-preview animation ${phase}: ${JSON.stringify(motion)}`);
    assert.ok(motion.scriptGap < 1.5, `Resize dot follows script motion in the same frame ${phase}: ${JSON.stringify(motion)}`);
  }

  await sample.evaluate(node => {
    node.style.backdropFilter = 'blur(12px)';
    const scrim = document.createElement('div');
    scrim.id = 'preview-budget-scrim';
    scrim.style.cssText = 'position:fixed;left:400px;top:20px;width:320px;height:120px;pointer-events:none;backdrop-filter:blur(24px)';
    const child = document.createElement('div');
    child.style.cssText = 'position:fixed;left:12px;top:15px;width:15px;height:12px';
    scrim.append(child);
    document.body.append(scrim);
    const bar = document.createElement('nav');
    bar.id = 'preview-budget-bar';
    bar.style.cssText = 'position:fixed;left:400px;top:310px;width:320px;height:65px;pointer-events:none;backdrop-filter:blur(20px)';
    document.body.append(bar);
    const offscreen = document.createElement('div');
    offscreen.id = 'preview-budget-offscreen';
    offscreen.style.cssText = 'position:fixed;left:400px;top:510px;width:320px;height:80px;pointer-events:none;backdrop-filter:blur(24px)';
    document.body.append(offscreen);
    const decoration = document.createElement('div');
    decoration.id = 'preview-budget-decoration';
    decoration.style.cssText = 'position:fixed;left:400px;top:180px;width:320px;height:120px;pointer-events:none;filter:blur(16px)';
    document.body.append(decoration);
    const largeDecoration = document.createElement('div');
    largeDecoration.id = 'preview-budget-large-decoration';
    largeDecoration.style.cssText = 'position:fixed;left:360px;top:120px;width:400px;height:300px;pointer-events:none;filter:blur(48px)';
    document.body.append(largeDecoration);
    const requestFrame = window.requestAnimationFrame.bind(window);
    let lastTime = 0;
    let syntheticTime = performance.now();
    let frameNumber = 0;
    let simulateFrameMisses = false;
    window.requestAnimationFrame = callback => requestFrame(time => {
      if (time !== lastTime) {
        // Repeated wrap points can miss a refresh despite smooth frames between them.
        syntheticTime += simulateFrameMisses && ++frameNumber % 7 === 0 ? 34 : 16;
        lastTime = time;
      }
      callback(syntheticTime);
    });
    scrim.addEventListener('test-frame-misses', () => { simulateFrameMisses = true; });
    scrim.addEventListener('stop-test-frame-misses', () => { simulateFrameMisses = false; });
    scrim.addEventListener('restore-test-clock', () => { window.requestAnimationFrame = requestFrame; });
  });
  const scrim = frame.locator('#preview-budget-scrim');
  const bar = frame.locator('#preview-budget-bar');
  const offscreen = frame.locator('#preview-budget-offscreen');
  const decoration = frame.locator('#preview-budget-decoration');
  const largeDecoration = frame.locator('#preview-budget-large-decoration');
  const blur = () => scrim.evaluate(node => getComputedStyle(node).backdropFilter);
  const positionedChild = () => scrim.locator('div').boundingBox();
  const originalChild = await positionedChild();
  await command('select', { requestId: 'prepare-other-selection' });
  await result('prepare-other-selection');
  await command('select', { selection: model.selection, requestId: 'prepare-resize-selection' });
  await result('prepare-resize-selection');
  await configure({ ...model, id: 52, resize, clip: { ...model.clip, height: 450 } });
  await frame.locator('style[data-sn-preview-backdrop-budget-rules]').waitFor({ state: 'attached' });
  await sample.evaluate(() => new Promise<void>(resolve => {
    requestIdleCallback(() => requestIdleCallback(() => resolve(), { timeout: 250 }), { timeout: 250 });
  }));
  assert.equal(await blur(), 'blur(24px)', 'Frame pressure alone preserves the idle backdrop');
  await configure({ ...model, id: 53, resize, move: { ...model.move!, free: true }, clip: { ...model.clip, height: 450 } });
  const moveOrigin = (await desktopControl('move').boundingBox())!;
  const moveX = moveOrigin.x + moveOrigin.width / 2, moveY = moveOrigin.y + moveOrigin.height / 2;
  await page.mouse.move(moveX, moveY);
  await page.mouse.down();
  assert.equal(await blur(), 'blur(24px)', 'Pressing the Move handle preserves the backdrop');
  await sample.evaluate(node => {
    const bar = document.querySelector('#preview-budget-bar')!;
    let paintedFirst = false;
    const observer = new MutationObserver(() => {
      if (bar.hasAttribute('data-sn-preview-backdrop-budget')) {
        bar.setAttribute('data-test-move-painted-first', String(paintedFirst));
        observer.disconnect();
      } else if (node.style.translate) {
        requestAnimationFrame(() => { paintedFirst = true; });
      }
    });
    observer.observe(node, { attributes: true, attributeFilter: ['style'] });
    observer.observe(bar, { attributes: true, attributeFilter: ['data-sn-preview-backdrop-budget'] });
  });
  await page.mouse.move(moveX + 32, moveY + 20);
  await frame.locator('#preview-budget-bar[data-test-move-painted-first]').waitFor({ timeout: 5000 });
  assert.equal(await bar.getAttribute('data-test-move-painted-first'), 'true', 'Move paints the new position before simplifying a backdrop');
  assert.equal(await blur(), 'blur(24px)', 'A smooth preview does not rebuild contextual backdrop layers at the start of Move');
  assert.equal(await bar.evaluate(node => getComputedStyle(node).backdropFilter), 'none', 'A contextual backdrop must not block simplifying an independent blur during Move');
  assert.equal(await bar.evaluate(node => getComputedStyle(node).willChange), 'auto', 'Simplifying an independent Move backdrop does not require a new layer hint');
  assert.equal(await offscreen.getAttribute('data-sn-preview-backdrop-budget'), null, 'Move preserves blur outside the visible canvas');
  // The first sample establishes the outline's base box, and the next one translates it.
  await page.mouse.move(moveX + 48, moveY + 24);
  await sample.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.notEqual(await sample.evaluate(node => node.style.translate), '', 'The software preview moves the actual element during the gesture');
  assert.equal(await sample.evaluate(node => node.style.willChange), '', 'A prepared software preview must not force a separate Move layer');
  const movePresentation = await desktopControl('move').evaluate(node => {
    const shadow = node.getRootNode() as ShadowRoot;
    const controls = shadow.querySelector<HTMLElement>('.selectionChrome')!;
    const feedback = shadow.querySelector<HTMLElement>('.feedback')!;
    return { hint: getComputedStyle(controls).willChange, controls: controls.style.transform, feedback: feedback.style.transform };
  });
  assert.equal(movePresentation.hint, 'auto', 'Software Move avoids forcing a layer for the outline and handles');
  assert.match(movePresentation.controls, /^translate\(/);
  assert.match(movePresentation.feedback, /^translate\(/);
  await scrim.evaluate(node => node.dispatchEvent(new Event('test-frame-misses')));
  await frame.locator('#preview-budget-scrim[data-sn-preview-backdrop-budget="backdrop-context"]').waitFor({ timeout: 5000 });
  assert.deepEqual(await positionedChild(), originalChild, 'The Move fallback preserves the contextual backdrop’s containing block');
  await scrim.evaluate(node => node.dispatchEvent(new Event('stop-test-frame-misses')));
  await page.keyboard.press('Escape');
  await page.mouse.up();
  assert.equal(await blur(), 'blur(24px)', 'Cancel restores the full backdrop immediately after Move');
  assert.equal(await bar.evaluate(node => getComputedStyle(node).backdropFilter), 'blur(20px)', 'Cancel restores the independent backdrop after Move');
  await scrim.evaluate(node => node.dispatchEvent(new Event('test-frame-misses')));
  for (let sampleIndex = 0; sampleIndex < 8; sampleIndex++) {
    await sample.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  }
  await page.mouse.move(moveX, moveY);
  await page.mouse.down();
  await page.mouse.move(moveX + 32, moveY + 20);
  await sample.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(await blur(), 'none', 'Repeated idle misses prime the backdrop before the first Move update paints');
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await configure({ ...model, id: 52, resize, clip: { ...model.clip, height: 450 } });
  const resizeOrigin = (await edge.boundingBox())!;
  const linesAndGrip = () => sample.evaluate(node => {
    const range = document.createRange();
    range.setStart(node.firstChild!, 0);
    range.setEnd(node.firstChild!, 'Selected item'.length);
    const dot = document.querySelector('[data-sn-desktop-canvas]')!.shadowRoot!.querySelector('[data-resize-handle=e] .dot')!;
    const handle = dot.getBoundingClientRect();
    return { lines: new Set(Array.from(range.getClientRects(), rect => rect.top)).size,
      gap: Math.abs(handle.left + handle.width / 2 - (node.getBoundingClientRect().right - 1)) };
  });
  assert.equal((await linesAndGrip()).lines, 1);
  const startX = resizeOrigin.x + resizeOrigin.width / 2, startY = resizeOrigin.y + resizeOrigin.height / 2;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  assert.equal(await blur(), 'blur(24px)', 'Pressing a handle without dragging preserves the backdrop');
  await page.mouse.move(startX - 100, startY);
  await sample.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const wrappedDuringDrag = await linesAndGrip();
  assert.equal(wrappedDuringDrag.lines, 2, 'The real text wraps before the captured resize ends');
  assert.ok(wrappedDuringDrag.gap < 1.5, 'The grip stays attached through the wrap');
  assert.equal(await blur(), 'none', 'A prepared software backdrop is simplified with the first resize sample');
  assert.equal(await largeDecoration.evaluate(node => getComputedStyle(node).filter), 'none', 'Resize primes large decorative blurs before wrapping');
  assert.equal(await offscreen.getAttribute('data-sn-preview-backdrop-budget'), null, 'The resize preserves blur outside the visible canvas');
  assert.deepEqual(await positionedChild(), originalChild, 'The backdrop optimization must preserve the containing block for fixed descendants');
  assert.equal(await bar.getAttribute('data-sn-preview-backdrop-budget'), 'backdrop', 'An independent fixed surface uses the simpler paint path');
  assert.equal(await bar.evaluate(node => getComputedStyle(node).willChange), 'auto', 'An independent fixed surface needs no extra compositor hint');
  assert.equal(await sample.evaluate(node => getComputedStyle(node).backdropFilter), 'blur(12px)', 'The selected element keeps its authored effect');
  assert.equal(await scrim.evaluate(node => node.style.backdropFilter), 'blur(24px)', 'The drag leaves project inline styling intact');
  await frame.locator('#preview-budget-decoration[data-sn-preview-backdrop-budget="decoration"]').waitFor({ timeout: 5000 });
  assert.equal(await decoration.evaluate(node => getComputedStyle(node).filter), 'none', 'Continued misses also simplify independent decorative blur');
  await page.mouse.move(resizeOrigin.x + resizeOrigin.width / 2 + 28, resizeOrigin.y + resizeOrigin.height / 2, { steps: 4 });
  await sample.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const unwrappedDuringDrag = await linesAndGrip();
  assert.equal(unwrappedDuringDrag.lines, 1, 'The text unwraps as the same resize reverses');
  assert.ok(unwrappedDuringDrag.gap < 1.5, 'The grip stays attached through the unwrap');
  await page.keyboard.press('Escape');
  await page.mouse.up();
  assert.equal(await blur(), 'blur(24px)', 'Cancel restores the full backdrop immediately');
  assert.equal(await decoration.evaluate(node => getComputedStyle(node).filter), 'blur(16px)', 'Cancel restores decorative blur immediately');
  assert.equal(await largeDecoration.evaluate(node => getComputedStyle(node).filter), 'blur(48px)', 'Cancel restores the large decorative blur immediately');
  await largeDecoration.evaluate(node => node.remove());
  await decoration.evaluate(node => node.remove());
  await offscreen.evaluate(node => node.remove());
  await bar.evaluate(node => node.remove());
  await scrim.evaluate(node => { node.dispatchEvent(new Event('restore-test-clock')); node.remove(); });
  await sample.evaluate(node => { node.style.removeProperty('backdrop-filter'); });

  await configure({ ...model, id: 6, resize: {
    ...resize, labels: { ...resize.labels, se: 'Resize from bottom right' }, plans: { ...resize.plans, se: resize.plans.e },
  } });
  await desktopControl('se').waitFor();
  const rotation = await sample.evaluate(async node => {
    node.style.borderRadius = '36px';
    const parent = node.parentElement!;
    const rect = node.getBoundingClientRect(), container = parent.getBoundingClientRect();
    parent.style.transformOrigin = `${rect.left + rect.width / 2 - container.left}px ${rect.top + rect.height / 2 - container.top}px`;
    const dot = document.querySelector('[data-sn-desktop-canvas]')!.shadowRoot!.querySelector('[data-resize-handle=se] .dot')!;
    const arcInset = 1 + 35 * (1 - Math.SQRT1_2);
    const x = rect.width / 2 - arcInset, y = rect.height / 2 - arcInset;
    const samples = [];
    for (const angle of [24, -24]) {
      parent.style.rotate = `${angle}deg`;
      await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      const { left, top, width, height } = node.getBoundingClientRect();
      const handle = dot.getBoundingClientRect();
      const rad = angle * Math.PI / 180;
      const expectedX = left + width / 2 + x * Math.cos(rad) - y * Math.sin(rad);
      const expectedY = top + height / 2 + x * Math.sin(rad) + y * Math.cos(rad);
      samples.push({ left, top, gap: Math.hypot(handle.left + handle.width / 2 - expectedX, handle.top + handle.height / 2 - expectedY) });
    }
    parent.style.rotate = '';
    parent.style.transformOrigin = '';
    node.style.borderRadius = '';
    return samples;
  });
  const [clockwise, counterclockwise] = rotation;
  assert.ok(Math.abs(clockwise.left - counterclockwise.left) < .25 &&
    Math.abs(clockwise.top - counterclockwise.top) < .25, 'Rotation changes the corner while keeping its bounding box');
  assert.ok(Math.max(clockwise.gap, counterclockwise.gap) < 1.5,
    `The corner dot follows the rounded edge through rotation: ${JSON.stringify(rotation)}`);

  const firstText = frame.getByText('First item', { exact: true });
  const dragText = async (start: number, end: number, simulateOffsetRawInput = false) => {
    const offsets = await firstText.evaluate((node, { start, end }) => {
      const range = document.createRange();
      range.setStart(node.firstChild!, start);
      range.setEnd(node.firstChild!, end);
      const text = range.getBoundingClientRect(), box = node.getBoundingClientRect();
      return { left: text.left - box.left, right: text.right - box.left, y: text.top + text.height / 2 - box.top };
    }, { start, end });
    const box = await firstText.boundingBox();
    assert.ok(box);
    if (simulateOffsetRawInput) await firstText.evaluate(() => {
      window.addEventListener('pointerdown', event => {
        // Reproduce a raw event whose coordinates are relative to the parent page.
        setTimeout(() => window.dispatchEvent(new PointerEvent('pointerrawupdate', {
          pointerId: event.pointerId, pointerType: event.pointerType, buttons: 1,
          clientX: event.clientX, clientY: event.clientY + 44,
        })), 0);
      }, { capture: true, once: true });
    });
    await page.mouse.move(box.x + offsets.left + .4, box.y + offsets.y);
    await page.mouse.down();
    if (simulateOffsetRawInput) await firstText.evaluate(() => new Promise(requestAnimationFrame));
    await page.mouse.move(box.x + offsets.right - .4, box.y + offsets.y, { steps: 6 });
    await page.mouse.up();
  };

  const firstPress = (await messages()).length;
  await dragText(0, 10);
  await page.waitForFunction(index => (window as any).reports.slice(index).some((entry: any) =>
    entry.type === 'text-selection' && entry.range?.text === 'First item'), firstPress);
  assert.equal(await firstText.evaluate(() => getSelection()?.toString()), 'First item');
  const firstKey = (await messages()).slice(firstPress).find(entry => entry.type === 'source-selection')?.selection?.key;
  assert.ok(firstKey);
  await command('clear-text-selection');
  await configure({ ...model, id: 7, key: firstKey, selection: line, move: undefined, radius: undefined, toolbarRadius: undefined });
  await fontSize.waitFor();
  const beforeWord = (await messages()).length;
  const originalFontSize = await firstText.evaluate(node => getComputedStyle(node).fontSize);
  await dragText(6, 10, true);
  await page.waitForFunction(index => (window as any).reports.slice(index).some((entry: any) =>
    entry.type === 'text-selection' && entry.range?.text === 'item'), beforeWord);
  assert.equal(await firstText.evaluate(() => getSelection()?.toString()), 'item');
  assert.equal(await firstText.evaluate(node => getComputedStyle(node).fontSize), originalFontSize);
  assert.ok(!(await messages()).slice(beforeWord).some(entry => entry.gestureEvent?.type === 'start'), 'Text highlighting never starts a size change');
  await command('clear-text-selection');
  const beforeEdgeDrag = (await messages()).length;
  await dragText(0, 10);
  await page.waitForFunction(index => (window as any).reports.slice(index).some((entry: any) =>
    entry.type === 'text-selection' && entry.range?.text === 'First item'), beforeEdgeDrag);
  assert.equal(await firstText.evaluate(() => getSelection()?.toString()), 'First item', 'A selection can cross into the size scrubber from the edge');
  await command('clear-text-selection');
  await command('desktop-gesture-controls', { model: null });
  await fontSize.waitFor({ state: 'hidden' });
  assert.equal(await firstText.evaluate(() => getSelection()?.toString()), '', 'Clearing the phrase also removes the canvas highlight');
  await firstText.click({ clickCount: 3, position: { x: 30, y: 12 } });
  assert.equal(await firstText.evaluate(() => getSelection()?.toString()), '', 'Quick clicks select the element without highlighting its text');

  for (const [requestId, color] of [['matched', 'white'], ['overridden', 'rebeccapurple']] as const) {
    await firstText.evaluate((node, color) => node.style.setProperty('background-color', color, 'important'), color);
    await command('verify-style', { requestId, utilities: [{ property: 'backgroundColor', utility: 'bg-white' }],
      probeCss: '.bg-white { background-color: white }' });
    await page.waitForFunction(id => (window as any).reports.some((entry: any) => entry.requestId === id), requestId);
    const reply = (await messages()).find(entry => entry.requestId === requestId);
    if (requestId === 'matched') assert.ok(reply?.success && reply.selection?.styleVerified);
    else assert.ok(!reply?.success && reply?.reason?.includes('different fill'));
    assert.equal(await firstText.evaluate(node => node.style.getPropertyValue('background-color')), color);
    assert.equal(await firstText.evaluate(node => node.style.getPropertyPriority('background-color')), 'important');
  }
  const authoredStyle = 'background-color: rebeccapurple !important; font: 500 20px/1.3 Arial;';
  await firstText.evaluate((node, style) => {
    node.setAttribute('contenteditable', 'false');
    node.setAttribute('role', 'article');
    node.setAttribute('aria-label', 'Original label');
    node.setAttribute('style', style);
  }, authoredStyle);
  const recent = (await messages()).length;
  await firstText.dblclick({ position: { x: 16, y: 12 } });
  await page.waitForFunction(index => (window as any).reports.slice(index).some((entry: any) => entry.type === 'text-request'), recent);
  const range = (await messages()).slice(recent).find(entry => entry.type === 'text-request')?.range;
  assert.deepEqual(range, { start: 0, end: 5, text: 'First' }, 'Double-click requests the word under the pointer');
  const textModel = { ...model, id: 8, key: firstKey, selection: line, resize };
  await configure(textModel);
  await edge.waitFor();
  const originalTextWidth = (await firstText.boundingBox())!.width;
  await command('begin-text', { range });
  const textField = frame.getByRole('textbox', { name: 'Edit selected text' });
  await textField.waitFor();
  assert.equal(await textField.evaluate(() => getSelection()?.toString()), 'First');
  assert.equal(await edge.isVisible(), true, 'Entering text edit keeps the measured width handle visible');
  await configure({ ...textModel, id: 9 });
  await fontSize.waitFor({ state: 'hidden' });
  assert.equal(await edge.isVisible(), true, 'A model update keeps the width handle available without covering the editable text');
  const beforeTextResize = (await messages()).length;
  await hold(edge, -24, 0);
  await textField.waitFor({ state: 'hidden' });
  assert.ok((await firstText.boundingBox())!.width < originalTextWidth, 'Dragging the dot ends a clean text session and starts resizing immediately');
  await page.waitForFunction(index => (window as any).reports.slice(index).some((entry: any) => entry.type === 'text-commit'), beforeTextResize);
  const resizeMessages = (await messages()).slice(beforeTextResize);
  const resizeStart = resizeMessages.findIndex(entry => entry.gestureEvent?.type === 'start' && entry.gestureEvent.control === 'e');
  assert.ok(resizeStart >= 0 && resizeStart < resizeMessages.findIndex(entry => entry.type === 'text-commit'),
    'The editor accepts the resize with the active model before processing the text commit');
  await page.keyboard.press('Escape');
  await page.mouse.up();
  assert.equal((await firstText.boundingBox())!.width, originalTextWidth);
  assert.equal(await firstText.getAttribute('style'), authoredStyle, 'Closing the text field and canceling resize restores the authored inline CSS exactly');
  assert.equal(await firstText.getAttribute('contenteditable'), 'false');
  assert.equal(await firstText.getAttribute('role'), 'article');
  assert.equal(await firstText.getAttribute('aria-label'), 'Original label');

  await command('begin-text');
  await textField.fill('First item revised');
  const beforeCommit = (await messages()).length;
  await hold(edge, -24, 0);
  await textField.waitFor({ state: 'hidden' });
  const revisedText = frame.getByText('First item revised', { exact: true });
  const resizedWidth = (await revisedText.boundingBox())!.width;
  assert.ok(resizedWidth < originalTextWidth, 'The first drag resizes live with the new wording still visible');
  await page.waitForFunction(index => (window as any).reports.slice(index).some((entry: any) =>
    entry.type === 'text-commit' && entry.text === 'First item revised'), beforeCommit);
  await page.mouse.up();
  await command('measure-resize', { current: true, holdResizeId: 1 });
  await command('preview', { requestId: 'resized-text', kind: 'text', value: 'First item revised' });
  await page.waitForFunction(() => (window as any).reports.some((entry: any) => entry.requestId === 'resized-text'));
  assert.equal((await messages()).find(entry => entry.requestId === 'resized-text')?.success, true);
  assert.equal((await revisedText.boundingBox())!.width, resizedWidth, 'Verifying the text draft keeps the released resize visible');
  await command('style-intent', { styleIntentId: 1 });
  await revisedText.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal((await revisedText.boundingBox())!.width, originalTextWidth, 'Clearing the pending resize leaves the verified wording intact');
  const emphasis = frame.locator('#emphasis-label');
  await emphasis.dblclick({ position: { x: 20, y: 7 } });
  await page.waitForFunction(() => (window as any).reports.some((entry: any) =>
    entry.type === 'text-request' && entry.selection?.elementId === 'emphasis-label' && entry.selection.inlineTextEditable), undefined, { timeout: 2500 });

  const wrapped = frame.locator('#wrapped');
  const firstLine = await wrapped.evaluate(element => {
    const fragments = element.getClientRects();
    const bounds = element.getBoundingClientRect();
    return { count: fragments.length, x: fragments[0].left - bounds.left + 6, y: fragments[0].top - bounds.top + 6 };
  });
  assert.equal(firstLine.count, 2);
  await wrapped.click({ position: { x: firstLine.x, y: firstLine.y } });
  await page.waitForFunction(() => (window as any).reports.some((entry: any) => entry.type === 'source-selection' && entry.selection?.elementId === 'wrapped'));
  assert.equal(await wrapped.getAttribute('data-slightnudge-native-selection'), null, 'Wrapped text must not use the browser’s stepped inline outline');
  const textOutline = frame.locator('[data-slightnudge-inline-selection]');
  const verifyTextOutline = async () => {
    await textOutline.waitFor();
    const [box, shown] = await Promise.all([wrapped.boundingBox(), textOutline.boundingBox()]);
    assert.ok(box && shown);
    for (const key of ['x', 'y', 'width', 'height'] as const) {
      assert.ok(Math.abs(box[key] - shown[key]) < 1, `The single rectangle follows the complete inline selection (${key})`);
    }
  };
  await verifyTextOutline();
  await frame.locator('#wrap-owner').evaluate(node => { node.style.width = '500px'; });
  await wrapped.locator('xpath=self::*[@data-slightnudge-native-selection]').waitFor();
  await textOutline.waitFor({ state: 'hidden' });
  await frame.locator('#wrap-owner').evaluate(node => { node.style.width = '212px'; });
  await verifyTextOutline();
  await command('set-mode', { edit: false });
  await textOutline.waitFor({ state: 'hidden' });
  console.log('PASS preview selection, wrapped text outlines, and gesture controls on moving and rotating elements');
} finally {
  await browser.close();
}
