import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { GET as healthGET } from '../app/api/health/route';
import { POST as statusPOST } from '../app/api/slightnudge/apply/status/route';
import { createPendingSourceEdit } from '../lib/slightnudge/edit-history';
import { getSessionToken } from '../lib/slightnudge/auth';
import EditorError from '../app/editor/error';

const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-saas-rel-'));
process.env.SLIGHTNUDGE_TEST = '1';
process.env.SLIGHTNUDGE_WORKSPACE_ROOT = workspace;
process.env.SLIGHTNUDGE_DATA_DIR = path.join(workspace, '.slightnudge');

const mutableEnv: Record<string, string | undefined> = process.env;
const prevNodeEnv = mutableEnv.NODE_ENV;
const prevSupabaseUrl = mutableEnv.NEXT_PUBLIC_SUPABASE_URL;
const prevServiceKey = mutableEnv.SUPABASE_SERVICE_ROLE_KEY;

try {
  // 1. Health endpoint exposes dependency checks without leaking secrets and supports strict mode.
  const devHealth = await healthGET(new Request('http://127.0.0.1:3000/api/health'));
  assert.equal(devHealth.status, 200);
  const devBody = await devHealth.json();
  assert.equal(devBody.status, 'healthy');
  assert.equal(typeof devBody.checks?.database, 'boolean');
  assert.equal(typeof devBody.checks?.payments, 'boolean');

  delete mutableEnv.NEXT_PUBLIC_SUPABASE_URL;
  delete mutableEnv.SUPABASE_SERVICE_ROLE_KEY;
  mutableEnv.NODE_ENV = 'production';
  const strictProdHealth = await healthGET(new Request('https://example.test/api/health?strict=1'));
  assert.equal(strictProdHealth.status, 503);
  const strictBody = await strictProdHealth.json();
  assert.equal(strictBody.status, 'degraded');
  assert.equal(strictBody.checks.database, false);
  mutableEnv.NODE_ENV = prevNodeEnv;

  // 2. apply/status returns HTTP 200 for benign unapplied drafts and keeps 409 for real conflicts/uncertain saves.
  const file = path.join(workspace, 'page.tsx');
  const before = 'export default function Page() { return <h1>Before</h1>; }\n';
  const after = before.replace('>Before<', '>After<');
  fs.writeFileSync(file, before);
  const pending = createPendingSourceEdit({
    filePath: file,
    before,
    after,
    oldValue: 'Before',
    newValue: 'After',
    summary: 'Change heading',
    previewType: 'textContent',
    line: 1,
  });
  assert.ok(pending.changed);

  const req = (id: string) => new Request('http://127.0.0.1:3000/api/slightnudge/apply/status', {
    method: 'POST',
    headers: {
      host: '127.0.0.1:3000',
      origin: 'http://127.0.0.1:3000',
      'content-type': 'application/json',
      'x-slightnudge-token': getSessionToken(),
    },
    body: JSON.stringify({ previewId: id }),
  });

  const notAppliedRes = await statusPOST(req(pending.id));
  assert.equal(notAppliedRes.status, 200, 'Checking an unapplied draft must not emit HTTP 409 noise');
  const notAppliedJson = await notAppliedRes.json();
  assert.equal(notAppliedJson.success, false);
  assert.equal(notAppliedJson.code, 'APPLY_NOT_APPLIED');

  const uncertainRes = await statusPOST(req(randomUUID()));
  assert.equal(uncertainRes.status, 409, 'Unknown save IDs remain HTTP 409 APPLY_UNCERTAIN');
  assert.equal((await uncertainRes.json()).code, 'APPLY_UNCERTAIN');

  // 3. Stale draft snapshots older than 7 days are pruned cleanly while recent drafts remain intact.
  const staleDraft = createPendingSourceEdit({
    filePath: file,
    before,
    after: before.replace('>Before<', '>Drafted<'),
    oldValue: 'Before',
    newValue: 'Drafted',
    summary: 'Draft heading',
    previewType: 'textContent',
    draft: true,
    line: 1,
  });
  assert.ok(staleDraft.changed);
  const stalePath = path.join(process.env.SLIGHTNUDGE_DATA_DIR!, 'pending', `${staleDraft.id}.json`);
  const eightDaysAgo = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
  fs.utimesSync(stalePath, eightDaysAgo, eightDaysAgo);
  createPendingSourceEdit({
    filePath: file,
    before,
    after: before.replace('>Before<', '>Fresh<'),
    oldValue: 'Before',
    newValue: 'Fresh',
    summary: 'Fresh preview',
    previewType: 'textContent',
    line: 1,
  });
  assert.equal(fs.existsSync(stalePath), false, 'Draft snapshots older than 7 days must be pruned');

  // 4. Editor error boundary works when Next.js passes `reset` instead of `retry`.
  const errHtml = renderToStaticMarkup(
    React.createElement(EditorError as any, { error: new Error('Boom'), reset: () => {} })
  );
  assert.ok(errHtml.includes('Try again'));
  assert.ok(EditorError.toString().includes('reset'));

  console.log('PASS: SaaS reliability regression checks verified.');
} finally {
  if (prevNodeEnv === undefined) delete mutableEnv.NODE_ENV; else mutableEnv.NODE_ENV = prevNodeEnv;
  if (prevSupabaseUrl === undefined) delete mutableEnv.NEXT_PUBLIC_SUPABASE_URL; else mutableEnv.NEXT_PUBLIC_SUPABASE_URL = prevSupabaseUrl;
  if (prevServiceKey === undefined) delete mutableEnv.SUPABASE_SERVICE_ROLE_KEY; else mutableEnv.SUPABASE_SERVICE_ROLE_KEY = prevServiceKey;
  fs.rmSync(workspace, { recursive: true, force: true });
}
