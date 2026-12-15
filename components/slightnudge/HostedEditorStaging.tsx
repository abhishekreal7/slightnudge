'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { accountFetch } from '@/lib/auth/browser';
import { planResize, sizePrefixes, type WidthResizeProperty } from '@/lib/editor/geometry/resize-plan';
import type { HorizontalResizeLayout } from '@/lib/editor/geometry/resize-measurement';
import type { DesktopGestureEvent, DesktopGestureModel } from '@/lib/slightnudge/desktop-gesture-contract';
import type { HostedEditorCommand, HostedEditorState, HostedLayoutEdit } from '@/lib/slightnudge/hosted-editor-contract';
import { TEXT_LEAF_TAGS, type CanvasRenderPatch } from '@/lib/slightnudge/source-canvas-contract';
import { inspectTranslation, readInlineTranslation } from '@/lib/slightnudge/translation';
import { buildResizeProbe } from './direct-manipulation-engine';
import { SourceProjectCanvas, type SourceCanvasHandle, type SourceSelection } from './SourceProjectCanvas';

function isTarget(selection: SourceSelection | undefined, target: HostedEditorState['target'] | undefined) {
  return Boolean(selection && target && selection.path === target.path && (target.elementId
    ? selection.elementId === target.elementId
    : selection.line === target.line && selection.column === target.column));
}

const textTags = new Set<string>(TEXT_LEAF_TAGS);

function importedMovePosition(selection: SourceSelection) {
  const { computed, inlineTranslate } = selection;
  if ([computed.transform, computed.rotate, computed.scale].some(value => value && value !== 'none')) return;
  const authored = inspectTranslation(selection.className).position;
  if (!authored || authored.x || authored.y) return;
  const position = inspectTranslation(selection.className, inlineTranslate).position;
  const visible = computed.translate && computed.translate !== 'none' ? readInlineTranslation(computed.translate) : { x: 0, y: 0 };
  if (position && visible && position.x === visible.x && position.y === visible.y) return position;
}

class EditorRequestError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

export function HostedEditorStaging({ projectId }: { projectId: string }) {
  const endpoint = `/api/hosted-editor/${encodeURIComponent(projectId)}`;
  const canvas = useRef<SourceCanvasHandle>(null);
  const [state, setState] = useState<HostedEditorState | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  const [pending, setPending] = useState<HostedEditorCommand | null>(null);
  const pendingRef = useRef<HostedEditorCommand | null>(null);
  const pendingActor = useRef<string | null>(null);
  const [active, setActive] = useState(false);
  const running = useRef(false);
  const [signedOut, setSignedOut] = useState(false);
  const [problem, setProblem] = useState('');
  const [notice, setNotice] = useState('');
  const [selection, setSelection] = useState<SourceSelection | null>(null);
  const [document, setDocument] = useState<string | null>(null);
  const [verified, setVerified] = useState(false);
  const [editing, setEditing] = useState(false);
  const importedEdit = useRef<{ path: string; line: number; column: number; beforeText: string } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [resizeLayout, setResizeLayout] = useState<HorizontalResizeLayout>();
  const [layoutKey, setLayoutKey] = useState<string>();
  const drag = useRef<{ selection: SourceSelection; width?: WidthResizeProperty; startWidth: number; layoutTarget?: NonNullable<Extract<HostedEditorCommand, { action: 'stage' }>['layoutTarget']> } | null>(null);
  const holdSequence = useRef(0);
  const visualHold = useRef<number | null>(null);
  const releaseVisualHold = useCallback(() => {
    if (visualHold.current === null) return;
    canvas.current?.sendStyleIntent(visualHold.current);
    visualHold.current = null;
  }, []);

  const request = useCallback(async (command?: HostedEditorCommand, actor?: string) => {
    const response = await accountFetch(endpoint, {
      cache: 'no-store', signal: AbortSignal.timeout(10000),
      ...(command ? { method: 'POST', headers: { 'content-type': 'application/json', 'x-editor-actor': actor || '' }, body: JSON.stringify(command) } : {}),
    });
    const result = await response.json();
    if (!response.ok) throw new EditorRequestError(result.error || 'Could not reach staging.', response.status);
    return result;
  }, [endpoint]);

  const keyPrefix = useCallback((actor: string) => `slightnudge:hosted-edit:v1:${actor}:${projectId}:`, [projectId]);
  const findPending = useCallback((actor: string) => {
    try {
      const key = Object.keys(localStorage).find(key => key.startsWith(keyPrefix(actor)));
      return key ? JSON.parse(localStorage.getItem(key) || 'null') as HostedEditorCommand | null : null;
    } catch { return null; }
  }, [keyPrefix]);

  const synchronize = useCallback(async (suppliedState?: HostedEditorState, suppliedCommand?: HostedEditorCommand) => {
    if (running.current) return;
    running.current = true;
    setActive(true);
    setProblem('');
    const read = async (): Promise<HostedEditorState> => {
      try {
        return await request();
      } catch (error) {
        if (error instanceof EditorRequestError && ![502, 503, 504].includes(error.status)) throw error;
        return request();
      }
    };
    let command: HostedEditorCommand | null = null;
    try {
      const current = suppliedState || await read();
      setSignedOut(false);
      command = suppliedCommand || (pendingActor.current === current.actorId ? pendingRef.current : null) || findPending(current.actorId);
      // Reconnecting can read the older draft before the held gesture has
      // been staged. A fresh tab has no visual hold and can restore that read.
      if (!(command?.action === 'stage' && command.layout && visualHold.current !== null && stateRef.current?.actorId === current.actorId)) {
        setState(current);
      }
      if (!command) { pendingRef.current = null; setPending(null); return; }
      pendingActor.current = current.actorId;
      pendingRef.current = command;
      setPending(command);
      await request(command, current.actorId);
      const refreshed = await read();
      setState(refreshed);
      try { localStorage.removeItem(keyPrefix(current.actorId) + command.operationId); } catch { /* Receipt remains safe to retry. */ }
      pendingRef.current = null;
      setPending(null);
      setNotice(command.action === 'stage' ? 'Draft verified' : command.action === 'save' ? 'Changes saved' : 'Saved revision undone');
    } catch (error) {
      if (error instanceof EditorRequestError && error.status === 422 && command?.action === 'stage' && command.layoutTarget && pendingActor.current) {
        // A definitive source refusal wrote no draft. Release the rejected
        // preview and keep any text or layout edits already in the draft.
        try { localStorage.removeItem(keyPrefix(pendingActor.current) + command.operationId); } catch { /* The rejected command remains in browser storage. */ }
        pendingRef.current = null;
        setPending(null);
        releaseVisualHold();
      }
      if (error instanceof EditorRequestError && error.status === 401) {
        setSignedOut(true);
        setState(null);
        setPending(null);
      }
      setProblem(error instanceof EditorRequestError ? error.message : 'Connection interrupted. Reconnect to check your queued operation.');
    } finally {
      setActive(false);
      running.current = false;
    }
  }, [findPending, keyPrefix, releaseVisualHold, request]);

  useEffect(() => {
    void synchronize();
    const online = () => { if (pendingRef.current || !stateRef.current) void synchronize(); };
    window.addEventListener('online', online);
    return () => window.removeEventListener('online', online);
  }, [synchronize]);

  const text = state?.draft?.text ?? state?.text;
  const target = state?.target;
  const previewText = state?.previewText;
  const layoutPatch = state?.layoutPatch;
  const imported = state?.imported;
  const importedLayout = Boolean(imported && selection?.revision && imported.revisions?.[selection.path] === selection.revision &&
    selection.sourceNative && selection.itemIndex === undefined);
  const hasLayout = importedLayout || Boolean(state?.layoutEnabled && isTarget(selection ?? undefined, target));
  const canEditText = (candidate: SourceSelection | null | undefined) => imported
    ? Boolean(candidate && imported.paths.includes(candidate.path) && candidate.inlineTextEditable && candidate.itemIndex === undefined && candidate.textContent?.trim().length)
    : isTarget(candidate ?? undefined, target);
  const rememberImportedEdit = (candidate: SourceSelection) => {
    importedEdit.current = imported ? { path: candidate.path, line: candidate.line, column: candidate.column, beforeText: candidate.textContent } : null;
  };
  useEffect(() => {
    setVerified(false);
    if (!document || !imported && (!target || text === undefined || previewText === undefined)) return;
    let current = true;
    const patches: CanvasRenderPatch[] = imported ? imported.patches : target && (layoutPatch || text !== previewText)
      ? [{ ...layoutPatch, before: target, after: target, beforeText: previewText, ...(text !== previewText ? { text } : {}) }]
      : [];
    void canvas.current?.command('restore', null, { patches }).then(async () => {
      if (!current) return;
      releaseVisualHold();
      const checked = await canvas.current?.command('check', null, { patches });
      if (current) {
        if (checked?.key) setSelection(previous => previous?.key === checked.key ? checked : previous);
        setVerified(true);
      }
    }).catch(error => { if (current) { releaseVisualHold(); setProblem(error.message); } });
    return () => { current = false; };
  }, [document, imported, layoutPatch, previewText, target, text, releaseVisualHold]);

  useEffect(() => {
    if (!hasLayout || !verified || !selection?.canMeasureResize || active || pending || editing || dragging) return;
    const { className, computed, rect, tagName } = selection;
    const isText = !importedLayout || textTags.has(tagName);
    const probe = buildResizeProbe({ classes: className, width: rect.width, tag: tagName, isText,
      archetype: isText ? 'text' : undefined, display: computed.display, parentDisplay: computed.parentDisplay, flexBasis: computed.flexBasis });
    const surface = canvas.current;
    if (!surface) return;
    let current = true;
    setResizeLayout(undefined);
    const locator = importedLayout ? { ...selection, instance: undefined, elementId: undefined } : selection;
    void (async () => {
      if (importedLayout) {
        await surface.command('verify', locator);
        if (!current) return;
        setLayoutKey(selection.key);
      }
      if (!probe.width) return;
      const result = await surface.command('measure-resize', locator, { probe: { width: probe.width } });
      if (current) setResizeLayout(result?.resizeLayout);
    })().catch(() => { /* Ambiguous or disconnected targets have no verified controls. */ });
    return () => { current = false; };
  }, [active, dragging, editing, hasLayout, importedLayout, pending, selection, verified]);

  let gestures: Omit<DesktopGestureModel, 'id' | 'clip'> | undefined;
  if (hasLayout && verified && selection?.key && (!importedLayout || layoutKey === selection.key) && !active && !pending && !editing &&
    !selection.projected && selection.visible !== false && !['inline', 'none', 'contents'].includes(selection.computed.display)) {
    const position = importedLayout ? importedMovePosition(selection) : inspectTranslation(selection.className).position;
    const width = resizeLayout?.resize?.width;
    const widthPrefix = width && sizePrefixes[width] + '-';
    const supportedWidth = widthPrefix && !selection.className.split(/\s+/).some(token => token.includes(':') && token.split(':').at(-1)?.startsWith(widthPrefix));
    const plans = resizeLayout?.resize && supportedWidth && !resizeLayout.needsAutoMargins
      ? planResize(selection.className, selection.tagName, selection.computed.display, '', selection.computed.parentDisplay, undefined, [], selection.computed.direction, { measured: resizeLayout.resize, textOnly: true }) : {};
    if (position || plans.e || plans.w) {
      gestures = { key: selection.key, selection, scale: 1, siblings: [], paddedOutline: !selection.nativeOutline,
        textOutline: true, widthOnlyHeight: true,
        move: position && { free: true, canTranslate: true, base: position, title: 'Drag to move freely. Hold Ctrl or Cmd for 1 px precision.' },
        resize: resizeLayout && (plans.e || plans.w) ? { layout: resizeLayout, plans,
          labels: { e: 'Resize width from right', w: 'Resize width from left' }, lockedAspect: false } : undefined,
      };
    }
  }

  const queue = (command: HostedEditorCommand) => {
    if (!state || running.current || pendingRef.current) return;
    pendingActor.current = state.actorId;
    pendingRef.current = command;
    setPending(command);
    try { localStorage.setItem(keyPrefix(state.actorId) + command.operationId, JSON.stringify(command)); }
    catch { setNotice('This browser could not store the operation for reload. Keep this tab open until it is confirmed.'); }
    void synchronize(state, command);
  };

  const editText = (next: SourceSelection) => {
    if (!verified || active || pendingRef.current || !canEditText(next)) return;
    rememberImportedEdit(next);
    setEditing(true);
    void canvas.current?.command('begin-text', next).catch(error => { setEditing(false); setProblem(error.message); });
  };
  const downloadSource = async () => {
    if (!selection || !imported?.paths.includes(selection.path)) return;
    try {
      const response = await accountFetch(`${endpoint}?source=${encodeURIComponent(selection.path)}`);
      if (!response.ok) throw new Error('The saved source file could not be downloaded.');
      const url = URL.createObjectURL(await response.blob());
      const link = window.document.createElement('a');
      link.href = url;
      link.download = selection.path.split('/').at(-1) ?? 'source.tsx';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) { setProblem(error instanceof Error ? error.message : 'The download failed.'); }
  };
  const base = () => ({ operationId: crypto.randomUUID(), baseRevision: state!.revision });
  const conflict = state?.draft && state.draft.baseRevision !== state.revision;
  const receiveGesture = (event: DesktopGestureEvent) => {
    if (event.type === 'start') {
      if (!gestures || !selection || running.current || pendingRef.current || drag.current) return false;
      const width = event.control === 'e' || event.control === 'w' ? gestures.resize?.layout.resize?.width : undefined;
      if (event.control !== 'move' && !width) return false;
      const { path, line, column, revision } = selection;
      const layoutTarget = importedLayout && revision ? { path, line, column, revision } : undefined;
      drag.current = { selection, width, startWidth: event.startWidth, layoutTarget };
      setDragging(true);
      return true;
    }
    if (event.type === 'cancel') { drag.current = null; setDragging(false); return; }
    if (event.type !== 'finish' || !drag.current) return;
    const started = drag.current;
    const result = event.moved ? event.result : undefined;
    const surface = canvas.current;
    if (!result || !surface || !state || text === undefined) { drag.current = null; setDragging(false); return; }
    const holdId = ++holdSequence.current;
    visualHold.current = holdId;
    void (async () => {
      let layout: HostedLayoutEdit;
      if (result.kind === 'move') {
        await surface.command('gesture', started.selection, { x: result.x, y: result.y, holdMoveId: holdId });
        layout = { kind: 'move', x: result.x, y: result.y };
      } else if (result.kind === 'resize' && started.width) {
        const measured = await surface.command('measure-resize', started.selection, { current: true, localBox: true, holdResizeId: holdId });
        const width = measured?.resizeCssWidth ?? result.cssWidth;
        if (width === undefined || measured?.resizedWidth === undefined || Math.abs(measured.resizedWidth - started.startWidth) < .5) {
          throw new Error('The project layout kept this width unchanged.');
        }
        layout = { kind: 'resize', property: started.width, width: Math.round(width * 100) / 100 };
      } else return;
      if (drag.current !== started) return;
      queue({ ...base(), action: 'stage', draftId: state.draft?.id ?? null, value: started.layoutTarget && !text ? 'Layout edit' : text,
        layout, ...(started.layoutTarget ? { layoutTarget: started.layoutTarget } : {}) });
    })().catch(error => {
      releaseVisualHold();
      surface.cancelGesture(started.selection);
      if (drag.current === started) setProblem(error.message);
    }).finally(() => {
      if (drag.current === started) { drag.current = null; setDragging(false); }
    });
  };

  return <main className="flex h-dvh flex-col bg-slate-50 text-slate-950">
    <header className="flex shrink-0 flex-wrap items-center gap-3 border-b border-slate-200 bg-white px-5 py-3">
      <h1 className="mr-auto text-base font-semibold">{state ? `${state.name} · Staging editor` : 'Staging editor'}</h1>
      {state &&
        <button type="button" className="rounded-md border border-slate-200 px-3 py-1.5 disabled:opacity-50" disabled={!verified || active || Boolean(pending) || editing || dragging || !canEditText(selection)} onClick={() => { if (selection) editText(selection); }}>Edit text</button>
      }
      {imported && <Link href="/staging" className="rounded-md border border-slate-200 px-3 py-1.5">Import project</Link>}
      {imported && <button type="button" className="rounded-md border border-slate-200 px-3 py-1.5 disabled:opacity-50"
        disabled={!selection || !imported.paths.includes(selection.path)} onClick={() => void downloadSource()}>Download saved file</button>}
      {(state || problem && !signedOut) &&
        <button type="button" className="rounded-md border border-slate-200 px-3 py-1.5 disabled:opacity-50" disabled={active || editing || dragging} onClick={() => { if (!state || pendingRef.current) void synchronize(); else canvas.current?.refresh?.(); }}>Reconnect</button>
      }
      {state && <>
        <button type="button" className="rounded-md bg-emerald-700 px-3 py-1.5 text-white disabled:opacity-50" disabled={!verified || active || Boolean(pending) || editing || dragging || !state.draft || Boolean(conflict)}
          onClick={() => { if (state.draft) queue({ ...base(), action: 'save', draftId: state.draft.id }); }}>Save</button>
        <button type="button" className="rounded-md border border-slate-200 px-3 py-1.5 disabled:opacity-50" disabled={!verified || active || Boolean(pending) || editing || dragging || Boolean(state.draft) || !state.canUndo}
          onClick={() => queue({ ...base(), action: 'undo' })}>Undo</button>
      </>}
    </header>
    <div className="px-5 py-2 text-sm" role="status" aria-label="Hosted draft status">
      {active ? 'Syncing with staging…' : pending ? 'Operation queued' : notice || (state?.draft ? 'Draft verified' : state ? 'Saved source' : '')}
    </div>
    {!state && problem && <p className="px-5 py-2 text-sm text-red-800" role="alert">{problem}</p>}
    {signedOut && <Link className="mx-5 self-start underline" href={`/login?next=${encodeURIComponent(`/staging/editor/${projectId}`)}`}>Sign in to staging</Link>}
    {state && <div className="relative min-h-0 flex-1" data-editor-canvas>
      {/* Notices must not resize the iframe and reflow the project mid-edit. */}
      <div className="pointer-events-none absolute inset-x-4 top-3 z-50 flex flex-col items-end gap-2">
        {problem && <p className="pointer-events-auto max-w-xl rounded-md border border-red-200 bg-white px-3 py-2 text-sm text-red-800 shadow-sm" role="alert">{problem}</p>}
        {conflict && <p className="pointer-events-auto max-w-xl rounded-md border border-amber-200 bg-white px-3 py-2 text-sm text-amber-900 shadow-sm" role="alert">This draft is based on an earlier saved revision. Your wording is still available on the canvas.</p>}
        {pending?.action === 'stage' && !pending.layout && !active && <textarea className="pointer-events-auto w-full max-w-xl rounded-md border border-slate-300 bg-white p-2" aria-label="Recoverable wording" readOnly value={pending.value} />}
      </div>
      <SourceProjectCanvas ref={canvas} hostedPreviewUrl={state.previewUrl} width="100%" windowMode continuousDraft blocked={false}
        desktopGestures={gestures} onDesktopGesture={receiveGesture}
        onReady={id => setDocument(id || 'connected')} onDisconnect={() => { setDocument(null); setEditing(false); importedEdit.current = null; drag.current = null; visualHold.current = null; setDragging(false); }}
        onClearSelection={() => { setSelection(null); setResizeLayout(undefined); setLayoutKey(undefined); }}
        onSelect={next => { setSelection(next); setResizeLayout(undefined); setLayoutKey(undefined); }} onNotice={setProblem}
        onText={(type, next, value, _shift, _extra, details) => {
          if (!next || (type === 'text-request' ? !canEditText(next) : !imported && !isTarget(next, target))) {
            if (type === 'text-request' && details?.started && next) void canvas.current?.command('cancel-text', next).catch(() => {});
            return;
          }
          if (type === 'text-request') {
            if (details?.started && verified && !active && !pendingRef.current) { rememberImportedEdit(next); setEditing(true); }
            else if (details?.started) void canvas.current?.command('cancel-text', next).catch(() => {});
            else editText(next);
          }
          if (type === 'text-cancel') { importedEdit.current = null; setEditing(false); }
          if (type !== 'text-commit') return;
          const anchor = importedEdit.current;
          importedEdit.current = null;
          setEditing(false);
          const wording = value?.trim();
          if (!wording || wording.length > 2000 || pendingRef.current || details?.textSegments) {
            void canvas.current?.command('cancel-text', next).catch(() => {});
            if (!pendingRef.current) setProblem('Choose plain text with 1–2,000 characters for this staging edit.');
            return;
          }
          if (imported && (!anchor || next.path !== anchor.path || next.line !== anchor.line || next.column !== anchor.column)) {
            void canvas.current?.command('cancel-text', next).catch(() => {});
            setProblem('Select this source element again before editing.');
            return;
          }
          if (wording !== (anchor?.beforeText ?? text)) {
            queue({ ...base(), action: 'stage', draftId: state.draft?.id ?? null, value: wording, ...(anchor ? { selection: anchor } : {}) });
          }
        }} />
    </div>}
  </main>;
}
