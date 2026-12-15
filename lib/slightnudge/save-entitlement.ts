import { NextResponse } from 'next/server';
import { refreshLocalSession } from './auth-store';
import { isPaidEditorPlan } from './billing';
import { corsHeaders } from './cors';

export async function requireSaveEntitlement(request: Request) {
  if (process.env.NODE_ENV !== 'production' && process.env.SLIGHTNUDGE_TEST === '1') return;
  const headers = { ...corsHeaders(request), 'Cache-Control': 'no-store' };
  const deny = (status: number, code: string, error: string) =>
    NextResponse.json({ success: false, code, error }, { status, headers });
  try {
    const session = await refreshLocalSession();
    if (!session) return deny(401, 'EDITOR_SIGN_IN_REQUIRED', 'Open Account to sign in before saving to source.');
    if (!isPaidEditorPlan(session.plan) || session.status !== 'active') {
      return deny(402, 'EDITOR_PLAN_REQUIRED', 'Saving to source requires an active plan. Open Account to choose one.');
    }
  } catch {
    return deny(503, 'EDITOR_BILLING_UNAVAILABLE', 'Could not verify your plan. Check your connection and retry Save.');
  }
}
