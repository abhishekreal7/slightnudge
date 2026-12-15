'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState, type FormEvent } from 'react';
import { accountFetch } from '@/lib/auth/browser';

export function HostedProjectImport() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [previewUrl, setPreviewUrl] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const importId = useRef<string | null>(null);
  const running = useRef(false);
  const field = 'mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5';

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (running.current || !files.length) return;
    running.current = true;
    setBusy(true);
    setError('');
    setNeedsSignIn(false);
    try {
      if (files.length > 80 || files.reduce((size, file) => size + file.size, 0) > 524288) {
        throw new Error('Choose a project with at most 80 JSX or TSX source files and 512 KB of source.');
      }
      const entries = await Promise.all(files.map(async file => ({
        path: file.webkitRelativePath.split('/').slice(1).join('/'),
        source: new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await file.arrayBuffer()),
      })));
      importId.current ??= crypto.randomUUID();
      const response = await accountFetch('/api/hosted-editor/import', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ importId: importId.current, name, previewUrl, files: entries }),
      });
      const result = await response.json();
      if (!response.ok || typeof result.id !== 'string') {
        setNeedsSignIn(response.status === 401);
        throw new Error(result.error || 'The import could not be opened.');
      }
      router.push(`/staging/editor/${encodeURIComponent(result.id)}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The import failed.');
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  return <main className="min-h-dvh bg-slate-50 px-5 py-14 text-slate-950">
    <section className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
      <h1 className="text-2xl font-semibold tracking-tight">Import a project</h1>
      <p className="mt-2 text-sm text-slate-600">Connect an approved source-mapped preview and upload its matching JSX or TSX files.</p>
      <form onSubmit={submit} className="mt-7 space-y-5">
        <label className="block text-sm font-medium">Project name
          <input className={field} required maxLength={100} value={name} disabled={busy}
            onChange={event => { importId.current = null; setName(event.target.value); }} />
        </label>
        <label className="block text-sm font-medium">Preview URL
          <input className={field} type="url" required maxLength={2048} value={previewUrl} disabled={busy}
            onChange={event => { importId.current = null; setPreviewUrl(event.target.value); }} />
        </label>
        <label className="block text-sm font-medium">Project folder
          <input className={field} type="file" {...{ webkitdirectory: '' }} multiple required disabled={busy}
            onChange={event => {
              importId.current = null;
              setFiles(Array.from(event.target.files ?? []).filter(file =>
                /\.[jt]sx$/i.test(file.name) && !file.webkitRelativePath.split('/').slice(1).some(part => part.startsWith('.') || part === 'node_modules')));
            }} />
        </label>
        <p className="text-sm text-slate-600">{files.length ? `${files.length} source files selected` : 'Select the project root so source paths match the preview.'}</p>
        {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
        {needsSignIn && <Link href="/login?next=%2Fstaging" className="block text-sm font-medium text-emerald-800 underline">Sign in</Link>}
        <button type="submit" disabled={busy || !files.length}
          className="rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">
          {busy ? 'Importing project…' : 'Import project'}
        </button>
      </form>
    </section>
  </main>;
}
