import { notFound, redirect } from 'next/navigation';
import { createEditorCheckout } from '@/lib/payments/editor-checkout';
import { getDodoClient } from '@/lib/payments/dodo';
import {
  inspectAuthenticatedSupabaseSession,
  loginRedirectPath,
  supabaseAccountIsConfigured,
} from '@/lib/slightnudge/supabase-account';
import { blocksEditorPurchase, editorProductId, isPaidEditorPlan } from '@/lib/slightnudge/billing';

export const metadata = { title: 'SlightNudge checkout', robots: { index: false, follow: false } };

export default async function EditorCheckoutPage({ params }: { params: Promise<{ plan: string }> }) {
  const { plan } = await params;
  if (!isPaidEditorPlan(plan)) notFound();
  if (!supabaseAccountIsConfigured() || !editorProductId(plan) || !getDodoClient()) {
    return <main className="sn-marketing-container py-16"><h1>Checkout is unavailable</h1><p>Billing has not been configured for this plan.</p></main>;
  }
  const session = await inspectAuthenticatedSupabaseSession();
  if (session.state === 'unauthenticated') redirect(loginRedirectPath('/billing/checkout/' + plan));
  if (session.state === 'unverified') {
    return <main className="sn-marketing-container py-16"><h1>Verify your email</h1><p>Verify your email address before checkout.</p></main>;
  }
  const account = session.account;
  if (blocksEditorPurchase(account, plan)) {
    return <main className="sn-marketing-container py-16"><h1>Your plan is active</h1><p>Return to your local editor to save to source.</p></main>;
  }

  async function checkout() {
    'use server';
    const currentSession = await inspectAuthenticatedSupabaseSession();
    if (currentSession.state !== 'authenticated' || currentSession.account.userId !== account.userId || !isPaidEditorPlan(plan)) {
      throw new Error('Sign in again to start checkout.');
    }
    const current = currentSession.account;
    if (blocksEditorPurchase(current, plan)) redirect('/pricing');
    redirect(await createEditorCheckout(current, plan));
  }

  return <main className="sn-marketing-container py-16">
    <h1 className="text-3xl font-semibold">{plan === 'monthly' ? 'Monthly · $15/month' : 'Lifetime · $79 once'}</h1>
    <p className="my-4">Purchase for <strong>{account.email}</strong>.</p>
    <form action={checkout}><button type="submit" className="sn-marketing-button sn-marketing-button-primary">Continue to Dodo Payments</button></form>
  </main>;
}
