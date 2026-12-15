import { z } from 'zod';
import { getSupabaseAdmin } from '../db/client';
import { billingState, editorProductId } from '../slightnudge/billing';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const signedEvent = z.object({
  type: z.string(),
  timestamp: z.string().optional(),
  data: z.object({
    customer: z.object({ email: z.email().optional() }).optional(),
    metadata: z.record(z.string(), z.unknown()).optional(),
    product_cart: z.array(z.object({ product_id: z.string() })).nullish(),
    product_id: z.string().optional(),
    subscription_id: z.string().nullish(),
    subscription_ids: z.array(z.string()).optional(),
    is_multi_subscription: z.boolean().optional(),
  }),
});

export function editorBillingEvent(event: unknown) {
  const parsed = signedEvent.safeParse(event);
  if (!parsed.success) return;
  const { type, timestamp, data } = parsed.data;
  const lifetime = editorProductId('lifetime');
  const monthly = editorProductId('monthly');
  const account = { userId: data.metadata?.supabaseUserId, email: data.customer?.email };
  if (type === 'payment.succeeded') {
    // Subscription payments follow subscription lifecycle events. They never grant Lifetime.
    if (data.subscription_id || data.is_multi_subscription || data.subscription_ids?.length) return null;
    if (lifetime && data.product_cart?.some(item => item.product_id === lifetime)) {
      return { ...account, plan: 'lifetime' as const, status: 'active' as const };
    }
    if (account.userId !== undefined && data.metadata?.editorPlan === 'lifetime') {
      throw new Error('The lifetime payment does not match the configured product.');
    }
    if (account.userId !== undefined || (monthly && data.product_cart?.some(item => item.product_id === monthly))) return null;
  }
  if (!monthly || data.product_id !== monthly ||
    !['subscription.active', 'subscription.cancelled', 'subscription.expired'].includes(type)) return;
  const eventTime = Date.parse(timestamp || '');
  if (!data.subscription_id || !Number.isFinite(eventTime)) throw new Error('Invalid editor subscription event.');
  return {
    ...account, plan: 'monthly' as const, status: type === 'subscription.active' ? 'active' as const : 'inactive' as const,
    subscriptionId: data.subscription_id, eventTime,
  };
}

export async function updateEditorBilling(event: NonNullable<ReturnType<typeof editorBillingEvent>>) {
  const admin = getSupabaseAdmin();
  if (!admin) throw new Error('Supabase admin client is not configured.');
  const userId = event.userId;
  if (userId !== undefined && (typeof userId !== 'string' || !UUID_REGEX.test(userId))) {
    throw new Error('Invalid Supabase account ID on the editor purchase.');
  }
  const user = userId
    ? (await admin.auth.admin.getUserById(userId)).data.user
    : event.email
      ? await findVerifiedUser(admin, event.email)
      : undefined;
  if (!user) throw new Error('No unique Supabase account for the editor purchase.');

  const appMeta = (user.app_metadata ?? {}) as Record<string, unknown>;
  if (event.plan === 'lifetime') {
    const { error } = await admin.auth.admin.updateUserById(user.id, {
      app_metadata: { ...appMeta, plan: 'lifetime', status: 'active' },
    });
    if (error) throw error;
    return;
  }

  const current = billingState(appMeta);
  if (current.plan === 'lifetime' && current.status === 'active') return;
  const previous = appMeta.editorSubscription as { id?: string; eventTime?: number } | undefined;
  if (typeof previous?.eventTime === 'number' && previous.eventTime >= event.eventTime) return;
  if (current.status === 'active' && event.status === 'inactive' && previous?.id && previous.id !== event.subscriptionId) return;

  const { error } = await admin.auth.admin.updateUserById(user.id, {
    app_metadata: {
      ...appMeta,
      plan: event.plan,
      status: event.status,
      editorSubscription: { id: event.subscriptionId, eventTime: event.eventTime },
    },
  });
  if (error) throw error;
}

async function findVerifiedUser(admin: NonNullable<ReturnType<typeof getSupabaseAdmin>>, email: string) {
  const target = email.toLowerCase();
  const matches = [];
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const users = data?.users ?? [];
    for (const candidate of users) {
      if (candidate.email?.toLowerCase() === target && candidate.email_confirmed_at) {
        matches.push(candidate);
        if (matches.length > 1) return undefined;
      }
    }
    if (users.length < 200) break;
  }
  return matches.length === 1 ? matches[0] : undefined;
}
