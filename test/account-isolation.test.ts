const mutableTestEnvironment: Record<string, string | undefined> = process.env;
import assert from 'node:assert/strict';
import { NextRequest, type NextFetchEvent } from 'next/server';
import { requireAccount, ownsResource } from '../lib/auth/account';
import { proxy } from '../proxy';
import { GET as getReport } from '../app/api/runs/[id]/report.pdf/route';
import { POST as checkout } from '../app/api/checkout/route';
import { getDatabaseRepository } from '../lib/db/client';
import { accountReturnPath, accountFetch } from '../lib/auth/browser';

const names = ['NODE_ENV', 'NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY'] as const;
const previous = new Map(names.map(name => [name, process.env[name]]));
try {
  delete process.env.NEXT_PUBLIC_SUPABASE_URL; delete process.env.SUPABASE_SERVICE_ROLE_KEY; mutableTestEnvironment.NODE_ENV = 'production';
  assert.equal((await requireAccount(new Request('https://app.example/api/runs/private'))).response?.status, 401);
  assert.equal((await checkout(new Request('https://app.example/api/checkout', { method: 'POST', body: JSON.stringify({ runId: 'private' }) }))).status, 401);
  assert.equal((await getReport(new Request('https://app.example/api/runs/private/report.pdf'), { params: Promise.resolve({ id: 'private' }) })).status, 401);
  const denied = await proxy(new NextRequest('https://app.example/api/slightnudge/apply'), {} as NextFetchEvent);
  assert.ok(denied instanceof Response);
  assert.equal(denied.status, 501);
  assert.equal((await requireAccount(new Request('https://app.example/api/runs/private', { headers: { authorization: 'Bearer invalid' } }))).response?.status, 503);
  assert.equal(ownsResource({ userId: 'one', localDemo: false }, { user_id: 'two' }), false);
  assert.equal(ownsResource({ userId: 'one', localDemo: false }, { user_id: 'one' }), true);
  for (const path of ['https://outside.example', '//outside.example', '/\t/outside.example', '/\\outside.example', '/\n/outside.example']) { assert.equal(accountReturnPath(path), '/workspace'); await assert.rejects(accountFetch(path), /local application path/); }
  assert.equal(accountReturnPath('/runs/owned?view=report'), '/runs/owned?view=report');
  mutableTestEnvironment.NODE_ENV = 'development';
  assert.equal((await requireAccount(new Request('https://foreign.example/api/runs/private'))).response?.status, 401);
  const repo = getDatabaseRepository();
  const preview = await repo.createRun({ kind: 'preview', status: 'completed' });
  assert.equal((await getReport(new Request(`http://localhost:3000/api/runs/${preview.id}/report.pdf`), { params: Promise.resolve({ id: preview.id }) })).status, 403);
  const full = await repo.createRun({ kind: 'full', status: 'completed', health_score: null });
  await repo.saveFindings([{ id: 'untrusted', run_id: full.id, severity: 'high', category: 'UX', title: '<script>alert(1)</script>', body_json: { stepsToReproduce: [], expected: '<img src=x onerror=alert(1)>', actual: 'Untrusted text', evidence: {} }, fix_prompt: '</div><script>attack</script>', confidence: 'high' }]);
  const response = await getReport(new Request(`http://localhost:3000/api/runs/${full.id}/report.pdf`), { params: Promise.resolve({ id: full.id }) }); assert.equal(response.status, 200);
  const html = await response.text(); assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;')); assert.ok(!html.includes('<script>')); assert.ok(html.includes('Not available')); assert.ok(!html.includes('100/100')); assert.ok(response.headers.get('content-security-policy')?.includes("default-src 'none'"));
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://auth-fixture.example';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'fixture-service-key';
  mutableTestEnvironment.NODE_ENV = 'production';
  const fetchBefore = globalThis.fetch;
  const user = { id: 'fixture-user', email: 'fixture@example.com', app_metadata: {}, user_metadata: {}, aud: 'authenticated', created_at: '2026-01-01' };
  const validRequest = new Request('https://app.example/api/hosted-editor/fixture', { headers: { authorization: 'Bearer valid' } });
  let attempts = 0;
  let transportFailures = 1;
  globalThis.fetch = async (input, options) => {
    assert.equal(String(input), 'https://auth-fixture.example/auth/v1/user');
    attempts++;
    if (transportFailures-- > 0) throw new TypeError('Simulated Auth connection reset');
    if (new Headers(options?.headers).get('authorization') === 'Bearer invalid') {
      return Response.json({ code: 'bad_jwt', message: 'Invalid token' }, { status: 401 });
    }
    return Response.json(user);
  };
  try {
    assert.equal((await requireAccount(validRequest)).account?.userId, user.id, 'A transient verification failure must not sign out a valid account');
    assert.equal(attempts, 2);
    transportFailures = 4;
    attempts = 0;
    assert.equal((await requireAccount(validRequest)).response?.status, 503, 'An Auth outage must report a temporary failure');
    assert.equal(attempts, 3);
    transportFailures = 0;
    attempts = 0;
    const invalidRequest = new Request(validRequest, { headers: { authorization: 'Bearer invalid' } });
    assert.equal((await requireAccount(invalidRequest)).response?.status, 401);
    assert.equal(attempts, 1, 'Invalid tokens must not be retried');
  } finally {
    globalThis.fetch = fetchBefore;
  }
  console.log('PASS account boundaries: production auth required before payment/report access, local filesystem endpoints disabled in production, owner checks, local demo confinement, paid export gate, report escaping and truthful missing-score display');
} finally { for (const name of names) { const value = previous.get(name); if (value === undefined) delete process.env[name]; else mutableTestEnvironment[name] = value; } }
