import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';

const previousCwd = process.cwd(), previousNodeEnv = process.env.NODE_ENV;
const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-preview-check-'));
const repoRoot = path.join(workspace, '.slightnudge', 'repositories', 'preview-test');
fs.mkdirSync(repoRoot, { recursive: true });
fs.writeFileSync(path.join(workspace, '.slightnudge/repositories.json'), JSON.stringify([{ id: 'preview-test', localPath: repoRoot }]));
fs.writeFileSync(path.join(repoRoot, 'package.json'), JSON.stringify({ name: 'preview-test', scripts: { dev: 'vite' }, devDependencies: { vite: 'latest' } }));
process.chdir(workspace); Object.assign(process.env, { NODE_ENV: 'development' });
let requests = 0;
const server = http.createServer((request, response) => {
  requests++;
  if (request.url === '/fast') { response.writeHead(200, { 'content-type': 'text/html' }); response.end('<p>Fast preview</p>'); return; }
  if (request.url === '/redirect') { response.writeHead(302, { location: '/slow' }); response.end(); return; }
  if (request.url === '/deny') { response.writeHead(200, { 'content-type': 'text/html', 'x-frame-options': 'DENY' }); response.end('<p>Restricted</p>'); return; }
  // An actual delayed loopback response, longer than the former four-second
  // deadline, exercises the route without replacing fetch or timeout APIs.
  setTimeout(() => { response.writeHead(200, { 'content-type': 'text/html' }); response.end('<p>Compiled preview</p>'); }, 4500);
});
try {
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as { port: number }).port;
  const { POST } = await import('../app/api/slightnudge/repositories/[id]/preview-check/route');
  const previewServer = await import('../app/api/slightnudge/repositories/[id]/preview-server/route');
  const { getSessionToken } = await import('../lib/slightnudge/auth');
  const request = (url: string, token = getSessionToken()) => POST(new Request('http://localhost:3000/api/slightnudge/repositories/preview-test/preview-check', {
    method: 'POST', headers: { host: 'localhost:3000', origin: 'http://localhost:3000', 'content-type': 'application/json', 'x-slightnudge-token': token }, body: JSON.stringify({ url }),
  }), { params: Promise.resolve({ id: 'preview-test' }) });
  const serverReq = (method: 'GET' | 'POST' | 'DELETE', body?: unknown, token = getSessionToken()) => {
    const req = new Request('http://localhost:3000/api/slightnudge/repositories/preview-test/preview-server', {
      method,
      headers: { host: 'localhost:3000', origin: 'http://localhost:3000', 'content-type': 'application/json', 'x-slightnudge-token': token },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return previewServer[method](req, { params: Promise.resolve({ id: 'preview-test' }) });
  };
  const v6Server = http.createServer((_request, response) => {
    response.writeHead(200, { 'content-type': 'text/html' });
    response.end('<p>IPv6 loopback preview</p>');
  });
  let v6Port = 0;
  try {
    await new Promise<void>((resolve, reject) => {
      v6Server.once('error', reject);
      v6Server.listen(0, '::1', () => resolve());
    });
    v6Port = (v6Server.address() as { port: number }).port;
  } catch {
    v6Port = 0;
  }
  try {
    const start = Date.now(), slow = await request(`http://127.0.0.1:${port}/slow`);
    assert.equal(slow.status, 200, JSON.stringify(await slow.json())); assert.ok(Date.now() - start >= 4400);
    const loopback = await request(`http://localhost:${port}/fast`);
    assert.equal(loopback.status, 200);
    if (v6Port > 0) {
      // Querying 127.0.0.1 against an IPv6-only (::1) dev server must succeed via loopbackCandidates fallback.
      const v6Fallback = await request(`http://127.0.0.1:${v6Port}/v6`);
      assert.equal(v6Fallback.status, 200);
      const v6Json = await v6Fallback.json() as { url: string };
      assert.ok(['[::1]', 'localhost'].includes(new URL(v6Json.url).hostname), v6Json.url);
    }
    assert.equal((await serverReq('GET')).status, 200);
    const attached = await serverReq('POST', { url: `http://localhost:${port}/fast` });
    assert.equal(attached.status, 200);
    assert.equal((await attached.json() as { state: string }).state, 'running');
    assert.equal((await serverReq('DELETE')).status, 200);
    assert.equal((await request(`http://127.0.0.1:${port}/redirect`)).status, 422);
    assert.equal((await request(`http://127.0.0.1:${port}/deny`)).status, 422);
    const beforeInvalid = requests;
    assert.equal((await request('https://example.com')).status, 400);
    assert.equal((await request(`http://127.0.0.1:${port}/slow`, 'invalid')).status, 403);
    assert.equal((await serverReq('POST', { url: `http://127.0.0.1:${port}/fast` }, 'invalid')).status, 403);
    assert.equal((await serverReq('POST', { url: 'https://example.com' })).status, 422);
    Object.assign(process.env, { NODE_ENV: 'production' });
    assert.equal((await request(`http://127.0.0.1:${port}/slow`)).status, 501);
    assert.equal((await serverReq('GET')).status, 501);
    assert.equal((await serverReq('POST', { url: `http://127.0.0.1:${port}/fast` })).status, 501);
    assert.equal((await serverReq('DELETE')).status, 501);
    assert.equal(requests, beforeInvalid, 'Denied requests must not probe any server');
    console.log('PASS preview connection: real >4s compilation response & IPv4/IPv6 loopback fallback accepted; preview-server attach + redirect, frame-policy, nonlocal URL, invalid token and production boundaries preserved');
  } finally {
    v6Server.closeAllConnections();
    if (v6Server.listening) await new Promise<void>(resolve => v6Server.close(() => resolve()));
  }
} finally {
  server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve()));
  process.chdir(previousCwd);
  if (previousNodeEnv === undefined) Reflect.deleteProperty(process.env, 'NODE_ENV'); else Object.assign(process.env, { NODE_ENV: previousNodeEnv });
  await fs.promises.rm(workspace, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}
