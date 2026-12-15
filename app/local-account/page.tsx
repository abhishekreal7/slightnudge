import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { isRequestHostAllowed } from '@/lib/slightnudge/auth';
import { readLocalSession, refreshLocalSession, type LocalEditorSession } from '@/lib/slightnudge/auth-store';
import { isPaidEditorPlan, slightNudgeOrigin } from '@/lib/slightnudge/billing';
import { localSessionPath } from '@/lib/slightnudge/cli-callback';

export const metadata = { title: 'Editor account', robots: { index: false, follow: false } };

export default async function LocalAccountPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (process.env.NODE_ENV === 'production' || !isRequestHostAllowed(await headers())) notFound();
  const { error } = await searchParams;
  let session: LocalEditorSession | undefined;
  let offline = false;
  try {
    session = readLocalSession();
    if (session) session = await refreshLocalSession();
  } catch {
    offline = true;
  }
  const canSave = !offline && session?.status === 'active' && isPaidEditorPlan(session.plan);
  return <main className="sn-marketing-container py-16">
    <h1 className="text-3xl font-semibold">Editor account</h1>
    <p className="my-4">{session ? session.email : 'Sign in to connect this local editor to your SlightNudge account.'}</p>
    {error === 'connection' && <p role="alert">The connection expired or was invalid. Start sign-in again.</p>}
    {(offline || error === 'unavailable') && <p role="alert">Account verification is temporarily unavailable.</p>}
    {session && <p className="my-4 capitalize">{session.plan} · {session.status}</p>}
    {canSave && <p className="my-4">You can save to source. Return to your editor tab to continue.</p>}
    <div className="flex flex-wrap gap-3">
      <form method="post" action={localSessionPath}>
        <button type="submit" name="operation" value={session ? 'logout' : 'login'} className="sn-marketing-button sn-marketing-button-primary">
          {session ? 'Disconnect editor' : 'Sign in to SlightNudge'}
        </button>
      </form>
      {session && !canSave && <a href={slightNudgeOrigin + '/pricing'} target="_blank" rel="noreferrer" className="sn-marketing-button">View plans</a>}
    </div>
  </main>;
}
