import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { Webhook } from 'standardwebhooks';
import { issueCliToken, verifyCliToken } from '../lib/slightnudge/cli-token';
import { parseCliCallback, loginStateCookie } from '../lib/slightnudge/cli-callback';

const sandbox = mkdtempSync(path.join(os.tmpdir(), 'sn-editor-billing-'));
const previousDirectory = process.cwd();
const originalHome = os.homedir;
const originalFetch = globalThis.fetch;
const signingSecret = 'whsec_' + randomBytes(32).toString('base64');
Object.assign(process.env, {
  NEXT_PUBLIC_SUPABASE_URL: 'https://supabase-test.invalid',
  NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon_test_editor-billing-test',
  SUPABASE_SERVICE_ROLE_KEY: 'service_role_test_editor-billing-test',
  DODO_WEBHOOK_SECRET: signingSecret,
  DODO_PRODUCT_ID_LIFETIME: 'pdt_lifetime',
  DODO_PRODUCT_ID_MONTHLY: 'pdt_monthly',
  SLIGHTNUDGE_TOKEN_SECRET: randomBytes(32).toString('hex'),
  SLIGHTNUDGE_TEST: '0',
  PORT: '3000',
});
os.homedir = () => sandbox;
syncBuiltinESMExports();

try {
  const userId = '11111111-1111-4111-8111-111111111111';
  const identity = { userId, email: 'editor@example.com', plan: 'free' as const, status: 'inactive' as const };
  const issued = issueCliToken(identity, 100);
  assert.deepEqual(verifyCliToken(issued, 101), identity);
  assert.equal(verifyCliToken(issued, 100 + 30 * 86400), undefined);
  assert.equal(verifyCliToken(issued.replace(/\.[^.]+$/, '.invalid'), 101), undefined);
  assert.ok(parseCliCallback('http://127.0.0.1:3000/api/slightnudge/session/callback?state=abc'));
  assert.ok(parseCliCallback('http://localhost:49152/callback'));
  for (const callback of ['http://localhost:0', 'http://localhost', 'http://127.1:3000', 'https://localhost:3000',
    'http://localhost.example.com:3000', 'http://127.0.0.1:3000@outside.example', 'http://localhost:3000\\@outside.example',
    'http://localhost:3000/callback?token=anything', 'http://localhost:3000/#fragment']) {
    assert.equal(parseCliCallback(callback), undefined, callback);
  }

  const user = {
    id: identity.userId,
    aud: 'authenticated',
    role: 'authenticated',
    email: identity.email,
    email_confirmed_at: '2026-12-01T00:00:00Z',
    app_metadata: {} as Record<string, unknown>,
    user_metadata: {} as Record<string, unknown>,
    created_at: '2026-12-01T00:00:00Z',
  };
  let hostedAvailable = true;
  let metadataWrites = 0;
  let status: typeof import("../app/api/auth/cli-status/route").GET;
  globalThis.fetch = async (input, init) => {
    const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
    if (url.origin === 'https://slightnudge.com') {
      return hostedAvailable ? status(new Request(url, init)) : new Response(null, { status: 503 });
    }
    assert.equal(url.origin, process.env.NEXT_PUBLIC_SUPABASE_URL);
    const method = (init?.method || 'GET').toUpperCase();
    if (url.pathname === `/auth/v1/admin/users/${user.id}` && method === 'PUT') {
      const attrs = JSON.parse(String(init?.body)) as { app_metadata?: Record<string, unknown> };
      if (attrs.app_metadata) Object.assign(user.app_metadata, attrs.app_metadata);
      metadataWrites++;
      return Response.json(user);
    }
    if (url.pathname === `/auth/v1/admin/users/${user.id}` && method === 'GET') {
      return Response.json(user);
    }
    if (url.pathname === '/auth/v1/admin/users' && method === 'GET') {
      return Response.json({ users: [user], aud: 'authenticated' });
    }
    return new Response(null, { status: 404 });
  };
  const { POST: webhook } = await import('../app/api/webhooks/dodo/route');
  ({ GET: status } = await import('../app/api/auth/cli-status/route'));
  const { POST: localSession } = await import('../app/api/slightnudge/session/route');
  const { GET: callback } = await import('../app/api/slightnudge/session/callback/route');
  const { readLocalSession, clearLocalSession } = await import('../lib/slightnudge/auth-store');
  const { POST: apply } = await import('../app/api/slightnudge/apply/route');
  const { POST: changeSet } = await import('../app/api/slightnudge/change-set/route');
  const { getSessionToken } = await import('../lib/slightnudge/auth');

  const { readSupabaseAccount } = await import('../lib/slightnudge/supabase-account');
  assert.equal((await readSupabaseAccount(identity.userId))?.email, identity.email);


  const { createPendingSourceEdit } = await import('../lib/slightnudge/edit-history');
  const workspace = path.join(sandbox, 'project');
  mkdirSync(workspace);
  process.chdir(workspace);
  const filePath = path.join(workspace, 'page.tsx');
  const original = 'export default function Page() { return <h1>Before</h1>; }\n';
  const updated = original.replace('Before', 'After');
  writeFileSync(filePath, original);
  function prepare(before: string, after: string, draft = false) {
    const pending = createPendingSourceEdit({ filePath, before, after, oldValue: before, newValue: after,
      summary: 'Update heading', line: 1, previewType: 'textContent', draft });
    assert.ok(pending.changed);
    return pending.id;
  }

  const origin = 'http://localhost:3000';
  const browserHeaders = { host: 'localhost:3000', origin };
  const saveHeaders = { ...browserHeaders, 'content-type': 'application/json', 'x-slightnudge-token': getSessionToken() };
  const applyRequest = (previewId: string = randomUUID()) => new Request(origin + '/api/slightnudge/apply', {
    method: 'POST', headers: saveHeaders, body: JSON.stringify({ previewId }),
  });
  const groupRequest = (previewId: string = randomUUID()) => new Request(origin + '/api/slightnudge/change-set', {
    method: 'POST', headers: saveHeaders, body: JSON.stringify({
      operation: 'save', transactionId: randomUUID(), members: [{ previewId, filePath: 'page.tsx' }],
    }),
  });
  assert.equal((await apply(applyRequest())).status, 401);
  assert.equal((await changeSet(groupRequest())).status, 401);

  const start = await localSession(new Request(origin + '/api/slightnudge/session', {
    method: 'POST', headers: browserHeaders, body: new URLSearchParams({ operation: 'login' }),
  }));
  assert.equal(start.status, 303);
  const hosted = new URL(start.headers.get('location')!);
  const destination = new URL(hosted.searchParams.get('callback')!);
  const state = destination.searchParams.get('state')!;
  const token = issueCliToken(identity);
  destination.searchParams.set('token', token);
  const callbackRequest = (value: string) => new NextRequest(destination, { headers: { host: 'localhost:3000', cookie: loginStateCookie + '=' + value } });
  assert.equal((await callback(callbackRequest('wrong'))).headers.get('location'), origin + '/local-account?error=connection');
  assert.equal(readLocalSession(), undefined);
  assert.equal((await callback(callbackRequest(state))).headers.get('location'), origin + '/local-account');
  assert.equal(readLocalSession()?.plan, 'free');
  assert.equal(readLocalSession()?.token, token);
  assert.equal((await apply(applyRequest())).status, 402);

  function deliver(type: string, data: object, timestamp = '2026-12-01T00:00:00Z', tamper = false) {
    const body = JSON.stringify({ type, timestamp, data });
    const date = new Date();
    const id = randomUUID();
    return webhook(new Request('https://slightnudge.com/api/webhooks/dodo', {
      method: 'POST',
      headers: { 'webhook-id': id, 'webhook-timestamp': String(Math.floor(date.getTime() / 1000)),
        'webhook-signature': new Webhook(signingSecret).sign(id, date, body) },
      body: tamper ? body + ' ' : body,
    }));
  }
  const getBilling = () => status(new Request('https://slightnudge.com/api/auth/cli-status', { headers: { Authorization: 'Bearer ' + token } }));
  const monthly = { product_id: 'pdt_monthly', subscription_id: 'sub_monthly', metadata: { supabaseUserId: user.id } };
  const lifetime = { product_cart: [{ product_id: 'pdt_lifetime' }], customer: { email: identity.email } };
  assert.equal((await deliver('payment.succeeded', lifetime, undefined, true)).status, 400);
  assert.equal((await deliver('payment.succeeded', { ...lifetime, subscription_id: 'sub_monthly' })).status, 200);
  assert.equal(metadataWrites, 0);
  assert.equal((await deliver('subscription.active', monthly)).status, 200);
  assert.deepEqual(await (await getBilling()).json(), { valid: true, email: identity.email, plan: 'monthly', status: 'active' });
  assert.equal((await apply(applyRequest(prepare(original, updated)))).status, 200);
  assert.equal(readFileSync(filePath, 'utf8'), updated);
  assert.equal(readLocalSession()?.plan, 'monthly');
  assert.equal((await deliver('subscription.cancelled', monthly, '2026-12-01T00:01:00Z')).status, 200);
  await deliver('subscription.active', monthly);
  assert.equal((await changeSet(groupRequest())).status, 402);
  assert.equal(readLocalSession()?.status, 'inactive');

  assert.equal((await deliver('payment.succeeded', lifetime)).status, 200);
  await deliver('subscription.expired', monthly, '2026-12-01T00:02:00Z');
  assert.deepEqual(await (await getBilling()).json(), { valid: true, email: identity.email, plan: 'lifetime', status: 'active' });
  assert.equal((await changeSet(groupRequest(prepare(updated, original, true)))).status, 200);
  assert.equal(readFileSync(filePath, 'utf8'), original);
  assert.equal(readLocalSession()?.plan, 'lifetime');
  assert.deepEqual(readdirSync(path.join(sandbox, '.slightnudge')), ['session.json']);
  hostedAvailable = false;
  assert.equal((await apply(applyRequest())).status, 503);
  clearLocalSession();
  assert.equal(readLocalSession(), undefined);
  console.log('PASS hosted status, signed billing events, loopback session, atomic store and both source-write gates');
} finally {
  process.chdir(previousDirectory);
  globalThis.fetch = originalFetch;
  os.homedir = originalHome;
  syncBuiltinESMExports();
  if (path.dirname(sandbox) === path.resolve(os.tmpdir()) && path.basename(sandbox).startsWith('sn-editor-billing-')) {
    rmSync(sandbox, { recursive: true, force: true });
  }
}
