import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, type Browser } from 'playwright';
import { startFidelityServer } from './helpers/fidelity-server';

type AxeResult = { violations: { id: string; impact: string | null; nodes: { target: string[]; failureSummary?: string }[] }[] };
type AxeWindow = Window & { axe?: { run(): Promise<AxeResult> } };
const axeSource = process.argv[2];
const workspace = await startFidelityServer();
let browser: Browser | undefined;
try {
  browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, serviceWorkers: 'block' });
  await context.route('**/*', route => new URL(route.request().url()).origin === workspace.url ? route.continue() : route.abort());
  const page = await context.newPage();
  page.on('pageerror', error => console.error('Editor page error:', error.message));
  const wait = () => page.locator('[data-source-ready=true]').waitFor({ timeout: 45_000 });
  const startup = () => page.goto(workspace.url + '/editor?view=full', { waitUntil: 'domcontentloaded' });
  const scan = async (name: string) => {
    if (!axeSource) return;
    if (!await page.evaluate(() => Boolean((window as AxeWindow).axe))) await page.addScriptTag({ path: axeSource });
    const { violations } = await page.evaluate(() => (window as AxeWindow).axe!.run());
    const critical = violations.filter(item => item.impact === 'serious' || item.impact === 'critical');
    console.log(name, JSON.stringify(critical));
    return critical;
  };
  await startup();
  await wait();
  const initialAxe = await scan('editor default axe');
  const heading = page.frameLocator('iframe[title="Actual project"]').locator('#target');
  await heading.click();
  const selectedAxe = await scan('editor selected axe');
  assert.deepEqual([...(initialAxe || []), ...(selectedAxe || [])], [], 'no serious or critical editor violations');

  if (process.argv.includes('--axe-only')) console.log('PASS no serious or critical editor violations');
  else {
  const scopedElement = page.frameLocator('iframe[title="Actual project"]').locator('#features');
  const getControl = () => page.getByRole('combobox', { name: 'Constraint maximum width', exact: true });
  const scope = page.getByRole('combobox', { name: 'Responsive edit scope' });
  const fixture = join(workspace.root,'fixtures/1-plain-static.tsx');
  let expectedSource = readFileSync(fixture,'utf8');
  for (const edit of [{ scope: '', utility: 'max-w-md', pixels: '448px' }, { scope:'md', utility:'max-w-xl', pixels:'576px' }]) {
    await scopedElement.dispatchEvent('click');
    await page.locator('[data-source-key$="#features"]').waitFor();
    await scope.selectOption(edit.scope);
    const control = getControl();
    if (!await control.isVisible()) {
      const panel = page.locator('[data-editor-panel="inspector"]');
      if (!await panel.isVisible()) await page.getByRole('button',{name:'Toggle design panel',exact:true}).click();
      await panel.getByText('Constraints',{exact:true}).click();
    }
    const [response] = await Promise.all([
      page.waitForResponse(response => {
        return response.request().method() === 'POST' && new URL(response.url()).pathname.endsWith('/preview');
      }, { timeout: 90000 }),
      control.selectOption(edit.utility)
    ]);
    const result: { success?: boolean; error?: string } = await response.json();
    assert.equal(result.success, true, 'Maximum width preview at ' + (edit.scope || 'base') + ': ' + (result.error || response.status()));
    await page.getByLabel('Draft status').filter({hasText:'1 change pending'}).waitFor({ timeout: 90000 });
    const [saved] = await Promise.all([
      page.waitForResponse(r => new URL(r.url()).pathname.endsWith('/apply') && r.request().method() === 'POST', { timeout: 90000 }),
      page.getByRole('button',{name:'Save changes',exact:true}).click()
    ]);
    assert.equal((await saved.json()).success,true);
    await page.reload({ waitUntil:'domcontentloaded' });
    await wait();
    const effective = edit.scope ? edit.scope + ':' + edit.utility : edit.utility;
    expectedSource = expectedSource.replace(/className="sn-playground-trust[^"]*"/, source => source.slice(0,-1) + ' ' + effective + '"');
    assert.equal(readFileSync(fixture,'utf8'), expectedSource);
    assert.equal(await scopedElement.evaluate(element => getComputedStyle(element).maxWidth), edit.pixels);
  }
  console.log('PASS base and responsive maximum width persisted through reload');
  }
} catch (error) {
  console.error(workspace.output().slice(-5500));
  throw error;
} finally {
  await browser?.close();
  await workspace.close();
}
