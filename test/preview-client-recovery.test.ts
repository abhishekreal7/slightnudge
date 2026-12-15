import assert from 'node:assert/strict';
import test from 'node:test';
import { previewEditAPI, viewDraftAPI } from '../lib/slightnudge/client';

test('a timed-out draft request reuses the same source revision and wording on a bounded retry', async () => {
  const original = globalThis.fetch;
  const requests: string[] = [];
  try {
    globalThis.fetch = async (input, init) => {
      if (String(input).endsWith('/token')) return Response.json({ token: 'local-test-token' });
      assert.ok(init?.signal);
      requests.push(String(init.body));
      if (requests.length === 1) throw new DOMException('Request timed out', 'TimeoutError');
      return Response.json({ success: true, id: 'second-attempt' });
    };
    const result = await previewEditAPI({ kind: 'text', filePath: 'src/Heading.tsx', draft: true,
      parentPreviewId: 'first-revision', sourceRevision: 'a'.repeat(64), value: 'Do not lose this wording.' });
    assert.equal(result.success, true, result.error || 'The wording should be staged');
    assert.equal(requests.length, 2);
    assert.equal(requests[0], requests[1]);
  } finally { globalThis.fetch = original; }
});

test('reconnecting refreshes an expired local token for the same draft revision', async () => {
  const original = globalThis.fetch;
  const requests: string[] = [];
  try {
    globalThis.fetch = async (input, init) => {
      const url = String(input);
      if (url.endsWith('/token')) return Response.json({ token: 'refreshed' });
      assert.ok(url.endsWith('/draft-view'));
      requests.push(String(init?.body));
      if (requests.length === 1) return Response.json({ error: 'Access denied' }, { status: 403 });
      assert.equal((init?.headers as Record<string, string>)['x-slightnudge-token'], 'refreshed');
      return Response.json({ success: true, renderPatches: [] });
    };
    assert.equal((await viewDraftAPI({ previewId: 'verified-revision', filePath: 'src/Heading.tsx' })).result.success, true);
    assert.equal(requests.length, 2);
    assert.equal(requests[0], requests[1]);
  } finally { globalThis.fetch = original; }
});

test('a confirmed conflict is never retried', async () => {
  const original = globalThis.fetch;
  let calls = 0;
  try {
    globalThis.fetch = async input => {
      if (String(input).endsWith('/token')) return Response.json({ token: 'local-test-token' });
      calls++;
      return Response.json({ error: 'Source changed', code: 'SOURCE_CHANGED' }, { status: 409 });
    };
    const result = await previewEditAPI({ kind: 'text', filePath: 'src/Heading.tsx', draft: true, value: 'Conflicting text.' });
    assert.equal(result.code, 'SOURCE_CHANGED');
    assert.equal(calls, 1);
  } finally { globalThis.fetch = original; }
});

test('a reconnect retries an interrupted response body after receiving HTTP 200', async () => {
  const original = globalThis.fetch;
  let calls = 0;
  try {
    globalThis.fetch = async input => {
      if (String(input).endsWith('/token')) return Response.json({ token: 'local-test-token' });
      if (++calls === 1) return new Response(new ReadableStream({
        start(controller) { controller.error(new DOMException('The body was interrupted', 'TimeoutError')); },
      }));
      return Response.json({ success: true, renderPatches: [] });
    };
    assert.equal((await viewDraftAPI({ previewId: 'persisted-draft', filePath: 'src/Heading.tsx' })).result.success, true);
    assert.equal(calls, 2);
  } finally { globalThis.fetch = original; }
});
