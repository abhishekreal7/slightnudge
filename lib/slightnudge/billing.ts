export const slightNudgeOrigin = 'https://slightnudge.com';

export type EditorPlan = 'free' | 'monthly' | 'lifetime';
export type PaidEditorPlan = Exclude<EditorPlan, 'free'>;
export interface BillingState {
  plan: EditorPlan;
  status: 'active' | 'inactive';
}

export function isPaidEditorPlan(plan: unknown): plan is PaidEditorPlan {
  return plan === 'monthly' || plan === 'lifetime';
}

export function blocksEditorPurchase(account: BillingState, plan: PaidEditorPlan) {
  return account.status === 'active' && (account.plan === plan || account.plan === 'lifetime');
}

export function billingState(metadata: Readonly<Record<string, unknown>>): BillingState {
  return isPaidEditorPlan(metadata.plan)
    ? { plan: metadata.plan, status: metadata.status === 'active' ? 'active' : 'inactive' }
    : { plan: 'free', status: 'inactive' };
}

export function editorProductId(plan: PaidEditorPlan) {
  return plan === 'monthly' ? process.env.DODO_PRODUCT_ID_MONTHLY : process.env.DODO_PRODUCT_ID_LIFETIME;
}

export function isEditorBillingDenial(code: unknown) {
  return code === 'EDITOR_SIGN_IN_REQUIRED' || code === 'EDITOR_PLAN_REQUIRED' || code === 'EDITOR_BILLING_UNAVAILABLE';
}
