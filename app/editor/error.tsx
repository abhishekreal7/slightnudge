'use client';

import { useEffect } from 'react';

export default function EditorError({
  error,
  retry,
  reset,
}: {
  error: unknown;
  retry?: () => void;
  reset?: () => void;
}) {
  useEffect(() => {
    console.error('[SlightNudge Editor Route Error]:', error);
  }, [error]);

  const handleRetry = () => {
    if (typeof retry === 'function') {
      retry();
    } else if (typeof reset === 'function') {
      reset();
    } else if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  return (
    <main className="p-6">
      <h1>The editor could not load</h1>
      <p>Try reopening the editor. Stored drafts are available when the session recovers.</p>
      <button className="underline" type="button" onClick={handleRetry}>Try again</button>
    </main>
  );
}
