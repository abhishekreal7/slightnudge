import assert from 'node:assert/strict';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, request, type Browser, type Page } from 'playwright';
import { startFidelityServer } from './helpers/fidelity-server';
import { findFreePort } from './helpers/test-server';
import { exerciseQueuedResize } from './helpers/queued-resize';

const repetitions = Number(process.env.SN_STRESS_EDITS ?? 16);
assert.ok(Number.isInteger(repetitions) && repetitions >= 2 && repetitions <= 48);
const apiClientsPerProject = Number(process.env.SN_STRESS_API_CLIENTS ?? 8);
assert.ok(Number.isInteger(apiClientsPerProject) && apiClientsPerProject >= 0 && apiClientsPerProject <= 12);
const browsersPerProject = Number(process.env.SN_STRESS_BROWSERS ?? 2);
assert.ok([1, 2].includes(browsersPerProject));
const apiOnly = process.env.SN_STRESS_API_ONLY === '1';
const hosted = process.env.SN_STRESS_HOSTED === '1';
const queuedResizeOnly = process.env.SN_STRESS_RESIZE_PENDING_ONLY === '1';
const havenId = 'local-haven-saas', keymailId = 'abhishekreal7-keymail';
const havenPort = await findFreePort(56090), keymailPort = await findFreePort(havenPort + 1);
const projectUrl = (port: number) => `http://127.0.0.1:${port}`;
const projects = [
  { name: 'Apex', file: 'fixtures/1-plain-static.tsx', selector: '#target' },
  { name: 'Haven', id: havenId, port: havenPort, file: 'src/components/Hero.tsx', selector: 'p[data-source-file="src/components/Hero.tsx"]' },
  { name: 'KeyMail', id: keymailId, port: keymailPort, file: 'src/components/landing/HeroSection.tsx', selector: 'p[data-source-file="src/components/landing/HeroSection.tsx"][class~="leading-relaxed"]' },
].filter(project => !process.env.SN_STRESS_PROJECT || project.name === process.env.SN_STRESS_PROJECT);
assert.ok(projects.length);
const imported = (id: string) => resolve('.slightnudge/repositories', id);
const copyRoot = (root: string, id: string) => join(root, '.slightnudge', 'repositories', id);
const sourcePath = (root: string, project: typeof projects[number]) => join(project.id ? copyRoot(root, project.id) : root, project.file);
const endpoint = (name: string) => `/api/slightnudge/${name}`;
const deadline = 45000;
const measured: number[] = [];
const apiMeasured: number[] = [];
let browser: Browser | undefined;
let server: Awaited<ReturnType<typeof startFidelityServer>> | undefined;
let staging: Awaited<ReturnType<typeof import('./helpers/hosted-editor-staging').startStagingDatabase>> | undefined;
const children: ChildProcess[] = [];
const childLogs = new Map<string, string>();

function timing(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  return { count: sorted.length, medianMs: Math.round(sorted[Math.floor(sorted.length / 2)] || 0), p95Ms: Math.round(sorted[Math.ceil(sorted.length * .95) - 1] || 0) };
}

function errorMessage(error: unknown) {
  return (error instanceof Error ? error.message : String(error)).replace(/x-slightnudge-token:[^\r\n]*/gi, 'x-slightnudge-token: [redacted]');
}

function prepare(root: string) {
  const records = [];
  for (const project of projects) {
    if (!project.id || !project.port) continue;
    const from = imported(project.id), to = copyRoot(root, project.id);
    mkdirSync(to, { recursive: true });
    for (const dir of ['src', 'public']) cpSync(join(from, dir), join(to, dir), { recursive: true });
    const vite = project.id === havenId;
    const files = vite ? ['index.html', 'postcss.config.js', 'tsconfig.app.json', 'tsconfig.node.json'] : ['postcss.config.mjs'];
    for (const file of [...files, 'package.json', 'package-lock.json', 'tsconfig.json']) copyFileSync(join(from, file), join(to, file));
    const config = vite ? 'vite.config.ts' : 'next.config.ts';
    const backup = join(from, config.replace('.ts', '.slightnudge-original.ts'));
    const contents = readFileSync(existsSync(backup) ? backup : join(from, config), 'utf8');
    if (vite) assert.match(contents, /defineConfig\(\{/);
    writeFileSync(join(to, config), vite ? contents.replace('defineConfig({', `defineConfig({ cacheDir: ${JSON.stringify(join(root, '.slightnudge', 'stress-vite-cache'))},`) : contents);
    symlinkSync(join(from, 'node_modules'), join(to, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
    execFileSync('git', ['init', '--quiet'], { cwd: to, windowsHide: true });
    execFileSync('git', ['add', '--intent-to-add', '--', 'src', 'package.json', 'tsconfig.json'], { cwd: to, windowsHide: true });
    records.push({ id: project.id, name: project.name, owner: 'Stress test', url: projectUrl(project.port), defaultBranch: 'main', localPath: to, importedAt: new Date().toISOString() });
  }
  writeFileSync(join(root, '.slightnudge', 'repositories.json'), JSON.stringify(records));
  if (apiOnly) return;
  for (const project of projects) {
    if (!project.id || !project.port) continue;
    const vite = project.id === havenId;
    const adapter = vite ? 'vite' : 'next';
    const install = vite ? 'installViteSourceAdapter' : 'installNextSourceAdapter';
    execFileSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e',
      `const adapter = await import('./lib/slightnudge/${adapter}-source-adapter.ts'); await adapter.${install}(${JSON.stringify(project.id)});`],
    { cwd: root, windowsHide: true, timeout: 60000 });
    const args = vite ? ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(project.port), '--strictPort']
      : ['node_modules/next/dist/bin/next', 'dev', '--webpack', '-H', '127.0.0.1', '-p', String(project.port)];
    const env: NodeJS.ProcessEnv = { ...process.env, NEXT_TELEMETRY_DISABLED: '1', NODE_ENV: 'development' };
    if (queuedResizeOnly && !vite) env.NEXT_FONT_GOOGLE_MOCKED_RESPONSES = join(root, 'test-fidelity-fonts.cjs');
    const child = spawn(process.execPath, args, { cwd: copyRoot(root, project.id), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env });
    children.push(child);
    for (const stream of [child.stdout, child.stderr]) stream?.on('data', data => childLogs.set(project.name, ((childLogs.get(project.name) || '') + data).slice(-5000)));
  }
}

async function until<T>(read: () => Promise<T>, accept: (value: T) => boolean, description: string, timeout = deadline) {
  const started = performance.now();
  do {
    const value = await read();
    if (accept(value)) return value;
    await delay(35);
  } while (performance.now() - started < timeout);
  assert.fail(description);
}

async function openSession(browser: Browser, base: string, project: typeof projects[number], user: number) {
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  await context.route(url => /^https?:$/.test(url.protocol) && url.hostname !== '127.0.0.1', route =>
    ['image', 'font', 'stylesheet'].includes(route.request().resourceType()) ? route.fulfill({ status: 204 }) : route.abort());
  const page = await context.newPage();
  const devtools = await context.newCDPSession(page);
  await devtools.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  page.setDefaultTimeout(deadline);
  const errors: string[] = [];
  const refusals: string[] = [];
  page.on('pageerror', error => errors.push(`${page.url()} ${error.stack || error.message}`));
  page.on('console', message => {
    if (message.text().startsWith('Stress bridge refusal:')) refusals.push(message.text());
  });
  page.on('response', response => {
    const request = response.request();
    if (request.method() === 'POST' && new URL(request.url()).pathname === endpoint('preview') && response.ok()) {
      const timing = request.timing();
      if (timing.responseStart >= 0) measured.push(timing.responseStart);
    }
  });
  // Pass browser JavaScript as source so tsx's function-name helper stays in Node.
  await page.addInitScript(`(() => {
    // Keep the simulated users from competing for the host clipboard.
    let clipboard = '';
    Object.defineProperty(navigator, 'clipboard', { value: {
      writeText: async value => { clipboard = value; }, readText: async () => clipboard,
    } });
    window.addEventListener('message', ({ data }) => {
      if (data?.channel === 'slightnudge' && data.type === 'edit-result' && !data.success && data.reason) {
        console.info('Stress bridge refusal:', data.reason);
      }
    });
    document.addEventListener('DOMContentLoaded', () => {
      let last = '';
      new MutationObserver(() => {
        const notice = document.querySelector('[aria-label="Editor notice"]')?.textContent?.trim() || '';
        if (notice && notice !== last) console.info('Stress bridge refusal:', notice);
        last = notice;
      }).observe(document.body, { subtree: true, childList: true, characterData: true });
    });
    const original = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const path = new URL(input instanceof Request ? input.url : input.toString(), location.href).pathname;
      if (init?.method === 'POST' && path === window.__stressTimeout) {
        window.__stressTimeout = undefined;
        return original(input, { ...init, signal: AbortSignal.timeout(650) });
      }
      return original(input, init);
    };
  })()`);
  const editor = new URL(project.id ? '/editor/' + project.id : '/editor', base);
  editor.searchParams.set('view', 'full');
  if (project.port) editor.searchParams.set('preview', projectUrl(project.port) + '/');
  const frame = page.frameLocator('iframe[title="Actual project"]');
  const target = frame.locator(project.selector).first();
  const editorText = frame.getByRole('textbox', { name: 'Edit selected text' });
  const ready = () => page.locator('[data-source-ready="true"]').waitFor({ timeout: 90000 });
  const idle = () => page.locator('[aria-label="Visual editing workspace"][aria-busy="false"]').waitFor({ timeout: 90000 });
  const status = page.getByLabel('Draft status', { exact: true }).filter({ visible: true }).first();
  const notice = page.getByLabel('Editor notice');
  const draftKey = 'slightnudge:studio:continuous-draft:v1' + (project.id ? ':' + project.id : '');
  const checkpoint = () => page.evaluate(key => localStorage.getItem(key), draftKey);
  const interruptedText = () => page.evaluate(key => sessionStorage.getItem(`${key}:unstaged-text`), draftKey);
  const save = () => page.getByRole('button', { name: 'Save changes', exact: true }).click();
  const saved = () => notice.filter({ hasText: /^Changes saved$/ }).waitFor({ timeout: 90000 });
  const undo = () => page.keyboard.press('Control+z');
  const read = () => target.textContent().then(value => value?.trim());
  const expectText = (value: string, timeout?: number) => until(read, actual => actual === value, `${project.name} user ${user} did not retain ${value}`, timeout);
  const selectText = async (locator = target, canvasPointer = false) => {
    if (canvasPointer) await locator.scrollIntoViewIfNeeded();
    const position = await locator.evaluate(element => {
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      let text: Node | null;
      while ((text = walker.nextNode())) {
        const first = text.textContent?.search(/\S/) ?? -1;
        if (first < 0 || !text.textContent) continue;
        const index = Math.min(first + 4, text.textContent.length - 1);
        const glyph = document.createRange();
        glyph.setStart(text, index);
        glyph.setEnd(text, index + 1);
        const bounds = glyph.getBoundingClientRect(), box = element.getBoundingClientRect();
        if (bounds.width && bounds.height) return { x: bounds.left - box.left + bounds.width / 2, y: bounds.top - box.top + bounds.height / 2 };
      }
      throw new Error('No rendered text is available to edit');
    });
    if (canvasPointer) {
      const box = await locator.boundingBox();
      assert.ok(box, 'The text is visible on the canvas');
      await page.mouse.click(box.x + position.x, box.y + position.y);
    } else await locator.click({ position });
  };
  const beginText = async () => {
    const edit = page.getByRole('toolbar', { name: 'Selection formatting' }).getByRole('button', { name: 'Edit text', exact: true });
    if (!await edit.isVisible()) await selectText();
    await edit.click();
    await editorText.waitFor();
  };
  const replace = async (value: string) => {
    await beginText();
    await editorText.press('Control+a');
    await page.keyboard.insertText(value);
    assert.equal(await editorText.textContent(), value);
    await page.keyboard.press('Enter');
  };
  const reload = async () => {
    try {
      await page.reload({ waitUntil: 'commit', timeout: 90000 });
    } catch (error) {
      if (!errorMessage(error).includes('ERR_NETWORK_IO_SUSPENDED')) throw error;
      console.warn(`${project.name}: Chromium suspended navigation, retrying reload`);
      await page.reload({ waitUntil: 'commit', timeout: 90000 });
    }
    await ready();
    await idle();
  };
  await page.goto(editor.href, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await ready(); await idle(); await target.waitFor();
  return { context, page, project, user, errors, refusals, checkpoint, interruptedText, frame, target, editorText, selectText, beginText, expectText, replace, reload, ready, idle, status, notice, save, saved, undo };
}

type Session = Awaited<ReturnType<typeof openSession>>;
const proposal = (session: Session, step: string | number) => `${session.project.name} user ${session.user} verified revision ${step}.`;

async function exerciseAPI(base: string, template: Record<string, unknown>, name: string, index: number) {
  const client = await request.newContext({ baseURL: base, extraHTTPHeaders: { origin: base }, timeout: 45000 });
  try {
    const token = (await (await client.get(endpoint('token'))).json()).token;
    let parentPreviewId: string | undefined;
    for (let step = 0; step < 4; step++) {
      const fields = step % 2 === 0 ? { kind: 'text', value: `${name} API client ${index} wording ${step}.` }
        : { kind: 'style', property: 'fontStyle', value: step === 1 ? 'italic' : 'not-italic' };
      const started = performance.now();
      const response = await client.post(endpoint('preview'), { headers: { 'x-slightnudge-token': token }, data: { ...template, ...fields, parentPreviewId } });
      const result = await response.json();
      assert.ok(result.success && result.id, `${name} API client ${index}: ${result.error || response.status()}`);
      apiMeasured.push(performance.now() - started);
      parentPreviewId = result.id;
    }
  } finally { await client.dispose(); }
}

async function exerciseSourceWrites(base: string, project: typeof projects[number], template: Record<string, unknown>, file: string, baseline: Buffer) {
  const client = await request.newContext({ baseURL: base, extraHTTPHeaders: { origin: base }, timeout: 45000 });
  try {
    const token = (await (await client.get(endpoint('token'))).json()).token;
    const post = async (action: string, data: object) => {
      const response = await client.post(endpoint(action), { headers: { 'x-slightnudge-token': token }, data });
      return response.json();
    };
    const proposals = await Promise.all([1, 2].map(async index => {
      const value = `${project.name} concurrent Save contender ${index}.`;
      const draft = await post('preview', { ...template, kind: 'text', value });
      assert.ok(draft.success && draft.id, draft.error || 'The contender must have a staged draft');
      return { previewId: draft.id, filePath: draft.filePath, value };
    }));
    assert.deepEqual(readFileSync(file), baseline);
    const scope = project.id ? { repositoryId: project.id, sourcePath: project.file } : {};
    const apply = (proposal: typeof proposals[number]) => post('apply', { previewId: proposal.previewId, ...scope });
    const outcomes = await Promise.all(proposals.map(apply));
    assert.equal(outcomes.filter(result => result.success).length, 1, JSON.stringify(outcomes.map(result => result.code)));
    const accepted = outcomes.findIndex(result => result.success);
    const winner = proposals[accepted], stale = proposals[1 - accepted];
    const receipt = await post('apply/status', { previewId: winner.previewId, ...scope });
    assert.ok(receipt.success && receipt.editId);
    const staleRetry = await apply(stale);
    assert.equal(staleRetry.success, false);
    assert.ok(readFileSync(file, 'utf8').includes(winner.value));
    const undoRequest = { previewId: winner.previewId, editId: receipt.editId, filePath: winner.filePath, ...scope };
    assert.ok((await post('undo', undoRequest)).success);
    assert.ok((await post('undo/status', undoRequest)).success);
    assert.deepEqual(readFileSync(file), baseline);
    assert.ok((await post('draft-view', { filePath: stale.filePath, previewId: stale.previewId, ...scope })).success);
    console.log(`${project.name}: one concurrent Save accepted, stale draft recoverable, Save and Undo receipts confirmed, exact source restored`);
  } finally { await client.dispose(); }
}

async function dropWriteResponse(session: Session, name: 'apply' | 'undo', run: () => Promise<void>) {
  let writes = 0;
  let statusReads = 0;
  const count = (request: import('playwright').Request) => {
    if (request.method() !== 'POST') return;
    const path = new URL(request.url()).pathname;
    if (path === endpoint(name)) writes++;
    if (path === endpoint(`${name}/status`)) statusReads++;
  };
  session.page.on('request', count);
  let responseCode = 0;
  await session.page.route(`**${endpoint(name)}`, async route => {
    const response = await route.fetch({ timeout: 60000 });
    responseCode = response.status();
    await route.abort('connectionreset');
  }, { times: 1 });
  try {
    await run();
    await until(async () => statusReads, value => value >= 1, `${session.project.name} did not reconcile dropped ${name} response`);
    assert.equal(responseCode, 200);
    assert.equal(writes, 1, `${session.project.name} must never send a second ${name} write after losing its response`);
  } finally { session.page.off('request', count); }
}

stress: try {
  const hostedTest = hosted ? await import('./helpers/hosted-editor-staging') : undefined;
  staging = process.env.SN_HOSTED_LIVE_TARGET ? hostedTest?.connectLiveStagingDatabase() : await hostedTest?.startStagingDatabase();
  server = await startFidelityServer(hosted && process.env.SN_HOSTED_TEST_BUILD === '1', prepare, { warmup: queuedResizeOnly && projects.some(project => !project.id), environment: staging && {
    ...staging.environment, SLIGHTNUDGE_STAGING_PREVIEW_ORIGINS: projects.flatMap(project => project.port ? [projectUrl(project.port)] : []).join(','),
  } });
  const { url, root } = server;
  const baseline = new Map(projects.map(project => [project.name, readFileSync(sourcePath(root, project))]));
  if (staging && hostedTest) {
    if (!apiOnly) await Promise.all(projects.filter(project => project.port).map(project => until(async () => {
      try { return (await fetch(projectUrl(project.port!), { signal: AbortSignal.timeout(90000) })).ok; } catch { return false; }
    }, Boolean, `${project.name} did not start`, 180000)));
    const hostedProjects = projects.map(project => ({
      ...project, source: baseline.get(project.name)!.toString('utf8'), previewUrl: project.port ? projectUrl(project.port) : url + '/studio/preview/fixture-1',
    }));
    const mode = process.env.SN_HOSTED_RENDER_MODE || undefined;
    assert.ok(mode === undefined || mode === 'hardware' || mode === 'software' || mode === 'both', 'Invalid hosted rendering mode');
    if (process.env.SN_HOSTED_FRAME_GATE === '1') {
      assert.ok(process.env.SN_HOSTED_TEST_BUILD === '1' && !apiOnly && mode && !process.env.SN_HOSTED_DRAG_TRACE && !process.env.SN_HOSTED_DRAG_PROFILE,
        'The frame gate requires a production build, explicit rendering mode, and uninstrumented browser drags');
    }
    const frameFailures: string[] = [];
    for (const renderMode of mode === 'both' ? ['software', 'hardware'] as const : [mode] as const) {
      frameFailures.push(...await hostedTest.exerciseHostedStaging(url, staging, hostedProjects, apiOnly, renderMode, server.restart));
    }
    assert.deepEqual(frameFailures, [], 'Hosted gestures missed the frame budget');
    break stress;
  }
  if (apiOnly) {
    const templates = projects.map(project => {
      const source = baseline.get(project.name)!.toString('utf8');
      const anchor = project.name === 'Haven' ? 'Haven provides an elevated digital space' : 'Stress-free lead management.';
      if (!project.id) return { filePath: project.file, elementId: 'target', tagName: 'h1', draft: true };
      const opening = source.lastIndexOf(project.name === 'Haven' ? '<p ' : '<motion.p', source.indexOf(anchor));
      assert.ok(opening >= 0);
      const line = source.slice(0, opening).split('\n').length;
      const column = opening - source.lastIndexOf('\n', opening);
      return { repositoryId: project.id, sourcePath: project.file, filePath: project.file, line, column, tagName: 'p', draft: true };
    });
    await fetch(url + endpoint('preview'), { signal: AbortSignal.timeout(90000) });
    const results = await Promise.allSettled(projects.flatMap((project, index) =>
      Array.from({ length: apiClientsPerProject }, (_, client) => exerciseAPI(url, templates[index], project.name, client))));
    console.log(JSON.stringify({ apiClients: results.length, completeClients: results.filter(result => result.status === 'fulfilled').length, apiPreview: timing(apiMeasured) }));
    for (const result of results) if (result.status === 'rejected') console.error(errorMessage(result.reason));
    const writes = await Promise.allSettled(projects.map((project, index) => exerciseSourceWrites(url, project, templates[index], sourcePath(root, project), baseline.get(project.name)!)));
    for (const result of writes) if (result.status === 'rejected') console.error(errorMessage(result.reason));
    assert.ok(results.every(result => result.status === 'fulfilled') && writes.every(result => result.status === 'fulfilled'));
    break stress;
  }
  await Promise.all(projects.filter(project => project.port).map(project => until(async () => {
    try { return (await fetch(projectUrl(project.port!), { signal: AbortSignal.timeout(30000) })).ok; } catch { return false; }
  }, Boolean, `${project.name} did not start`, 120000)));
  assert.equal((await fetch(url + endpoint('preview'), { signal: AbortSignal.timeout(90000) })).status, 405);
  browser = await chromium.launch();
  if (queuedResizeOnly) {
    const warmRoutes = ['pages', 'responsive', 'draft-view', 'apply', 'undo',
      ...projects.map(project => project.id ? `repositories/${project.id}/inspect` : 'inspect')];
    for (const route of warmRoutes) {
      const warm = await fetch(url + endpoint(route), { signal: AbortSignal.timeout(90000) });
      await warm.arrayBuffer();
    }
    for (const project of projects) {
      const session = await openSession(browser, url, project, 1);
      try {
        const { page, frame, target, status } = session;
        const originalWidth = await target.evaluate(element => element.getBoundingClientRect().width);
        const wording = proposal(session, 'before resize');
        const [textDraft] = await Promise.all([
          page.waitForResponse(response => response.request().method() === 'POST' &&
            new URL(response.url()).pathname === endpoint('preview'), { timeout: 90000 }),
          session.replace(wording),
        ]);
        const preparedText = await textDraft.json();
        assert.ok(preparedText.success, `${project.name} text draft: ${preparedText.error}`);
        await status.filter({ hasText: /Draft saved · 1 change$/ }).waitFor();
        const right = frame.locator('[data-resize-handle="e"]:enabled:visible');
        const left = frame.locator('[data-resize-handle="w"]:enabled:visible');
        await right.or(left).first().waitFor();
        const edge = await right.isVisible() ? right : left;
        const dx = edge === right ? -38 : 38;
        const width = () => target.evaluate(node => node.getBoundingClientRect().width);
        const peer = project.id === keymailId
          ? frame.locator(`div[data-source-file="${project.file}"]`).filter({ hasText: /^AI Email Automation/ }).last()
          : frame.locator(project.id ? 'h1[data-source-file]' : '#target + p').first();
        const result = await exerciseQueuedResize({ page, element: target, status,
          reselect: async () => {
            await session.selectText(peer, true);
            await session.selectText(target, true);
          },
          drag: async check => {
            const box = await edge.locator('.dot').boundingBox();
            assert.ok(box, `${project.name} resize dot must stay grabbable`);
            const x = box.x + box.width / 2, y = box.y + box.height / 2;
            const startWidth = await width();
            await page.mouse.move(x, y);
            await page.mouse.down();
            try {
              await page.mouse.move(x + dx, y, { steps: 4 });
              await until(width, value => value < startWidth - 10, `${project.name} held resize did not paint`);
              await check();
            } finally { await page.mouse.up(); }
          },
        });
        await status.filter({ hasText: /Draft saved · 3 changes$/ }).waitFor();
        const file = sourcePath(root, project);
        assert.deepEqual(readFileSync(file), baseline.get(project.name), 'Drafts must leave the project file untouched');
        const expectWidth = () => until(width, value => Math.abs(value - result) < 2, `${project.name} lost the newer resize`);
        await expectWidth();
        await session.reload();
        await session.expectText(wording);
        await expectWidth();
        await session.save();
        await session.saved();
        await session.expectText(wording);
        await expectWidth();
        assert.ok(readFileSync(file, 'utf8').includes(wording));
        await session.undo();
        await session.notice.filter({ hasText: /^Undid / }).waitFor({ timeout: 90000 });
        assert.deepEqual(readFileSync(file), baseline.get(project.name), 'Undo must restore the original bytes');
        await until(width, value => Math.abs(value - originalWidth) < 2, `${project.name} Undo did not restore its original width`);
        console.log(`${project.name}: grabbed the resize dot twice while the draft was pending, retained the text and final width, and verified Save and exact Undo`);
      } finally { await session.context.close(); }
    }
    break stress;
  }
  // Warm the two editor code paths before measuring concurrent requests.
  const sessions: Session[] = [];
  for (const project of projects) sessions.push(await openSession(browser, url, project, 1));
  if (browsersPerProject === 2) sessions.push(...await Promise.all(projects.map(project => openSession(browser!, url, project, 2))));
  console.log(`Ready: ${sessions.length} isolated Chrome sessions on one editor server`);
  const templates: Record<string, unknown>[] = [];
  const confirmedText = new Map<Session, string>();
  for (const session of sessions) {
    await session.page.bringToFront();
    try {
      const [prepared] = await Promise.all([
        session.page.waitForResponse(res => res.request().method() === 'POST' && new URL(res.url()).pathname === endpoint('preview')),
        session.replace(proposal(session, 1)),
      ]);
      const result = await prepared.json();
      assert.ok(result.success, `${session.project.name} initial draft: ${result.error}`);
      await session.status.filter({ hasText: /Draft saved · 1 change$/ }).waitFor();
      await session.expectText(proposal(session, 1));
      confirmedText.set(session, proposal(session, 1));
      const { parentPreviewId, ...template } = prepared.request().postDataJSON();
      templates.push(template);
    } catch (error) {
      console.error(session.project.name, { status: await session.status.allTextContents(), notices: await session.notice.allTextContents(), refusals: session.refusals,
        text: await session.target.textContent(), retained: await session.interruptedText() });
      throw error;
    }
  }
  const browserStress = Promise.allSettled(sessions.map(async session => {
    for (let revision = 2; revision <= repetitions; revision++) {
      const value = proposal(session, revision);
      await session.replace(value);
      await session.status.filter({ hasText: new RegExp(`Draft saved · ${revision} changes?$`) }).waitFor();
      await session.expectText(value);
      confirmedText.set(session, value);
    }
    await session.reload();
    await session.expectText(proposal(session, repetitions));
    console.log(`${session.project.name} user ${session.user}: ${repetitions} verified edits and reload`);
  }));
  const apiStress = Promise.allSettled(projects.flatMap((project, index) =>
    Array.from({ length: apiClientsPerProject }, (_, client) => exerciseAPI(url, templates[index], project.name, client))));
  const [failures, apiFailures] = await Promise.all([browserStress, apiStress]);
  for (const [index, result] of failures.entries()) if (result.status === 'rejected') {
    const session = sessions[index];
    console.error(session.project.name, session.user, { status: await session.status.allTextContents(), refusals: session.refusals }, errorMessage(result.reason));
  }
  for (const result of apiFailures) if (result.status === 'rejected') console.error(errorMessage(result.reason));
  console.log(JSON.stringify({ browserSessions: sessions.length, finishedBrowserSessions: failures.filter(result => result.status === 'fulfilled').length,
    browserEditsPerSession: repetitions, apiClients: apiFailures.length, browserPreview: timing(measured), apiPreview: timing(apiMeasured) }));
  const faultFailures = await Promise.allSettled(sessions.filter(session => session.user === 1).map(async session => {
    if (failures[sessions.indexOf(session)].status === 'rejected') {
      await session.reload();
      await session.expectText(confirmedText.get(session)!);
    }
    const timedOut = proposal(session, 'after timeout');
    await session.page.route(`**${endpoint('preview')}`, async route => {
      await delay(1000);
      await route.abort('timedout').catch(() => {});
    }, { times: 1 });
    await session.page.evaluate(path => Object.assign(window, { __stressTimeout: path }), endpoint('preview'));
    const [retryResponse] = await Promise.all([
      session.page.waitForResponse(res => res.request().method() === 'POST' && new URL(res.url()).pathname === endpoint('preview') && res.ok()),
      session.replace(timedOut),
    ]);
    assert.ok((await retryResponse.json()).success, 'The timed-out draft must be staged by the retry');
    await session.idle();
    await session.expectText(timedOut);
    confirmedText.set(session, timedOut);
    await session.page.route(`**${endpoint('draft-view')}`, route => route.abort('connectionreset'), { times: 1 });
    await session.page.getByRole('button', { name: 'Refresh preview', exact: true }).click();
    await session.ready();
    await session.expectText(timedOut);
    const whileTyping = proposal(session, 'while typing');
    await session.beginText();
    await session.editorText.press('Control+a');
    await session.page.keyboard.insertText(whileTyping);
    await session.status.filter({ hasText: 'Editing text…' }).waitFor();
    const previewRestarted = session.page.waitForEvent('framenavigated', { predicate: frame => Boolean(frame.parentFrame()) });
    await session.editorText.evaluate(() => { setTimeout(() => location.reload()); });
    await previewRestarted;
    await session.ready();
    await session.expectText(timedOut);
    assert.ok((await session.interruptedText())?.includes(whileTyping), 'Unexpected iframe navigation must retain what the user was typing');
    await session.reload();
    await session.expectText(timedOut);
    const disconnectedText = proposal(session, 'during outage');
    await session.page.route(`**${endpoint('preview')}`, route => route.abort('internetdisconnected'), { times: 2 });
    await session.replace(disconnectedText);
    await session.idle();
    await session.expectText(timedOut);
    await session.reload();
    assert.ok((await session.interruptedText())?.includes(disconnectedText));
    const copyText = session.page.getByRole('button', { name: 'Copy unstaged text', exact: true }).first();
    await copyText.click();
    await until(() => session.page.evaluate(() => navigator.clipboard.readText()), value => value === disconnectedText, 'The recovery control must copy the unverified wording');
    await session.replace(disconnectedText);
    await session.expectText(disconnectedText);
    await until(session.interruptedText, value => value === null, 'Verified wording should retire the tab recovery record');
    confirmedText.set(session, disconnectedText);
    console.log(`${session.project.name}: timeout retried, iframe and tab reconnected, outage wording recovered and staged`);
  }));
  for (const [index, result] of faultFailures.entries()) if (result.status === 'rejected') {
    const session = sessions[index];
    console.error(projects[index].name, { status: await session.status.allTextContents(), notices: await session.notice.allTextContents(), refusals: session.refusals,
      text: await session.target.textContent({ timeout: 5000 }).catch(() => undefined), retained: await session.interruptedText() }, errorMessage(result.reason));
  }

  const writeFailures = await Promise.allSettled(projects.map(async project => {
    const winner = sessions.find(session => session.project === project && session.user === 1)!;
    const loser = sessions.find(session => session.project === project && session.user === 2);
    const file = sourcePath(root, project);
    const winnerText = confirmedText.get(winner)!;
    await winner.reload();
    await winner.expectText(winnerText);
    await dropWriteResponse(winner, 'apply', async () => { await winner.save(); await winner.saved(); });
    assert.ok(readFileSync(file, 'utf8').includes(winnerText), `${project.name} saved the wrong revision`);
    if (loser) {
      const contender = confirmedText.get(loser)!;
      assert.ok((await loser.checkpoint())?.includes(contender));
      await loser.save();
      await loser.idle();
      assert.ok(readFileSync(file, 'utf8').includes(winnerText), `${project.name} allowed a stale draft to overwrite another user`);
      assert.ok((await loser.checkpoint())?.includes(contender), `${project.name} discarded the other user's draft`);
    }
    await dropWriteResponse(winner, 'undo', async () => { await winner.undo(); await winner.notice.filter({ hasText: /^Undid / }).waitFor({ timeout: 90000 }); });
    assert.deepEqual(readFileSync(file), baseline.get(project.name), `${project.name} Undo failed to restore exact bytes`);
    if (loser) {
      await loser.reload();
      await loser.expectText(confirmedText.get(loser)!);
    }
    console.log(`${project.name}: lost Save and Undo replies reconciled with one write each, exact Undo${loser ? ', stale draft kept' : ''}`);
  }));
  for (const [index, result] of writeFailures.entries()) if (result.status === 'rejected') console.error(projects[index].name, errorMessage(result.reason));
  const errors = sessions.flatMap(session => session.errors.map(error => `${session.project.name}: ${error}`));
  assert.deepEqual(errors, [], 'Uncaught browser errors during the stress run');
  assert.ok(failures.every(result => result.status === 'fulfilled'), 'A concurrent browser session failed');
  assert.ok(apiFailures.every(result => result.status === 'fulfilled'), 'A concurrent API client failed');
  assert.ok(faultFailures.every(result => result.status === 'fulfilled'), 'A transient preview timeout lost submitted wording');
  assert.ok(writeFailures.every(result => result.status === 'fulfilled'), 'A source write recovery failed');
} catch (error) {
  console.error(server?.output().slice(-3800));
  for (const [name, log] of childLogs) console.error(name, log.slice(-1500));
  throw error;
} finally {
  await browser?.close();
  for (const child of children) if (child.pid && child.exitCode === null) {
    if (process.platform === 'win32') {
      try { execFileSync('taskkill.exe', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); }
      catch { child.kill(); }
    } else child.kill();
  }
  await server?.close();
  await staging?.close();
}
