import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';
import {
  ArtifactRecord,
  FindingRecord,
  JobRecord,
  OrderRecord,
  ProfileRecord,
  RunRecord,
  ScenarioRecord,
  SiteRecord,
} from './types';

let supabaseServiceClient: SupabaseClient | null = null;

export function getSupabaseAdmin(): SupabaseClient | null {
  if (supabaseServiceClient) return supabaseServiceClient;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (url && serviceKey && !url.includes('your-project')) {
    supabaseServiceClient = createClient(url, serviceKey, {
      auth: { persistSession: false },
    });
    return supabaseServiceClient;
  }
  return null;
}

export const interruptedJobPending = 'worker-lease-expired-unreconciled';
const leaseOwnerPrefix = 'lease-v1-';
type JobOutcome = { status: 'completed' | 'failed'; last_error: string | null };

export interface IDatabaseRepository {
  fulfillScanPayment(paymentId: string, runId: string, amountUsd: number): Promise<'fulfilled' | 'duplicate_skipped' | 'already_unlocked'>;
  createSite(site: Omit<SiteRecord, 'id' | 'created_at'> & { id?: string }): Promise<SiteRecord>;
  getSite(id: string): Promise<SiteRecord | null>;
  updateSite(id: string, updates: Partial<SiteRecord>): Promise<SiteRecord>;
  createRun(run: Partial<RunRecord>): Promise<RunRecord>;
  getRun(id: string, options?: { throwOnError: boolean }): Promise<RunRecord | null>;
  updateRun(id: string, updates: Partial<RunRecord>): Promise<RunRecord>;
  updateRunIfCurrent(run: RunRecord, updates: Partial<RunRecord>): Promise<RunRecord | null>;
  findUnqueuedRun(): Promise<string | null>;
  saveScenarios(scenarios: ScenarioRecord[]): Promise<void>;
  getScenarios(runId: string): Promise<ScenarioRecord[]>;
  saveFindings(findings: FindingRecord[]): Promise<void>;
  getFindings(runId: string): Promise<FindingRecord[]>;
  saveArtifact(artifact: ArtifactRecord): Promise<void>;
  getArtifacts(runId: string): Promise<ArtifactRecord[]>;
  createJob(job: Partial<JobRecord>): Promise<JobRecord>;
  claimNextJob(workerId: string, id?: string): Promise<JobRecord | null>;
  renewJob(job: JobRecord, now: string, cutoff: string): Promise<boolean>;
  finishJob(job: JobRecord, cutoff: string, outcome: JobOutcome): Promise<boolean>;
  listInterruptedJobs(cutoff: string, legacyCutoff: string): Promise<JobRecord[]>;
  expireJob(job: JobRecord): Promise<boolean>;
  hasOtherActiveJob(job: JobRecord): Promise<boolean>;
  finishInterruptedJob(job: JobRecord, outcome: JobOutcome): Promise<void>;
  createOrder(order: Partial<OrderRecord>): Promise<OrderRecord>;
  getOrdersByPaymentId(paymentId: string): Promise<OrderRecord[]>;
}

export class MemoryDatabaseRepository implements IDatabaseRepository {
  async fulfillScanPayment(paymentId: string, runId: string, amountUsd: number): Promise<'fulfilled' | 'duplicate_skipped' | 'already_unlocked'> {
    const existing = [...this.orders.values()].find(order => order.dodo_payment_id === paymentId);
    if (existing) { if (existing.run_id !== runId) throw new Error('Payment is associated with another run'); return 'duplicate_skipped'; }
    const run = this.runs.get(runId); if (!run) throw new Error('Payment run not found');
    const order: OrderRecord = { id: randomUUID(), user_id: run.user_id, run_id: runId, dodo_payment_id: paymentId, amount_usd: amountUsd, status: 'succeeded', created_at: new Date().toISOString() };
    if (run.kind === 'full') { this.orders.set(order.id, order); return 'already_unlocked'; }
    const updated: RunRecord = { ...run, kind: 'full', status: 'queued', stage: 'preflight', progress: 0, limits_json: { maxScenarios: 12, maxMinutes: 10, maxSteps: 50 } };
    const job: JobRecord = { id: randomUUID(), run_id: runId, type: 'test_run', status: 'queued', attempts: 0, run_after: new Date().toISOString(), locked_by: null, locked_at: null, last_error: null, created_at: new Date().toISOString() };
    this.orders.set(order.id, order); this.runs.set(runId, updated); this.jobs.set(job.id, job); return 'fulfilled';
  }
  public sites = new Map<string, SiteRecord>();
  async createSite(site: Omit<SiteRecord, 'id' | 'created_at'> & { id?: string }): Promise<SiteRecord> { const record = { ...site, id: site.id || randomUUID(), created_at: new Date().toISOString() }; this.sites.set(record.id, record); return record; }
  async getSite(id: string) { return this.sites.get(id) || null; }
  async updateSite(id: string, updates: Partial<SiteRecord>) { const site = this.sites.get(id); if (!site) throw new Error('Site not found'); const record = { ...site, ...updates, id: site.id, user_id: site.user_id }; this.sites.set(id, record); return record; }
  public runs: Map<string, RunRecord> = new Map();
  public scenarios: Map<string, ScenarioRecord[]> = new Map();
  public findings: Map<string, FindingRecord[]> = new Map();
  public artifacts: Map<string, ArtifactRecord[]> = new Map();
  public jobs: Map<string, JobRecord> = new Map();

  async createRun(run: Partial<RunRecord>): Promise<RunRecord> {
    const id = run.id || `run_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const full: RunRecord = {
      id,
      user_id: run.user_id || 'test_user_id',
      site_id: run.site_id || 'test_site_id',
      kind: run.kind || 'full',
      status: run.status || 'queued',
      stage: run.stage || 'preflight',
      progress: run.progress || 0,
      notes: run.notes || null,
      credentials_encrypted: run.credentials_encrypted || null,
      limits_json: run.limits_json || {},
      hyperbrowser_session_ids: run.hyperbrowser_session_ids || [],
      cost_credits: run.cost_credits || 0,
      started_at: run.started_at || null,
      finished_at: run.finished_at || null,
      error: run.error || null,
      health_score: run.health_score || null,
      created_at: new Date().toISOString(),
    };
    this.runs.set(id, full);
    return full;
  }

  async getRun(id: string): Promise<RunRecord | null> {
    return this.runs.get(id) || null;
  }

  async updateRun(id: string, updates: Partial<RunRecord>): Promise<RunRecord> {
    const existing = this.runs.get(id);
    if (!existing) throw new Error(`Run ${id} not found`);
    const updated = { ...existing, ...updates };
    this.runs.set(id, updated);
    return updated;
  }

  async updateRunIfCurrent(run: RunRecord, updates: Partial<RunRecord>): Promise<RunRecord | null> {
    const current = this.runs.get(run.id);
    if (!current || current.status !== run.status || current.kind !== run.kind || current.started_at !== run.started_at) return null;
    return this.updateRun(run.id, updates);
  }

  async findUnqueuedRun(): Promise<string | null> {
    const queued = new Set([...this.jobs.values()].map(job => job.run_id));
    return [...this.runs.values()].find(run => run.status === 'queued' && run.stage === 'preflight' && !queued.has(run.id))?.id ?? null;
  }

  async saveScenarios(scenarios: ScenarioRecord[]): Promise<void> {
    for (const sc of scenarios) {
      const list = this.scenarios.get(sc.run_id) || [];
      list.push(sc);
      this.scenarios.set(sc.run_id, list);
    }
  }

  async getScenarios(runId: string): Promise<ScenarioRecord[]> {
    return this.scenarios.get(runId) || [];
  }

  async saveFindings(findings: FindingRecord[]): Promise<void> {
    for (const f of findings) {
      const list = this.findings.get(f.run_id) || [];
      list.push(f);
      this.findings.set(f.run_id, list);
    }
  }

  async getFindings(runId: string): Promise<FindingRecord[]> {
    return this.findings.get(runId) || [];
  }

  async saveArtifact(artifact: ArtifactRecord): Promise<void> {
    const list = this.artifacts.get(artifact.run_id) || [];
    list.push(artifact);
    this.artifacts.set(artifact.run_id, list);
  }

  async getArtifacts(runId: string): Promise<ArtifactRecord[]> {
    return this.artifacts.get(runId) || [];
  }

  async createJob(job: Partial<JobRecord>): Promise<JobRecord> {
    const id = job.id || randomUUID();
    const existing = this.jobs.get(id);
    if (existing) {
      if (existing.run_id !== job.run_id) throw new Error('Queue job belongs to a different run');
      return { ...existing };
    }
    const fullJob: JobRecord = {
      id,
      run_id: job.run_id || '',
      type: job.type || 'test_run',
      status: job.status || 'queued',
      attempts: 0,
      run_after: job.run_after || new Date().toISOString(),
      locked_by: null,
      locked_at: null,
      last_error: null,
      created_at: new Date().toISOString(),
    };
    this.jobs.set(id, fullJob);
    return { ...fullJob };
  }

  async claimNextJob(workerId: string, id?: string): Promise<JobRecord | null> {
    const now = new Date().toISOString();
    for (const job of this.jobs.values()) {
      if ((!id || id === job.id) && job.status === 'queued' && job.run_after <= now) {
        job.status = 'running';
        job.locked_by = leaseOwnerPrefix + workerId;
        job.locked_at = now;
        job.attempts += 1;
        return { ...job };
      }
    }
    return null;
  }

  private activeClaim(job: JobRecord): JobRecord | undefined {
    const current = this.jobs.get(job.id);
    if (current?.status === 'running' && current.locked_by === job.locked_by && current.attempts === job.attempts) return current;
  }

  async renewJob(job: JobRecord, now: string, cutoff: string): Promise<boolean> {
    const current = this.activeClaim(job);
    if (!current?.locked_at || current.locked_at < cutoff) return false;
    current.locked_at = now;
    return true;
  }

  async finishJob(job: JobRecord, cutoff: string, outcome: JobOutcome): Promise<boolean> {
    const current = this.activeClaim(job);
    if (!current?.locked_at || current.locked_at < cutoff) return false;
    Object.assign(current, outcome);
    return true;
  }

  async listInterruptedJobs(cutoff: string, legacyCutoff: string): Promise<JobRecord[]> {
    return [...this.jobs.values()].filter(job => {
      if (job.status === 'failed') return job.last_error === interruptedJobPending;
      const threshold = job.locked_at && job.locked_by?.startsWith(leaseOwnerPrefix) ? cutoff : legacyCutoff;
      return job.status === 'running' && (job.locked_at ?? job.created_at ?? threshold) < threshold;
    }).slice(0, 20).map(job => ({ ...job }));
  }

  async expireJob(job: JobRecord): Promise<boolean> {
    const current = this.activeClaim(job);
    if (!current || current.locked_at !== job.locked_at) return false;
    current.status = 'failed';
    current.last_error = interruptedJobPending;
    return true;
  }

  async hasOtherActiveJob(job: JobRecord): Promise<boolean> {
    return [...this.jobs.values()].some(other => other.run_id === job.run_id && other.id !== job.id && (other.status === 'queued' || other.status === 'running'));
  }

  async finishInterruptedJob(job: JobRecord, outcome: JobOutcome): Promise<void> {
    const current = this.jobs.get(job.id);
    if (current?.status === 'failed' && current.last_error === interruptedJobPending) Object.assign(current, outcome);
  }

  public orders: Map<string, OrderRecord> = new Map();

  async createOrder(order: Partial<OrderRecord>): Promise<OrderRecord> {
    const id = order.id || `ord_${Date.now()}`;
    const fullOrder: OrderRecord = {
      id,
      user_id: order.user_id || 'default_user',
      run_id: order.run_id || '',
      dodo_payment_id: order.dodo_payment_id || '',
      amount_usd: order.amount_usd || 9.99,
      status: order.status || 'succeeded',
      created_at: new Date().toISOString(),
    };
    this.orders.set(id, fullOrder);
    return fullOrder;
  }

  async getOrdersByPaymentId(paymentId: string): Promise<OrderRecord[]> {
    return Array.from(this.orders.values()).filter((o) => o.dodo_payment_id === paymentId);
  }
}

export class SupabaseDatabaseRepository implements IDatabaseRepository {
  async fulfillScanPayment(paymentId: string, runId: string, amountUsd: number): Promise<'fulfilled' | 'duplicate_skipped' | 'already_unlocked'> {
    const { data, error } = await this.client.rpc('fulfill_scan_payment', { p_payment_id: paymentId, p_run_id: runId, p_amount_usd: amountUsd });
    if (error || !['fulfilled', 'duplicate_skipped', 'already_unlocked'].includes(data)) throw new Error('Payment fulfillment could not be committed. Retry this webhook.');
    return data;
  }
  private client: SupabaseClient;

  constructor(client: SupabaseClient) {
    this.client = client;
  }
  async createSite(site: Omit<SiteRecord, 'id' | 'created_at'> & { id?: string }): Promise<SiteRecord> { const { data, error } = await this.client.from('sites').insert(site).select().single(); if (error) throw new Error('Could not create site'); return data; }
  async getSite(id: string): Promise<SiteRecord | null> { const { data, error } = await this.client.from('sites').select('*').eq('id', id).single(); if (error) return null; return data; }
  async updateSite(id: string, updates: Partial<SiteRecord>): Promise<SiteRecord> { const { data, error } = await this.client.from('sites').update(updates).eq('id', id).select().single(); if (error) throw new Error('Could not update site'); return data; }

  async createRun(run: Partial<RunRecord>): Promise<RunRecord> {
    const { data, error } = await this.client
      .from('runs')
      .insert(run)
      .select()
      .single();
    if (error) throw new Error(`Supabase createRun error: ${error.message}`);
    return data as RunRecord;
  }

  async getRun(id: string, options?: { throwOnError: boolean }): Promise<RunRecord | null> {
    const { data, error } = await this.client
      .from('runs')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (error && options?.throwOnError) throw new Error(`Supabase getRun error: ${error.message}`);
    if (error) return null;
    return data as RunRecord | null;
  }

  async updateRun(id: string, updates: Partial<RunRecord>): Promise<RunRecord> {
    const { data, error } = await this.client
      .from('runs')
      .update(updates)
      .eq('id', id)
      .select()
      .single();
    if (error) throw new Error(`Supabase updateRun error: ${error.message}`);
    return data as RunRecord;
  }

  async updateRunIfCurrent(run: RunRecord, updates: Partial<RunRecord>): Promise<RunRecord | null> {
    const query = this.client.from('runs').update(updates).eq('id', run.id).eq('kind', run.kind).eq('status', run.status);
    const { data, error } = await (run.started_at === null ? query.is('started_at', null) : query.eq('started_at', run.started_at)).select().maybeSingle();
    if (error) throw new Error(`Supabase conditional run update error: ${error.message}`);
    return data as RunRecord | null;
  }

  async findUnqueuedRun(): Promise<string | null> {
    const { data, error } = await this.client.from('runs').select('id,jobs()')
      .eq('status', 'queued').eq('stage', 'preflight').is('jobs', null).order('created_at').limit(1).maybeSingle();
    if (error) throw new Error(`Supabase queue reconciliation error: ${error.message}`);
    return data?.id ?? null;
  }

  async saveScenarios(scenarios: ScenarioRecord[]): Promise<void> {
    const { error } = await this.client.from('scenarios').insert(scenarios);
    if (error) throw new Error(`Supabase saveScenarios error: ${error.message}`);
  }

  async getScenarios(runId: string): Promise<ScenarioRecord[]> {
    const { data, error } = await this.client
      .from('scenarios')
      .select('*')
      .eq('run_id', runId);
    if (error) throw new Error(`Supabase getScenarios error: ${error.message}`);
    return (data || []) as ScenarioRecord[];
  }

  async saveFindings(findings: FindingRecord[]): Promise<void> {
    const { error } = await this.client.from('findings').insert(findings);
    if (error) throw new Error(`Supabase saveFindings error: ${error.message}`);
  }

  async getFindings(runId: string): Promise<FindingRecord[]> {
    const { data, error } = await this.client
      .from('findings')
      .select('*')
      .eq('run_id', runId);
    if (error) throw new Error(`Supabase getFindings error: ${error.message}`);
    return (data || []) as FindingRecord[];
  }

  async saveArtifact(artifact: ArtifactRecord): Promise<void> {
    const { error } = await this.client.from('artifacts').insert(artifact);
    if (error) throw new Error(`Supabase saveArtifact error: ${error.message}`);
  }

  async getArtifacts(runId: string): Promise<ArtifactRecord[]> {
    const { data, error } = await this.client
      .from('artifacts')
      .select('*')
      .eq('run_id', runId);
    if (error) throw new Error(`Supabase getArtifacts error: ${error.message}`);
    return (data || []) as ArtifactRecord[];
  }

  async createJob(job: Partial<JobRecord>): Promise<JobRecord> {
    const table = this.client.from('jobs');
    const query = job.id ? table.upsert(job, { onConflict: 'id', ignoreDuplicates: true }) : table.insert(job);
    const { data, error } = await query.select().maybeSingle();
    if (error) throw new Error(`Supabase createJob error: ${error.message}`);
    if (data) return data as JobRecord;
    const { data: existing, error: readError } = await this.client.from('jobs').select().eq('id', job.id).maybeSingle();
    if (readError || !existing || existing.run_id !== job.run_id) throw new Error('Could not verify the queue job');
    return existing as JobRecord;
  }

  async claimNextJob(workerId: string, id?: string): Promise<JobRecord | null> {
    const now = new Date().toISOString();
    const query = this.client
      .from('jobs')
      .select('*')
      .eq('status', 'queued')
      .lte('run_after', now)
      .order('run_after').order('id').limit(1);
    const { data, error } = await (id ? query.eq('id', id) : query).maybeSingle();
    if (error) throw new Error(`Supabase queue read error: ${error.message}`);
    if (!data) return null;

    const { data: updated, error: lockError } = await this.client
      .from('jobs')
      .update({
        status: 'running',
        locked_by: leaseOwnerPrefix + workerId,
        locked_at: now,
        attempts: data.attempts + 1,
      })
      .eq('id', data.id)
      .eq('status', 'queued')
      .select()
      .maybeSingle();

    if (lockError) throw new Error(`Supabase queue claim error: ${lockError.message}`);
    return updated as JobRecord | null;
  }

  private updateClaim(job: JobRecord, update: Partial<JobRecord>) {
    const query = this.client.from('jobs').update(update).eq('id', job.id).eq('status', 'running').eq('attempts', job.attempts);
    return job.locked_by === null ? query.is('locked_by', null) : query.eq('locked_by', job.locked_by);
  }

  async renewJob(job: JobRecord, now: string, cutoff: string): Promise<boolean> {
    const { data, error } = await this.updateClaim(job, { locked_at: now }).gte('locked_at', cutoff).select('id').maybeSingle();
    if (error) throw new Error(`Supabase queue heartbeat error: ${error.message}`);
    return Boolean(data);
  }

  async finishJob(job: JobRecord, cutoff: string, outcome: JobOutcome): Promise<boolean> {
    const { data, error } = await this.updateClaim(job, outcome).gte('locked_at', cutoff).select('id').maybeSingle();
    if (error) throw new Error(`Supabase queue completion error: ${error.message}`);
    return Boolean(data);
  }

  async listInterruptedJobs(cutoff: string, legacyCutoff: string): Promise<JobRecord[]> {
    const intervals = [
      `and(status.eq.running,locked_at.lt.${cutoff},locked_by.like.${leaseOwnerPrefix}*)`,
      `and(status.eq.running,locked_at.lt.${legacyCutoff})`,
      `and(status.eq.running,locked_at.is.null,created_at.lt.${legacyCutoff})`,
      `and(status.eq.failed,last_error.eq.${interruptedJobPending})`,
    ];
    const { data, error } = await this.client.from('jobs').select()
      .or(intervals.join(','))
      .order('created_at').limit(20);
    if (error) throw new Error(`Supabase interrupted jobs read error: ${error.message}`);
    return data as JobRecord[];
  }

  async expireJob(job: JobRecord): Promise<boolean> {
    const query = this.updateClaim(job, { status: 'failed', last_error: interruptedJobPending });
    const { data, error } = await (job.locked_at === null ? query.is('locked_at', null) : query.eq('locked_at', job.locked_at)).select('id').maybeSingle();
    if (error) throw new Error(`Supabase queue lease expiration error: ${error.message}`);
    return Boolean(data);
  }

  async hasOtherActiveJob(job: JobRecord): Promise<boolean> {
    const { data, error } = await this.client.from('jobs').select('id').eq('run_id', job.run_id).neq('id', job.id)
      .in('status', ['queued', 'running']).limit(1).maybeSingle();
    if (error) throw new Error(`Supabase active jobs read error: ${error.message}`);
    return Boolean(data);
  }

  async finishInterruptedJob(job: JobRecord, outcome: JobOutcome): Promise<void> {
    const { error } = await this.client.from('jobs').update(outcome).eq('id', job.id).eq('status', 'failed').eq('last_error', interruptedJobPending);
    if (error) throw new Error(`Supabase interrupted job completion error: ${error.message}`);
  }

  async createOrder(order: Partial<OrderRecord>): Promise<OrderRecord> {
    const { data, error } = await this.client
      .from('orders')
      .insert(order)
      .select()
      .single();
    if (error) throw new Error(`Supabase createOrder error: ${error.message}`);
    return data as OrderRecord;
  }

  async getOrdersByPaymentId(paymentId: string): Promise<OrderRecord[]> {
    const { data, error } = await this.client
      .from('orders')
      .select('*')
      .eq('dodo_payment_id', paymentId);
    if (error) return [];
    return (data || []) as OrderRecord[];
  }
}

// Global default repository instance
let repositoryInstance: IDatabaseRepository | null = null;

export function getDatabaseRepository(): IDatabaseRepository {
  if (process.env.NODE_ENV === 'production' && repositoryInstance instanceof MemoryDatabaseRepository) throw new Error('A persistent production database is required.');
  if (repositoryInstance) return repositoryInstance;

  const adminClient = getSupabaseAdmin();
  if (adminClient) {
    repositoryInstance = new SupabaseDatabaseRepository(adminClient);
  } else {
    if (process.env.NODE_ENV === 'production') throw new Error('A persistent production database is required.');
    repositoryInstance = new MemoryDatabaseRepository();
  }
  return repositoryInstance;
}
