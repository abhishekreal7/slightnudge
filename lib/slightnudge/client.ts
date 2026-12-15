import { isEditorBillingDenial } from './billing';
import { readApiJson, apiResponseDiagnostic } from './api-response';
/**
 * SlightNudge Thin Client Module
 * Connects frontend studio controls to the validated backend API routes.
 * Enforces safety refusals, eliminates fake client fallbacks, and keeps contracts stable.
 */

export interface InspectParams {
  repositoryId?: string;
  filePath: string;
  line?: number;
  column?: number;
  elementId?: string;
  tagName?: string;
  className?: string;
  instance?: string;
  itemIndex?: number;
  itemVariant?: number;
  sourceRevision?: string;
  includeUndoTarget?: boolean;
  rect?: { top: number; left: number; width: number; height: number };
  clickedRect?: { top: number; left: number; width: number; height: number };
}

export interface InspectResult {
  found: boolean;
  safeToEdit: boolean;
  repeated?: boolean;
  directEdit?: boolean;
  directTextEdit?: boolean;
  directLayoutTargets?: import('./source-inspection-cache').DirectLayoutTarget[];
  listData?: import('./list-data').ListDataInfo;
  refusedSafely?: boolean;
  code?: string;
  reason?: string;
  filePath: string;
  line?: number;
  column?: number;
  tagName?: string;
  className?: string;
  partialClassName?: boolean;
  textContent?: string;
  textEditable?: boolean;
  textSegments?: import('./source-canvas-contract').CanvasTextSegment[];
  textReason?: string;
  propSource?: string;
  inlineStyleEditable?: boolean;
  inlineStyles?: Record<string, string>;
  cssModuleClass?: string;
  cssModuleFile?: string;
  cssModuleDeclarations?: Record<string, string>;
  canUndo?: boolean;
  undoTarget?: { previewId: string; editId: string } | null;
}

export interface PreviewParams {
  sourceRevision?: string;
  instance?: string;
  directDefinition?: boolean;
  important?: boolean;
  preferDarkFill?: boolean;
  draft?: boolean;
  parentPreviewId?: string;
  repositoryId?: string;
  sourcePath?: string;
  kind: 'style' | 'inline-style' | 'stylesheet-style' | 'text' | 'text-span' | 'list-data' | 'nudge' | 'reorder' | 'reparent' | 'image' | 'action' | 'icon' | 'component' | 'variant-prop' | 'move' | 'duplicate' | 'delete' | 'wrap' | 'class-token' | 'insert';
  selector?: string;
  stylesheetPath?: string;
  start?: number;
  end?: number;
  selectedText?: string;
  itemIndex?: number;
  itemVariant?: number;
  expectedText?: string;
  operation?: 'add' | 'remove' | 'slider-thumb';
  token?: string;
  thumbColor?: string;
  thumbSize?: string;
  presetId?: string;
  presetName?: string;
  position?: 'inside-end' | 'after';
  changes?: Array<{ property: string; value: string; utility?: string }>;
  destination?: { path: string; line: number; column: number; tagName?: string; elementId?: string };
  containerTag?: string;
  containerClassName?: string;
  x?: number;
  y?: number;
  filePath: string;
  line?: number;
  column?: number;
  elementId?: string;
  tagName?: string;
  className?: string;
  property?: string;
  value?: string;
  direction?: 'earlier' | 'later' | 'top' | 'bottom' | 'up' | 'down' | 'left' | 'right';
  targetIndex?: number;
  stepSize?: 'micro' | 'normal' | 'large';
  breakpoint?: string;
}

/** Inspect the prop owner at the current draft revision, without staging an edit. */
export async function inspectComponentPropsAPI(params: {
  repositoryId?: string; filePath: string; line: number; column: number;
  elementId?: string; instance?: string; tagName: string; parentPreviewId?: string; drafts?: Record<string,string>;
}, signal?: AbortSignal): Promise<ComponentPropsInfo> {
  const token = await getClientSessionToken();
  const response = await fetch('/api/slightnudge/preview', {
    method: 'POST', signal: signal || AbortSignal.timeout(30000),
    headers: { 'content-type': 'application/json', 'x-slightnudge-token': token },
    body: JSON.stringify({ ...params, ...(params.repositoryId ? { sourcePath: params.filePath } : {}), kind: 'component', operation: 'inspect', draft: true }),
  });
  const result = await readApiJson(response);
  if (!response.ok || !result.success) throw new Error(result.error || 'Unable to inspect component props.');
  return result.component;
}
export type ComponentPropsInfo = {component:string;fields:{name:string;value:string;type:'text'|'boolean'|'enum';target?:string;options?:string[]}[];reason:string;ownership:'local-call'|'cross-file-call'|'instance-call'|'unsupported';owner?:import('./component-ownership').ComponentOwner};

export interface PreviewResult {
  utilities?: { property: string; utility: string }[];
  ownerPath?: string;
  responsiveMedia?: string;
  responsiveScopes?: import('./tailwind-verifier').ResponsiveScope[];
  css?: string;
  cssProperty?: string;
  cssValue?: string;
  layoutDeclarations?: Record<string, string>;
  previewCss?: string;
  selector?: string;
  targetSourcePath?: string;
  spanClassName?: string;
  oldSpanClassName?: string;
  selectedText?: string;
  renderPatches?: import('./source-canvas-contract').CanvasRenderPatch[];
  sourceTargets?: { before: { line: number; column: number }; after: { line: number; column: number }; tag: string }[];
  draftClean?: boolean;
  success: boolean;
  id?: string;
  code?: string;
  summary?: string;
  oldValue?: string;
  newValue?: string;
  oldClassName?: string;
  newClassName?: string;
  filePath: string;
  line?: number;
  changed?: boolean;
  message?: string;
  error?: string;
  refusalReason?: string;
}

export async function inspectElementAPI(params: InspectParams): Promise<InspectResult> {
  try {
    // Inspection only reads source. A cold local route can spend the previous
    // 15s budget compiling; allow it to finish and retry one transient failure.
    // Never apply this policy to Save/Undo, whose outcome may be uncertain.
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(params.repositoryId ? `/api/slightnudge/repositories/${encodeURIComponent(params.repositoryId)}/inspect` : '/api/slightnudge/inspect', {
          signal: AbortSignal.timeout(30000),
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(params.repositoryId ? { ...params, path: params.filePath } : params),
        });
        if (attempt === 0 && [502, 503, 504].includes(res.status)) { await new Promise(resolve => setTimeout(resolve, 250)); continue; }
        return await readApiJson(res);
      } catch (error) {
        if (attempt === 0 && error instanceof Error && ['AbortError', 'TimeoutError', 'TypeError'].includes(error.name)) { await new Promise(resolve => setTimeout(resolve, 250)); continue; }
        throw error;
      }
    }
    throw new Error('Source inspection did not complete.');
  } catch (err: any) {
    return {
      found: false,
      safeToEdit: false,
      refusedSafely: true,
      reason: apiResponseDiagnostic(err).trim() || "I can't confirm which element this is. Nothing was changed.",
      filePath: params.filePath,
    };
  }
}

let cachedSessionToken: string | null = null;

export async function getClientSessionToken(refresh = false): Promise<string> {
  if (refresh) {
    cachedSessionToken = null;
    if (typeof window !== 'undefined') delete (window as any).__SLIGHTNUDGE_TOKEN__;
  }
  if (cachedSessionToken) return cachedSessionToken;
  if (typeof window !== 'undefined' && (window as any).__SLIGHTNUDGE_TOKEN__) {
    cachedSessionToken = (window as any).__SLIGHTNUDGE_TOKEN__;
    return cachedSessionToken!;
  }
  try {
    const res = await fetch('/api/slightnudge/token', { signal: AbortSignal.timeout(10000), cache: 'no-store' });
    const data = await readApiJson(res);
    if (res.ok) {
      cachedSessionToken = data.token;
      if (typeof window !== 'undefined') {
        (window as any).__SLIGHTNUDGE_TOKEN__ = data.token;
      }
      return cachedSessionToken || '';
    }
  } catch (error) { if (apiResponseDiagnostic(error)) throw error; }
  return '';
}

async function fetchDraftRevision(operation: 'preview' | 'draft-view', payload: object, retry: boolean) {
  let token = await getClientSessionToken();
  const body = JSON.stringify(payload);
  const timeout = operation === 'preview' ? 45000 : 30000;
  const expiresAt = Date.now() + timeout;
  const transient = [408, 502, 503, 504, 403];
  const send = async (limit: number, deferTransientBody = false) => {
    const response = await fetch(`/api/slightnudge/${operation}`, {
      signal: AbortSignal.timeout(limit),
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-slightnudge-token': token },
      body,
    });
    return { response, result: deferTransientBody && transient.includes(response.status) ? undefined : await readApiJson(response) };
  };
  let first: Awaited<ReturnType<typeof send>> | undefined;
  try { first = await send(retry ? timeout / 3 : timeout, retry); }
  catch (error) {
    const cause = error instanceof Error && error.cause ? error.cause : error;
    if (!retry || !(cause instanceof TypeError || cause instanceof Error && ['TimeoutError', 'AbortError'].includes(cause.name))) throw error;
  }
  // These operations prepare or read immutable revisions. Never retry Save or Undo here.
  if (retry && (!first || transient.includes(first.response.status))) {
    if (first?.response.status === 403) token = await getClientSessionToken(true);
    else await new Promise(resolve => setTimeout(resolve, 150 + Math.random() * 150));
    const remaining = expiresAt - Date.now();
    if (remaining > 0) {
      void first?.response.body?.cancel().catch(() => {});
      return send(remaining);
    }
  }
  if (!first) throw new Error('The draft request timed out.');
  const { response, result } = first;
  return { response, result: result === undefined ? await readApiJson(response) : result };
}

export async function viewDraftAPI(params: { previewId: string; filePath: string; repositoryId?: string; sourcePath?: string }) {
  return fetchDraftRevision('draft-view', params, true);
}

export async function previewEditAPI(params: PreviewParams): Promise<PreviewResult> {
  try {
    const { response: res, result: data } = await fetchDraftRevision('preview', params, params.draft === true);
    if (!res.ok || !data.success) {
      return {
        success: false,
        error: data.error || data.reason || 'Could not prepare this preview.',
        refusalReason: data.reason || data.error,
        code: data.code,
        responsiveScopes: data.responsiveScopes,
        filePath: params.filePath,
      };
    }
    return {
      success: true,
      draftClean: data.draftClean,
      sourceTargets: data.sourceTargets,
      renderPatches: data.renderPatches,
      css: data.css,
      cssProperty: data.cssProperty,
      cssValue: data.cssValue,
      layoutDeclarations: data.layoutDeclarations,
      previewCss: data.previewCss,
      selector: data.selector,
      targetSourcePath: data.targetSourcePath,
      ownerPath: data.ownerPath ?? data.targetSourcePath,
      responsiveMedia: data.responsiveMedia,
      utilities: data.utilities,
      responsiveScopes: data.responsiveScopes,
      id: data.id,
      summary: data.summary || `${params.property || params.kind} modified`,
      oldValue: data.oldValue || '',
      newValue: data.newValue || '',
      oldClassName: data.oldClassName,
      newClassName: data.newClassName,
      filePath: data.filePath || params.filePath,
      line: data.line || params.line,
      changed: data.changed,
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Network error preparing preview.',
      filePath: params.filePath,
    };
  }
}

type ApplyContext = { repositoryId?: string; sourcePath?: string };
type ApplyResult = { success: boolean; error?: string; code?: string; editId?: string };

export async function checkApplyOutcomeAPI(previewId: string, context: ApplyContext = {}): Promise<ApplyResult> {
  let diagnostic = '';
  try {
    let token = await getClientSessionToken();
    const lookup = () => fetch('/api/slightnudge/apply/status', {
      method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(15000),
      headers: { 'Content-Type': 'application/json', 'x-slightnudge-token': token },
      body: JSON.stringify({ previewId, ...context }),
    });
    let res = await lookup();
    // A restarted server has a new session token. Refresh authorization for this
    // read only; never retry the write when its outcome is uncertain.
    if (res.status === 403) { token = await getClientSessionToken(true); res = await lookup(); }
    const data = await readApiJson(res);
    if (res.ok && data.success === true) return { success: true, editId: data.editId };
    if (['SOURCE_CHANGED', 'APPLY_ALREADY_UNDONE', 'OUTCOME_SCOPE_MISMATCH', 'APPLY_NOT_APPLIED', 'SOURCE_RECOVERY_REQUIRED'].includes(data.code)) return { success: false, code: data.code, error: data.error };
  } catch (error) { diagnostic = apiResponseDiagnostic(error); /* A failed lookup says nothing about whether the save succeeded. */ }
  return { success: false, code: 'APPLY_UNCERTAIN', error: 'The save outcome is not confirmed. Check save status before continuing; the change will not be sent again.' + diagnostic };
}

export async function applyEditAPI(previewId: string, context: ApplyContext = {}): Promise<ApplyResult> {
  let token: string;
  try { token = await getClientSessionToken(); }
  catch (error) { return { success: false, error: 'Could not authorize this save. Please try again.' + apiResponseDiagnostic(error) }; }
  if (!token) return { success: false, error: 'Could not authorize this save. Please try again.' };
  try {
    const res = await fetch('/api/slightnudge/apply', {
      signal: AbortSignal.timeout(15000),
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-slightnudge-token': token,
      },
      body: JSON.stringify({ previewId, ...context }),
    });
    const data = await readApiJson(res);
    if (res.status === 403) {
      // This endpoint's authorization guard runs before any source operation.
      // Refresh the credential, but leave the reviewed write to an explicit retry.
      await getClientSessionToken(true);
      return { success: false, code: 'AUTH_REQUIRED', error: 'The save was denied before writing. Check the project connection, then apply this reviewed change again.' };
    }
    if (!res.ok || !data.success) {
      if (isEditorBillingDenial(data.code)) return { success: false, code: data.code, error: data.error };
      if (res.status >= 500 || data.success !== false) return checkApplyOutcomeAPI(previewId, context);
      return { success: false, error: data.error || 'Could not apply change to disk.', code: data.code };
    }
    return { success: true, editId: data.editId };
  } catch (error) {
    const outcome = await checkApplyOutcomeAPI(previewId, context);
    return outcome.success ? outcome : { ...outcome, error: (outcome.error || '') + apiResponseDiagnostic(error) };
  }
}

export async function discardEditAPI(previewId: string): Promise<boolean> {
  try {
    const token = await getClientSessionToken();
    const res = await fetch(`/api/slightnudge/preview?id=${encodeURIComponent(previewId)}`, {
      method: 'DELETE',
      signal: AbortSignal.timeout(10000),
      headers: {
        'x-slightnudge-token': token,
      },
    });
    return res.ok;
  } catch {
    return false;
  }
}

export interface UndoContext { repositoryId?: string; sourcePath?: string; previewId?: string; editId?: string }
export interface UndoResult { success: boolean; message?: string; error?: string; code?: string; editId?: string; sourceCurrent?: boolean }

export interface ChangeSetResult {
  success: boolean; transactionId: string; state?: string; code?: string; error?: string; sourceCurrent?: boolean;
  members?: { previewId: string; filePath: string; sourcePath?: string; editId: string; written: boolean }[];
}
/** Lost write responses trigger status reads only, never an automatic write retry. */
export async function changeSetAPI(operation: 'save'|'status'|'undo', transactionId: string, members: {previewId:string;filePath:string}[], repositoryId?: string): Promise<ChangeSetResult> {
  try {
    let token = await getClientSessionToken();
    const timeout = operation === 'status' ? 15000 : 45000;
    const request = () => fetch('/api/slightnudge/change-set', { method:'POST', signal:AbortSignal.timeout(timeout), headers:{'content-type':'application/json','x-slightnudge-token':token},body:JSON.stringify({operation,transactionId,repositoryId,...(operation==='save'?{members}:{})}) });
    let response=await request();
    if(response.status===403&&operation==='status'){token=await getClientSessionToken(true);response=await request();}
    const data=await readApiJson(response);
    if(response.status===403)return {success:false,transactionId,code:'GROUP_AUTH_DENIED',error:'The change-set request was denied before writing. Reconnect, then explicitly retry.'};
    if (isEditorBillingDenial(data.code)) return { ...data, transactionId };
    if(response.status>=500&&operation!=='status')return changeSetAPI('status',transactionId,[],repositoryId);
    return {...data,transactionId};
  }catch(error){
    if(operation!=='status'){const outcome=await changeSetAPI('status',transactionId,[],repositoryId);return outcome.success?outcome:{...outcome,error:(outcome.error||'')+apiResponseDiagnostic(error)};}
    return {success:false,transactionId,code:'GROUP_UNCERTAIN',error:'The change-set outcome is not confirmed. Check its status before continuing.'+apiResponseDiagnostic(error)};
  }
}
const uncertainUndos = new Set<string>();
const undoKey = (filePath: string | undefined, context: UndoContext) => JSON.stringify([filePath || '', context.repositoryId || '', context.sourcePath || '', context.previewId || '', context.editId || '']);

export async function checkUndoOutcomeAPI(filePath?: string, context: UndoContext = {}): Promise<UndoResult> {
  if (!context.previewId) return { success: false, code: 'UNDO_TARGET_REQUIRED', error: 'Choose the accepted edit to undo.' };
  const key = undoKey(filePath, context);
  let diagnostic = '';
  try {
    let token = await getClientSessionToken();
    const lookup = () => fetch('/api/slightnudge/undo/status', {
      method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(10000),
      headers: { 'Content-Type': 'application/json', 'x-slightnudge-token': token },
      body: JSON.stringify({ filePath, ...context }),
    });
    let response = await lookup();
    if (response.status === 403) { token = await getClientSessionToken(true); response = await lookup(); }
    const data = await readApiJson(response);
    if (response.ok && data.success === true && (!data.previewId || data.previewId === context.previewId)) {
      uncertainUndos.delete(key);
      return { success: true, editId: data.editId, message: data.message, sourceCurrent: data.sourceCurrent };
    }
    if (data.code === 'UNDO_NOT_APPLIED') { uncertainUndos.delete(key); return { success: false, code: data.code, error: data.error }; }
    if (['UNDO_RECOVERY_REQUIRED', 'OUTCOME_SCOPE_MISMATCH', 'UNDO_UNKNOWN', 'UNDO_TARGET_CHANGED'].includes(data.code)) {
      uncertainUndos.add(key); return { success: false, code: data.code, error: data.error };
    }
  } catch (error) { diagnostic = apiResponseDiagnostic(error); /* No failed lookup proves that Undo did not write. */ }
  uncertainUndos.add(key);
  return { success: false, code: 'UNDO_UNCERTAIN', error: 'Undo status is unconfirmed. Check Undo status before continuing; Undo will not be sent again.' + diagnostic };
}

export async function undoEditAPI(filePath?: string, context: UndoContext = {}): Promise<UndoResult> {
  if (!context.previewId) return { success: false, code: 'UNDO_TARGET_REQUIRED', error: 'Choose the accepted edit to undo.' };
  const key = undoKey(filePath, context);
  if (uncertainUndos.has(key)) return checkUndoOutcomeAPI(filePath, context);
  let token: string;
  try { token = await getClientSessionToken(); }
  catch (error) { return { success: false, code: 'AUTH_REQUIRED', error: 'Could not authorize Undo.' + apiResponseDiagnostic(error) }; }
  if (!token) return { success: false, code: 'AUTH_REQUIRED', error: 'Could not authorize Undo. Please try again.' };
  uncertainUndos.add(key);
  try {
    const res = await fetch('/api/slightnudge/undo', {
      signal: AbortSignal.timeout(15000),
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-slightnudge-token': token,
      },
      body: JSON.stringify({ filePath, ...context }),
    });
    const data = await readApiJson(res);
    if (res.status === 403) {
      uncertainUndos.delete(key); await getClientSessionToken(true);
      return { success: false, code: 'AUTH_REQUIRED', error: 'Undo was denied before writing. Explicitly retry it after checking the connection.' };
    }
    if (!res.ok || !data.success) {
      if (res.status >= 500 || data.success !== false || ['UNDO_UNCERTAIN', 'UNDO_RECOVERY_REQUIRED'].includes(data.code)) return checkUndoOutcomeAPI(filePath, context);
      uncertainUndos.delete(key);
      return { success: false, code: data.code, error: data.error || data.message || 'There is no visual edit to undo.' };
    }
    uncertainUndos.delete(key);
    return { success: true, editId: data.editId, message: data.message, sourceCurrent: data.sourceCurrent };
  } catch (error) {
    const outcome = await checkUndoOutcomeAPI(filePath, context);
    return outcome.success ? outcome : { ...outcome, error: (outcome.error || '') + apiResponseDiagnostic(error) };
  }
}

// ---------------------------------------------------------------------------
// Client-Side Ordered Operation Queue (FIFO per file, non-blocking UI)
// ---------------------------------------------------------------------------

export interface QueueNotification {
  status: 'idle' | 'saving' | 'saved' | 'error';
  isSaving: boolean;
  activeCount: number;
  pendingCount: number;
  message?: string;
}

export type QueueStateListener = (notification: QueueNotification) => void;

interface PendingQueueItem<T = any> {
  id: string;
  filePath: string;
  op: () => Promise<T>;
  resolve: (value: T | PromiseLike<T>) => void;
  reject: (reason?: any) => void;
  onRollback?: () => void;
  cancelled?: boolean;
}

const fileQueues = new Map<string, PendingQueueItem[]>();
const fileActive = new Map<string, boolean>();
const queueListeners = new Set<QueueStateListener>();
let currentQueueStatus: 'idle' | 'saving' | 'saved' | 'error' = 'idle';
let currentStatusMessage: string | undefined;
let savedResetTimer: ReturnType<typeof setTimeout> | null = null;

function getTotalPending(): number {
  let count = 0;
  for (const queue of fileQueues.values()) {
    count += queue.length;
  }
  return count;
}

function getTotalActive(): number {
  let count = 0;
  for (const active of fileActive.values()) {
    if (active) count++;
  }
  return count;
}

function broadcastQueueState(
  overrideStatus?: 'idle' | 'saving' | 'saved' | 'error',
  message?: string
) {
  const activeCount = getTotalActive();
  const pendingCount = getTotalPending();
  const isSaving = activeCount > 0 || pendingCount > 0;

  if (overrideStatus) {
    currentQueueStatus = overrideStatus;
  } else if (isSaving) {
    currentQueueStatus = 'saving';
  }

  if (message !== undefined) {
    currentStatusMessage = message;
  }

  const notification: QueueNotification = {
    status: currentQueueStatus,
    isSaving,
    activeCount,
    pendingCount,
    message: currentStatusMessage,
  };

  for (const listener of queueListeners) {
    try {
      listener(notification);
    } catch (err) {
      console.error('Queue listener error:', err);
    }
  }
}

export function subscribeQueueState(listener: QueueStateListener): () => void {
  queueListeners.add(listener);
  const activeCount = getTotalActive();
  const pendingCount = getTotalPending();
  listener({
    status: currentQueueStatus,
    isSaving: activeCount > 0 || pendingCount > 0,
    activeCount,
    pendingCount,
    message: currentStatusMessage,
  });
  return () => {
    queueListeners.delete(listener);
  };
}

export function getFileQueueStatus(filePath?: string): { inFlight: boolean; queuedCount: number } {
  if (filePath) {
    return {
      inFlight: Boolean(fileActive.get(filePath)),
      queuedCount: fileQueues.get(filePath)?.length || 0,
    };
  }
  return {
    inFlight: getTotalActive() > 0,
    queuedCount: getTotalPending(),
  };
}

export function waitForAllFileOperations(timeoutMs = 5000): Promise<boolean> {
  if (getTotalActive() === 0 && getTotalPending() === 0) return Promise.resolve(true);
  return new Promise<boolean>(resolve => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let unsub: (() => void) | null = null;
    const done = (drained: boolean) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      unsub?.();
      resolve(drained);
    };
    timer = setTimeout(() => done(false), timeoutMs);
    unsub = subscribeQueueState(state => {
      if (state.activeCount === 0 && state.pendingCount === 0) done(true);
    });
  });
}

export function cancelPendingFileOperations(filePath: string): number {
  const queue = fileQueues.get(filePath);
  if (!queue || queue.length === 0) return 0;
  const count = queue.length;
  while (queue.length > 0) {
    const item = queue.shift()!;
    item.cancelled = true;
    item.reject(new Error(`Operation cancelled on ${filePath}`));
  }
  fileQueues.delete(filePath);
  broadcastQueueState();
  return count;
}

async function processFileQueue(filePath: string) {
  if (savedResetTimer) {
    clearTimeout(savedResetTimer);
    savedResetTimer = null;
  }

  while (true) {
    const queue = fileQueues.get(filePath);
    if (!queue || queue.length === 0) {
      fileActive.delete(filePath);
      break;
    }

    const item = queue.shift()!;
    if (item.cancelled) {
      item.reject(new Error(`Operation cancelled on ${filePath}`));
      continue;
    }

    broadcastQueueState('saving');

    try {
      const result = await item.op();
      item.resolve(result);
    } catch (err: any) {
      try {
        item.onRollback?.();
      } catch (rbErr) {
        console.error('Queue rollback callback failed:', rbErr);
      }
      item.reject(err);
      broadcastQueueState('error', err?.message || 'Save failed');
    }
  }

  if (getTotalActive() === 0 && getTotalPending() === 0) {
    broadcastQueueState('saved', 'Saved');
    if (savedResetTimer) clearTimeout(savedResetTimer);
    savedResetTimer = setTimeout(() => {
      if (getTotalActive() === 0 && getTotalPending() === 0) {
        broadcastQueueState('idle');
      }
    }, 1500);
  }
}

export function enqueueFileOperation<T>(
  filePath: string,
  op: () => Promise<T>,
  options?: {
    onRollback?: () => void;
    description?: string;
  }
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let queue = fileQueues.get(filePath);
    if (!queue) {
      queue = [];
      fileQueues.set(filePath, queue);
    }

    const item: PendingQueueItem<T> = {
      id: Math.random().toString(36).slice(2),
      filePath,
      op,
      resolve,
      reject,
      onRollback: options?.onRollback,
    };

    queue.push(item);

    if (!fileActive.get(filePath)) {
      fileActive.set(filePath, true);
      void processFileQueue(filePath);
    } else {
      broadcastQueueState();
    }
  });
}

