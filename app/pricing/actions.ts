'use server';

import { redirect } from 'next/navigation';
import { createEditorCheckout } from '@/lib/payments/editor-checkout';
import { blocksEditorPurchase, isPaidEditorPlan } from '@/lib/slightnudge/billing';
import {
  inspectAuthenticatedSupabaseSession,
  loginRedirectPath,
  supabaseAccountIsConfigured,
} from '@/lib/slightnudge/supabase-account';

export async function startPricingCheckout(plan: string): Promise<string> {
  if (!isPaidEditorPlan(plan)) return 'Choose a valid plan.';
  if (!supabaseAccountIsConfigured()) return 'Checkout is temporarily unavailable.';

  const session = await inspectAuthenticatedSupabaseSession().catch(() => null);
  if (!session) return 'Could not check your sign-in. Please try again.';
  if (session.state === 'unauthenticated') redirect(loginRedirectPath('/pricing'));
  if (session.state === 'unverified') return 'A verified email account is required to check out.';

  let checkoutUrl: string;
  try {
    if (blocksEditorPurchase(session.account, plan)) return 'Your current plan already includes this access. Refresh to see your active plan.';
    checkoutUrl = await createEditorCheckout(session.account, plan);
  } catch {
    return 'Could not start checkout. Please try again.';
  }
  redirect(checkoutUrl);
}
