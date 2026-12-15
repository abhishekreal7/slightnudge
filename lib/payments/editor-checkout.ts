import { getDodoClient } from './dodo';
import { editorProductId, slightNudgeOrigin, type PaidEditorPlan } from '../slightnudge/billing';
import type { CliIdentity } from '../slightnudge/cli-token';

export async function createEditorCheckout(account: CliIdentity, plan: PaidEditorPlan) {
  const dodo = getDodoClient();
  const productId = editorProductId(plan);
  if (!dodo || !productId) throw new Error('Checkout is unavailable.');

  const session = await dodo.checkoutSessions.create({
    product_cart: [{ product_id: productId, quantity: 1 }],
    customer: { email: account.email, name: account.email },
    metadata: { supabaseUserId: account.userId, email: account.email, editorPlan: plan },
    return_url: slightNudgeOrigin + '/pricing?checkout=complete',
  });
  if (!session.checkout_url || new URL(session.checkout_url).protocol !== 'https:') {
    throw new Error('Checkout did not return a payment link.');
  }
  return session.checkout_url;
}
