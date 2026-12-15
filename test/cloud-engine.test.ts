import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { NextRequest, type NextFetchEvent } from 'next/server';
import { issueCliToken } from '../lib/slightnudge/cli-token';
import { proxy } from '../proxy';

const mutableEnv: Record<string, string | undefined> = process.env;
const previousNodeEnv = process.env.NODE_ENV;
const previousSecret = process.env.SLIGHTNUDGE_TOKEN_SECRET;
const previousSupabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const previousServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const previousFetch = globalThis.fetch;

const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-cloud-engine-'));
Object.assign(mutableEnv, {
  NODE_ENV: 'production',
  SLIGHTNUDGE_TOKEN_SECRET: randomBytes(32).toString('hex'),
  NEXT_PUBLIC_SUPABASE_URL: 'https://supabase-cloud-test.invalid',
  SUPABASE_SERVICE_ROLE_KEY: 'service_role_cloud_test',
});

const users = new Map<string, Record<string, unknown>>([
  ['11111111-1111-4111-8111-111111111111', { id: '11111111-1111-4111-8111-111111111111', aud: 'authenticated', role: 'authenticated', email: 'free@example.com', email_confirmed_at: '2026-12-01T00:00:00Z', user_metadata: {}, app_metadata: { plan: 'free', status: 'inactive' } }],
  ['22222222-2222-4222-8222-222222222222', { id: '22222222-2222-4222-8222-222222222222', aud: 'authenticated', role: 'authenticated', email: 'pro@example.com', email_confirmed_at: '2026-12-01T00:00:00Z', user_metadata: {}, app_metadata: { plan: 'monthly', status: 'active' } }],
  ['33333333-3333-4333-8333-333333333333', { id: '33333333-3333-4333-8333-333333333333', aud: 'authenticated', role: 'authenticated', email: 'life@example.com', email_confirmed_at: '2026-12-01T00:00:00Z', user_metadata: {}, app_metadata: { plan: 'lifetime', status: 'active' } }],
]);

globalThis.fetch = async (input) => {
  const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
  assert.equal(url.origin, process.env.NEXT_PUBLIC_SUPABASE_URL);
  const match = url.pathname.match(/^\/auth\/v1\/admin\/users\/([^/]+)$/);
  if (match && users.has(match[1])) {
    return Response.json(users.get(match[1]));
  }
  return new Response(null, { status: 404 });
};

try {
  // Production guard on /api/slightnudge/* stays 501 while /api/cloud/* runs cleanly
  const blockedLocal = await proxy(new NextRequest('https://slightnudge.com/api/slightnudge/apply'), {} as NextFetchEvent);
  assert.ok(blockedLocal instanceof Response);
  assert.equal(blockedLocal.status, 501);

  const inspectRoute = await import('../app/api/cloud/inspect/route');
  const transformRoute = await import('../app/api/cloud/transform/route');

  const freeToken = issueCliToken({ userId: '11111111-1111-4111-8111-111111111111', email: 'free@example.com', plan: 'free', status: 'inactive' });
  const monthlyToken = issueCliToken({ userId: '22222222-2222-4222-8222-222222222222', email: 'pro@example.com', plan: 'monthly', status: 'active' });
  const lifetimeToken = issueCliToken({ userId: '33333333-3333-4333-8333-333333333333', email: 'life@example.com', plan: 'lifetime', status: 'active' });

  const sampleSource = [
    'export function Hero() {',
    '  return (',
    '    <section className="px-4 py-8">',
    '      <h1 className="text-2xl font-bold">Welcome Home</h1>',
    '    </section>',
    '  );',
    '}',
    '',
  ].join('\n');

  const unauthInspect = await inspectRoute.POST(new Request('https://slightnudge.com/api/cloud/inspect', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ logicalPath: 'src/Hero.tsx', sourceText: sampleSource, line: 4 }),
  }));
  assert.equal(unauthInspect.status, 401);

  const freeInspect = await inspectRoute.POST(new Request('https://slightnudge.com/api/cloud/inspect', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${freeToken}` },
    body: JSON.stringify({ logicalPath: 'src/Hero.tsx', sourceText: sampleSource, line: 4 }),
  }));
  assert.equal(freeInspect.status, 200);
  const inspectedJson = await freeInspect.json() as { found: boolean; safeToEdit: boolean; textEditable: boolean };
  assert.equal(inspectedJson.found, true);
  assert.equal(inspectedJson.safeToEdit, true);
  assert.equal(inspectedJson.textEditable, true);

  const freeTransform = await transformRoute.POST(new Request('https://slightnudge.com/api/cloud/transform', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${freeToken}` },
    body: JSON.stringify({ kind: 'text', logicalPath: 'src/Hero.tsx', sourceText: sampleSource, line: 4, value: 'Updated Title' }),
  }));
  assert.equal(freeTransform.status, 402);

  const initialRevision = createHash('sha256').update(sampleSource).digest('hex');
  const monthlyTransform = await transformRoute.POST(new Request('https://slightnudge.com/api/cloud/transform', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${monthlyToken}` },
    body: JSON.stringify({
      kind: 'style',
      logicalPath: 'src/Hero.tsx',
      sourceText: sampleSource,
      line: 4,
      property: 'fontSize',
      value: 'text-4xl',
      expectedRevision: initialRevision,
    }),
  }));
  assert.equal(monthlyTransform.status, 200);
  const styleJson = await monthlyTransform.json() as { success: boolean; updatedSource: string; revision: string; plan: string };
  assert.equal(styleJson.success, true);
  assert.equal(styleJson.plan, 'monthly');
  assert.ok(styleJson.updatedSource.includes('text-4xl font-bold'));

  const lifetimeTransform = await transformRoute.POST(new Request('https://slightnudge.com/api/cloud/transform', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${lifetimeToken}` },
    body: JSON.stringify({
      kind: 'text',
      logicalPath: 'src/Hero.tsx',
      sourceText: styleJson.updatedSource,
      line: 4,
      value: 'Ship Faster',
      expectedRevision: styleJson.revision,
    }),
  }));
  assert.equal(lifetimeTransform.status, 200);
  const textJson = await lifetimeTransform.json() as { success: boolean; updatedSource: string; plan: string };
  assert.equal(textJson.plan, 'lifetime');
  assert.ok(textJson.updatedSource.includes('Ship Faster'));

  const staleTransform = await transformRoute.POST(new Request('https://slightnudge.com/api/cloud/transform', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${monthlyToken}` },
    body: JSON.stringify({
      kind: 'text',
      logicalPath: 'src/Hero.tsx',
      sourceText: styleJson.updatedSource,
      line: 4,
      value: 'Stale',
      expectedRevision: initialRevision,
    }),
  }));
  assert.equal(staleTransform.status, 409);

  // Exercise structural transforms (duplicate, reorder, wrap, delete, insert) purely in-memory
  const dupRes = await transformRoute.POST(new Request('https://slightnudge.com/api/cloud/transform', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${monthlyToken}` },
    body: JSON.stringify({ kind: 'duplicate', logicalPath: 'src/Hero.tsx', sourceText: sampleSource, line: 4, expectedRevision: initialRevision }),
  }));
  assert.equal(dupRes.status, 200);
  const dupJson = await dupRes.json() as { updatedSource: string; revision: string };
  assert.equal(dupJson.updatedSource.match(/Welcome Home/g)?.length, 2);

  const twoChildren = [
    'export function List() {',
    '  return (',
    '    <div className="flex flex-col">',
    '      <p>First</p>',
    '      <p>Second</p>',
    '    </div>',
    '  );',
    '}',
    '',
  ].join('\n');
  const reorderRes = await transformRoute.POST(new Request('https://slightnudge.com/api/cloud/transform', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${monthlyToken}` },
    body: JSON.stringify({ kind: 'reorder', logicalPath: 'src/List.tsx', sourceText: twoChildren, line: 4, direction: 'later' }),
  }));
  assert.equal(reorderRes.status, 200);
  const reorderJson = await reorderRes.json() as { updatedSource: string; revision: string };
  assert.ok(reorderJson.updatedSource.indexOf('Second') < reorderJson.updatedSource.indexOf('First'));

  const wrapRes = await transformRoute.POST(new Request('https://slightnudge.com/api/cloud/transform', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${monthlyToken}` },
    body: JSON.stringify({ kind: 'wrap', logicalPath: 'src/Hero.tsx', sourceText: sampleSource, line: 4, containerTag: 'div', containerClassName: 'flex gap-2' }),
  }));
  assert.equal(wrapRes.status, 200);
  assert.ok((await wrapRes.json() as { updatedSource: string }).updatedSource.includes('flex gap-2'));

  const deleteRes = await transformRoute.POST(new Request('https://slightnudge.com/api/cloud/transform', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${monthlyToken}` },
    body: JSON.stringify({ kind: 'delete', logicalPath: 'src/List.tsx', sourceText: reorderJson.updatedSource, line: 4 }),
  }));
  assert.equal(deleteRes.status, 200);

  const insertRes = await transformRoute.POST(new Request('https://slightnudge.com/api/cloud/transform', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${monthlyToken}` },
    body: JSON.stringify({ kind: 'insert', logicalPath: 'src/Hero.tsx', sourceText: sampleSource, line: 3, presetId: 'paragraph', position: 'inside-end' }),
  }));
  assert.equal(insertRes.status, 200);

  // Exercise cloud-client HTTP serialization and CloudBrainError propagation
  const cloudClient = await import('../lib/slightnudge/cloud-client');
  const prevMockFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
    if (url.origin === 'https://slightnudge.com' && url.pathname === '/api/cloud/inspect') {
      return inspectRoute.POST(new Request(url, init));
    }
    if (url.origin === 'https://slightnudge.com' && url.pathname === '/api/cloud/transform') {
      return transformRoute.POST(new Request(url, init));
    }
    return prevMockFetch(input, init);
  };
  const clientInspected = await cloudClient.cloudInspectSource(
    { logicalPath: 'src/Hero.tsx', sourceText: sampleSource, line: 4 },
    { origin: 'https://slightnudge.com', token: monthlyToken }
  );
  assert.equal(clientInspected.safeToEdit, true);
  await assert.rejects(
    () => cloudClient.cloudTransformSource(
      { kind: 'text', logicalPath: 'src/Hero.tsx', sourceText: sampleSource, line: 4, value: 'Blocked' },
      { origin: 'https://slightnudge.com', token: freeToken }
    ),
    (err: unknown) => err instanceof cloudClient.CloudBrainError && err.status === 402 && err.code === 'EDITOR_PLAN_REQUIRED'
  );
  globalThis.fetch = prevMockFetch;

  const traversalInspect = await inspectRoute.POST(new Request('https://slightnudge.com/api/cloud/inspect', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${monthlyToken}` },
    body: JSON.stringify({ logicalPath: '../../secret.tsx', sourceText: sampleSource, line: 4 }),
  }));
  assert.equal(traversalInspect.status, 400);

  // Verify thin local bridge CLI --check against a minimal dummy Vite repo
  const dummyRepo = path.join(sandbox, 'vite-app');
  fs.mkdirSync(dummyRepo, { recursive: true });
  fs.writeFileSync(path.join(dummyRepo, 'package.json'), JSON.stringify({ name: 'vite-app', scripts: { dev: 'vite' }, devDependencies: { vite: '7.0.0' } }));
  const cliOut = execFileSync(process.execPath, [path.resolve('bin/slightnudge.mjs'), dummyRepo, '--check', '--cloud-mode'], { encoding: 'utf8' });
  const parsedCli = JSON.parse(cliOut) as { ok: boolean; mode: string; cloudMode: boolean; project: { id: string; framework: string } };
  assert.equal(parsedCli.ok, true);
  assert.equal(parsedCli.mode, 'thin-local-bridge');
  assert.equal(parsedCli.cloudMode, true);
  assert.equal(parsedCli.project.framework, 'Vite');

  console.log('PASS cloud brain + thin bridge: production auth, monthly/lifetime plan enforcement, stateless inspect/style/text/structural transforms, cloud-client, traversal rejection, revision lock, and CLI check verified');
} finally {
  globalThis.fetch = previousFetch;
  if (previousNodeEnv === undefined) Reflect.deleteProperty(mutableEnv, 'NODE_ENV'); else mutableEnv.NODE_ENV = previousNodeEnv;
  if (previousSecret === undefined) Reflect.deleteProperty(mutableEnv, 'SLIGHTNUDGE_TOKEN_SECRET'); else mutableEnv.SLIGHTNUDGE_TOKEN_SECRET = previousSecret;
  if (previousSupabaseUrl === undefined) Reflect.deleteProperty(mutableEnv, 'NEXT_PUBLIC_SUPABASE_URL'); else mutableEnv.NEXT_PUBLIC_SUPABASE_URL = previousSupabaseUrl;
  if (previousServiceKey === undefined) Reflect.deleteProperty(mutableEnv, 'SUPABASE_SERVICE_ROLE_KEY'); else mutableEnv.SUPABASE_SERVICE_ROLE_KEY = previousServiceKey;
  fs.rmSync(sandbox, { recursive: true, force: true });
}
