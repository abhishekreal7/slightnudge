import { interruptedJobPending, type IDatabaseRepository } from '../db/client';
import type { JobRecord, RunRecord } from '../db/types';

const leaseMs = 60_000;
// Older workers did not renew locks. Give their in-flight runs time to finish during rollout.
const legacyLockGraceMs = 60 * 60_000;
const interrupted = 'The worker stopped before completing this run.';
const cutoff = () => new Date(Date.now() - leaseMs).toISOString();

export async function enqueueRun(repo: IDatabaseRepository, id: string) {
  await repo.createJob({ id, run_id: id, type: 'test_run', status: 'queued' });
}

const completed = (run: RunRecord | null) => run?.status === 'completed' || run?.status === 'partial';
const failRun = (error: string): Partial<RunRecord> => ({
  status: 'failed', error, finished_at: new Date().toISOString(), credentials_encrypted: null,
});

export async function reconcileRunQueue(repo: IDatabaseRepository) {
  const legacyCutoff = new Date(Date.now() - legacyLockGraceMs).toISOString();
  for (const job of await repo.listInterruptedJobs(cutoff(), legacyCutoff)) {
    if (job.last_error !== interruptedJobPending && !await repo.expireJob(job)) continue;
    let run = await repo.getRun(job.run_id, { throwOnError: true });
    const superseded = (run?.status === 'running' || run?.status === 'queued') && await repo.hasOtherActiveJob(job);
    // A second claim can still be rejected. Recheck the running run once that claim settles.
    if (superseded && run?.status === 'running') continue;
    if (!superseded && run && (run.status === 'running' || run.status === 'queued')) {
      run = await repo.updateRunIfCurrent(run, failRun(interrupted));
      if (!run) continue;
    }
    await repo.finishInterruptedJob(job, completed(run)
      ? { status: 'completed', last_error: null }
      : { status: 'failed', last_error: superseded ? interrupted : (run?.error || interrupted) });
  }

  const id = await repo.findUnqueuedRun();
  if (id) await enqueueRun(repo, id);
}

export async function runClaimedJob(
  repo: IDatabaseRepository,
  job: JobRecord,
  execute: (run: RunRecord, assertLease: () => void) => Promise<{ success: boolean; error?: string }>,
) {
  let renewedAt = Date.parse(job.locked_at ?? '') || 0;
  let lost = false;
  let heartbeat: Promise<void> | undefined;
  const assertLease = () => {
    if (lost || Date.now() - renewedAt >= leaseMs) throw new Error(interrupted);
  };
  const timer = setInterval(() => {
    if (heartbeat || lost || Date.now() - renewedAt >= leaseMs) return;
    const now = new Date();
    heartbeat = repo.renewJob(job, now.toISOString(), cutoff()).then(renewed => {
      if (renewed) renewedAt = now.getTime();
      else lost = true;
    }).catch(error => console.warn('[Worker] Queue heartbeat failed:', error)).finally(() => { heartbeat = undefined; });
  }, leaseMs / 4);
  timer.unref();

  try {
    assertLease();
    const current = await repo.getRun(job.run_id, { throwOnError: true });
    assertLease();
    const run = current?.status === 'queued' && await repo.updateRunIfCurrent(current, {
      status: 'running', started_at: new Date().toISOString(), finished_at: null, error: null,
    });
    if (!run) {
      const success = completed(current);
      await repo.finishJob(job, cutoff(), success ? { status: 'completed', last_error: null }
        : { status: 'failed', last_error: 'No queued run matches this job.' });
      return { success };
    }
    let result: { success: boolean; error?: string };
    try {
      assertLease();
      result = await execute(run, assertLease);
    } catch (error) {
      assertLease();
      const message = error instanceof Error ? error.message : 'Pipeline execution failed';
      const failed = await repo.updateRunIfCurrent(run, failRun(message));
      // The terminal write can have committed before the database response was lost.
      result = failed || !completed(await repo.getRun(run.id, { throwOnError: true })) ? { success: false, error: message } : { success: true };
    }
    assertLease();
    const settled = await repo.finishJob(job, cutoff(), result.success ? { status: 'completed', last_error: null }
      : { status: 'failed', last_error: result.error || 'Pipeline execution failed' });
    if (!settled) throw new Error(interrupted);
    return result;
  } finally {
    clearInterval(timer);
  }
}
