import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { symlinkSync } from 'node:fs';
import { POST } from '../app/api/slightnudge/preview/route';
import { getSessionToken } from '../lib/slightnudge/auth';
import { applyPendingSourceEdit, undoReviewedSourceEdit } from '../lib/slightnudge/edit-history';
import { setupIsolatedEnv } from './helpers/test-server';

const previous = process.cwd();
const root = mkdtempSync(join(tmpdir(), 'sn-fidelity-bom-'));
const env = setupIsolatedEnv('sn-fidelity-bom-state', root);
try {
  writeFileSync(join(root,'package.json'), '{"dependencies":{"tailwindcss":"4.3.3"}}');
  writeFileSync(join(root,'styles.css'), '@import "tailwindcss";');
  symlinkSync(resolve('node_modules'), join(root, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
  process.chdir(root);
  for (const prefix of ['\uFEFF', '']) {
    const original = prefix + 'export default function Page(){return <p id="target" className="text-sm">Hello</p>}\r\n';
    const file = join(root,'page.tsx');
    writeFileSync(file, original);
    const response = await POST(new Request('http://localhost:3000/api/slightnudge/preview', {
      method:'POST', headers: { host:'localhost:3000', origin:'http://localhost:3000', 'content-type':'application/json', 'x-slightnudge-token':getSessionToken() },
      body: JSON.stringify({ kind:'style', draft:false, filePath:'page.tsx', elementId:'target', property:'fontSize', value:'text-xl' }),
    }));
    const result: { id?: string; success?: boolean; error?: string } = await response.json();
    assert.ok(result.success && result.id, String(response.status) + ' ' + result.error);
    assert.equal(readFileSync(file,'utf8'), original);
    assert.equal((await applyPendingSourceEdit(result.id)).success, true);
    assert.equal(readFileSync(file,'utf8'), original.replace('text-sm','text-xl'));
    assert.equal(undoReviewedSourceEdit(result.id).success, true);
    assert.equal(readFileSync(file,'utf8'), original);
  }
  process.chdir(previous);
  const editor = readFileSync('components/slightnudge/EditorWorkspace.tsx','utf8');
  const layout = readFileSync('components/slightnudge/StudioLayout.tsx','utf8');
  const layers = readFileSync('components/slightnudge/source-layers.module.css','utf8');
  const config = readFileSync('next.config.mjs','utf8');
  assert.match(layers, /\.disclosure, \.spacer \{ width: 24px/);
  assert.match(layout, /aria-label="SlightNudge · Back to projects"/);
  assert.match(layout, /aria-label=\{.*Reset zoom.*\}/);
  assert.doesNotMatch(layout, /<main className=\{.sn-canvas-area/);
  assert.match(editor, /role="slider"[\s\S]{0,300}aria-valuenow=/);
  assert.match(editor, /<EditorSectionBoundary name="Canvas"/);
  assert.match(config, /parser: \{ createRequire: false \}/);
  console.log('PASS BOM/non-BOM preview, Save and Undo; accessibility and server loader wiring');
} finally {
  process.chdir(previous);
  env.cleanup();
  rmSync(root, { recursive:true, force:true });
}

