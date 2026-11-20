import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, type Browser, type BrowserContext, type Page, type Response } from 'playwright';
import { startFidelityServer } from './helpers/fidelity-server';

const prefix = [
  'select', 'hover', 'edit', 'undo', 'redo', 'save', 'undo', 'reload', 'second-tab',
  'select', 'edit', 'undo', 'edit', 'discard', 'select', 'select', 'edit', 'second-tab',
  'reload', 'save', 'select', 'select', 'reload', 'select', 'undo',
] as const; // Completed command prefix from seed 20261120.

async function ready(page: Page, timeout = 45_000) {
  await page.locator('[data-source-ready=true]').waitFor({ timeout });
  await page.locator('[aria-label="Visual editing workspace"][aria-busy="false"]').waitFor({ timeout });
}

const production = process.argv.includes('--production');
const smoke = production || process.argv.includes('--smoke');
const commands = smoke ? ['select', 'edit', 'save', 'reload', 'undo'] as const : prefix;
const workspace = await startFidelityServer(production);
let browser: Browser | undefined;
try {
  browser = await chromium.launch();
  const fixture = join(workspace.root, 'fixtures/1-plain-static.tsx');
  const original = readFileSync(fixture);
  for (const view of smoke ? ['full'] : ['full', 'fit']) {
    for (let trial = 1; trial <= 3; trial++) {
      const context: BrowserContext = await browser.newContext({ viewport: { width: 1600, height: 1000 }, serviceWorkers: 'block' });
      await context.route('**/*', route => new URL(route.request().url()).origin === workspace.url ? route.continue() : route.abort());
      try {
        await context.addInitScript(() => window.addEventListener('message', event => { if (event.data?.type === 'edit-result' && event.data.success === false) console.warn('Bridge refused:', event.data.reason); }));
        const page: Page = await context.newPage();
        const depthErrors: string[] = [];
        page.on('pageerror', error => console.error('Editor page error', error.message));
        page.on('console', message => {
          if (message.text().startsWith('Bridge refused:')) console.error(message.text());
          if (message.text().includes('Maximum update depth exceeded')) depthErrors.push(message.text());
        });
        const button = (name: string) => page.getByRole('button', { name, exact: true });
        const frame = page.frameLocator('iframe[title="Actual project"]');
        const heading = frame.locator('#target');
        const fontSize = page.getByRole('toolbar', { name: 'Selection formatting' }).getByRole('combobox', { name: 'Font size' });
        const load = () => page.reload({ waitUntil: 'domcontentloaded' });
        await page.goto(`${workspace.url}/editor?view=${view}`, { waitUntil: 'domcontentloaded' });
        await ready(page);
        let saved = false;
        for (const [index, command] of commands.entries()) {
          const before = readFileSync(fixture);
          try {
            switch (command) {
              case 'select': await heading.click(); break;
              case 'hover': await heading.hover(); break;
              case 'edit': {
                await heading.click();
                const response: Promise<Response> = page.waitForResponse(result => new URL(result.url()).pathname.endsWith('/preview') && result.request().method() === 'POST');
                await fontSize.selectOption('text-4xl');
                const proposed: Response = await response;
                assert.ok(proposed.ok(), 'Style preview returned ' + proposed.status());
                await frame.locator('#target.text-4xl').waitFor();
                break;
              }
              case 'save':
                await button('Save changes').click();
                await page.getByLabel('Draft status', { exact: true }).filter({ hasText: /^Saved$/ }).waitFor();
                saved = true;
                break;
              case 'undo':
                await button('Undo').click();
                await frame.locator('#target.text-2xl').waitFor();
                saved = false;
                break;
              case 'redo':
                await button('Redo').click();
                await frame.locator('#target.text-4xl').waitFor();
                break;
              case 'discard': {
                const discard = button('Discard draft');
                if (!await discard.isVisible()) await button('Toggle design panel').click();
                await discard.click();
                break;
              }
              case 'reload': await load(); break;
              case 'second-tab': {
                const other = await context.newPage();
                await other.goto(`${workspace.url}/editor?view=${view}`, { waitUntil: 'domcontentloaded' });
                await ready(other);
                await other.close();
                break;
              }
            }
            await ready(page, 45_000);
            if (smoke && command === 'reload') await frame.locator('#target.text-4xl').waitFor({ timeout: 10_000 });
            const after = readFileSync(fixture);
            if (command !== 'save' && command !== 'undo') assert.deepEqual(after, before);
            if (!saved) assert.deepEqual(after, original);
            else assert.match(after.toString(), /\btext-4xl\b/);
          } catch (error) {
            throw new Error(`${view} trial ${trial}, step ${index + 1} ${command}, depth warnings: ${depthErrors.length}`, { cause: error });
          }
        }
        let writesAfterUndo = 0;
        page.on('request', request => {
          if (request.method() === 'POST' && /\/(apply|undo|change-set)$/.test(new URL(request.url()).pathname)) writesAfterUndo++;
        });
        try {
          await load();
          await ready(page, 10_000);
        } catch (error) {
          throw new Error(`${view} trial ${trial}: immediate reload after saved Undo, depth warnings: ${depthErrors.length}`, { cause: error });
        }
        assert.equal(depthErrors.length, 0, depthErrors.join('\n'));
        assert.deepEqual(readFileSync(fixture), original);
        assert.equal(writesAfterUndo, 0);
        console.log(`PASS seed 20261120 ${view}, trial ${trial} of 3`);
      } finally { await context.close(); }
    }
  }
} catch (error) {
  console.error(workspace.output().slice(-5000));
  throw error;
} finally {
  await browser?.close();
  await workspace.close();
}

