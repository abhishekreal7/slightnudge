import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getDatabaseRepository, interruptedJobPending, MemoryDatabaseRepository } from '../lib/db/client';
import { enqueueRun, reconcileRunQueue, runClaimedJob } from '../lib/pipeline/run-queue';

const expiredAt = () => new Date(Date.now() - 120_000).toISOString();

test('an accepted run survives a failed job write and concurrent worker recovery', async t => {
  t.mock.method(console, 'warn', () => {});
  const previousUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const previousAuto = process.env.AUTO_RUN_WORKER;
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  process.env.AUTO_RUN_WORKER = 'false';
  t.after(() => {
    if (previousUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = previousUrl;
    if (previousAuto === undefined) delete process.env.AUTO_RUN_WORKER;
    else process.env.AUTO_RUN_WORKER = previousAuto;
  });
  const { POST } = await import('../app/api/runs/route');
  const repo = getDatabaseRepository();
  assert.ok(repo instanceof MemoryDatabaseRepository);
  t.mock.method(repo, 'createJob', async () => { throw new Error('fixture queue unavailable'); }, { times: 1 });
  const response = await POST(new Request('http://localhost:3000/api/runs', {
    method: 'POST', body: JSON.stringify({ url: 'http://localhost:3000' }),
  }));
  assert.equal(response.status, 200);
  const { runId, status } = await response.json();
  assert.equal(status, 'queued');
  assert.equal(repo.jobs.size, 0);
  await Promise.all([reconcileRunQueue(repo), reconcileRunQueue(repo)]);
  assert.equal(repo.jobs.size, 1);
  const claims = await Promise.all([repo.claimNextJob('worker-a'), repo.claimNextJob('worker-b')]);
  assert.equal(claims.filter(Boolean).length, 1);
  const job = claims.find(Boolean);
  assert.equal(job?.run_id, runId);
  const result = await runClaimedJob(repo, job!, async run => {
    assert.equal(run.status, 'running');
    await repo.updateRunIfCurrent(run, { status: 'completed' });
    return { success: true };
  });
  assert.equal(result.success, true);
  assert.equal(repo.jobs.get(runId)?.status, 'completed');
  await enqueueRun(repo, runId);
  assert.equal(repo.jobs.get(runId)?.status, 'completed', 'retrying after a lost enqueue reply preserves the completed job');
});

test('a renewed lease survives a stale sweep, and recovery resumes after interruption', async () => {
  const repo = new MemoryDatabaseRepository();
  const run = await repo.createRun({ status: 'running', credentials_encrypted: 'fixture' });
  await enqueueRun(repo, run.id);
  const job = await repo.claimNextJob('worker-that-stopped');
  assert.ok(job);
  repo.jobs.get(job.id)!.locked_at = expiredAt();
  const [snapshot] = await repo.listInterruptedJobs(new Date().toISOString(), new Date(0).toISOString());
  assert.ok(snapshot);
  assert.equal(await repo.renewJob(job, new Date().toISOString(), new Date(0).toISOString()), true);
  assert.equal(await repo.expireJob(snapshot), false, 'a stale sweep cannot expire a renewed lease');
  repo.jobs.get(job.id)!.locked_at = expiredAt();
  const [expired] = await repo.listInterruptedJobs(new Date().toISOString(), new Date(0).toISOString());
  assert.equal(await repo.expireJob(expired), true);
  assert.equal(repo.jobs.get(job.id)?.last_error, interruptedJobPending);
  await Promise.all([reconcileRunQueue(repo), reconcileRunQueue(repo)]);
  const recovered = await repo.getRun(run.id);
  assert.equal(recovered?.status, 'failed');
  assert.equal(recovered?.credentials_encrypted, null);
  assert.match(repo.jobs.get(job.id)?.last_error ?? '', /worker stopped/);
  assert.equal(await repo.finishJob(job, new Date(0).toISOString(), { status: 'completed', last_error: null }), false);
  assert.equal(await repo.claimNextJob('replacement'), null, 'an interrupted execution is never automatically repeated');
});

test('the sweeper preserves committed output and a newer queued run', async () => {
  const repo = new MemoryDatabaseRepository();
  const completed = await repo.createRun({ status: 'completed' });
  const superseded = await repo.createRun({ status: 'queued', kind: 'full' });
  for (const run of [completed, superseded]) {
    await enqueueRun(repo, run.id);
    const job = await repo.claimNextJob('stopped', run.id);
    assert.ok(job);
    repo.jobs.get(job.id)!.locked_at = expiredAt();
  }
  const newer = await repo.createJob({ run_id: superseded.id });
  await reconcileRunQueue(repo);
  assert.equal(repo.jobs.get(completed.id)?.status, 'completed');
  assert.equal((await repo.getRun(completed.id))?.status, 'completed');
  assert.equal((await repo.getRun(superseded.id))?.status, 'queued');
  assert.equal((await repo.claimNextJob('replacement'))?.id, newer.id);
});

test('a duplicate claim cannot strand an interrupted running run', async () => {
  const repo = new MemoryDatabaseRepository();
  const run = await repo.createRun({ status: 'running' });
  await enqueueRun(repo, run.id);
  const job = await repo.claimNextJob('stopped');
  assert.ok(job);
  repo.jobs.get(job.id)!.locked_at = expiredAt();
  await repo.createJob({ run_id: run.id });
  await reconcileRunQueue(repo);
  assert.equal(repo.jobs.get(job.id)?.last_error, interruptedJobPending);
  const duplicate = await repo.claimNextJob('replacement');
  assert.ok(duplicate);
  await runClaimedJob(repo, duplicate, () => assert.fail('a duplicate job must never execute the run'));
  await reconcileRunQueue(repo);
  assert.equal((await repo.getRun(run.id))?.status, 'failed');
});

test('the sweeper gives pre-upgrade worker claims a rollout grace period', async () => {
  const repo = new MemoryDatabaseRepository();
  const run = await repo.createRun({ status: 'running' });
  await enqueueRun(repo, run.id);
  await repo.claimNextJob('fixture');
  const job = repo.jobs.get(run.id)!;
  job.locked_by = 'worker_legacy';
  job.locked_at = expiredAt();
  await reconcileRunQueue(repo);
  assert.equal(job.status, 'running');
  job.locked_at = new Date(Date.now() - 2 * 60 * 60_000).toISOString();
  await reconcileRunQueue(repo);
  assert.equal(job.status, 'failed');
  assert.equal((await repo.getRun(run.id))?.status, 'failed');
});
