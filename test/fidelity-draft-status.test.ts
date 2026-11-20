import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const editor = readFileSync('components/slightnudge/EditorWorkspace.tsx', 'utf8');
assert.doesNotMatch(editor, /All changes saved/, 'a clean editor must never claim that a save occurred');
assert.doesNotMatch(editor, /saveQueueState\.status === 'saved'/, 'queuing a draft preview cannot show a Saved badge');
const { draftStatusLabel } = await import('../lib/slightnudge/draft-status');
const base = { count: 0, files: 0, stored: true };
for (const [state, expected] of [
  [base, 'No pending changes'],
  [{ ...base, count: 1 }, '1 change pending'],
  [{ ...base, count: 2, files: 2 }, '2 changes pending · 2 files'],
  [{ ...base, count: 1, stored: false }, '1 change pending · in memory only'],
  [{ ...base, saving: true, count: 1 }, 'Saving…'],
  [{ ...base, feedback: 'saved' }, 'Saved'],
  [{ ...base, feedback: 'error', count: 2 }, 'Save error · 2 changes pending'],
  [{ ...base, uncertain: true, feedback: 'error' }, 'Save outcome uncertain'],
  [{ ...base, uncertain: true, saving: true }, 'Checking save status…'],
  [{ ...base, feedback: 'saved', count: 1 }, '1 change pending'],
] as const) assert.equal(draftStatusLabel(state), expected);
console.log('PASS draft status distinguishes clean, pending, memory-only, saving, confirmed, failed and uncertain');

