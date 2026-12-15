'use client';
import { readApiJson } from '@/lib/slightnudge/api-response';


import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { getClientSessionToken } from '@/lib/slightnudge/client';
import { hasVisibleBackgroundOrBorder } from '@/lib/editor/capabilities';
import type { CanvasLayer, CanvasRenderPatch, CanvasTextEdit, DirectLayoutGesture, SerializedTransformFrame } from '@/lib/slightnudge/source-canvas-contract';
import { SOURCE_CANVAS_BRIDGE_REVISION, SOURCE_CANVAS_PROTOCOL } from '@/lib/slightnudge/source-canvas-contract';
import { isDesktopGestureEvent, type DesktopGestureEvent, type DesktopGestureModel } from '@/lib/slightnudge/desktop-gesture-contract';
import windowStyles from './source-window.module.css';
import canvasStyles from './imported-canvas.module.css';
import { findSourceElementInDocument, getIframeArtboardOffset } from './direct-manipulation-engine';
import { nativeSelectionOutline, parseBorderRadius, positionResizeHandles, roundedSelectionOutline } from './selection-style';
import type { HorizontalResizeLayout } from '@/lib/editor/geometry/resize-measurement';
export { getIframeArtboardOffset };

const bridgeHandshakeGraceMs = 25000;

export interface SourceSelection {
  canMeasureResize?: boolean;
  sourceSizeEditable?: boolean;
  sourceNative?: boolean;
  sourceMappedLink?: boolean;
  directChildCount?: number;
  resizeDeferred?: boolean;
  resizeLayout?: HorizontalResizeLayout;
  resizedWidth?: number;
  resizedHeight?: number;
  resizeLimited?: boolean;
  resizeCssWidth?: number;
  resizeCssHeight?: number;
  renderPatches?: CanvasRenderPatch[];
  key?: string; parentKey?: string; name?: string;
  path: string; line: number; column: number; tagName: string; elementId?: string; instance?: string; revision?: string;
  className: string; textContent: string; hasNonTextChildren?: boolean; computed: Record<string, string>; inlineTranslate?: string;
  hasInspectableButtonPart?: boolean;
  inlineTextEditable?: boolean;
  formattedTextEditable?: boolean;
  textRangeSelectable?: boolean;
  textCommit?: { text: string; textSegments?: CanvasTextEdit };
  inlineSpanRange?: { start: number; end: number; text: string; spanClassName?: string | null };
  styleVerified?: boolean;
  textOverflowsBox?: boolean;
  textColorEditable?: boolean;
  itemIndex?: number; itemVariant?: number; itemLabel?: boolean;
  visible?: boolean;
  projected?: boolean;
  nativeOutline?: boolean;
  prefersDark?: boolean;
  attributes?: Record<string, string | null>;
  rect: { top: number; left: number; width: number; height: number };
  surroundingTextRects?: SourceSelection['rect'][];
  transformChain?: SerializedTransformFrame[];
}

function sanitizeTransformChain(raw: unknown): SerializedTransformFrame[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const result: SerializedTransformFrame[] = [];
  const cap = Math.min(raw.length, 64);
  for (let i = 0; i < cap; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const f = item as Record<string, unknown>;
    if (
      typeof f.offsetX !== 'number' || !Number.isFinite(f.offsetX) ||
      typeof f.offsetY !== 'number' || !Number.isFinite(f.offsetY) ||
      typeof f.width !== 'number' || !Number.isFinite(f.width) || f.width < 0 ||
      typeof f.height !== 'number' || !Number.isFinite(f.height) || f.height < 0 ||
      typeof f.scrollLeft !== 'number' || !Number.isFinite(f.scrollLeft) ||
      typeof f.scrollTop !== 'number' || !Number.isFinite(f.scrollTop)
    ) continue;
    result.push({
      offsetX: f.offsetX,
      offsetY: f.offsetY,
      width: f.width,
      height: f.height,
      scrollLeft: f.scrollLeft,
      scrollTop: f.scrollTop,
      translate: typeof f.translate === 'string' && f.translate.length <= 512 ? f.translate : undefined,
      rotate: typeof f.rotate === 'string' && f.rotate.length <= 512 ? f.rotate : undefined,
      scale: typeof f.scale === 'string' && f.scale.length <= 512 ? f.scale : undefined,
      transform: typeof f.transform === 'string' && f.transform.length <= 512 ? f.transform : undefined,
      transformOriginX: typeof f.transformOriginX === 'number' && Number.isFinite(f.transformOriginX) ? f.transformOriginX : undefined,
      transformOriginY: typeof f.transformOriginY === 'number' && Number.isFinite(f.transformOriginY) ? f.transformOriginY : undefined,
    });
  }
  return result.length > 0 ? result : undefined;
}

function positionPreviewOutline(wrapper: HTMLDivElement, { top, left, width, height }: SourceSelection['rect']) {
  if (parseFloat(wrapper.style.top) !== top) wrapper.style.top = `${top}px`;
  if (parseFloat(wrapper.style.left) !== left) wrapper.style.left = `${left}px`;
  if (parseFloat(wrapper.style.width) !== width) wrapper.style.width = `${width}px`;
  if (parseFloat(wrapper.style.height) !== height) wrapper.style.height = `${height}px`;
}

function syncMovePlacement(wrapper: HTMLElement | null, iframe: HTMLIFrameElement | null, viewportRect?: SourceSelection['rect']) {
  if (!wrapper || !iframe) return;
  const anchor = wrapper.querySelector<HTMLElement>('[data-sn-move-anchor="true"]');
  if (!anchor) return;
  const frameBox = iframe.getBoundingClientRect();
  const canvasBox = wrapper.closest('[data-canvas-stage], [data-editor-canvas]')?.getBoundingClientRect() ?? frameBox;
  const scale = iframe.clientWidth ? frameBox.width / iframe.clientWidth : 0;
  const selectionBox = viewportRect && scale > 0 ? {
    top: frameBox.top + viewportRect.top * scale,
    left: frameBox.left + viewportRect.left * scale,
    right: frameBox.left + (viewportRect.left + viewportRect.width) * scale,
  } : wrapper.getBoundingClientRect();
  const clearance = selectionBox.top - Math.max(frameBox.top, canvasBox.top);
  const placement = clearance < Number(anchor.dataset.moveAboveClearance ?? 42) ? 'below' : 'above';

  const visibleLeft = Math.max(selectionBox.left, canvasBox.left, frameBox.left);
  const visibleRight = Math.min(selectionBox.right, canvasBox.right, frameBox.right);
  const shift = visibleRight > visibleLeft ? (visibleLeft + visibleRight - selectionBox.left - selectionBox.right) / 2 : 0;
  const offset = Math.abs(shift) > .01 && scale > 0 ? `${(shift / scale).toFixed(2)}px` : '';

  // Keep the grip on its current edge while a pointer is held.
  const gesturing = (window as any).__slightnudge_gesture_active || (window as any).__slightnudge_move_active;
  if (!gesturing && anchor.dataset.movePlacement !== placement) anchor.dataset.movePlacement = placement;
  if (anchor.style.getPropertyValue('--move-center-offset') !== offset) anchor.style.setProperty('--move-center-offset', offset);
}

function paintPreviewOutline(wrapper: HTMLDivElement, { rect, computed }: SourceSelection) {
  const box = wrapper.querySelector<HTMLElement>('[data-sn-selection-box]');
  if (!box) return false;
  if (box.dataset.selectionProjected === 'true') return true;
  if (box.dataset.selectionOriented === 'true') return false;
  const radius = {
    topLeft: computed.borderTopLeftRadius, topRight: computed.borderTopRightRadius,
    bottomRight: computed.borderBottomRightRadius, bottomLeft: computed.borderBottomLeftRadius,
  };
  const paths = box.querySelectorAll(':scope > svg > path');
  if (!paths.length) {
    if (box.dataset.selectionNativeOutline !== 'true') return false;
    positionResizeHandles(box, nativeSelectionOutline(rect.width, rect.height, radius), true, true);
    return true;
  }

  const fontSize = parseFloat(computed.fontSize) || 16;
  const paddedText = box.dataset.selectionArchetype === 'text' && !hasVisibleBackgroundOrBorder(computed);
  const padX = paddedText ? Math.max(4, Math.ceil(fontSize * 0.06)) : 2;
  const padY = paddedText ? Math.max(4, Math.ceil(fontSize * 0.1)) : 2;
  const radii = parseBorderRadius(radius, rect.width, rect.height);
  const outline = roundedSelectionOutline(rect.width, rect.height, radii, padX, padY);
  if (Number(box.dataset.basePadX) !== padX || Number(box.dataset.basePadY) !== padY) {
    box.dataset.basePadX = String(padX);
    box.dataset.basePadY = String(padY);
  }
  for (const path of paths) if (path.getAttribute('d') !== outline.path) path.setAttribute('d', outline.path);
  const move = box.querySelector<HTMLElement>('[data-sn-move-anchor]');
  if (move && move.style.getPropertyValue('--move-outline-padding') !== `${padY}px`) {
    move.style.setProperty('--move-outline-padding', `${padY}px`);
  }
  positionResizeHandles(box, outline, true);
  return true;
}

const outlineStyles = ['fontSize', 'backgroundColor', 'backgroundImage', 'borderWidth', 'borderStyle',
  'borderRadius', 'borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomRightRadius', 'borderBottomLeftRadius'];

function sameOutlineAppearance(a: SourceSelection, b: SourceSelection) {
  return a.revision === b.revision && a.visible === b.visible && a.className === b.className && a.textContent === b.textContent &&
    a.rect.width === b.rect.width && a.rect.height === b.rect.height &&
    outlineStyles.every(property => a.computed[property] === b.computed[property]);
}

function sameOutlineTransform(a: SourceSelection['transformChain'], b: SourceSelection['transformChain']) {
  return a === b || Boolean(a && b && a.length === b.length && a.every((frame, index) => {
    const other = b[index];
    if (frame.rotate !== other.rotate || frame.scale !== other.scale) return false;
    if (frame.transform === other.transform) return true;
    // A CSS transform can encode scroll-linked movement as a matrix rather
    // than the translate property. Its translation does not change the shape.
    try {
      const first = new DOMMatrixReadOnly(frame.transform);
      const second = new DOMMatrixReadOnly(other.transform);
      return first.is2D && second.is2D && first.a === second.a && first.b === second.b && first.c === second.c && first.d === second.d;
    } catch { return false; }
  }));
}


export interface SourceCanvasHandle {
  openWindow(): void;
  command(operation: 'preview' | 'check' | 'discard' | 'verify' | 'verify-style' | 'verify-document' | 'restore' | 'select' | 'catalog' | 'gesture' | 'cancel-gesture' | 'measure-resize' | 'begin-text' | 'cancel-text' | 'finish-text' | 'clear-text-selection' | 'verify-batch' | 'set-mode', selection?: SourceSelection | null, extra?: Record<string, unknown>): Promise<SourceSelection | undefined>;
  sendStyleIntent(id: number, selection?: SourceSelection, styles?: string[][]): void;
  sendGesture?(selection?: SourceSelection | null, extra?: Record<string, unknown>): void;
  cancelGesture(selection?: SourceSelection | null): void;
  scrollViewport?(deltaX: number, deltaY: number, deltaMode: number): void;
  selectAtPoint?(clientX: number, clientY: number): void;
  refresh?(): void;
  reload(selection?: SourceSelection, expectedClass?: string, expectedText?: string, expectedBatch?: CanvasRenderPatch[]): Promise<void>;
  getFrame?(): HTMLIFrameElement | null;
  getDocument?(): Document | null;
  /** Null means the preview supports native gestures but has no model for this selection yet. */
  nativeGestureModelFor(key: string): number | null | undefined;
  syncDesktopGestures(): void;
  updateSelectionRect?(rect: { left: number; top: number; width: number; height: number }, computedFontSize?: string): void;
  updateSelectionRectDirect?(rect: { left?: number; top?: number; width?: number; height?: number }): void;
  updateSelectionTransform?(dx: number, dy: number): void;
  measureNow?(): void;
  syncSelection?(): void;
}

export const SourceProjectCanvas = forwardRef<SourceCanvasHandle, {
  repositoryId?: string; localPageId?: string; hostedPreviewUrl?: string; width: string; blocked: boolean;
  draftRestore?: { label: string; retry?: () => void };
  windowMode?: boolean; canvasViewportHeight?: number; continuousDraft?: boolean; browseMode?: boolean;
  destinationMode?: boolean; onDestination?(selection: SourceSelection): void;
  onLayers?(layers: CanvasLayer[]): void; onGeometry?(selection: SourceSelection, transient?: boolean): void; onReady?(documentId?: string): void; onDisconnect?(): void;
  onViewport?(width: number, initialFontSize?: number): void;
  onViteProject?(isVite: boolean): void;
  onText?(type: string, selection?: SourceSelection, text?: string, shift?: boolean, extra?: any, details?: { started?: boolean; textSegments?: CanvasTextEdit }): void;
  desktopGestures?: Omit<DesktopGestureModel, 'id' | 'clip'>;
  onDesktopGesture?(event: DesktopGestureEvent): boolean | void;
  onContextMenu?(selection: SourceSelection | null, position: { x: number; y: number }): void;
  secondarySelections?: SourceSelection[];
  renderSelection?(selection: SourceSelection): React.ReactNode;
  onSelect(selection: SourceSelection, shiftKey?: boolean): void; onNotice(message: string): void; onClearSelection(): void;
}>(function SourceProjectCanvas({ repositoryId, localPageId, hostedPreviewUrl, width, blocked, draftRestore, windowMode = false, canvasViewportHeight, continuousDraft = false, browseMode = false, destinationMode = false, onDestination, onSelect, onContextMenu, onNotice, onClearSelection, onLayers, onGeometry, onReady, onDisconnect, onViewport, onViteProject, onText, desktopGestures, onDesktopGesture, secondarySelections, renderSelection }, ref) {
  const frame = useRef<HTMLIFrameElement>(null);
  const viewportHeightRef = useRef(canvasViewportHeight);
  viewportHeightRef.current = canvasViewportHeight;
  const [input, setInput] = useState('http://127.0.0.1:3001');
  const initialSession = useRef(typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : '');
  const [url, setUrl] = useState(() => {
    if (typeof window === 'undefined' || repositoryId || hostedPreviewUrl) return '';
    const next = new URL(`/studio/preview/${encodeURIComponent(localPageId || 'fixture-1')}`, window.location.origin);
    next.searchParams.set('__slightnudge_parent', window.location.origin);
    next.searchParams.set('__slightnudge_session', initialSession.current);
    if (!windowMode) next.searchParams.set('__slightnudge_canvas', '1');
    return next.toString();
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const acknowledgedSession = useRef<string | null>(null);
  const documentIdRef = useRef<string | undefined>(undefined);
  const desktopCapability = useRef(false);
  const modelSequence = useRef(0);
  const desktopModel = useRef<{ id: number; key: string; signature: string; clip: string } | null>(null);
  const desktopGesture = useRef<{ modelId: number; pointerId: number } | null>(null);
  const desktopProps = useRef({ model: desktopGestures, receive: onDesktopGesture });
  desktopProps.current = { model: desktopGestures, receive: onDesktopGesture };
  const [pageHeight, setPageHeight] = useState(720);
  const [connectionHost, setConnectionHost] = useState<Element | null>(null);
  useEffect(() => { if (repositoryId && !windowMode) setConnectionHost(document.querySelector('[data-editor-canvas]')); }, [repositoryId, windowMode]);
  const [documentRevision, setDocumentRevision] = useState(0);
  const loadedDocument = useRef<{ session: string | null; at: number } | null>(null);
  const [geometry, setGeometry] = useState<SourceSelection | null>(null);
  const [destination, setDestination] = useState<SourceSelection | null>(null);
  const destinationRef = useRef(destinationMode); destinationRef.current = destinationMode;
  const destinationCallback = useRef(onDestination); destinationCallback.current = onDestination;
  const readyRef = useRef(false);
  const verifyServerText = useRef(false);
  const syncFailed = useRef(false);
  const retriedPreviewRevision = useRef(false);
  const verifyingReload = useRef(false);
  const [canEditSource, setCanEditSource] = useState(false);
  const session = useRef(initialSession.current);
  const documentUrl = useRef('');
  const selected = useRef<SourceSelection | null>(null);
  const selectionBoxRef = useRef<HTMLDivElement>(null);
  const multiOutlineRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const secondaryRef = useRef(secondarySelections); secondaryRef.current = secondarySelections;
  const syncSelectionRef = useRef<(() => void) | null>(null);
  const measureRef = useRef<(() => void) | null>(null);
  const isScrollingRef = useRef(false);
  const scrollSettleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoConnected = useRef(false);
  const modeRef = useRef(browseMode); modeRef.current = browseMode;
  const props = useRef({ blocked, onSelect, onContextMenu, onNotice, onClearSelection, onLayers, onGeometry, onReady, onDisconnect, onViewport, onText }); props.current = { blocked, onSelect, onContextMenu, onNotice, onClearSelection, onLayers, onGeometry, onReady, onDisconnect, onViewport, onText };

  const syncDesktopGestures = useCallback(() => {
    const iframe = frame.current;
    if (!url || !iframe?.contentWindow || !readyRef.current || !desktopCapability.current || desktopGesture.current) return;
    const model = desktopProps.current.model;
    const previous = desktopModel.current;
    let outgoing: DesktopGestureModel | null = null;
    if (model && selected.current?.key === model.key) {
      const viewport = iframe.closest('[data-canvas-stage]') ?? iframe.closest('[data-editor-canvas]');
      const bounds = viewport?.getBoundingClientRect();
      const box = iframe.getBoundingClientRect();
      const visual = model.touch ? window.visualViewport : null;
      const visualLeft = visual?.offsetLeft ?? 0, visualTop = visual?.offsetTop ?? 0;
      const visualRight = visual ? visualLeft + visual.width : window.innerWidth;
      const visualBottom = visual ? visualTop + visual.height : window.innerHeight;
      const left = (Math.max(visualLeft, bounds?.left ?? visualLeft) - box.left) / model.scale;
      const top = (Math.max(visualTop, bounds?.top ?? visualTop) - box.top) / model.scale;
      const right = (Math.min(visualRight, bounds?.right ?? visualRight) - box.left) / model.scale;
      const bottom = (Math.min(visualBottom, bounds?.bottom ?? visualBottom) - box.top) / model.scale;
      const clip = { left: Math.round(left), top: Math.round(top), width: Math.max(0, Math.round(right - left)), height: Math.max(0, Math.round(bottom - top)) };
      const radiusControl = model.toolbarRadius && document.querySelector<HTMLElement>('[data-sn-toolbar-radius]:enabled');
      const radiusBox = radiusControl && getComputedStyle(radiusControl).visibility === 'visible' ? radiusControl.getBoundingClientRect() : null;
      const radiusBounds = radiusBox && radiusBox.width && radiusBox.height ? { left: (radiusBox.left - box.left) / model.scale,
        top: (radiusBox.top - box.top) / model.scale, width: radiusBox.width / model.scale, height: radiusBox.height / model.scale } : undefined;
      const signature = JSON.stringify(model);
      const clipKey = JSON.stringify({ clip, radiusBounds });
      if (previous?.signature === signature && previous.clip === clipKey) return;
      const id = previous?.signature === signature ? previous.id : ++modelSequence.current;
      desktopModel.current = { id, key: model.key, signature, clip: clipKey };
      outgoing = { ...model, id, clip, toolbarRadius: model.toolbarRadius && { ...model.toolbarRadius, bounds: radiusBounds } };
    } else {
      if (!previous) return;
      desktopModel.current = null;
    }
    iframe.contentWindow.postMessage({ channel: 'slightnudge', session: session.current, type: 'source-edit', operation: 'desktop-gesture-controls',
      documentId: documentIdRef.current, model: outgoing }, new URL(url).origin);
  }, [url]);

  useLayoutEffect(() => { syncDesktopGestures(); });

  const touchGestures = Boolean(desktopGestures?.touch);
  useEffect(() => {
    if (!ready) return;
    let animation = 0;
    const schedule = () => {
      if (!animation) animation = requestAnimationFrame(() => { animation = 0; syncDesktopGestures(); });
    };
    window.addEventListener('scroll', schedule, { passive: true, capture: true });
    window.addEventListener('resize', schedule, { passive: true });
    window.addEventListener('slightnudge:selection-synced', schedule);
    const visual = touchGestures ? window.visualViewport : null;
    visual?.addEventListener('scroll', schedule, { passive: true });
    visual?.addEventListener('resize', schedule, { passive: true });
    return () => {
      cancelAnimationFrame(animation);
      window.removeEventListener('scroll', schedule, true);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('slightnudge:selection-synced', schedule);
      visual?.removeEventListener('scroll', schedule);
      visual?.removeEventListener('resize', schedule);
    };
  }, [ready, syncDesktopGestures, touchGestures]);
  const requests = useRef(new Map<string, { operation: Parameters<SourceCanvasHandle['command']>[0]; resolve(selection?: SourceSelection): void; reject(error: Error): void; timer: ReturnType<typeof setTimeout> }>());
  const rejectPendingCommands = useCallback((reason: string) => {
    for (const request of requests.current.values()) {
      clearTimeout(request.timer);
      request.reject(new Error(reason));
    }
    requests.current.clear();
  }, []);
  const disconnectPreview = useCallback(() => {
    const wasReady = readyRef.current;
    desktopCapability.current = false;
    desktopModel.current = null;
    desktopGesture.current = null;
    readyRef.current = false;
    setReady(false);
    rejectPendingCommands('The preview connection changed. Try again when it reconnects.');
    if (wasReady) props.current.onDisconnect?.();
  }, [rejectPendingCommands]);
  const refreshPreview = useCallback(() => {
    const nextSession = crypto.randomUUID();
    session.current = nextSession;
    disconnectPreview();
    setUrl(current => {
      if (!current) return current;
      const next = new URL(documentUrl.current || current);
      next.searchParams.set('__slightnudge_parent', window.location.origin);
      next.searchParams.set('__slightnudge_session', nextSession);
      next.searchParams.set('__slightnudge_refresh', nextSession);
      if (continuousDraft) next.searchParams.set('__slightnudge_draft', '1');
      if (!windowMode) next.searchParams.set('__slightnudge_canvas', '1');
      else next.searchParams.delete('__slightnudge_canvas');
      return next.toString();
    });
  }, [continuousDraft, windowMode, disconnectPreview]);
  useEffect(() => {
    if (repositoryId || windowMode || !ready) return;
    const iframe = frame.current, doc = iframe?.contentDocument;
    const root = doc?.querySelector<HTMLElement>('[data-source-canvas-root]');
    if (!iframe || !doc || !root) return;
    let animation = 0, active = true;
    const oldOverflow = doc.documentElement.style.overflow;
    doc.documentElement.style.overflow = 'hidden';
    const measure = () => {
      if (typeof window !== 'undefined' && (window as any).__slightnudge_gesture_active) return;
      cancelAnimationFrame(animation);
      animation = requestAnimationFrame(() => {
        if (!active) return;
        if (typeof window !== 'undefined' && (window as any).__slightnudge_gesture_active) return;
        const height = Math.max(240, Math.min(60000, Math.ceil(Math.max(root.scrollHeight, root.getBoundingClientRect().height))));
        setPageHeight(previous => Math.abs(previous - height) < 2 ? previous : height);
        syncSelectionRef.current?.();
      });
    };
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const box = iframe.getBoundingClientRect();
      const scale = iframe.clientWidth > 0 ? box.width / iframe.clientWidth : 1;
      iframe.dispatchEvent(new CustomEvent('slightnudge:canvas-wheel', { bubbles: true, detail: { deltaX: event.deltaX, deltaY: event.deltaY, deltaMode: event.deltaMode, ctrlKey: event.ctrlKey, metaKey: event.metaKey, clientX: box.left + event.clientX * scale, clientY: box.top + event.clientY * scale } }));
    };
    measureRef.current = measure;
    const observer = new ResizeObserver(measure); observer.observe(root);
    const changes = new MutationObserver(measure); changes.observe(root, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'style'] });
    doc.addEventListener('load', measure, true); doc.addEventListener('wheel', wheel, { passive: false });
    void doc.fonts.ready.then(measure); measure();
    return () => { measureRef.current = null; active = false; cancelAnimationFrame(animation); observer.disconnect(); changes.disconnect(); doc.removeEventListener('load', measure, true); doc.removeEventListener('wheel', wheel); doc.documentElement.style.overflow = oldOverflow; };
  }, [url, ready, repositoryId, windowMode, documentRevision]);

  useEffect(() => {
    if (!ready || !frame.current) return;
    const cw = frame.current.contentWindow;
    const cd = frame.current.contentDocument;
    if (!cd) return; // Imported previews send their measured geometry through the bridge.
    const mainCanvas = document.querySelector('main[data-editor-canvas]');
    const stageEl = frame.current.closest?.('[data-canvas-stage]') || document.querySelector('[data-canvas-stage]');

    let observedEl: HTMLElement | null = null;
    let observedKey: string | undefined = undefined;
    let targetObserver: ResizeObserver | null = null;
    let mutationObserver: MutationObserver | null = null;
    let lastSyncTop = NaN;
    let lastSyncLeft = NaN;
    let lastSyncWidth = NaN;
    let lastSyncHeight = NaN;
    let lastSyncFontSize = '';
    let lastSyncRadiusKey = '';
    let lastSyncHasBox = false;
    let lastSyncedHalo: Element | null = null;
    let needsStyleCheck = true;
    let forceNextGeometryNotify = false;

    const syncSecondaryOutlines = (doc: Document, offsetTop: number, offsetLeft: number) => {
      const secs = secondaryRef.current;
      if (!secs || secs.length === 0) return;
      for (const sec of secs) {
        const key = `multi-${sec.key || `${sec.path}:${sec.line}:${sec.column}`}`;
        const el = multiOutlineRefs.current[key];
        if (!el) continue;
        const secNode = findSourceElementInDocument(doc, sec);
        if (!secNode || !secNode.isConnected) continue;
        const r = secNode.getBoundingClientRect();
        el.style.top = `${r.top + offsetTop}px`;
        el.style.left = `${r.left + offsetLeft}px`;
        el.style.width = `${r.width}px`;
        el.style.height = `${r.height}px`;
      }
    };

    const syncSelectionPosition = () => {
      // The preview is already measuring and painting its own live controls.
      if (desktopGesture.current || (!selectionBoxRef.current && !secondaryRef.current?.length)) return;
      if (typeof window !== 'undefined' && ((window as any).__slightnudge_gesture_active || (window as any).__slightnudge_move_active)) return;
      const forceGeometryNotify = forceNextGeometryNotify;
      forceNextGeometryNotify = false;
      const doc = frame.current?.contentDocument;
      if (doc && secondaryRef.current?.length) {
        const { offsetTop: secOffTop, offsetLeft: secOffLeft } = getIframeArtboardOffset(frame.current);
        syncSecondaryOutlines(doc, secOffTop, secOffLeft);
      }
      if (doc && selected.current) {
        const selectionKey = selected.current.key;
        const targetEl = (observedEl && observedEl.isConnected && selectionKey && observedKey === selectionKey)
          ? observedEl
          : findSourceElementInDocument(doc, selected.current);
        if (targetEl && targetEl.isConnected && selectionBoxRef.current) {
          if (targetEl !== observedEl || observedKey !== selectionKey) {
            targetObserver?.disconnect();
            mutationObserver?.disconnect();
            observedEl = targetEl;
            observedKey = selectionKey;
            needsStyleCheck = true;
            lastSyncedHalo = null;
            targetObserver = new ResizeObserver(() => {
              needsStyleCheck = true;
              forceNextGeometryNotify = true;
              syncSelectionPosition();
            });
            targetObserver.observe(targetEl);
            if (targetEl.parentElement) targetObserver.observe(targetEl.parentElement);

            mutationObserver = new MutationObserver(() => {
              needsStyleCheck = true;
              forceNextGeometryNotify = true;
              syncSelectionPosition();
            });
            mutationObserver.observe(targetEl, {
              characterData: true,
              childList: true,
              subtree: true,
              attributes: true,
              attributeFilter: ['style', 'class'],
            });
          }
          const r = targetEl.getBoundingClientRect();
          const { offsetTop, offsetLeft } = getIframeArtboardOffset(frame.current);
          const top = r.top + offsetTop;
          const left = r.left + offsetLeft;
          const liveW = r.width;
          const liveH = r.height;
          const boxEl = selectionBoxRef.current;
          const halo = boxEl.querySelector('path[class*="outlineHalo"]');
          const haloRemounted = halo !== lastSyncedHalo;
          const domTop = parseFloat(boxEl.style.top);
          const domLeft = parseFloat(boxEl.style.left);
          const domW = parseFloat(boxEl.style.width);
          const domH = parseFloat(boxEl.style.height);
          const domDesynced =
            !Number.isFinite(domTop) || Math.abs(domTop - top) >= 0.25 ||
            !Number.isFinite(domLeft) || Math.abs(domLeft - left) >= 0.25 ||
            !Number.isFinite(domW) || Math.abs(domW - liveW) >= 0.25 ||
            !Number.isFinite(domH) || Math.abs(domH - liveH) >= 0.25 ||
            boxEl.style.transform !== '';
          if (
            !needsStyleCheck &&
            !haloRemounted &&
            !domDesynced &&
            !forceGeometryNotify &&
            Math.abs(top - lastSyncTop) < 0.25 &&
            Math.abs(left - lastSyncLeft) < 0.25 &&
            Math.abs(liveW - lastSyncWidth) < 0.25 &&
            Math.abs(liveH - lastSyncHeight) < 0.25
          ) {
            syncMovePlacement(boxEl, frame.current);
            return;
          }
          needsStyleCheck = false;
          const liveComputed = targetEl.ownerDocument?.defaultView?.getComputedStyle(targetEl);
          const fontSizeCss = liveComputed?.fontSize || selected.current.computed?.fontSize || '16px';
          const fontSizeChanged = fontSizeCss !== lastSyncFontSize || fontSizeCss !== selected.current.computed?.fontSize;
          const rTl = liveComputed?.borderTopLeftRadius || '0px';
          const rTr = liveComputed?.borderTopRightRadius || '0px';
          const rBr = liveComputed?.borderBottomRightRadius || '0px';
          const rBl = liveComputed?.borderBottomLeftRadius || '0px';
          const radiusKey = `${rTl}|${rTr}|${rBr}|${rBl}`;
          const radiusChanged = radiusKey !== lastSyncRadiusKey;
          const hasBgColor = Boolean(liveComputed?.backgroundColor && liveComputed.backgroundColor !== 'rgba(0, 0, 0, 0)' && liveComputed.backgroundColor !== 'transparent');
          const hasBgImage = Boolean(liveComputed?.backgroundImage && liveComputed.backgroundImage !== 'none');
          const hasBg = hasBgColor || hasBgImage;
          const hasSideBorder = (w?: string, s?: string) =>
            Boolean(parseFloat(w || '0') > 0 && s && s !== 'none' && s !== 'hidden');
          const hasBorder = Boolean(
            hasSideBorder(liveComputed?.borderTopWidth, liveComputed?.borderTopStyle ?? liveComputed?.borderStyle) ||
            hasSideBorder(liveComputed?.borderRightWidth, liveComputed?.borderRightStyle ?? liveComputed?.borderStyle) ||
            hasSideBorder(liveComputed?.borderBottomWidth, liveComputed?.borderBottomStyle ?? liveComputed?.borderStyle) ||
            hasSideBorder(liveComputed?.borderLeftWidth, liveComputed?.borderLeftStyle ?? liveComputed?.borderStyle)
          );
          const hasBox = hasBg || hasBorder;
          const boxChromeChanged = hasBox !== lastSyncHasBox;
          const positionChanged = Math.abs(top - lastSyncTop) >= 0.25 || Math.abs(left - lastSyncLeft) >= 0.25;

          lastSyncTop = top;
          lastSyncLeft = left;
          lastSyncWidth = liveW;
          lastSyncHeight = liveH;
          lastSyncFontSize = fontSizeCss;
          lastSyncRadiusKey = radiusKey;
          lastSyncHasBox = hasBox;
          const oldRect = selected.current.rect;
          const newRect = { top, left, width: liveW, height: liveH };
          boxEl.style.top = `${top}px`;
          boxEl.style.left = `${left}px`;
          boxEl.style.width = `${liveW}px`;
          boxEl.style.height = `${liveH}px`;
          boxEl.style.transform = '';
          syncMovePlacement(boxEl, frame.current);

          const sizeChanged = !oldRect || Math.abs(liveW - oldRect.width) > 0.25 || Math.abs(liveH - oldRect.height) > 0.25;
          const nextSelection: SourceSelection = {
            ...selected.current,
            rect: newRect,
            computed: (fontSizeChanged || radiusChanged || boxChromeChanged)
              ? {
                  ...selected.current.computed,
                  fontSize: fontSizeCss,
                  backgroundColor: liveComputed?.backgroundColor || selected.current.computed?.backgroundColor,
                  backgroundImage: liveComputed?.backgroundImage || selected.current.computed?.backgroundImage,
                  borderStyle: liveComputed?.borderStyle || selected.current.computed?.borderStyle,
                  borderWidth: liveComputed?.borderTopWidth || selected.current.computed?.borderWidth,
                  borderTopWidth: liveComputed?.borderTopWidth || selected.current.computed?.borderTopWidth,
                  borderRightWidth: liveComputed?.borderRightWidth || selected.current.computed?.borderRightWidth,
                  borderBottomWidth: liveComputed?.borderBottomWidth || selected.current.computed?.borderBottomWidth,
                  borderLeftWidth: liveComputed?.borderLeftWidth || selected.current.computed?.borderLeftWidth,
                  borderTopStyle: liveComputed?.borderTopStyle || selected.current.computed?.borderTopStyle,
                  borderRightStyle: liveComputed?.borderRightStyle || selected.current.computed?.borderRightStyle,
                  borderBottomStyle: liveComputed?.borderBottomStyle || selected.current.computed?.borderBottomStyle,
                  borderLeftStyle: liveComputed?.borderLeftStyle || selected.current.computed?.borderLeftStyle,
                  borderRadius: liveComputed?.borderRadius || selected.current.computed?.borderRadius,
                  borderTopLeftRadius: rTl,
                  borderTopRightRadius: rTr,
                  borderBottomRightRadius: rBr,
                  borderBottomLeftRadius: rBl,
                }
              : selected.current.computed,
          };
          if (sizeChanged || fontSizeChanged || radiusChanged || boxChromeChanged || haloRemounted) {
            paintPreviewOutline(boxEl, nextSelection);
          }
          lastSyncedHalo = halo;
          selected.current = nextSelection;
          if (positionChanged || sizeChanged || fontSizeChanged || radiusChanged || boxChromeChanged || domDesynced) {
            window.dispatchEvent(new Event('slightnudge:selection-synced'));
          }
          // Never re-render React on pure scroll top/left deltas — only sync React when geometry dimensions, radius, or styles changed.
          if (
            forceGeometryNotify ||
            fontSizeChanged ||
            radiusChanged ||
            boxChromeChanged ||
            !oldRect ||
            Math.abs(oldRect.width - newRect.width) > 0.5 ||
            Math.abs(oldRect.height - newRect.height) > 0.5
          ) {
            setGeometry(prev => (prev ? {
              ...prev,
              rect: newRect,
              computed: nextSelection.computed,
            } : prev));
            props.current.onGeometry?.(nextSelection);
          }
        }
      }
    };
    syncSelectionRef.current = () => {
      forceNextGeometryNotify = true;
      syncSelectionPosition();
    };

    let rafId = 0;
    const continuousSync = () => {
      syncSelectionPosition();
      rafId = requestAnimationFrame(continuousSync);
    };
    rafId = requestAnimationFrame(continuousSync);

    const onScroll = () => {
      if (desktopGesture.current) return;
      if (typeof window !== 'undefined' && (window as any).__slightnudge_gesture_active) return;
      isScrollingRef.current = true;
      syncSelectionPosition();

      if (scrollSettleTimer.current) clearTimeout(scrollSettleTimer.current);

      scrollSettleTimer.current = setTimeout(() => {
        isScrollingRef.current = false;
        if (desktopGesture.current) return;
        if (selected.current) {
          const doc = frame.current?.contentDocument;
          const targetEl = doc ? findSourceElementInDocument(doc, selected.current) : null;
          if (targetEl && targetEl.isConnected) {
            const r = targetEl.getBoundingClientRect();
            const { offsetTop, offsetLeft } = getIframeArtboardOffset(frame.current);
            const top = r.top + offsetTop;
            const left = r.left + offsetLeft;
            const updated = {
              ...selected.current,
              rect: { top, left, width: r.width, height: r.height },
            };
            selected.current = updated;
            setGeometry(prev => {
              if (!prev) return updated;
              if (
                prev.key === updated.key &&
                Math.abs(prev.rect.top - updated.rect.top) < 0.5 &&
                Math.abs(prev.rect.left - updated.rect.left) < 0.5 &&
                Math.abs(prev.rect.width - updated.rect.width) < 0.5 &&
                Math.abs(prev.rect.height - updated.rect.height) < 0.5
              ) {
                return prev;
              }
              return updated;
            });
            props.current.onGeometry?.(updated);
          }
        }
      }, 150);
    };

    try {
      cw?.addEventListener('scroll', onScroll, { passive: true });
      cw?.addEventListener('resize', onScroll, { passive: true });
    } catch { }
    try {
      cd?.addEventListener('scroll', onScroll, { passive: true });
    } catch { }
    if (mainCanvas) {
      mainCanvas.addEventListener('scroll', onScroll, { passive: true });
    }
    if (stageEl) {
      stageEl.addEventListener('scroll', onScroll, { passive: true });
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });

    return () => {
      cancelAnimationFrame(rafId);
      targetObserver?.disconnect();
      mutationObserver?.disconnect();
      observedEl = null;
      syncSelectionRef.current = null;
      try {
        cw?.removeEventListener('scroll', onScroll);
        cw?.removeEventListener('resize', onScroll);
      } catch { }
      try {
        cd?.removeEventListener('scroll', onScroll);
      } catch { }
      if (mainCanvas) {
        mainCanvas.removeEventListener('scroll', onScroll);
      }
      if (stageEl) {
        stageEl.removeEventListener('scroll', onScroll);
      }
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (scrollSettleTimer.current) clearTimeout(scrollSettleTimer.current);
    };
  }, [ready, url, documentRevision]);

  useLayoutEffect(() => {
    const wrapper = selectionBoxRef.current;
    const selection = selected.current;
    if (!wrapper || !geometry || !selection || selection.key !== geometry.key) return;
    // A new rendered copy can reuse the same JSX key and outline node.
    positionPreviewOutline(wrapper, selection.rect);
    window.dispatchEvent(new Event('slightnudge:selection-synced'));
  }, [geometry]);

  useLayoutEffect(() => {
    syncMovePlacement(selectionBoxRef.current, frame.current);
  });

  useEffect(() => {
    if (!repositoryId || !ready) return;
    let animation = 0;
    // Panning or zooming the outer canvas can move the grip without changing the iframe's selection rect.
    const schedulePlacement = () => {
      if (animation || !selectionBoxRef.current) return;
      animation = requestAnimationFrame(() => {
        animation = 0;
        syncMovePlacement(selectionBoxRef.current, frame.current);
      });
    };
    window.addEventListener('scroll', schedulePlacement, { capture: true, passive: true });
    window.addEventListener('resize', schedulePlacement);
    return () => {
      cancelAnimationFrame(animation);
      window.removeEventListener('scroll', schedulePlacement, true);
      window.removeEventListener('resize', schedulePlacement);
    };
  }, [repositoryId, ready]);

  useEffect(() => {
    syncSelectionRef.current?.();
  }, [width]);
  useEffect(() => {
    verifyServerText.current = false;
    onViteProject?.(false);
    if (hostedPreviewUrl) {
      const next = new URL(hostedPreviewUrl);
      disconnectPreview();
      documentUrl.current = next.toString();
      session.current = crypto.randomUUID();
      next.searchParams.set('__slightnudge_parent', window.location.origin);
      next.searchParams.set('__slightnudge_session', session.current);
      next.searchParams.set('__slightnudge_draft', '1');
      setError('');
      setUrl(next.toString());
      return;
    }
    if (!repositoryId) {
      setPageHeight(720);
      if (!session.current) session.current = crypto.randomUUID();
      const next = new URL(`/studio/preview/${encodeURIComponent(localPageId || 'fixture-1')}`, window.location.origin);
      next.searchParams.set('__slightnudge_parent', window.location.origin); next.searchParams.set('__slightnudge_session', session.current);
      if (!windowMode) next.searchParams.set('__slightnudge_canvas', '1');
      const targetUrl = next.toString();
      documentUrl.current = targetUrl;
      if (url !== targetUrl) {
        disconnectPreview();
        setGeometry(null);
        setUrl(targetUrl);
      }
      return;
    }
    let active = true;
    fetch(`/api/slightnudge/repositories/${encodeURIComponent(repositoryId)}`).then(async response => {
      const data = await readApiJson(response);
      if (!response.ok) throw new Error(data.error || 'Could not inspect project compatibility.');
      if (!active) return;
      const adapter = data.compatibility?.sourceAdapter;
      const sourceMapping = data.compatibility?.sourceMapping === true;
      const vite = sourceMapping && adapter === 'vite-react';
      verifyServerText.current = data.framework === 'Next.js';
      const supported = verifyServerText.current || vite || sourceMapping && adapter === 'vite-template';
      onViteProject?.(vite);
      setCanEditSource(supported);
      if (!supported) setError(data.framework + ' is available in preview mode. Source editing requires a supported source adapter.');
    }).catch(cause => { if (active) { setCanEditSource(false); setError(cause.message); } });
    return () => { active = false; };
  }, [repositoryId, localPageId, hostedPreviewUrl, windowMode, onViteProject, disconnectPreview]);

  useEffect(() => {
    if (!url) return;
    const preview = new URL(url);
    const previewOrigin = preview.origin;
    const initialLocalSession = !repositoryId && !hostedPreviewUrl && !preview.searchParams.has('__slightnudge_refresh')
      ? preview.searchParams.get('__slightnudge_session') : null;
    let listening = true;
    let negotiation = 0;
    let pending = false;
    let hasTransientGeometry = false;
    let previewScrolling = false;
    const updatePreviewScrolling = (active: boolean) => {
      if (previewScrolling === active) return;
      previewScrolling = active;
      frame.current?.closest('[data-source-ready]')?.toggleAttribute('data-preview-scrolling', active);
      window.dispatchEvent(new CustomEvent('slightnudge:preview-scroll', { detail: active }));
    };
    const detachPreviewDocument = () => {
      negotiation++;
      pending = false;
      hasTransientGeometry = false;
      disconnectPreview();
      updatePreviewScrolling(false);
      selected.current = null;
      setGeometry(null);
      props.current.onClearSelection();
    };
    const receive = (event: MessageEvent) => {
      if (event.origin !== previewOrigin || event.source !== frame.current?.contentWindow) return;
      const message = event.data;
      if (message?.channel !== 'slightnudge') return;
      if (session.current === initialLocalSession && !verifyingReload.current && message.type === 'bridge-ready' &&
        typeof message.session === 'string' && message.session) {
        if (session.current !== message.session) {
          disconnectPreview();
          session.current = message.session;
        }
      }
      if (message.session !== session.current) return;
      if (syncFailed.current || verifyingReload.current &&
        !['bridge-ready', 'edit-result', 'source-viewport', 'source-navigating'].includes(message.type)) return;
      if (message.type === 'source-navigating') {
        if (message.documentId && message.documentId === documentIdRef.current) detachPreviewDocument();
        return;
      }
      if (message.type === 'desktop-gesture') {
        const entry = message.gestureEvent;
        if (!desktopCapability.current || !readyRef.current || message.documentId !== documentIdRef.current || !isDesktopGestureEvent(entry)) return;
        const accepted = desktopGesture.current;
        if (entry.type === 'finish' || entry.type === 'cancel') {
          if (accepted?.modelId !== entry.modelId || accepted.pointerId !== entry.pointerId) return;
          desktopGesture.current = null;
          desktopProps.current.receive?.(entry);
        } else if (entry.type === 'start') {
          if (entry.modelId === desktopModel.current?.id && entry.key === selected.current?.key && !accepted && desktopProps.current.receive?.(entry)) {
            desktopGesture.current = { modelId: entry.modelId, pointerId: entry.pointerId };
          } else {
            frame.current?.contentWindow?.postMessage({ channel: 'slightnudge', session: session.current, type: 'source-edit', operation: 'cancel-gesture' }, event.origin);
          }
        } else if (entry.modelId === desktopModel.current?.id && entry.key === selected.current?.key) {
          desktopProps.current.receive?.(entry);
        }
        return;
      }
      if (!windowMode && repositoryId && message.repositoryId === repositoryId) {
        if (message.type === 'source-canvas-size' && Number.isInteger(message.height) && message.height >= 240 && message.height <= 60000) { setPageHeight(message.height); return; }
        if (message.type === 'source-canvas-wheel') {
          const iframe = frame.current, box = iframe?.getBoundingClientRect();
          if (!iframe || !box || !Number.isFinite(message.clientX) || !Number.isFinite(message.clientY) || Math.abs(message.clientX) > 20000 || Math.abs(message.clientY) > 60000) return;
          const scale = iframe.clientWidth > 0 ? box.width / iframe.clientWidth : 1;
          iframe.dispatchEvent(new CustomEvent('slightnudge:canvas-wheel', { bubbles: true, detail: { ...message, clientX: box.left + message.clientX * scale, clientY: box.top + message.clientY * scale } })); return;
        }
      }
      if (typeof message.pageUrl === 'string' && message.pageUrl !== documentUrl.current) {
        try { const currentDocument = new URL(message.pageUrl); if (currentDocument.origin === previewOrigin) documentUrl.current = currentDocument.toString(); } catch { /* Ignore invalid route metadata. */ }
      }
      if (message.type === 'bridge-ready') {
        if (continuousDraft && repositoryId && message.protocol !== SOURCE_CANVAS_PROTOCOL) { disconnectPreview(); setError('This project’s editing adapter needs an update. Open project setup, remove and enable source mapping, then restart its local dev server and reconnect.'); return; }
        if (continuousDraft && repositoryId && message.repositoryId !== repositoryId) { setError('This preview does not have the current adapter for this project. Update its source adapter in project setup, then reconnect.'); return; }
        if (continuousDraft && repositoryId && message.bridgeRevision !== SOURCE_CANVAS_BRIDGE_REVISION) {
          if (!readyRef.current && !props.current.blocked && !verifyingReload.current && !retriedPreviewRevision.current) {
            retriedPreviewRevision.current = true;
            refreshPreview();
          } else {
            syncFailed.current = true;
            disconnectPreview();
            setError('The preview server is still serving an older editor. Restart that preview server, then reconnect.');
          }
          return;
        }
        const currentSession = session.current;
        const incomingDocumentId = typeof message.documentId === 'string' && message.documentId ? message.documentId : undefined;
        // Reloads can replace the iframe document without delivering its old pagehide.
        if (readyRef.current && incomingDocumentId && documentIdRef.current && incomingDocumentId !== documentIdRef.current) {
          detachPreviewDocument();
        }
        if (incomingDocumentId) documentIdRef.current = incomingDocumentId;
        desktopCapability.current = Boolean(incomingDocumentId && message.desktopGestures === true);
        const acknowledge = () => frame.current?.contentWindow?.postMessage({
          channel: 'slightnudge', session: currentSession, type: 'bridge-ack', measuredSelection: Boolean(repositoryId),
          canvasViewportHeight: windowMode ? undefined : viewportHeightRef.current,
        }, event.origin);
        if (acknowledgedSession.current === currentSession && readyRef.current) { acknowledge(); return; }
        if (pending) return;
        pending = true;
        const attempt = ++negotiation;
        const isCurrent = () => listening && session.current === currentSession && negotiation === attempt;
        const finish = () => {
          if (!isCurrent()) return;
          pending = false;
          acknowledgedSession.current = currentSession;
          readyRef.current = true;
          acknowledge();
          if (!verifyingReload.current) {
            setReady(true);
            setError('');
            props.current.onReady?.(documentIdRef.current);
          }
        };
        finish();
        if (windowMode) {
          void command('set-mode', null, { edit: !modeRef.current }).catch(() => {
            // Without an acknowledgement, the live document will announce
            // again. A mode reply lost during navigation can be retried.
            if (isCurrent()) pending = false;
          });
        }
        return;
      }
      if (message.type === 'source-scrolling') { updatePreviewScrolling(message.active === true); return; }
      if (message.type === 'source-route' || message.type === 'selection-cleared') { selected.current = null; setGeometry(null); props.current.onClearSelection(); return; }
      if (message.type === 'source-viewport' && Number.isInteger(message.width) && message.width > 0 && message.width <= 20000) { props.current.onViewport?.(message.width, typeof message.initialFontSize === 'number' && message.initialFontSize > 0 && message.initialFontSize < 1024 ? message.initialFontSize : undefined); return; }
      if (message.type === 'source-tree' && Array.isArray(message.layers) && message.layers.length <= 1000) { props.current.onLayers?.(message.layers); return; }
      if (message.type === 'destination-hover' && destinationRef.current) {
        const { offsetTop, offsetLeft } = getIframeArtboardOffset(frame.current);
        const adjusted = message.selection?.rect ? {
          ...message.selection,
          rect: {
            ...message.selection.rect,
            top: message.selection.rect.top + offsetTop,
            left: message.selection.rect.left + offsetLeft,
          },
        } : null;
        setDestination(adjusted);
        return;
      }
      if (message.type === 'destination-picked' && destinationRef.current && message.selection?.rect && typeof message.selection.path === 'string' && Number.isInteger(message.selection.line) && Number.isInteger(message.selection.column)) { destinationCallback.current?.(message.selection); return; }
      if (message.type === 'selection-refused') { props.current.onNotice(typeof message.reason === 'string' ? message.reason : 'This source element cannot be selected uniquely.'); return; }
      if ((message.type === 'source-rect' || message.type === 'source-geometry') && message.selection?.rect) {
        const previous = selected.current;
        if (!previous || previous.key !== message.selection.key) return;
        const geometryOnly = message.type === 'source-geometry';
        if (geometryOnly && previous.revision !== message.selection.revision) return;
        const dragging = Boolean((window as any).__slightnudge_gesture_active);
        if (dragging && (message.measuredGesture !== true || previous.revision !== message.selection.revision)) return;
        const doc = frame.current?.contentDocument;
        const bridgeMovesBox = Boolean(repositoryId && dragging && message.measuredGesture);
        const liveEl = doc && selectionBoxRef.current && !bridgeMovesBox ? findSourceElementInDocument(doc, previous) : null;
        if (liveEl && liveEl.isConnected && selectionBoxRef.current) {
          syncSelectionRef.current?.();
          const surroundingTextRects = message.selection.surroundingTextRects;
          if (!geometryOnly && (Boolean(previous.textOverflowsBox) !== Boolean(message.selection.textOverflowsBox) ||
              previous.surroundingTextRects || surroundingTextRects)) {
            const updated: SourceSelection = { ...(selected.current ?? previous), textOverflowsBox: message.selection.textOverflowsBox, surroundingTextRects };
            selected.current = updated;
            props.current.onGeometry?.(updated, true);
            if (!previewScrolling) window.dispatchEvent(new Event('slightnudge:selection-synced'));
          }
          return;
        }
        const { offsetTop, offsetLeft } = getIframeArtboardOffset(frame.current);
        const rect = message.selection.rect;
        if (![rect.top, rect.left, rect.width, rect.height].every(Number.isFinite) || rect.width < 0 || rect.height < 0) return;
        const adjustedRect = {
          top: message.selection.rect.top + offsetTop,
          left: message.selection.rect.left + offsetLeft,
          width: message.selection.rect.width,
          height: message.selection.rect.height,
        };
        const resizeLimited = dragging && typeof message.selection.resizeLimited === 'boolean' ? message.selection.resizeLimited : undefined;
        const sanitized: SourceSelection = geometryOnly ? {
          ...previous, rect: adjustedRect, resizedWidth: undefined, resizedHeight: undefined, resizeLimited,
        } :
          { ...message.selection, rect: adjustedRect, transformChain: sanitizeTransformChain(message.selection.transformChain) };
        const stableTransform = sameOutlineTransform(previous.transformChain, sanitized.transformChain);
        const stableAppearance = geometryOnly || sameOutlineAppearance(previous, sanitized);
        selected.current = sanitized;
        const wrapper = selectionBoxRef.current;
        let painted = false;
        if (wrapper) {
          // The bridge already measured this axis-aligned box. Calculate grip
          // centering before writing layout so the drag never reads it back.
          if (dragging && geometryOnly) syncMovePlacement(wrapper, frame.current, rect);
          positionPreviewOutline(wrapper, adjustedRect);
          if (wrapper.style.transform) wrapper.style.transform = '';
          if (!dragging || !geometryOnly) syncMovePlacement(wrapper, frame.current);
          const sizeChanged = previous.rect.width !== sanitized.rect.width || previous.rect.height !== sanitized.rect.height;
          painted = geometryOnly
            ? (!sizeChanged || paintPreviewOutline(wrapper, sanitized))
            : previous.projected === sanitized.projected && previous.nativeOutline === sanitized.nativeOutline
              && stableTransform && (sanitized.nativeOutline && stableAppearance || paintPreviewOutline(wrapper, sanitized));
        }
        // Draw the SVG and its handle container in the same update. The inspector
        // and workspace React tree only need the settled result of a drag.
        if (dragging && painted && previous.visible === sanitized.visible) {
          hasTransientGeometry = true;
          props.current.onGeometry?.(sanitized, true);
          return;
        }
        if (!hasTransientGeometry && painted && stableAppearance) {
          props.current.onGeometry?.(sanitized, true);
          if (!previewScrolling) window.dispatchEvent(new Event('slightnudge:selection-synced'));
          return;
        }
        hasTransientGeometry = false;
        setGeometry(prev => {
          if (!prev) return sanitized;
          if (
            prev.key === sanitized.key &&
            prev.visible === sanitized.visible &&
            prev.projected === sanitized.projected &&
            prev.nativeOutline === sanitized.nativeOutline &&
            prev.revision === sanitized.revision &&
            prev.computed.borderRadius === sanitized.computed.borderRadius &&
            prev.computed.fontSize === sanitized.computed.fontSize &&
            prev.computed.backgroundColor === sanitized.computed.backgroundColor &&
            prev.computed.backgroundImage === sanitized.computed.backgroundImage &&
            prev.computed.borderWidth === sanitized.computed.borderWidth &&
            Boolean(prev.textOverflowsBox) === Boolean(sanitized.textOverflowsBox) &&
            (painted || stableTransform && Math.abs(prev.rect.top - sanitized.rect.top) < 0.5 &&
              Math.abs(prev.rect.left - sanitized.rect.left) < 0.5) &&
            Math.abs(prev.rect.width - sanitized.rect.width) < 0.5 &&
            Math.abs(prev.rect.height - sanitized.rect.height) < 0.5
          ) {
            return prev;
          }
          return sanitized;
        });
        props.current.onGeometry?.(sanitized, dragging);
        if (!previewScrolling) window.dispatchEvent(new Event('slightnudge:selection-synced'));
        return;
      }
      if (['text-selection', 'text-draft', 'text-commit', 'text-cancel', 'text-request', 'save-request', 'shortcut'].includes(message.type)) {
        props.current.onText?.(message.type, message.selection, message.text ?? message.key, message.shift, message.range,
          { started: message.started === true, textSegments: message.textSegments });
        return;
      }
      if (message.type === 'edit-result') {
        const request = requests.current.get(message.requestId);
        if (!request) return;
        clearTimeout(request.timer); requests.current.delete(message.requestId);
        if (message.success === true) {
          const { offsetTop, offsetLeft } = getIframeArtboardOffset(frame.current);
          const sel = message.selection?.rect ? {
            ...message.selection,
            rect: {
              ...message.selection.rect,
              top: message.selection.rect.top + offsetTop,
              left: message.selection.rect.left + offsetLeft,
            },
            transformChain: sanitizeTransformChain(message.selection.transformChain),
          } : message.selection;
          const acknowledgeDraft = request.operation === 'preview' || request.operation === 'check';
          if (sel?.rect && (!acknowledgeDraft || selected.current?.key === sel.key)) {
            selected.current = sel;
            setGeometry(sel);
            syncSelectionRef.current?.();
          }
          request.resolve(sel);
        } else request.reject(new Error(message.reason || 'The live page could not verify this preview.'));
        return;
      }
      if (message.type === 'source-contextmenu' && !modeRef.current) {
        const iframe = frame.current;
        const box = iframe?.getBoundingClientRect();
        const scale = iframe && iframe.clientWidth > 0 ? box!.width / iframe.clientWidth : 1;
        const x = (box?.left ?? 0) + (typeof message.clientX === 'number' ? message.clientX * scale : 0);
        const y = (box?.top ?? 0) + (typeof message.clientY === 'number' ? message.clientY * scale : 0);
        const rawSel = message.selection;
        let sanitized: SourceSelection | null = null;
        if (rawSel && typeof rawSel.path === 'string' && rawSel.rect) {
          const { offsetTop, offsetLeft } = getIframeArtboardOffset(frame.current);
          sanitized = {
            ...rawSel,
            rect: {
              top: rawSel.rect.top + offsetTop,
              left: rawSel.rect.left + offsetLeft,
              width: rawSel.rect.width,
              height: rawSel.rect.height,
            },
            transformChain: sanitizeTransformChain(rawSel.transformChain),
          };
          selected.current = sanitized;
          setGeometry(sanitized);
        }
        props.current.onContextMenu?.(sanitized, { x, y });
        return;
      }
      if (message.type !== 'source-selection' || modeRef.current || props.current.blocked && Boolean(repositoryId) && !continuousDraft) return;
      if (!readyRef.current) {
        readyRef.current = true;
        setReady(true);
        props.current.onReady?.(documentIdRef.current);
      }
      syncFailed.current = false;
      const value = message.selection;
      if (!value || typeof value.path !== 'string' || value.path.length > 1000 || !Number.isSafeInteger(value.line) || value.line < 1 || !Number.isSafeInteger(value.column) || value.column < 1 || !value.computed || typeof value.className !== 'string' || typeof value.tagName !== 'string') return;
      if (value.tagName !== value.sourceTagName) { selected.current = null; props.current.onClearSelection(); props.current.onNotice('The clicked element has no exact source marker. Nothing was changed.'); return; }
      const { offsetTop, offsetLeft } = getIframeArtboardOffset(frame.current);
      const adjustedRect = value.rect ? {
        top: value.rect.top + offsetTop,
        left: value.rect.left + offsetLeft,
        width: value.rect.width,
        height: value.rect.height,
      } : value.rect;
      const sanitized = {
        ...value,
        rect: adjustedRect,
        transformChain: sanitizeTransformChain(value.transformChain),
        ...(message.inlineSpanRange ? { inlineSpanRange: message.inlineSpanRange } : {}),
      };
      selected.current = sanitized; setGeometry(sanitized); props.current.onSelect(sanitized, Boolean(message.shiftKey));
    };
    window.addEventListener('message', receive);
    return () => { listening = false; updatePreviewScrolling(false); window.removeEventListener('message', receive); };
  }, [url, repositoryId, continuousDraft, windowMode, disconnectPreview, refreshPreview]);
  useEffect(() => {
    if (!repositoryId || windowMode || !ready || !url || canvasViewportHeight === undefined) return;
    frame.current?.contentWindow?.postMessage({
      channel: 'slightnudge', session: session.current, type: 'bridge-ack', measuredSelection: true, canvasViewportHeight,
    }, new URL(url).origin);
  }, [repositoryId, windowMode, ready, url, canvasViewportHeight]);
  useEffect(() => { if ((windowMode || !repositoryId) && ready) { void command('set-mode', null, { edit: !browseMode, destination: destinationMode }).catch(cause => props.current.onNotice(cause.message)); if (browseMode) { selected.current = null; setGeometry(null); props.current.onClearSelection(); } } if (!destinationMode) setDestination(null); }, [browseMode, ready, windowMode, destinationMode, repositoryId]);
  useEffect(() => () => {
    rejectPendingCommands('The project preview closed.');
  }, [rejectPendingCommands]);

  const commandOrigin = url ? new URL(url).origin : '';
  const postLayoutCommand = (target: Window, message: Record<string, unknown>) => {
    const documentId = documentIdRef.current;
    if (repositoryId && documentId && commandOrigin === window.location.origin) {
      try {
        const preview = target as Window & { __slightnudgeDirectLayoutGesture?: DirectLayoutGesture };
        if (preview.__slightnudgeDirectLayoutGesture?.(documentId, message)) return;
      } catch { /* An iframe can navigate between receiving its ready message and this input. */ }
    }
    target.postMessage(message, commandOrigin);
  };

  const sendGesture: NonNullable<SourceCanvasHandle['sendGesture']> = (selection, extra = {}) => {
    const target = frame.current?.contentWindow;
    if (!commandOrigin || !readyRef.current || !target || !selection) return;
    const { path, line, column, elementId, instance, revision } = selection;
    const locator = { path, line, column, elementId, instance, revision };
    postLayoutCommand(target, { channel: 'slightnudge', session: session.current, type: 'source-edit', operation: 'gesture', selection: locator, ...extra });
  };
  const command: SourceCanvasHandle['command'] = (operation, selection, extra = {}) => {
    if (operation === 'gesture') {
      sendGesture(selection, extra);
      return Promise.resolve(undefined);
    }
    const target = frame.current?.contentWindow;
    if (!url || !target || !readyRef.current) return Promise.reject(new Error('Wait for the project preview to connect, then try again.'));
    return new Promise<SourceSelection | undefined>((resolve, reject) => {
      const requestId = crypto.randomUUID();
      const hydrationOperation = ['begin-text', 'preview', 'restore', 'check', 'verify-batch', 'verify-document'].includes(operation);
      const timeout = operation === 'verify' ? 1500 : operation === 'measure-resize' ? 8000 : hydrationOperation ? 15000 : 5000;
      const timer = setTimeout(() => { requests.current.delete(requestId); reject(new Error('The live page did not acknowledge this operation.')); }, timeout);
      requests.current.set(requestId, { operation, resolve, reject, timer });
      try {
        const message = { channel: 'slightnudge', session: session.current, type: 'source-edit', requestId, operation, selection, ...extra };
        if (operation === 'cancel-gesture' || operation === 'measure-resize' && extra.current === true) postLayoutCommand(target, message);
        else target.postMessage(message, commandOrigin);
      } catch (error) {
        clearTimeout(timer);
        requests.current.delete(requestId);
        reject(error);
      }
    });
  };

  useImperativeHandle(ref, () => ({
    command,
    sendGesture,
    syncDesktopGestures,
    refresh: () => {
      if (blocked || loading) return;
      setError('');
      syncFailed.current = false;
      if (url) {
        refreshPreview();
      } else if (repositoryId) {
        void connectTo(input);
      }
    },
    cancelGesture: selection => {
      if (!selection || !readyRef.current) return;
      const currentSession = session.current;
      void command('cancel-gesture', selection).catch(() => {
        // An interrupted gesture can leave inline preview styles on this document.
        if (!frame.current?.contentWindow || !readyRef.current || verifyingReload.current || session.current !== currentSession) return;
        selected.current = null;
        setGeometry(null);
        refreshPreview();
        props.current.onClearSelection();
        props.current.onNotice('The preview stopped responding during the drag. Reconnecting…');
      });
    },
    sendStyleIntent: (styleIntentId, selection, styles) => {
      if (!url || !frame.current?.contentWindow) return;
      const locator = selection && { path: selection.path, line: selection.line, column: selection.column, elementId: selection.elementId, instance: selection.instance, revision: selection.revision, tagName: selection.tagName };
      frame.current.contentWindow.postMessage({ channel: 'slightnudge', session: session.current, type: 'source-edit', operation: 'style-intent', styleIntentId, selection: locator, styles }, new URL(url).origin);
    },
    scrollViewport: (deltaX, deltaY, deltaMode) => {
      const iframe = frame.current;
      if (!url || !iframe?.contentWindow) return;
      const localView = iframe.contentDocument?.defaultView;
      if (localView) {
        const unit = deltaMode === 1 ? 16 : deltaMode === 2 ? localView.innerHeight : 1;
        localView.scrollBy({ left: deltaX * unit, top: deltaY * unit, behavior: 'instant' });
        return;
      }
      iframe.contentWindow.postMessage({ channel: 'slightnudge', session: session.current, type: 'source-edit', operation: 'scroll-by', deltaX, deltaY, deltaMode }, new URL(url).origin);
    },
    selectAtPoint: (clientX, clientY) => {
      const iframe = frame.current;
      if (!url || !iframe?.contentWindow || !readyRef.current) return;
      const rect = iframe.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const x = ((clientX - rect.left) / rect.width) * (iframe.offsetWidth || rect.width);
      const y = ((clientY - rect.top) / rect.height) * (iframe.offsetHeight || rect.height);
      iframe.contentWindow.postMessage(
        { channel: 'slightnudge', session: session.current, type: 'source-edit', operation: 'select-at-point', x, y },
        new URL(url).origin
      );
    },
    openWindow,
    getFrame: () => frame.current,
    nativeGestureModelFor: key => {
      if (!readyRef.current || !desktopCapability.current) return undefined;
      const model = desktopModel.current;
      return model?.key === key ? model.id : null;
    },
    getDocument: () => {
      try {
        return frame.current?.contentDocument || null;
      } catch {
        return null;
      }
    },
    syncSelection: () => {
      syncSelectionRef.current?.();
    },
    updateSelectionRect: (rect: { left: number; top: number; width: number; height: number }, computedFontSize?: string) => {
      if (selectionBoxRef.current) {
        if (typeof rect.left === 'number') selectionBoxRef.current.style.left = `${rect.left}px`;
        if (typeof rect.top === 'number') selectionBoxRef.current.style.top = `${rect.top}px`;
        if (typeof rect.width === 'number') selectionBoxRef.current.style.width = `${rect.width}px`;
        if (typeof rect.height === 'number') selectionBoxRef.current.style.height = `${rect.height}px`;
      }
      setGeometry(prev => (prev ? {
        ...prev,
        rect: { ...prev.rect, ...rect },
        computed: computedFontSize ? { ...prev.computed, fontSize: computedFontSize } : prev.computed,
      } : prev));
      if (selected.current) {
        selected.current = {
          ...selected.current,
          rect: { ...selected.current.rect, ...rect },
          computed: computedFontSize ? { ...selected.current.computed, fontSize: computedFontSize } : selected.current.computed,
        };
      }
    },
    updateSelectionRectDirect: (rect: { left?: number; top?: number; width?: number; height?: number }) => {
      const box = selectionBoxRef.current;
      if (box) {
        if (typeof rect.left === 'number') box.style.left = `${rect.left}px`;
        if (typeof rect.top === 'number') box.style.top = `${rect.top}px`;
        if (typeof rect.width === 'number') box.style.width = `${rect.width}px`;
        if (typeof rect.height === 'number') box.style.height = `${rect.height}px`;
        syncMovePlacement(box, frame.current);
      }
      if (selected.current) {
        selected.current = {
          ...selected.current,
          rect: {
            ...selected.current.rect,
            ...(typeof rect.left === 'number' ? { left: rect.left } : {}),
            ...(typeof rect.top === 'number' ? { top: rect.top } : {}),
            ...(typeof rect.width === 'number' ? { width: rect.width } : {}),
            ...(typeof rect.height === 'number' ? { height: rect.height } : {}),
          },
        };
      }
    },
    updateSelectionTransform: (dx: number, dy: number) => {
      const box = selectionBoxRef.current;
      if (box) {
        box.style.transform = (dx !== 0 || dy !== 0) ? `translate3d(${dx}px, ${dy}px, 0)` : '';
        syncMovePlacement(box, frame.current);
      }
    },
    measureNow: () => {
      measureRef.current?.();
    },
    async reload(selection, expectedClass, expectedText, expectedBatch) {
      // Recovery can finish before this newly mounted window has connected.
      // There is no document to reload yet; release the operation so the
      // deferred automatic connection can run and show the current source.
      if (!url || !frame.current?.contentWindow) throw new Error('The source operation is recorded. Connect the local preview to verify it.');
      selected.current = null;
      setGeometry(null);
      syncFailed.current = false;
      verifyingReload.current = Boolean(expectedBatch || selection && (expectedClass !== undefined || expectedText !== undefined));
      const refreshDeadline = Date.now() + 45000;
      const instanceTextPatches = repositoryId && verifyServerText.current
        ? expectedBatch?.filter(patch => typeof patch.text === 'string' && (patch.after.instance || patch.text.length > 0) && !patch.nextImage)
        : undefined;
      let verificationError: unknown;
      for (let attempt = 0; attempt < 5 && Date.now() < refreshDeadline; attempt++) {
        refreshPreview();
        // Let a pending navigation use the full deadline. Once it loads, give
        // its bridge one handshake window before requesting a fresh document.
        while (!readyRef.current && Date.now() < refreshDeadline) {
          const loaded = loadedDocument.current;
          if (loaded?.session === session.current && Date.now() - loaded.at >= bridgeHandshakeGraceMs) break;
          await new Promise(resolve => setTimeout(resolve, 50));
        }
        if (!readyRef.current) continue;
        if (!expectedBatch && (!selection || (expectedClass === undefined && expectedText === undefined))) return;
        // A ready document can still be the prior compiled revision. Request a
        // fresh document after a short backoff instead of repeatedly checking
        // immutable stale HTML. Never replace a navigation before readiness.
        try {
          // Use the reconnected bridge to check Next's SSR revision. Vite's
          // HTML entry has no mapped React nodes, so its checks run in the DOM.
          if (instanceTextPatches?.length) await command('verify-document', null, { patches: instanceTextPatches });
          if (expectedBatch) await command('verify-batch', null, { patches: expectedBatch });
          else await command('verify', selection && { ...selection, revision: undefined }, { expectedClass, expectedText });
        } catch (error) {
          verificationError = error;
          const isNavReset = error instanceof Error && /navigat|bridge closed/i.test(error.message);
          const backoff = isNavReset ? 200 : Math.min(4000, 500 * 2 ** attempt, Math.max(0, refreshDeadline - Date.now()));
          await new Promise(resolve => setTimeout(resolve, backoff));
          continue;
        }
        verifyingReload.current = false;
        setReady(true);
        setError('');
        props.current.onReady?.(documentIdRef.current);
        if (expectedBatch?.length) void command('catalog').catch(() => {});
        return;
      }
      verifyingReload.current = false;
      syncFailed.current = true;
      disconnectPreview();
      const detail = verificationError instanceof Error ? verificationError.message : 'The live page has not rendered that revision yet.';
      const message = `The source operation is recorded. ${detail} Reconnect its preview before editing again.`;
      setError(message); throw new Error(message);
    },
  }), [url, repositoryId]);

  async function connectTo(address: string) {
    if (!repositoryId || blocked || loading || !canEditSource) return;
    setLoading(true); setError('');
    try {
      const token = await getClientSessionToken();
      let targetAddress = address;
      let data: { url?: string; error?: string } | undefined;
      let autoStarted = false;
      // Only retry the read-only connection probe, never Save or Undo. A
      // restarted Next server can be listening while its route still rebuilds.
      for (let attempt = 0; attempt < 4; attempt++) {
        let response: Response;
        try {
          response = await fetch(`/api/slightnudge/repositories/${encodeURIComponent(repositoryId)}/preview-check`, {
            method: 'POST', headers: { 'content-type': 'application/json', 'x-slightnudge-token': token }, body: JSON.stringify({ url: targetAddress }),
          });
        } catch (cause) {
          if (!(cause instanceof TypeError) || attempt === 3) throw cause;
          await new Promise(resolve => setTimeout(resolve, 500 * (attempt + 1)));
          continue;
        }
        data = await readApiJson(response);
        if (response.ok) break;
        if (response.status === 502 && !autoStarted) {
          autoStarted = true;
          const started = await fetch(`/api/slightnudge/repositories/${encodeURIComponent(repositoryId)}/preview-server`, {
            method: 'POST', headers: { 'content-type': 'application/json', 'x-slightnudge-token': token }, body: JSON.stringify({ url: targetAddress }),
          });
          const serverData = await readApiJson(started);
          if (started.ok && typeof serverData?.url === 'string' && serverData.url) {
            targetAddress = serverData.url;
            setInput(serverData.url);
            continue;
          }
          if (started.status === 422 && typeof serverData?.error === 'string' && serverData.error) {
            throw new Error(serverData.error);
          }
        }
        if ((response.status === 502 || response.status === 504) && attempt < 3) { await new Promise(resolve => setTimeout(resolve, 500 * (attempt + 1))); continue; }
        throw new Error(data?.error || 'Could not connect to the project.');
      }
      if (!data?.url) throw new Error('The local preview did not return a valid address.');
      setInput(data.url);
      const next = new URL(data.url); session.current = crypto.randomUUID();
      try { sessionStorage.setItem(`slightnudge:preview-url:${repositoryId}`, data.url); } catch { }
      documentUrl.current = next.toString();
      syncFailed.current = false;
      retriedPreviewRevision.current = false;
      disconnectPreview();
      next.searchParams.set('__slightnudge_session', session.current); next.searchParams.set('__slightnudge_parent', window.location.origin);
      if (continuousDraft) next.searchParams.set('__slightnudge_draft', '1');
      if (!windowMode) next.searchParams.set('__slightnudge_canvas', '1');
      else next.searchParams.delete('__slightnudge_canvas');
      setPageHeight(720);
      setUrl(next.toString());
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not connect.'); }
    finally { setLoading(false); }
  }
  function connect(event: React.FormEvent) { event.preventDefault(); void connectTo(input); }
  useEffect(() => {
    // A temporarily blocked recovery operation must not consume the one-time
    // connection attempt before connectTo is actually allowed to run.
    if (!repositoryId || !canEditSource || autoConnected.current || blocked || loading) return;
    if (url) { autoConnected.current = true; return; }
    let address = new URLSearchParams(window.location.search).get('preview');
    try { address ||= sessionStorage.getItem(`slightnudge:preview-url:${repositoryId}`); } catch { }
    if (address) { autoConnected.current = true; setInput(address); void connectTo(address); }
  }, [windowMode, repositoryId, canEditSource, blocked, loading, url]);
  useEffect(() => {
    const loaded = loadedDocument.current;
    const loadedAt = loaded?.session === session.current ? loaded.at : undefined;
    if (!url || ready || error || loadedAt === undefined && !hostedPreviewUrl || new URL(url).searchParams.has('__slightnudge_refresh') ||
      verifyingReload.current || syncFailed.current) return;
    const attemptedSession = session.current;
    const timer = setTimeout(() => {
      if (readyRef.current || verifyingReload.current || syncFailed.current || session.current !== attemptedSession) return;
      refreshPreview();
    }, loadedAt === undefined ? bridgeHandshakeGraceMs : Math.max(0, bridgeHandshakeGraceMs - (Date.now() - loadedAt)));
    return () => clearTimeout(timer);
  }, [url, ready, error, documentRevision, refreshPreview, hostedPreviewUrl]);
  useEffect(() => {
    if (!url || ready) return;
    const timer = setTimeout(() => { if (!syncFailed.current) setError('The page has not connected yet. Check that its local server and source adapter are running, then reconnect.'); }, 45000);
    return () => clearTimeout(timer);
  }, [url, ready]);
  useEffect(() => {
    setElapsed(0);
    if (ready || (!loading && !url)) return;
    const started = Date.now();
    const timer = setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [loading, ready, url]);
  function retryPreview() {
    if (blocked || loading || ready) return;
    setError('');
    if (repositoryId) { void connectTo(input); return; }
    syncFailed.current = false;
    refreshPreview();
  }
  const previewStatus = !ready && (url || loading) && (!windowMode || elapsed >= 2) && (
    <div role="status" aria-label="Preview connection status" className={windowMode ? windowStyles.status : 'text-xs text-slate-500'}>
      {elapsed >= 60 ? 'The preview may still be compiling. Check the local server and source adapter.' : 'Connecting to the preview…'} {elapsed}s elapsed
      {elapsed >= (windowMode ? 12 : 60) && <button type="button" className="pointer-events-auto ml-1 underline font-medium" disabled={blocked || loading} onClick={retryPreview}>Retry preview</button>}
    </div>
  );
  function openWindow() {
    if (props.current.blocked || !readyRef.current) return;
    let target = '/studio/window';
    if (repositoryId) {
      const address = new URL(documentUrl.current || url);
      ['__slightnudge_session', '__slightnudge_parent', '__slightnudge_refresh', '__slightnudge_draft', '__slightnudge_canvas'].forEach(key => address.searchParams.delete(key));
      target = `/studio/${encodeURIComponent(repositoryId)}/window?preview=${encodeURIComponent(address.toString())}`;
    }
    if (!window.open(target, `slightnudge-${repositoryId || 'local'}`, 'popup,width=1440,height=960')) props.current.onNotice('Allow pop-ups for SlightNudge to open your editing window.');
  }

  const connection = repositoryId && (!url || !windowMode) && <form onSubmit={connect} className={windowMode ? `${windowStyles.connection} ${url ? windowStyles.connected : ''}` : canvasStyles.form} onClick={event => event.stopPropagation()}>
    {windowMode && !url && <><strong>Open your local preview</strong><p>Your site, with editing tools on top. Changes stay in your local project.</p></>}
    <label className="text-slate-500" htmlFor="source-preview-url">Project URL</label>
    <input id="source-preview-url" value={input} onChange={event => setInput(event.target.value)} disabled={blocked || loading || !canEditSource} className="flex-1 rounded-md border border-slate-200 bg-white px-3 py-2" />
    <button disabled={blocked || loading || !canEditSource} className="rounded-md border border-slate-200 bg-white px-3 py-2">{loading ? 'Connecting…' : 'Connect'}</button>
    {!ready && <button type="button" disabled={blocked || loading || !canEditSource} onClick={() => void connectTo(input)} className="rounded-md border border-slate-200 bg-white px-3 py-2">Start & connect</button>}
    {!windowMode && ready && <button type="button" disabled={blocked} onClick={openWindow} className="rounded-md border border-slate-200 bg-white px-3 py-2">Open editing window ↗</button>}
  </form>;
  const liveSelection = selected.current;
  const isolatedHostedPreview = Boolean(hostedPreviewUrl && url && new URL(url).origin !== window.location.origin);
  return <section className={windowMode ? windowStyles.canvas : 'w-full flex flex-col gap-3'} aria-label="Actual project preview" data-source-ready={ready} data-source-key={geometry?.key}>
    {repositoryId && !windowMode && connectionHost ? createPortal(<div className={canvasStyles.connection} onPointerDown={event => event.stopPropagation()} onClick={event => event.stopPropagation()}>
      <details open={!url}><summary>{ready ? 'Preview connected' : 'Connect local preview'}</summary>{connection}</details>
      {error && <p role="alert">{error}</p>}
      {previewStatus}
    </div>, connectionHost) : connection}
    {error && (windowMode || !repositoryId) && <p role="alert" className={windowMode ? windowStyles.error : 'text-xs text-red-700'}>{error}</p>}
    {(windowMode || !repositoryId || !connectionHost) && previewStatus}
    {url && <div data-selection-artboard className={windowMode ? windowStyles.artboard : 'relative mx-auto'} style={{ width, flexShrink: 0, maxWidth: width === '100%' ? '100%' : undefined }}>
      {/* Refreshing an imported preview replaces its old browsing context. */}
      <iframe key={repositoryId ? url : undefined} ref={frame} title="Actual project" src={url} sandbox={isolatedHostedPreview ? 'allow-scripts allow-same-origin' : undefined}
        referrerPolicy={hostedPreviewUrl ? 'no-referrer' : undefined} onLoad={() => {
        loadedDocument.current = { session: new URL(url).searchParams.get('__slightnudge_session'), at: Date.now() };
        setDocumentRevision(value => value + 1);
      }} scrolling={!windowMode ? 'no' : undefined} inert={!ready || Boolean(draftRestore)} tabIndex={ready && !draftRestore ? 0 : -1} className="block w-full border-0 bg-white"
        style={{ height: windowMode ? '100%' : pageHeight, visibility: draftRestore ? 'hidden' : undefined, pointerEvents: ready && !draftRestore ? 'auto' : 'none' }} />
      {draftRestore && <div className="absolute inset-0 flex items-start justify-center bg-slate-50 pt-8 text-sm text-slate-600">
        <div className="flex items-center gap-2" role="status">{draftRestore.label}
          {draftRestore.retry && <button type="button" className="font-medium underline" onClick={draftRestore.retry}>Retry</button>}
        </div>
      </div>}
      {geometry && geometry.visible !== false && ready && !draftRestore && renderSelection && <div className={'absolute pointer-events-none ' + windowStyles.selectionLayer}
        style={{ inset: 0, zIndex: 30, overflow: 'visible' }}>
        {secondarySelections?.map((sec) => {
          const secKey = `multi-${sec.key || `${sec.path}:${sec.line}:${sec.column}`}`;
          return (
            <div
              key={secKey}
              ref={el => {
                if (el) multiOutlineRefs.current[secKey] = el;
                else delete multiOutlineRefs.current[secKey];
              }}
              data-sn-multi-outline="true"
              style={{
                position: 'absolute',
                top: `${sec.rect.top}px`,
                left: `${sec.rect.left}px`,
                width: `${sec.rect.width}px`,
                height: `${sec.rect.height}px`,
                borderRadius: '4px',
                border: '1.5px solid #0ccb8b',
                boxShadow: '0 0 0 1px rgba(255,255,255,0.85)',
                pointerEvents: 'none',
              }}
            />
          );
        })}
        <div key={geometry.key} ref={selectionBoxRef} style={{ position: 'absolute' }}>{renderSelection(liveSelection && liveSelection.key === geometry.key ? liveSelection : geometry)}</div>
      </div>}
      {destinationMode && destination && ready && <div className={windowStyles.destinationTarget} aria-label="Move destination preview" style={{ top: destination.rect.top, left: destination.rect.left, width: destination.rect.width, height: destination.rect.height }}><span>Move to end</span><i /></div>}
    </div>}
  </section>;
});
