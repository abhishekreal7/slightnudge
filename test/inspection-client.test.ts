import assert from 'node:assert/strict';
import { inspectElementAPI } from '../lib/slightnudge/client';
import { canPreviewDirectDefinition, SourceInspectionCache, sourceInspectionKey } from '../lib/slightnudge/source-inspection-cache';

const originalFetch = globalThis.fetch;
const target = { repositoryId: 'example', filePath: 'components/hero.tsx', line: 12, column: 5, tagName: 'h1' };
const ready = { found: true, safeToEdit: true, textEditable: true, tagName: 'h1', line: 12, column: 5 };
try {
  for (const failure of ['timeout', 'gateway'] as const) {
    let calls = 0;
    globalThis.fetch = (async (url, options) => {
      assert.equal(url, '/api/slightnudge/repositories/example/inspect');
      assert.equal(options?.method, 'POST'); assert.equal(JSON.parse(String(options?.body)).path, target.filePath);
      if (++calls === 1) {
        if (failure === 'timeout') throw new DOMException('Cold local compilation', 'TimeoutError');
        return new Response('{}', { status: 504 });
      }
      return Response.json(ready);
    }) as typeof fetch;
    assert.deepEqual(await inspectElementAPI(target), ready); assert.equal(calls, 2);
  }
  let calls = 0;
  globalThis.fetch = (async () => { calls++; return Response.json({ found: false, reason: 'Forbidden' }, { status: 403 }); }) as typeof fetch;
  assert.equal((await inspectElementAPI(target)).found, false); assert.equal(calls, 1, 'Authorization failures must not be retried');
  calls = 0;
  globalThis.fetch = (async () => { calls++; throw new DOMException('Still compiling', 'TimeoutError'); }) as typeof fetch;
  const refused = await inspectElementAPI(target); assert.equal(refused.found, false); assert.equal(refused.refusedSafely, true); assert.equal(calls, 2, 'Read retries stay bounded');
  console.log('PASS inspection client: one bounded read-only retry for cold timeouts/gateway failures; exact source target preserved; denials not retried; persistent failure refuses safely');
} finally { globalThis.fetch = originalFetch; }

const cache = new SourceInspectionCache();
const locator = { path: target.filePath, line: target.line, column: target.column, tagName: target.tagName, revision: 'a'.repeat(64) };
const firstKey = sourceInspectionKey(target.repositoryId, locator);
const secondKey = sourceInspectionKey(target.repositoryId, { ...locator, line: locator.line + 1 });
assert.ok(firstKey && secondKey && firstKey !== secondKey);
assert.notEqual(sourceInspectionKey(target.repositoryId, { ...locator, revision: 'b'.repeat(64) }), firstKey);
assert.notEqual(sourceInspectionKey(target.repositoryId, { ...locator, instance: 'another-instance' }), firstKey);

const verified = { ...ready, filePath: target.filePath };
let requests = 0;
const readSource = async () => { requests++; return verified; };
const prewarm = cache.load(firstKey, readSource);
assert.equal(cache.load(firstKey, readSource), prewarm, 'A click joins the in-flight preview inspection');
await prewarm;
await cache.load(secondKey, readSource);
assert.equal(await cache.load(firstKey, readSource), verified);
assert.equal(requests, 2, 'A → B → A reuses both verified results');

cache.clear();
const beforeReconnect = cache.load(firstKey, readSource);
cache.clear();
await beforeReconnect;
assert.equal(cache.peek(firstKey), undefined, 'A prior preview cannot repopulate the cache after reconnect');
await cache.load(firstKey, async () => ({ found: false, safeToEdit: false, filePath: target.filePath }));
assert.equal(cache.peek(firstKey), undefined, 'An unverified result can be retried');
console.log('PASS source inspection cache: exact versions, in-flight reuse, reselection, and reconnect invalidation');

const pageCall = JSON.stringify(['src/app/(marketing)/page.tsx', 0, 'a'.repeat(64)]);
const pageTarget = { ...locator, instance: pageCall };
assert.equal(canPreviewDirectDefinition(pageTarget), true);
assert.equal(canPreviewDirectDefinition(pageTarget, verified), true, 'A location-only check keeps the component eligible for verification');
assert.equal(canPreviewDirectDefinition(pageTarget, { ...verified, found: false }), true, 'A failed background read must not gate selection');
assert.equal(canPreviewDirectDefinition(pageTarget, { ...verified, directEdit: false }), false);
assert.equal(canPreviewDirectDefinition(pageTarget, { ...verified, repeated: true }), false);
assert.equal(canPreviewDirectDefinition(pageTarget, { ...verified, found: false, code: 'SOURCE_CHANGED' }), false);
assert.equal(canPreviewDirectDefinition({ ...locator, instance: `${pageCall}\n${pageCall}` }), false);
assert.equal(canPreviewDirectDefinition({ ...locator, instance: JSON.stringify(['app/layout.tsx', 0, 'a'.repeat(64)]) }), false);
assert.equal(canPreviewDirectDefinition({ ...locator, instance: 'unverified' }), false);
console.log('PASS tentative selection controls: one direct page marker, known shared/repeated/stale refusal, failed read does not block');

const owner = { ...locator, instance: JSON.stringify(['src/Landing.tsx', 0, 'c'.repeat(64)]) };
const adjacent = { ...owner, line: owner.line + 1, tagName: 'div' };
const groupKey = sourceInspectionKey(target.repositoryId, owner)!;
const groupProof = { ...verified, directEdit: true, directLayoutTargets: [adjacent] };
await cache.load(groupKey, async () => groupProof, { repositoryId: target.repositoryId, target: owner });
assert.equal(cache.hasDirectLayout(target.repositoryId, adjacent), true);
assert.equal(cache.peek(sourceInspectionKey(target.repositoryId, adjacent)!), undefined, 'A layout proof does not replace a text inspection');
for (const change of [{ tagName: 'p' }, { revision: 'b'.repeat(64) }, { instance: 'changed' }, { itemIndex: 0 }, { column: 9 }]) {
  assert.equal(cache.hasDirectLayout(target.repositoryId, { ...adjacent, ...change }), false);
}
assert.equal(cache.hasDirectLayout('another-project', adjacent), false);
assert.equal(canPreviewDirectDefinition(adjacent, undefined, true), true);
assert.equal(canPreviewDirectDefinition(adjacent, { ...verified, directEdit: false }, true), false);
assert.equal(canPreviewDirectDefinition(adjacent, { ...verified, code: 'SOURCE_CHANGED' }, true), false);
cache.clear();
const pendingGroup = cache.load(groupKey, async () => groupProof, { repositoryId: target.repositoryId, target: owner });
cache.clear();
await pendingGroup;
assert.equal(cache.hasDirectLayout(target.repositoryId, adjacent), false, 'Reconnect invalidates pending layout proofs');
console.log('PASS verified layout targets are scoped to exact tags, source revisions, render instances and preview sessions');
