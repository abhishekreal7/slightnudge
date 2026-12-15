import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, firefox, webkit, type Locator, type Page } from 'playwright';
import { tracePreview } from './helpers/preview-trace';
import { startStaticHtmlPreviewServer } from '../lib/slightnudge/static-html-preview';
import { startFidelityServer } from './helpers/fidelity-server';
import { exerciseQueuedResize } from './helpers/queued-resize';

const id = 'plain-css-import';
const original = `<!doctype html>
<html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body><main style="padding: 60px 24px">
  <h1 id="headline" style="width: 240px; margin: 0; font: 600 22px/1.25 Arial">Edit this headline</h1>
  <p id="peer">Keep this paragraph in place.</p>
  <p id="formatted">Edit <span style="font-style: italic">these words</span> in place.</p>
</main></body></html>\n`;

function prepare(workspace: string) {
  const root = join(workspace, '.slightnudge/repositories', id);
  mkdirSync(root, { recursive: true });
  writeFileSync(join(root, 'index.html'), original);
  execFileSync('git', ['init', '--quiet'], { cwd: root, windowsHide: true });
  execFileSync('git', ['add', '--intent-to-add', '--', 'index.html'], { cwd: root, windowsHide: true });
  writeFileSync(join(workspace, '.slightnudge/repositories.json'), JSON.stringify([{
    id, name: 'Plain CSS import', owner: 'local', url: '', localPath: root, defaultBranch: 'main', importedAt: new Date().toISOString(),
  }]));
}

async function drag(page: Page, handle: Locator, touch: boolean, dx: number, dy: number, check: () => Promise<void>) {
  await handle.waitFor({ state: 'visible', timeout: 6000 });
  const box = await handle.boundingBox({ timeout: 15000 });
  assert.ok(box, 'The control is visible and has a hit area');
  if (touch) assert.ok(box.width >= 43.9 && box.height >= 43.9, 'Touch hit area stays at least 44px');
  const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  assert.ok(await handle.evaluate(node => {
    const { x, y, width, height } = node.getBoundingClientRect();
    const root = node.getRootNode() as Document | ShadowRoot;
    return node.contains(root.elementFromPoint(x + width / 2, y + height / 2));
  }));
  const finish = { x: point.x + dx, y: point.y + dy };
  if (!touch) {
    await page.mouse.move(point.x, point.y);
    await page.mouse.down();
    try { await page.mouse.move(finish.x, finish.y, { steps: 3 }); await check(); }
    finally { await page.mouse.up(); }
    return;
  }
  const session = await page.context().newCDPSession(page);
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...point, id: 1 }] });
  try {
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...finish, id: 1 }] });
    await check();
  } finally {
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await session.detach();
  }
}

async function waitFor(check: () => Promise<boolean>, purpose: string) {
  const deadline = Date.now() + 8000;
  do {
    if (await check()) return;
    await new Promise(resolve => setTimeout(resolve, 30));
  } while (Date.now() < deadline);
  assert.fail(purpose);
}

const browserName = process.env.SLIGHTNUDGE_EDITOR_BROWSER || 'chromium';
const browsers = { chromium, chrome: chromium, firefox, webkit } as const;
if (!Object.hasOwn(browsers, browserName)) throw new Error(`Unknown editor test browser: ${browserName}`);
const browserType = browsers[browserName as keyof typeof browsers];
const desktopOnly = browserName === 'firefox' || browserName === 'webkit' || process.argv.includes('--desktop');
const server = await startFidelityServer(false, prepare, { warmup: false });
let preview: Awaited<ReturnType<typeof startStaticHtmlPreviewServer>> | undefined;
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
try {
  const root = join(server.root, '.slightnudge/repositories', id), source = join(root, 'index.html');
  preview = await startStaticHtmlPreviewServer(root, 0, id);
  try {
    for (const route of ['/api/slightnudge/preview', '/api/slightnudge/draft-view', `/editor/${id}`]) {
      const warm = await fetch(server.url + route, { signal: AbortSignal.timeout(120000) });
      await warm.arrayBuffer();
    }
  } catch (error) {
    console.error(server.output().slice(-4000));
    throw error;
  }
  browser = await browserType.launch(browserName === 'chrome' ? { channel: 'chrome' } : undefined);
  console.log(`Testing imported editing in ${browserName} ${browser.version()}`);
  for (const [width, hostWidth, touch] of [[375, 390, true], [768, 820, true], [null, 1440, false]] as const) {
    if (touch && desktopOnly) continue;
    const page = await browser.newPage({ viewport: { width: hostWidth, height: 940 }, isMobile: touch, hasTouch: touch, deviceScaleFactor: touch ? 2 : 1 });
    const trace = await tracePreview(page);
    const browserErrors: string[] = [];
    page.on('pageerror', error => browserErrors.push(error.message));
    page.on('requestfailed', request => browserErrors.push(`${new URL(request.url()).pathname}: ${request.failure()?.errorText}`));
    try {
      await page.addInitScript(({ id, width }) => {
        if (window !== window.top) {
          let gestures = 0;
          window.addEventListener('message', ({ data }) => {
            if (data?.channel === 'slightnudge' && data.operation === 'gesture') document.documentElement.dataset.incomingGestures = String(++gestures);
            if (data?.channel === 'slightnudge' && ['begin-text', 'cancel-text', 'finish-text', 'select', 'restore', 'set-mode'].includes(data.operation)) {
              document.documentElement.dataset.testCommands = (document.documentElement.dataset.testCommands || '') +
                ` ${data.operation}:${data.selection?.elementId ?? ''}`;
            }
          });
          return;
        }
        if (width) localStorage.setItem(`slightnudge:responsive:${id}`, JSON.stringify({ width, scope: '' }));
        const failures: string[] = [];
        const lifecycle = { documentId: '', dropOldDocumentEvents: false, holdControls: false,
          peerKey: '', heldControls: null as MessageEvent | null, editPointBeforeControls: null as { x: number; y: number } | null };
        Object.assign(window, { previewFailures: failures });
        Object.assign(window, { previewLifecycle: lifecycle });
        window.addEventListener('message', event => {
          const message = event.data;
          if (message?.channel !== 'slightnudge') return;
          if (message.type === 'bridge-ready') lifecycle.documentId = message.documentId;
          if (message.type === 'source-selection' && message.selection?.elementId === 'peer') lifecycle.peerKey = message.selection.key;
          if (lifecycle.holdControls && message.type === 'desktop-gesture' && message.gestureEvent?.type === 'controls' &&
              message.gestureEvent.key === lifecycle.peerKey) {
            if (!lifecycle.heldControls) {
              const button = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-sn-toolbar][data-sn-positioned]:not([inert]) button'))
                .find(element => !element.disabled && element.textContent?.trim() === 'Edit text');
              const rect = button?.getBoundingClientRect();
              if (rect?.width && rect.height) lifecycle.editPointBeforeControls = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
            }
            lifecycle.heldControls = event;
            event.stopImmediatePropagation();
          }
          if (lifecycle.dropOldDocumentEvents && (message.type === 'source-navigating' ||
            (message.type === 'desktop-gesture' && ['finish', 'cancel'].includes(message.gestureEvent?.type)))) {
            event.stopImmediatePropagation();
          }
        }, true);
        window.addEventListener('message', event => {
          if (event.data?.channel === 'slightnudge' && event.data.type === 'edit-result' && event.data.success === false) failures.push(event.data.reason);
        });
      }, { id, width });
      const url = new URL(`/editor/${id}`, server.url);
      url.searchParams.set('preview', preview.url);
      url.searchParams.set('view', touch ? 'fit' : 'full');
      let connectionRequests = 0;
      if (!touch) await page.route(`**/api/slightnudge/repositories/${id}/preview-check`, route =>
        ++connectionRequests === 1 ? route.abort('connectionreset') : route.continue());
      if (!touch) await page.addInitScript(repositoryId => {
        if (window !== window.top) return;
        let outdated = true;
        window.addEventListener('message', event => {
          if (!outdated || event.data?.type !== 'bridge-ready' || event.data.repositoryId !== repositoryId) return;
          outdated = false;
          Object.defineProperty(event, 'data', { value: { ...event.data, bridgeRevision: event.data.bridgeRevision - 1 } });
        }, true);
      }, id);
      await page.goto(url.href, { waitUntil: 'commit', timeout: 150000 });
      await page.locator('[data-source-ready="true"]').waitFor({ timeout: 120000 });
      const iframe = page.locator('iframe[title="Actual project"]'), frame = iframe.contentFrame();
      if (!touch) {
        assert.ok(connectionRequests >= 2, 'A lost preview connection response is retried');
        assert.match(await iframe.getAttribute('src') || '', /[?&]__slightnudge_refresh=/, 'An older bridge gets one automatic reload');
      }
      const heading = frame.locator('#headline');
      await heading.waitFor();
      assert.equal(await heading.textContent(), 'Edit this headline');
      if (width) await waitFor(() => iframe.evaluate((frame, expected) => frame.clientWidth === expected, width), 'The preview uses the requested viewport width');
      const tap = (element: Locator) => touch ? element.tap({ timeout: 20000 }) : element.click({ timeout: 20000 });
      const select = async (id: string) => {
        await tap(frame.locator(`#${id}`));
        await page.locator(`[data-sn-selection-box][data-sn-id="${id}"]`).waitFor({ timeout: 6000 });
      };
      const status = page.getByLabel('Draft status', { exact: true });
      let changes = 0;
      const waitForDraft = () => {
        changes++;
        return status.filter({ hasText: `Draft saved · ${changes} ${changes === 1 ? 'change' : 'changes'}` }).first().waitFor({ state: 'attached', timeout: 45000 });
      };
      const editHeadline = async () => {
        await tap(page.getByRole('toolbar', { name: 'Selection formatting' }).getByRole('button', { name: 'Edit text', exact: true }));
        const field = frame.getByRole('textbox', { name: 'Edit selected text' });
        if (touch) await tap(field);
        await field.fill('Updated headline');
        const [response] = await Promise.all([
          page.waitForResponse(response => response.request().method() === 'POST' &&
            new URL(response.url()).pathname === '/api/slightnudge/preview', { timeout: 45000 }),
          touch ? tap(page.getByRole('button', { name: 'Done editing text', exact: true }).first()) : field.press('Control+Enter'),
        ]);
        const result = await response.json();
        assert.ok(result.success && result.id, result.error);
        await waitForDraft();
        await frame.getByRole('heading', { name: 'Updated headline' }).waitFor();
      };
      await select('headline');
      if (touch) {
        const authoredStyle = await heading.getAttribute('style');
        await editHeadline();
        assert.equal(await heading.getAttribute('style'), authoredStyle, 'Touch text editing preserves the authored style before any layout draft');
      }
      const resize = frame.locator('[data-resize-handle="e"]:enabled');
      await resize.waitFor({ timeout: 90000 });
      assert.equal(await page.locator('[data-sn-selection-box] [data-resize-handle="e"]').count(), 0, 'The native resize control has no outer duplicate');
      const messageCount = () => heading.evaluate(el => el.ownerDocument.documentElement.dataset.incomingGestures ?? '0');
      const messagesBeforeResize = await messageCount();
      const scrollBeforeResize = await heading.evaluate(() => scrollY);
      const peerSize = await frame.locator('#peer').evaluate(el => el.getBoundingClientRect().width);
      const zoom = await page.evaluate(() => visualViewport?.scale);
      const resizedWidth = await exerciseQueuedResize({ page, element: heading, status,
        reselect: async () => { await select('peer'); await select('headline'); },
        drag: async (check, attempt) => {
          const width = await heading.evaluate(node => node.getBoundingClientRect().width);
          const dx = attempt === 2 && touch ? 28 : -28;
          await drag(page, resize, touch, dx, 0, async () => {
            await waitFor(() => heading.evaluate((el, previous) => Math.abs(el.getBoundingClientRect().width - previous) > 10, width), 'Resize responds before releasing the pointer');
            await check();
          });
        },
      });
      assert.equal(await messageCount(), messagesBeforeResize, 'Both resizes stay inside the preview during input');
      changes++;
      await waitForDraft();
      assert.ok(Math.abs(resizedWidth - await heading.evaluate(el => el.getBoundingClientRect().width)) < 2, 'Verifying both drafts keeps the final width');
      if (touch) assert.equal(await heading.textContent(), 'Updated headline');
      assert.equal(await frame.locator('#peer').evaluate(el => el.getBoundingClientRect().width), peerSize);
      const toggle = page.getByRole('button', { name: 'Free Move', exact: true }).first();
      await tap(toggle);
      const anchor = frame.getByRole('button', { name: 'Move element', exact: true });
      const initial = await heading.evaluate(el => el.getBoundingClientRect().top);
      const messagesBeforeMove = await messageCount();
      await drag(page, anchor, touch, 12, 24, async () => {
        await waitFor(() => heading.evaluate((el, top) => el.getBoundingClientRect().top > top + 10, initial), 'Move responds before releasing the pointer');
        assert.equal(await messageCount(), messagesBeforeMove, 'Move stays inside the preview during the drag');
        await waitFor(async () => {
          const [handle, outline] = await Promise.all([anchor.locator('.face').boundingBox(), heading.boundingBox()]);
          return Boolean(handle && outline && Math.abs(handle.x + handle.width / 2 - outline.x - outline.width / 2) < 2);
        }, 'The Move tab remains centered');
      });
      await waitForDraft();
      assert.equal(await page.evaluate(() => visualViewport?.scale), zoom);
      assert.equal(await heading.evaluate(() => scrollY), scrollBeforeResize);
      await tap(toggle);

      if (!touch) await editHeadline();
      const formatted = frame.locator('#formatted');
      await tap(formatted);
      await tap(page.getByRole('toolbar', { name: 'Selection formatting' }).getByRole('button', { name: 'Edit text', exact: true }));
      const formattedField = frame.getByRole('textbox', { name: 'Edit selected text' });
      await formattedField.waitFor();
      assert.equal(await formattedField.textContent(), 'Edit these words in place.');
      await formattedField.evaluate(element => {
        const text = element.querySelector('span')?.firstChild;
        if (!text) throw new Error('The original style run is missing');
        const range = document.createRange();
        range.selectNodeContents(text);
        const selection = window.getSelection();
        selection?.removeAllRanges(); selection?.addRange(range);
      });
      await page.keyboard.insertText('our wording');
      if (touch) await tap(page.getByRole('button', { name: 'Done editing text', exact: true }).first());
      else await formattedField.press('Enter');
      await waitForDraft();
      assert.equal(await formatted.locator('span').textContent(), 'our wording');
      assert.equal(await formatted.locator('span').evaluate(node => getComputedStyle(node).fontStyle), 'italic');
      assert.equal(readFileSync(source, 'utf8'), original, 'Live gestures and typing stay in the draft until Save');

      if (width) {
        console.log(`PASS imported plain CSS at ${width}px with touch — live resize, Move, and text draft`);
        continue;
      }
      const headingLayout = () => heading.evaluate(element => {
        const style = getComputedStyle(element);
        return [style.width, style.height, style.maxWidth, style.translate, style.fontFamily, style.fontSize, style.fontWeight, style.lineHeight];
      });
      const confirmedHeading = await headingLayout();
      await tap(heading);
      await tap(toggle);
      await anchor.and(frame.locator('[data-free]')).waitFor();

      // Hold an edit response while the user has already started another drag.
      const previewPattern = '**/api/slightnudge/preview';
      let releaseResponse!: () => void;
      let previewPrepared!: () => void;
      const released = new Promise<void>(resolve => { releaseResponse = resolve; });
      const prepared = new Promise<void>(resolve => { previewPrepared = resolve; });
      let retiredPreview: { documentId: string; url: string } | undefined;
      await page.route(previewPattern, async route => {
        if (route.request().postDataJSON()?.kind !== 'move') return route.continue();
        const response = await route.fetch();
        previewPrepared();
        await released;
        await route.fulfill({ response });
      });
      try {
        await drag(page, anchor, false, 24, 24, async () => {});
        await Promise.race([prepared, page.waitForTimeout(12000).then(() => { throw new Error('The first move never prepared a draft'); })]);
        await status.filter({ hasText: 'Updating draft' }).first().waitFor({ state: 'attached' });
        const grip = await anchor.boundingBox();
        assert.ok(grip);
        const x = grip.x + grip.width / 2, y = grip.y + grip.height / 2;
        await page.mouse.move(x, y);
        await page.mouse.down();
        try {
          await page.mouse.move(x + 24, y + 32, { steps: 4 });
          await page.locator('[aria-label="Editor toolbar"][inert]').waitFor({ state: 'attached', timeout: 10000 });
          retiredPreview = await page.evaluate(() => {
            const state = (window as Window & { previewLifecycle?: { documentId: string; dropOldDocumentEvents: boolean } }).previewLifecycle!;
            state.dropOldDocumentEvents = true;
            return { documentId: state.documentId, url: document.querySelector<HTMLIFrameElement>('iframe[title="Actual project"]')!.src };
          });
          const reply = page.waitForResponse(response => response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/slightnudge/preview');
          releaseResponse();
          assert.equal((await (await reply).json()).success, true);
          await heading.evaluate(() => setTimeout(() => location.reload(), 0));
          await page.waitForFunction(previous => (window as Window & { previewLifecycle?: { documentId: string } }).previewLifecycle?.documentId !== previous, retiredPreview.documentId);
        } finally { await page.mouse.up(); }
        // The draft read can retry after the first interrupted request.
        await status.filter({ hasText: `Draft saved · ${changes} changes` }).first().waitFor({ state: 'attached', timeout: 45000 });
        assert.equal(await heading.textContent(), 'Updated headline');
        assert.deepEqual(await headingLayout(), confirmedHeading, 'Reconnect restores the verified layout');
        assert.equal(await formatted.locator('span').textContent(), 'our wording');
        assert.equal(readFileSync(source, 'utf8'), original, 'An interrupted preview cannot write project files');
      } finally {
        releaseResponse();
        await page.unroute(previewPattern);
        await page.evaluate(() => {
          (window as Window & { previewLifecycle?: { dropOldDocumentEvents: boolean } }).previewLifecycle!.dropOldDocumentEvents = false;
        });
      }

      assert.ok(retiredPreview?.documentId);
      await heading.evaluate((_element, { retired, repositoryId }) => {
        const url = new URL(retired.url);
        parent.postMessage({ channel: 'slightnudge', type: 'source-navigating', documentId: retired.documentId,
          session: url.searchParams.get('__slightnudge_session'), repositoryId, pageUrl: url.href,
        }, url.searchParams.get('__slightnudge_parent')!);
      }, { retired: retiredPreview, repositoryId: id });
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert.equal(await page.locator('[data-source-ready]').getAttribute('data-source-ready'), 'true',
        'A delayed navigation event from the old document cannot disconnect the replacement preview');

      const peer = frame.locator('#peer');
      await page.evaluate(() => {
        (window as unknown as { previewLifecycle: { holdControls: boolean } }).previewLifecycle.holdControls = true;
      });
      await select('peer');
      await page.waitForFunction(() => (window as unknown as { previewLifecycle: { heldControls: MessageEvent | null } }).previewLifecycle.heldControls);
      const editPointBeforeControls = await page.evaluate(() => {
        const lifecycle = (window as unknown as { previewLifecycle: {
          holdControls: boolean; heldControls: MessageEvent; editPointBeforeControls: { x: number; y: number } | null;
        } }).previewLifecycle;
        lifecycle.holdControls = false;
        window.dispatchEvent(lifecycle.heldControls);
        return lifecycle.editPointBeforeControls;
      });
      const editPeer = page.getByRole('toolbar', { name: 'Selection formatting' }).getByRole('button', { name: 'Edit text', exact: true });
      await editPeer.waitFor();
      if (editPointBeforeControls) {
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        assert.equal(await editPeer.evaluate((button, point) => button.contains(document.elementFromPoint(point.x, point.y)), editPointBeforeControls),
          true, 'Late handle positions must not move Edit text away from its first clickable location');
        await page.mouse.click(editPointBeforeControls.x, editPointBeforeControls.y);
      } else await tap(editPeer);
      const peerField = frame.getByRole('textbox', { name: 'Edit selected text' });
      await peerField.fill('Editing continues after reconnection.');
      await peerField.press('Enter');
      await waitForDraft();
      await frame.getByText('Editing continues after reconnection.', { exact: true }).waitFor();
      console.log('PASS preview reconnect releases interrupted moves, recovers the confirmed draft, and accepts another edit');
      const formatting = page.getByRole('toolbar', { name: 'Selection formatting' });
      await formatting.getByRole('combobox', { name: 'Font size' }).selectOption('text-xl');
      await waitForDraft();
      await tap(formatting.getByRole('button', { name: 'Wrap long words' }));
      await waitForDraft();
      await tap(formatting.getByRole('button', { name: 'Typeface', exact: true }));
      await tap(page.getByRole('button', { name: 'SF Mono', exact: true }));
      await waitForDraft();
      const expectedTypography = { size: '20px', wrap: 'break-word', family: 'SF Mono' };
      const peerTypography = () => peer.evaluate(element => {
        const style = getComputedStyle(element);
        return { size: style.fontSize, wrap: style.overflowWrap, family: style.fontFamily.split(',')[0].trim().replace(/^["']|["']$/g, '') };
      });
      assert.deepEqual(await peerTypography(), expectedTypography);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await status.filter({ hasText: `Draft saved · ${changes} changes` }).first().waitFor({ state: 'attached', timeout: 90000 });
      assert.deepEqual(await peerTypography(), expectedTypography, 'Inline typography must survive draft reload');
      for (const operation of ['apply', 'undo']) {
        const warm = await fetch(`${server.url}/api/slightnudge/${operation}`, { signal: AbortSignal.timeout(90000) });
        assert.equal(warm.status, 405);
        await warm.arrayBuffer();
      }
      const draftFrame = await iframe.elementHandle();
      assert.ok(draftFrame);
      await tap(page.getByRole('button', { name: 'Save changes', exact: true }).first());
      await page.getByLabel('Editor notice').filter({ hasText: /^Changes saved$/ }).waitFor({ timeout: 90000 });
      assert.equal(await draftFrame.evaluate(node => node.isConnected), false, 'Save opens a fresh browser frame for the written revision');
      const savedHeading = frame.getByRole('heading', { name: 'Updated headline' });
      await savedHeading.waitFor();
      assert.deepEqual(await peerTypography(), expectedTypography);
      assert.ok(Math.abs(await savedHeading.evaluate(el => el.getBoundingClientRect().width) - resizedWidth) < 2, 'The saved CSS retains the newer resize');
      const saved = readFileSync(source, 'utf8');
      assert.match(saved, /translate:\s*-?\d+px \d+px/);
      assert.match(saved, /Updated headline/);
      assert.match(saved, /Editing continues after reconnection\./);
      assert.match(saved, /<span style="font-style: italic">our wording<\/span>/);
      assert.match(saved, /font: 600 22px\/1\.25 Arial/);
      await page.keyboard.press('Control+z');
      await page.getByLabel('Editor notice').filter({ hasText: /^Undid / }).waitFor({ timeout: 90000 });
      assert.equal(readFileSync(source, 'utf8'), original);
      await frame.getByRole('heading', { name: 'Edit this headline', exact: true }).waitFor();
      console.log(`PASS imported plain CSS at ${width ?? 'desktop'} — live resize, Move, text, verified Save, and undo`);
    } catch (error) {
      console.error('Workflow failure', error);
      console.error(await page.getByLabel('Draft status', { exact: true }).allTextContents().catch(() => []));
      console.error(await page.getByLabel('Editor notice').allTextContents().catch(() => []));
      console.error(await page.evaluate(() => (window as Window & { previewFailures?: string[] }).previewFailures).catch(() => []));
      console.error('Preview commands', await page.frameLocator('iframe[title="Actual project"]').locator('html')
        .getAttribute('data-test-commands', { timeout: 2000 }).catch(() => null));
      console.error('Preview state', await page.evaluate(() => {
        const section = document.querySelector('[data-source-ready]');
        const frame = section?.querySelector('iframe');
        return { ready: section?.getAttribute('data-source-ready'), url: frame?.src, message: section?.textContent?.trim() };
      }).catch(() => null));
      console.error('Frame snapshots', await Promise.all(page.frames().map(async document => ({
        url: document.url(),
        headline: await document.locator('#headline').textContent({ timeout: 1000 }).catch(() => null),
      }))));
      console.error('Saved source contains edited headline:', readFileSync(source, 'utf8').includes('Updated headline'));
      console.error(browserErrors);
      console.error(trace.join('\n'));
      console.error(server.output().slice(-4000));
      throw error;
    } finally { await page.close(); }
  }
} finally {
  await browser?.close();
  await preview?.close();
  await server.close();
}
