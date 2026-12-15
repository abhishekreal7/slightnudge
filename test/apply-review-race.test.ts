import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { applyPendingSourceEdit, createPendingSourceEdit, discardPendingSourceEdit, getSourceApplyOutcome, readHistory, readPendingSourceEdit, setPreWriteTestHook, undoSourceEdit } from '../lib/slightnudge/edit-history';

// A fresh, throwaway source file; never the editor fixtures or user projects.
const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-review-race-'));
const file = path.join(workspace, 'page.tsx');
process.env.SLIGHTNUDGE_TEST = '1';
process.env.SLIGHTNUDGE_WORKSPACE_ROOT = workspace;
process.env.SLIGHTNUDGE_DATA_DIR = path.join(workspace, '.slightnudge');
const before = 'export default function Page() { return <h1>Before</h1>; }\n';
const after = before.replace('>Before<', '>After<');
const external = before + '// Someone edited this while validation ran.\n';
const prepare = (draft = false) => {
  const proposal = createPendingSourceEdit({ filePath: file, before, after, oldValue: 'Before', newValue: 'After', summary: 'Change heading', previewType: 'textContent', line: 1, draft });
  assert.ok(proposal.changed);
  return proposal.id;
};
const rename = fs.renameSync;
async function withRenameRace<T>(replacement: string, operation: () => T | Promise<T>) {
  let attempts = 0;
  fs.renameSync = (from, to) => {
    if (to === file && ++attempts === 1) {
      fs.writeFileSync(file, replacement);
      throw Object.assign(new Error('Simulated Windows sharing violation'), { code: 'EBUSY' });
    }
    return rename(from, to);
  };
  try {
    const result = await operation();
    assert.equal(attempts, 1, 'A changed destination must refuse before the next rename attempt');
    assert.equal(fs.readFileSync(file, 'utf8'), replacement);
    assert.ok(!fs.readdirSync(workspace).some(name => name.endsWith('.tmp')));
    return result;
  } finally {
    fs.renameSync = rename;
  }
}
try {
  fs.writeFileSync(file, before);
  const id = prepare();
  setPreWriteTestHook(target => fs.writeFileSync(target, external));
  const result = await applyPendingSourceEdit(id);
  assert.equal(result.success, false, 'An outside edit arriving after validation must refuse Apply');
  assert.equal(fs.readFileSync(file, 'utf8'), external, 'Apply must preserve the outside bytes');
  assert.equal(readHistory().length, 0, 'A refused Apply must not record a successful edit');
  setPreWriteTestHook(null);
  fs.writeFileSync(file, before);
  const clean = await applyPendingSourceEdit(prepare());
  assert.equal(clean.success, true, 'Unchanged source must still apply successfully');
  assert.equal(fs.readFileSync(file, 'utf8'), after);
  const undone = undoSourceEdit(file);
  assert.equal(undone.success, true);
  assert.equal(fs.readFileSync(file, 'utf8'), before, 'Undo must restore the exact original source');
  const discardedId = prepare();
  const historyBeforeDiscard = readHistory().length;
  setPreWriteTestHook(() => discardPendingSourceEdit(discardedId));
  const cancelled = await applyPendingSourceEdit(discardedId);
  assert.equal(cancelled.success, false, 'Discard during validation must win before the source commit');
  assert.equal(cancelled.code, 'PREVIEW_EXPIRED');
  assert.equal(fs.readFileSync(file, 'utf8'), before);
  assert.equal(readHistory().length, historyBeforeDiscard);
  setPreWriteTestHook(null);

  const retryId = prepare(true);
  const retry = await withRenameRace(external, () => applyPendingSourceEdit(retryId));
  assert.equal(retry.code, 'SOURCE_CHANGED');
  assert.equal(getSourceApplyOutcome(retryId)?.code, 'SOURCE_CHANGED');
  assert.equal(readPendingSourceEdit(retryId).before, before, 'A refused replacement preserves the draft');
  assert.equal(readHistory().length, historyBeforeDiscard);
  discardPendingSourceEdit(retryId);

  fs.writeFileSync(file, before);
  assert.equal((await applyPendingSourceEdit(prepare())).success, true);
  const undoRace = await withRenameRace(after + '// Outside edit during Undo\n', () => undoSourceEdit(file));
  assert.equal(undoRace.success, false);
  assert.equal(readHistory().at(-1)?.status, 'applied', 'A refused Undo clears its in-progress intent');
  console.log('PASS Apply and Undo race checks, including external writes during Windows rename retries');
} finally {
  setPreWriteTestHook(null);
  const resolved = path.resolve(workspace);
  assert.ok(resolved.startsWith(path.resolve(os.tmpdir()) + path.sep) && path.basename(resolved).startsWith('sn-review-race-'));
  try { fs.rmSync(resolved, { recursive: true, force: true }); }
  catch { console.log(`Temporary source requires manual cleanup: ${resolved}`); }
}
