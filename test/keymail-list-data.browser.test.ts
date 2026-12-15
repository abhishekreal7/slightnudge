import assert from 'node:assert/strict';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, type Browser } from 'playwright';
import { startFidelityServer } from './helpers/fidelity-server';
import { findFreePort } from './helpers/test-server';

// Use the real imported app with an isolated source copy and history.
const id = 'abhishekreal7-keymail';
const imported = resolve(process.env.SLIGHTNUDGE_KEYMAIL_PROJECT || join('.slightnudge/repositories', id));
const originalConfig = join(imported, 'next.config.slightnudge-original.ts');
assert.ok(existsSync(join(imported, 'node_modules/next/dist/bin/next')),
  `Install the KeyMail dependencies in ${imported} or set SLIGHTNUDGE_KEYMAIL_PROJECT to a checkout with dependencies installed.`);
const titlePath = 'src/components/landing/HowItWorksSection.tsx';
const pricePath = 'src/components/landing/PricingSection.tsx';
const featurePath = 'src/components/landing/EmailTypesSection.tsx';
const titleBefore = readFileSync(join(imported, titlePath));
const priceBefore = readFileSync(join(imported, pricePath));
const featureBefore = readFileSync(join(imported, featurePath));
const projectUrl = 'http://127.0.0.1:' + await findFreePort(56000);
let keymail: ChildProcess | undefined;
let browser: Browser | undefined;
let log = '';
let project = '';
let server: Awaited<ReturnType<typeof startFidelityServer>> | undefined;

try {
  server = await startFidelityServer(false, workspace => {
    project = join(workspace, '.slightnudge/repositories', id);
    mkdirSync(project, { recursive: true });
    for (const name of ['src', 'public']) cpSync(join(imported, name), join(project, name), { recursive: true });
    const probeRoute = join(project, 'src/app/editor-ownership-probe');
    mkdirSync(probeRoute);
    writeFileSync(join(probeRoute, 'page.tsx'), 'import OwnershipProbe from "./OwnershipProbe"; export default function Page(){return <main className="p-20"><OwnershipProbe/></main>}');
    writeFileSync(join(probeRoute, 'OwnershipProbe.tsx'), 'function ProbeTitle(){return <h2 className="text-2xl font-bold">Unique nested title</h2>} export default function OwnershipProbe(){return <section><ProbeTitle/></section>}');
    for (const name of ['package.json', 'package-lock.json', 'tsconfig.json', 'postcss.config.mjs']) copyFileSync(join(imported, name), join(project, name));
    copyFileSync(existsSync(originalConfig) ? originalConfig : join(imported, 'next.config.ts'), join(project, 'next.config.ts'));
    symlinkSync(join(imported, 'node_modules'), join(project, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
    execFileSync('git', ['init', '--quiet'], { cwd: project, windowsHide: true });
    execFileSync('git', ['add', '--', 'src', 'public', 'package.json', 'tsconfig.json'], { cwd: project, windowsHide: true, stdio: 'pipe' });
    writeFileSync(join(workspace, '.slightnudge/repositories.json'), JSON.stringify([{
      id, name: 'keymail', owner: 'abhishekreal7', url: 'https://github.com/abhishekreal7/keymail', defaultBranch: 'master', localPath: project, importedAt: new Date().toISOString(),
    }]));
    execFileSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e',
      `const {installNextSourceAdapter}=await import('./lib/slightnudge/next-source-adapter.ts');await installNextSourceAdapter(${JSON.stringify(id)});`],
    { cwd: workspace, timeout: 30000, windowsHide: true });
    keymail = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'dev', '--webpack', '-H', '127.0.0.1', '-p', new URL(projectUrl).port], {
      cwd: project, windowsHide: true, env: { ...process.env, NODE_ENV: 'development', NEXT_TELEMETRY_DISABLED: '1' },
    });
    keymail.stdout?.on('data', data => { log += String(data); });
    keymail.stderr?.on('data', data => { log += String(data); });
  });
  const deadline = Date.now() + 60000;
  while (!log.includes('Ready in') && !keymail?.exitCode && Date.now() < deadline) await delay(100);
  assert.match(log, /Ready in/);
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  const editor = new URL('/editor/' + id, server.url);
  editor.searchParams.set('preview', projectUrl + '/');
  editor.searchParams.set('view', 'full');
  const warm = await Promise.all([page.request.get(projectUrl, { timeout: 120000 }), page.request.get(server.url + '/api/slightnudge/change-set', { timeout: 120000 })]);
  assert.equal(warm[0].status(), 200);
  assert.equal(warm[1].status(), 405);
  await page.goto(editor.href, { waitUntil: 'domcontentloaded' });
  const iframe = page.frameLocator('iframe[title="Actual project"]');
  const ready = () => page.locator('[data-source-ready="true"]').waitFor({ timeout: 90000 });
  await ready();
  const itemBar = page.getByRole('toolbar', { name: 'List item data' });
  const overlay = page.getByLabel('Selected source element', { exact: true });
  const waitPreview = () => page.waitForResponse(response =>
    new URL(response.url()).pathname === '/api/slightnudge/preview' && response.request().method() === 'POST' && response.request().postDataJSON()?.kind === 'list-data',
  { timeout: 90000 });
  const stage = async (label: 'Item text' | 'Item amount' | 'Label text', value: string, open?: () => Promise<void>) => {
    const edit = itemBar.getByRole('button', { name: label === 'Label text' ? 'Edit label' : label === 'Item text' ? 'Edit text' : 'Edit item data', exact: true });
    await (open ? open() : edit.click());
    assert.equal(await overlay.locator('[data-resize-handle]').count(), 0);
    const field = label === 'Item text' ? iframe.getByRole('textbox', { name: 'Edit selected text' }) : itemBar.getByRole('textbox', { name: label });
    await field.fill(value);
    const preview = waitPreview();
    if (label === 'Item text') await field.press('Enter');
    else await itemBar.getByRole('button', { name: 'Preview', exact: true }).click();
    const result = await (await preview).json();
    assert.equal(result.success, true, result.error);
    await edit.waitFor();
  };
  const price = (value: string) => iframe.locator(`span[data-source-file="${pricePath}"]`).and(iframe.getByText(value, { exact: true }));
  const heading = (value: string) => iframe.getByRole('heading', { name: value, exact: true });
  const tab = (label: string) => iframe.getByRole('button', { name: label, exact: true });
  const toggle = iframe.locator(`button[data-source-file="${pricePath}"][class*="shadow-inner"]`);
  const titleFile = join(project, titlePath), priceFile = join(project, pricePath), featureFile = join(project, featurePath);
  const originalTab = 'Identify high leads', editedTab = 'Find high-intent leads', otherTab = 'Craft smart outreach';
  const icon = await tab(originalTab).locator('svg').evaluate(element => element.innerHTML);

  const originalFeature = 'AI Listing Announcements';
  const editedFeature = 'AI Property Announcements';
  await stage('Item text', editedFeature, () => heading(originalFeature).dblclick());
  await heading(editedFeature).waitFor();
  await heading('Stress-Free Follow-ups').waitFor();
  await iframe.getByText(/^Effortlessly broadcast new listings\./).waitFor();

  await heading('Focus on hot buyers').click();
  await stage('Item text', 'Prioritize hot buyers');
  await heading('Prioritize hot buyers').waitFor();
  await heading('Draft personalized check-ins').waitFor();
  await tab(originalTab).click();
  await stage('Label text', editedTab);
  await tab(editedTab).waitFor();
  await tab(otherTab).waitFor();
  assert.equal(await tab(editedTab).locator('svg').evaluate(element => element.innerHTML), icon);
  await heading('Choose your real estate scenario.').waitFor();
  await price('$49').click();
  await stage('Item amount', '59');
  await price('$59').waitFor();
  assert.deepEqual(readFileSync(titleFile), titleBefore);
  assert.deepEqual(readFileSync(priceFile), priceBefore);
  assert.deepEqual(readFileSync(featureFile), featureBefore);

  await page.reload({ waitUntil: 'domcontentloaded' });
  await ready();
  await heading('Prioritize hot buyers').waitFor({ timeout: 60000 });
  await heading(editedFeature).waitFor();
  await tab(editedTab).waitFor();
  await price('$59').waitFor();

  await page.getByRole('banner', { name: 'Editor toolbar' }).getByRole('button', { name: 'Save changes', exact: true }).click();
  await page.getByLabel('Editor notice').filter({ hasText: /^Change set saved$/ }).waitFor({ timeout: 90000 });
  assert.deepEqual(readFileSync(titleFile), Buffer.from(titleBefore.toString('utf8')
    .replace('title: "Focus on hot buyers"', 'title: "Prioritize hot buyers"')
    .replace(originalTab, `{"${editedTab}"}`)));
  assert.deepEqual(readFileSync(priceFile), Buffer.from(priceBefore.toString('utf8').replace('monthly: 49, yearly: 39', 'monthly: 59, yearly: 39')));
  assert.deepEqual(readFileSync(featureFile), Buffer.from(featureBefore.toString('utf8').replace(originalFeature, editedFeature)));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await ready();
  await heading('Prioritize hot buyers').waitFor();
  await heading(editedFeature).waitFor();
  await tab(editedTab).waitFor();
  assert.equal(await tab(editedTab).locator('svg').evaluate(element => element.innerHTML), icon);
  await price('$59').waitFor();
  await page.getByRole('button', { name: 'Browse', exact: true }).click();
  const previewFrame = page.frames().find(frame => frame.url().startsWith(projectUrl + '/'));
  assert.ok(previewFrame);
  await previewFrame.waitForFunction(() => (window as Window & { __slightnudge_inspect?: boolean }).__slightnudge_inspect === false);
  await tab(otherTab).click();
  await heading('Add basic property details.').waitFor();
  await tab(editedTab).click();
  await heading('Choose your real estate scenario.').waitFor();
  await toggle.click();
  await price('$39').waitFor();
  await toggle.click();
  await price('$59').waitFor();
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.keyboard.press('Control+z');
  await page.getByLabel('Editor notice').filter({ hasText: /^Change set undone$/ }).waitFor({ timeout: 90000 });
  assert.deepEqual(readFileSync(titleFile), titleBefore);
  assert.deepEqual(readFileSync(priceFile), priceBefore);
  assert.deepEqual(readFileSync(featureFile), featureBefore);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await ready();
  await heading('Focus on hot buyers').waitFor();
  await heading(originalFeature).waitFor();
  await tab(originalTab).waitFor();
  await price('$49').waitFor();
  assert.deepEqual(readFileSync(join(imported, titlePath)), titleBefore);
  assert.deepEqual(readFileSync(join(imported, pricePath)), priceBefore);
  assert.deepEqual(readFileSync(join(imported, featurePath)), featureBefore);
  console.log('PASS KeyMail feature title used as a key, card title, JSX tab label and monthly amount through draft replay, Save, reload and byte-exact Undo');

  editor.searchParams.set('preview', projectUrl + '/editor-ownership-probe');
  await page.goto(editor.href, { waitUntil: 'domcontentloaded' });
  await ready();
  const nestedTitle = heading('Unique nested title');
  const marker = await nestedTitle.getAttribute('data-slightnudge-callsite');
  assert.equal(marker?.split('\n').length, 2);
  await nestedTitle.click();
  const formatting = page.getByRole('toolbar', { name: 'Selection formatting' });
  await formatting.getByRole('combobox', { name: 'Font size' }).waitFor();
  assert.equal(await formatting.getByRole('button', { name: 'Edit definition' }).count(), 0);
  await formatting.getByRole('button', { name: 'Edit text', exact: true }).click();
  const nestedField = iframe.getByRole('textbox', { name: 'Edit selected text' });
  await nestedField.waitFor();
  assert.equal(await nestedField.textContent(), 'Unique nested title');
  assert.ok(await nestedField.isEditable());
  console.log('PASS direct typography and text controls on a uniquely owned nested Next.js component');
} catch (error) {
  console.error(server?.output().slice(-4000), log.slice(-1800));
  throw error;
} finally {
  await browser?.close();
  if (keymail?.pid && keymail.exitCode === null) {
    if (process.platform === 'win32') {
      try { execFileSync('taskkill.exe', ['/pid', String(keymail.pid), '/T', '/F'], { stdio: 'ignore' }); }
      catch { keymail.kill(); }
    } else keymail.kill();
  }
  await server?.close();
}
