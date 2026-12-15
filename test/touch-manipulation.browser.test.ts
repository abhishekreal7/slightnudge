import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, type Locator, type Page, type Request, type Route } from 'playwright';
import { startFidelityServer } from './helpers/fidelity-server';
import { tracePreview } from './helpers/preview-trace';

const fixture = `export default function Page() {
  return <main className="relative min-h-[1500px] bg-slate-50">
    <header id="strip" className="h-8 bg-emerald-200" />
    <div id="card" className="absolute left-12 top-32 h-24 w-36 rounded-lg bg-sky-200 md:w-40" />
    <div id="right-box" className="absolute right-0 top-[280px] h-24 w-32 rounded-lg bg-amber-200" />
    <h2 id="tiny-title" className="absolute left-[220px] top-[420px] w-8 text-base leading-5">Hi</h2>
    <p id="touch-copy" className="absolute left-12 top-[480px] w-64 text-base leading-6">Touch edits keep their place.</p>
  </main>;
}`;

type Point = { x: number; y: number };

async function until(check: () => Promise<boolean>, description: string) {
  const deadline = Date.now() + 7500;
  do {
    if (await check()) return;
    await delay(25);
  } while (Date.now() < deadline);
  assert.fail(description);
}

const renderedBox = (locator: Locator) => locator.evaluate(element => {
  const { x, y, width, height } = element.getBoundingClientRect();
  return { x, y, width, height };
}, undefined, { timeout: 3000 });

async function touchTarget(control: Locator, offset: Point, iframe: Locator, canvas: Locator) {
  await control.waitFor({ timeout: 12000 });
  const [box, frameBox, canvasBox] = await Promise.all([control.boundingBox(), iframe.boundingBox(), canvas.boundingBox()]);
  assert.ok(box && box.width >= 43.9 && box.height >= 43.9, 'The touch target stays 44px square at canvas zoom');
  assert.ok(frameBox && canvasBox);
  const clip = {
    left: Math.max(0, canvasBox.x - frameBox.x), top: Math.max(0, canvasBox.y - frameBox.y),
    right: Math.min(frameBox.width, canvasBox.x + canvasBox.width - frameBox.x),
    bottom: Math.min(frameBox.height, canvasBox.y + canvasBox.height - frameBox.y),
  };
  const hit = await control.evaluate((element, { offset, screenWidth, clip }) => {
    const rect = element.getBoundingClientRect(), scale = screenWidth / rect.width;
    const root = element.getRootNode() as ShadowRoot;
    const dot = element.querySelector('.dot')?.getBoundingClientRect();
    const visible = dot ? [[.5, .5], [.1, .5], [.9, .5], [.5, .1], [.5, .9]].map(([x, y]) => [dot.x + dot.width * x, dot.y + dot.height * y])
      .filter(([x, y]) => x * scale > clip.left + 1 && x * scale < clip.right - 1 && y * scale > clip.top + 1 && y * scale < clip.bottom - 1) : [];
    const target = root.elementFromPoint(rect.x + rect.width / 2 + offset.x / scale, rect.y + rect.height / 2 + offset.y / scale);
    return { reachable: element.contains(target), hit: target?.getAttribute('data-sn-desktop-control'), samples: dot ? visible.length : 1,
      missed: visible.filter(([x, y]) => !element.contains(root.elementFromPoint(x, y))).map(([x, y]) =>
        ({ x, y, hit: root.elementFromPoint(x, y)?.getAttribute('data-sn-desktop-control') })) };
  }, { offset, screenWidth: box.width, clip });
  assert.ok(hit.samples > 0, 'Some of the resize dot is visible');
  assert.deepEqual(hit.missed, [], 'All visible sample points on the resize dot must accept touch');
  const point = { x: box.x + box.width / 2 + offset.x, y: box.y + box.height / 2 + offset.y };
  const blocker = await iframe.evaluate((element, { x, y }) => {
    const hit = document.elementFromPoint(x, y);
    if (hit === element) return null;
    return hit?.closest('[aria-label]')?.getAttribute('aria-label') ?? hit?.tagName ?? 'outside the viewport';
  }, point);
  assert.ok(hit.reachable && blocker === null,
    `The touch target is reachable ${JSON.stringify({ point, box, hit: hit.hit, blocker })}`);
  return { point, box };
}

async function exercise(page: Page, url: string, view: 'fit' | 'full', width: number, zoom: string,
  trace: string[], throttle: boolean) {
  const input = await page.context().newCDPSession(page);
  const finger = ({ x, y }: Point, id = 1) => ({ x, y, id, radiusX: 7, radiusY: 7, force: .75 });
  const end = (type: 'touchEnd' | 'touchCancel') => input.send('Input.dispatchTouchEvent', { type, touchPoints: [] });
  const drag = async (start: Point, dx: number, dy: number) => {
    await input.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [finger(start)] });
    for (let step = 1; step <= 6; step++) {
      const point = { x: start.x + dx * step / 6, y: start.y + dy * step / 6 };
      await input.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [finger(point)] });
      await delay(16);
    }
    return { x: start.x + dx, y: start.y + dy };
  };
  const workspace = page.getByLabel('Visual editing workspace', { exact: true });
  const iframe = page.locator('iframe[title="Actual project"]');
  const frame = iframe.contentFrame();
  const canvas = page.locator(view === 'fit' ? '[data-canvas-stage]' : '[data-editor-canvas]');
  const zoomControl = page.getByLabel('Canvas zoom', { exact: true });
  let draftRequests = 0;
  const isDraftRequest = (request: Request) => request.method() === 'POST'
    && new URL(request.url()).pathname === '/api/slightnudge/preview';
  const draftKind = (request: Request) => {
    if (!isDraftRequest(request)) return undefined;
    const body = request.postDataJSON();
    return body?.resizeAxis ? 'resize' : body?.kind;
  };
  const note = (event: string) => trace.push(`${Date.now()} ${event}`);
  const stageDrag = async (kind: 'move' | 'resize') => {
    const staged = page.waitForResponse(response => draftKind(response.request()) === kind);
    await end('touchEnd');
    const response = await staged;
    assert.ok(response.ok(), 'Touch release stages the edit');
    const draft = await response.json();
    assert.equal(draft.success, true, draft.error);
  };
  page.on('request', request => {
    if (isDraftRequest(request)) note(`draft request ${++draftRequests} (${draftKind(request)})`);
  });
  page.on('response', response => {
    if (isDraftRequest(response.request())) note(`draft response ${response.status()} (${draftKind(response.request())})`);
  });
  await page.addInitScript(width => {
    if (window === window.top) localStorage.setItem('slightnudge:responsive:local', JSON.stringify({ width, scope: '' }));
  }, width);
  await page.goto(`${url}/editor?view=${view}`, { waitUntil: 'commit', timeout: 120000 });
  await page.locator('[data-source-ready="true"]').waitFor({ timeout: 90000 });
  await workspace.locator('xpath=self::*[@aria-busy="false"]').waitFor({ timeout: 90000 });
  assert.equal(await iframe.evaluate((element: HTMLIFrameElement) => {
    const events: { at: number; type: string; target: string; pointer?: number }[] = [];
    Object.assign(window, { __touchPreviewEvents: events });
    const monitor = {
      observe() {
        const preview = element.contentWindow;
        if (!preview) return;
        events.push({ at: Date.now(), type: 'document attached', target: preview.location.pathname });
        for (const type of ['pointerdown', 'pointerup', 'pointercancel', 'gotpointercapture', 'lostpointercapture']) {
          preview.addEventListener(type, event => {
            const input = event as PointerEvent;
            const target = input.composedPath().find((entry): entry is Element =>
              Boolean(entry && 'nodeType' in entry && entry.nodeType === 1));
            events.push({ at: Date.now(), type, target: target?.getAttribute('data-sn-desktop-control') || target?.id || target?.tagName || '', pointer: input.pointerId });
            if (events.length > 80) events.shift();
          }, { capture: true });
        }
      },
    };
    monitor.observe();
    element.addEventListener('load', monitor.observe);
    return element.contentWindow?.innerWidth;
  }), width);
  assert.ok(await page.evaluate(() => matchMedia('(any-pointer: coarse)').matches));
  if (throttle) await input.send('Emulation.setCPUThrottlingRate', { rate: 2 });
  const viewport = () => canvas.evaluate(element => {
    const frame = element.querySelector('iframe')!;
    return {
      scroll: [window.scrollX, window.scrollY, element.scrollLeft, element.scrollTop, frame.contentWindow!.scrollX, frame.contentWindow!.scrollY],
      zoom: window.visualViewport!.scale,
      canvasScale: frame.getBoundingClientRect().width / frame.clientWidth,
    };
  });
  const center = async (target: Locator) => {
    const view = await canvas.boundingBox(), box = await target.boundingBox();
    assert.ok(view && box);
    await canvas.evaluate(async (element, delta) => {
      element.scrollBy(delta.x, delta.y);
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    }, { x: box.x + box.width / 2 - view.x - view.width / 2, y: box.y + box.height / 2 - view.y - view.height / 2 });
  };
  const select = async (id: string, throughResizeTarget = false) => {
    const target = frame.locator(`#${id}`);
    await center(target);
    const box = await target.boundingBox();
    assert.ok(box);
    const point = await iframe.evaluate((element, { rect, throughResizeTarget }) => {
      for (const y of [.5, .25, .75]) for (const x of [.5, .25, .75]) {
        const px = rect.x + rect.width * x, py = rect.y + rect.height * y;
        const hit = document.elementFromPoint(px, py);
        if (hit === element || (throughResizeTarget && hit?.closest('[data-resize-handle]'))) return { x: px, y: py };
      }
    }, { rect: box, throughResizeTarget });
    assert.ok(point, `${id} can be selected with a tap`);
    await page.touchscreen.tap(point.x, point.y);
    const overlay = page.locator(`[data-sn-selection-box][data-sn-id="${id}"][data-resize-measured="true"]`);
    await overlay.waitFor();
    return { overlay, target };
  };
  const moveGrip = frame.getByRole('button', { name: 'Move element', exact: true });
  const resizeHandle = (selector: string) => frame.locator(selector);
  const gripTarget = (control: Locator, offset: Point) => touchTarget(control, offset, iframe, canvas);

  await zoomControl.selectOption('0.5');
  await select('strip');
  await gripTarget(resizeHandle('[data-resize-handle="s"]'), { x: 15, y: -10 });
  await gripTarget(moveGrip, { x: -15, y: -10 });
  assert.ok(await moveGrip.evaluate(element => {
    const bounds = element.querySelector('.face')!.getBoundingClientRect();
    return element.contains((element.getRootNode() as ShadowRoot).elementFromPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2));
  }), 'The attached Move tab and the short header’s resize dot are both reachable');
  await select('right-box');
  await gripTarget(resizeHandle('[data-resize-handle="sw"]'), { x: -15, y: 9 });
  await select('tiny-title', true);
  await gripTarget(resizeHandle('[data-resize-handle="e"]'), { x: -18, y: -18 });
  await gripTarget(moveGrip, { x: 0, y: 0 });

  await zoomControl.selectOption(zoom);
  const { overlay, target } = await select('card');
  const start = await renderedBox(target);
  const before = await viewport();
  const scale = before.canvasScale;
  const horizontal = resizeHandle('[data-resize-handle="e"]:visible, [data-resize-handle="se"]:visible').first();
  const { point: resize } = await gripTarget(horizontal, { x: 15, y: 9 });
  const movedFinger = await drag(resize, -32 * scale, 0);
  await until(async () => (await renderedBox(target)).width < start.width - 12, 'An off-center touch resizes the card');
  await input.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [finger(movedFinger), finger({ x: movedFinger.x - 45, y: movedFinger.y + 55 }, 2)] });
  await input.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [finger(movedFinger), finger({ x: movedFinger.x - 100, y: movedFinger.y + 110 }, 2)] });
  await delay(50);
  assert.deepEqual(await viewport(), before, 'A second finger during resize does not pan or pinch-zoom');
  assert.ok((await renderedBox(target)).width < start.width - 12, 'The resize remains active with two contacts');
  await end('touchCancel');
  await until(async () => (await renderedBox(target)).width === start.width, 'Touch cancellation restores the size');

  if (width === 375 && view === 'fit') {
    const { point } = await gripTarget(horizontal, { x: 15, y: 9 });
    await drag(point, -32 * scale, 0);
    await until(async () => (await renderedBox(target)).width < start.width - 12, 'The resize is live before reconnect');
    try {
      const navigation = page.waitForEvent('framenavigated', candidate => candidate.parentFrame() === page.mainFrame());
      await target.evaluate(node => {
        node.ownerDocument.documentElement.setAttribute('data-test-retiring-touch-preview', '');
        setTimeout(() => location.reload(), 0);
      });
      await navigation;
      // A committed iframe navigation can still have the previous bridge's ready flag.
      await page.waitForFunction(() => {
        const preview = document.querySelector<HTMLIFrameElement>('iframe[title="Actual project"]');
        const doc = preview?.contentDocument;
        return preview?.closest('[data-source-ready="true"]') && doc?.getElementById('card') &&
          !doc.documentElement.hasAttribute('data-test-retiring-touch-preview');
      }, undefined, { timeout: 45_000 });
      await workspace.locator('xpath=self::*[@aria-busy="false"]').waitFor();
    } finally {
      await end('touchEnd');
    }
    assert.equal((await renderedBox(target)).width, start.width);
    assert.equal(draftRequests, 0, 'Reconnecting during a held touch does not commit the unfinished resize');
    await select('card');
    await gripTarget(horizontal, { x: 15, y: 9 });
    console.log('PASS a preview reconnect cancels a held touch resize and restores its handles');
  }

  const freeMove = page.getByRole('button', { name: 'Free Move', exact: true });
  await freeMove.tap();
  const { point: grip } = await gripTarget(moveGrip, { x: 15, y: 12 });
  await drag(grip, 24 * scale, -32 * scale);
  await until(async () => (await renderedBox(target)).y < start.y - 12, 'A touch near the Move grip edge moves the card');
  assert.deepEqual(await viewport(), before, 'Dragging Move leaves the viewport in place');
  await end('touchCancel');
  await until(async () => (await renderedBox(target)).y === start.y, 'Touch cancellation restores the position');
  assert.equal(draftRequests, 0, 'Canceled touches do not write any edits');
  assert.equal(await page.getByRole('group', { name: 'Move selected element' }).count(), 0);

  const body = await overlay.boundingBox();
  assert.ok(body);
  await drag({ x: body.x + body.width / 2, y: body.y + body.height / 2 }, 24 * scale, -32 * scale);
  await until(async () => (await renderedBox(target)).y < start.y - 12, 'Dragging the selected body moves it in Free Move');
  assert.deepEqual(await viewport(), before, 'Free Move takes precedence over native scrolling');
  const holdMoveDraft = width === 375 && view === 'full';
  const responseHeld = Promise.withResolvers<void>();
  const releaseMove = Promise.withResolvers<void>();
  const holdMove = async (route: Route) => {
    if (draftKind(route.request()) !== 'move') return route.continue();
    try {
      const response = await route.fetch();
      responseHeld.resolve();
      await releaseMove.promise;
      await route.fulfill({ response });
    } catch (error) {
      responseHeld.reject(error);
      throw error;
    }
  };
  if (holdMoveDraft) await page.route('**/api/slightnudge/preview', holdMove);
  note('release Move');
  const moveDraft = stageDrag('move');
  try {
    await (holdMoveDraft ? Promise.race([responseHeld.promise, moveDraft]) : moveDraft);
    await until(async () => (await renderedBox(target)).y < start.y - 12, 'The card keeps its new position');
    await freeMove.tap();
    await overlay.waitFor();
    const { point: resizeAgain } = await gripTarget(horizontal, { x: -15, y: 9 });
    const resizeViewport = await viewport();
    note('begin second Resize');
    await drag(resizeAgain, -32 * scale, 0);
    await until(async () => (await renderedBox(target)).width < start.width - 12, 'The resize target remains usable after Move');
    releaseMove.resolve();
    await moveDraft;
    const resized = await renderedBox(target);
    assert.ok(resized.y < start.y - 12 && resized.width < start.width - 12, 'A Move draft response preserves the active resize and the new position');
    assert.deepEqual(await viewport(), resizeViewport, 'Dragging resize leaves the viewport in place');
    if (holdMoveDraft) console.log('PASS a delayed Move draft leaves the following touch resize active');
  } finally {
    releaseMove.resolve();
    if (holdMoveDraft) await page.unroute('**/api/slightnudge/preview', holdMove);
  }
  await stageDrag('resize');
  await until(async () => {
    const resized = await renderedBox(target);
    return resized.y < start.y - 12 && resized.width < start.width - 12;
  }, 'The card keeps its position and size after both drafts');

  const copy = frame.locator('#touch-copy');
  await center(copy);
  const copyBox = await copy.boundingBox();
  assert.ok(copyBox);
  const textViewport = await viewport();
  const textPoint = { x: copyBox.x + copyBox.width * .3, y: copyBox.y + copyBox.height / 2 };
  await page.touchscreen.tap(textPoint.x, textPoint.y);
  await page.touchscreen.tap(textPoint.x, textPoint.y);
  const field = frame.getByRole('textbox', { name: 'Edit selected text' });
  await field.waitFor({ timeout: 15000 });
  assert.equal((await viewport()).zoom, textViewport.zoom, 'Double-tapping text opens the field without zoom');
  await field.fill('Touch edits stay in place.');
  const textPreview = page.waitForResponse(response => isDraftRequest(response.request()) && response.request().postDataJSON()?.kind === 'text');
  await field.press('Enter');
  const textDraft = await (await textPreview).json();
  assert.equal(textDraft.success, true, textDraft.error);
  await until(async () => await copy.textContent() === 'Touch edits stay in place.' && !await field.count(),
    'The text from a double-tap makes it to the draft');

  const viewBox = await canvas.boundingBox();
  assert.ok(viewBox);
  const scrollFrom = { x: viewBox.x + viewBox.width / 2, y: viewBox.y + viewBox.height * .8 };
  const scrollBefore = await viewport();
  await drag(scrollFrom, 0, -100);
  await end('touchEnd');
  await until(async () => (await viewport()).scroll.some((position, i) => position !== scrollBefore.scroll[i]),
    'Swiping away from the editing controls still scrolls');
  const pinchCenter = { x: scrollFrom.x, y: viewBox.y + viewBox.height * .7 };
  const contacts = (gap: number) => [finger({ ...pinchCenter, y: pinchCenter.y - gap }), finger({ ...pinchCenter, y: pinchCenter.y + gap }, 2)];
  await input.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: contacts(42) });
  for (let step = 1; step <= 8; step++) {
    await input.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: contacts(42 + step * 5) });
    await delay(18);
  }
  await end('touchEnd');
  await until(async () => (await viewport()).zoom > scrollBefore.zoom, 'Pinching away from the editing controls still zooms');
  console.log(`PASS touch Move, Resize and double-tap text at ${width}px in ${view} view and ${Math.round(scale * 100)}% canvas zoom`);
}

const fullPhoneOnly = process.env.SN_TOUCH_FULL_PHONE_ONLY === '1';
const phoneRepeats = Number(process.env.SN_TOUCH_FULL_PHONE_REPEATS ?? 1);
assert.ok(Number.isInteger(phoneRepeats) && phoneRepeats >= 1 && phoneRepeats <= 12);
const server = await startFidelityServer(false, root => writeFileSync(join(root, 'fixtures/1-plain-static.tsx'), fixture), { warmup: false });
const browser = await chromium.launch();
try {
  // Compile the dev route before timing a real draft response after touch release.
  const draftRoute = await fetch(`${server.url}/api/slightnudge/preview`, { signal: AbortSignal.timeout(90_000) });
  assert.equal(draftRoute.status, 405);
  await draftRoute.arrayBuffer();
  for (const { host, width } of [{ host: 390, width: 375 }, { host: 820, width: 768 }]) {
    for (const { view, zoom } of [{ view: 'fit', zoom: '0.75' }, { view: 'full', zoom: '1.5' }] as const) {
      if (fullPhoneOnly && (width !== 375 || view !== 'full')) continue;
      const repeats = width === 375 && view === 'full' ? phoneRepeats : 1;
      for (let run = 0; run < repeats; run++) {
        const page = await browser.newPage({ viewport: { width: host, height: 900 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
        const trace = await tracePreview(page);
        const events: string[] = [];
        page.on('pageerror', error => events.push(error.message));
        page.on('requestfailed', request => events.push(`${request.url()}: ${request.failure()?.errorText}`));
        try { await exercise(page, server.url, view, width, zoom, events, run % 2 === 1); }
        catch (error) {
          const preview = await page.evaluate(() => ({
            documents: Array.from(document.querySelectorAll<HTMLIFrameElement>('iframe[title="Actual project"]')).map(frame => ({
              src: frame.getAttribute('src'), url: frame.contentDocument?.URL,
              ready: frame.contentDocument?.readyState, card: frame.contentDocument?.getElementById('card')?.getBoundingClientRect().toJSON(),
              controls: Boolean(frame.contentDocument?.querySelector('[data-sn-desktop-canvas]')),
            })),
            contacts: (window as unknown as { __touchPreviewEvents?: unknown }).__touchPreviewEvents,
          })).catch(error => String(error));
          console.error(`Touch failure at ${width}px in ${view} view at ${zoom} zoom (run ${run + 1})`, {
            preview: JSON.stringify(preview),
            frames: page.frames().map(frame => frame.url()),
            events,
            status: await page.getByLabel('Draft status', { exact: true }).allTextContents(),
            notices: await page.getByLabel('Editor notice').allTextContents(),
            server: server.output().slice(-6000),
          });
          console.error(trace.join('\n'));
          throw error;
        }
        finally { await page.close(); }
      }
    }
  }
} finally {
  await browser.close();
  await server.close();
}
