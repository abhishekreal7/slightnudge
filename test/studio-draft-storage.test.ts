import assert from 'node:assert/strict';
import test from 'node:test';
import { parseStudioDraft, serializeStudioDraft, type StudioDraft } from '../lib/slightnudge/studio-draft-storage';

test('a large draft fits in browser storage and retains every Undo and Redo snapshot', () => {
  const baseline = Object.fromEntries(Array.from({ length: 220 }, (_, index) => [
    `src/Impact.tsx:${index + 1}:24:div`,
    { classes: 'rounded-lg p-8', line: index + 1, revision: 'b'.repeat(64), text: `Caption ${index} ${'An existing card caption. '.repeat(18)}` },
  ]));
  const key = Object.keys(baseline)[0];
  const draft: StudioDraft<typeof baseline[string], { id: string }> = {
    version: 1,
    pageId: 'impact',
    cursor: 37,
    viewport: { width: 768, scope: 'md', preset: 'tablet' },
    frames: Array.from({ length: 51 }, (_, index) => ({
      elements: { ...baseline, [key]: { ...baseline[key], classes: `rounded-lg p-${index + 1}` } },
      order: [key],
      edit: index ? { id: `preview-${index}` } : null,
    })),
  };
  delete draft.frames[47].elements[key];
  const legacy = JSON.stringify(draft);
  const checkpoint = serializeStudioDraft(draft);
  assert.ok(Buffer.byteLength(legacy) > 5 * 1024 * 1024);
  assert.ok(Buffer.byteLength(checkpoint) < Buffer.byteLength(legacy) / 10);
  assert.deepEqual(parseStudioDraft(checkpoint), draft);
  assert.deepEqual(parseStudioDraft(legacy), draft);
});

test('a checkpoint with an invalid catalog index fails recovery', () => {
  assert.throws(() => parseStudioDraft(JSON.stringify({
    version: 2, cursor: 0, keys: ['heading'], elements: [], frames: [{ elements: [[0, 10]], order: [], edit: null }],
  })), /could not be restored/);
});
