import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, request } from 'playwright';
import { createClient, isAuthRetryableFetchError, type AuthError, type Session } from '@supabase/supabase-js';
import { updateStaticJsxText } from '../../lib/slightnudge/ast-nudger';
import type { HostedEditorCommand, HostedEditorState } from '../../lib/slightnudge/hosted-editor-contract';
import { readHostedClassName } from '../../lib/slightnudge/hosted-editor-layout';
import { setTimeout as delay } from 'node:timers/promises';
import type { APIResponse, Route } from 'playwright';
import { startHostedEditorSoak } from './hosted-editor-soak';

type Database = {
  exec(sql: string): Promise<unknown>;
  query<T>(sql: string, values?: unknown[]): Promise<{ rows: T[] }>;
  close(): Promise<void>;
};
type Project = { name: string; file: string; source: string; selector: string; previewUrl: string };
type Actor = { id: string; token: string; user: object; session?: Session };
type ElementBox = { x: number; y: number; width: number; height: number };
type RenderMode = 'software' | 'hardware';

const percentile = (sorted: number[], fraction: number) => sorted[Math.ceil(sorted.length * fraction) - 1];

function summarizeDragFrames(values: number[], refreshPeriod: number) {
  const sorted = [...values].sort((a, b) => a - b);
  const missed = sorted.reduce((total, sample) => total + Math.max(0, Math.round(sample / refreshPeriod) - 1), 0);
  return { p95: percentile(sorted, .95), p99: percentile(sorted, .99), max: sorted.at(-1)!, missedRate: missed / (sorted.length + missed) };
}

function projectRecord(project: Project) {
  const anchor = project.name === 'Apex' ? 'id="target"' : project.name === 'Haven' ? 'Haven provides an elevated digital space' : 'Stress-free lead management.';
  const opening = project.source.lastIndexOf(project.name === 'Apex' ? '<h1' : project.name === 'Haven' ? '<p ' : '<motion.p', project.source.indexOf(anchor));
  assert.ok(opening >= 0);
  const line = project.source.slice(0, opening).split('\n').length;
  const column = opening - project.source.lastIndexOf('\n', opening);
  const edit = updateStaticJsxText({ filePath: project.file, sourceText: project.source, line, column, value: 'Seed verification', dryRun: true });
  assert.ok(edit.success);
  const locator = { path: project.file, line, column, ...(project.name === 'Apex' ? { elementId: 'target' } : {}) };
  const previewClassName = readHostedClassName(project.source, locator);
  assert.ok(previewClassName);
  return { id: randomUUID(), name: project.name, preview_url: project.previewUrl, source: project.source, preview_text: edit.oldValue, text_value: edit.oldValue,
    target: { ...locator, previewClassName } };
}

export async function startStagingDatabase() {
  const modulePath = process.env.SN_HOSTED_TEST_PGLITE;
  assert.ok(modulePath, 'SN_HOSTED_TEST_PGLITE must point to the installed PGlite entry point');
  const { PGlite } = await import(pathToFileURL(modulePath).href) as { PGlite: new (path: string) => Database };
  const directory = mkdtempSync(join(tmpdir(), 'sn-hosted-editor-db-'));
  let db = new PGlite(directory);
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create table auth.users (id uuid primary key);`);
  await db.exec(readFileSync('supabase/migrations/20261209124000_hosted_editor_staging.sql', 'utf8'));
  const { rows: [grants] } = await db.query<{ anon: boolean; authenticated: boolean; service: boolean }>(`select
    has_function_privilege('anon', 'public.sn_editor_command(uuid,uuid,text,uuid,jsonb,text)', 'execute') as anon,
    has_table_privilege('authenticated', 'public.sn_editor_projects', 'select') as authenticated,
    has_function_privilege('service_role', 'public.sn_editor_command(uuid,uuid,text,uuid,jsonb,text)', 'execute') as service`);
  assert.deepEqual(grants, { anon: false, authenticated: false, service: true });
  const actors = new Map<string, Actor>();
  const testKey: string = randomUUID();
  let rpcTail = Promise.resolve();
  const gateway = createServer(async (req, res) => {
    res.setHeader('content-type', 'application/json');
    const send = (value: unknown, status = 200) => { res.statusCode = status; res.end(JSON.stringify(value)); };
    if (req.url === '/auth/v1/user' && req.method === 'GET') {
      const actor = actors.get(req.headers.authorization?.slice(7) || '');
      if (!actor) return send({ message: 'Unknown fixture session' }, 401);
      return send(actor.user);
    }
    if (req.url !== '/rest/v1/rpc/sn_editor_command' || req.method !== 'POST' || req.headers.apikey !== testKey) return send({}, 404);
    try {
      let body = '';
      for await (const part of req) body += part;
      const input = JSON.parse(body);
      const operation = rpcTail.then(async () => {
        await db.exec('set role service_role');
        try {
          const { rows } = await db.query<{ result: unknown }>('select public.sn_editor_command($1,$2,$3,$4,$5,$6) as result',
            [input.p_actor, input.p_project, input.p_action, input.p_operation ?? null, input.p_request ?? null, input.p_source ?? null]);
          return rows[0].result;
        } finally { await db.exec('reset role'); }
      });
      rpcTail = operation.then(() => {}, () => {});
      send(await operation);
    } catch (error) {
      console.error(error);
      send({ message: 'Staging database fixture failed' }, 500);
    }
  });
  await new Promise<void>(resolve => gateway.listen(0, '127.0.0.1', resolve));
  const address = gateway.address();
  assert.ok(address && typeof address === 'object');
  const url = `http://127.0.0.1:${address.port}`;

  return {
    environment: { NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_ANON_KEY: testKey, SUPABASE_SERVICE_ROLE_KEY: testKey, SLIGHTNUDGE_HOSTED_STAGING: '1' },
    async addActor(): Promise<Actor> {
      const id = randomUUID();
      const expiresAt = Math.floor(Date.now() / 1000) + 3600;
      const claims = Buffer.from(JSON.stringify({ sub: id, exp: expiresAt, role: 'authenticated' })).toString('base64url');
      const token = `eyJhbGciOiJIUzI1NiJ9.${claims}.${Buffer.from(randomUUID()).toString('base64url')}`;
      const actor = { id, token, user: { id, aud: 'authenticated', role: 'authenticated', email: `${id}@example.test`, app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() } };
      actors.set(token, actor);
      await db.query('insert into auth.users values ($1)', [id]);
      return actor;
    },
    async addProject(project: Project, members: Actor[]) {
      const { id, target, preview_text: text } = projectRecord(project);
      await db.query('insert into public.sn_editor_projects (id,name,preview_url,target,source,preview_text,text_value) values ($1,$2,$3,$4,$5,$6,$6)',
        [id, project.name, project.previewUrl, target, project.source, text]);
      for (const member of members) await db.query('insert into public.sn_editor_members values ($1,$2)', [id, member.id]);
      return { ...project, id, text };
    },
    async readProject(id: string) {
      const { rows } = await db.query<{ source: string; revision: string }>('select source, revision from public.sn_editor_projects where id = $1', [id]);
      return rows[0];
    },
    async restart() { await rpcTail; await db.close(); db = new PGlite(directory); },
    async close() {
      await new Promise<void>(resolve => { gateway.close(() => resolve()); gateway.closeIdleConnections(); });
      await rpcTail;
      await db.close();
      assert.equal(dirname(resolve(directory)), resolve(tmpdir()));
      await rm(directory, { recursive: true, force: true });
    },
  };
}

async function retryStagingAuth<T extends { error: AuthError | null }>(run: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const result = await run();
    if (!isAuthRetryableFetchError(result.error) || attempt === 3) return result;
    await delay(500 * 2 ** attempt);
  }
}

async function retryStagingFixtureRequest<T extends { error: unknown; status: number }>(run: () => PromiseLike<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const result = await run();
    if (!result.error || (result.status !== 0 && result.status < 500) || attempt === 3) return result;
    await delay(500 * 2 ** attempt);
  }
}

export function connectLiveStagingDatabase(): Awaited<ReturnType<typeof startStagingDatabase>> {
  const target = process.env.SN_HOSTED_LIVE_TARGET;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const publishable = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  assert.ok(target && url && key && publishable && new URL(url).origin === `https://${target}.supabase.co`, 'Live staging requires an explicit matching Supabase target');
  const client = () => createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  let admin = client();
  const ids = new Set<string>();
  const users = new Set<string>();
  return {
    environment: { NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_ANON_KEY: publishable, SUPABASE_SERVICE_ROLE_KEY: key, SLIGHTNUDGE_HOSTED_STAGING: '1' },
    async addActor() {
      const id = randomUUID();
      const email = `slightnudge-staging-${id}@example.com`;
      const password = randomUUID() + randomUUID();
      const { data, error } = await retryStagingAuth(async () => {
        const created = await admin.auth.admin.createUser({ id, email, password, email_confirm: true, user_metadata: { slightnudge_staging_fixture: true } });
        const { error } = created;
        if (isAuthRetryableFetchError(error)) users.add(id);
        if (!isAuthRetryableFetchError(error) && error?.code !== 'email_exists' && error?.code !== 'user_already_exists') return created;
        // A lost create response can still leave a fixture. Reconcile by its stable ID.
        const existing = await admin.auth.admin.getUserById(id);
        return existing.error?.status === 404 ? created : existing;
      });
      if (error || !data.user) throw new Error(`Could not create a staging test identity (${error?.status ?? 'missing user'})`);
      assert.ok(data.user.id === id && data.user.email === email && data.user.user_metadata.slightnudge_staging_fixture === true, 'Supabase returned an unexpected staging identity');
      users.add(id);
      const account = createClient(url, publishable, { auth: { persistSession: false, autoRefreshToken: false } });
      const signedIn = await retryStagingAuth(() => account.auth.signInWithPassword({ email, password }));
      if (signedIn.error || !signedIn.data.session) throw new Error(`Could not sign in a staging test identity (${signedIn.error?.status ?? 'missing session'})`);
      return { id: data.user.id, token: signedIn.data.session.access_token, user: data.user, session: signedIn.data.session };
    },
    async addProject(project: Project, members: Actor[]) {
      const record = projectRecord(project);
      // Keep the fixture ID even if the write commits and its response is lost.
      ids.add(record.id);
      const { error } = await retryStagingFixtureRequest(() => admin.from('sn_editor_projects')
        .upsert(record, { onConflict: 'id', ignoreDuplicates: true }));
      if (error) throw new Error(`Could not create a staging test project (${error.code || 'transport error'})`);
      const assignments = members.map(actor => ({ actor_id: actor.id, project_id: record.id }));
      const membership = await retryStagingFixtureRequest(() => admin.from('sn_editor_members')
        .upsert(assignments, { onConflict: 'project_id,actor_id', ignoreDuplicates: true }));
      if (membership.error) throw new Error(`Could not scope the staging test project (${membership.error.code})`);
      return { ...project, id: record.id, text: record.preview_text };
    },
    async readProject(id: string) {
      const { data, error } = await retryStagingFixtureRequest(() => admin.from('sn_editor_projects').select('source,revision').eq('id', id).single());
      if (error) throw new Error(`Could not read the staging source (${error.code || 'transport error'})`);
      return data;
    },
    async restart() { admin = client(); },
    async close() {
      const failed: string[] = [];
      if (ids.size) {
        for (const [table, idColumn] of [['sn_editor_receipts', 'project_id'], ['sn_editor_members', 'project_id'], ['sn_editor_projects', 'id']]) {
          const { error } = await retryStagingFixtureRequest(() => admin.from(table).delete().in(idColumn, [...ids]));
          if (error) failed.push(`${table} ${error.code}`);
        }
      }
      for (const user of users) {
        const { error } = await retryStagingAuth(() => admin.auth.admin.deleteUser(user));
        if (error && error.status !== 404) failed.push(`auth fixture ${user} ${error.status}`);
      }
      assert.deepEqual(failed, [], `Could not remove fixtures for ${[...ids].join(', ')}`);
    },
  };
}

const path = (id: string) => `/api/hosted-editor/${id}`;

export async function exerciseHostedStaging(baseURL: string, database: Awaited<ReturnType<typeof startStagingDatabase>>,
  projects: Project[], apiOnly: boolean, renderMode?: RenderMode, restartApplication?: () => Promise<void>) {
  const defaultClients = process.env.SN_HOSTED_LIVE_TARGET ? 6 : 24;
  const participants = Number(process.env.SN_HOSTED_SOAK_CLIENTS ?? defaultClients);
  const soakSeconds = Number(process.env.SN_HOSTED_SOAK_SECONDS ?? 0);
  assert.ok(Number.isInteger(participants) && participants >= 1 && participants <= 24);
  assert.ok(Number.isInteger(soakSeconds) && soakSeconds >= 0 && soakSeconds <= 900);
  let restarting = false;
  const restartServer = restartApplication && (async () => {
    restarting = true;
    try { await restartApplication(); } finally { restarting = false; }
  });
  let soak: ReturnType<typeof startHostedEditorSoak> | undefined;
  const actor = await database.addActor();
  const other = await database.addActor();
  const outsider = await database.addActor();
  // Let all provisioning requests settle before a setup failure starts fixture cleanup.
  const provisioning = await Promise.allSettled(Array.from({ length: participants }, () => database.addActor()));
  const actors = provisioning.map(result => {
    if (result.status === 'rejected') throw result.reason;
    return result.value;
  });
  const seeded: Awaited<ReturnType<typeof database.addProject>>[] = [];
  for (const project of projects) seeded.push(await database.addProject(project, [actor, other, ...actors]));
  const api = await request.newContext({ baseURL, timeout: 60000 });
  const bearer = (actor: Actor) => ({ authorization: `Bearer ${actor.token}`, 'x-editor-actor': actor.id });
  const send = async (run: () => Promise<APIResponse>) => {
    const { response } = await retryStagingFixtureRequest(async () => {
      const response = await run();
      return { response, status: response.status(), error: response.status() === 503 };
    });
    return response;
  };
  const get = (id: string, actor?: Actor) => send(() => api.get(path(id), { headers: actor ? bearer(actor) : undefined }));
  const read = async (id: string, actor: Actor): Promise<HostedEditorState> => {
    const response = await get(id, actor);
    assert.equal(response.status(), 200, await response.text());
    return response.json();
  };
  // Each API retry keeps the same operation ID so a lost response cannot duplicate a write.
  const post = (id: string, actor: Actor, data: HostedEditorCommand) => send(() => api.post(path(id), { headers: bearer(actor), data }));
  const timings: number[] = [];
  const frameGate = process.env.SN_HOSTED_FRAME_GATE === '1';
  const frameFailures: string[] = [];
  const browser = apiOnly ? undefined : await chromium.launch({
    args: renderMode === 'hardware' ? ['--enable-gpu'] : renderMode === 'software' ? ['--disable-gpu'] : [],
  });
  try {
    if (browser && renderMode) {
      const cdp = await browser.newBrowserCDPSession();
      try {
        const { gpu } = await cdp.send('SystemInfo.getInfo');
        console.log('Hosted browser rendering', renderMode, gpu.featureStatus?.gpu_compositing, gpu.auxAttributes?.glRenderer);
        assert.equal(gpu.featureStatus?.gpu_compositing === 'enabled', renderMode === 'hardware');
      } finally {
        await cdp.detach();
      }
    }
    for (const project of seeded) {
      assert.equal((await get(project.id)).status(), 401);
      const unauthorized = await get(project.id, outsider);
      assert.equal(unauthorized.status(), 404, await unauthorized.text());
    }
    const drafts = await Promise.all(actors.map(async (member, index) => {
      const project = seeded[index % seeded.length];
      const current = await read(project.id, member);
      let draftId: string | null = null;
      let wording = current.text;
      for (let i = 1; i <= 4; i++) {
        const operationId = randomUUID();
        const layout = i === 2 ? { kind: 'move' as const, x: 24 + index * 4, y: 12 } : i === 3 ? { kind: 'resize' as const, property: 'maxWidth' as const, width: 420 + index } : undefined;
        if (!layout) wording = `${project.name} client ${index} edit ${i}.`;
        const start = performance.now();
        const response = await post(project.id, member, { action: 'stage', operationId, baseRevision: current.revision, draftId, value: wording, layout });
        assert.equal(response.status(), 200, await response.text());
        timings.push(performance.now() - start);
        draftId = operationId;
      }
      const loaded = await read(project.id, member);
      assert.equal(loaded.draft?.id, draftId);
      assert.equal(loaded.draft?.text, wording);
      assert.equal(loaded.layoutPatch?.inlineLayout?.translate?.after, `${24 + index * 4}px 12px`);
      assert.equal(loaded.layoutPatch?.inlineLayout?.['max-width']?.after, `${420 + index}px`);
      return { project, member, draftId, wording, layoutPatch: loaded.layoutPatch };
    }));
    timings.sort((a, b) => a - b);
    console.log(`Hosted API: ${timings.length} mixed text, move and resize drafts across ${actors.length} concurrent identities, p95 ${Math.round(timings[Math.ceil(timings.length * .95) - 1])} ms`);

    if (restartServer) {
      await restartServer();
      await Promise.all(drafts.map(async ({ project, member, draftId, wording, layoutPatch }) => {
        const loaded = await read(project.id, member);
        assert.equal(loaded.draft?.id, draftId);
        assert.equal(loaded.draft?.text, wording);
        assert.deepEqual(loaded.layoutPatch, layoutPatch);
      }));
      console.log(`Hosted API: ${drafts.length} per-user drafts survived an application server restart`);
    }
    for (const project of seeded) {
      const before = await read(project.id, actor);
      const contenders = await Promise.all([actor, other].map(async participant => {
        const draftId = randomUUID();
        const response = await post(project.id, participant, { action: 'stage', operationId: draftId, baseRevision: before.revision, draftId: null, value: `Draft for ${participant.id}.` });
        assert.equal(response.status(), 200, await response.text());
        return { participant, draftId };
      }));
      const saves = await Promise.all(contenders.map(({ participant, draftId }) => post(project.id, participant, { action: 'save', operationId: randomUUID(), baseRevision: before.revision, draftId })));
      assert.deepEqual(saves.map(response => response.status()).sort(), [200, 409]);
      const winner = contenders[saves.findIndex(response => response.ok())];
      const loser = contenders.find(contender => contender !== winner)!;
      if (project === seeded[0]) await restartServer?.();
      assert.equal((await read(project.id, loser.participant)).draft?.id, loser.draftId);
      const saved = await read(project.id, winner.participant);
      const undo: HostedEditorCommand = { action: 'undo', operationId: randomUUID(), baseRevision: saved.revision };
      const undone = await post(project.id, winner.participant, undo);
      assert.equal(undone.status(), 200, await undone.text());
      assert.deepEqual(await (await post(project.id, winner.participant, undo)).json(), await undone.json());
      assert.equal((await database.readProject(project.id)).source, project.source);
      console.log(`${project.name}: one competing Save accepted, other draft retained, Undo restored exact source`);
    }

    await database.restart();
    for (const project of seeded) assert.equal((await database.readProject(project.id)).source, project.source);
    if (soakSeconds) {
      const recoveryProjects = [];
      for (const project of projects) {
        const fixture = await database.addProject(project, [actor]);
        recoveryProjects.push({ ...fixture, async verifySource(revision: string) {
          assert.deepEqual(await database.readProject(fixture.id), { source: project.source, revision });
        } });
      }
      console.log(`Starting ${soakSeconds}s of sustained editing with ${actors.length} drafting accounts and a concurrent Save/Undo account`);
      soak = startHostedEditorSoak({ baseURL, seconds: soakSeconds, members: actors, projects: seeded,
        recoveryMember: actor, recoveryProjects, restarting: () => restarting });
      // Browser verification can finish after a load-worker failure. Keep the rejection for the final check.
      void soak.done.catch(() => {});
    }
    if (!browser) { await soak?.done; return []; }
    const firstBrowserProject = process.env.SN_HOSTED_BROWSER_FIRST;
    const first = firstBrowserProject ? seeded.find(project => project.name === firstBrowserProject) : seeded[0];
    assert.ok(first, 'The first hosted browser project must be part of the workload');
    const browserProjects = [first, ...seeded.filter(project => project !== first)];
    for (const project of browserProjects) {
      const member = await database.addActor();
      const browserProject = await database.addProject(project, [member]);
      const { target } = await read(browserProject.id, member);
      assert.ok(target, 'The single-element staging fixture must expose its registered target');
      const page = await browser.newPage({ viewport: { width: 1600, height: 950 } });
      const realTraceProject = process.env.SN_HOSTED_REAL_DRAG_TRACE;
      const traceDirectory = !realTraceProject || realTraceProject.split(',').includes(project.name) ? process.env.SN_HOSTED_DRAG_TRACE : undefined;
      const tracer = traceDirectory ? await browser.newBrowserCDPSession() : undefined;
      const replayPointer = frameGate || Boolean(tracer && !realTraceProject);
      const profiler = process.env.SN_HOSTED_DRAG_PROFILE === '1' ? await page.context().newCDPSession(page) : undefined;
      if (profiler) {
        await profiler.send('Performance.enable');
        await profiler.send('Profiler.enable');
        await profiler.send('Profiler.setSamplingInterval', { interval: 250 });
      }
      const browserDiagnostics: string[] = [];
      let previewNavigation = 0;
      page.on('framenavigated', frame => {
        if (frame.parentFrame() !== page.mainFrame()) return;
        previewNavigation++;
        const address = frame.url();
        browserDiagnostics.push(`Preview document changed: ${address ? new URL(address).pathname : '(empty)'}`);
      });
      page.on('pageerror', error => browserDiagnostics.push(error.message));
      page.on('requestfailed', entry => {
        const route = new URL(entry.url()).pathname;
        if (entry.isNavigationRequest() || route === path(browserProject.id)) {
          browserDiagnostics.push(`${entry.method()} ${route}: ${entry.failure()?.errorText}`);
        }
      });
      page.on('response', response => {
        if (new URL(response.url()).pathname === path(browserProject.id) && response.status() >= 500) {
          browserDiagnostics.push(`${response.request().method()} hosted editor: HTTP ${response.status()}`);
        }
      });
      await page.context().route(url => /^https?:$/.test(url.protocol) && url.hostname !== '127.0.0.1', route => route.fulfill({ status: 204 }));
      const session = member.session || { access_token: member.token, token_type: 'bearer', refresh_token: 'fixture', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: member.user };
      const reference = new URL(database.environment.NEXT_PUBLIC_SUPABASE_URL).hostname.split('.')[0];
      await page.addInitScript(({ key, value }) => { localStorage.setItem(key, value); }, { key: `sb-${reference}-auth-token`, value: JSON.stringify(session) });
      try {
        const status = page.getByRole('status', { name: 'Hosted draft status' });
        const preview = page.frameLocator('iframe[title="Actual project"]');
        const selector = target.elementId ? `[id=${JSON.stringify(target.elementId)}]`
          : `[data-source-file=${JSON.stringify(target.path)}][data-source-line="${target.line}"][data-source-column="${target.column}"]`;
        const element = preview.locator(selector);
        const visible = () => page.locator('[data-source-ready="true"]').waitFor({ timeout: 90000 });
        const expectText = async (value: string) => { await element.filter({ hasText: value }).waitFor({ timeout: 45000 }); };
        await page.goto(`${baseURL}/staging/editor/${browserProject.id}`, { waitUntil: 'commit', timeout: 90000 });
        await visible();
        await expectText(project.text);
        await element.click();
        await page.getByRole('button', { name: 'Edit text', exact: true }).click();
        const field = preview.getByRole('textbox', { name: 'Edit selected text' });
        const viewportHeight = await field.evaluate(() => innerHeight);
        await field.press('Control+a');
        const value = `${project.name} hosted reconnect keeps this wording.`;
        await page.keyboard.insertText(value);
        await page.route(`**${path(browserProject.id)}`, route => route.request().method() === 'POST' ? route.abort('connectionreset') : route.continue(), { times: 1 });
        await field.press('Enter');
        await status.filter({ hasText: 'Operation queued' }).waitFor();
        await page.getByRole('alert').filter({ hasText: 'Connection interrupted' }).waitFor();
        assert.equal(await preview.locator('body').evaluate(() => innerHeight), viewportHeight, 'Recovery notices must not resize the live project');
        await page.reload({ waitUntil: 'commit', timeout: 90000 });
        await status.filter({ hasText: 'Draft verified' }).waitFor({ timeout: 90000 });
        await visible();
        await expectText(value);

        const recoverWrite = async (action: 'Save' | 'Undo', message: string, restart = false) => {
          let committed = false;
          await page.route(`**${path(browserProject.id)}`, async route => {
            if (route.request().method() !== 'POST') { await route.continue(); return; }
            const response = await route.fetch({ timeout: 45000 });
            committed = response.ok();
            await route.abort('connectionreset');
          }, { times: 1 });
          await page.getByRole('button', { name: action, exact: true }).click();
          await status.filter({ hasText: 'Operation queued' }).waitFor();
          assert.ok(committed, `The server must commit ${action} before dropping its response`);
          const revision = (await database.readProject(browserProject.id)).revision;
          if (restart) await restartServer?.();
          await page.getByRole('button', { name: 'Reconnect', exact: true }).click();
          await status.filter({ hasText: message }).waitFor();
          assert.equal((await database.readProject(browserProject.id)).revision, revision, `${action} retry created a duplicate revision`);
        };
        await recoverWrite('Save', 'Changes saved', project === first);
        await recoverWrite('Undo', 'Saved revision undone', project === first);
        await expectText(project.text);
        assert.equal((await database.readProject(browserProject.id)).source, project.source);
        console.log(`${project.name}: browser edited, reloaded a queued draft, recovered lost Save and Undo replies, restored exact source`);

        const geometry = (): Promise<ElementBox> => element.evaluate(e => {
          const rect = e.getBoundingClientRect();
          return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
        });
        const settle = async (accept: (box: ElementBox) => boolean, reason: string): Promise<ElementBox> => {
          for (let attempt = 0; attempt < 80; attempt++) {
            const next = await geometry();
            if (accept(next)) return next;
            await new Promise(resolve => setTimeout(resolve, 30));
          }
          assert.fail(`${reason} ${JSON.stringify(await geometry())}`);
        };
        await element.click();
        await preview.locator('[data-sn-desktop-control="move"]').waitFor({ timeout: 12000 }).catch(async error => {
          console.error('Preview geometry', await geometry(), await page.locator('iframe[title="Actual project"]').boundingBox());
          throw error;
        });
        const original = await geometry();
        const dragAttempt = async (control: string, dx: number, dy: number, moved: (box: ElementBox) => boolean) => {
          const handle = preview.locator(`[data-sn-desktop-control="${control}"]`);
          await handle.waitFor();
          const rect = await handle.boundingBox();
          assert.ok(rect);
          const handleFace = handle.locator(control === 'move' ? '.face' : '.dot');
          const handleOffset = async () => {
            const [targetBox, faceBox] = await Promise.all([element.boundingBox(), handleFace.boundingBox()]);
            assert.ok(targetBox && faceBox, `${control} must stay visible during the drag`);
            return {
              x: faceBox.x + faceBox.width / 2 - (targetBox.x + targetBox.width * (control === 'move' ? .5 : control === 'e' ? 1 : 0)),
              y: faceBox.y + faceBox.height / 2 - (targetBox.y + (control === 'move' ? 0 : targetBox.height / 2)),
            };
          };
          let stageRequests = 0;
          let release = false;
          const startingNavigation = previewNavigation;
          const watch = (entry: import('playwright').Request) => {
            if (entry.method() === 'POST' && new URL(entry.url()).pathname === path(browserProject.id) && !release) stageRequests++;
          };
          page.on('request', watch);
          try {
            const frame = await (await page.locator('iframe[title="Actual project"]').elementHandle())?.contentFrame();
            assert.ok(frame);
            const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2;
            await page.mouse.move(x, y);
            const layerSession = tracer && process.env.SN_HOSTED_DRAG_LAYERS === '1' && (control !== 'move' || realTraceProject)
              ? await page.context().newCDPSession(page) : undefined;
            const layers = new Map<string, Record<string, unknown>>();
            if (layerSession) {
              layerSession.on('LayerTree.layerTreeDidChange', event => {
                for (const layer of event.layers ?? []) layers.set(layer.layerId, { ...layer });
              });
              await layerSession.send('LayerTree.enable');
            }
            if (tracer) {
              await tracer.send('Tracing.start', {
                transferMode: 'ReturnAsStream',
                categories: 'devtools.timeline,disabled-by-default-devtools.timeline.frame,blink.user_timing,cc,viz,benchmark' +
                  (layerSession ? ',disabled-by-default-devtools.timeline.invalidationTracking' : ''),
              });
            }
            const idleFrames: number[] = await frame.evaluate(`new Promise(resolve => {
              const times = [];
              requestAnimationFrame(function record(time) {
                if (${Boolean(tracer)}) performance.mark('slightnudge-idle-frame', { startTime: time });
                times.push(time);
                if (times.length < ${frameGate ? 401 : 201}) requestAnimationFrame(record);
                else resolve(times.slice(1).map((value, i) => value - times[i]));
              });
            })`);
            const gripBefore = await handleOffset();
            if (tracer) {
              await frame.evaluate(() => performance.mark('slightnudge-drag-start'));
              await element.evaluate(node => {
                const size = new ResizeObserver(([entry]) => performance.mark('slightnudge-target-size', {
                  detail: { width: entry.contentRect.width, height: entry.contentRect.height },
                }));
                const effects = new MutationObserver(records => {
                  for (const { target } of records) {
                    const node = target as Element;
                    performance.mark('slightnudge-effect-change', {
                      detail: { tag: node.tagName, effect: node.getAttribute('data-sn-preview-backdrop-budget') },
                    });
                  }
                });
                size.observe(node);
                effects.observe(document.body, { subtree: true, attributeFilter: ['data-sn-preview-backdrop-budget'] });
                window.addEventListener('pointerup', () => { size.disconnect(); effects.disconnect(); }, { once: true, capture: true });
              });
            }
            const before = await profiler?.send('Performance.getMetrics');
            await profiler?.send('Profiler.start');
            if (replayPointer) {
              await frame.evaluate(() => {
                window.addEventListener('pointerdown', press => {
                  Object.assign(window, { __stagingHeldPointer: {
                    pointerId: press.pointerId, pointerType: press.pointerType, clientX: press.clientX, clientY: press.clientY,
                  } });
                }, { capture: true, once: true });
              });
            }
            const gestureName = `${project.name} ${control === 'move' ? 'Move' : 'Resize'}`;
            const loadBefore = soak?.checkpoint(`${gestureName} pointer down`);
            await page.mouse.down();
            const segments = [[0, 1, 48]];
            for (let repeat = 0; repeat < (replayPointer ? 7 : 3); repeat++) segments.push([1, .5, 24], [.5, 1, 24]);
            const pathProgress = segments
              .flatMap(([start, end, steps]) => Array.from({ length: steps }, (_value, step) => start + (end - start) * (step + 1) / steps));
            let intervals: number[];
            if (replayPointer) {
              // Exercise the real captured gesture while keeping test-driver round trips
              // outside the rendering benchmark.
              intervals = await frame.evaluate(`(({ dx, dy, pathProgress }) => new Promise((resolve, reject) => {
                const pointer = window.__stagingHeldPointer;
                if (!pointer || pointer.clientX === undefined || pointer.clientY === undefined) {
                  reject(new Error('The preview did not receive the real pointer press'));
                  return;
                }
                const x = pointer.clientX, y = pointer.clientY;
                const times = [];
                let step = 0;
                requestAnimationFrame(function replay(time) {
                  if (${Boolean(tracer)}) performance.mark('slightnudge-active-frame', { startTime: time });
                  times.push(time);
                  if (step === pathProgress.length) {
                    resolve(times.slice(1).map((value, index) => value - times[index]));
                    return;
                  }
                  const progress = pathProgress[step++];
                  window.dispatchEvent(new PointerEvent('pointermove', { ...pointer, buttons: 1,
                    clientX: x + dx * progress, clientY: y + dy * progress }));
                  requestAnimationFrame(replay);
                });
              }))(${JSON.stringify({ dx, dy, pathProgress })})`) as number[];
              await page.mouse.move(x + dx, y + dy);
            } else {
              await frame.evaluate(`(() => {
                const sample = window.__stagingGestureFrames = { times: [], recording: true };
                requestAnimationFrame(function record(time) {
                  if (!sample.recording) return;
                  if (${Boolean(tracer)}) performance.mark('slightnudge-active-frame', { startTime: time });
                  sample.times.push(time);
                  requestAnimationFrame(record);
                });
              })()`);
              for (const progress of pathProgress) await page.mouse.move(x + dx * progress, y + dy * progress);
              intervals = await frame.evaluate(`(() => {
                const sample = window.__stagingGestureFrames;
                sample.recording = false;
                return sample.times.slice(1).map((time, i) => time - sample.times[i]);
              })()`);
            }
            const painted = await settle(moved, `${control} must paint the actual element before release`);
            const gripDuring = await handleOffset();
            assert.ok(Math.abs(gripBefore.x - gripDuring.x) < 2 && Math.abs(gripBefore.y - gripDuring.y) < 2,
              `${project.name} ${control} detached from the element during the drag`);
            if (tracer && traceDirectory) {
              await element.evaluate(node => {
                const selection = document.querySelector('[data-sn-desktop-canvas]')?.shadowRoot?.querySelector('.selectionChrome');
                performance.mark('slightnudge-drag-layers', { detail: {
                  element: getComputedStyle(node).willChange,
                  controls: selection ? getComputedStyle(selection).willChange : null,
                } });
              });
              await frame.evaluate(() => performance.mark('slightnudge-drag-end'));
              const completed = new Promise<string>((resolve, reject) => tracer.once('Tracing.tracingComplete', ({ stream }) => {
                if (stream) resolve(stream); else reject(new Error('Missing Chromium trace stream'));
              }));
              await tracer.send('Tracing.end');
              const stream = await completed;
              const chunks: Buffer[] = [];
              try {
                for (;;) {
                  const { data, base64Encoded, eof } = await tracer.send('IO.read', { handle: stream });
                  chunks.push(Buffer.from(data, base64Encoded ? 'base64' : 'utf8'));
                  if (eof) break;
                }
              } finally {
                await tracer.send('IO.close', { handle: stream });
              }
              mkdirSync(traceDirectory, { recursive: true });
              writeFileSync(join(traceDirectory, `${project.name}-${control}.json`), Buffer.concat(chunks));
              if (layerSession) {
                for (const layer of layers.values()) {
                  if (typeof layer.backendNodeId !== 'number') continue;
                  const value = await layerSession.send('DOM.describeNode', { backendNodeId: layer.backendNodeId }).catch(() => undefined);
                  if (value) layer.node = { name: value.node.nodeName, attributes: value.node.attributes };
                }
                writeFileSync(join(traceDirectory, `${project.name}-${control}-layers.json`), JSON.stringify([...layers.values()]));
                await layerSession.detach();
              }
            }
            if (profiler && before) {
              const after = await profiler.send('Performance.getMetrics');
              const { profile } = await profiler.send('Profiler.stop');
              const metric = (name: string) => ((after.metrics.find(item => item.name === name)?.value || 0) - (before.metrics.find(item => item.name === name)?.value || 0));
              const previous = new Map<number, number>();
              for (const node of profile.nodes) for (const child of node.children || []) previous.set(child, node.id);
              const names = new Map(profile.nodes.map(node => [node.id, node.callFrame.functionName]));
              const totals = new Map<string, number>();
              for (const [index, sample] of (profile.samples || []).entries()) {
                const namesInStack = new Set<string>();
                for (let node: number | undefined = sample; node !== undefined; node = previous.get(node)) {
                  const name = names.get(node);
                  if (name && !name.startsWith('(')) namesInStack.add(name);
                }
                for (const name of namesInStack) totals.set(name, (totals.get(name) || 0) + (profile.timeDeltas?.[index] || 0) / 1000);
              }
              console.log(`${project.name} ${control} profile`, {
                layouts: metric('LayoutCount'), styleRecalculations: metric('RecalcStyleCount'),
                layoutMs: Math.round(metric('LayoutDuration') * 1000), styleMs: Math.round(metric('RecalcStyleDuration') * 1000),
                inclusiveJsMs: [...totals].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([name, total]) => [name, Math.round(total)]),
              });
            }
            assert.equal(stageRequests, 0, 'Drag frames must not make Supabase requests');
            assert.ok(intervals.length >= (frameGate ? 384 : 160), `Too few preview frame samples for ${project.name} ${control}`);
            const refreshPeriod = percentile([...idleFrames].sort((a, b) => a - b), .2);
            const idle = summarizeDragFrames(idleFrames, refreshPeriod);
            const drag = summarizeDragFrames(intervals, refreshPeriod);
            const stats = (sample: typeof drag) =>
              `p95 ${sample.p95.toFixed(1)} ms, p99 ${sample.p99.toFixed(1)} ms, max ${sample.max.toFixed(1)} ms, ${(sample.missedRate * 100).toFixed(1)}% missed`;
            const measurement = `${project.name} ${control}: ${intervals.length} preview frames, ${stats(drag)} (idle ${stats(idle)})`;
            const simplifiedBackdrops = await frame.locator('[data-sn-preview-backdrop-budget]').count();
            console.log(`${measurement}, ${simplifiedBackdrops} simplified effects, zero draft traffic while dragging`);
            if (frameGate && (drag.p95 > idle.p95 + 2 || drag.p99 > Math.max(idle.p99, 2 * refreshPeriod) + 2 ||
              drag.missedRate > idle.missedRate + .05)) frameFailures.push(`${renderMode} ${measurement}`);
            await page.route(`**${path(browserProject.id)}`, route => route.request().method() === 'POST' ? route.abort('connectionreset') : route.continue(), { times: 1 });
            release = true;
            await page.mouse.up();
            if (loadBefore && soak) {
              const loadAfter = soak.checkpoint(`${gestureName} pointer up`);
              console.log(`${gestureName} under sustained load: ${loadBefore.seconds}s to ${loadAfter.seconds}s, ${loadAfter.drafts - loadBefore.drafts} concurrent drafts completed`);
            }
            await status.filter({ hasText: 'Operation queued' }).waitFor();
            assert.equal(await frame.locator('[data-sn-preview-backdrop-budget]').count(), 0, 'Release must restore all backdrop effects');
            const retained = await geometry();
            assert.ok(Math.abs(retained.x - painted.x) < 2 && Math.abs(retained.width - painted.width) < 2, 'The release must keep the preview in place while disconnected');
            if (control === 'move') {
              let continueStage: () => void = () => {};
              const heldStage = new Promise<void>(resolve => { continueStage = resolve; });
              let stageContinued: (() => Promise<void>) | undefined;
              let stageContinueError: unknown;
              const matcher = `**${path(browserProject.id)}`;
              const holdStage = async (route: Route) => {
                if (route.request().method() !== 'POST') { await route.continue(); return; }
                const released = heldStage.then(() => route.continue()).catch(error => { stageContinueError = error; });
                stageContinued = () => released;
                await released;
              };
              await page.route(matcher, holdStage);
              try {
                await Promise.all([
                  page.waitForRequest(req => req.method() === 'POST' && new URL(req.url()).pathname === path(browserProject.id)),
                  page.getByRole('button', { name: 'Reconnect', exact: true }).click(),
                ]);
                await delay(200);
                const duringRetry = await geometry();
                assert.ok(Math.abs(duringRetry.x - painted.x) < 2 && Math.abs(duringRetry.y - painted.y) < 2, 'Reconnecting in place must keep the moved preview visible until the draft is accepted');
              } finally {
                continueStage();
                await stageContinued?.();
                await page.unroute(matcher, holdStage);
                if (stageContinueError) throw stageContinueError;
              }
              const verified = status.filter({ hasText: 'Draft verified' });
              const interrupted = page.getByRole('alert').filter({ hasText: /Connection interrupted|Could not verify your session|could not reach staging/i });
              for (let retry = 0; retry < 2; retry++) {
                await verified.or(interrupted).first().waitFor();
                if (await verified.isVisible()) break;
                await page.getByRole('button', { name: 'Reconnect', exact: true }).click();
              }
              await verified.waitFor();
            }
            let lostReloadReads = 0;
            const reloadFaults = renderMode === 'hardware' ? 2 : 1;
            if (control !== 'move') {
              await page.route(`**${path(browserProject.id)}`, route => {
                if (route.request().method() !== 'GET') return route.continue();
                lostReloadReads++;
                return route.abort('connectionreset');
              }, { times: reloadFaults });
            }
            await page.reload({ waitUntil: 'commit', timeout: 90000 });
            const reloadedDraft = status.filter({ hasText: 'Draft verified' });
            const transientReloadError = page.getByRole('alert').filter({ hasText: /Connection interrupted|Could not verify your session|could not reach staging/i });
            for (let retry = 0; retry < 3; retry++) {
              await reloadedDraft.or(transientReloadError).first().waitFor({ timeout: 90000 });
              if (await reloadedDraft.isVisible()) break;
              await page.getByRole('button', { name: 'Reconnect', exact: true }).click();
            }
            await reloadedDraft.waitFor({ timeout: 90000 });
            if (control !== 'move') assert.equal(lostReloadReads, reloadFaults, 'Exercise recovery from lost reads during resize reload');
            await visible();
            const restored = await settle(box => Math.abs(box.x - painted.x) < 2 && Math.abs(box.y - painted.y) < 2 && Math.abs(box.width - painted.width) < 2,
              'The recovered draft must match the geometry at release');
            if (soak) {
              const recovered = soak.checkpoint(`${gestureName} reconnect`);
              console.log(`${gestureName} draft recovered at ${recovered.seconds}s under sustained load`);
            }
            return restored;
          } catch (error) {
            if (!release && !stageRequests && startingNavigation !== previewNavigation && !tracer && !profiler && !frameGate) return null;
            throw error;
          } finally { page.off('request', watch); }
        };
        const runDrag = async (control: string, dx: number, dy: number, moved: (box: ElementBox) => boolean): Promise<ElementBox> => {
          const before = await geometry();
          const result = await dragAttempt(control, dx, dy, moved);
          if (result) return result;
          await page.mouse.up();
          await visible();
          await settle(
            box => Math.abs(box.x - before.x) < 2 && Math.abs(box.y - before.y) < 2 &&
              Math.abs(box.width - before.width) < 2 && Math.abs(box.height - before.height) < 2,
            'A preview reconnect during an unreleased drag must preserve the previous draft geometry',
          );
          console.log(`${project.name} ${control}: preview reconnected before release, verified the previous draft and retried the drag`);
          await element.click();
          const retried = await dragAttempt(control, dx, dy, moved);
          assert.ok(retried, `${project.name} preview reconnected twice before the drag could finish`);
          return retried;
        };
        const moved = await runDrag('move', 52, 20, box => box.x > original.x + 25);
        await element.click();
        const left = preview.locator('[data-sn-desktop-control="w"]');
        const right = preview.locator('[data-sn-desktop-control="e"]');
        await right.or(left).first().waitFor();
        const edge = await right.isVisible() ? 'e' : 'w';
        const resized = await runDrag(edge, edge === 'e' ? -64 : 64, 0, box => box.width < moved.width - 15);
        assert.ok(resized.width < original.width - 15);
        await recoverWrite('Save', 'Changes saved', true);
        const savedSource = (await database.readProject(browserProject.id)).source;
        const savedClasses = readHostedClassName(savedSource, target) || '';
        assert.match(savedClasses, /translate-x-\[-?\d+px\]/);
        assert.match(savedClasses, /(?:max-w|w|basis)-\[\d+(?:\.\d+)?px\]/);
        await settle(box => Math.abs(box.x - resized.x) < 2 && Math.abs(box.y - resized.y) < 2 && Math.abs(box.width - resized.width) < 2, 'Save must retain the resized and moved geometry');
        await recoverWrite('Undo', 'Saved revision undone', true);
        await settle(box => Math.abs(box.x - original.x) < 2 && Math.abs(box.y - original.y) < 2 && Math.abs(box.width - original.width) < 2, 'Undo must restore the original geometry');
        assert.equal((await database.readProject(browserProject.id)).source, project.source);
        console.log(`${project.name}: browser move and resize each survived reconnect, Save and Undo recovered lost replies after app restarts, exact source and geometry restored`);
      } catch (error) {
        console.error(project.name, await page.locator('[role="status"], [role="alert"]').allTextContents(), browserDiagnostics);
        throw error;
      } finally { await page.close(); }
    }
    await soak?.done;
    return frameFailures;
  } finally {
    soak?.stop();
    await soak?.done.catch(() => {});
    await browser?.close();
    await api.dispose();
  }
}
