import { screenDeltaToElementLocalDelta, type Matrix2D } from '@/lib/editor/geometry';
import type { HorizontalResizeLayout } from '@/lib/editor/geometry/resize-measurement';
import type { HeightResizeProperty, WidthResizeProperty } from '@/lib/editor/geometry/resize-plan';
import {
  roundMoveTranslation, snapRectInSession, snapResizeInSession,
  type DirectSnapSession, type HandleDirection,
} from './direct-manipulation-engine';
import { exactRadiusStep } from './selection-style';
import { calculateScrubbedFontSize, exactFontSizeStep, type FontSizeStep } from './text-size-scrubber';

export interface CanvasGesturePointer {
  x: number;
  y: number;
  shiftKey: boolean;
  altKey: boolean;
  ctrlKey: boolean;
}

export interface CanvasGestureGeometry {
  startX: number;
  startY: number;
  startLeft: number;
  startTop: number;
  startWidth: number;
  startHeight: number;
  zoom: number;
  elementToScreen: Matrix2D;
  moved: boolean;
}

export interface CanvasResizeGeometry extends CanvasGestureGeometry {
  resizeLayout?: HorizontalResizeLayout;
  resizeWidthProperty?: WidthResizeProperty;
  resizeHeightProperty?: HeightResizeProperty;
  widthOnlyHeight?: boolean;
  resizeAspectOnly?: boolean;
  lockedAspect?: boolean;
  isNonTrivialTransform?: boolean;
  minIntrinsicWidth?: number;
  minIntrinsicHeight?: number;
}

export function solveCanvasResize(
  gesture: CanvasResizeGeometry, pointer: CanvasGesturePointer, handle: HandleDirection,
  session: DirectSnapSession, authoredClasses = '',
) {
  const delta = { x: pointer.x - gesture.startX, y: pointer.y - gesture.startY };
  const widthProp = gesture.resizeWidthProperty;
  const heightProp = gesture.resizeHeightProperty;
  const distance = widthProp && (heightProp || gesture.resizeAspectOnly)
    ? Math.hypot(delta.x, delta.y) : Math.abs(widthProp ? delta.x : delta.y);
  if (!gesture.moved && distance < 3) return null;

  const layout = gesture.resizeLayout;
  const centered = layout?.centered ?? /\b(?:mx-auto|m-auto)\b/.test(authoredClasses);
  const textWidth = layout?.textWidth;
  let maxWidth = layout?.availableWidth ?? Infinity;
  const minWidth = Math.min(gesture.startWidth, layout?.minContentWidth ?? textWidth?.min ?? gesture.minIntrinsicWidth ?? 24);
  // Extra authored width is allowed. A wider drag need not grow text past its longest line.
  if (textWidth) maxWidth = Math.min(maxWidth, Math.max(gesture.startWidth, textWidth.max));
  maxWidth = Math.max(gesture.startWidth, maxWidth);
  const minHeight = gesture.widthOnlyHeight ? 1 : Math.min(gesture.startHeight, layout?.minContentHeight ?? gesture.minIntrinsicHeight ?? 1);
  const effectiveShift = gesture.lockedAspect ? !pointer.shiftKey : pointer.shiftKey;
  const { resize, guides } = snapResizeInSession(session, {
    left: gesture.startLeft, top: gesture.startTop, width: gesture.startWidth, height: gesture.startHeight,
  }, handle, delta, gesture.elementToScreen, {
    thresholdScreenPx: 4,
    zoom: gesture.zoom,
    disabled: pointer.ctrlKey || Boolean(gesture.isNonTrivialTransform),
    fromCenter: pointer.altKey,
    fromCenterX: centered && /[ew]/.test(handle),
    aspectRatio: gesture.resizeAspectOnly || Boolean(widthProp && heightProp && effectiveShift),
    minWidth, maxWidth, minHeight,
    maxHeight: heightProp === 'height' && layout?.maxHeight !== undefined ? Math.max(gesture.startHeight, layout.maxHeight) : undefined,
  });

  const preserveAutoHeight = !heightProp && !gesture.resizeAspectOnly;
  const alignStart = Boolean(heightProp && layout?.needsStartAlignment);
  const requestedHeight = Math.max(minHeight, resize.rect.height);
  const width = Math.min(maxWidth, Math.max(minWidth, resize.rect.width));
  const height = preserveAutoHeight ? gesture.startHeight : alignStart ? Math.min(requestedHeight, gesture.startHeight) : requestedHeight;
  const widthValue = width - (layout?.widthInset ?? 0) - (widthProp === 'flexBasis' ? layout?.basisOffset ?? 0 : 0);
  // At the starting edge, rounding down can put a glyph on the next line.
  const keepInitialPrecision = preserveAutoHeight && widthProp !== 'flexBasis' && width === gesture.startWidth;
  const cssWidth = Math.min(2048, Math.max(1, keepInitialPrecision ? widthValue : Math.round(widthValue)));
  const cssHeight = Math.min(4096, Math.max(1, Math.round(height - (layout?.heightInset ?? 0))));
  return {
    rect: resize.rect, guides, preserveAutoHeight, alignStart,
    width, height, cssWidth, cssHeight,
    limited: alignStart && requestedHeight - gesture.startHeight > .5,
    centerHorizontally: Boolean(widthProp && layout?.needsAutoMargins),
  };
}

export function solveCanvasMove(
  gesture: CanvasGestureGeometry & { baseTranslation: { x: number; y: number } },
  pointer: CanvasGesturePointer, session: DirectSnapSession, translating: boolean,
) {
  const delta = { x: pointer.x - gesture.startX, y: pointer.y - gesture.startY };
  const precise = translating && pointer.ctrlKey;
  const moved = gesture.moved || Math.hypot(delta.x, delta.y) >= (precise ? Math.min(1, gesture.zoom) : 3);
  const local = screenDeltaToElementLocalDelta(delta, gesture.elementToScreen) ?? { x: delta.x / gesture.zoom, y: delta.y / gesture.zoom };
  const nextX = gesture.baseTranslation.x + local.x;
  const nextY = gesture.baseTranslation.y + local.y;
  const snap = snapRectInSession(session, {
    left: gesture.startLeft + nextX - gesture.baseTranslation.x,
    top: gesture.startTop + nextY - gesture.baseTranslation.y,
    width: gesture.startWidth, height: gesture.startHeight,
  }, { thresholdScreenPx: 4, zoom: gesture.zoom, disabled: pointer.ctrlKey });
  // A guide just behind the starting edge must not move the box against the pointer.
  const snapX = snap.snappedX && local.x !== 0 && local.x * (local.x + snap.dx) >= 0;
  const snapY = snap.snappedY && local.y !== 0 && local.y * (local.y + snap.dy) >= 0;
  const translation = roundMoveTranslation(
    nextX + (snapX ? snap.dx : 0), nextY + (snapY ? snap.dy : 0),
    snapX || precise, snapY || precise, gesture.baseTranslation,
  );
  const x = (translation.x - gesture.baseTranslation.x) * local.x < 0 ? gesture.baseTranslation.x : translation.x;
  const y = (translation.y - gesture.baseTranslation.y) * local.y < 0 ? gesture.baseTranslation.y : translation.y;
  return { moved, x: Math.max(-2048, Math.min(2048, x)), y: Math.max(-2048, Math.min(2048, y)) };
}

export function canvasDropIndex(
  gesture: CanvasGestureGeometry, dx: number, dy: number,
  order: { selfIndex: number; isFlexRow: boolean; isGrid: boolean; siblingsInOrder: ReadonlyArray<{ rect?: { left: number; top: number; width: number; height: number } }> },
) {
  if (Math.hypot(dx, dy) < 12) return null;
  const x = gesture.startLeft + dx + gesture.startWidth / 2;
  const y = gesture.startTop + dy + gesture.startHeight / 2;
  let target = order.selfIndex;
  let nearest = Infinity;
  for (const [index, { rect }] of order.siblingsInOrder.entries()) {
    if (!rect) continue;
    const middleX = rect.left + rect.width / 2;
    const middleY = rect.top + rect.height / 2;
    if (order.isGrid) {
      const distance = Math.hypot(x - middleX, y - middleY);
      if (distance < nearest) { nearest = distance; target = index; }
    } else {
      const relative = order.isFlexRow ? x - middleX : y - middleY;
      if (index < order.selfIndex && relative < 0) target = Math.min(target, index);
      if (index > order.selfIndex && relative > 0) target = Math.max(target, index);
    }
  }
  return target === order.selfIndex ? null : target;
}

export function solveCanvasRadius(gesture: CanvasGestureGeometry, pointer: CanvasGesturePointer, initial: number, max: number, horizontal: boolean) {
  const delta = { x: pointer.x - gesture.startX, y: pointer.y - gesture.startY };
  const moved = gesture.moved || (horizontal ? Math.abs(delta.x) : Math.hypot(delta.x, delta.y)) >= 2;
  const local = screenDeltaToElementLocalDelta(delta, gesture.elementToScreen) ?? { x: delta.x / gesture.zoom, y: delta.y / gesture.zoom };
  const step = exactRadiusStep(initial + (horizontal ? local.x : (local.x + local.y) / 2), max, horizontal);
  return { moved, step, px: step.token === 'rounded-full' ? max : step.px };
}

export function solveCanvasFontSize(gesture: CanvasGestureGeometry, pointer: CanvasGesturePointer, initial: FontSizeStep) {
  const distance = pointer.y - gesture.startY;
  const { rawPx } = calculateScrubbedFontSize(initial, distance / Math.max(.25, gesture.zoom), 14);
  return { moved: gesture.moved || Math.abs(distance) >= 4, step: exactFontSizeStep(rawPx) };
}
