import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import type { HostedEditorCommand, HostedEditorState, HostedLayoutEdit } from '../../lib/slightnudge/hosted-editor-contract';

type Session = { id: string; token: string };
type Project = { id: string; name: string };
type RecoveryProject = Project & { verifySource: (revision: string) => Promise<void> };

export function startHostedEditorSoak(options: {
  baseURL: string;
  seconds: number;
  members: Session[];
  projects: Project[];
  recoveryMember: Session;
  recoveryProjects: RecoveryProject[];
  restarting: () => boolean;
}) {
  const { baseURL, seconds, members, projects, recoveryMember, recoveryProjects, restarting } = options;
  const started = performance.now();
  const deadline = started + seconds * 1000;
  const stop = new AbortController();
  const timing = { draft: [] as number[], read: [] as number[], save: [] as number[], undo: [] as number[] };
  let transportRetries = 0;
  let restartRetries = 0;
  let serviceRetries = 0;
  let recovered = 0;
  const sleep = (milliseconds: number) => delay(milliseconds, undefined, { signal: stop.signal }).catch(error => {
    if (!stop.signal.aborted) throw error;
  });

  async function call<T>(project: Project, actor: Session, command?: HostedEditorCommand): Promise<T> {
    const startedRequest = performance.now();
    const kind = command?.action === 'stage' ? 'draft' : (command?.action ?? 'read');
    const headers = { authorization: `Bearer ${actor.token}`, 'x-editor-actor': actor.id, 'content-type': 'application/json' };
    const body = command ? JSON.stringify(command) : undefined;
    for (let attempt = 0; ; attempt++) {
      const duringRestart = restarting();
      let response: Response | undefined;
      let transportError: unknown;
      try {
        response = await fetch(`${baseURL}/api/hosted-editor/${project.id}`, {
          method: command ? 'POST' : 'GET', body, headers, signal: AbortSignal.timeout(10_000),
        });
        if (response.ok) {
          const value = await response.json();
          timing[kind].push(performance.now() - startedRequest);
          return value;
        }
      } catch (error) { transportError = error; }

      const status = response?.status;
      if (status && !response?.ok && ![502, 503, 504].includes(status)) {
        throw new Error(`${project.name} ${kind} returned HTTP ${status} during sustained editing`);
      }
      if (attempt >= 8 || performance.now() - startedRequest >= 30_000) {
        const failure = status ? ` (last response HTTP ${status})` : '';
        throw new Error(`${project.name} ${kind} did not recover within the retry budget${failure}`, { cause: transportError });
      }
      if (!response?.ok) await response?.body?.cancel().catch(() => {});
      if (duringRestart || restarting()) restartRetries++;
      if (transportError) transportRetries++;
      else serviceRetries++;
      await delay(Math.min(250 * 2 ** attempt, 1800));
    }
  }

  async function edit(member: Session, index: number) {
    await sleep(index * 100);
    const project = projects[index % projects.length];
    const state = await call<HostedEditorState>(project, member);
    let draftId = state.draft?.id ?? null;
    for (let cycle = 1; !stop.signal.aborted && performance.now() < deadline; cycle++) {
      const text = `Staging editor ${index + 1}, edit ${cycle}.`;
      const x = 12 + (cycle % 40), width = 420 + (cycle % 90);
      const edits: (HostedLayoutEdit | undefined)[] = [undefined, { kind: 'move', x, y: 8 }, { kind: 'resize', property: 'maxWidth', width }];
      for (const layout of edits) {
        const operationId = randomUUID();
        await call(project, member, { action: 'stage', operationId, baseRevision: state.revision, draftId, value: text, layout });
        draftId = operationId;
        await sleep(2400);
      }
      const loaded = await call<HostedEditorState>(project, member);
      assert.equal(loaded.actorId, member.id);
      assert.equal(loaded.revision, state.revision);
      assert.equal(loaded.draft?.id, draftId);
      assert.equal(loaded.draft?.text, text);
      assert.equal(loaded.layoutPatch?.inlineLayout?.translate?.after, `${x}px 8px`);
      assert.equal(loaded.layoutPatch?.inlineLayout?.['max-width']?.after, `${width}px`);
    }
  }

  async function recover(project: RecoveryProject) {
    for (let cycle = 1; !stop.signal.aborted && performance.now() < deadline; cycle++) {
      const before = await call<HostedEditorState>(project, recoveryMember);
      assert.equal(before.draft, null);
      const value = `${project.name} restored connection ${cycle}.`;
      const draftId = randomUUID();
      await call(project, recoveryMember, { action: 'stage', operationId: draftId, baseRevision: before.revision, draftId: null, value });
      assert.equal((await call<HostedEditorState>(project, recoveryMember)).draft?.text, value);
      const save = { action: 'save', draftId, operationId: randomUUID(), baseRevision: before.revision } as const;
      const savedReceipt = await call(project, recoveryMember, save);
      const saved = await call<HostedEditorState>(project, recoveryMember);
      assert.equal(saved.draft, null);
      assert.equal(saved.text, value);
      assert.notEqual(saved.revision, before.revision);
      assert.deepEqual(await call(project, recoveryMember, save), savedReceipt);
      const undo = { action: 'undo', operationId: randomUUID(), baseRevision: saved.revision } as const;
      const undoReceipt = await call(project, recoveryMember, undo);
      const undone = await call<HostedEditorState>(project, recoveryMember);
      assert.equal(undone.text, before.text);
      assert.equal(undone.draft, null);
      assert.notEqual(undone.revision, saved.revision);
      assert.deepEqual(await call(project, recoveryMember, undo), undoReceipt);
      await project.verifySource(undone.revision);
      recovered++;
      await sleep(14_000);
    }
  }

  const workers = [...members.map(edit), ...recoveryProjects.map(recover)];
  // Stop scheduling new work after a failure, and allow in-flight writes to finish before fixture cleanup.
  const done = Promise.allSettled(workers.map(async worker => {
    try { await worker; } catch (error) { stop.abort(error); throw error; }
  })).then(results => {
    for (const result of results) if (result.status === 'rejected') throw result.reason;
    const describe = (values: number[]) => {
      const sorted = [...values].sort((a, b) => a - b);
      return { count: sorted.length, p95ms: Math.round(sorted[Math.ceil(sorted.length * .95) - 1] ?? 0), maxMs: Math.round(sorted.at(-1) ?? 0) };
    };
    console.log('Hosted sustained editing', {
      accounts: members.length + 1, seconds: Math.round((performance.now() - started) / 1000), recovered,
      draft: describe(timing.draft), read: describe(timing.read), save: describe(timing.save), undo: describe(timing.undo),
      transportRetries, serviceRetries, restartRetries,
    });
    if (!stop.signal.aborted) {
      assert.ok(timing.draft.length >= members.length * 3);
      assert.ok(recovered >= recoveryProjects.length);
    }
  });
  return {
    done,
    stop: () => stop.abort(),
    checkpoint(label: string) {
      const now = performance.now();
      if (stop.signal.aborted) throw new Error(`${label}: sustained editing stopped before the checkpoint`, { cause: stop.signal.reason });
      assert.ok(now < deadline, `${label} must be inside the sustained editing window`);
      return { seconds: ((now - started) / 1000).toFixed(1), drafts: timing.draft.length };
    },
  };
}
