import dotenv from 'dotenv';
dotenv.config();

import { getDatabaseRepository } from '../lib/db/client';
import { PipelineRunner } from '../lib/pipeline/runner';
import { reconcileRunQueue, runClaimedJob } from '../lib/pipeline/run-queue';

const WORKER_ID = `worker_${process.pid}_${Math.random().toString(36).slice(2, 7)}`;
let isRunning = true;

async function runWorkerLoop() {
  const repo = getDatabaseRepository();
  const runner = new PipelineRunner(repo);

  console.log(`[Worker] Started background worker: ${WORKER_ID}`);
  console.log('[Worker] Polling for jobs from database queue...');

  while (isRunning) {
    try {
      try { await reconcileRunQueue(repo); }
      catch (error) { console.warn('[Worker] Queue reconciliation failed:', error); }
      const job = await repo.claimNextJob(WORKER_ID);

      if (job) {
        console.log(`[Worker] Claimed job ${job.id} for run ${job.run_id}`);

        const result = await runClaimedJob(repo, job, async (run, assertLease) => {
          const site = await repo.getSite(run.site_id);
          if (!site || site.user_id !== run.user_id) throw new Error('The run has no matching site owner.');
          assertLease();
          return runner.runPipeline({
            claim: { run, assertLease },
            targetUrl: site.url,
            userId: run.user_id,
            siteId: run.site_id,
            verificationToken: site.verification_token,
            kind: run.kind,
            notes: run.notes || undefined,
            config: {
              allowLocalhost: process.env.NODE_ENV !== 'production',
              skipOwnershipCheck: process.env.NODE_ENV !== 'production',
              limits: run.limits_json,
            },
          });
        });

        if (result.success) {
          console.log(`[Worker] Successfully completed job ${job.id}`);
        } else {
          console.warn(`[Worker] Job ${job.id} failed: ${result.error}`);
        }
      } else {
        // No jobs in queue, idle wait
        await new Promise((resolve) => setTimeout(resolve, 2000));
      }
    } catch (loopErr: any) {
      console.error('[Worker Loop Error]:', loopErr.message);
      await new Promise((resolve) => setTimeout(resolve, 3000));
    }
  }

  console.log('[Worker] Gracefully shut down.');
}

process.on('SIGINT', () => {
  console.log('\n[Worker] Received SIGINT, stopping...');
  isRunning = false;
});

process.on('SIGTERM', () => {
  console.log('\n[Worker] Received SIGTERM, stopping...');
  isRunning = false;
});

if (process.argv[1] && (process.argv[1].endsWith('worker/index.ts') || process.argv[1].endsWith('worker\\index.ts'))) {
  runWorkerLoop().catch((err) => {
    console.error('[Worker Fatal Error]:', err);
    process.exit(1);
  });
}
