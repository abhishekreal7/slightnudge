import { mountDesktopPreviewGestures } from './desktop-preview-gestures';
import type { DesktopGestureModel } from './desktop-gesture-contract';
import { validIconShape, type IconShape } from './icon-shape-values';
import { validIconValue } from './icon-source-values';
import { validLinkDestination } from './link-values';
import { INLINE_DRAFT_PROPERTIES, SOURCE_CANVAS_BRIDGE_REVISION, SOURCE_CANVAS_PROTOCOL, TEXT_LEAF_TAGS, sourceClassesMatch, withRuntimeClasses, type CanvasInlineLayout, type CanvasItemText, type CanvasTextRange, type CanvasTextSegment, type DirectLayoutGesture, type SerializedTransformFrame } from './source-canvas-contract';
import { trackFormattedText } from './formatted-text-edit';
import { readInlineTranslation } from './translation';
import { importedCanvasRuntime } from './imported-canvas-runtime';
import { parseInstanceTrace } from './instance-trace';
import { captureResizePeers, createResizePreview, measureHorizontalResizeLayout, sharedResizeNotice } from '../editor/geometry/resize-measurement';
import { sliderThumbRule } from './slider-thumb';
import type { ResizeProbe } from '../editor/geometry/resize-plan';

/** Browser runtime shared by local source previews and imported adapters. Keep
 * this function self-contained: it is serialized into the preview document. */
function sourceCanvasRuntime(continuous: boolean, repositoryId: string, protocol: number, bridgeRevision: number, setupCanvas: typeof importedCanvasRuntime | undefined, classMatches: typeof sourceClassesMatch, runtimeClasses: typeof withRuntimeClasses, linkDestination: typeof validLinkDestination, iconValue: typeof validIconValue, iconShape: typeof validIconShape, instanceTrace: typeof parseInstanceTrace, measureResize: typeof measureHorizontalResizeLayout, capturePeers: typeof captureResizePeers, resizeNotice: string, thumbRule: typeof sliderThumbRule, startResizePreview: typeof createResizePreview, inlineLayoutNames: typeof INLINE_DRAFT_PROPERTIES, inlinePosition: typeof readInlineTranslation, leafTextTags: readonly string[], trackText: typeof trackFormattedText, setupDesktopGestures?: typeof mountDesktopPreviewGestures) {
  const url = new URL(location.href);
  let saved: any = null; try { saved = JSON.parse(sessionStorage.getItem('slightnudge:preview-session') || 'null'); } catch { }
  const session = url.searchParams.get('__slightnudge_session') || (window.parent !== window ? saved?.session : null), origin = url.searchParams.get('__slightnudge_parent') || (window.parent !== window ? saved?.origin : null);
  if (repositoryId && (url.searchParams.get('__slightnudge_draft') === '1' || saved?.session === session && saved?.continuous)) continuous = true;
  if (!session || !origin || window.parent === window || (window as any).__slightnudge_bridge_active) return;
  try { if (new URL(origin).origin !== origin || !/^https?:/.test(origin) || continuous && !repositoryId && origin !== location.origin) return; } catch { return; }
  const foreignPreview = location.origin !== origin;
  const darkColorScheme = matchMedia('(prefers-color-scheme: dark)');
  const canvas = Boolean(repositoryId && (url.searchParams.has('__slightnudge_session') ? url.searchParams.get('__slightnudge_canvas') === '1' : saved?.session === session && saved?.canvas));
  try { sessionStorage.setItem('slightnudge:preview-session', JSON.stringify({ session, origin, continuous, canvas })); } catch { }
  (window as any).__slightnudge_bridge_active = true;
  const root = document.querySelector('[data-source-canvas-root]') || document.body;
  const bridgeDocumentId = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36);
  let documentActive = true;
  let desktopSurface: ReturnType<typeof mountDesktopPreviewGestures> | undefined;
  let readyRetry: ReturnType<typeof setInterval> | undefined;
  let selected: HTMLElement | null = null, editing: HTMLElement | null = null, editingHost: HTMLElement | null = null, composing = false;
  const textColorTargets = new WeakMap<HTMLElement, boolean>();
  let pendingReview = false;
  let inspectEnabled = true;
  let destinationMode = false;
  let measuredSelection = false;
  let setCanvasViewportHeight: ReturnType<typeof importedCanvasRuntime> | undefined;
  let editingMeta: { text: string; role: string | null; label: string | null; editable: string | null; overflowWrap?: string; wordBreak?: string; temporaryStyle?: { before: string | null; during: string | null }; textNode?: ChildNode; prefix?: string; suffix?: string; scrollGuards?: Array<{ el: HTMLElement; left: number; top: number }>; scrollX?: number; scrollY?: number } | null = null;
  let formattedEdit: { model: ReturnType<typeof trackText>; nodes: ChildNode[]; before: string[]; selection?: Parameters<ReturnType<typeof trackText>['update']>[2] } | null = null;
  const captureScrollGuards = (element: HTMLElement) => {
    const scrollGuards: Array<{ el: HTMLElement; left: number; top: number }> = [];
    let current = element.parentElement;
    while (current && current !== document.documentElement) {
      const ovX = getComputedStyle(current).overflowX;
      if (ovX === 'hidden' || ovX === 'clip') {
        scrollGuards.push({ el: current, left: current.scrollLeft, top: current.scrollTop });
      }
      current = current.parentElement;
    }
    return scrollGuards;
  };
  const restoreOverflowScroll = (restoreWindow = false) => {
    if (editingMeta?.scrollGuards) {
      for (const guard of editingMeta.scrollGuards) {
        if (!guard.el.isConnected) continue;
        if (guard.el.scrollLeft !== guard.left) guard.el.scrollLeft = guard.left;
        if (guard.el.scrollTop !== guard.top) guard.el.scrollTop = guard.top;
      }
    }
    if (restoreWindow && editingMeta && typeof editingMeta.scrollX === 'number' && window.scrollX !== editingMeta.scrollX) {
      window.scrollTo({ left: editingMeta.scrollX, top: window.scrollY, behavior: 'instant' as ScrollBehavior });
    }
  };
  const stagedText = new Map<HTMLElement, { before: string; text: string; nodes?: ChildNode[] }>();
  let gesture: {
    element: HTMLElement; style: string | null; translateOffset: { x: number; y: number }; locatorKey: string; moving: boolean;
    resumeLayoutTransitions?: () => void;
    previewResize?: ReturnType<typeof createResizePreview>; resizeLimited?: boolean; resizeCssWidth?: number; resizeCssHeight?: number;
    resizeWidthProperty?: string; resizeHeightProperty?: string;
  } | null = null;
  const snapshots = new Map<HTMLElement, { classes: string | null; text: string; html: string; style: string | null; afterClass?: string | null; afterText?: string; itemText?: CanvasItemText; beforeTextNodes?: ChildNode[]; afterTextSegments?: CanvasTextSegment[]; preserveTextSpans?: boolean; afterStyle?: string | null; inlineStyleProperties: Set<string>; checks: Set<string>; attributes?: Record<string, { before: string | null; after: string | null }>; icon?: { beforeNodes: ChildNode[]; before: IconShape; after: IconShape; afterClassName: string } }>();
  const orders = new Map<HTMLElement, { before: ChildNode[]; expected: ChildNode[] }>();
  const sheet = document.createElement('style'); sheet.dataset.slightnudgeDraft = ''; document.head.append(sheet);
  const unlayeredSheet = document.createElement('style'); unlayeredSheet.dataset.slightnudgeDraftUnlayered = '';
  const editingStyle = document.createElement('style');
  const touchEditStyle = document.createElement('style');
  touchEditStyle.textContent = ':where(html, [data-source-file]){touch-action:manipulation}';
  const setTouchTextMode = () => { touchEditStyle.media = continuous && inspectEnabled && !destinationMode ? '(any-pointer: coarse)' : 'not all'; };
  const colorProbeAttribute = 'data-slightnudge-color-probe';
  const layoutGestureAttribute = 'data-slightnudge-layout-gesture';
  const layoutGestureStyle = document.createElement('style');
  layoutGestureStyle.textContent = `@layer slightnudge-layout-gesture {
    [${layoutGestureAttribute}],[${layoutGestureAttribute}] *{transition:none!important}
  }`;
  editingStyle.textContent = `[contenteditable="plaintext-only"]{outline:none;user-select:text}
    [contenteditable="plaintext-only"][aria-label="Edit selected text"]{caret-color:#16845b}
    html[data-slightnudge-destination] *{cursor:crosshair!important}
    [data-slightnudge-pick-children],[data-slightnudge-pick-children] [data-source-file]{pointer-events:auto!important}
    [${colorProbeAttribute}],[${colorProbeAttribute}] *{transition:none!important}
    [data-slightnudge-native-selection]{outline:2px solid #0ccb8b!important;outline-offset:2px!important}
    [data-slightnudge-native-selection="inside"]{outline-offset:-2px!important}`;
  setTouchTextMode();
  // Important declarations in earlier layers also cover project utilities marked important.
  document.head.prepend(layoutGestureStyle);
  document.head.append(editingStyle, touchEditStyle);
  // Hold the edited subtree through the drag and through any temporary geometry
  // used to verify its draft. Flush the settled layout before restoring transitions.
  const layoutTransitionLocks = new WeakMap<HTMLElement, number>();
  const pauseLayoutTransitions = (element: HTMLElement) => {
    const count = layoutTransitionLocks.get(element) ?? 0;
    if (!count) element.setAttribute(layoutGestureAttribute, '');
    layoutTransitionLocks.set(element, count + 1);
    return () => {
      const remaining = (layoutTransitionLocks.get(element) ?? 1) - 1;
      if (remaining) { layoutTransitionLocks.set(element, remaining); return; }
      layoutTransitionLocks.delete(element);
      if (element.isConnected) void element.offsetWidth;
      element.removeAttribute(layoutGestureAttribute);
    };
  };
  const withLayoutTransitionsPaused = <T>(element: HTMLElement, run: () => T): T => {
    const resume = pauseLayoutTransitions(element);
    try { return run(); } finally { resume(); }
  };
  let outlined: HTMLElement | null = null;
  let inlineOutline: HTMLDivElement | undefined;
  let canvasHighlight: { element: HTMLElement; range: CanvasTextRange } | null = null;
  const clearCanvasHighlight = () => {
    const previous = canvasHighlight;
    if (!previous) return;
    canvasHighlight = null;
    const selection = window.getSelection();
    if (selection?.anchorNode && selection.focusNode &&
      previous.element.contains(selection.anchorNode) && previous.element.contains(selection.focusNode)) selection.removeAllRanges();
    send('text-selection', { selection: selectionLocator(previous.element), range: null });
  };
  const setNativeOutline = (element: HTMLElement | null, inside = false, inlineRect?: { left: number; top: number; width: number; height: number }) => {
    const box = inlineRect && inlineRect.width > 0 && inlineRect.height > 0 && element && element.getClientRects().length > 1 ? inlineRect : undefined;
    const target = box ? null : element;
    const marker = inside ? 'inside' : '';
    if (outlined !== target) outlined?.removeAttribute('data-slightnudge-native-selection');
    outlined = target;
    if (target && target.getAttribute('data-slightnudge-native-selection') !== marker) {
      target.setAttribute('data-slightnudge-native-selection', marker);
    }
    if (!box) {
      inlineOutline?.style.setProperty('display', 'none', 'important');
      return;
    }
    // CSS outlines trace every fragment of an inline element. Draw its union in
    // preview coordinates so wrapping does not split the selection border.
    if (!inlineOutline) {
      inlineOutline = document.createElement('div');
      inlineOutline.setAttribute('data-slightnudge-inline-selection', '');
      inlineOutline.setAttribute('aria-hidden', 'true');
      inlineOutline.style.cssText = 'all:initial!important;position:fixed!important;top:0!important;left:0!important;box-sizing:border-box!important;pointer-events:none!important;border:2px solid #0ccb8b!important;z-index:999999!important';
      document.documentElement.append(inlineOutline);
    }
    inlineOutline.style.setProperty('width', `${box.width}px`, 'important');
    inlineOutline.style.setProperty('height', `${box.height}px`, 'important');
    inlineOutline.style.setProperty('transform', `translate3d(${box.left}px, ${box.top}px, 0)`, 'important');
    inlineOutline.style.setProperty('display', 'block', 'important');
  };
  const setSelectedElement = (element: HTMLElement | null) => {
    if (selected !== element) {
      clearCanvasHighlight();
      setNativeOutline(null);
      desktopSurface?.configure(null, null);
    }
    selected = element;
    if (element) textColorTargets.set(element, canRecolorText(element));
  };
  const cssRules = new Set<string>();
  const unlayeredCssRules = new Set<string>();
  const SYSTEM_FONT_BASES = new Set(['-apple-system', 'blinkmacsystemfont', 'sf pro display', 'sf pro text', 'sf mono', 'new york', 'iowan old style', 'segoe ui', 'helvetica neue', 'helvetica', 'arial', 'georgia', 'times new roman', 'ui-sans-serif', 'ui-serif', 'ui-monospace', 'menlo', 'monaco', 'consolas', 'sans-serif', 'serif', 'monospace', 'system-ui']);
  const ensureFontUrl = (href: string) => {
    if (!/^https:\/\/fonts\.googleapis\.com\/css2\?/i.test(href)) return;
    if (document.head.querySelector(`link[data-slightnudge-font="${CSS.escape(href)}"]`)) return;
    const fontLink = document.createElement('link');
    fontLink.rel = 'stylesheet';
    fontLink.href = href;
    fontLink.dataset.slightnudgeFont = href;
    document.head.appendChild(fontLink);
  };
  const fontClass = '[class*="font-["]';
  const syncElementFonts = (el: Element) => {
    const cls = el.getAttribute('class') || '';
    for (const tok of cls.split(/\s+/)) {
      const bare = tok.split(':').pop() || '';
      const q = bare.match(/^font-\[[^[]*?'([^']+)'/);
      const raw = q?.[1] || bare.match(/^font-\[([^\],]+)/)?.[1];
      if (!raw) continue;
      const name = raw.replace(/['"]/g, '').replace(/_/g, ' ').trim();
      if (!name || /^\d+(?:px|rem|em|%)?$/.test(name) || SYSTEM_FONT_BASES.has(name.toLowerCase())) continue;
      const fam = encodeURIComponent(name).replace(/%20/g, '+');
      ensureFontUrl(`https://fonts.googleapis.com/css2?family=${fam}:ital,wght@0,400;0,500;0,600;0,700;0,800;1,400&display=swap`);
    }
  };
  const syncDocumentFonts = (scope: ParentNode = root) => scope.querySelectorAll(fontClass).forEach(syncElementFonts);
  const send = (type: string, extra: Record<string, unknown> = {}) => window.parent.postMessage({ channel: 'slightnudge', session, type, repositoryId, pageUrl: location.href, ...extra }, origin);
  const properties = ['fontSize', 'fontWeight', 'fontFamily', 'fontStyle', 'lineHeight', 'letterSpacing', 'textAlign', 'textDecorationLine', 'textTransform', 'color', 'backgroundColor', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'marginTop', 'marginRight', 'marginBottom', 'marginLeft', 'height', 'maxHeight', 'overflow', 'filter', 'backdropFilter', 'opacity', 'borderRadius', 'borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomLeftRadius', 'borderBottomRightRadius', 'borderWidth', 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth', 'borderStyle', 'borderColor', 'display', 'width', 'maxWidth', 'gap', 'columnGap', 'rowGap', 'flexDirection', 'justifyContent', 'alignItems', 'order', 'transform', 'translate', 'scale', 'rotate', 'zIndex', 'top', 'right', 'bottom', 'left', 'inset', 'cursor', 'whiteSpace', 'transitionProperty', 'transitionDuration', 'transitionDelay', 'transitionTimingFunction'];
  properties.push('position', 'backgroundImage', 'boxShadow', 'minWidth', 'minHeight', 'flexBasis', 'flexGrow', 'flexShrink', 'alignSelf', 'gridTemplateColumns', 'gridTemplateRows', 'flexWrap', 'aspectRatio', 'objectFit', 'objectPosition', 'overflowWrap', 'wordBreak');
  const propertyNames: Record<string, string> = { alignment: 'textAlign', textColor: 'color', textDecoration: 'textDecorationLine', blur: 'filter', backdropBlur: 'backdropFilter', roundedTl: 'borderTopLeftRadius', roundedTr: 'borderTopRightRadius', roundedBr: 'borderBottomRightRadius', roundedBl: 'borderBottomLeftRadius', ringWidth: 'boxShadow', ringColor: 'boxShadow', whitespace: 'whiteSpace', overflowWrap: 'overflowWrap', lineClamp: 'overflow' };
  const propertyGroups: Record<string, string[]> = {
    padding: ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft'],
    paddingInline: ['paddingInlineStart', 'paddingInlineEnd'],
    paddingBlock: ['paddingBlockStart', 'paddingBlockEnd'],
    margin: ['marginTop', 'marginRight', 'marginBottom', 'marginLeft'],
    marginInline: ['marginInlineStart', 'marginInlineEnd'],
    marginBlock: ['marginBlockStart', 'marginBlockEnd'],
    borderWidth: ['borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth'],
    borderStyle: ['borderTopStyle', 'borderRightStyle', 'borderBottomStyle', 'borderLeftStyle'],
    borderColor: ['borderTopColor', 'borderRightColor', 'borderBottomColor', 'borderLeftColor'],
    borderRadius: ['borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomRightRadius', 'borderBottomLeftRadius'],
    gap: ['rowGap', 'columnGap'],
    gridColumn: ['gridColumnStart', 'gridColumnEnd'],
    gridRow: ['gridRowStart', 'gridRowEnd'],
    inset: ['top', 'right', 'bottom', 'left'],
  };
  const measuredProperties = new Set([...properties, ...Object.values(propertyGroups).flat()]);
  const contextDependentStyles = new Set(['ringWidth', 'ringColor', 'lineClamp', 'transitionProperty', 'transitionDuration', 'transitionDelay', 'transitionTimingFunction', 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth', 'gridTemplateRows']);
  const propertiesFor = (name: string) => propertyGroups[name] ?? [propertyNames[name] ?? name];
  const layoutPropertyNames = new Map<string, string>(Object.entries(inlineLayoutNames).map(([name, css]) => [css, name]));
  const layoutProbe = document.createElement('div').style;
  const layoutValue = (css: string, value: unknown) => {
    if (!layoutPropertyNames.has(css) || typeof value !== 'string' || value.length > 160 || /[;{}\\]|url\s*\(/i.test(value) ||
      css !== 'font-family' && /["']/.test(value)) {
      throw new Error('This inline layout value cannot be verified.');
    }
    layoutProbe.removeProperty(css);
    if (value) layoutProbe.setProperty(css, value);
    const parsed = layoutProbe.getPropertyValue(css);
    if (value && !parsed) throw new Error('This inline layout value cannot be rendered.');
    return parsed;
  };
  const inlineLayoutMatches = (style: CSSStyleDeclaration, layout: CanvasInlineLayout | undefined, side: 'before' | 'after') =>
    Object.entries(layout || {}).every(([css, change]) => change && style.getPropertyValue(css) === layoutValue(css, change[side]) && !style.getPropertyPriority(css));
  const addStyleChecks = (checks: Set<string>, name: string) => {
    for (const property of propertiesFor(name)) if (measuredProperties.has(property)) checks.add(property);
    if (name === 'fontSize') checks.add('lineHeight');
    if (name === 'flexBasis' || name === 'aspectRatio') { checks.add('width'); checks.add('height'); }
  };
  const itemNumber = (value?: string) => value !== undefined && /^\d{1,3}$/.test(value) ? Number(value) : undefined;
  const locator = (element: HTMLElement) => ({
    path: element.dataset.sourceFile || '',
    line: Number(element.dataset.sourceLine),
    column: Number(element.dataset.sourceColumn) || (element.id ? 1 : 0),
    elementId: element.id || undefined,
    instance: instanceTrace(element.dataset.slightnudgeCallsite) ? element.dataset.slightnudgeCallsite : undefined,
    revision: element.dataset.slightnudgeRevision,
    itemIndex: itemNumber(element.dataset.slightnudgeItemIndex),
  });
  const key = (element: HTMLElement) => { const value = locator(element); return (value.elementId ? `${value.path}#${value.elementId}` : `${value.path}:${value.line}:${value.column}:${element.tagName.toLowerCase()}`) + (value.instance ? `@${value.instance}` : '') + (value.itemIndex !== undefined ? `~${value.itemIndex}` : ''); };
  const selectionLocator = (element: HTMLElement) => ({ ...locator(element), key: key(element), tagName: element.tagName.toLowerCase() });
  const nodes = () => [...root.querySelectorAll<HTMLElement>('[data-source-file]')].filter(element => { const value = locator(element); return value.path && Number.isSafeInteger(value.line) && value.line > 0 && Number.isSafeInteger(value.column) && value.column > 0; });
  const pathsMatch = (p1?: string | null, p2?: string | null): boolean => {
    if (!p1 || !p2) return false;
    if (p1 === p2) return true;
    const n1 = p1.replace(/\\/g, '/').replace(/^\.?\//, '').toLowerCase();
    const n2 = p2.replace(/\\/g, '/').replace(/^\.?\//, '').toLowerCase();
    return n1 === n2 || n1.endsWith('/' + n2) || n2.endsWith('/' + n1);
  };
  const matchesLocation = (value: ReturnType<typeof locator>, target: any) => pathsMatch(value.path, target?.path)
    && (!target.revision || value.revision === target.revision)
    && (!target.instance || value.instance === target.instance)
    && (target.itemIndex === undefined || value.itemIndex === target.itemIndex)
    && (target.elementId ? value.elementId === target.elementId : value.line === Number(target.line) && value.column === Number(target.column));
  const matches = (target: any) => {
    if (!target?.path) return [];
    const line = Number(target.line), column = Number(target.column);
    return [...root.querySelectorAll<HTMLElement>('[data-source-file]')].filter(element => {
      const sourceLine = Number(element.dataset.sourceLine);
      const sourceColumn = Number(element.dataset.sourceColumn) || (element.id ? 1 : 0);
      if (!Number.isSafeInteger(sourceLine) || sourceLine < 1 || !Number.isSafeInteger(sourceColumn) || sourceColumn < 1) return false;
      if (target.elementId ? element.id !== target.elementId : sourceLine !== line || sourceColumn !== column) return false;
      return matchesLocation(locator(element), target);
    });
  };
  let gestureMarkersChanged = false;
  const sourceMarker = '[data-source-file]';
  const containsSourceMarker = (node: Node) =>
    node instanceof Element && (node.hasAttribute('data-source-file') || node.querySelector(sourceMarker) !== null);
  const changesGestureMarkers = (records: MutationRecord[]) => records.some(record =>
    record.type === 'attributes'
      ? record.attributeName === 'data-source-file' || (record.target as Element).hasAttribute('data-source-file')
      : Array.from(record.addedNodes).some(containsSourceMarker) || Array.from(record.removedNodes).some(containsSourceMarker));
  const gestureMarkers = new MutationObserver(records => { gestureMarkersChanged ||= changesGestureMarkers(records); });
  const gestureLocatorKey = (target: any) => JSON.stringify([target?.path, target?.line, target?.column, target?.elementId, target?.instance, target?.revision, target?.itemIndex]);
  const gestureMatches = (target: any, locatorKey: string) => {
    const records = gestureMarkers.takeRecords();
    gestureMarkersChanged ||= changesGestureMarkers(records);
    // Reuse the unique match only while its locator and the marker tree agree.
    // A replacement, duplicate, or marker change forces the exact lookup again.
    if (gesture && !gestureMarkersChanged && gesture.locatorKey === locatorKey && root.contains(gesture.element) &&
      matchesLocation(locator(gesture.element), target)) return [gesture.element];
    return matches(target);
  };
  const waitForTargets = async (locations: any[]) => {
    if (!repositoryId || !continuous) return;
    // A React client signal at the root does not cover independently hydrating
    // Suspense boundaries. Native template nodes have no React host instance.
    const deadline = Date.now() + 10000;
    for (; ;) {
      if (Date.now() > deadline) throw new Error('This part of the page is still loading. Let it finish before editing again.');
      const targets = locations.flatMap(location => matches(location));
      if (targets.every(element => /\.(?:astro|vue|svelte|html?|ejs|hbs|njk|php)$/i.test(element.dataset.sourceFile || '') ||
        Object.getOwnPropertyNames(element).some(name => name.startsWith('__reactFiber$')))) return;
      await new Promise(resolve => setTimeout(resolve, 25));
    }
  };
  const labelNodes = new WeakMap<HTMLElement, ChildNode>();
  const labelWhitespace = new WeakMap<HTMLElement, { prefix: string; suffix: string }>();
  const plainTextTags = new Set([...leafTextTags, 'li', 'a', 'button']);
  const labelNode = (element: HTMLElement) => {
    const inlineChildren = () => [...element.children].every(child => /^(br|span|strong|em|b|i|small|wbr)$/i.test(child.tagName));
    const splitMotionText = element.dataset.sourceMotion === 'div'
      && element.firstElementChild?.tagName === 'BR'
      && inlineChildren();
    const hasInlineLabel = /^(h[1-6]|p|span|label|div)$/i.test(element.tagName) && element.childElementCount > 0 && inlineChildren();
    if (!splitMotionText && !hasInlineLabel && !/^(a|button)$/i.test(element.tagName)) return null;
    const cached = labelNodes.get(element); if (cached?.parentNode === element) return cached;
    const text = [...element.childNodes].filter(node => node.nodeType === 3 && node.textContent?.trim());
    if (text.length !== 1 || splitMotionText && !(text[0].compareDocumentPosition(element.firstElementChild!) & Node.DOCUMENT_POSITION_FOLLOWING)) return null;
    const raw = text[0].textContent || '';
    labelNodes.set(element, text[0]); labelWhitespace.set(element, { prefix: raw.match(/^\s*/)?.[0] || '', suffix: raw.match(/\s*$/)?.[0] || '' }); return text[0];
  };
  const formattedTextTag = /^(h[1-6]|p|span|label)$/i;
  const isInlineTextOnlyElement = (element: HTMLElement) =>
    (plainTextTags.has(element.tagName.toLowerCase()) || element.tagName === 'DIV')
    && [...element.childNodes].every(node => node.nodeType === Node.TEXT_NODE || node.nodeType === Node.COMMENT_NODE ||
      node instanceof HTMLSpanElement && !node.children.length || node instanceof HTMLBRElement &&
      formattedTextTag.test(element.tagName) && /\.[jt]sx?$/i.test(element.dataset.sourceFile || ''))
    && Boolean((element.textContent || '').trim());
  const hasTextParts = (element: HTMLElement) =>
    formattedTextTag.test(element.tagName) && element.childElementCount > 0 &&
    isInlineTextOnlyElement(element) &&
    [...element.children].every(child => !/\bmaterial-(?:icons|symbols)(?:-[a-z-]+)?\b/.test(child.className));
  const canEditInlineText = (element: HTMLElement) => continuous && !hasTextParts(element) && Boolean(labelNode(element) ||
    !element.childElementCount && (plainTextTags.has(element.tagName.toLowerCase()) || element.tagName === 'DIV' && Boolean(element.textContent?.trim())));
  const canSelectTextRanges = (element: HTMLElement) => continuous && isInlineTextOnlyElement(element);
  const canHighlightCanvasText = (element: HTMLElement) =>
    canSelectTextRanges(element) && !element.isContentEditable && (element.dataset.slightnudgeItemIndex === undefined || !element.childElementCount);
  const readTextSegments = (element: HTMLElement, includeEmptySpans = false): CanvasTextSegment[] | null => {
    const out: CanvasTextSegment[] = [];
    for (const child of element.childNodes) {
      if (child.nodeType === Node.COMMENT_NODE) continue;
      if (child.nodeType === Node.TEXT_NODE) {
        const text = child.textContent || '';
        if (!text) continue;
        const previous = out[out.length - 1];
        if (previous && previous.className === null && !previous.lineBreak) previous.text += text;
        else out.push({ text, className: null });
        continue;
      }
      if (child instanceof HTMLBRElement) {
        if (includeEmptySpans && (!out.length || out.at(-1)?.lineBreak)) out.push({ text: '', className: null });
        out.push({ text: '', className: null, lineBreak: true });
        continue;
      }
      if (child instanceof HTMLSpanElement && !child.children.length) {
        const text = child.textContent || '';
        if (!text && !includeEmptySpans) continue;
        out.push({ text, className: child.getAttribute('class') || '' });
        continue;
      }
      return null;
    }
    if (includeEmptySpans && out.at(-1)?.lineBreak) out.push({ text: '', className: null });
    return out.length ? out : null;
  };
  const textSegmentsMatch = (element: HTMLElement, expected: CanvasTextSegment[], includeEmptySpans = false) => {
    const actual = readTextSegments(element, includeEmptySpans);
    return Boolean(actual && actual.length === expected.length && actual.every((seg, index) =>
      seg.text === expected[index].text && seg.lineBreak === expected[index].lineBreak &&
      (seg.className === null ? expected[index].className === null : expected[index].className !== null && classMatches(seg.className, expected[index].className))
    ));
  };
  const writeTextSegments = (element: HTMLElement, segments: CanvasTextSegment[], preserveSpans = false) => {
    const breaks = [...element.children].filter(child => child instanceof HTMLBRElement);
    if (breaks.length !== segments.filter(segment => segment.lineBreak).length) throw new Error('The authored line breaks changed. Select the element again.');
    const spans = preserveSpans ? [...element.children].filter(child => !(child instanceof HTMLBRElement)) : [];
    if (preserveSpans && (spans.length !== segments.filter(segment => segment.className !== null).length ||
      spans.some(span => !(span instanceof HTMLSpanElement)))) throw new Error('The inline text structure changed. Select the element again.');
    const nodes: ChildNode[] = segments.map((segment, index) => {
      if (segment.lineBreak) return breaks.shift()!;
      if (segment.className === null) return document.createTextNode(segment.text);
      if (preserveSpans) {
        const span = spans.shift() as HTMLSpanElement;
        if (span.textContent !== segment.text) {
          const value = remember(span);
          span.textContent = segment.text;
          value.afterText = segment.text;
        }
        return span;
      }
      const span = document.createElement('span');
      span.dataset.slightnudgeInlineSpan = String(index);
      if (segment.className) span.setAttribute('class', segment.className);
      span.textContent = segment.text;
      return span;
    });
    element.replaceChildren(...nodes);
  };
  const inlineSpanSelectionAt = (host: HTMLElement, target: Element | null) => {
    const span = target?.closest<HTMLElement>('[data-slightnudge-inline-span]');
    if (!span || !host.contains(span)) return null;
    const text = span.textContent || '';
    if (!text.trim()) return null;
    const pre = document.createRange();
    pre.selectNodeContents(host);
    pre.setEndBefore(span);
    const start = pre.toString().length;
    return { start, end: start + text.length, text, spanClassName: span.getAttribute('class') || '' };
  };
  const textRangeChildren = (element: HTMLElement, range: { start: number; end: number }) => {
    const children: ChildNode[] = [];
    let start = 0;
    for (const child of element.childNodes) {
      if (child.nodeType === Node.COMMENT_NODE) continue;
      const end = start + (child.textContent?.length ?? 0);
      if (end > start && start < range.end && end > range.start) children.push(child);
      if (end >= range.end) break;
      start = end;
    }
    return children;
  };
  const styledPhraseHosts = (element: HTMLElement, range: CanvasTextRange): HTMLSpanElement[] => {
    const children = textRangeChildren(element, range);
    if (element.textContent?.slice(range.start, range.end) !== range.text || !children.length ||
        !children.every(child => child instanceof HTMLSpanElement && !child.children.length)) {
      throw new Error('The highlighted words changed. Select them again before styling.');
    }
    return children as HTMLSpanElement[];
  };
  const decoratedItemText = (element: HTMLElement) => {
    const icon = element.firstElementChild;
    if (element.dataset.slightnudgeItemDecorated !== 'true' || element.childElementCount !== 1 ||
      icon?.tagName !== 'SPAN' || icon.childElementCount ||
      ![...icon.classList].some(token => /^material-(?:icons|symbols)(?:-[a-z-]+)?$/.test(token))) return;
    const labels = [...element.childNodes].filter((node): node is Text => node.nodeType === Node.TEXT_NODE && Boolean(node.textContent?.trim()));
    return labels.length === 1 ? labels[0] : undefined;
  };
  const readText = (element: HTMLElement) => {
    if (editing === element && editingHost && editingHost !== element) return editingHost.textContent || '';
    if (element.dataset.slightnudgeItemDecorated === 'true') return decoratedItemText(element)?.data.trim() || '';
    const label = element.children.length && !hasTextParts(element) ? labelNode(element) : null;
    return label ? label.textContent!.trim() : element.textContent || '';
  };
  const caretAtPoint = (x: number, y: number) => {
    const position = document.caretPositionFromPoint?.(x, y);
    if (!position) return document.caretRangeFromPoint?.(x, y);
    const caret = document.createRange();
    caret.setStart(position.offsetNode, position.offset);
    caret.collapse(true);
    return caret;
  };
  const wordAtPoint = (element: HTMLElement, x: number, y: number) => {
    const caret = caretAtPoint(x, y);
    if (!caret || !element.contains(caret.startContainer)) return;
    const label = canEditInlineText(element) ? labelNode(element) : null;
    if (label && caret.startContainer !== label) return;
    const text = label ? readText(element) : element.textContent || '';
    if (!text || typeof Intl.Segmenter !== 'function') return;
    const preceding = document.createRange();
    preceding.selectNodeContents(element);
    preceding.setEnd(caret.startContainer, caret.startOffset);
    const offset = label ? caret.startOffset - (labelWhitespace.get(element)?.prefix.length || 0) : preceding.toString().length;
    if (offset < 0 || offset > text.length) return;
    const words = new Intl.Segmenter(undefined, { granularity: 'word' }).segment(text);
    const next = words.containing(offset), previous = words.containing(offset - 1);
    const word = next?.isWordLike ? next : previous?.isWordLike ? previous : undefined;
    if (word) return { start: word.index, end: word.index + word.segment.length, text: word.segment };
  };
  const setTextSelection = (host: HTMLElement, start: number, end: number) => {
    const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    let offset = 0;
    let started = false;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const limit = offset + (node.textContent?.length || 0);
      if (!started && start <= limit) { range.setStart(node, start - offset); started = true; }
      if (started && end <= limit) {
        range.setEnd(node, end - offset);
        const selection = window.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(range);
        return;
      }
      offset = limit;
    }
  };
  const paintedTextColor = (element: HTMLElement) => {
    const style = getComputedStyle(element);
    return style.getPropertyValue('-webkit-text-fill-color') || style.color;
  };
  const renderedTextHosts = (element: HTMLElement) => {
    const hosts: HTMLElement[] = [];
    const remaining = [element];
    let visited = 0;
    while (remaining.length) {
      const host = remaining.pop()!;
      if (/^(SCRIPT|STYLE|TEMPLATE|NOSCRIPT)$/.test(host.tagName)) continue;
      const style = getComputedStyle(host);
      if (style.display === 'none' || style.contentVisibility === 'hidden' || style.opacity === '0') continue;
      const textInput = host instanceof HTMLTextAreaElement || host instanceof HTMLInputElement &&
        /^(text|search|email|tel|url|password|number|button|submit|reset)$/.test(host.type);
      if (style.visibility === 'visible' && (textInput && host.value.trim() ||
        Array.from(host.childNodes).some(node => node.nodeType === Node.TEXT_NODE && node.textContent?.trim()))) hosts.push(host);
      if (++visited + remaining.length + host.childElementCount > 64) return [];
      for (const child of host.children) if (child instanceof HTMLElement) remaining.push(child);
    }
    return hosts;
  };
  const canRecolorText = (element: HTMLElement) => {
    const hosts = renderedTextHosts(element);
    if (!hosts.length) return false;
    const color = getComputedStyle(element).color;
    if (hosts.some(host => paintedTextColor(host) !== color)) return false;
    if (hosts.length === 1 && hosts[0] === element) return true;

    // Equal computed colors can come from independent rules. Probe once when
    // selecting the element, so scrolling never walks its text descendants.
    const style = element.getAttribute('style');
    const probeColor = color === 'rgb(13, 37, 63)' ? 'rgb(63, 37, 13)' : 'rgb(13, 37, 63)';
    try {
      element.setAttribute(colorProbeAttribute, '');
      element.style.setProperty('transition', 'none', 'important');
      element.style.setProperty('color', probeColor, 'important');
      return hosts.every(host => paintedTextColor(host) === probeColor);
    } finally {
      restoreInlineStyle(element, style);
      // Restore the authored colors while transitions are still paused.
      for (const host of hosts) void getComputedStyle(host).color;
      element.removeAttribute(colorProbeAttribute);
    }
  };
  const listLabelHost = (element: HTMLElement) => {
    const label = element.firstElementChild;
    if (!(label instanceof HTMLElement) || label.tagName !== 'SPAN' || element.childElementCount !== 1 ||
      [...element.childNodes].some(node => node.nodeType === Node.TEXT_NODE && Boolean(node.textContent?.trim())) ||
      [...label.children].some(child => Boolean(child.textContent?.trim()))) return;
    return label;
  };
  const itemTextSpan = (element: HTMLElement, item: CanvasItemText) => {
    if (item.decorated) {
      const node = decoratedItemText(element);
      if (!node || item.prefix || item.suffix) throw new Error('The decorated item no longer matches its source.');
      const text = node.data.trim();
      return { node, offset: node.data.indexOf(text), length: text.length };
    }
    const host = item.labelLocations ? listLabelHost(element) : element;
    if (!host || (item.labelLocations ? !item.labelLocations.some(location =>
      location.revision === element.dataset.slightnudgeRevision && matchesLocation(locator(host), location)) : element.children.length > 0)) {
      throw new Error('The list item label no longer matches its source.');
    }
    const current = readText(element);
    const start = item.prefix.length, end = current.length - item.suffix.length;
    if (end <= start || !current.startsWith(item.prefix) || !current.endsWith(item.suffix)) throw new Error('The list item text no longer matches its source.');
    let offset = 0;
    for (const node of host.childNodes) {
      if (node.nodeType !== Node.TEXT_NODE) continue;
      const limit = offset + (node.textContent?.length || 0);
      if (start >= offset && end <= limit) return { node: node as Text, offset: start - offset, length: end - start };
      offset = limit;
    }
    throw new Error('The list value is split across text nodes. Edit it in source.');
  };
  const projectItemText = (patch: any, element: HTMLElement) => {
    if (!patch.itemText) return patch;
    const item: CanvasItemText = patch.itemText;
    if (item.labelLocations || item.decorated) itemTextSpan(element, item);
    const variant = itemNumber(element.dataset.slightnudgeItemVariant);
    const before = variant === undefined ? undefined : item.before[variant];
    const after = variant === undefined ? undefined : item.after[variant];
    if (typeof before !== 'string' || typeof after !== 'string') throw new Error('The list item variant could not be verified.');
    return { ...patch, beforeText: item.prefix + before + item.suffix, text: item.prefix + after + item.suffix };
  };
  const writeText = (element: HTMLElement, text: string, item?: CanvasItemText) => {
    if (item) {
      if (readText(element) === text) return;
      const span = itemTextSpan(element, item);
      span.node.replaceData(span.offset, span.length, text.slice(item.prefix.length, text.length - item.suffix.length));
      return;
    }
    const node = element.children.length ? labelNode(element) : null;
    if (node) { const spacing = labelWhitespace.get(element); node.textContent = (spacing?.prefix || '') + text + (spacing?.suffix || ''); }
    else if (!element.children.length) element.textContent = text;
    else throw new Error('Select a single static text label.');
  };
  const isButtonPart = (child: Element, button: HTMLElement) => button.tagName === 'BUTTON' && child.parentElement === button
    && child.matches('div[data-source-file],span[data-source-file]') && child.childElementCount === 0 && !button.textContent?.trim();
  const hasButtonPart = (element: HTMLElement) => element.tagName === 'BUTTON' && [...element.children].some(child => isButtonPart(child, element));
  const backgroundSurface = (layer: HTMLElement) => {
    const parent = layer.parentElement;
    if (!parent?.hasAttribute('data-source-file') || !(layer instanceof HTMLElement) ||
      !layer.matches('div,span') || layer.childElementCount || layer.textContent?.trim() || layer.onclick ||
      layer.matches('[id],[tabindex],[role]:not([role="presentation"],[role="none"]),[aria-label],[aria-labelledby],[title],[contenteditable]')) return layer;
    const style = getComputedStyle(layer);
    if (style.position !== 'absolute' || style.cursor === 'pointer' || style.clipPath !== 'none' ||
      [style.transform, style.translate, style.scale, style.rotate].some(value => value && value !== 'none') || layer.offsetParent !== parent ||
      layer.offsetLeft !== 0 || layer.offsetTop !== 0 || layer.offsetWidth !== parent.clientWidth ||
      layer.offsetHeight !== parent.clientHeight || style.backgroundImage === 'none' && style.backgroundColor === 'rgba(0, 0, 0, 0)') return layer;
    const surface = getComputedStyle(parent);
    // A full-cover paint layer inside a clipped box shares the parent's visible edge.
    // Keep the layer addressable from the source tree.
    return /^(hidden|clip)(?:\s+(?:hidden|clip))?$/.test(surface.overflow) &&
      (surface.backgroundColor !== 'rgba(0, 0, 0, 0)' || surface.backgroundImage !== 'none') ? parent : layer;
  };
  const sourceElement = (target: Element) => {
    const icon = target.closest<HTMLElement>('svg[data-source-file]');
    if (icon) return icon;
    const button = target.closest<HTMLElement>('a[data-source-file],button[data-source-file]');
    if (button && (editing === button || !target.closest('img'))) {
      return editing !== button && target instanceof HTMLElement && isButtonPart(target, button) ? target : button;
    }
    // A ligature icon beside a literal label is part of that control or badge.
    if (target instanceof HTMLElement && target.tagName === 'SPAN' && !target.childElementCount &&
      [...target.classList].some(name => /^(?:material-icons|material-symbols)(?:-[a-z-]+)?$/.test(name))) {
      const badge = target.parentElement;
      if (badge?.hasAttribute('data-source-file') &&
        [...badge.childNodes].some(node => node.nodeType === Node.TEXT_NODE && node.textContent?.trim())) return badge;
    }
    const layer = target.closest<HTMLElement>('[data-source-file]');
    if (layer?.tagName === 'SPAN' && !layer.matches('[id], [role], [tabindex], [contenteditable], [aria-label]') &&
        layer.parentElement?.hasAttribute('data-source-file') && hasTextParts(layer.parentElement)) {
      const { display, position } = getComputedStyle(layer);
      if (display === 'inline' && position !== 'absolute' && position !== 'fixed') return layer.parentElement;
    }
    return layer && backgroundSurface(layer);
  };
  const pickSource = (event: { clientX: number; clientY: number }, target: Element) => {
    const source = sourceElement(target);
    if (!source || !root.contains(source) || /^(A|INPUT|TEXTAREA|SELECT)$/.test(source.tagName)
      || source.tagName === 'BUTTON' && !hasButtonPart(source)) return source;
    if (target === source) {
      // Rounded corners can send the click to the row. Use the one visible
      // direct control whose box contains it, leaving the gap selectable.
      const controls = [...target.children].filter((child): child is HTMLElement => {
        if (!(child instanceof HTMLElement) || !child.matches('a[data-source-file],button[data-source-file]')) return false;
        const rect = child.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX >= rect.right || event.clientY < rect.top || event.clientY >= rect.bottom) return false;
        const style = getComputedStyle(child);
        return style.visibility === 'visible' && style.pointerEvents !== 'none' && Number.parseFloat(style.opacity) > 0 &&
          [style.borderTopLeftRadius, style.borderTopRightRadius, style.borderBottomLeftRadius, style.borderBottomRightRadius].some(radius => Number.parseFloat(radius) > 0);
      });
      if (controls.length === 1) return controls[0];
    }
    // The browser omits pointer-transparent content from hit testing. Probe
    // only the disabled branches of the element that actually received input.
    const branches = [...target.children].filter(child => {
      if (child.closest('[inert], [aria-hidden="true"]') || getComputedStyle(child).pointerEvents !== 'none') return false;
      const rect = child.getBoundingClientRect();
      return rect.left <= event.clientX && event.clientX < rect.right && rect.top <= event.clientY && event.clientY < rect.bottom;
    });
    if (!branches.length) return source;
    try {
      for (const branch of branches) branch.setAttribute('data-slightnudge-pick-children', '');
      const hit = document.elementFromPoint(event.clientX, event.clientY);
      const nested = hit && sourceElement(hit);
      return nested && branches.some(branch => branch.contains(nested)) ? nested : source;
    } finally {
      for (const branch of branches) branch.removeAttribute('data-slightnudge-pick-children');
    }
  };
  const isIdentityCssTransform = (value: string | undefined) => !value || value === 'none' || value === 'matrix(1, 0, 0, 1, 0, 0)';
  const isTranslationTransform = (value: string | undefined) => {
    if (isIdentityCssTransform(value)) return true;
    const matrix = new DOMMatrixReadOnly(value);
    return matrix.is2D && matrix.a === 1 && matrix.b === 0 && matrix.c === 0 && matrix.d === 1;
  };
  const hasAxisAlignedOutline = (element: HTMLElement, style: CSSStyleDeclaration) => {
    for (let node: HTMLElement | null = element; node; node = node.parentElement) {
      const css = node === element ? style : getComputedStyle(node);
      if ((css.rotate && css.rotate !== 'none') || (css.scale && css.scale !== 'none') ||
          css.perspective !== 'none' || !isTranslationTransform(css.transform)) return false;
    }
    return true;
  };
  const outlineRadiiKey = (css: CSSStyleDeclaration | Record<string, unknown>) =>
    `${css.borderTopLeftRadius}|${css.borderTopRightRadius}|${css.borderBottomRightRadius}|${css.borderBottomLeftRadius}`;
  type SelectionTransforms = { projected?: boolean; transformChain?: SerializedTransformFrame[] };
  const readTransformChain = (targetEl: HTMLElement): SelectionTransforms => {
    const domNodes: HTMLElement[] = [];
    let cursor: HTMLElement | null = targetEl;
    let steps = 0;
    while (cursor && steps++ < 128) { domNodes.push(cursor); cursor = cursor.parentElement; }
    domNodes.reverse();
    const docEl = document.documentElement, body = document.body;
    const bodyStyle = body ? getComputedStyle(body) : null;
    const isBodyPlainStatic = !body || !bodyStyle ? true : (
      bodyStyle.position === 'static' &&
      isIdentityCssTransform(bodyStyle.translate || '') &&
      isIdentityCssTransform(bodyStyle.rotate || '') &&
      isIdentityCssTransform(bodyStyle.scale || '') &&
      isIdentityCssTransform(bodyStyle.transform || '') &&
      body.clientLeft === 0 && body.clientTop === 0 && body.scrollLeft === 0 && body.scrollTop === 0
    );
    const frames: SerializedTransformFrame[] = [];
    for (let i = 0; i < domNodes.length; i++) {
      const el = domNodes[i], st = getComputedStyle(el);
      if (measuredSelection && (st.perspective !== 'none' || st.transform.startsWith('matrix3d(') || /^(?:[xy]\s|[-\d.]+\s+[-\d.]+\s)/.test(st.rotate))) {
        return { projected: true as const };
      }
      const width = el.offsetWidth || 0, height = el.offsetHeight || 0;
      const originParts = (st.transformOrigin || '').trim().split(/\s+/);
      const ox = Number.parseFloat(originParts[0] || ''), oy = Number.parseFloat(originParts[1] || '');
      let offsetX = 0, offsetY = 0;
      if (i === 0) {
        offsetX = el === docEl ? 0 : el.offsetLeft || 0;
        offsetY = el === docEl ? 0 : el.offsetTop || 0;
      } else {
        const parent = domNodes[i - 1];
        if (el === body && parent === docEl) {
          if (!isBodyPlainStatic || el === targetEl) {
            offsetX = Number.parseFloat(st.marginLeft) || 0;
            offsetY = Number.parseFloat(st.marginTop) || 0;
          }
        } else {
          const op = el.offsetParent as HTMLElement | null;
          if (op === parent) {
            offsetX = parent === body ? el.offsetLeft : el.offsetLeft + parent.clientLeft;
            offsetY = parent === body ? el.offsetTop : el.offsetTop + parent.clientTop;
          } else if (op === parent.offsetParent) {
            offsetX = el.offsetLeft - parent.offsetLeft;
            offsetY = el.offsetTop - parent.offsetTop;
          } else if (op === null && st.position === 'fixed') {
            offsetX = el.offsetLeft;
            offsetY = el.offsetTop;
          } else {
            const opIdx = op ? domNodes.indexOf(op) : -1;
            if (opIdx >= 0 && opIdx < i) {
              let sumPrevX = 0, sumPrevY = 0;
              for (let k = opIdx + 1; k < i; k++) { sumPrevX += frames[k].offsetX; sumPrevY += frames[k].offsetY; }
              const opBorderX = op && op !== body ? op.clientLeft : 0, opBorderY = op && op !== body ? op.clientTop : 0;
              offsetX = el.offsetLeft + opBorderX - sumPrevX;
              offsetY = el.offsetTop + opBorderY - sumPrevY;
            } else {
              offsetX = el.offsetLeft - parent.offsetLeft;
              offsetY = el.offsetTop - parent.offsetTop;
            }
          }
        }
      }
      frames.push({
        offsetX, offsetY, width, height,
        scrollLeft: el.scrollLeft || 0, scrollTop: el.scrollTop || 0,
        translate: st.translate && st.translate !== 'none' ? st.translate : undefined,
        rotate: st.rotate && st.rotate !== 'none' ? st.rotate : undefined,
        scale: st.scale && st.scale !== 'none' ? st.scale : undefined,
        transform: st.transform && st.transform !== 'none' ? st.transform : undefined,
        transformOriginX: Number.isFinite(ox) ? ox : width / 2,
        transformOriginY: Number.isFinite(oy) ? oy : height / 2,
      });
    }
    return { transformChain: frames.slice(-64) };
  };
  const isVisible = (element: HTMLElement) => element.checkVisibility?.({ checkOpacity: true, checkVisibilityCSS: true });
  type SelectionMeasurement = { rect: DOMRect; visible: boolean | undefined };
  const describe = (element: HTMLElement, includeChain = true, measurement?: SelectionMeasurement) => {
    const rect = measurement?.rect ?? element.getBoundingClientRect(), style = getComputedStyle(element);
    const { projected, transformChain } = includeChain ? readTransformChain(element) : {};
    const nativeOutline = includeChain && (projected || measuredSelection && foreignPreview && element === selected);
    let parent = element.parentElement;
    while (parent && parent !== root && !parent.hasAttribute('data-source-file')) parent = parent.parentElement;
    const text = readText(element), tagName = element.tagName.toLowerCase();
    const textOverflowsBox = includeChain
      ? style.overflowWrap === 'normal' &&
      style.wordBreak !== 'break-all' &&
      style.whiteSpace !== 'nowrap' &&
      element.scrollWidth > element.clientWidth + 2
      : undefined;
    return {
      ...locator(element), key: key(element), parentKey: parent && parent !== root ? key(parent) : undefined,
      tagName, sourceTagName: tagName, className: element.getAttribute('class') || '', textContent: text,
      inlineTranslate: includeChain ? element.style.translate || undefined : undefined,
      name: (['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'a', 'button', 'label'].includes(tagName) ? text.trim().replace(/\s+/g, ' ').slice(0, 60) : (element.getAttribute('class') || '').split(' ').find(value => value.startsWith('sn-playground-'))?.replace('sn-playground-', '').replaceAll('-', ' ') || tagName),
      hasNonTextChildren: Array.from(element.children).some((ch) => !/^(span|strong|em|b|i|small|br|wbr)$/i.test(ch.tagName)),
      inlineTextEditable: includeChain ? canEditInlineText(element) : undefined,
      formattedTextEditable: includeChain ? continuous && hasTextParts(element) : undefined,
      textRangeSelectable: includeChain ? canSelectTextRanges(element) : undefined,
      textOverflowsBox: textOverflowsBox || undefined,
      textColorEditable: textColorTargets.get(element),
      hasInspectableButtonPart: hasButtonPart(element) || undefined,
      itemVariant: itemNumber(element.dataset.slightnudgeItemVariant),
      itemLabel: element.dataset.slightnudgeItemIndex !== undefined ? Boolean(listLabelHost(element)) : undefined,
      attributes: element instanceof SVGSVGElement ? Object.fromEntries(['width', 'height', 'stroke-width', 'stroke'].map(name => [name, element.getAttribute(name)])) : element.tagName === 'IMG' ? { src: element.getAttribute('src'), alt: element.getAttribute('alt'), srcSet: element.getAttribute('srcset'), responsive: element.closest('picture') || element.hasAttribute('srcset') ? 'true' : null } : element instanceof HTMLAnchorElement ? { href: element.getAttribute('href'), target: element.getAttribute('target'), rel: element.getAttribute('rel') } : element instanceof HTMLButtonElement ? { type: element.getAttribute('type'), disabled: element.getAttribute('disabled') } : element instanceof HTMLInputElement ? { type: element.type } : undefined,
      computed: {
        ...Object.fromEntries(properties.map(property => [property, style[property as any]])),
        display: style.display, direction: style.direction, gridRowStart: style.gridRowStart, gridColumnStart: style.gridColumnStart,
        parentDisplay: element.parentElement ? getComputedStyle(element.parentElement).display : ''
      },
      rect: { top: rect.top, left: rect.left, width: rect.width, height: rect.height },
      canMeasureResize: includeChain && continuous ? true : undefined,
      sourceSizeEditable: element.dataset.slightnudgeSizeSource === 'static' ? true : element.dataset.slightnudgeSizeSource === 'blocked' ? false : undefined,
      sourceNative: element.dataset.slightnudgeSourceTag === 'native' ? true : element.dataset.slightnudgeSourceTag === 'component' ? false : undefined,
      sourceMappedLink: tagName === 'a' && element.dataset.slightnudgeMappedLink === 'true' || undefined,
      directChildCount: element.childElementCount,
      visible: includeChain ? (measurement ? measurement.visible : isVisible(element)) : undefined,
      projected, nativeOutline: nativeOutline || undefined, transformChain,
      prefersDark: includeChain && darkColorScheme.matches || undefined,
    };
  };
  const catalog = () => {
    const layers = new Map<string, ReturnType<typeof describe> & { instances: number }>();
    for (const element of nodes()) { const value = describe(element, false), existing = layers.get(value.key); if (existing) existing.instances++; else layers.set(value.key, { ...value, instances: 1 }); }
    send('source-tree', { layers: [...layers.values()] });
  };
  let layoutDragging = false;
  let viewportCatalogPending = false;
  const flushViewportCatalog = () => {
    if (layoutDragging || !viewportCatalogPending) return;
    viewportCatalogPending = false;
    catalog();
  };
  let lastGeometry: {
    element: HTMLElement; key: string; revision?: string; rect: ReturnType<typeof describe>['rect'];
    visible?: boolean; projected?: boolean; translationOnly: boolean; nativeOutline?: boolean; inline: boolean; radii: string;
  } | undefined;
  const surroundingTextRects = (element: HTMLElement, origin: { left: number; top: number }) => {
    const rects: { left: number; top: number; width: number; height: number }[] = [];
    const range = document.createRange();
    let parent = element.parentElement;
    for (let level = 0; parent && level < 8; level++, parent = parent.parentElement) {
      // A span can share a headline with plain text nodes that have no layer of their own.
      for (const node of parent.childNodes) {
        if (node.nodeType !== Node.TEXT_NODE || !node.textContent?.trim()) continue;
        range.selectNodeContents(node);
        for (const rect of range.getClientRects()) {
          if (!rect.width || !rect.height) continue;
          rects.push({ left: rect.left - origin.left, top: rect.top - origin.top, width: rect.width, height: rect.height });
          if (rects.length === 32) return rects;
        }
      }
      if (parent === root || !getComputedStyle(parent).display.startsWith('inline')) break;
    }
    return rects.length ? rects : undefined;
  };
  const describeSelection = (element: HTMLElement, measurement?: SelectionMeasurement) => {
    const description = describe(element, true, measurement);
    const projected = description.projected;
    const inline = description.computed.display === 'inline';
    const translationOnly = !description.transformChain?.some(frame => frame.rotate || frame.scale || !isTranslationTransform(frame.transform));
    lastGeometry = { element, key: description.key, revision: description.revision, rect: description.rect, visible: description.visible,
      projected, translationOnly, nativeOutline: description.nativeOutline, inline, radii: outlineRadiiKey(description.computed) };
    // Keep the visible outline in the same paint as the element. Only handle
    // positions need to cross the window messaging boundary.
    if (element === selected) setNativeOutline(description.nativeOutline && inspectEnabled && description.visible !== false ? element : null,
      !projected, inline ? description.rect : undefined);
    return { ...description, surroundingTextRects: description.computed.display.startsWith('inline')
      ? surroundingTextRects(element, description.rect) : undefined };
  };
  const sendSelectionRect = (previous: NonNullable<typeof lastGeometry>, rect: SelectionMeasurement['rect'], measuredGesture = false, resizeLimited?: boolean) => {
    previous.rect = rect;
    if (previous.inline && previous.nativeOutline && previous.element === selected && inspectEnabled) {
      setNativeOutline(previous.visible === false ? null : previous.element, !previous.projected, rect);
    }
    send('source-geometry', { measuredGesture, selection: {
      key: previous.key, revision: previous.revision, resizeLimited,
      rect: { top: rect.top, left: rect.left, width: rect.width, height: rect.height },
    } });
  };
  const geometry = (draggedElement?: HTMLElement, measurement?: SelectionMeasurement, allowRectOnly = false) => {
    const element = draggedElement || selected;
    if (measurement && element === selected) desktopSurface?.trackLayout(measurement.rect);
    else desktopSurface?.refresh();
    if (!element?.isConnected) return;
    const resizeLimited = draggedElement && gesture?.element === element ? gesture.resizeLimited : undefined;
    const previous = lastGeometry;
    if (allowRectOnly && previous?.element === element && previous.nativeOutline && !previous.projected && previous.translationOnly) {
      const rect = element.getBoundingClientRect();
      const visible = isVisible(element);
      const style = getComputedStyle(element);
      if (visible === previous.visible && previous.radii === outlineRadiiKey(style) && hasAxisAlignedOutline(element, style)) {
        sendSelectionRect(previous, rect, true, resizeLimited);
        return;
      }
      measurement = { rect, visible };
    }
    const selection = describeSelection(element, measurement);
    const localSize = typeof resizeLimited === 'boolean' && (lastGeometry?.projected || !lastGeometry?.translationOnly)
      ? { resizedWidth: element.offsetWidth, resizedHeight: element.offsetHeight } : {};
    send('source-rect', { selection: { ...selection, ...localSize, resizeLimited }, measuredGesture: Boolean(draggedElement) });
  };
  const iconNodesMatch = (nodes: ChildNode[], shape: IconShape) => nodes.length === shape.nodes.length && nodes.every((node, index) => {
    if (!(node instanceof SVGElement)) return false;
    const [tag, attrs] = shape.nodes[index];
    return node.localName === tag && node.attributes.length === Object.keys(attrs).length && Object.entries(attrs).every(([name, value]) => node.getAttribute(name) === value);
  });
  const iconMatches = (element: HTMLElement, shape: IconShape, classes: string) => element instanceof SVGSVGElement && element.getAttribute('viewBox') === '0 0 24 24' && classMatches(element.getAttribute('class'), classes) && iconNodesMatch([...element.childNodes], shape);
  const paintIcon = (element: HTMLElement, shape: IconShape, classes: string) => {
    element.setAttribute('class', runtimeClasses(classes, element.getAttribute('class')));
    element.replaceChildren(...shape.nodes.map(([tag, attributes]) => { const node = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value); return node; }));
  };
  // Verify the preview's declarations while the page continues to animate its own properties.
  const inlineStylesIntact = (element: HTMLElement, after: string | null | undefined, properties: Set<string>) => {
    if (!properties.size || element.getAttribute('style') === after) return true;
    const expected = document.createElement('div').style;
    expected.cssText = after || '';
    return [...properties].every(property => element.style.getPropertyValue(property) === expected.getPropertyValue(property)
      && element.style.getPropertyPriority(property) === expected.getPropertyPriority(property));
  };
  const intact = (element: HTMLElement) => { const value = snapshots.get(element); return !value || (!value.icon || iconMatches(element, value.icon.after, value.icon.afterClassName) && iconNodesMatch(value.icon.beforeNodes, value.icon.before)) && Object.entries(value.attributes || {}).every(([name, attr]) => element.getAttribute(name) === attr.after) && classMatches(element.getAttribute('class'), value.afterClass || null) && inlineStylesIntact(element, value.afterStyle, value.inlineStyleProperties) && (editing === element || stagedText.has(element) || (value.afterTextSegments ? textSegmentsMatch(element, value.afterTextSegments, value.preserveTextSpans) : value.afterText === undefined || readText(element) === value.afterText)); };
  const remember = (element: HTMLElement) => {
    if (!snapshots.has(element)) snapshots.set(element, { classes: element.getAttribute('class'), text: readText(element), html: element.innerHTML, style: element.getAttribute('style'), afterClass: element.getAttribute('class'), afterStyle: element.getAttribute('style'), inlineStyleProperties: new Set(), checks: new Set() });
    return snapshots.get(element)!;
  };
  // Temporary feedback has its own stylesheet so it cannot touch the authored
  // class or inline-style snapshots, or participate in verification.
  const styleIntents = new Map<number, { element: HTMLElement; selector: string; declarations: string; gesture?: 'move' | 'resize'; resumeLayoutTransitions?: () => void }>();
  const intentSheet = document.createElement('style');
  const intentAttribute = 'data-slightnudge-style-intent';
  const verifyingIntents = 'data-slightnudge-verifying-styles';
  const intentProperties = new Set([
    'font-family', 'font-weight', 'font-size', 'font-style', 'text-decoration-line', 'text-align', 'text-transform', 'line-height', 'letter-spacing', 'white-space', 'overflow-wrap', 'word-break',
    'color', 'background-color', 'opacity', 'display', 'width', 'max-width', 'height', 'gap', 'row-gap', 'column-gap',
    'padding', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
    'border-color', 'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color',
    'border-radius', 'border-top-left-radius', 'border-top-right-radius', 'border-bottom-left-radius', 'border-bottom-right-radius',
  ]);
  const paintStyleIntents = () => {
    // The theme layer lets pending feedback win over authored important utilities.
    const rules = [...styleIntents.values()].filter(entry => entry.element !== gesture?.element || !entry.gesture ||
      (entry.gesture === 'move' ? !gesture.moving : !gesture.previewResize)).map(entry => {
      // Keep transitions paused during verification so checking the source
      // translation cannot animate back through an older pending position.
      const transition = entry.gesture ? `${entry.selector}{transition:none!important}` : '';
      return `${transition}:where(:root:not([${verifyingIntents}])) ${entry.selector}{${entry.declarations}}`;
    });
    intentSheet.textContent = `@layer theme {\n${rules.join('\n')}\n}`;
    if (styleIntents.size && !intentSheet.isConnected) document.head.append(intentSheet);
    if (!styleIntents.size) intentSheet.remove();
  };
  const hasHeldGesture = (element: HTMLElement, kind: 'move' | 'resize') => [...styleIntents.values()].some(entry => entry.gesture === kind && entry.element === element);
  const hasHeldMove = (element: HTMLElement) => hasHeldGesture(element, 'move');
  const hasStyleIntent = (element: HTMLElement) => [...styleIntents.values()].some(entry => entry.element === element);
  const keepStyleIntent = (id: number, element: HTMLElement, declarations: string, kind?: 'move' | 'resize') => {
    const revision = element.dataset.slightnudgeRevision;
    const revisionSelector = revision ? `[data-slightnudge-revision="${CSS.escape(revision)}"]` : '';
    styleIntents.set(id, { element, selector: `[${intentAttribute}~="${id}"]${revisionSelector}`, declarations, gesture: kind,
      resumeLayoutTransitions: kind ? pauseLayoutTransitions(element) : undefined });
    element.setAttribute(intentAttribute, [...styleIntents].filter(([, pending]) => pending.element === element).map(([key]) => key).join(' '));
    paintStyleIntents();
  };
  const finishStyleIntent = (id: number) => {
    const entry = styleIntents.get(id);
    if (!entry) return false;
    styleIntents.delete(id);
    const remaining = [...styleIntents].filter(([, pending]) => pending.element === entry.element).map(([key]) => key);
    if (remaining.length) entry.element.setAttribute(intentAttribute, remaining.join(' '));
    else entry.element.removeAttribute(intentAttribute);
    paintStyleIntents();
    entry.resumeLayoutTransitions?.();
    return true;
  };
  const startStyleIntent = (id: number, target: any, styles: unknown[]) => {
    if (!continuous || !inspectEnabled || gesture || editing || styleIntents.has(id) || styles.length > intentProperties.size) return;
    const found = matches(target);
    const element = found[0];
    if (found.length !== 1 || !(element instanceof HTMLElement) || element.localName !== target.tagName || !intact(element)) return;
    const declaration = document.createElement('span').style;
    for (const pair of styles) {
      if (!Array.isArray(pair)) return;
      const [name, value] = pair;
      if (!intentProperties.has(name) || typeof value !== 'string' || value.length > 300 || /[;{}]|\burl\s*\(/i.test(value) || !CSS.supports(name, value)) return;
      declaration.setProperty(name, value, 'important');
    }
    if (!declaration.length) return;
    declaration.setProperty('transition', 'none', 'important');
    keepStyleIntent(id, element, declaration.cssText);
    changed();
  };
  const withoutStyleIntents = <T>(run: () => T): T => {
    const page = document.documentElement;
    if (!styleIntents.size || page.hasAttribute(verifyingIntents)) return run();
    page.setAttribute(verifyingIntents, '');
    try { return run(); } finally { page.removeAttribute(verifyingIntents); }
  };
  const projectClassArgument = (patch: any, element: HTMLElement) => {
    if (!patch.classArgument) return patch;
    const snapshot = snapshots.get(element);
    const baseline = (snapshot ? snapshot.classes : element.getAttribute('class')) ?? '';
    const tokens = (value: string) => value.split(/\s+/).filter(Boolean);
    const authored = tokens(patch.beforeClassName ?? '');
    const rendered = tokens(baseline);
    const offsets = rendered.flatMap((_, index) =>
      authored.every((token, position) => token === rendered[index + position]) ? [index] : []);
    if (!authored.length || offsets.length !== 1) {
      throw new Error('The editable class argument could not be matched uniquely in the live class list.');
    }
    const index = offsets[0];
    rendered.splice(index, authored.length, ...tokens(patch.className ?? ''));
    return { ...patch, classArgument: undefined, beforeClassName: baseline, className: rendered.join(' ') };
  };
  const imageSource = (raw: string) => { const url = new URL(raw, location.href); return url.searchParams.has('url') && url.searchParams.has('w') ? url.searchParams.get('url')! : raw; };
  const replaceOptimizedUrl = (raw: string, replacement: string) => {
    const url = new URL(raw, location.href);
    if (!url.searchParams.has('url') || !url.searchParams.has('w')) return replacement;
    url.searchParams.set('url', replacement);
    return /^https?:/i.test(raw) ? url.toString() : url.pathname + url.search;
  };
  const projectImagePatch = (patch: any, saved = false) => {
    if (!patch.nextImage || !Object.prototype.hasOwnProperty.call(patch.attributes || {}, 'src')) return patch;
    const found = matches(saved ? patch.after : patch.before);
    if (found.length !== 1 || !(found[0] instanceof HTMLImageElement) || found[0].getAttribute('data-source-image') !== 'next') throw new Error('The optimized image source mapping is unavailable.');
    const element = found[0], owned = snapshots.get(element)?.attributes;
    const raw = saved ? element.getAttribute('src') : owned?.src ? owned.src.before : element.getAttribute('src');
    const marker = saved ? element.getAttribute('data-source-image-src') : owned?.['data-source-image-src'] ? owned['data-source-image-src'].before : element.getAttribute('data-source-image-src');
    if (!raw || !marker || imageSource(raw) !== marker) throw new Error('The optimized image changed outside its source.');
    if (!saved && patch.beforeAttributes?.src !== null && patch.beforeAttributes?.src !== undefined && patch.beforeAttributes.src !== marker) throw new Error('The optimized source revision does not match this draft.');
    const set = saved ? element.getAttribute('srcset') : owned?.srcset ? owned.srcset.before : element.getAttribute('srcset');
    const replacement = patch.attributes.src;
    if (saved && replacement === null) { const attributes = { ...patch.attributes }; delete attributes.src; return { ...patch, attributes }; }
    if (saved && marker !== replacement) throw new Error('The saved optimized source does not match the draft.');
    const srcset = set ? set.split(',').map(candidate => { const entry = candidate.trim().match(/^(\S+)\s+(\d+(?:\.\d+)?[wx])$/); if (!entry || imageSource(entry[1]) !== marker) throw new Error('The optimized image candidates changed outside their source.'); return replaceOptimizedUrl(entry[1], replacement) + ' ' + entry[2]; }).join(', ') : null;
    return { ...patch, attributes: { ...patch.attributes, src: replaceOptimizedUrl(raw, replacement), srcset, 'data-source-image-src': replacement }, beforeAttributes: { ...patch.beforeAttributes, src: raw, srcset: set, 'data-source-image-src': marker } };
  };
  const restoreInlineStyle = (element: HTMLElement, style: string | null) => {
    // Reflect pending CSSOM writes before removing an originally absent attribute.
    element.setAttribute('style', style ?? '');
    if (style === null) element.removeAttribute('style');
  };
  const restoreGesture = () => {
    if (!gesture) return;
    const { element, style, moving, previewResize, resumeLayoutTransitions } = gesture;
    gesture = null;
    gestureMarkers.disconnect();
    gestureMarkersChanged = false;
    // Restore the authored geometry before re-enabling the project's transitions.
    restoreInlineStyle(element, style);
    element.style.setProperty('transition', 'none', 'important');
    void element.offsetWidth;
    restoreInlineStyle(element, style);
    if (moving && hasHeldMove(element) || previewResize && hasHeldGesture(element, 'resize')) paintStyleIntents();
    resumeLayoutTransitions?.();
  };
  const authoredPosition = (element: HTMLElement) => {
    const inline = element.style.translate;
    if (inline && inline !== 'none') return inlinePosition(inline) ?? { x: NaN, y: NaN };
    const offsets = { x: 0, y: 0 };
    for (const token of (element.getAttribute('class') || '').split(/\s+/)) {
      const match = /^(-)?translate-([xy])-\[(-?\d+)px\]$/.exec(token);
      if (match) offsets[match[2] as 'x' | 'y'] = (match[1] ? -1 : 1) * Number(match[3]);
    }
    return offsets;
  };
  const positionMatches = (element: HTMLElement, x: number, y: number) => {
    const style = getComputedStyle(element), matrix = new DOMMatrixReadOnly(style.transform === 'none' ? undefined : style.transform);
    if (style.display === 'inline' && !element.matches('img, input, video, canvas, iframe, object, embed, svg')) return false;
    const close = (a: number, b: number) => Math.abs(a - b) < .1;
    if (style.rotate !== 'none' || style.scale !== 'none') return false;
    if (!matrix.is2D || !close(matrix.a, 1) || !close(matrix.b, 0) || !close(matrix.c, 0) || !close(matrix.d, 1)) return false;
    if (style.translate === 'none') return close(matrix.e, x) && close(matrix.f, y);
    const units = style.translate.trim().split(/\s+/);
    if (units.some(value => !/^-?(?:\d+(?:\.\d+)?|\.\d+)px$/.test(value))) return false;
    const [tx, ty = 0, tz = 0] = units.map(Number.parseFloat);
    return close(tx, x) && close(ty, y) && close(tz, 0) && close(matrix.e, 0) && close(matrix.f, 0);
  };
  const applyCss = (css: unknown) => {
    if (typeof css !== 'string' || !css.trim() || css.length >= 500000) return;
    if (css.includes('/*slightnudge-theme*/')) {
      const compiled = new CSSStyleSheet(); compiled.replaceSync(css);
      const existing = getComputedStyle(document.documentElement);
      const owned = new Set<string>();
      for (const layer of (sheet.sheet?.cssRules || []) as any) if (layer.name === 'theme' && layer.cssRules) for (const rule of layer.cssRules) if (rule.selectorText === ':where(:root)') for (const property of rule.style) owned.add(property);
      for (const layer of compiled.cssRules as any) if (layer.name === 'theme' && layer.cssRules) {
        for (const rule of layer.cssRules) if (rule.selectorText === ':where(:root)') {
          for (const property of [...rule.style]) if (!owned.has(property) && existing.getPropertyValue(property).trim()) rule.style.removeProperty(property);
        }
      }
      css = [...compiled.cssRules].map(rule => rule.cssText).join('\n');
    }
    const text = css as string;
    if (!text.trim()) return;
    if (!text.includes('@layer')) {
      if (!unlayeredCssRules.has(text)) {
        if (!unlayeredSheet.parentNode || unlayeredSheet !== document.head.firstElementChild) document.head.prepend(unlayeredSheet);
        unlayeredCssRules.add(text);
        unlayeredSheet.textContent = [...unlayeredCssRules].join('\n');
      }
      return;
    }
    if (!cssRules.has(text)) {
      if (!sheet.parentNode) document.head.append(sheet);
      cssRules.add(text);
      sheet.textContent = [...cssRules].join('\n');
    }
  };
  const orderIntact = () => [...orders].every(([parent, value]) => parent.isConnected && parent.childNodes.length === value.expected.length && [...parent.childNodes].every((child, index) => child === value.expected[index]));
  const orderedChildren = (parent: HTMLElement, locations: any[]) => {
    const children = locations.map(location => { const found = matches(location); if (found.length !== 1 || found[0].parentElement !== parent) throw new Error('Reorder direct elements within the same source container. Component boundaries and repeated elements are not supported.'); return found[0]; });
    if (children.length !== parent.children.length || new Set(children).size !== children.length) throw new Error('The rendered container does not match its complete source child order.');
    return children;
  };
  const verifyOrder = (parent: HTMLElement, locations: any[]) => { const children = orderedChildren(parent, locations); if ([...parent.children].some((child, index) => child !== children[index])) throw new Error('The page is not rendering the expected section order.'); };
  const applyOrders = (patches: any[]) => {
    if (!orderIntact()) throw new Error('The page structure changed outside this draft. Reload before arranging sections.');
    const plans = patches.filter(patch => patch.order).map(patch => {
      const found = matches(patch.before); if (found.length !== 1) throw new Error('The source container is missing or repeated.');
      const parent = found[0], children = patch.order.map((location: any) => { const matchesLocation = matches(location); if (matchesLocation.length !== 1) throw new Error('The moved source element is missing or repeated.'); return matchesLocation[0]; }) as HTMLElement[];
      if (children.some(child => child === parent || child.contains(parent))) throw new Error('An element cannot contain itself.');
      if (children.some(child => { const style = getComputedStyle(child); return ['absolute', 'fixed'].includes(style.position) || style.gridRowStart !== 'auto' || style.gridColumnStart !== 'auto'; })) throw new Error('These elements use explicit layout positions. Adjust their layout before changing source order.');
      const layout = getComputedStyle(parent).display;
      if (/flex|grid/.test(layout) && parent.children.length === children.length && children.every(child => child.parentElement === parent)) {
        const visual = (values: Element[]) => [...values].sort((a, b) => Number(getComputedStyle(a).order) - Number(getComputedStyle(b).order));
        const oldOrder = visual([...parent.children]), nextOrder = visual(children);
        if (oldOrder.every((child, index) => child === nextOrder[index]) && [...parent.children].some((child, index) => child !== children[index])) throw new Error('CSS order keeps these elements in the same visual positions. Choose a sibling in the same order group.');
      }
      return { parent, children };
    });
    const oldChildren = plans.flatMap(({ parent }) => [...parent.children]), newChildren = plans.flatMap(({ children }) => children);
    if (new Set(newChildren).size !== newChildren.length || oldChildren.length !== newChildren.length || oldChildren.some(child => !newChildren.includes(child as HTMLElement))) throw new Error('The rendered containers do not match the complete source move. Nothing was moved.');
    const updates = plans.map(({ parent, children }) => {
      let index = 0; const nodes = [...parent.childNodes].flatMap<ChildNode>(child => child instanceof Element ? index < children.length ? [children[index++]] : [] : [child]);
      return { parent, nodes: [...nodes, ...children.slice(index)] };
    });
    for (const { parent } of plans) {
      if (!orders.has(parent)) orders.set(parent, { before: [...parent.childNodes], expected: [...parent.childNodes] });
    }
    for (const { parent, nodes } of updates) parent.replaceChildren(...nodes);
    for (const { parent } of plans) orders.get(parent)!.expected = [...parent.childNodes];
  };
  const restoreStagedText = (element: HTMLElement) => {
    const value = stagedText.get(element);
    if (!value) return false;
    if (value.nodes) element.replaceChildren(...value.nodes);
    else writeText(element, value.before);
    stagedText.delete(element);
    return true;
  };
  // Verify the draft synchronously so temporary baseline text cannot paint.
  const withStagedTextBaseline = <T>(run: () => T, settled?: ReturnType<typeof locator>): T => {
    if (!stagedText.size) return run();
    const pending = [...stagedText].map(([element, value]) => ({ element, value, liveNodes: [...element.childNodes] }));
    let applied = false;
    try {
      for (const { element } of pending) restoreStagedText(element);
      const result = run();
      applied = true;
      return result;
    } finally {
      for (const { element, value, liveNodes } of pending) {
        if (!element.isConnected || applied && settled && matchesLocation(locator(element), settled)) continue;
        const before = readText(element);
        const nodes = value.nodes || !canEditInlineText(element) ? [...element.childNodes] : undefined;
        if (nodes) element.replaceChildren(...liveNodes);
        else writeText(element, value.text);
        stagedText.set(element, { before, text: value.text, nodes });
      }
    }
  };
  const waitForDraftTargets = (targets: ReturnType<typeof locator>[]) => {
    // An authored span can be detached while its text is being edited.
    const pendingNodes = [...stagedText.values()].flatMap(value => value.nodes ?? []);
    return waitForTargets(targets.filter(target => !pendingNodes.some(node =>
      node instanceof HTMLElement && matchesLocation(locator(node), target))));
  };
  const canKeepActiveText = (patches: { before: ReturnType<typeof locator> }[]) => {
    const active = editing;
    if (!active || !patches.length) return false;
    // Replaying an unrelated draft must keep the same contenteditable and caret.
    // A draft that rewrites the active DOM still uses the existing restore path.
    const overlaps = (element: HTMLElement) => element.contains(active) || active.contains(element);
    const snapshot = snapshots.get(active);
    if (snapshot && (snapshot.classes !== snapshot.afterClass || snapshot.inlineStyleProperties.size || snapshot.attributes)) return false;
    if ([...stagedText.keys(), ...orders.keys()].some(overlaps)) return false;
    if ([...snapshots].some(([element, value]) => overlaps(element) &&
      (value.icon || value.beforeTextNodes || value.afterText !== undefined))) return false;
    return !patches.some(patch => matches(patch.before).some(overlaps));
  };
  const restore = (keepActiveText = false) => {
    const active = keepActiveText ? editing : null;
    const activeSnapshot = active && snapshots.get(active);
    if (editing && !active) finishText(true);
    for (const element of stagedText.keys()) restoreStagedText(element);
    restoreGesture();
    if ([...snapshots.keys()].some(element => !intact(element))) throw new Error('The page changed after preview. Reload to restore its current source.');
    if (!orderIntact()) throw new Error('The page structure changed after preview. Reload to restore current source.');
    for (const [parent, value] of orders) parent.replaceChildren(...value.before);
    orders.clear();
    for (const [element, value] of snapshots) {
      if (!element.isConnected) throw new Error('The page changed. Reload its source preview.');
      if (element === active) continue;
      const classes = runtimeClasses(value.classes || '', element.getAttribute('class'));
      if (value.classes === null && !classes) element.removeAttribute('class'); else element.setAttribute('class', classes);
      if (value.inlineStyleProperties.size) {
        const original = document.createElement('div').style;
        original.cssText = value.style || '';
        for (const property of value.inlineStyleProperties) {
          const before = original.getPropertyValue(property);
          if (before) element.style.setProperty(property, before, original.getPropertyPriority(property));
          else element.style.removeProperty(property);
        }
        if (element.style.cssText === original.cssText) restoreInlineStyle(element, value.style);
      }
      if (value.icon) element.replaceChildren(...value.icon.beforeNodes);
      else if (value.beforeTextNodes) element.replaceChildren(...value.beforeTextNodes);
      else if (value.afterText !== undefined) writeText(element, value.text, value.itemText);
      for (const [name, attr] of Object.entries(value.attributes || {})) { if (attr.before === null) element.removeAttribute(name); else element.setAttribute(name, attr.before); }
    }
    snapshots.clear();
    if (active && activeSnapshot) snapshots.set(active, activeSnapshot);
    cssRules.clear(); sheet.textContent = ''; unlayeredCssRules.clear(); unlayeredSheet.textContent = ''; pendingReview = false;
  };
  // Chromium exposes the input's styles for getComputedStyle(input, thumb).
  // Check the actual matched thumb rules and refuse competing declarations.
  const verifySliderThumb = (element: HTMLElement, utilities: string[]) => {
    const conflict = () => new Error('The browser could not verify the slider thumb. Check for overriding thumb styles in source.');
    if (!(element instanceof HTMLInputElement) || element.type !== 'range') throw conflict();
    const firefox = CSS.supports('selector(::-moz-range-thumb)');
    const webkit = !firefox && CSS.supports('selector(::-webkit-slider-thumb)');
    if (!firefox && !webkit) throw conflict();
    const pseudo = webkit ? '::-webkit-slider-thumb' : '::-moz-range-thumb';
    const pattern = webkit ? /(?<!\\)::-webkit-slider-thumb\b/g : /(?<!\\)::-moz-range-thumb\b/g;
    const expected = new Map<string, { subject: string; value: string }>();
    const normalize = document.createElement('span').style;
    for (const utility of utilities) {
      const rule = thumbRule(utility);
      if (rule?.pseudo !== pseudo) continue;
      for (const property of rule.properties) {
        normalize.setProperty(property, rule.value);
        expected.set(property, { subject: '.' + CSS.escape(utility), value: normalize.getPropertyValue(property) });
      }
    }
    if (!expected.size || webkit && getComputedStyle(element).appearance !== 'none') throw conflict();
    const matched = new Set<string>();
    let customAppearance = !webkit;
    const visit = (rules: CSSRuleList, parent = '') => {
      for (const rule of rules) {
        if (rule instanceof CSSMediaRule && !matchMedia(rule.conditionText).matches) continue;
        if (rule instanceof CSSSupportsRule && !CSS.supports(rule.conditionText)) continue;
        if (rule instanceof CSSImportRule && rule.styleSheet) { readSheet(rule.styleSheet); continue; }
        const styleRule = rule as CSSStyleRule;
        const selector = !styleRule.selectorText ? parent : !parent ? styleRule.selectorText
          : /(?<!\\)&/.test(styleRule.selectorText) ? styleRule.selectorText.replace(/(?<!\\)&/g, () => parent) : parent + ' ' + styleRule.selectorText;
        const subject = selector.replace(pattern, (_pseudo, offset: number) =>
          offset === 0 || /[\s>+~,(]/.test(selector[offset - 1]) ? '*' : '');
        if (subject !== selector && styleRule.style && element.matches(subject || '*')) {
          const style = styleRule.style;
          const appearance = style.getPropertyValue('appearance') || style.getPropertyValue('-webkit-appearance');
          if (webkit && appearance) {
            if (appearance !== 'none') throw conflict();
            customAppearance = true;
          }
          if (style.getPropertyValue('all') || style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0'
            || style.animationName && style.animationName !== 'none'
            || expected.has('background-color') && style.getPropertyValue('background-image') && style.getPropertyValue('background-image') !== 'none'
            || ['width', 'height'].some(axis => expected.has(axis) && (style.getPropertyValue('min-' + axis) || style.getPropertyValue('max-' + axis)))) throw conflict();
          for (const [property, wanted] of expected) {
            const declaration = style.getPropertyValue(property);
            if (!declaration) continue;
            const own = selector.endsWith(pseudo) && (subject === wanted.subject || subject.startsWith(wanted.subject + ':where([data-source-file='));
            if (!own || declaration !== wanted.value) throw conflict();
            matched.add(property);
          }
        }
        if (styleRule.cssRules) visit(styleRule.cssRules, selector);
      }
    };
    const readSheet = (stylesheet: CSSStyleSheet) => {
      if (stylesheet.disabled || stylesheet.media.mediaText && !matchMedia(stylesheet.media.mediaText).matches) return;
      let rules: CSSRuleList;
      try { rules = stylesheet.cssRules; }
      catch {
        // The bridge and imported pages may use the Google Fonts CSS API.
        if (/^https:\/\/fonts\.googleapis\.com\/css2?\?/.test(stylesheet.href || '')) return;
        throw conflict();
      }
      visit(rules);
    };
    for (const stylesheet of [...document.styleSheets, ...(document.adoptedStyleSheets ?? [])]) readSheet(stylesheet);
    if (!customAppearance || matched.size !== expected.size) throw conflict();
  };
  type UtilityStyle = { property: string; utility: string };
  const checkUtilityScope = (styles: UtilityStyle[], media: unknown) => {
    if (styles.some(item => typeof item?.property !== 'string' || typeof item.utility !== 'string'
      || !item.utility || propertiesFor(item.property).some(name => !measuredProperties.has(name)))) {
      throw new Error('This style scope is not available in the source canvas yet.');
    }
    const verifiedDarkFill = media === '(prefers-color-scheme: dark)' && styles.length === 1
      && styles[0].property === 'backgroundColor' && styles[0].utility.startsWith('dark:');
    if (!verifiedDarkFill && styles.some(({ utility }) => /^(?:hover|focus|focus-visible|active|dark):/.test(utility))) {
      throw new Error('This state cannot be verified on the live canvas. Edit the state utility in source.');
    }
    if (!media && styles.some(({ utility }) => utility.includes(':'))) throw new Error('This style scope is not available in the source canvas yet.');
    if (verifiedDarkFill && !darkColorScheme.matches) throw new Error('The preview switched themes. Try the fill again in the current theme.');
    if (media && (typeof media !== 'string' || !matchMedia(media).matches)) throw new Error('This breakpoint is outside the current preview width. Choose its matching width before editing.');
  };
  const verifyUtilityStyles = (
    element: HTMLElement, styles: UtilityStyle[], probeCss: string, colorHosts: HTMLElement[] | null,
    previousValues?: Map<string, string>,
  ) => {
    const measured = styles.filter(item => !contextDependentStyles.has(item.property)
      && !/^(?:(?:w|h)-(?:auto|fit|min|max)|m[xylrbtse]?-auto)$/.test(item.utility.split(':').at(-1) || ''));
    const parent = element.parentElement!;
    const parentStyle = getComputedStyle(parent);
    const probeContainer = document.createElement('div');
    probeContainer.style.cssText = 'all:initial;position:fixed;visibility:hidden;pointer-events:none;display:block;box-sizing:content-box';
    probeContainer.style.setProperty('width', `${Math.max(0, parent.clientWidth - parseFloat(parentStyle.paddingLeft) - parseFloat(parentStyle.paddingRight))}px`);
    probeContainer.style.setProperty('height', `${Math.max(0, parent.clientHeight - parseFloat(parentStyle.paddingTop) - parseFloat(parentStyle.paddingBottom))}px`);
    probeContainer.style.font = parentStyle.font;
    probeContainer.style.color = parentStyle.color;
    const probeSheet = document.createElement('style');
    probeSheet.textContent = probeCss;
    for (const [, property] of probeCss.matchAll(/var\(\s*(--[\w-]+)/g)) {
      const inherited = parentStyle.getPropertyValue(property);
      if (inherited) probeContainer.style.setProperty(property, inherited);
    }
    const probe = document.createElement('span');
    probe.className = styles.map(item => item.utility).join(' ');
    // The probe supplies the expected utility without matching the project's selectors.
    probeContainer.attachShadow({ mode: 'closed' }).append(probeSheet, probe);
    const previousStyle = element.getAttribute('style');
    const pauseTextTransitions = colorHosts?.some(host => host !== element);
    const equivalent = (name: string, actual: string, expected: string) => {
      if ((name === 'width' || name === 'height') && /^\d+(?:\.\d+)?px$/.test(actual) && /^\d+(?:\.\d+)?px$/.test(expected)) return Math.abs(parseFloat(actual) - parseFloat(expected)) < .75;
      if (name !== 'gridTemplateColumns') return actual === expected;
      const tracks = actual.split(/\s+/), wanted = expected.split(/\s+/);
      return tracks.length === wanted.length && tracks.every((track, index) => /^\d+(?:\.\d+)?px$/.test(track) && Math.abs(parseFloat(track) - parseFloat(wanted[index])) < .75);
    };
    try {
      if (pauseTextTransitions) element.setAttribute(colorProbeAttribute, '');
      element.style.setProperty('transition', 'none', 'important');
      void element.offsetWidth;
      document.documentElement.prepend(probeContainer);
      const actual = getComputedStyle(element);
      probeContainer.style.direction = actual.direction;
      probeContainer.style.writingMode = actual.writingMode;
      const failed = measured.find(({ property }) => {
        probe.removeAttribute('style');
        if (property === 'width' || property === 'height') {
          probe.style.display = actual.display;
          probe.style.boxSizing = actual.boxSizing;
          probe.style.padding = actual.padding;
          probe.style.borderWidth = actual.borderWidth;
          probe.style.borderStyle = actual.borderStyle;
          probe.style.font = actual.font;
          probe.style.letterSpacing = actual.letterSpacing;
          probe.textContent = readText(element);
        } else if (property === 'gridTemplateColumns') {
          probe.style.display = 'grid';
          probe.style.boxSizing = 'content-box';
          probe.style.width = `${element.clientWidth - parseFloat(actual.paddingLeft) - parseFloat(actual.paddingRight)}px`;
          probe.style.columnGap = actual.columnGap;
        } else if (property === 'boxShadow') {
          for (const name of ['--tw-ring-shadow', '--tw-ring-offset-shadow', '--tw-inset-ring-shadow']) {
            const ring = actual.getPropertyValue(name);
            if (ring) probe.style.setProperty(name, ring);
          }
        } else if (['top', 'right', 'bottom', 'left', 'inset'].includes(property)) {
          probe.style.position = actual.position;
        } else if (property === 'borderWidth') {
          probe.style.borderStyle = actual.borderStyle;
        }
        const expected = getComputedStyle(probe);
        return propertiesFor(property).some(name => !equivalent(name, actual[name as any], expected[name as any]));
      }) || (previousValues && styles.find(({ property }) =>
        propertiesFor(property).every(name => actual[name as any] === previousValues.get(name))));
      if (failed) {
        if (failed.property === 'backgroundColor') {
          throw new Error('The preview still renders a different fill. Check which background rule controls this element at the current size and theme. The draft is unchanged.');
        }
        const propertyLabel = failed.property.replace(/([A-Z])/g, ' $1').toLowerCase();
        throw new Error(`Project CSS overrides this ${propertyLabel} utility, or the utility is unavailable. The source was not changed.`);
      }
      if (colorHosts?.some(host => paintedTextColor(host) !== actual.color)) {
        throw new Error('Some text in this selection uses its own color. Select the text you want to recolor.');
      }
      return measured.length === styles.length;
    } finally {
      probeContainer.remove();
      restoreInlineStyle(element, previousStyle);
      if (pauseTextTransitions) element.removeAttribute(colorProbeAttribute);
    }
  };
  const preview = (element: HTMLElement, message: any) => {
    restoreGesture();
    if ('restoreInitialStyle' in message) {
      restoreInlineStyle(element, message.restoreInitialStyle ?? null);
    }
    if (message.kind === 'reorder' || message.kind === 'reparent') { if (!continuous || !message.patches?.some((patch: any) => patch.order)) throw new Error('This order cannot be previewed in the current canvas.'); applyOrders(message.patches); return; }
    if (message.kind === 'move') { const base = authoredPosition(element); if (!positionMatches(element, base.x, base.y)) throw new Error('This element has a custom or animated transform. Resolve it before using Move.'); }
    if (!intact(element)) throw new Error('The page changed after its last draft revision. Reload before editing.');
    const value = remember(element), beforeClass = element.getAttribute('class'), beforeText = readText(element);
    const beforeStyle = element.getAttribute('style');
    const previousRules = [...cssRules];
    const previousUnlayeredRules = [...unlayeredCssRules];
    const layoutDeclarations = message.layoutDeclarations && typeof message.layoutDeclarations === 'object'
      ? Object.entries(message.layoutDeclarations).map(([css, value]) => [css, layoutValue(css, value)] as const) : null;
    const isCssDirect = Boolean(layoutDeclarations) || message.kind === 'inline-style' || message.kind === 'stylesheet-style';
    const isStyle = !isCssDirect && message.kind !== 'text' && message.kind !== 'move' && message.kind !== 'class-token';
    const styles: UtilityStyle[] = !isStyle ? [] : Array.isArray(message.utilities) && message.utilities.length
      ? message.utilities : [{ property: message.property, utility: message.utility }];
    checkUtilityScope(styles, message.responsiveMedia);
    const colorHosts = styles.some(item => item.property === 'textColor') ? renderedTextHosts(element) : null;
    if (colorHosts && !colorHosts.length) throw new Error('Select an element with visible text to change its color.');
    const probeCss = typeof message.probeCss === 'string' ? message.probeCss : '';
    if (isStyle && !probeCss.trim()) throw new Error('The project compiler did not supply CSS to verify this style.');
    const resizeAxis = message.resizeAxis === 'width' || message.resizeAxis === 'height' ? message.resizeAxis as 'width' | 'height' : undefined;
    const sizeBefore = resizeAxis ? element.getBoundingClientRect()[resizeAxis] : undefined;
    const resizePeers = (layoutDeclarations && resizeAxis || styles.some(({ property }) => /^(?:width|height|minWidth|maxWidth|minHeight|maxHeight|flexBasis)$/.test(property)))
      ? capturePeers(element) : undefined;
    const nudgeDirection = repositoryId && message.kind === 'nudge' ? message.direction : undefined;
    const nudgeAxis = nudgeDirection ? nudgeDirection === 'left' || nudgeDirection === 'right' ? 'left' : 'top' : undefined;
    const positionBefore = nudgeAxis ? element.getBoundingClientRect()[nudgeAxis] : undefined;
    const prior = getComputedStyle(element);
    const previousValues = new Map(styles.flatMap(item => propertiesFor(item.property).map(name => [name, prior[name as any]] as const)));
    try {
      if (typeof message.fontUrl === 'string') {
        ensureFontUrl(message.fontUrl);
      }
      syncDocumentFonts();
      if (message.replaceCss === true) {
        cssRules.clear(); sheet.textContent = '';
        unlayeredCssRules.clear(); unlayeredSheet.textContent = '';
      }
      if (message.replaceCss === true && Array.isArray(message.patches)) {
        for (const patch of message.patches) applyCss(patch?.css);
      } else {
        applyCss(message.css);
      }
      if (layoutDeclarations) {
        const transition = element.style.getPropertyValue('transition'), priority = element.style.getPropertyPriority('transition');
        element.style.setProperty('transition', 'none', 'important');
        try {
          for (const [css, content] of layoutDeclarations) element.style.setProperty(css, content);
          if (message.kind === 'move' && !positionMatches(element, message.x, message.y)) {
            throw new Error('This position could not be rendered by the project CSS.');
          }
          if (resizePeers && !resizePeers()) throw new Error(resizeNotice);
          if (resizeAxis && sizeBefore !== undefined && Math.abs(element.getBoundingClientRect()[resizeAxis] - sizeBefore) < .5) {
            throw new Error(`The project's layout kept this element's ${resizeAxis} unchanged. No resize was staged.`);
          }
        } finally { element.style.setProperty('transition', transition, priority); }
        for (const [css] of layoutDeclarations) addStyleChecks(value.checks, layoutPropertyNames.get(css)!);
      } else if (message.kind === 'text') {
        if (typeof message.value !== 'string' || message.value.length > 2000) throw new Error('Only a static plain-text label can be edited in place.');
        writeText(element, message.value);
        stagedText.delete(element);
      } else if (message.kind === 'inline-style' || message.kind === 'stylesheet-style') {
        const cssProp = typeof message.cssProperty === 'string' ? message.cssProperty.trim() : '';
        const cssVal = typeof message.cssValue === 'string' ? message.cssValue : '';
        if (!cssProp) throw new Error('Choose a valid CSS property to preview.');
        if (message.kind === 'inline-style') {
          if (cssVal === '') element.style.removeProperty(cssProp);
          else element.style.setProperty(cssProp, cssVal);
        }
        // A valid declaration can still lose to a rule in the project’s cascade.
        if (cssVal && layoutPropertyNames.has(cssProp) && /^(?:font-|text-|line-height$|letter-spacing$|color$|overflow-wrap$)/.test(cssProp)) {
          const expected = layoutValue(cssProp, cssVal);
          const savedStyle = element.getAttribute('style');
          withLayoutTransitionsPaused(element, () => {
            const rendered = getComputedStyle(element).getPropertyValue(cssProp);
            try {
              // Resolve relative units and inherited variables on the real element.
              element.style.setProperty(cssProp, expected, 'important');
              if (rendered !== getComputedStyle(element).getPropertyValue(cssProp)) {
                throw new Error(`A project CSS rule overrides ${cssProp}.`);
              }
            } finally { restoreInlineStyle(element, savedStyle); }
          });
        }
        if (typeof message.property === 'string') {
          addStyleChecks(value.checks, message.property);
        } else {
          const camelProp = cssProp.replace(/-([a-z])/g, (_match: string, char: string) => char.toUpperCase());
          value.checks.add(camelProp);
        }
      } else {
        if (typeof message.value !== 'string' || message.value.length > 12000) throw new Error('A complete verified class list is required.');
        const classArgument = (message.patches || []).find((patch: any) => patch.classArgument && matchesLocation(locator(element), patch.before));
        const projected = classArgument ? projectClassArgument(classArgument, element).className : message.value;
        element.setAttribute('class', runtimeClasses(projected, beforeClass));
        if (editing === element && !editingMeta?.textNode && styles.some(item => item.property === 'overflowWrap' || item.property === 'wordBreak')) {
          element.style.overflowWrap = '';
          element.style.wordBreak = '';
        }
        const sliderThumb = (message.patches || []).find((patch: any) => patch.sliderThumb && matchesLocation(locator(element), patch.before))?.sliderThumb;
        if (sliderThumb) verifySliderThumb(element, sliderThumb);
        if (message.kind === 'class-token') {
          // Tailwind token compilation was already verified server-side; class attribute + scoped CSS are applied.
        } else if (message.kind === 'move') {
          const prevStyleAttr = element.getAttribute('style');
          element.style.setProperty('transition', 'none', 'important');
          void element.offsetWidth;
          const ok = positionMatches(element, message.x, message.y);
          restoreInlineStyle(element, prevStyleAttr);
          if (!ok) { if (beforeClass === null) element.removeAttribute('class'); else element.setAttribute('class', beforeClass); throw new Error('This position could not be rendered by the project CSS.'); }
          for (const transform of ['translate', 'transform', 'rotate', 'scale']) value.checks.add(transform);
        } else {
          verifyUtilityStyles(element, styles, probeCss, colorHosts, !message.css ? previousValues : undefined);
          if (resizePeers && !resizePeers()) throw new Error(resizeNotice);
          if (resizeAxis && sizeBefore !== undefined && Math.abs(element.getBoundingClientRect()[resizeAxis] - sizeBefore) < .5) {
            throw new Error(`The project's layout kept this element's ${resizeAxis} unchanged. No resize was staged.`);
          }
          if (nudgeAxis && positionBefore !== undefined) {
            const delta = element.getBoundingClientRect()[nudgeAxis] - positionBefore;
            if (delta * (nudgeDirection === 'left' || nudgeDirection === 'up' ? -1 : 1) < .5) {
              throw new Error('Flow spacing could not move this element in that direction. Use Free Move or drag to reorder.');
            }
          }
        }
        for (const item of styles) addStyleChecks(value.checks, item.property);
        if (styles.some(item => item.property === 'overflowWrap' || item.property === 'wordBreak')) {
          restoreOverflowScroll(true);
        }
      }
      if (layoutDeclarations) for (const [property] of layoutDeclarations) value.inlineStyleProperties.add(property);
      else if (message.kind === 'inline-style') value.inlineStyleProperties.add(message.cssProperty.trim());
      value.afterClass = element.getAttribute('class'); value.afterStyle = element.getAttribute('style');
      if (message.kind === 'text') value.afterText = readText(element);
      return { beforeClass, beforeText };
    } catch (error) {
      cssRules.clear(); for (const rule of previousRules) cssRules.add(rule); sheet.textContent = previousRules.join('\n');
      unlayeredCssRules.clear(); for (const rule of previousUnlayeredRules) unlayeredCssRules.add(rule); unlayeredSheet.textContent = previousUnlayeredRules.join('\n');
      if (beforeClass === null) element.removeAttribute('class'); else element.setAttribute('class', beforeClass);
      if (layoutDeclarations || message.kind === 'inline-style') restoreInlineStyle(element, beforeStyle);
      throw error;
    }
  };
  const readEditingText = (element: HTMLElement, host: HTMLElement) => {
    const text = host.textContent || '';
    return host !== element || /^(A|BUTTON)$/.test(element.tagName) ? text.trim() : text;
  };
  const beginText = (element: HTMLElement, range?: CanvasTextRange, item?: { itemIndex: number; itemVariant: number; expectedText: string }) => {
    if (editing === element) return;
    const segments = hasTextParts(element) ? readTextSegments(element, true) : null;
    if (element.dataset.slightnudgeItemIndex !== undefined && (!item || element.childElementCount || item.expectedText !== readText(element) ||
        item.itemIndex !== itemNumber(element.dataset.slightnudgeItemIndex) || item.itemVariant !== itemNumber(element.dataset.slightnudgeItemVariant)) ||
        !segments && !canEditInlineText(element)) {
      throw new Error('This element does not contain editable text.');
    }
    if (editing) finishText();
    clearCanvasHighlight();
    remember(element);
    const original = readText(element);
    const label = segments ? null : labelNode(element);
    const realWrap = getComputedStyle(element);
    let host = element;
    const raw = label?.textContent || '';
    if (segments) {
      const nodes = [...element.childNodes];
      formattedEdit = { model: trackText(segments), nodes, before: segments.map(part => part.text) };
      // Native editing can split or remove spans. Keep the renderer's original
      // nodes so Cancel and the verified draft can restore the same elements.
      element.replaceChildren(...nodes.map(node => node.cloneNode(true)));
    } else if (label) {
      host = document.createElement('span');
      host.textContent = original;
      host.style.cssText = 'font:inherit;color:inherit;letter-spacing:inherit;text-transform:inherit;line-height:inherit;white-space:inherit;overflow-wrap:inherit;word-break:inherit;padding:0;margin:0;min-width:1ch';
      label.replaceWith(host);
    }
    setSelectedElement(element);
    editing = element;
    editingHost = host;
    editingMeta = {
      text: original, role: host.getAttribute('role'), label: host.getAttribute('aria-label'), editable: host.getAttribute('contenteditable'),
      overflowWrap: label ? undefined : host.style.overflowWrap, wordBreak: label ? undefined : host.style.wordBreak, textNode: label ?? undefined,
      prefix: label ? raw.match(/^\s*/)?.[0] : '', suffix: label ? raw.match(/\s*$/)?.[0] : '',
      scrollGuards: captureScrollGuards(element), scrollX: window.scrollX, scrollY: window.scrollY,
    };
    if (!label) {
      const before = host.getAttribute('style');
      host.style.overflowWrap = realWrap.overflowWrap || 'normal';
      host.style.wordBreak = realWrap.wordBreak || 'normal';
      editingMeta.temporaryStyle = { before, during: host.getAttribute('style') };
    }
    host.contentEditable = 'plaintext-only';
    host.setAttribute('role', 'textbox');
    host.setAttribute('aria-label', 'Edit selected text');
    desktopSurface?.setTextEditing(true);
    host.focus({ preventScroll: true });
    if (document.activeElement !== host) { finishText(true); throw new Error('Could not focus the selected text. Try Edit text again.'); }
    if (range && Number.isInteger(range.start) && Number.isInteger(range.end) && range.start >= 0 && range.end > range.start &&
        range.end <= original.length && original.slice(range.start, range.end) === range.text) {
      setTextSelection(host, range.start, range.end);
      emitSelectionRange();
    } else setTextSelection(host, original.length, original.length);
  };
  const finishText = (cancel = false) => {
    if (!editing) return;
    const element = editing, host = editingHost || element, original = editingMeta?.text || '';
    const domText = readEditingText(element, host);
    const formatted = formattedEdit;
    formatted?.model.update(domText, '', formatted.selection);
    const text = formatted?.model.text ?? domText;
    const textSegments = formatted ? { before: formatted.before, after: formatted.model.segments.map(part => part.text) } : undefined;
    const attributes = { contenteditable: editingMeta?.editable, role: editingMeta?.role, 'aria-label': editingMeta?.label };
    for (const [name, value] of Object.entries(attributes)) { if (value == null) host.removeAttribute(name); else host.setAttribute(name, value); }
    if (host instanceof HTMLElement) {
      if (!editingMeta?.textNode) {
        const temporaryStyle = editingMeta?.temporaryStyle;
        // CSSOM writes can normalize authored template styles. Keep the original bytes when the temporary styles are still intact.
        if (temporaryStyle && host.getAttribute('style') === temporaryStyle.during) restoreInlineStyle(host, temporaryStyle.before);
        else {
          host.style.overflowWrap = editingMeta?.overflowWrap ?? '';
          host.style.wordBreak = editingMeta?.wordBreak ?? '';
        }
      }
      try { host.blur(); } catch { }
    }
    const sel = window.getSelection();
    try { sel?.removeAllRanges(); } catch { }
    const textNode = editingMeta?.textNode;
    if (textNode) {
      textNode.textContent = (editingMeta?.prefix || '') + text + (editingMeta?.suffix || '');
      host.replaceWith(textNode);
      labelNodes.set(element, textNode);
    }
    editing = null; editingHost = null;
    restoreOverflowScroll(true);
    editingMeta = null;
    formattedEdit = null;
    if (formatted && (cancel || text === original)) element.replaceChildren(...formatted.nodes);
    else if (cancel) writeText(element, original);
    if (!cancel && text !== original) stagedText.set(element, { before: original, text, nodes: formatted?.nodes });
    else stagedText.delete(element);
    desktopSurface?.setTextEditing(false);
    send(cancel ? 'text-cancel' : 'text-commit', { selection: describe(element), text, textSegments });
    catalog(); geometry();
    return { text, textSegments };
  };
  document.addEventListener('submit', event => { if (inspectEnabled) { event.preventDefault(); event.stopImmediatePropagation(); } }, true);
  const destinationAt = (target: Element) => {
    const selector = 'div[data-source-file],section[data-source-file],main[data-source-file],article[data-source-file],aside[data-source-file],header[data-source-file],footer[data-source-file],nav[data-source-file]';
    let candidate = target.closest<HTMLElement>(selector);
    while (candidate && selected && (candidate === selected.parentElement || candidate === selected || selected.contains(candidate) || candidate.dataset.sourceFile !== selected.dataset.sourceFile)) candidate = candidate.parentElement?.closest<HTMLElement>(selector) || null;
    return candidate && root.contains(candidate) && matches(locator(candidate)).length === 1 ? candidate : null;
  };
  let pointer: { x: number; y: number } | null = null, hoverFrame = 0, hoverSignature = '';
  let hoverOverlay: HTMLDivElement | null = null;
  let hoverTarget: HTMLElement | null = null, outlineFrame = 0;
  let scrolling = false;
  let scrollIdle: ReturnType<typeof setTimeout> | undefined;
  const manipulating = () => Boolean(gesture || desktopSurface?.active());
  const updateHoverOutline = (target: HTMLElement | null) => {
    if (scrolling || manipulating() || !inspectEnabled || destinationMode || editing || !target || target === selected || !root.contains(target)) {
      if (hoverOverlay) hoverOverlay.style.display = 'none';
      return;
    }
    const rect = target.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0 || (target.tagName === 'MAIN' && !target.id && rect.height >= window.innerHeight * 0.9)) {
      if (hoverOverlay) hoverOverlay.style.display = 'none';
      return;
    }
    if (!hoverOverlay) {
      hoverOverlay = document.createElement('div');
      hoverOverlay.setAttribute('data-slightnudge-hover', '');
      hoverOverlay.style.cssText = 'position:fixed;pointer-events:none;border:1px dashed rgba(16,185,129,0.55);border-radius:2px;z-index:999998;display:none;box-sizing:border-box;';
      document.documentElement.appendChild(hoverOverlay);
    }
    hoverOverlay.style.left = `${rect.left}px`;
    hoverOverlay.style.top = `${rect.top}px`;
    hoverOverlay.style.width = `${rect.width}px`;
    hoverOverlay.style.height = `${rect.height}px`;
    hoverOverlay.style.display = 'block';
  };
  const hover = () => {
    hoverFrame = 0; if (!destinationMode || !pointer) return;
    const target = document.elementFromPoint(pointer.x, pointer.y), candidate = target ? destinationAt(target) : null;
    const selection = candidate ? describe(candidate) : null, signature = JSON.stringify(selection ? [selection.key, selection.rect] : null);
    if (signature !== hoverSignature) { hoverSignature = signature; send('destination-hover', { selection }); }
    if (pointer.y < 48 || pointer.y > innerHeight - 48) { window.scrollBy(0, pointer.y < 48 ? -10 : 10); hoverFrame = requestAnimationFrame(hover); }
  };
  document.addEventListener('pointermove', event => {
    if (destinationMode) {
      if (hoverOverlay) hoverOverlay.style.display = 'none';
      pointer = { x: event.clientX, y: event.clientY };
      if (!hoverFrame) hoverFrame = requestAnimationFrame(hover);
    } else if (!scrolling && !manipulating() && inspectEnabled && !editing && event.target instanceof Element) {
      hoverTarget = sourceElement(event.target);
      if (!outlineFrame) outlineFrame = requestAnimationFrame(() => { outlineFrame = 0; updateHoverOutline(hoverTarget); });
    }
  }, { passive: true });
  document.addEventListener('pointerleave', () => { hoverTarget = null; updateHoverOutline(null); }, { passive: true });
  const trackScroll = () => {
    if (!inspectEnabled) return;
    if (!scrolling) {
      scrolling = true;
      hoverTarget = null;
      updateHoverOutline(null);
      if (measuredSelection) send('source-scrolling', { active: true });
    }
    clearTimeout(scrollIdle);
    scrollIdle = setTimeout(() => {
      scrolling = false;
      if (measuredSelection) {
        if (selected && !gesture) geometry();
        send('source-scrolling', { active: false });
      }
    }, 120);
  };
  window.addEventListener('scroll', trackScroll, { capture: true, passive: true });
  if (foreignPreview) window.addEventListener('wheel', event => {
    if (measuredSelection && selected && !event.ctrlKey && !event.metaKey && (event.deltaX || event.deltaY)) trackScroll();
  }, { capture: true, passive: true });
  const applyPickedSelection = (clientX: number, clientY: number, rawTarget: Element, allowClear: boolean, event?: MouseEvent) => {
    const element = pickSource({ clientX, clientY }, rawTarget);
    const isEmptyRootCanvas = Boolean(
      element &&
      rawTarget === element &&
      element.tagName === 'MAIN' &&
      !element.id &&
      element.getBoundingClientRect().height >= window.innerHeight * 0.9
    );
    if (!element || !root.contains(element) || isEmptyRootCanvas) {
      if (allowClear && !destinationMode && (continuous || !pendingReview) && selected) {
        if (editing) finishText();
        setSelectedElement(null);
        send('selection-cleared');
      }
      return null;
    }
    if (editing === element) {
      if (event && /^(A|BUTTON)$/.test(element.tagName)) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
      return element;
    }

    if (event && !canHighlightCanvasText(element) && element.closest('a, button')) {
      event.preventDefault();
    }
    const spanSelection = inlineSpanSelectionAt(element, rawTarget);
    if (selected === element) {
      if (spanSelection) publishCanvasHighlight(element, spanSelection);
      else clearCanvasHighlight();
      return element;
    }
    updateHoverOutline(null);
    if (!continuous && pendingReview) return element;
    const loc = locator(element);
    if (!loc.instance && matches(loc).length > 1) {
      send('selection-refused', { reason: 'This source element has several rendered instances. Select a unique element to edit safely.' });
      return element;
    }
    if (editing) finishText();
    setSelectedElement(element);
    if (spanSelection) canvasHighlight = { element, range: spanSelection };
    send('source-selection', { selection: describeSelection(element), ...(spanSelection ? { inlineSpanRange: spanSelection } : {}) });
    return element;
  };
  const canRequestText = (element: HTMLElement) => continuous && documentActive && inspectEnabled && !destinationMode && !editing && !pendingReview &&
    (element.dataset.slightnudgeItemIndex !== undefined || canEditInlineText(element) || canSelectTextRanges(element));
  type TextTap = { element: HTMLElement; pointerType: string; x: number; y: number; time: number };
  let textPress: (TextTap & { pointerId: number }) | null = null;
  let lastTextTap: TextTap | null = null;
  const cancelTextPress = () => { textPress = null; lastTextTap = null; };
  const tapDistance = (tap: TextTap, event: PointerEvent) => Math.max(Math.abs(event.clientX - tap.x), Math.abs(event.clientY - tap.y));
  const beginTextPress = (element: HTMLElement, event: PointerEvent) => {
    if (element !== selected || !event.isPrimary || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || !canRequestText(element)) return;
    textPress = { element, pointerId: event.pointerId, pointerType: event.pointerType, x: event.clientX, y: event.clientY, time: event.timeStamp };
  };
  const finishTextPress = (event: PointerEvent) => {
    if (!event.isPrimary) return;
    const press = textPress;
    textPress = null;
    if (!press || press.pointerId !== event.pointerId || press.element !== selected || !canRequestText(press.element) ||
        event.timeStamp - press.time > 350 || tapDistance(press, event) >= (event.pointerType === 'touch' ? 10 : 4)) {
      lastTextTap = null;
      return;
    }
    const { element, pointerType } = press;
    const prior = lastTextTap;
    lastTextTap = { element, pointerType, x: event.clientX, y: event.clientY, time: event.timeStamp };
    if (prior?.element !== element || prior.pointerType !== pointerType || event.timeStamp - prior.time > 500 ||
        tapDistance(prior, event) > (pointerType === 'touch' ? 18 : 6)) return;
    lastTextTap = null;
    desktopSurface?.setTextHitTesting(true);
    try { send('text-request', { selection: describeSelection(element), range: wordAtPoint(element, event.clientX, event.clientY) }); }
    finally { desktopSurface?.setTextHitTesting(false); }
  };
  if (continuous && setupDesktopGestures && matchMedia('(pointer:fine) and (hover:hover), (any-pointer:coarse)').matches) {
    desktopSurface = setupDesktopGestures({
      selected: () => selected,
      canStart: (control, keyboard) => {
        if (!documentActive || !inspectEnabled || destinationMode || pendingReview) return false;
        if (!editing) return true;
        if (control.length > 2 || composing) return false;
        if (!keyboard || readEditingText(editing, editingHost || editing) === editingMeta?.text) return true;
        finishText();
        return false;
      },
      apply: (element, model, styles) => {
        applyGesture({ ...styles, selection: model.selection }, () => {}, element);
        return Boolean(gesture?.resizeLimited);
      },
      restore: () => { restoreGesture(); geometry(); },
      publish: element => geometry(element),
      pick: (x, y) => {
        const hit = document.elementFromPoint(x, y);
        if (hit) applyPickedSelection(x, y, hit, false);
      },
      beginTextPress,
      cancelTextPress,
      textCaret: (element, x, y, glyphOnly) => {
        if (!canHighlightCanvasText(element)) return null;
        const caret = caretAtPoint(x, y);
        if (!caret || !element.contains(caret.startContainer)) return null;
        if (!glyphOnly) return caret;
        const node = caret.startContainer;
        if (!(node instanceof Text)) return null;
        const bounds = document.createRange();
        for (const offset of [caret.startOffset - 1, caret.startOffset]) {
          if (offset < 0 || offset >= node.length) continue;
          bounds.setStart(node, offset); bounds.setEnd(node, offset + 1);
          if ([...bounds.getClientRects()].some(rect => x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom)) return caret;
        }
        return null;
      },
      selectText: (element, anchor, caret) => {
        if (element !== selected || !element.contains(anchor.startContainer) || !element.contains(caret.startContainer)) return;
        window.getSelection()?.setBaseAndExtent(anchor.startContainer, anchor.startOffset, caret.startContainer, caret.startOffset);
        const range = readHighlightedText(element);
        if (range) publishCanvasHighlight(element, range);
        else clearCanvasHighlight();
      },
      send: gestureEvent => {
        if (gestureEvent.type === 'start') {
          layoutDragging = gestureEvent.control === 'move' || gestureEvent.control.length <= 2;
          updateHoverOutline(null);
        } else if (gestureEvent.type === 'finish' || gestureEvent.type === 'cancel') {
          layoutDragging = false;
          if (viewportCatalogPending) requestAnimationFrame(flushViewportCatalog);
        }
        send('desktop-gesture', { documentId: bridgeDocumentId, gestureEvent });
        // Let the editor accept the resize before leaving text mode changes its control model.
        if (editing && (gestureEvent.type === 'start' || gestureEvent.type === 'activate' && gestureEvent.buttonKey) &&
          gestureEvent.control.length <= 2) finishText();
      },
    });
  }
  let selectedByPointer: number | null = null;
  // Reset before the preview controls can intercept a different press.
  const resetTextHitTesting = () => {
    selectedByPointer = null;
    desktopSurface?.setTextHitTesting(false);
  };
  window.addEventListener('pointerdown', event => {
    resetTextHitTesting();
    textPress = null;
    if (!event.isPrimary || event.button !== 0) lastTextTap = null;
  }, true);
  window.addEventListener('blur', () => { resetTextHitTesting(); cancelTextPress(); });
  window.addEventListener('pointermove', event => {
    if (textPress?.pointerId === event.pointerId && tapDistance(textPress, event) >= (event.pointerType === 'touch' ? 10 : 4)) cancelTextPress();
  }, { capture: true, passive: true });
  window.addEventListener('pointercancel', event => {
    if (selectedByPointer === event.pointerId) resetTextHitTesting();
    if (textPress?.pointerId === event.pointerId) cancelTextPress();
  }, true);
  window.addEventListener('pointerup', event => {
    if (selectedByPointer !== event.pointerId) return;
    emitCanvasDragSelection();
    desktopSurface?.setTextHitTesting(false);
  }, true);
  // Finish after the gesture surface picks through its controls and before
  // the preview's own element handlers can stop propagation.
  window.addEventListener('pointerup', finishTextPress, true);
  document.addEventListener('selectstart', event => {
    const target = event.target;
    if (!continuous || !inspectEnabled || !(target instanceof Node) || !root.contains(target) || editingHost?.contains(target)) return;
    if (selectedByPointer !== null && selected?.contains(target) && canHighlightCanvasText(selected)) return;
    event.preventDefault();
  }, true);
  document.addEventListener('mousedown', event => {
    if (selectedByPointer !== null && !editing && event.detail > 1) event.preventDefault();
  }, true);
  document.addEventListener('pointerdown', event => {
    if (!inspectEnabled || destinationMode || !(event.target instanceof Element)) return;
    if (event.button !== 0 || event.shiftKey) return;
    if (editing && event.target !== editingHost && !editingHost?.contains(event.target)) {
      finishText();
    }
    if (editing && (event.target === editingHost || editingHost?.contains(event.target))) return;
    const element = applyPickedSelection(event.clientX, event.clientY, event.target, true, event);
    if (element) {
      beginTextPress(element, event);
      selectedByPointer = event.pointerId;
      if (event.isPrimary && event.pointerType !== 'touch' && selected && canHighlightCanvasText(selected)) {
        // A selection starting on real text can pass through the size scrubber.
        desktopSurface?.setTextHitTesting(true);
      }
    }
  }, true);
  document.addEventListener('click', event => {
    const alreadyPicked = selectedByPointer !== null && event.detail > 0 &&
      (!('pointerId' in event) || event.pointerId === selectedByPointer);
    selectedByPointer = null;
    if (!inspectEnabled) return;
    if (!(event.target instanceof Element)) return;
    if (destinationMode) {
      event.preventDefault();
      event.stopImmediatePropagation();
      const destination = destinationAt(event.target);
      if (destination) send('destination-picked', { selection: describe(destination) });
      else send('selection-refused', { reason: 'Choose another layout container in the same source component. Escape cancels the move.' });
      return;
    }
    if (editing && (event.target === editingHost || editingHost?.contains(event.target) || (window.getSelection()?.rangeCount && !window.getSelection()?.isCollapsed))) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    // Controls can mount over the press before release. The click may then
    // target their common ancestor instead of the element that was selected.
    if (alreadyPicked && !event.shiftKey) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    const element = pickSource(event, event.target);
    const isEmptyRootCanvas = Boolean(
      element &&
      event.target === element &&
      element.tagName === 'MAIN' &&
      !element.id &&
      element.getBoundingClientRect().height >= window.innerHeight * 0.9
    );
    if (!element || !root.contains(element) || isEmptyRootCanvas) {
      if (!destinationMode && (continuous || !pendingReview) && selected) {
        if (editing) finishText();
        setSelectedElement(null);
        send('selection-cleared');
      }
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    const shiftHeld = Boolean(event.shiftKey);
    if (selected === element && !shiftHeld) return;
    updateHoverOutline(null);
    if (!continuous && pendingReview) return;
    const loc = locator(element);
    if (!loc.instance && matches(loc).length > 1) {
      send('selection-refused', { reason: 'This source element has several rendered instances. Select a unique element to edit safely.' });
      return;
    }
    if (editing) finishText();
    setSelectedElement(element);
    send('source-selection', { selection: describeSelection(element), shiftKey: shiftHeld });
  }, true);
  document.addEventListener('contextmenu', event => {
    if (!inspectEnabled || destinationMode || !(event.target instanceof Element)) return;
    const element = pickSource(event, event.target);
    event.preventDefault();
    event.stopImmediatePropagation();
    const loc = element ? locator(element) : null;
    if (element && loc && !loc.instance && matches(loc).length > 1) {
      send('source-contextmenu', { selection: null, clientX: event.clientX, clientY: event.clientY });
      return;
    }
    if (element && element !== selected && (continuous || !pendingReview)) {
      if (editing) finishText();
      setSelectedElement(element);
    }
    send('source-contextmenu', { selection: element ? describeSelection(element) : null, clientX: event.clientX, clientY: event.clientY });
  }, true);
  const readHighlightedText = (host: HTMLElement): CanvasTextRange | null => {
    const sel = window.getSelection();
    if (!sel?.rangeCount || sel.isCollapsed) return null;
    const range = sel.getRangeAt(0);
    if (!host.contains(range.startContainer) || !host.contains(range.endContainer)) return null;
    const pre = document.createRange();
    pre.selectNodeContents(host);
    pre.setEnd(range.startContainer, range.startOffset);
    const start = pre.toString().length;
    const text = range.toString();
    const end = start + text.length;
    if (!text.trim() || end <= start) return null;
    const children = textRangeChildren(host, { start, end });
    const spanClassName = children.length && children.every(child => child instanceof HTMLSpanElement)
      ? children.map(span => [...span.classList]).reduce((shared, tokens) => shared.filter(token => tokens.includes(token))).join(' ')
      : null;
    return { start, end, text, spanClassName };
  };
  const publishCanvasHighlight = (element: HTMLElement, range: CanvasTextRange) => {
    const previous = canvasHighlight;
    if (previous?.element === element && previous.range.start === range.start && previous.range.end === range.end &&
      previous.range.text === range.text && previous.range.spanClassName === range.spanClassName) return;
    canvasHighlight = { element, range };
    send('text-selection', { selection: selectionLocator(element), range });
  };
  const emitCanvasDragSelection = () => {
    if (selectedByPointer === null || editing || !selected || !canHighlightCanvasText(selected) || manipulating()) return;
    const range = readHighlightedText(selected);
    if (range) publishCanvasHighlight(selected, range);
  };
  const emitSelectionRange = () => {
    if (!editing || !editingHost) { emitCanvasDragSelection(); return; }
    const range = readHighlightedText(editingHost);
    if (range || document.hasFocus()) send('text-selection', { selection: selectionLocator(editing), range });
  };
  document.addEventListener('selectionchange', emitSelectionRange);
  document.addEventListener('scroll', () => { if (editing && editingMeta) restoreOverflowScroll(false); }, true);
  const editOffsets = (host: HTMLElement, range?: StaticRange | Range) => {
    if (!range || !host.contains(range.startContainer) || !host.contains(range.endContainer)) return;
    const prefix = document.createRange();
    prefix.selectNodeContents(host);
    prefix.setEnd(range.startContainer, range.startOffset);
    const start = prefix.toString().length;
    // The end of one line and the start of the next share a text offset.
    // Read which side of the actual <br> owns this insertion.
    const caret = document.createRange();
    caret.setStart(range.startContainer, range.startOffset);
    caret.collapse(true);
    const beforeBreak = [...host.childNodes].some((child, index) => {
      if (!(child instanceof HTMLBRElement) || caret.comparePoint(host, index) < 0) return false;
      prefix.setEndBefore(child);
      return prefix.toString().length === start;
    });
    prefix.setEnd(range.endContainer, range.endOffset);
    return { start, end: prefix.toString().length, beforeBreak };
  };
  document.addEventListener('beforeinput', event => {
    if (!editingHost || !formattedEdit || event.target !== editingHost) return;
    if (event.inputType === 'insertParagraph' || event.inputType === 'insertLineBreak') { event.preventDefault(); return; }
    const selection = window.getSelection();
    formattedEdit.selection = editOffsets(editingHost, event.getTargetRanges?.()[0] ?? (selection?.rangeCount ? selection.getRangeAt(0) : undefined));
  }, true);
  const textInput = (host: HTMLElement, inputType: string) => {
    const text = host.textContent || '';
    if (formattedEdit) {
      formattedEdit.model.update(text, inputType, formattedEdit.selection);
      formattedEdit.selection = undefined;
    }
    restoreOverflowScroll(false);
    if (!composing) send('text-draft', { text: formattedEdit?.model.text ?? text });
    changed();
  };
  document.addEventListener('input', event => {
    if (editingHost && event.target === editingHost) textInput(editingHost, event instanceof InputEvent ? event.inputType : '');
  }, true);
  document.addEventListener('compositionstart', () => { composing = true; });
  document.addEventListener('compositionend', () => { composing = false; if (editingHost) { restoreOverflowScroll(false); send('text-draft', { text: editingHost.textContent || '' }); geometry(); } });
  document.addEventListener('paste', event => {
    if (!editingHost) return;
    const pasted = event.clipboardData?.getData('text/plain') || '';
    if (formattedEdit && !/[\r\n]/.test(pasted)) return;
    event.preventDefault();
    const selection = window.getSelection(); if (!selection?.rangeCount || !editingHost.contains(selection.anchorNode)) return;
    const value = pasted.replace(/[\r\n]+/g, ' ');
    const range = selection.getRangeAt(0);
    if (formattedEdit) formattedEdit.selection = editOffsets(editingHost, range);
    range.deleteContents(); const text = document.createTextNode(value); range.insertNode(text); range.setStartAfter(text); range.collapse(true); selection.removeAllRanges(); selection.addRange(range);
    textInput(editingHost, 'insertFromPaste');
  }, true);
  document.addEventListener('keydown', event => {
    if (editing) {
      if (event.isComposing || composing) return;
      if (event.key === 'Escape' || event.key === 'Enter') { event.preventDefault(); event.stopImmediatePropagation(); finishText(event.key === 'Escape'); }
      else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') { event.preventDefault(); finishText(); send('save-request'); }
      return;
    }
    if (!inspectEnabled || event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.closest('input, textarea, select'))) return;
    const editKey = !event.altKey && (event.ctrlKey || event.metaKey ? event.key.toLowerCase() === 'v'
      : event.key.length === 1 || ['Backspace', 'Delete', 'Enter'].includes(event.key));
    if (!event.isComposing && editKey && selected && canvasHighlight?.element === selected && canRequestText(selected) &&
        selected.dataset.slightnudgeItemIndex === undefined && !manipulating()) {
      const range = readHighlightedText(selected);
      if (range) {
        const selection = describeSelection(selected);
        try {
          beginText(selected, range);
          send('text-request', { selection, range, started: true });
          if (event.key === 'Enter') event.preventDefault();
          event.stopImmediatePropagation();
          return;
        } catch { /* The explicit Edit text action can report an unavailable source. */ }
      }
    }
    if (event.key === 'Escape') { event.preventDefault(); send('shortcut', { key: 'Escape' }); return; }
    if (event.altKey && (event.ctrlKey || event.metaKey) && (['c', 'v'].includes(event.key.toLowerCase()) || ['KeyC', 'KeyV'].includes(event.code))) {
      event.preventDefault();
      send('shortcut', { key: event.code === 'KeyC' || event.key.toLowerCase() === 'c' ? 'alt-mod-c' : 'alt-mod-v' });
      return;
    }
    if ((event.ctrlKey || event.metaKey) && ['s', 'z', 'y'].includes(event.key.toLowerCase())) { event.preventDefault(); send('shortcut', { key: event.key, shift: event.shiftKey }); return; }
    if (selected && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) {
      event.preventDefault();
      send('shortcut', { key: event.key, shift: event.shiftKey });
      return;
    }
  }, true);
  function applyGesture(gestureMessage: any, replyNow: (success: boolean, reason?: string, selection?: unknown) => void, directElement?: HTMLElement) {
    if (!continuous) throw new Error('Direct movement is not available for this preview.');
    const locatorKey = gestureLocatorKey(gestureMessage.selection);
    const found = gestureMatches(gestureMessage.selection, locatorKey);
    if (found.length !== 1 || directElement && found[0] !== directElement) throw new Error('This source target is missing or appears more than once.');
    const element = found[0];
    const { x, y, holdMoveId } = gestureMessage;
    const moving = typeof x === 'number' && typeof y === 'number';
    if (moving && (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > 2048 || Math.abs(y) > 2048)) throw new Error('Choose a supported position.');
    if (gesture && (gesture.element !== element || gesture.moving !== moving)) restoreGesture();
    if (!gesture) {
      const translateOffset = moving ? withoutStyleIntents(() => {
        const base = authoredPosition(element);
        if (!positionMatches(element, base.x, base.y)) throw new Error('This element has a custom or animated transform. Resolve it before using Move.');
        return getComputedStyle(element).translate === 'none' ? base : { x: 0, y: 0 };
      }) : { x: 0, y: 0 };
      gesture = { element, style: element.getAttribute('style'), translateOffset, locatorKey, moving };
      gestureMarkers.observe(root, {
        subtree: true, childList: true, attributes: true,
        attributeFilter: ['id', 'data-source-file', 'data-source-line', 'data-source-column', 'data-slightnudge-callsite', 'data-slightnudge-revision', 'data-slightnudge-item-index']
      });
      element.style.setProperty('transition', 'none', 'important');
      if (moving && (!directElement || gestureMessage.promoteMoveLayer !== false)) {
        element.style.setProperty('will-change', 'transform', 'important');
      }
      if (moving && hasHeldMove(element)) paintStyleIntents();
    }
    gesture.locatorKey = locatorKey;
    gestureMarkersChanged = false;
    const sizeValue = (value: unknown, max: number, min = 1) => typeof value === 'number' && value >= min && value <= max ? value : undefined;
    const widths = [
      ['maxWidth', sizeValue(gestureMessage.maxWidth, 2048), 'max-width'], ['width', sizeValue(gestureMessage.width, 2048), 'width'],
      ['flexBasis', sizeValue(gestureMessage.flexBasis, 2048), 'flex-basis'],
    ] as const;
    const heights = [['minHeight', sizeValue(gestureMessage.minHeight, 4096, 0), 'min-height'], ['height', sizeValue(gestureMessage.height, 4096), 'height']] as const;
    const width = widths.find(([, value]) => value !== undefined);
    const height = heights.find(([, value]) => value !== undefined);
    if (moving || width || height) gesture.resumeLayoutTransitions ??= pauseLayoutTransitions(element);
    if (moving) element.style.translate = `${x - gesture.translateOffset.x}px ${y - gesture.translateOffset.y}px`;
    if (width?.[1] !== undefined || height?.[1] !== undefined) {
      if (!gesture.previewResize) {
        gesture.previewResize = startResizePreview(element, capturePeers(element));
        if (hasHeldGesture(element, 'resize')) paintStyleIntents();
      }
      const result = gesture.previewResize({
        width: width?.[1] === undefined ? undefined : { property: width[0], value: width[1] },
        height: height?.[1] === undefined ? undefined : { property: height[0], value: height[1] },
        alignStart: gestureMessage.alignStart === true,
        centerHorizontally: gestureMessage.centerHorizontally === true,
      });
      gesture.resizeLimited = result.limited;
      gesture.resizeCssWidth = result.cssWidth;
      gesture.resizeCssHeight = result.cssHeight;
      gesture.resizeWidthProperty = result.cssWidth === undefined ? undefined : width?.[2];
      gesture.resizeHeightProperty = result.cssHeight === undefined ? undefined : height?.[2];
    } else if (gestureMessage.centerHorizontally === true) {
      element.style.marginLeft = 'auto';
      element.style.marginRight = 'auto';
    } else if (typeof gestureMessage.marginLeft === 'number' && gestureMessage.marginLeft >= 0 && gestureMessage.marginLeft <= 2048) {
      element.style.marginLeft = `${gestureMessage.marginLeft}px`;
    } else if (typeof gestureMessage.left === 'number' && Number.isFinite(gestureMessage.left) && Math.abs(gestureMessage.left) <= 2048) {
      element.style.left = `${gestureMessage.left}px`;
    }
    if (typeof gestureMessage.borderRadius === 'number' && gestureMessage.borderRadius >= 0 && gestureMessage.borderRadius <= 2048) element.style.borderRadius = `${gestureMessage.borderRadius}px`;
    if (typeof gestureMessage.fontSize === 'number' && gestureMessage.fontSize > 0 && gestureMessage.fontSize <= 512) element.style.fontSize = `${gestureMessage.fontSize}px`;
    if (moving && Number.isSafeInteger(holdMoveId) && holdMoveId > 0 && !styleIntents.has(holdMoveId)) {
      withLayoutTransitionsPaused(element, () => {
        restoreGesture();
        if (!intact(element)) throw new Error('The page changed after its last draft revision. Reload before moving this element.');
        keepStyleIntent(holdMoveId, element, `translate:${x}px ${y}px!important;transform:none!important`, 'move');
      });
    }
    const measured = gestureMessage.measureGeometry === true;
    const rectOnly = measured && !holdMoveId && (moving || Boolean(width || height)) &&
      gestureMessage.borderRadius === undefined && gestureMessage.fontSize === undefined;
    if (!directElement) geometry(measured ? element : undefined, undefined, rectOnly);
    if (gestureMessage.requestId) replyNow(true, '', describe(element));
  }
  let messageQueue: Promise<void> = Promise.resolve();
  const receiveCommand = (message: any) => {
    if (message.type === 'bridge-ack') {
      clearInterval(readyRetry);
      measuredSelection ||= message.measuredSelection === true;
      setCanvasViewportHeight?.(message.canvasViewportHeight);
      return;
    }
    if (message.operation === 'desktop-gesture-controls') {
      if (!desktopSurface || message.documentId !== bridgeDocumentId) return;
      const model: DesktopGestureModel | null = message.model;
      if (!model || !selected || !selected.isConnected || !inspectEnabled || destinationMode ||
        model.key !== key(selected) || !matchesLocation(locator(selected), model.selection) ||
        !Number.isFinite(model.scale) || model.scale <= 0 || model.scale > 8) {
        desktopSurface.configure(null, null);
      } else desktopSurface.configure(model, selected);
      return;
    }
    if (message.operation === 'style-intent') {
      const id = message.styleIntentId;
      if (!Number.isSafeInteger(id) || id <= 0) return;
      if (Array.isArray(message.styles)) startStyleIntent(id, message.selection, message.styles);
      else if (finishStyleIntent(id)) changed();
      return;
    }
    if (message.operation === 'scroll-by') {
      const { deltaX, deltaY, deltaMode } = message;
      if (!Number.isFinite(deltaX) || !Number.isFinite(deltaY)) return;
      const unit = deltaMode === 1 ? 16 : deltaMode === 2 ? innerHeight : 1;
      if (foreignPreview && measuredSelection && selected && (deltaX || deltaY)) trackScroll();
      window.scrollBy({ left: deltaX * unit, top: deltaY * unit, behavior: 'instant' });
      return;
    }
    if (message.operation === 'select-at-point') {
      if (!inspectEnabled || destinationMode) return;
      const { x, y } = message;
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      const hit = document.elementFromPoint(x, y);
      if (hit) applyPickedSelection(x, y, hit, false);
      return;
    }
    const measuringGesture = message.operation === 'measure-resize' && message.current === true;
    if (message.operation === 'gesture' || message.operation === 'cancel-gesture' || measuringGesture) {
      // Keep the final read ordered with the last gesture write. Draft checks
      // and hydration can wait independently on the async command queue.
      const replyNow = (success: boolean, reason = '', selection?: unknown) => send('edit-result', { requestId: message.requestId, success, reason, selection });
      try {
        if (message.operation === 'cancel-gesture') {
          if (!desktopSurface?.cancel()) { restoreGesture(); geometry(); }
          replyNow(true);
          return;
        }
        if (measuringGesture) {
          const found = matches(message.selection);
          const element = found[0];
          if (!continuous || found.length !== 1 || selected !== element) throw new Error('Select this element again before resizing.');
          const { width, height } = message.localBox ? { width: element.offsetWidth, height: element.offsetHeight } : element.getBoundingClientRect();
          const resized = gesture?.element === element ? gesture : null;
          const holdId = message.holdResizeId;
          if (resized?.previewResize && Number.isSafeInteger(holdId) && holdId > 0 && !styleIntents.has(holdId)) {
            // Keep the released size visible while queued drafts are verified against authored styles.
            const baseline = document.createElement('div').style;
            baseline.cssText = resized.style ?? '';
            const pending = document.createElement('div').style;
            for (const property of ['width', 'max-width', 'flex-basis', 'height', 'min-height', 'margin-left', 'margin-right', 'align-self']) {
              const value = element.style.getPropertyValue(property);
              // A second drag can return to the original inline size before the first one is applied.
              if (value && (property === resized.resizeWidthProperty || property === resized.resizeHeightProperty || value !== baseline.getPropertyValue(property))) {
                pending.setProperty(property, value, 'important');
              }
            }
            if (pending.length) keepStyleIntent(holdId, element, pending.cssText, 'resize');
            restoreGesture();
          }
          replyNow(true, '', {
            resizedWidth: width, resizedHeight: height, resizeLimited: resized?.resizeLimited,
            resizeCssWidth: resized?.resizeCssWidth, resizeCssHeight: resized?.resizeCssHeight,
          });
          return;
        }
        applyGesture(message, replyNow);
        return;
      } catch (error) {
        replyNow(false, error instanceof Error ? error.message : 'Could not update gesture.');
        return;
      }
    }
    messageQueue = messageQueue.then(async () => {
      const reply = (success: boolean, reason = '', selection?: unknown) => send('edit-result', { requestId: message.requestId, success, reason, selection });
      try {
        if (message.operation === 'set-mode') {
          if (editing) finishText(true);
          cancelTextPress();
          inspectEnabled = message.edit !== false;
          destinationMode = inspectEnabled && message.destination === true;
          setTouchTextMode();
          document.documentElement.toggleAttribute('data-slightnudge-destination', destinationMode);
          hoverSignature = '';
          updateHoverOutline(null);
          if (!destinationMode) { cancelAnimationFrame(hoverFrame); hoverFrame = 0; send('destination-hover', { selection: null }); }
          (window as any).__slightnudge_inspect = inspectEnabled;
          if (!inspectEnabled) setSelectedElement(null);
          reply(true);
          return;
        }
        if (message.operation === 'catalog') { catalog(); reply(true); return; }
        if (message.operation === 'verify-document') {
          // Probe server HTML without hydrating it or touching the live draft.
          // A visible draft can already match while Next still serves the saved
          // revision after Undo; navigating that HTML races the newer client JS.
          const address = new URL(location.href);
          address.searchParams.set('__slightnudge_document_check', String(Date.now()));
          const response = await fetch(address, { cache: 'no-store', signal: AbortSignal.timeout(5000) });
          if (!response.ok || new URL(response.url).origin !== location.origin) throw new Error('The server document could not be verified.');
          const document = new DOMParser().parseFromString(await response.text(), 'text/html');
          const serverNodes = [...document.querySelectorAll<HTMLElement>('[data-source-file]')];
          for (const sourcePatch of message.patches || []) {
            const location = sourcePatch.after;
            const inFile = serverNodes.filter(element => element.dataset.sourceFile === location?.path);
            // Client-only targets are checked by the existing post-hydration
            // verify-batch operation. Do not claim SSR evidence for those nodes.
            if (!inFile.length) continue;
            const found = inFile.filter(element => matchesLocation(locator(element), location));
            if (found.length !== 1) throw new Error('The server is still rendering an older source revision.');
            const patch = projectItemText(sourcePatch, found[0]);
            if (patch.className !== undefined && !classMatches(found[0].getAttribute('class'), patch.className) ||
              (patch.textSegments !== undefined ? !textSegmentsMatch(found[0], patch.textSegments, patch.preserveTextSpans) : patch.text !== undefined && readText(found[0]) !== patch.text) ||
              Object.entries(patch.attributes || {}).some(([name, value]) => found[0].getAttribute(name) !== value)) throw new Error('The server is still rendering an older source revision.');
          }
          reply(true); return;
        }
        if (message.operation === 'verify-batch') {
          await waitForTargets((message.patches || []).map((patch: any) => patch.after));
          const settleDeadline = Date.now() + 4000;
          for (const originalPatch of message.patches || []) {
            const patch = projectImagePatch(originalPatch, true);
            const exactTarget = () => {
              const found = matches(patch.after);
              const text = found.length === 1 ? projectItemText(patch, found[0]).text : undefined;
              if (found.length !== 1 || patch.className !== undefined && !classMatches(found[0].getAttribute('class'), patch.className) || text !== undefined && readText(found[0]) !== text) {
                throw new Error('The rendered page is not yet the saved source revision.');
              }
              return found[0];
            };
            const element = exactTarget();
            if (patch.sliderThumb) verifySliderThumb(element, patch.sliderThumb);
            if (patch.computed) {
              const expected = Object.entries(patch.computed);
              const difference = () => {
                const style = getComputedStyle(element);
                return expected.find(([property, value]) => style[property as any] !== value)?.[0];
              };
              let differing = difference();
              // A fresh reload starts the project's entrance transitions again.
              // When a style differs, wait for two matching samples in this
              // document before the host considers another reload.
              if (differing) {
                let matchedOnce = false;
                while (Date.now() < settleDeadline && element.isConnected) {
                  await new Promise(resolve => setTimeout(resolve, 50));
                  const current = difference();
                  if (!current && matchedOnce && exactTarget() === element) { differing = undefined; break; }
                  if (current) differing = current;
                  matchedOnce = !current;
                }
              }
              if (differing) {
                const name = differing.replace(/([A-Z])/g, ' $1').toLowerCase();
                throw new Error(`The saved page’s ${name} differs from the verified draft.`);
              }
            }
            if (Object.entries(patch.attributes || {}).some(([name, value]) => element.getAttribute(name) !== value)) throw new Error('The saved element attributes do not match the draft.');
            if (!inlineLayoutMatches(element.style, patch.inlineLayout, 'after')) throw new Error('The saved inline layout does not match the draft.');
            if (patch.attributes?.src && element instanceof HTMLImageElement) await element.decode();
            if (patch.icon && (!iconShape(patch.icon.after) || typeof patch.icon.afterClassName !== 'string' || !iconMatches(element, patch.icon.after, patch.icon.afterClassName))) throw new Error('The saved icon shape does not match the draft.');
            if (patch.orderAfter) verifyOrder(element, patch.orderAfter);
          }
          reply(true); return;
        }
        if (message.operation === 'restore') {
          if (!continuous) throw new Error('This preview requires explicit review.');
          await waitForDraftTargets((message.patches || []).map((patch: any) => patch.before));
          const probes = withStagedTextBaseline(() => {
            message.patches = (message.patches || []).map((sourcePatch: any) => {
              const patch = projectImagePatch(sourcePatch);
              if (!patch.classArgument && !patch.itemText) return patch;
              const found = matches(patch.before);
              if (found.length !== 1) throw new Error('The class argument target changed.');
              return projectItemText(projectClassArgument(patch, found[0]), found[0]);
            });
            for (const patch of message.patches || []) {
              const found = matches(patch.before); if (found.length !== 1) throw new Error('The image source target changed.');
              const snapshot = snapshots.get(found[0]);
              if (patch.itemText && !patch.itemText.labelLocations) itemTextSpan(found[0], patch.itemText);
              if (patch.beforeText !== undefined && (snapshot ? snapshot.text : stagedText.get(found[0])?.before ?? readText(found[0])) !== patch.beforeText) throw Error('Rendered text differs from its source prop. Reload before editing.');
              if (patch.beforeTextSegments !== undefined && !snapshot && !textSegmentsMatch(found[0], patch.beforeTextSegments, patch.preserveTextSpans)) throw Error('Rendered text differs from its source segments. Reload before editing.');
              if (patch.beforeClassName !== undefined && !classMatches(snapshot ? snapshot.classes : found[0].getAttribute('class'), patch.beforeClassName)) throw Error('Rendered styles differ from their source prop. Reload before editing.');
              for (const [name, expected] of Object.entries(patch.beforeAttributes || {})) {
                const owned = snapshot?.attributes?.[name];
                if ((owned ? owned.before : found[0].getAttribute(name)) !== expected) throw new Error('The element attributes changed outside this draft. Select it again.');
              }
              if (patch.inlineLayout) {
                const baseline = document.createElement('div').style;
                baseline.cssText = snapshot ? snapshot.style || '' : found[0].style.cssText;
                if (!inlineLayoutMatches(baseline, patch.inlineLayout, 'before')) throw new Error('The inline layout changed outside this draft. Select it again.');
                for (const [css, change] of Object.entries(patch.inlineLayout as CanvasInlineLayout)) layoutValue(css, change.after);
              }
            }
            // Resolve and decode every candidate before changing any draft DOM.
            const images = new Set<string>();
            for (const patch of message.patches || []) {
              const found = matches(patch.before), target = found[0];
              const allowed = target instanceof SVGSVGElement ? ['width', 'height', 'stroke-width', 'stroke'] : target instanceof HTMLAnchorElement ? ['href', 'target', 'rel'] : target instanceof HTMLButtonElement ? ['type', 'disabled'] : target instanceof HTMLSourceElement ? ['srcSet', 'srcset'] : target instanceof HTMLImageElement ? ['src', 'alt', 'srcSet', 'srcset', ...(patch.nextImage ? ['data-source-image-src'] : [])] : [];
              if (Object.keys(patch.attributes || {}).length && !allowed.length) throw new Error('Select an editable image, link or button.');
              for (const [name, content] of Object.entries(patch.attributes || {})) {
                if (!allowed.includes(name) || content !== null && typeof content !== 'string') throw new Error('Unsupported image attribute.');
                if (target instanceof SVGSVGElement && content !== null && !iconValue(name === 'width' || name === 'height' ? 'size' : name === 'stroke-width' ? 'strokeWidth' : 'color', String(content))) throw new Error('Unsupported icon value.');
                if (name === 'href' && content !== null && !linkDestination(String(content))) throw new Error('Unsupported link destination.');
                if (name === 'target' && content !== null && !['_self', '_blank'].includes(String(content))) throw new Error('Unsupported link target.');
                if (name === 'type' && content !== null && !['button', 'submit', 'reset'].includes(String(content))) throw new Error('Unsupported button type.');
                if (name === 'disabled' && content !== null && content !== '') throw new Error('Unsupported button state.');
                if (name === 'rel' && content !== null && (String(content).length > 2048 || /[\u0000-\u001f]/.test(String(content)))) throw new Error('Unsupported link relationship.');
                if ((name === 'src' || name.toLowerCase() === 'srcset') && content) {
                  const candidates = name.toLowerCase() === 'srcset' ? String(content).split(',').map(candidate => candidate.trim().split(/\s+/)[0]) : [String(content)];
                  for (const candidate of candidates) {
                    const asset = patch.nextImage ? imageSource(candidate) : candidate;
                    if (!/^\/slightnudge-assets\/[a-f0-9-]{36}\.(?:png|jpe?g|webp|gif|avif)$/i.test(asset)) throw new Error('Choose an imported image.');
                    images.add(candidate);
                  }
                }
              }
              if (patch.icon) {
                const saved = snapshots.get(target);
                if (!iconShape(patch.icon.before) || !iconShape(patch.icon.after) || typeof patch.icon.beforeClassName !== 'string' || typeof patch.icon.afterClassName !== 'string' || patch.icon.afterClassName.length > 8192 || !(target instanceof SVGSVGElement) || target.getAttribute('viewBox') !== '0 0 24 24' || !classMatches(saved?.classes ?? target.getAttribute('class'), patch.icon.beforeClassName) || !iconNodesMatch(saved?.icon?.beforeNodes || [...target.childNodes], patch.icon.before)) throw new Error('This icon shape changed outside the draft or has custom contents.');
              }
              if (target instanceof SVGSVGElement) {
                // Probe the actual cascade and restore attributes synchronously. CSS-owned
                // dimensions/colors must refuse before the committed draft is changed.
                const previousClass = target.getAttribute('class'), previousChildren = [...target.childNodes];
                const previous = Object.fromEntries(Object.keys(patch.attributes || {}).map(name => [name, target.getAttribute(name)]));
                try {
                  for (const [name, content] of Object.entries(patch.attributes || {})) { if (content === null) target.removeAttribute(name); else target.setAttribute(name, String(content)); }
                  if (patch.icon) {
                    const properties = ['width', 'height', 'stroke', 'strokeWidth', 'fill', 'opacity', 'display', 'transform'];
                    const before = properties.map(property => getComputedStyle(target)[property as any]);
                    paintIcon(target, patch.icon.after, patch.icon.afterClassName);
                    if (properties.some((property, index) => getComputedStyle(target)[property as any] !== before[index])) throw new Error('A style rule changes this icon’s appearance when its shape changes. Edit that rule in source.');
                  }
                  const style = getComputedStyle(target);
                  for (const [name, content] of Object.entries(patch.attributes || {})) {
                    if (content === null) continue;
                    if ((name === 'width' || name === 'height') && Math.abs(parseFloat(style.getPropertyValue(name)) - Number(content)) > .1 || name === 'stroke-width' && Math.abs(parseFloat(style.strokeWidth) - Number(content)) > .01) throw new Error('A style rule controls this icon. Adjust its styles instead.');
                    if (name === 'stroke') {
                      const probe = document.createElement('span'); probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none'; probe.style.color = content === 'currentColor' ? style.color : String(content); root.append(probe);
                      const expected = content === 'none' ? 'none' : getComputedStyle(probe).color; probe.remove();
                      if (style.stroke !== expected) throw new Error('A style rule controls this icon’s stroke color. Adjust its styles instead.');
                    }
                  }
                } finally { if (patch.icon) { target.replaceChildren(...previousChildren); if (previousClass === null) target.removeAttribute('class'); else target.setAttribute('class', previousClass); } for (const [name, value] of Object.entries(previous)) { if (value === null) target.removeAttribute(name); else target.setAttribute(name, value); } }
              }
            }
            return images;
          });
          await Promise.all([...probes].map(async candidate => { const probe = new Image(); probe.src = candidate; await Promise.race([probe.decode(), new Promise((_, reject) => setTimeout(() => reject(new Error('The replacement image could not load.')), 10000))]); }));
          const keepActiveText = canKeepActiveText(message.patches || []);
          withStagedTextBaseline(() => {
            restore(keepActiveText);
            applyOrders(message.patches || []);
            for (const patch of message.patches || []) {
              const found = matches(patch.before);
              if (found.length !== 1) throw new Error('A draft target no longer matches the page.');
              const element = found[0], value = remember(element);
              if (patch.icon) {
                value.icon = { beforeNodes: [...element.childNodes], before: patch.icon.before, after: patch.icon.after, afterClassName: patch.icon.afterClassName };
                paintIcon(element, patch.icon.after, patch.icon.afterClassName);
              }
              applyCss(patch.css);
              for (const [name, content] of Object.entries(patch.attributes || {})) {
                if (!(element instanceof HTMLImageElement) && !(element instanceof HTMLSourceElement) && !(element instanceof HTMLAnchorElement) && !(element instanceof HTMLButtonElement) && !(element instanceof SVGSVGElement)) throw new Error('Select an editable source element.');
                value.attributes ||= {};
                value.attributes[name] = { before: element.getAttribute(name), after: content as string | null };
                if (content === null) element.removeAttribute(name); else element.setAttribute(name, String(content));
              }
              if (patch.className !== undefined) element.setAttribute('class', runtimeClasses(patch.className, element.getAttribute('class')));
              for (const [css, change] of Object.entries((patch.inlineLayout || {}) as CanvasInlineLayout)) {
                element.style.setProperty(css, layoutValue(css, change.after));
                value.inlineStyleProperties.add(css);
                addStyleChecks(value.checks, layoutPropertyNames.get(css)!);
              }
              if (patch.textSegments !== undefined) {
                if (patch.beforeTextSegments && !textSegmentsMatch(element, patch.beforeTextSegments, patch.preserveTextSpans)) {
                  throw new Error('Rendered text differs from its source segments. Reload before editing.');
                }
                if (!value.beforeTextNodes) value.beforeTextNodes = [...element.childNodes];
                writeTextSegments(element, patch.textSegments, patch.preserveTextSpans);
                value.afterTextSegments = patch.textSegments;
                value.preserveTextSpans = patch.preserveTextSpans;
              } else if (patch.text !== undefined) {
                writeText(element, patch.text, patch.itemText);
                value.afterText = patch.text;
                value.itemText = patch.itemText;
              }
              for (const property of Object.keys(patch.computed || {})) if (measuredProperties.has(property)) value.checks.add(property);
              value.afterClass = element.getAttribute('class');
              value.afterStyle = element.getAttribute('style');
            }
          }, message.stagedTextTarget);
          if (canvasHighlight?.element === selected) {
            const { element, range } = canvasHighlight;
            if (element.textContent?.slice(range.start, range.end) === range.text) setTextSelection(element, range.start, range.end);
          }
          catalog(); geometry(); reply(true); return;
        }
        if (message.operation === 'cancel-gesture') { restoreGesture(); geometry(); reply(true); return; }
        if (message.operation === 'check' && continuous) {
          restoreGesture();
          await waitForDraftTargets((message.patches || []).map((patch: any) => patch.before));
          if ([...snapshots.keys()].some(element => !intact(element))) throw new Error('The source page changed after the draft.');
          if (!orderIntact()) throw new Error('The page structure changed after the draft.');
          const patches = withoutStyleIntents(() => withStagedTextBaseline(() => (message.patches || []).map((sourcePatch: any) => {
            const found = matches(sourcePatch.before); if (found.length !== 1) throw new Error('A draft target no longer matches the page.');
            const element = found[0], snapshot = snapshots.get(element), style = getComputedStyle(element);
            const patch = projectItemText(projectClassArgument(sourcePatch, element), element);
            if (!inlineLayoutMatches(element.style, patch.inlineLayout, 'after') || patch.className !== undefined && !classMatches(element.getAttribute('class'), patch.className)
              || (patch.textSegments !== undefined ? !textSegmentsMatch(element, patch.textSegments, patch.preserveTextSpans) : patch.text !== undefined && readText(element) !== patch.text)) {
              throw new Error('The canvas is not showing this draft. Reconnect before saving.');
            }
            if (patch.order) verifyOrder(element, patch.order);
            if (patch.sliderThumb) verifySliderThumb(element, patch.sliderThumb);
            return { ...patch, viewportWidth: innerWidth, computed: Object.fromEntries([...(snapshot?.checks || [])].map(property => [property, style[property as any]])) };
          })));
          const selection = selected?.isConnected
            ? hasStyleIntent(selected) ? describe(selected) : withoutStyleIntents(() => describe(selected!))
            : undefined;
          reply(true, '', { ...selection, renderPatches: patches });
          if (styleIntents.size) changed();
          return;
        }
        if (message.operation === 'select' && !message.selection) {
          if (editing) finishText();
          setSelectedElement(null);
          updateHoverOutline(null);
          send('selection-cleared');
          reply(true, '', null);
          return;
        }
        if (['preview', 'begin-text'].includes(message.operation)) await waitForTargets([message.selection]);
        const found = matches(message.selection);
        if (found.length !== 1) throw new Error('This source target is missing or appears more than once.');
        const element = found[0];
        if (message.operation === 'verify-style') {
          const styles: UtilityStyle[] = message.utilities;
          if (!Array.isArray(styles) || !styles.length || typeof message.probeCss !== 'string' || !message.probeCss.trim()) {
            throw new Error('The project compiler did not supply CSS to verify this style.');
          }
          checkUtilityScope(styles, message.responsiveMedia);
          const targets = message.range ? styledPhraseHosts(element, message.range) : [element];
          const styleVerified = withoutStyleIntents(() => targets.every(target => {
            const verifyTextColor = styles.some(item => item.property === 'textColor') && (!message.range || target.textContent?.trim());
            const colorHosts = verifyTextColor ? renderedTextHosts(target) : null;
            if (colorHosts && !colorHosts.length) throw new Error('Select visible text to verify its color.');
            return verifyUtilityStyles(target, styles, message.probeCss, colorHosts);
          }));
          reply(true, '', { styleVerified });
          return;
        }
        if (message.operation === 'measure-resize') {
          if (!continuous || selected !== element) throw new Error('Select this element again before resizing.');
          if (gesture?.element === element || [...styleIntents.values()].some(entry => entry.element === element)) {
            reply(true, '', { resizeDeferred: true });
            return;
          }
          const width = message.probe?.width, height = message.probe?.height;
          const probe: ResizeProbe | undefined = message.probe && {
            width: width === 'width' || width === 'maxWidth' || width === 'flexBasis' ? width : undefined,
            height: height === 'height' || height === 'minHeight' ? height : undefined,
          };
          reply(true, '', { resizeLayout: measureResize(element, probe, capturePeers) });
          return;
        }
        if (message.operation === 'verify') {
          const text = stagedText.get(element)?.before ?? readText(element);
          if (message.expectedClass !== undefined && !classMatches(element.getAttribute('class'), message.expectedClass) ||
              message.expectedText !== undefined && text !== message.expectedText ||
              message.expectedItemVariant !== undefined && (element !== selected || itemNumber(element.dataset.slightnudgeItemVariant) !== message.expectedItemVariant)) {
            throw new Error('The selected item or its value changed. Select it again.');
          }
          reply(true); return;
        }
        if (message.operation === 'select') { setSelectedElement(element); updateHoverOutline(null); const selection = describeSelection(element); send('source-selection', { selection }); reply(true, '', selection); return; }
        if (message.operation === 'clear-text-selection') {
          if (canvasHighlight?.element === element) clearCanvasHighlight();
          if (editing === element && editingHost) {
            const selection = window.getSelection();
            if (selection?.focusNode && editingHost.contains(selection.focusNode)) selection.collapseToEnd();
          }
          reply(true);
          return;
        }
        if (message.operation === 'begin-text') {
          beginText(element, message.range, message.item);
          reply(true); return;
        }
        if (message.operation === 'cancel-text') { if (editing === element) finishText(true); if (restoreStagedText(element)) { catalog(); geometry(); } reply(true); return; }
        if (message.operation === 'finish-text') { reply(true, '', editing === element ? { textCommit: finishText() } : undefined); return; }
        if (!continuous && ['preview', 'check', 'discard'].includes(message.operation) && (!selected?.isConnected || selected !== element)) throw new Error('The selected rendered instance changed. Select it again.');
        if (message.operation === 'check') {
          if (!pendingReview || ![...snapshots.keys()].every(intact)) throw new Error('The page changed after preview.');
          const snapshot = snapshots.get(element)!, location = locator(element), style = getComputedStyle(element);
          const patch = { before: location, after: location, className: element.getAttribute('class') || '', text: snapshot.afterText, beforeClassName: snapshot.classes, beforeText: snapshot.afterText === undefined ? undefined : snapshot.text, computed: Object.fromEntries([...snapshot.checks].map(property => [property, style[property as any]])) };
          reply(true, '', { ...describe(element), renderPatches: [patch] }); return;
        }
        if (message.operation === 'discard') { restore(); geometry(); reply(true); return; }
        if (message.operation !== 'preview' || !continuous && pendingReview) throw new Error('Apply or discard the current preview first.');
        if (typeof message.selection.className === 'string' && !classMatches(element.getAttribute('class'), message.selection.className)) throw new Error('The rendered classes changed. Select the element again.');
        const describePreview = () => {
          const prevMeasureStyle = element.getAttribute('style');
          element.style.setProperty('transition', 'none', 'important');
          try { void element.offsetWidth; return describe(element); }
          finally { restoreInlineStyle(element, prevMeasureStyle); }
        };
        const verifyPreview = () => withoutStyleIntents(() => {
          preview(element, message);
          finishStyleIntent(message.styleIntentId);
          pendingReview = !continuous;
          return hasStyleIntent(element) ? undefined : describePreview();
        }) ?? describePreview();
        const described = layoutTransitionLocks.has(element) ? withLayoutTransitionsPaused(element, verifyPreview) : verifyPreview();
        catalog();
        reply(true, '', described); geometry();
      } catch (error) {
        if (message.operation === 'preview' && message.kind === 'text') {
          for (const element of matches(message.selection)) restoreStagedText(element);
        }
        if (!continuous && !pendingReview) try { restore(); } catch { }
        if (message.operation !== 'gesture') { catalog(); geometry(); }
        reply(false, error instanceof Error ? error.message : 'The source page could not verify this operation.');
      }
    }).catch(() => { });
  };
  window.addEventListener('message', event => {
    if (event.source !== window.parent || event.origin !== origin || event.data?.channel !== 'slightnudge' || event.data.session !== session || !['source-edit', 'bridge-ack'].includes(event.data.type)) return;
    receiveCommand(event.data);
  });
  if (repositoryId && continuous && !foreignPreview) {
    (window as Window & { __slightnudgeDirectLayoutGesture?: DirectLayoutGesture }).__slightnudgeDirectLayoutGesture = (documentId, message) => {
      if (!documentActive || documentId !== bridgeDocumentId || message.channel !== 'slightnudge' || message.session !== session || message.type !== 'source-edit') return false;
      const layoutUpdate = message.operation === 'gesture' && message.measureGeometry === true &&
        message.borderRadius === undefined && message.fontSize === undefined;
      if (!layoutUpdate && message.operation !== 'cancel-gesture' && !(message.operation === 'measure-resize' && message.current === true)) return false;
      receiveCommand(message);
      return true;
    };
  }
  let scheduled = false;
  const changed = () => {
    if (scheduled || !selected || manipulating()) return;
    scheduled = true;
    requestAnimationFrame(() => { scheduled = false; if (!manipulating()) geometry(); });
  };
  const viewport = () => {
    const probe = document.createElement('span'); probe.style.cssText = 'display:none!important;font-size:initial!important'; document.documentElement.append(probe);
    const initialFontSize = parseFloat(getComputedStyle(probe).fontSize); probe.remove();
    send('source-viewport', { width: innerWidth, height: innerHeight, initialFontSize });
  };
  window.addEventListener('resize', () => {
    viewport();
    // Reflow can grow the iframe during a drag. Its live controls already use
    // local geometry, so send the layer tree once the gesture ends.
    viewportCatalogPending = true;
    flushViewportCatalog();
    changed();
  });
  darkColorScheme.addEventListener('change', changed);
  if (foreignPreview) {
    // Imported frames own their geometry. Their animations, nested scrollers
    // and layout changes are invisible to observers in the editor document.
    let wasAnimating = false;
    const watchSelection = (time: number) => {
      requestAnimationFrame(watchSelection);
      desktopSurface?.observeFrame(time);
      if (manipulating()) {
        if (desktopSurface?.active()) desktopSurface.trackLayout();
        return;
      }
      const element = selected;
      if (element?.isConnected) {
        const rect = element.getBoundingClientRect();
        const visible = isVisible(element);
        const previous = lastGeometry;
        if (!previous || element !== previous.element || visible !== previous.visible) {
          wasAnimating = false;
          geometry(undefined, { rect, visible });
          return;
        }
        const sizeDelta = Math.max(Math.abs(rect.width - previous.rect.width), Math.abs(rect.height - previous.rect.height));
        const positionDelta = Math.max(Math.abs(rect.left - previous.rect.left), Math.abs(rect.top - previous.rect.top));
        const moved = Math.max(sizeDelta, positionDelta) >= .25;
        if (!moved && !wasAnimating) {
          desktopSurface?.trackLayout(rect);
          return;
        }
        const isAnimating = Boolean(
          document.getAnimations?.().some(animation => {
            if (animation.playState !== 'running') return false;
            const target = (animation.effect as KeyframeEffect | null)?.target;
            return target instanceof Node && (target === element || element.contains(target) || target.contains(element));
          }) || element.getAnimations?.().some(animation => animation.playState === 'running')
        );
        if (!moved) {
          if (!isAnimating && wasAnimating) {
            wasAnimating = false;
            geometry(undefined, { rect, visible });
          } else desktopSurface?.trackLayout(rect);
          return;
        }
        if (measuredSelection && (previous.projected || isAnimating || scrolling && previous.translationOnly && sizeDelta < .25)) {
          wasAnimating = isAnimating;
          desktopSurface?.trackLayout(rect);
          sendSelectionRect(previous, rect);
        } else {
          wasAnimating = false;
          geometry(undefined, { rect, visible });
        }
      } else {
        wasAnimating = false;
        lastGeometry = undefined;
        if (element) {
          const found = matches(locator(element));
          setSelectedElement(found.length === 1 ? found[0] : null);
          if (!selected) send('selection-cleared');
        }
      }
    };
    requestAnimationFrame(watchSelection);
  } else {
    window.addEventListener('scroll', changed, { passive: true });
    if (desktopSurface) {
      const trackLocalSelection = (time: number) => {
        requestAnimationFrame(trackLocalSelection);
        desktopSurface?.observeFrame(time);
        if (!gesture || desktopSurface?.active()) desktopSurface?.trackLayout();
      };
      requestAnimationFrame(trackLocalSelection);
    }
  }
  const observer = new ResizeObserver(changed); observer.observe(root);
  let route = location.pathname + location.search;
  const routes = new MutationObserver(records => {
    const next = location.pathname + location.search;
    if (next !== route) {
      syncDocumentFonts();
      route = next; setSelectedElement(null); catalog(); send('source-route');
      return;
    }
    // Check only new elements and changed font classes during live preview updates.
    for (const record of records) {
      if (record.type === 'attributes') {
        const element = record.target as Element;
        if (element.matches(fontClass)) syncElementFonts(element);
      } else for (const node of record.addedNodes) {
        if (!(node instanceof Element)) continue;
        if (node.matches(fontClass)) syncElementFonts(node);
        if (node.childElementCount) syncDocumentFonts(node);
      }
    }
  });
  routes.observe(root, { childList: true, subtree: true, attributeFilter: ['class'] });
  const announceReady = () => {
    clearInterval(readyRetry);
    const announce = () => { send('bridge-ready', { protocol, bridgeRevision, documentId: bridgeDocumentId, desktopGestures: Boolean(desktopSurface) }); viewport(); catalog(); };
    announce();
    const deadline = Date.now() + 30000;
    readyRetry = setInterval(() => { if (Date.now() >= deadline) clearInterval(readyRetry); else announce(); }, 500);
  };
  window.addEventListener('pagehide', () => {
    documentActive = false;
    desktopSurface?.cancel();
    clearInterval(readyRetry);
    send('source-navigating', { documentId: bridgeDocumentId });
  });
  window.addEventListener('pageshow', event => {
    documentActive = true;
    if (event.persisted) announceReady();
  });
  let readyStarted = false;
  const runReady = () => {
    if (readyStarted) return;
    readyStarted = true;
    syncDocumentFonts();
    if (canvas) setCanvasViewportHeight = setupCanvas?.(send);
    announceReady();
  };
  const ready = () => {
    const fallbackTimer = setTimeout(runReady, 150);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      clearTimeout(fallbackTimer);
      runReady();
    }));
  };
  // Imported drafts must not modify server HTML before React hydrates it.
  if (repositoryId && continuous && !(window as any).__slightnudge_hydrated) {
    window.addEventListener('slightnudge:hydrated', ready, { once: true });
    // Pages Router apps mount in #__next without injecting into server _document <body>.
    if (document.getElementById('__next')) {
      requestAnimationFrame(() => {
        if (!(window as any).__slightnudge_hydrated) {
          (window as any).__slightnudge_hydrated = true;
          window.dispatchEvent(new Event('slightnudge:hydrated'));
        }
      });
    }
  } else ready();
}

export function getSourceCanvasBridge(continuous: boolean, repositoryId = '', desktopGestureFactory = 'undefined') { return `(() => { if (typeof window === 'undefined' || typeof document === 'undefined' || typeof location === 'undefined') return; const __name = (value) => value; const importedCanvasRuntime = ${importedCanvasRuntime.toString()}; (${sourceCanvasRuntime.toString()})(${JSON.stringify(continuous)}, ${JSON.stringify(repositoryId)}, ${SOURCE_CANVAS_PROTOCOL}, ${SOURCE_CANVAS_BRIDGE_REVISION}, importedCanvasRuntime, ${sourceClassesMatch.toString()}, ${withRuntimeClasses.toString()}, ${validLinkDestination.toString()}, ${validIconValue.toString()}, ${validIconShape.toString()}, ${parseInstanceTrace.toString()}, ${measureHorizontalResizeLayout.toString()}, ${captureResizePeers.toString()}, ${JSON.stringify(sharedResizeNotice)}, ${sliderThumbRule.toString()}, ${createResizePreview.toString()}, ${JSON.stringify(INLINE_DRAFT_PROPERTIES)}, ${readInlineTranslation.toString()}, ${JSON.stringify(TEXT_LEAF_TAGS)}, ${trackFormattedText.toString()}, ${desktopGestureFactory}); })();`; }
export function startLocalSourceCanvas() { sourceCanvasRuntime(true, '', SOURCE_CANVAS_PROTOCOL, SOURCE_CANVAS_BRIDGE_REVISION, undefined, sourceClassesMatch, withRuntimeClasses, validLinkDestination, validIconValue, validIconShape, parseInstanceTrace, measureHorizontalResizeLayout, captureResizePeers, sharedResizeNotice, sliderThumbRule, createResizePreview, INLINE_DRAFT_PROPERTIES, readInlineTranslation, TEXT_LEAF_TAGS, trackFormattedText, mountDesktopPreviewGestures); }
