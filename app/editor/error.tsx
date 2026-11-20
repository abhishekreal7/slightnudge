'use client';

export default function EditorError({ retry }: { error: Error; retry: () => void }) {
  return <main className="p-6">
    <h1>The editor could not load</h1>
    <p>Try reopening the editor. Stored drafts are available when the session recovers.</p>
    <button className="underline" type="button" onClick={retry}>Try again</button>
  </main>;
}

