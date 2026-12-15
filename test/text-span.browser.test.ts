import assert from 'node:assert/strict';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, type Browser, type Locator } from 'playwright';
import { startFidelityServer } from './helpers/fidelity-server';
import { findFreePort } from './helpers/test-server';

const id = 'local-haven-saas';
const originalRoot = resolve(process.env.SLIGHTNUDGE_HAVEN_PROJECT || '.slightnudge/repositories/' + id);
const sourcePath = 'src/components/Hero.tsx';
const originalConfig = existsSync(join(originalRoot, 'vite.config.slightnudge-original.ts'))
  ? join(originalRoot, 'vite.config.slightnudge-original.ts')
  : join(originalRoot, 'vite.config.ts');

async function until<T>(read: () => Promise<T>, predicate: (result: T) => boolean, description: string, timeout = 15000) {
  const deadline = Date.now() + timeout;
  do {
    const result = await read();
    if (predicate(result)) return result;
    await delay(40);
  } while (Date.now() < deadline);
  assert.fail(description);
}

let server: Awaited<ReturnType<typeof startFidelityServer>> | undefined;
let vite: ChildProcess | undefined;
let browser: Browser | undefined;

try {
  const port = await findFreePort(56300);
  const projectUrl = 'http://127.0.0.1:' + port;
  let viteLog = '';

  server = await startFidelityServer(false, workspace => {
    const project = join(workspace, '.slightnudge/repositories', id);
    mkdirSync(project, { recursive: true });
    for (const directory of ['src', 'public']) cpSync(join(originalRoot, directory), join(project, directory), { recursive: true });
    symlinkSync(join(originalRoot, 'node_modules'), join(project, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
    for (const file of ['index.html', 'package.json', 'package-lock.json', 'postcss.config.js', 'tsconfig.json', 'tsconfig.app.json', 'tsconfig.node.json']) {
      copyFileSync(join(originalRoot, file), join(project, file));
    }
    const cache = JSON.stringify(join(workspace, '.slightnudge', 'haven-text-vite-cache'));
    writeFileSync(join(project, 'vite.config.ts'), readFileSync(originalConfig, 'utf8').replace('defineConfig({', `defineConfig({ cacheDir: ${cache},`));
    execFileSync('git', ['init', '--quiet'], { cwd: project, windowsHide: true, stdio: 'pipe' });
    execFileSync('git', ['add', '--intent-to-add', '--', 'src', 'index.html', 'package.json'], { cwd: project, windowsHide: true, stdio: 'pipe' });
    writeFileSync(join(workspace, '.slightnudge/repositories.json'), JSON.stringify([{
      id, name: 'Haven SaaS', owner: 'local', url: projectUrl, defaultBranch: 'main', localPath: project, importedAt: new Date().toISOString(),
    }]));
  }, { warmup: false });

  const project = join(server.root, '.slightnudge/repositories', id);
  const sourceFile = join(project, sourcePath);
  const originalSource = readFileSync(sourceFile);

  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.route(url => /^https?:$/.test(url.protocol) && url.hostname !== '127.0.0.1', route =>
    ['image', 'font', 'stylesheet'].includes(route.request().resourceType()) ? route.fulfill({ status: 204 }) : route.continue());

  await page.goto(server.url + '/studio/' + id, { waitUntil: 'domcontentloaded', timeout: 90000 });
  const adapterPost = page.waitForResponse(res => new URL(res.url()).pathname.endsWith('/adapter') && res.request().method() === 'POST', { timeout: 90000 });
  await page.getByRole('button', { name: 'Enable source mapping', exact: true }).click({ timeout: 90000 });
  assert.equal((await (await adapterPost).json()).success, true);

  vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
    cwd: project, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
  });
  vite.stdout?.on('data', d => { viteLog += String(d); });
  vite.stderr?.on('data', d => { viteLog += String(d); });
  await until(async () => viteLog, log => log.includes(projectUrl), 'Vite did not start', 60000);

  const editorUrl = new URL('/editor/' + id, server.url);
  editorUrl.searchParams.set('preview', projectUrl + '/');
  editorUrl.searchParams.set('view', 'full');
  await page.goto(editorUrl.href, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.locator('[data-source-ready="true"]').waitFor({ timeout: 90000 });

  const iframe = page.frameLocator('iframe[title="Actual project"]');
  const doubleClickWord = async (element: Locator, word: string) => {
    const point = await element.evaluate((node, word) => {
      const text = [...node.childNodes].find(child => child.nodeType === Node.TEXT_NODE && child.textContent?.includes(word));
      if (!text) throw new Error('The word is absent from the rendered text');
      const start = text.textContent!.indexOf(word);
      const range = document.createRange();
      range.setStart(text, start);
      range.setEnd(text, start + word.length);
      const wordBox = range.getClientRects()[0], box = node.getBoundingClientRect();
      return { x: (wordBox.left + wordBox.width / 2 - box.left) / box.width,
        y: (wordBox.top + wordBox.height / 2 - box.top) / box.height };
    }, word);
    const box = await element.boundingBox();
    assert.ok(box);
    await page!.mouse.dblclick(box.x + box.width * point.x, box.y + box.height * point.y);
  };
  const draftTextRequest = () => page!.waitForResponse(res =>
    new URL(res.url()).pathname === '/api/slightnudge/preview' && res.request().method() === 'POST' &&
    res.request().postDataJSON()?.kind === 'text', { timeout: 60000 });

  const headline = iframe.locator('h1').first();
  await doubleClickWord(headline, 'quiet');
  const inlineField = iframe.getByRole('textbox', { name: 'Edit selected text' });
  await inlineField.waitFor();
  await until(() => inlineField.evaluate(() => getSelection()?.toString()), text => text === 'quiet', 'The formatted headline did not highlight the clicked word');
  assert.equal(await inlineField.textContent(), await headline.textContent());
  await page.keyboard.insertText('calm');
  const partEdit = draftTextRequest();
  await inlineField.press('Enter');
  const partResult = await (await partEdit).json();
  assert.equal(partResult.success, true, partResult.error);
  await until(() => headline.textContent(), text => Boolean(text?.includes('A calm place')), 'The revised headline did not render');
  assert.equal(await headline.locator('span.italic').textContent(), 'modern student');

  const edgeOfWord = async (word: string, end: boolean) => {
    const local = await headline.evaluate((host, { word, end }) => {
      const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
      let node = walker.nextNode();
      while (node && !node.textContent?.includes(word)) node = walker.nextNode();
      if (!node) throw new Error('The word is absent from the headline');
      const start = node.textContent!.indexOf(word) + (end ? word.length - 1 : 0);
      const range = document.createRange();
      range.setStart(node, start); range.setEnd(node, start + 1);
      const glyph = range.getBoundingClientRect(), box = host.getBoundingClientRect();
      return { x: (glyph.left + glyph.width * (end ? .85 : .15) - box.left) / box.width, y: (glyph.top + glyph.height / 2 - box.top) / box.height };
    }, { word, end });
    const box = await headline.boundingBox();
    assert.ok(box);
    return { x: box.x + box.width * local.x, y: box.y + box.height * local.y };
  };
  const dragHeadlinePhrase = async () => {
    const [start, end] = await Promise.all([edgeOfWord('the', false), edgeOfWord('modern', true)]);
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x, start.y + 6);
    await page.mouse.move(end.x, end.y, { steps: 7 });
    await page.mouse.up();
  };
  await dragHeadlinePhrase();
  const selectionBadge = page.locator('[data-sn-selection-chip="true"]');
  await until(() => selectionBadge.textContent(), text => Boolean(text?.includes('the modern')), 'Dragging across styles highlights the exact phrase');
  await page.keyboard.type('our');
  await inlineField.waitFor();
  assert.equal(await inlineField.textContent(), 'A calm place for our student to breathe.');
  assert.equal(await headline.locator('span.italic').textContent(), ' student');
  await inlineField.press('Control+a');
  await page.keyboard.insertText('The entire headline is editable.');
  assert.equal(await inlineField.textContent(), 'The entire headline is editable.');
  await inlineField.press('Escape');
  await inlineField.waitFor({ state: 'hidden' });
  assert.equal(await headline.textContent(), 'A calm place for the modern student to breathe.');
  assert.equal(await headline.locator('span.italic').textContent(), 'modern student');

  const heroCopy = iframe.locator('p').filter({ hasText: 'Haven provides an elevated digital space' }).first();
  await heroCopy.click();
  await page.locator('[data-sn-selection-box="true"]').waitFor({ timeout: 15000 });
  const freeMove = page.getByRole('button', { name: 'Free Move', exact: true });
  await freeMove.click();
  await doubleClickWord(heroCopy, 'Haven');
  await inlineField.waitFor();
  await page.keyboard.press('Escape');
  await inlineField.waitFor({ state: 'hidden' });
  assert.equal(await freeMove.getAttribute('aria-pressed'), 'true');
  await freeMove.click();

  await doubleClickWord(heroCopy, 'professional');
  await until(() => inlineField.evaluate(() => getSelection()?.toString()), text => text === 'professional',
    'Double-click did not select the word for replacement');
  const wordEdit = draftTextRequest();
  await page.keyboard.insertText('practical');
  await page.keyboard.press('Enter');
  const wordResult = await (await wordEdit).json();
  assert.equal(wordResult.success, true, wordResult.error);
  await until(() => heroCopy.textContent(), text => Boolean(text?.includes('practical support.')), 'The replacement word did not render');

  const editTextBtn = page.locator('[data-sn-toolbar="true"]').getByRole('button', { name: 'Edit text' });
  await editTextBtn.waitFor({ timeout: 60000 });
  await editTextBtn.click();

  // Wait for contenteditable and highlight the revised phrase.
  await until(
    () => heroCopy.evaluate(el => el.getAttribute('contenteditable') === 'plaintext-only'),
    Boolean,
    'Edit text did not activate contenteditable',
  );
  await heroCopy.evaluate(el => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const node = walker.nextNode();
    if (!node || !node.textContent) throw new Error('Missing text node');
    const target = 'practical support.';
    const idx = node.textContent.indexOf(target);
    if (idx < 0) throw new Error('Missing target phrase');
    const range = document.createRange();
    range.setStart(node, idx);
    range.setEnd(node, idx + target.length);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
  });

  const selectionChip = page.locator('[data-sn-selection-chip="true"]');
  await selectionChip.waitFor({ timeout: 10000 });
  assert.ok((await selectionChip.textContent())?.includes('practical support.'));

  // Toggle Bold on the selected phrase
  const boldPreview = page.waitForResponse(
    res => new URL(res.url()).pathname === '/api/slightnudge/preview' && res.request().method() === 'POST' && res.request().postDataJSON()?.kind === 'text-span',
    { timeout: 60000 },
  );
  await page.locator('[data-sn-toolbar="true"]').getByRole('button', { name: 'Toggle bold' }).click();
  const boldData = await (await boldPreview).json();
  assert.equal(boldData.success, true, boldData.error);
  assert.equal(boldData.spanClassName, 'font-bold');

  // Disk stays untouched while staged in memory
  assert.deepEqual(readFileSync(sourceFile), originalSource);

  // Chain Text color: Green onto the exact same selection without nesting <span><span>
  const moreBtn = page.locator('[data-sn-toolbar="true"]').getByRole('button', { name: 'More formatting options' });
  await moreBtn.click();
  const colorPreview = page.waitForResponse(
    res => new URL(res.url()).pathname === '/api/slightnudge/preview' && res.request().method() === 'POST' && res.request().postDataJSON()?.kind === 'text-span',
    { timeout: 60000 },
  );
  await page.getByRole('button', { name: 'Text color: Green' }).click();
  const colorData = await (await colorPreview).json();
  assert.equal(colorData.success, true, colorData.error);
  assert.equal(colorData.spanClassName, 'font-bold text-emerald-600');

  const draftSpan = heroCopy.locator('span');
  assert.equal(await draftSpan.count(), 1);
  assert.equal(await draftSpan.first().textContent(), 'practical support.');

  // The same source utility can be present while the project paints a different color.
  await draftSpan.evaluate(el => {
    const rule = document.createElement('style');
    rule.id = 'test-phrase-override';
    rule.textContent = 'p span { color: rgb(80, 0, 80) !important; }';
    document.head.append(rule);
  });
  if (!(await page.getByRole('button', { name: 'Text color: Green' }).isVisible())) await moreBtn.click();
  const repeatColor = page.waitForResponse(
    res => new URL(res.url()).pathname === '/api/slightnudge/preview' && res.request().method() === 'POST' &&
      res.request().postDataJSON()?.kind === 'text-span', { timeout: 60000 },
  );
  await page.getByRole('button', { name: 'Text color: Green' }).click();
  assert.equal((await (await repeatColor).json()).changed, false);
  await page.getByLabel('Editor notice').filter({ hasText: /overrides this text color/ }).waitFor();
  assert.equal(await draftSpan.evaluate(el => getComputedStyle(el).color), 'rgb(80, 0, 80)');
  await draftSpan.evaluate(() => document.querySelector('#test-phrase-override')?.remove());

  await page.getByRole('dialog', { name: 'Quick actions' }).waitFor({ state: 'hidden' });
  await doubleClickWord(draftSpan, 'practical');
  await inlineField.waitFor();
  await until(() => inlineField.evaluate(() => getSelection()?.toString()), text => text === 'practical', 'The styled word was not selected for replacement');
  await page.keyboard.insertText('personal');
  const styledWordEdit = draftTextRequest();
  await inlineField.press('Enter');
  const styledWord = await (await styledWordEdit).json();
  assert.equal(styledWord.success, true, styledWord.error);
  await until(() => draftSpan.textContent(), text => text === 'personal support.', 'The styled phrase did not keep its text update');
  assert.equal(await draftSpan.getAttribute('class'), 'font-bold text-emerald-600');

  await dragHeadlinePhrase();
  await until(() => selectionBadge.textContent(), text => Boolean(text?.includes('the modern')),
    'The editor must highlight a range across authored formatting');
  const crossSpanPreview = page.waitForResponse(
    res => new URL(res.url()).pathname === '/api/slightnudge/preview' && res.request().method() === 'POST' &&
      res.request().postDataJSON()?.kind === 'text-span', { timeout: 60000 },
  );
  await page.locator('[data-sn-toolbar="true"]').getByRole('button', { name: 'Toggle bold' }).click();
  const crossSpanData = await (await crossSpanPreview).json();
  assert.equal(crossSpanData.success, true, crossSpanData.error);
  const mixedBold = headline.locator('span.font-bold');
  await until(() => mixedBold.count(), count => count === 2, 'Bold must render on both selected parts of the sentence');
  assert.deepEqual(await mixedBold.allTextContents(), ['the ', 'modern']);
  assert.equal(await mixedBold.last().evaluate(el => getComputedStyle(el).fontStyle), 'italic');
  assert.equal(await headline.locator('span.italic:not(.font-bold)').textContent(), ' student');
  assert.equal(await headline.textContent(), 'A calm place for the modern student to breathe.');

  // Save changes -> reload -> verify persisted span & styles
  const notice = page.getByLabel('Editor notice');
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await notice.filter({ hasText: /^Changes saved$/ }).waitFor({ timeout: 90000 });

  const savedSource = readFileSync(sourceFile, 'utf8');
  assert.ok(/<span className="font-bold text-emerald-600">(?:\{"personal support\."\}|personal support\.)<\/span>/.test(savedSource));
  assert.ok(savedSource.includes('<span className="italic font-bold">modern</span><span className="italic"> student</span>'));

  await page.reload({ waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.locator('[data-source-ready="true"]').waitFor({ timeout: 90000 });
  const reloadedSpan = iframe.locator('p span', { hasText: 'personal support.' }).first();
  await reloadedSpan.waitFor({ timeout: 15000 });
  const computed = await reloadedSpan.evaluate(el => ({
    weight: Number(getComputedStyle(el).fontWeight),
    cls: el.getAttribute('class') || '',
  }));
  assert.ok(computed.weight >= 700, `Expected bold weight >= 700, got ${computed.weight}`);
  assert.equal(computed.cls, 'font-bold text-emerald-600');
  assert.deepEqual(await headline.locator('span.font-bold').allTextContents(), ['the ', 'modern']);

  // Ctrl+Z Undo restores exact original Hero.tsx
  const undoReq = page.waitForRequest(req => new URL(req.url()).pathname === '/api/slightnudge/undo' && req.method() === 'POST', { timeout: 90000 });
  await page.keyboard.press('Control+z');
  await undoReq;
  await notice.filter({ hasText: /^Undid / }).waitFor({ timeout: 90000 });
  assert.deepEqual(readFileSync(sourceFile), originalSource);
  console.log('PASS Haven text and phrase edits, live color verification, Save, reload and exact Undo');
} finally {
  await browser?.close();
  vite?.kill('SIGTERM');
  await server?.close();
}
