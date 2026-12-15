import {
  canvasDropIndex, solveCanvasFontSize, solveCanvasMove, solveCanvasRadius, solveCanvasResize,
  type CanvasGesturePointer, type CanvasResizeGeometry,
} from '@/components/slightnudge/canvas-gesture';
import {
  createDirectSnapSession, extractElementTransformChain, outsetQuad, type HandleDirection,
} from '@/components/slightnudge/direct-manipulation-engine';
import {
  computeSelectionChromeGeometry, defaultRadiusGripInset, nativeSelectionOutline, parseBorderRadius,
  resizePointOnOutline, resizePointOnQuad, roundedSelectionOutline,
} from '@/components/slightnudge/selection-style';
import { IDENTITY_MATRIX, matMultiply, matScale, quadBounds, transformPoint, type Matrix2D } from '@/lib/editor/geometry';
import { createPreviewBackdropBudget } from './preview-backdrop-budget';
import { CORNER_RADIUS_ICON_PATHS, CORNER_RADIUS_ICON_STROKE, DESKTOP_GESTURE_CONTROLS, FONT_SIZE_ICON_PATHS, MOVE_ICON_PATHS, MOVE_TAB_FACE, type DesktopGestureControl, type DesktopGestureEvent, type DesktopGestureHitArea, type DesktopGestureModel, type DesktopGestureResult, type GestureBox } from './desktop-gesture-contract';

export interface DesktopGestureSurface {
  selected(): HTMLElement | null;
  canStart(control: DesktopGestureControl, keyboard?: boolean): boolean;
  apply(element: HTMLElement, model: DesktopGestureModel, styles: Record<string, number | boolean>): boolean;
  restore(): void;
  publish(element: HTMLElement): void;
  pick(x: number, y: number): void;
  beginTextPress(element: HTMLElement, event: PointerEvent): void;
  cancelTextPress(): void;
  textCaret(element: HTMLElement, x: number, y: number, glyphOnly?: boolean): Range | null;
  selectText(element: HTMLElement, anchor: Range, caret: Range): void;
  send(event: DesktopGestureEvent): void;
}

const surfaceCSS = `
  button { all:initial; position:absolute; display:grid; place-items:center; box-sizing:border-box;
    pointer-events:auto; user-select:none; touch-action:none; text-align:center; }
  button[hidden], svg[hidden], .feedback[hidden], .drop[hidden] { display:none; }
  button:focus-visible { outline:2px solid #059669; outline-offset:-2px; }
  .dot { border:calc(1px / var(--zoom)) solid #059669; border-radius:50%; background:#fff; box-sizing:border-box;
    width:calc(8px / var(--zoom)); height:calc(8px / var(--zoom)); pointer-events:none; }
  button:hover .dot, button:focus-visible .dot { box-shadow:0 0 0 calc(2px / var(--zoom)) #05966947; }
  .resize:focus-visible { outline:none; }
  .resize:focus-visible .dot { box-shadow:0 0 0 calc(2px / var(--zoom)) #fff, 0 0 0 calc(4px / var(--zoom)) #059669; }
  .move { cursor:grab; z-index:2; align-items:end; color:#059669; }
  .move[data-below] { align-items:start; }
  .move .face { --tab-stroke:calc(1px / var(--zoom)) solid #0ccb8b; --tab-radius:calc(${MOVE_TAB_FACE.radius}px / var(--zoom)); display:grid; place-items:center;
    width:calc(${MOVE_TAB_FACE.width}px / var(--zoom)); height:calc(${MOVE_TAB_FACE.height}px / var(--zoom));
    box-sizing:border-box; border:var(--tab-stroke); border-bottom:0;
    border-radius:var(--tab-radius) var(--tab-radius) 0 0; background:#fff; pointer-events:none; }
  .move[data-below] .face { border-bottom:var(--tab-stroke); border-top:0;
    border-radius:0 0 var(--tab-radius) var(--tab-radius); }
  .move:hover .face { background:#ecfdf5; }
  .move[data-free] .face { color:#fff; background:#10b981; }
  .move[data-dragging] .face { color:#fff; background:#059669; }
  .move[data-dragging] { cursor:grabbing; }
  .move svg { width:calc(${MOVE_TAB_FACE.icon}px / var(--zoom)); height:calc(${MOVE_TAB_FACE.icon}px / var(--zoom)); }
  .radius svg { width:calc(12px / var(--zoom)); height:calc(12px / var(--zoom)); }
  .radius { cursor:crosshair; color:#059669; }
  .toolbarRadius { cursor:ew-resize; z-index:4; }
  .radius .face { display:grid; place-items:center; width:calc(16px / var(--zoom)); height:calc(16px / var(--zoom));
    background:#fff; border:calc(1px / var(--zoom)) solid #059669; border-radius:50%; pointer-events:none; }
  .fontSize { cursor:text; z-index:0; }
  .fontSize:focus-visible { outline:none; }
  .fontSize svg { display:none; pointer-events:none; }
  .fontSize:focus-visible svg { display:block; position:absolute; top:0; right:0; background:#fff; color:#059669;
    border:calc(1px / var(--zoom)) solid #059669; border-radius:3px;
    width:calc(16px / var(--zoom)); height:calc(16px / var(--zoom)); }
  .resize, .radius { z-index:3; }
  /* Let the controls determine the translated layer's paint bounds. */
  .selectionChrome { position:absolute; top:0; left:0; width:0; height:0; pointer-events:none; }
  .outline { position:absolute; overflow:visible; pointer-events:none; }
  .outline path { fill:none; vector-effect:non-scaling-stroke; }
  .outline .halo { stroke:#fff; stroke-width:3.5px; }
  .outline .accent { stroke:#0ccb8b; stroke-width:1.5px; }
  .drop { position:absolute; background:#0ccb8b; border-radius:2px; pointer-events:none; }
  .feedback { position:absolute; top:0; left:0; background:#192720; color:#fff; white-space:nowrap; pointer-events:none;
    font:600 calc(11px / var(--zoom)) system-ui,sans-serif; padding:calc(5px / var(--zoom)) calc(8px / var(--zoom));
    border-radius:calc(6px / var(--zoom)); visibility:hidden; }
  :host([data-sn-touch-controls]) button, .moveBody, .touchShield { -webkit-touch-callout:none; }
  :host([data-sn-touch-controls]) .dot { width:calc(10px / var(--zoom)); height:calc(10px / var(--zoom)); }
  :host([data-sn-touch-controls]) .move .face { height:calc(${MOVE_TAB_FACE.touchHeight}px / var(--zoom)); }
  :host([data-sn-touch-controls]) .move svg { width:calc(${MOVE_TAB_FACE.touchIcon}px / var(--zoom)); height:calc(${MOVE_TAB_FACE.touchIcon}px / var(--zoom)); }
  :host([data-sn-touch-controls]) .move[data-near-resize] { z-index:4; }
  .moveBody, .touchShield { pointer-events:auto; user-select:none; touch-action:none; }
  .moveBody { position:absolute; }
  .touchShield { position:fixed; inset:0; z-index:5; }
  .moveBody[hidden], .touchShield[hidden] { display:none; }
  :host([data-sn-text-hit-test]) :is(button, .moveBody, .touchShield) { pointer-events:none; }
`;

const svgNS = 'http://www.w3.org/2000/svg';

function createIcon(paths: readonly string[], strokeWidth = 2) {
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', String(strokeWidth));
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  for (const path of paths) {
    const line = document.createElementNS(svgNS, 'path');
    line.setAttribute('d', path);
    svg.append(line);
  }
  return svg;
}

function updateAttribute(element: Element, name: string, value: string) {
  if (element.getAttribute(name) !== value) element.setAttribute(name, value);
}

function boundsAt(x: number, y: number, width: number, height = width): GestureBox {
  return { left: x - width / 2, top: y - height / 2, width, height };
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

type BoxEdges = { left: number; top: number; right: number; bottom: number };

function fitTouchTarget(box: GestureBox, viewport: BoxEdges): GestureBox {
  return { ...box, left: clamp(box.left, viewport.left, viewport.right - box.width),
    top: clamp(box.top, viewport.top, viewport.bottom - box.height) };
}

function clearFeedbackPosition(
  pointer: { x: number; y: number }, size: { width: number; height: number },
  viewport: BoxEdges, selection: BoxEdges, gap: number,
) {
  // Each region stays on one side of the selection, even after viewport clamping.
  const regions = [
    { ...viewport, left: Math.max(viewport.left, selection.right + gap) },
    { ...viewport, top: Math.max(viewport.top, selection.bottom + gap) },
    { ...viewport, right: Math.min(viewport.right, selection.left - gap) },
    { ...viewport, bottom: Math.min(viewport.bottom, selection.top - gap) },
  ];
  let best: { x: number; y: number; distance: number } | undefined;
  for (const region of regions) {
    if (region.right - region.left < size.width || region.bottom - region.top < size.height) continue;
    const x = clamp(pointer.x, region.left, region.right - size.width);
    const y = clamp(pointer.y, region.top, region.bottom - size.height);
    const distance = (x - pointer.x) ** 2 + (y - pointer.y) ** 2;
    if (!best || distance < best.distance) best = { x, y, distance };
  }
  return best;
}

export function mountDesktopPreviewGestures(surface: DesktopGestureSurface) {
  const backdropBudget = createPreviewBackdropBudget();
  let model: DesktopGestureModel | null = null;
  let configuredElement: HTMLElement | null = null;
  let textEditing = false;
  let available = '';
  let frame = 0;
  let suppressGestureClick = false;
  let resizeHover: { button: HTMLButtonElement; x: number; y: number } | null = null;
  let paintedLayout: { rect: DOMRectReadOnly; outline: string } | undefined;
  let paintedViewport: BoxEdges | undefined;
  const outlineStyles: { element: HTMLElement; css: CSSStyleDeclaration }[] = [];
  // Script-driven motion may write styles after the preview's animation frame callback.
  const outlineObserver = new MutationObserver(records => {
    const gesture = active;
    // The pointer frame already painted the geometry of its own style write.
    if (gesture?.applied && records.every(record => record.target === gesture.element && record.attributeName === 'style') &&
      gesture.element.getAttribute('style') === gesture.applied.inlineStyle) return;
    trackLayout();
  });
  const positioned = new WeakMap<HTMLElement | SVGElement, GestureBox>();
  let active: {
    model: DesktopGestureModel;
    element: HTMLElement;
    capture: HTMLElement;
    control: DesktopGestureControl;
    fromBody: boolean;
    pointerId: number;
    pointer: CanvasGesturePointer;
    geometry: CanvasResizeGeometry;
    snapping: ReturnType<typeof createDirectSnapSession>;
    translate: boolean;
    orientedOutline: boolean;
    moveBelow: boolean;
    translateChrome: boolean;
    chromePosition?: { x: number; y: number };
    touch?: { tapThrough: boolean };
    startEvent: Extract<DesktopGestureEvent, { type: 'start' }>;
    started: boolean;
    applied?: { styles: Record<string, number | boolean>; limited: boolean; inlineStyle: string | null };
    resizeSize?: string;
    textAnchor?: Range | null;
    result?: DesktopGestureResult;
  } | null = null;

  const position = (element: HTMLElement | SVGElement, box: GestureBox) => {
    const previous = positioned.get(element);
    if (box.left !== previous?.left) element.style.left = `${box.left}px`;
    if (box.top !== previous?.top) element.style.top = `${box.top}px`;
    if (box.width !== previous?.width) element.style.width = `${box.width}px`;
    if (box.height !== previous?.height) element.style.height = `${box.height}px`;
    positioned.set(element, box);
  };

  const root = document.createElement('div');
  root.setAttribute('data-sn-desktop-canvas', '');
  // The iframe already clips the controls. Let their contents determine the
  // paint bounds instead of allocating a viewport layer for a transparent host.
  root.style.cssText = 'all:initial!important;position:fixed!important;top:0!important;left:0!important;width:0!important;height:0!important;overflow:visible!important;z-index:2147483647!important;pointer-events:none!important;display:none!important';
  const shadow = root.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = surfaceCSS;
  const selectionChrome = document.createElement('div');
  selectionChrome.className = 'selectionChrome';
  const outline = document.createElementNS(svgNS, 'svg');
  outline.classList.add('outline');
  outline.setAttribute('aria-hidden', 'true');
  for (const layer of ['halo', 'accent']) {
    const path = document.createElementNS(svgNS, 'path');
    path.classList.add(layer);
    outline.append(path);
  }
  const drop = document.createElement('div');
  drop.className = 'drop';
  drop.hidden = true;
  const feedback = document.createElement('div');
  feedback.className = 'feedback';
  feedback.hidden = true;
  const moveBody = document.createElement('div');
  moveBody.className = 'moveBody';
  moveBody.hidden = true;
  moveBody.setAttribute('aria-hidden', 'true');
  const touchShield = document.createElement('div');
  touchShield.className = 'touchShield';
  touchShield.hidden = true;
  touchShield.setAttribute('aria-hidden', 'true');
  selectionChrome.append(outline, moveBody);
  shadow.append(style, selectionChrome, drop, feedback, touchShield);

  const buttons = new Map<DesktopGestureControl, HTMLButtonElement>();
  for (const control of DESKTOP_GESTURE_CONTROLS) {
    const button = document.createElement('button');
    button.type = 'button';
    button.hidden = true;
    button.dataset.snDesktopControl = control;
    button.className = control.length <= 2 ? 'resize' : control;
    if (control === 'move') button.setAttribute('aria-keyshortcuts', 'ArrowUp ArrowDown ArrowLeft ArrowRight');
    else button.setAttribute('role', 'slider');
    if (control === 'fontSize') {
      button.setAttribute('aria-orientation', 'vertical');
      button.setAttribute('aria-description', 'Use the arrow keys or drag vertically in the space beside the text to change font size. Double-click to edit text.');
      button.setAttribute('aria-valuemin', '12');
      button.setAttribute('aria-valuemax', '128');
      button.append(createIcon(FONT_SIZE_ICON_PATHS, CORNER_RADIUS_ICON_STROKE));
    }
    if (control === 'move' || control === 'radius') {
      const face = document.createElement('span');
      face.className = 'face';
      face.append(control === 'move'
        ? createIcon(MOVE_ICON_PATHS)
        : createIcon(CORNER_RADIUS_ICON_PATHS, CORNER_RADIUS_ICON_STROKE));
      button.append(face);
    } else if (control.length <= 2) {
      button.dataset.resizeHandle = control;
      const dot = document.createElement('span');
      dot.className = 'dot';
      button.append(dot);
      button.addEventListener('pointerenter', event => {
        if (event.pointerType === 'mouse' && !model?.touch && !active) {
          resizeHover = { button, x: event.clientX, y: event.clientY };
        }
      });
      button.addEventListener('pointerleave', () => {
        if (resizeHover?.button !== button) return;
        resizeHover = null;
        if (!active) refresh();
      });
    }
    (control === 'toolbarRadius' ? shadow : selectionChrome).append(button);
    buttons.set(control, button);
  }

  const chromeOffset = (gesture: typeof active) => {
    const move = gesture?.result?.kind === 'move' && !gesture.orientedOutline ? gesture.result : undefined;
    const base = move ? gesture?.chromePosition : undefined;
    return move && base ? { x: move.x - base.x, y: move.y - base.y } : { x: 0, y: 0 };
  };
  const pixelTranslation = (x: number, y: number, promote: boolean) =>
    promote ? `translate3d(${x}px, ${y}px, 0)` : `translate(${x}px, ${y}px)`;
  let feedbackSize: { width: number; height: number } | undefined;
  const positionFeedback = () => {
    if (!active || feedback.hidden || !paintedLayout || !paintedViewport) return;
    const { rect } = paintedLayout;
    const { x: dx, y: dy } = chromeOffset(active);
    const { scale } = active.model;
    const inset = 6 / scale;
    const bounds = { left: paintedViewport.left + inset, top: paintedViewport.top + inset,
      right: paintedViewport.right - inset, bottom: paintedViewport.bottom - inset };
    const tab = buttons.get('move')!;
    const tabRect = tab.hidden ? undefined : positioned.get(tab);
    const obstacle = {
      left: Math.min(rect.left, tabRect?.left ?? rect.left) + dx,
      top: Math.min(rect.top, tabRect?.top ?? rect.top) + dy,
      right: Math.max(rect.right, tabRect ? tabRect.left + tabRect.width : rect.right) + dx,
      bottom: Math.max(rect.bottom, tabRect ? tabRect.top + tabRect.height : rect.bottom) + dy,
    };
    const offset = (active.touch ? 24 : 14) / scale;
    const point = feedbackSize && clearFeedbackPosition({ x: active.pointer.x / scale + offset, y: active.pointer.y / scale + offset },
      feedbackSize, bounds, obstacle, 8 / scale);
    const visibility = point ? 'visible' : 'hidden';
    if (feedback.style.visibility !== visibility) feedback.style.visibility = visibility;
    if (point) {
      const promote = !active.translate || backdropBudget.shouldPromoteMoveLayer();
      const transform = pixelTranslation(point.x, point.y, promote);
      if (feedback.style.transform !== transform) feedback.style.transform = transform;
    }
  };
  // Keep the pill's real size without reading layout on each pointer sample.
  new ResizeObserver(([entry]) => {
    const box = entry.borderBoxSize?.[0];
    feedbackSize = box?.inlineSize && box.blockSize ? { width: box.inlineSize, height: box.blockSize } : undefined;
    positionFeedback();
  }).observe(feedback, { box: 'border-box' });

  const notify = (value: Omit<Extract<DesktopGestureEvent, { type: 'controls' }>, 'modelId' | 'key'>, current = model) => {
    if (current) surface.send({ ...value, modelId: current.id, key: current.key });
  };
  const outlineStyleKey = (element: HTMLElement) => {
    // Equal bounding boxes can have different orientations or corner radii.
    // Cache live computed styles so idle frames do not rebuild the transform chain.
    let transforms = '';
    let index = 0;
    let ancestorsChanged = false;
    for (let node: HTMLElement | null = element; node; node = node.parentElement) {
      let tracked = outlineStyles[index];
      if (tracked?.element !== node) {
        tracked = { element: node, css: getComputedStyle(node) };
        outlineStyles[index] = tracked;
        ancestorsChanged = true;
      }
      const { css } = tracked;
      transforms += `${css.transform}|${css.rotate}|${css.scale};`;
      index++;
    }
    if (ancestorsChanged || outlineStyles.length !== index) {
      outlineStyles.length = index;
      outlineObserver.disconnect();
      for (const { element: ancestor } of outlineStyles) {
        outlineObserver.observe(ancestor, { attributeFilter: ['style', 'class'] });
      }
    }
    const { css } = outlineStyles[0];
    return `${transforms}${css.borderRadius}|${css.fontSize}`;
  };
  const refresh = (measuredRect?: DOMRectReadOnly) => {
    const current = active?.model ?? (textEditing && model
      ? { ...model, move: undefined, radius: undefined, toolbarRadius: undefined, fontSize: undefined }
      : model);
    const element = active?.element ?? configuredElement;
    if (selectionChrome.style.transform) selectionChrome.style.transform = '';
    if (!current || !element?.isConnected || surface.selected() !== element) {
      root.style.setProperty('display', 'none', 'important');
      if (available) notify({ type: 'controls', controls: [], hitAreas: [] }, current);
      available = '';
      paintedLayout = undefined;
      paintedViewport = undefined;
      outlineStyles.length = 0;
      outlineObserver.disconnect();
      return;
    }
    const rect = measuredRect ?? element.getBoundingClientRect();
    if (!active || measuredRect) paintedLayout = { rect, outline: outlineStyleKey(element) };
    else if (paintedLayout) paintedLayout.rect = rect;
    const zoom = current.scale;
    const computed = getComputedStyle(element);
    if (active?.translateChrome && active.result?.kind === 'move') active.chromePosition = active.result;
    // A resize sample can reuse its known outline. Page motion can change its orientation.
    const chrome = !active || active.orientedOutline || measuredRect
      ? computeSelectionChromeGeometry(extractElementTransformChain(element), { originX: 0, originY: 0, panX: 0, panY: 0, zoom: 1 }, ['e', 'w', 's', 'se', 'sw'])
      : null;
    const oriented = chrome?.isNonTrivialTransform ? chrome : null;
    if (active && measuredRect) active.orientedOutline = Boolean(oriented);
    const boxWidth = oriented ? element.offsetWidth || rect.width : rect.width;
    const boxHeight = oriented ? element.offsetHeight || rect.height : rect.height;
    const radii = parseBorderRadius(computed.borderRadius, boxWidth, boxHeight);
    const fontSize = parseFloat(computed.fontSize) || 16;
    const padX = current.textOutline ? Math.max(4, Math.ceil(fontSize * .06)) : 2;
    const padY = current.textOutline ? Math.max(4, Math.ceil(fontSize * .1)) : 2;
    const quad = oriented && current.paddedOutline ? outsetQuad(oriented.prediction.quad, 2) : null;
    const shape = current.paddedOutline
      ? roundedSelectionOutline(boxWidth, boxHeight, radii, padX, padY)
      : nativeSelectionOutline(boxWidth, boxHeight, { topLeft: computed.borderTopLeftRadius, topRight: computed.borderTopRightRadius, bottomLeft: computed.borderBottomLeftRadius, bottomRight: computed.borderBottomRightRadius });
    const clip = model?.clip ?? current.clip;
    const viewport = { left: Math.max(0, clip.left), top: Math.max(0, clip.top),
      right: Math.min(innerWidth, clip.left + clip.width), bottom: Math.min(innerHeight, clip.top + clip.height) };
    paintedViewport = viewport;
    const ownedControls: DesktopGestureControl[] = [];
    const hitAreas: DesktopGestureHitArea[] = [];
    const place = (control: DesktopGestureControl, box: GestureBox | null, label: string, cursor?: string, anchor?: { x: number; y: number }) => {
      const button = buttons.get(control)!;
      const x = anchor?.x ?? (box ? box.left + box.width / 2 : 0);
      const y = anchor?.y ?? (box ? box.top + box.height / 2 : 0);
      const fits = x >= viewport.left && y >= viewport.top && x <= viewport.right && y <= viewport.bottom;
      // Clipping hides a grip without transferring input to the outer overlay.
      // Toolbar controls can sit entirely outside the preview's input surface.
      if (box && (control !== 'toolbarRadius' || fits)) ownedControls.push(control);
      button.toggleAttribute('hidden', !box || (!active && !fits));
      if (!box || button.hidden) return;
      if (!active && control !== 'fontSize' && control !== 'toolbarRadius') hitAreas.push({ control, ...box });
      position(button, box);
      updateAttribute(button, 'aria-label', label);
      if (button.style.cursor !== (cursor || '')) button.style.cursor = cursor || '';
    };

    if (root.style.display !== 'block') root.style.setProperty('display', 'block', 'important');
    if (root.style.getPropertyValue('--zoom') !== String(zoom)) root.style.setProperty('--zoom', String(zoom));
    const move = buttons.get('move')!;
    updateAttribute(move, 'title', current.move?.title ?? '');
    move.toggleAttribute('data-free', Boolean(current.move?.free));
    move.toggleAttribute('data-dragging', active?.control === 'move');
    const moveWidth = MOVE_TAB_FACE.width / zoom;
    const moveHeight = MOVE_TAB_FACE.height / zoom;
    const hitSize = 44 / zoom;
    const clearance = current.touch ? current.touch.compact ? 72 : 58 : 42;
    const moveBelow = active?.moveBelow ?? (rect.top - viewport.top < clearance / zoom);
    const moveEdge = current.paddedOutline && !oriented ? padY : 0;
    const separatesResize = Boolean(current.touch && moveBelow && current.resize?.labels.s);
    move.toggleAttribute('data-below', moveBelow);
    let moveX = rect.left + rect.width / 2;
    const moveY = moveBelow ? rect.bottom + moveEdge : rect.top - moveEdge;
    let moveHit = { left: moveX - moveWidth / 2, top: moveBelow ? moveY : moveY - moveHeight, width: moveWidth, height: moveHeight };
    let moveAnchor: { x: number; y: number } | undefined;
    const moveFace = move.firstElementChild as HTMLElement;
    if (current.touch && current.move) {
      // Keep a clipped element's Move tab on its visible edge.
      const left = Math.max(rect.left, viewport.left);
      const right = Math.min(rect.right, viewport.right);
      moveX = (left + right) / 2;
      if (right > left) moveAnchor = { x: moveX, y: moveY + (moveBelow ? 1 : -1) * MOVE_TAB_FACE.touchHeight / (2 * zoom) };
      const top = moveBelow ? moveY + (separatesResize ? 6 / zoom : 0) : moveY - hitSize;
      moveHit = fitTouchTarget({ left: moveX - hitSize / 2, top, width: hitSize, height: hitSize }, viewport);
      // Near the frame's top, the bottom resize target extends below the dot. Reserve the attached tab's side of the edge for Move.
      move.toggleAttribute('data-near-resize', separatesResize && moveHit.top >= top);
      const faceTop = moveBelow ? moveHit.top : moveHit.top + hitSize;
      moveFace.style.transform = `translate(${moveX - moveHit.left - hitSize / 2}px, ${moveY - faceTop}px)`;
    }
    place('move', current.move && (!current.touch || moveAnchor) ? moveHit : null, 'Move element', undefined, moveAnchor);
    if (current.touch) {
      moveBody.hidden = !(current.move?.free && current.move.canTranslate && !move.hidden) && active?.capture !== moveBody;
      if (!moveBody.hidden) position(moveBody, rect);
    }

    for (const control of DESKTOP_GESTURE_CONTROLS) {
      if (control.length > 2) continue;
      const edge = control as HandleDirection;
      const label = current.resize?.labels[edge];
      const plan = label ? current.resize?.plans[edge as keyof NonNullable<DesktopGestureModel['resize']>['plans']] : undefined;
      const button = buttons.get(edge)!;
      if (!plan) {
        button.toggleAttribute('hidden', true);
        continue;
      }
      const point = resizePointOnOutline(shape, edge);
      const { x, y } = quad ? resizePointOnQuad(quad, edge)
        : oriented ? transformPoint(oriented.prediction.matrix, point)
          : { x: rect.left + point.x, y: rect.top + point.y };
      let hit = boundsAt(x, y, 22 / zoom);
      const dot = button.firstElementChild as HTMLElement;
      const sharesMoveEdge = edge === 's' && current.move && moveBelow;
      let anchor = { x, y };
      if (current.touch) {
        const horizontal = current.touch.compact ? edge.endsWith('e') ? 1 : edge.endsWith('w') ? -1 : 0 : 0;
        const vertical = current.touch.compact && edge.startsWith('s') ? 1 : 0;
        const bias = (current.touch.tiny ? 22 : 15) / zoom;
        const outset = (current.touch.tiny ? 5 : 0) / zoom;
        const centerY = sharesMoveEdge ? y - hitSize / 2 + 6 / zoom : y + vertical * bias;
        hit = fitTouchTarget(boundsAt(x + horizontal * bias, centerY, hitSize), viewport);
        dot.style.transform = `translate(${x + horizontal * outset - hit.left - hitSize / 2}px, ${y + (sharesMoveEdge ? 0 : vertical * outset) - hit.top - hitSize / 2}px)`;
      } else {
        const shiftUp = sharesMoveEdge ? 7 / zoom : 0;
        anchor = { x, y: y - shiftUp };
        hit.top -= shiftUp;
        if (!active && resizeHover?.button === button &&
          Math.max(Math.abs(resizeHover.x - anchor.x), Math.abs(resizeHover.y - anchor.y)) <= 28 / zoom) {
          // A project's hover transition can move the edge as the pointer enters its grip.
          const left = Math.min(hit.left, resizeHover.x - 2 / zoom);
          const top = Math.min(hit.top, resizeHover.y - 2 / zoom);
          const right = Math.max(hit.left + hit.width, resizeHover.x + 2 / zoom);
          const bottom = Math.max(hit.top + hit.height, resizeHover.y + 2 / zoom);
          hit = { left, top, width: right - left, height: bottom - top };
        }
        const dx = x - hit.left - hit.width / 2;
        const dy = y - hit.top - hit.height / 2;
        const translateDot = Math.abs(dx) > .01 || Math.abs(dy) > .01 ? `translate(${dx}px, ${dy}px)` : '';
        if (dot.style.transform !== translateDot) dot.style.transform = translateDot;
      }
      updateAttribute(button, 'aria-valuemin', '1');
      updateAttribute(button, 'aria-valuemax', plan.axis === 'width' ? '2048' : '4096');
      updateAttribute(button, 'aria-valuenow', String(Math.round(plan.axis === 'width' ? boxWidth : boxHeight)));
      updateAttribute(button, 'aria-orientation', plan.axis === 'width' ? 'horizontal' : 'vertical');
      place(edge, hit, label ?? 'Resize element',
        oriented ? oriented.edgeCursors[edge] : edge === 's' ? 'ns-resize' : edge.length === 1 ? 'ew-resize' : edge.endsWith('e') ? 'nesw-resize' : 'nwse-resize',
        anchor);
    }

    const inset = Math.max(current.radius?.inset ?? 0, defaultRadiusGripInset(Math.max(radii.tl, radii.tr, radii.br, radii.bl), Math.min(boxWidth, boxHeight), zoom));
    const radiusPoint = oriented ? transformPoint(oriented.prediction.matrix, { x: inset, y: inset }) : { x: rect.left + inset, y: rect.top + inset };
    const radiusHit = boundsAt(radiusPoint.x, radiusPoint.y, current.touch ? hitSize : 24 / zoom);
    const radiusBox = current.touch ? fitTouchTarget(radiusHit, viewport) : radiusHit;
    if (current.touch && current.radius) (buttons.get('radius')!.firstElementChild as HTMLElement).style.transform =
      `translate(${radiusHit.left - radiusBox.left}px, ${radiusHit.top - radiusBox.top}px)`;
    place('radius', current.radius ? radiusBox : null, 'Adjust corner radius', undefined, current.touch ? radiusPoint : undefined);
    place('toolbarRadius', current.toolbarRadius?.bounds ?? null, 'Adjust corner radius');
    for (const control of ['radius', 'toolbarRadius'] as const) {
      const button = buttons.get(control)!;
      if (button.hidden) continue;
      const radius = Math.round(Math.max(radii.tl, radii.tr, radii.br, radii.bl));
      updateAttribute(button, 'aria-valuemin', '0');
      updateAttribute(button, 'aria-valuemax', String(Math.round(current[control]?.max ?? 0)));
      updateAttribute(button, 'aria-valuenow', String(radius));
      updateAttribute(button, 'aria-valuetext', `${radius}px radius`);
    }
    place('fontSize', current.fontSize ? { left: rect.left + 12, top: rect.top + 6, width: Math.max(1, rect.width - 24), height: Math.max(1, rect.height - 12) } : null,
      'Drag vertically to resize text size');
    if (current.fontSize) {
      updateAttribute(buttons.get('fontSize')!, 'aria-valuenow', String(Math.round(fontSize)));
      updateAttribute(buttons.get('fontSize')!, 'aria-valuetext', `${Math.round(fontSize)}px font size`);
    }

    // The project bridge draws the native outline on the element itself. Apex's
    // padded outline uses the same path as the editor overlay.
    if (current.paddedOutline && (active || ownedControls.length)) {
      const bounds = quad ? quadBounds(quad) : {
        ...shape.rect, left: rect.left + shape.rect.left, top: rect.top + shape.rect.top,
      };
      const strokeOutset = 4;
      const left = Math.floor(bounds.left) - strokeOutset, top = Math.floor(bounds.top) - strokeOutset;
      const width = Math.ceil(bounds.left + bounds.width) + strokeOutset - left;
      const height = Math.ceil(bounds.top + bounds.height) + strokeOutset - top;
      position(outline, { left, top, width, height });
      updateAttribute(outline, 'viewBox', `${left} ${top} ${width} ${height}`);
      const d = quad ? `M ${quad.nw.x} ${quad.nw.y} L ${quad.ne.x} ${quad.ne.y} L ${quad.se.x} ${quad.se.y} L ${quad.sw.x} ${quad.sw.y} Z`
        : ('path' in shape ? String(shape.path) : '');
      outline.removeAttribute('hidden');
      for (const path of outline.children) {
        updateAttribute(path, 'd', d);
        updateAttribute(path, 'transform', quad ? '' : `translate(${rect.left} ${rect.top})`);
      }
    } else outline.setAttribute('hidden', '');
    positionFeedback();
    if (!active) {
      // Keep the outer toolbar clear of these hit areas without involving it in a live drag.
      const geometry = hitAreas.map(({ control, left, top, width, height }) =>
        [control, ...[left, top, width, height].map(value => Math.round(value * zoom))].join(':')).join(',');
      const signature = `${current.id}:${ownedControls.join(',')}:${geometry}`;
      if (signature !== available) {
        available = signature;
        notify({ type: 'controls', controls: ownedControls, hitAreas }, current);
      }
    }
  };

  const trackLayout = (measuredRect?: DOMRectReadOnly) => {
    const element = configuredElement;
    if (!model || !element?.isConnected || surface.selected() !== element) return;
    if (active && active.control !== 'move' && (active.control.length > 2 || frame)) return;
    const rect = measuredRect ?? element.getBoundingClientRect();
    const previous = paintedLayout?.rect;
    // The Move layer already includes the drag's translation. Measure the difference
    // from that position so scrolling and ancestor motion can rebase it in the preview.
    const { x: dx, y: dy } = chromeOffset(active);
    if (!previous || Math.max(Math.abs(rect.left - previous.left - dx), Math.abs(rect.top - previous.top - dy),
      Math.abs(rect.width - previous.width), Math.abs(rect.height - previous.height)) >= .25 ||
      (!active?.translateChrome && outlineStyleKey(element) !== paintedLayout?.outline)) {
      refresh(rect);
    }
  };

  const moveResizeObserver = new ResizeObserver(() => {
    if (active?.chromePosition) trackLayout();
  });

  const clearFeedback = () => { feedback.hidden = true; feedback.style.visibility = 'hidden'; drop.hidden = true; };
  const blockMultiTouch = (event: TouchEvent) => {
    if (event.touches.length > 1 && event.cancelable) event.preventDefault();
  };
  const detach = () => {
    const gesture = active;
    if (!gesture) return;
    active = null;
    backdropBudget.finish();
    if (gesture.translateChrome) {
      moveResizeObserver.disconnect();
      selectionChrome.style.willChange = '';
    }
    cancelAnimationFrame(frame);
    frame = 0;
    if (gesture.touch) {
      touchShield.hidden = true;
      document.removeEventListener('touchstart', blockMultiTouch, true);
      document.removeEventListener('touchmove', blockMultiTouch, true);
    }
    if (gesture.capture.hasPointerCapture(gesture.pointerId)) gesture.capture.releasePointerCapture(gesture.pointerId);
    clearFeedback();
    return gesture;
  };

  const cancel = () => {
    const gesture = detach();
    if (!gesture) return false;
    surface.cancelTextPress();
    if (gesture.textAnchor) surface.selectText(gesture.element, gesture.textAnchor, gesture.textAnchor);
    surface.restore();
    if (gesture.started) surface.send({ type: 'cancel', key: gesture.model.key, modelId: gesture.model.id, pointerId: gesture.pointerId });
    refresh();
    return true;
  };

  const pointerFor = (event: PointerEvent, scale: number): CanvasGesturePointer => ({
    x: event.clientX * scale, y: event.clientY * scale, shiftKey: event.shiftKey, altKey: event.altKey, ctrlKey: event.ctrlKey || event.metaKey,
  });
  const textCaret = (element: HTMLElement, x: number, y: number, glyphOnly?: boolean) => {
    root.setAttribute('data-sn-text-hit-test', '');
    try { return surface.textCaret(element, x, y, glyphOnly); }
    finally { root.removeAttribute('data-sn-text-hit-test'); }
  };

  const paint = (verifyFinalSample = false) => {
    const gesture = active;
    if (!gesture) return;
    const { control, model: current, element, geometry, pointer, snapping, translate } = gesture;
    if (!element.isConnected || surface.selected() !== element) { cancel(); return; }
    const hadStarted = gesture.started;
    let label = '';
    let layoutChanged = false;
    const announceDrag = () => {
      if (gesture.started) return;
      gesture.started = true;
      surface.send(gesture.startEvent);
    };
    const apply = (styles: Record<string, number | boolean>) => {
      announceDrag();
      const previous = gesture.applied;
      if (!verifyFinalSample && previous && Object.entries(styles).every(([name, value]) => previous.styles[name] === value)) {
        return previous.limited;
      }
      const limited = surface.apply(element, current, styles);
      gesture.applied = { styles, limited, inlineStyle: element.getAttribute('style') };
      layoutChanged = true;
      return limited;
    };
    try {
      if (control === 'move' && current.move) {
        const base = translate ? current.move.base : { x: 0, y: 0 };
        const result = solveCanvasMove({ ...geometry, baseTranslation: base }, pointer, snapping, translate);
        geometry.moved = result.moved;
        if (!result.moved) return;
        if (!hadStarted && !verifyFinalSample) {
          backdropBudget.begin(current.clip, translate && !gesture.touch && !backdropBudget.shouldPromoteMoveLayer() ? 'move' : undefined);
        }
        announceDrag();
        if (translate) {
          apply({ x: result.x, y: result.y, promoteMoveLayer: backdropBudget.shouldPromoteMoveLayer() });
          label = `Free Move · X ${result.x}px · Y ${result.y}px`;
          gesture.result = { kind: 'move', x: result.x, y: result.y };
        } else if (current.move.order) {
          const order = current.move.order;
          const index = canvasDropIndex(geometry, result.x, result.y, order);
          const target = index === null ? undefined : order.siblingsInOrder[index];
          drop.hidden = !target?.rect;
          if (target?.rect && index !== null) {
            const before = index < order.selfIndex;
            const rect = target.rect;
            const thickness = 2 / current.scale;
            position(drop, order.isFlexRow || order.isGrid
              ? { ...rect, width: thickness, left: before ? rect.left : rect.left + rect.width }
              : { ...rect, height: thickness, top: before ? rect.top : rect.top + rect.height });
            label = `Insert ${before ? 'before' : 'after'} “${target.name}”`;
          }
          gesture.result = { kind: 'move', x: result.x, y: result.y, dropIndex: index };
        }
      } else if (control === 'radius' || control === 'toolbarRadius') {
        const radius = control === 'radius' ? current.radius : current.toolbarRadius;
        if (!radius) return;
        const result = solveCanvasRadius(geometry, pointer, radius.initial, radius.max, control === 'toolbarRadius');
        geometry.moved = result.moved;
        if (!result.moved) return;
        apply({ borderRadius: result.px });
        gesture.result = { kind: 'radius', px: result.px };
        label = `Radius: ${result.step.name} (${result.px}px)`;
      } else if (control === 'fontSize' && current.fontSize) {
        // The transparent size scrubber shares the text's pointer area.
        if (!gesture.touch && gesture.textAnchor === undefined) {
          const dx = Math.abs(pointer.x - geometry.startX);
          const dy = Math.abs(pointer.y - geometry.startY);
          if (Math.max(dx, dy) < 4) return;
          gesture.textAnchor = textCaret(element, geometry.startX / current.scale, geometry.startY / current.scale, dx < dy);
        }
        if (gesture.textAnchor) {
          const caret = textCaret(element, pointer.x / current.scale, pointer.y / current.scale);
          if (caret) surface.selectText(element, gesture.textAnchor, caret);
          geometry.moved = true;
          return;
        }
        const result = solveCanvasFontSize(geometry, pointer, current.fontSize);
        geometry.moved = result.moved;
        if (!result.moved) return;
        if (!gesture.applied && !gesture.touch) gesture.capture.focus({ preventScroll: true });
        apply({ fontSize: result.step.px });
        gesture.result = { kind: 'fontSize', px: result.step.px };
        label = `Size: ${result.step.label}`;
      } else if (current.resize) {
        const resize = solveCanvasResize(geometry, pointer, control as HandleDirection, snapping, element.className);
        if (!resize) return;
        geometry.moved = true;
        if (!hadStarted && !verifyFinalSample && !gesture.touch) backdropBudget.begin(current.clip, 'resize');
        const width = geometry.resizeWidthProperty, height = geometry.resizeHeightProperty;
        const layoutLimited = apply({
          ...(width ? { [width]: resize.cssWidth } : {}), ...(height ? { [height]: resize.cssHeight } : {}),
          alignStart: resize.alignStart, centerHorizontally: resize.centerHorizontally,
        });
        const limited = resize.limited || layoutLimited;
        gesture.result = { kind: 'resize', cssWidth: width && resize.cssWidth, cssHeight: height && resize.cssHeight, limited };
        if (!verifyFinalSample) {
          if (layoutChanged || !gesture.resizeSize) gesture.resizeSize = `W: ${element.offsetWidth}px × H: ${element.offsetHeight}px`;
          label = gesture.resizeSize + (limited ? ' · Layout limit' : '');
        }
      }
    } catch { cancel(); return; }
    if (verifyFinalSample) return;
    if (layoutChanged) {
      const { chromePosition, result } = gesture;
      if (chromePosition && !gesture.orientedOutline && result?.kind === 'move') {
        // Match the selected element's layering policy while keeping the outline attached.
        const promote = backdropBudget.shouldPromoteMoveLayer();
        if (!promote && selectionChrome.style.willChange) selectionChrome.style.willChange = '';
        selectionChrome.style.transform = pixelTranslation(result.x - chromePosition.x, result.y - chromePosition.y, promote);
      } else refresh();
    }
    feedback.hidden = !label;
    if (label) {
      if (feedback.textContent !== label) feedback.textContent = label;
      positionFeedback();
    }
    if (!hadStarted && gesture.started && gesture.touch && control.length <= 2) {
      backdropBudget.begin(current.clip, 'backdrop');
    }
  };

  const start = (event: PointerEvent, control: DesktopGestureControl, capture: HTMLElement, fromBody: boolean) => {
    const current = model;
    const element = configuredElement;
    const touch = event.pointerType === 'touch';
    if (!current || !element || surface.selected() !== element || !element.isConnected || active ||
      event.button !== 0 || !event.isPrimary || (touch && !current.touch) || !surface.canStart(control)) return false;
    const translate = control === 'move' && Boolean(current.move?.canTranslate && (current.move.free || event.altKey));
    if (control === 'move' && !translate && !current.move?.order) {
      surface.send({ type: 'activate', control, modelId: current.id, key: current.key });
      return false;
    }
    const pointer = pointerFor(event, current.scale);
    const rect = element.getBoundingClientRect();
    const plan = current.resize?.plans[control as keyof NonNullable<DesktopGestureModel['resize']>['plans']];
    const isResize = Boolean(plan);
    const chrome = computeSelectionChromeGeometry(extractElementTransformChain(element), { originX: 0, originY: 0, panX: 0, panY: 0, zoom: 1 }, []);
    const keepsLocalAxes = isResize || control === 'radius';
    const oriented = keepsLocalAxes && chrome.isNonTrivialTransform;
    const matrix = keepsLocalAxes ? chrome.prediction.matrix : IDENTITY_MATRIX;
    const linear: Matrix2D = [matrix[0], matrix[1], matrix[2], matrix[3], 0, 0];
    const layout = isResize ? current.resize?.layout : undefined;
    const geometry: CanvasResizeGeometry = {
      startX: pointer.x, startY: pointer.y, zoom: current.scale, moved: false,
      startLeft: oriented ? 0 : rect.left, startTop: oriented ? 0 : rect.top,
      startWidth: oriented ? element.offsetWidth : rect.width, startHeight: oriented ? element.offsetHeight : rect.height,
      elementToScreen: matMultiply(matScale(current.scale, current.scale), linear),
      resizeLayout: layout, isNonTrivialTransform: oriented,
      resizeWidthProperty: plan?.axis === 'width' ? layout?.resize?.width : undefined,
      resizeHeightProperty: plan?.axis === 'height' || plan?.secondary ? layout?.resize?.height : undefined,
      resizeAspectOnly: Boolean(control.length === 2 && plan?.ratioLocked && !plan.secondary),
      widthOnlyHeight: current.widthOnlyHeight, lockedAspect: current.resize?.lockedAspect,
    };
    try { capture.setPointerCapture(event.pointerId); } catch { return false; }
    resizeHover = null;
    const dot = touch ? capture.querySelector('.dot')?.getBoundingClientRect() : undefined;
    const startEvent: Extract<DesktopGestureEvent, { type: 'start' }> = {
      type: 'start', control, pointerId: event.pointerId, key: current.key, modelId: current.id, pointer,
      startWidth: geometry.startWidth, startHeight: geometry.startHeight, fromBody, ...(touch && { pointerType: 'touch' as const }),
    };
    active = { control, capture, fromBody, element, model: current, geometry, translate, orientedOutline: chrome.isNonTrivialTransform, pointerId: event.pointerId,
      startEvent, started: false,
      pointer, snapping: createDirectSnapSession(current.siblings), moveBelow: buttons.get('move')!.hasAttribute('data-below'),
      translateChrome: translate && !current.touch && !chrome.isNonTrivialTransform,
      touch: touch ? { tapThrough: Boolean(dot &&
        Math.max(Math.abs(event.clientX - dot.left - dot.width / 2), Math.abs(event.clientY - dot.top - dot.height / 2)) * current.scale > 11) } : undefined };
    if (active.translateChrome) {
      if (backdropBudget.shouldPromoteMoveLayer()) selectionChrome.style.willChange = 'transform';
      moveResizeObserver.observe(element, { box: 'border-box' });
    }
    if (control === 'move') buttons.get('move')!.toggleAttribute('data-dragging', true);
    if (touch) {
      // Only the initiating finger drives the gesture. Keep other fingers off the page until it ends.
      touchShield.hidden = false;
      document.addEventListener('touchstart', blockMultiTouch, { capture: true, passive: false });
      document.addEventListener('touchmove', blockMultiTouch, { capture: true, passive: false });
    }
    suppressGestureClick = true;
    if (fromBody || control === 'fontSize' || active.touch?.tapThrough) surface.beginTextPress(element, event);
    if (!touch && control !== 'fontSize' && capture !== element) capture.focus({ preventScroll: true });
    return true;
  };

  document.addEventListener('pointerdown', event => {
    const path = event.composedPath();
    if (event.pointerType === 'touch' && active?.touch) {
      event.stopImmediatePropagation();
      event.preventDefault();
      return;
    }
    suppressGestureClick = false;
    const button = path.find(node => node instanceof HTMLButtonElement && node.getRootNode() === shadow) as HTMLButtonElement | undefined;
    if (button) {
      event.stopImmediatePropagation();
      event.preventDefault();
      start(event, button.dataset.snDesktopControl as DesktopGestureControl, button, false);
    } else if (event.pointerType === 'touch' && path.includes(moveBody)) {
      event.stopImmediatePropagation();
      event.preventDefault();
      start(event, 'move', moveBody, true);
    } else if (event.pointerType !== 'touch' && model?.move?.free && !buttons.get('move')!.hidden && !event.ctrlKey && !event.metaKey && !event.shiftKey &&
      event.target instanceof Node && configuredElement?.contains(event.target) && start(event, 'move', configuredElement, true)) {
      event.stopImmediatePropagation();
      event.preventDefault();
    }
  }, true);

  const paintFrame = () => {
    frame = 0;
    paint();
  };
  const update = (event: PointerEvent) => {
    if (!active || event.pointerId !== active.pointerId) return;
    // Use the captured event's frame-local position. Raw samples may still
    // carry parent coordinates and can trigger an extra layout before paint.
    const pointer = pointerFor(event, active.model.scale);
    const last = active.pointer;
    if (pointer.x === last.x && pointer.y === last.y && pointer.ctrlKey === last.ctrlKey && pointer.altKey === last.altKey && pointer.shiftKey === last.shiftKey) return;
    active.pointer = pointer;
    if (!frame) frame = requestAnimationFrame(paintFrame);
  };
  window.addEventListener('pointermove', update, { capture: true, passive: true });
  window.addEventListener('pointerup', event => {
    if (!active || event.pointerId !== active.pointerId) return;
    active.pointer = pointerFor(event, active.model.scale);
    paint(true);
    const gesture = detach();
    if (!gesture) return;
    const { model: current, geometry, pointerId, result, control, fromBody, touch } = gesture;
    if (geometry.moved) surface.cancelTextPress();
    if (gesture.started) {
      if (result && geometry.moved) surface.publish(gesture.element);
      surface.send({ type: 'finish', key: current.key, modelId: current.id, pointerId, moved: geometry.moved, result });
    }
    if (!geometry.moved) {
      if (fromBody || control === 'fontSize' || touch?.tapThrough) {
        root.style.setProperty('display', 'none', 'important');
        surface.pick(event.clientX, event.clientY);
      } else if (control === 'move') surface.send({ type: 'activate', modelId: current.id, key: current.key, control });
    }
    refresh();
  }, true);
  const cancelPointer = (event: PointerEvent) => { if (active?.pointerId === event.pointerId) cancel(); };
  window.addEventListener('pointercancel', cancelPointer, true);
  window.addEventListener('lostpointercapture', cancelPointer);
  window.addEventListener('blur', cancel);
  window.addEventListener('scroll', () => refresh(), { passive: true, capture: true });
  window.addEventListener('resize', () => refresh(), { passive: true });
  document.addEventListener('contextmenu', event => {
    if (model?.touch && event.composedPath().includes(root)) event.preventDefault();
  }, true);
  document.addEventListener('click', event => {
    const button = event.composedPath().find(node => node instanceof HTMLButtonElement && node.getRootNode() === shadow) as HTMLButtonElement | undefined;
    if (!button && !suppressGestureClick) return;
    suppressGestureClick = false;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (button && model && event.detail === 0) surface.send({ type: 'activate', control: button.dataset.snDesktopControl as DesktopGestureControl, key: model.key, modelId: model.id });
  }, true);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && cancel()) { event.preventDefault(); event.stopImmediatePropagation(); return; }
    const button = event.composedPath().find(node => node instanceof HTMLButtonElement && node.getRootNode() === shadow) as HTMLButtonElement | undefined;
    if (button && model && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) {
      event.preventDefault(); event.stopImmediatePropagation();
      const control = button.dataset.snDesktopControl as DesktopGestureControl;
      if (!event.repeat && (!textEditing || surface.canStart(control, true))) {
        surface.send({ type: 'activate', control, buttonKey: event.key, shiftKey: event.shiftKey, key: model.key, modelId: model.id });
      }
    }
  }, true);

  return {
    refresh,
    trackLayout,
    observeFrame: backdropBudget.frame,
    cancel,
    active: () => Boolean(active),
    setTextHitTesting: (enabled: boolean) => root.toggleAttribute('data-sn-text-hit-test', enabled),
    setTextEditing(enabled: boolean) {
      if (textEditing === enabled) return;
      textEditing = enabled;
      refresh();
    },
    configure(next: DesktopGestureModel | null, element: HTMLElement | null) {
      if (active && (!next || configuredElement !== element || next.key !== active.model.key)) cancel();
      if (configuredElement !== element || model?.key !== next?.key || next?.touch) resizeHover = null;
      if (model?.touch && !next?.touch) {
        for (const control of ['move', 'radius'] as const) (buttons.get(control)!.firstElementChild as HTMLElement).style.transform = '';
        buttons.get('move')!.removeAttribute('data-near-resize');
        moveBody.hidden = true;
        outline.removeAttribute('hidden');
      }
      model = next;
      root.toggleAttribute('data-sn-touch-controls', Boolean(next?.touch));
      configuredElement = element;
      backdropBudget.select(next ? element : null);
      if (next && !root.isConnected) document.documentElement.append(root);
      refresh();
    },
  };
}
