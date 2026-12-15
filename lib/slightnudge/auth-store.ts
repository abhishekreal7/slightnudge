import { randomUUID } from 'node:crypto';
import { closeSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { isPaidEditorPlan, slightNudgeOrigin, type BillingState } from './billing';

export interface LocalEditorSession extends BillingState {
  token: string;
  email: string;
  lastVerifiedAt: string;
}

function sessionPath() {
  return join(homedir(), '.slightnudge', 'session.json');
}

function isBillingStatus(data: unknown): data is BillingState & { email: string } {
  if (!data || typeof data !== 'object') return false;
  const value = data as Partial<LocalEditorSession>;
  return typeof value.email === 'string' && value.email.length > 0 &&
    (value.plan === 'free' || isPaidEditorPlan(value.plan)) &&
    (value.status === 'active' || value.status === 'inactive');
}

function isToken(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 4096 && /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value);
}

export function readLocalSession(): LocalEditorSession | undefined {
  try {
    const session = JSON.parse(readFileSync(sessionPath(), 'utf8')) as Partial<LocalEditorSession> | null;
    const { token, lastVerifiedAt } = session ?? {};
    if (isToken(token) && typeof lastVerifiedAt === 'string' &&
      Number.isFinite(Date.parse(lastVerifiedAt)) && isBillingStatus(session)) {
      return { token, email: session.email, plan: session.plan, status: session.status, lastVerifiedAt };
    }
  } catch (error) {
    if (!(error instanceof SyntaxError) && (error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
}

function writeLocalSession(session: LocalEditorSession) {
  const file = sessionPath();
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const temporary = join(dirname(file), '.session-' + randomUUID() + '.tmp');
  const fd = openSync(temporary, 'wx', 0o600);
  try {
    try {
      writeFileSync(fd, JSON.stringify(session) + '\n', 'utf8');
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    renameSync(temporary, file);
  } finally {
    rmSync(temporary, { force: true });
  }
}

export function clearLocalSession() {
  rmSync(sessionPath(), { force: true });
}

export async function verifyHostedSession(token: string): Promise<LocalEditorSession | undefined> {
  if (!isToken(token)) return;
  const response = await fetch(new URL('/api/auth/cli-status', slightNudgeOrigin), {
    headers: { Authorization: 'Bearer ' + token },
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(5000),
  });
  if (response.status === 401) return;
  if (!response.ok) throw new Error('Hosted account verification is unavailable.');
  const data = await response.json();
  if (data?.valid !== true || !isBillingStatus(data)) throw new Error('Invalid account verification response.');
  return { token, email: data.email, plan: data.plan, status: data.status, lastVerifiedAt: new Date().toISOString() };
}

export async function connectLocalSession(token: string) {
  const session = await verifyHostedSession(token);
  if (!session) return false;
  writeLocalSession(session);
  return true;
}

export async function refreshLocalSession() {
  const cached = readLocalSession();
  if (!cached) return;
  const current = await verifyHostedSession(cached.token);
  // A refresh started by a Save must not restore a session removed or replaced while it was in flight.
  if (readLocalSession()?.token !== cached.token) return;
  if (current) writeLocalSession(current);
  else clearLocalSession();
  return current;
}
