import { redirect } from 'next/navigation';
import {
  inspectAuthenticatedSupabaseSession,
  loginRedirectPath,
  supabaseAccountIsConfigured,
} from '@/lib/slightnudge/supabase-account';
import { parseCliCallback } from '@/lib/slightnudge/cli-callback';
import { issueCliToken } from '@/lib/slightnudge/cli-token';

export const metadata = { title: 'Connect SlightNudge', referrer: 'no-referrer', robots: { index: false, follow: false } };

export default async function CliAuthPage({ searchParams }: { searchParams: Promise<{ callback?: string | string[] }> }) {
  const callbackValue = (await searchParams).callback;
  const callback = parseCliCallback(callbackValue);
  if (!callback || typeof callbackValue !== 'string') return <main className="sn-marketing-container py-16"><h1>Invalid editor callback</h1><p>Start sign-in from your local SlightNudge editor.</p></main>;
  if (!supabaseAccountIsConfigured()) return <main className="sn-marketing-container py-16"><h1>Sign-in is unavailable</h1><p>Hosted authentication has not been configured.</p></main>;

  const session = await inspectAuthenticatedSupabaseSession();
  if (session.state === 'unauthenticated') {
    redirect(loginRedirectPath(`/auth/cli?callback=${encodeURIComponent(callbackValue)}`));
  }
  if (session.state === 'unverified') {
    return <main className="sn-marketing-container py-16"><h1>Verify your email</h1><p>Verify your email address before connecting the editor.</p></main>;
  }
  const account = session.account;

  async function connect(form: FormData) {
    'use server';
    const destination = parseCliCallback(form.get('callback'));
    const currentSession = await inspectAuthenticatedSupabaseSession();
    if (currentSession.state !== 'authenticated' || currentSession.account.userId !== account.userId || !destination || destination.href !== callback?.href) {
      throw new Error('Start sign-in again from the local editor.');
    }
    destination.searchParams.set('token', issueCliToken(currentSession.account));
    redirect(destination.href);
  }

  return <main className="sn-marketing-container py-16">
    <h1 className="text-3xl font-semibold">Connect your editor</h1>
    <p className="my-4">Continue as <strong>{account.email}</strong> to the SlightNudge editor at <strong>{callback.host}</strong>.</p>
    <form action={connect}>
      <input type="hidden" name="callback" value={callbackValue}/>
      <button type="submit" className="sn-marketing-button sn-marketing-button-primary">Connect editor</button>
    </form>
  </main>;
}
