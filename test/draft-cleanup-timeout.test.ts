import assert from 'node:assert/strict';
import { discardEditAPI, enqueueFileOperation } from '../lib/slightnudge/client';

const originalFetch = globalThis.fetch;
const originalTimeout = AbortSignal.timeout;
let expired = false;
try {
  AbortSignal.timeout = () => originalTimeout(20);
  globalThis.fetch = async (input, options) => {
    if (input === '/api/slightnudge/token') return Response.json({ token: 'test-token' });
    assert.equal(input, '/api/slightnudge/preview?id=rejected-preview');
    assert.equal(options?.method, 'DELETE');
    const signal = options?.signal;
    assert.ok(signal, 'Cleanup must have a deadline when the preview stops responding');
    return new Promise<Response>((_, reject) => {
      const timer = setTimeout(() => reject(new Error('Cleanup deadline did not fire')), 1000);
      signal.addEventListener('abort', () => {
        clearTimeout(timer);
        expired = true;
        reject(signal.reason);
      }, { once: true });
    });
  };
  const cleanup = enqueueFileOperation('fixture.tsx', () => discardEditAPI('rejected-preview'));
  const nextEdit = enqueueFileOperation('fixture.tsx', async () => 'next edit');
  assert.equal(await cleanup, false);
  assert.equal(expired, true, 'A stalled cleanup must abort at its deadline');
  assert.equal(await nextEdit, 'next edit');
} finally {
  globalThis.fetch = originalFetch;
  AbortSignal.timeout = originalTimeout;
}
