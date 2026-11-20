'use client';

export default function GlobalError({ retry }: { error: Error; retry: () => void }) {
  return <html lang="en"><body>
    <main>
      <h1>SlightNudge could not load</h1>
      <button type="button" onClick={retry}>Try again</button>
    </main>
  </body></html>;
}

