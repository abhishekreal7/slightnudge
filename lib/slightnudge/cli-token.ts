import { createHmac, timingSafeEqual } from 'node:crypto';
import { billingState, type BillingState } from './billing';

const lifetimeSeconds = 30 * 24 * 60 * 60;
const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
const audience = 'slightnudge-local-editor';

export interface CliIdentity extends BillingState {
  userId: string;
  email: string;
}

function signingKey() {
  const secret = process.env.SLIGHTNUDGE_TOKEN_SECRET;
  if (!secret || Buffer.byteLength(secret) < 32) throw new Error('CLI token signing is not configured.');
  return secret;
}

function sign(message: string, secret: string) {
  return createHmac('sha256', secret).update(message).digest('base64url');
}

export function issueCliToken(identity: CliIdentity, now = Math.floor(Date.now() / 1000)) {
  const payload = Buffer.from(JSON.stringify({ ...identity, aud: audience, iat: now, exp: now + lifetimeSeconds })).toString('base64url');
  const message = header + '.' + payload;
  return message + '.' + sign(message, signingKey());
}

export function verifyCliToken(token: string, now = Math.floor(Date.now() / 1000)): CliIdentity | undefined {
  if (token.length > 4096) return;
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== header || !parts.every(part => /^[A-Za-z0-9_-]+$/.test(part))) return;
  const expected = Buffer.from(sign(parts[0] + '.' + parts[1], signingKey()));
  const signature = Buffer.from(parts[2]);
  if (signature.length !== expected.length || !timingSafeEqual(signature, expected)) return;
  try {
    const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    if (claims?.aud !== audience || typeof claims.userId !== 'string' || !claims.userId ||
      typeof claims.email !== 'string' || !claims.email ||
      !Number.isSafeInteger(claims.iat) || claims.iat > now + 60 ||
      claims.exp !== claims.iat + lifetimeSeconds || claims.exp <= now) return;
    return { userId: claims.userId, email: claims.email, ...billingState(claims) };
  } catch {
    return;
  }
}
