'use client';

import { useActionState } from 'react';
import type { PaidEditorPlan } from '@/lib/slightnudge/billing';
import { startPricingCheckout } from './actions';
import styles from './pricing.module.css';

export function CheckoutButton({ plan, label, disabled }: { plan: PaidEditorPlan; label: string; disabled: boolean }) {
  const [error, submit, pending] = useActionState(startPricingCheckout.bind(null, plan), '');
  return <form action={submit} className={styles.checkout}>
    <button className={styles.button} disabled={disabled || pending} aria-busy={pending}>
      {pending ? 'Opening checkout…' : label}
    </button>
    {error && !pending && <p className={styles.error} role="alert">{error}</p>}
  </form>;
}
