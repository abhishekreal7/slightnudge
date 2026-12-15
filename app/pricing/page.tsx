import Link from 'next/link';
import { ArrowUpRight, Check } from 'lucide-react';
import { MarketingFooter } from '@/components/MarketingFooter';
import { blocksEditorPurchase, isPaidEditorPlan } from '@/lib/slightnudge/billing';
import { readAuthenticatedSupabaseAccount, supabaseAccountIsConfigured } from '@/lib/slightnudge/supabase-account';
import { CheckoutButton } from './CheckoutButton';
import styles from './pricing.module.css';

export const metadata = { title: 'Pricing', description: 'Save edits directly to your code with a monthly plan or lifetime license.' };

const plans = [
  {
    id: 'monthly', title: 'Monthly', price: '$15', interval: '/ month', subtitle: 'Flexible access, cancel anytime', action: 'Start Monthly',
    features: [
      'Save unlimited edits directly to your code',
      <>Instant undo (<kbd>Cmd + Z</kbd>)</>,
      'Your code never leaves your machine',
    ],
  },
  {
    id: 'lifetime', title: 'Lifetime', price: '$79', interval: 'one-time', subtitle: 'Pay once, own it forever', action: 'Get Lifetime',
    features: ['Everything in Monthly', 'All future updates included', 'No recurring subscription'],
  },
] as const;

export default async function PricingPage({ searchParams }: { searchParams: Promise<{ checkout?: string }> }) {
  const { checkout } = await searchParams;
  let account: Awaited<ReturnType<typeof readAuthenticatedSupabaseAccount>>;
  let accountUnavailable = false;
  if (supabaseAccountIsConfigured()) {
    try {
      account = await readAuthenticatedSupabaseAccount();
    } catch {
      accountUnavailable = true;
    }
  }

  return <main className={styles.page}>
    <header className={styles.hero}>
      <h1>Simple pricing for clean diffs.</h1>
      <p>Preview and draft locally for free. Unlock verified source write-back with a monthly plan or one-time v1 license.</p>
      {checkout === 'complete' && <p className={styles.notice} role="status">
        Once payment is confirmed, your plan will appear here. The local editor checks it when you save.
      </p>}
      {accountUnavailable && <p className={styles.error} role="alert">Could not check your plan. Refresh to try again.</p>}
    </header>
    <section className={styles.grid} aria-label="Editor plans">
      {plans.map(plan => {
        const active = account?.status === 'active' && account.plan === plan.id;
        const paid = isPaidEditorPlan(plan.id);
        const blocked = paid && Boolean(account && blocksEditorPurchase(account, plan.id));
        return <article className={styles.card} data-featured={plan.id === 'lifetime'} key={plan.id}>
          <div className={styles.titleRow}>
            <h2>{plan.title}</h2>
            {active ? <span className={styles.badge}>Active Plan</span> :
              plan.id === 'lifetime' && <span className={styles.badge}>Best Value</span>}
          </div>
          <p className={styles.subtitle}>{plan.subtitle}</p>
          <p className={styles.price}>{plan.price}{'interval' in plan && <small>{plan.interval}</small>}</p>
          <ul className={styles.features}>
            {plan.features.map((feature, index) => <li key={index}><Check size={15} aria-hidden="true" /><span>{feature}</span></li>)}
          </ul>
          {paid
            ? <CheckoutButton plan={plan.id} label={active ? 'Current plan' : blocked ? 'Included in Lifetime' : plan.action} disabled={blocked || accountUnavailable} />
            : <Link className={styles.button} href="/workspace">{plan.action}<ArrowUpRight size={15} aria-hidden="true" /></Link>}
        </article>;
      })}
    </section>
    <p className={styles.tryNote}>
      Want to test it first? <Link href="/workspace">Preview and inspect your app</Link> locally for free — upgrade when you&apos;re ready to save.
    </p>
    <section className={styles.faq} aria-labelledby="pricing-faq">
      <h2 id="pricing-faq">Frequently asked questions</h2>
      <details>
        <summary>Does SlightNudge send my source code to the cloud?</summary>
        <p>No. Edits run locally via deterministic AST transformations. Your account verifies your plan.</p>
      </details>
      <details>
        <summary>What stacks are supported?</summary>
        <p>Next.js (App Router, Webpack), React, and Tailwind CSS. Dynamic class expressions stay read-only. Static strings inside supported class helpers can be edited.</p>
      </details>
      <details>
        <summary>What happens if I cancel my monthly plan?</summary>
        <p>Previewing remains free, and your existing code stays untouched. Saving new edits pauses until you resubscribe.</p>
      </details>
    </section>
    <MarketingFooter />
  </main>;
}
