import { readLocalSession } from './auth-store';
import { slightNudgeOrigin } from './billing';

export class CloudBrainError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function cloudBrainOrigin(): string {
  const configured = process.env.SLIGHTNUDGE_CLOUD_ORIGIN?.trim();
  if (!configured) return slightNudgeOrigin;
  let parsed: URL;
  try {
    parsed = new URL(configured);
  } catch {
    throw new Error('SLIGHTNUDGE_CLOUD_ORIGIN must be a valid URL.');
  }
  const isLoopback = ['127.0.0.1', 'localhost', '[::1]'].includes(parsed.hostname.toLowerCase());
  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && isLoopback)) {
    throw new Error('SLIGHTNUDGE_CLOUD_ORIGIN must use HTTPS (or HTTP loopback during development).');
  }
  return parsed.origin;
}

export function isCloudTransformEnabled(): boolean {
  return process.env.NODE_ENV !== 'production' && process.env.SLIGHTNUDGE_CLOUD_TRANSFORM === '1';
}

function resolveBearerToken(explicitToken?: string): string {
  const token = explicitToken || readLocalSession()?.token;
  if (!token) {
    throw new CloudBrainError(401, 'Open Account to sign in before running cloud edits.', 'EDITOR_SIGN_IN_REQUIRED');
  }
  return token;
}

async function callCloudEndpoint<T>(
  endpoint: '/api/cloud/inspect' | '/api/cloud/transform',
  payload: Record<string, unknown>,
  options?: { origin?: string; token?: string }
): Promise<T> {
  const origin = options?.origin || cloudBrainOrigin();
  const token = resolveBearerToken(options?.token);

  const response = await fetch(new URL(endpoint, origin), {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
    cache: 'no-store',
    signal: AbortSignal.timeout(15_000),
  });

  const data = (await response.json().catch(() => null)) as
    | { error?: string; code?: string }
    | null;

  if (!response.ok || !data) {
    throw new CloudBrainError(
      response.status || 502,
      data?.error || 'Could not reach the SlightNudge cloud engine.',
      data?.code
    );
  }

  return data as T;
}

export async function cloudInspectSource(
  payload: {
    logicalPath: string;
    sourceText: string;
    line?: number;
    column?: number;
    elementId?: string;
    tagName?: string;
    className?: string;
    rect?: unknown;
    clickedRect?: unknown;
  },
  options?: { origin?: string; token?: string }
) {
  return callCloudEndpoint<Record<string, unknown> & { found: boolean; safeToEdit: boolean }>(
    '/api/cloud/inspect',
    payload,
    options
  );
}

export async function cloudTransformSource(
  payload: Record<string, unknown> & {
    kind: string;
    logicalPath: string;
    sourceText: string;
    expectedRevision?: string;
  },
  options?: { origin?: string; token?: string }
) {
  return callCloudEndpoint<{
    success: true;
    logicalPath: string;
    plan: string;
    revision: string;
    updatedSource: string;
    line?: number;
    oldToken?: string;
    newToken?: string;
    oldClassName?: string;
    newClassName?: string;
    oldValue?: string;
    newValue?: string;
    presetName?: string;
  }>('/api/cloud/transform', payload, options);
}
