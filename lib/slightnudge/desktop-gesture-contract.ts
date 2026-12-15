import type { CanvasGesturePointer } from '@/components/slightnudge/canvas-gesture';
import type { HandleDirection, SiblingRect } from '@/components/slightnudge/direct-manipulation-engine';
import type { FontSizeStep } from '@/components/slightnudge/text-size-scrubber';
import type { HorizontalResizeLayout } from '../editor/geometry/resize-measurement';
import type { ResizePlans } from '../editor/geometry/resize-plan';
import type { CanvasLocator } from './source-canvas-contract';

export type DesktopGestureControl = HandleDirection | 'move' | 'radius' | 'toolbarRadius' | 'fontSize';
export type GestureBox = { left: number; top: number; width: number; height: number };
export type DesktopGestureHitArea = GestureBox & { control: Exclude<DesktopGestureControl, 'toolbarRadius' | 'fontSize'> };

export interface DesktopGestureModel {
  id: number;
  key: string;
  selection: CanvasLocator;
  scale: number;
  clip: GestureBox;
  siblings: SiblingRect[];
  paddedOutline: boolean;
  textOutline: boolean;
  widthOnlyHeight: boolean;
  touch?: { compact: boolean; tiny: boolean };
  move?: {
    free: boolean;
    canTranslate: boolean;
    base: { x: number; y: number };
    title: string;
    order?: {
      selfIndex: number;
      isFlexRow: boolean;
      isGrid: boolean;
      siblingsInOrder: Array<{ rect?: GestureBox; name: string }>;
    };
  };
  resize?: {
    layout: HorizontalResizeLayout;
    plans: ResizePlans;
    labels: Partial<Record<HandleDirection, string>>;
    lockedAspect: boolean;
  };
  radius?: { inset: number; initial: number; max: number };
  toolbarRadius?: { initial: number; max: number; bounds?: GestureBox };
  fontSize?: FontSizeStep;
}

export type DesktopGestureResult =
  | { kind: 'move'; x: number; y: number; dropIndex?: number | null }
  | { kind: 'resize'; cssWidth?: number; cssHeight?: number; limited: boolean }
  | { kind: 'radius' | 'fontSize'; px: number };

interface DesktopEventBase {
  modelId: number;
  key: string;
}

export type DesktopGestureEvent = DesktopEventBase & (
  | { type: 'controls'; controls: DesktopGestureControl[]; hitAreas: DesktopGestureHitArea[] }
  | { type: 'start'; control: DesktopGestureControl; pointerId: number; pointerType?: 'touch'; pointer: CanvasGesturePointer; startWidth: number; startHeight: number; fromBody: boolean }
  | { type: 'finish'; pointerId: number; moved: boolean; result?: DesktopGestureResult }
  | { type: 'cancel'; pointerId: number }
  | { type: 'activate'; control: DesktopGestureControl; buttonKey?: string; shiftKey?: boolean }
);

export const DESKTOP_GESTURE_CONTROLS: readonly DesktopGestureControl[] = ['move', 'radius', 'toolbarRadius', 'fontSize', 'nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

// Lucide SquareRoundCorner, shared by the toolbar and both canvas renderers.
export const CORNER_RADIUS_ICON_PATHS = [
  'M21 11a8 8 0 0 0-8-8',
  'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4',
] as const;
export const CORNER_RADIUS_ICON_STROKE = 1.7;
export const MOVE_ICON_PATHS = ['M12 2 22 12 12 22 2 12Z', 'M12 2v20 M2 12h20'] as const;
export const MOVE_TAB_FACE = { width: 36, height: 20, radius: 5, icon: 15, touchHeight: 22, touchIcon: 18 } as const;
export const FONT_SIZE_ICON_PATHS = ['M12 4v16', 'M4 7V5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v2', 'M9 20h6'] as const;

const finiteBetween = (value: unknown, minimum: number, maximum: number): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= minimum && value <= maximum;

export function isDesktopGestureEvent(value: unknown): value is DesktopGestureEvent {
  if (!value || typeof value !== 'object') return false;
  const event = value as DesktopGestureEvent;
  if (!Number.isSafeInteger(event.modelId) || event.modelId < 1 || typeof event.key !== 'string') return false;
  if (event.type === 'controls') return Array.isArray(event.controls) && event.controls.length <= DESKTOP_GESTURE_CONTROLS.length &&
    event.controls.every(control => DESKTOP_GESTURE_CONTROLS.includes(control)) &&
    Array.isArray(event.hitAreas) && event.hitAreas.length <= event.controls.length && event.hitAreas.every(area =>
      area && event.controls.includes(area.control) && finiteBetween(area.left, -480000, 480000) &&
      finiteBetween(area.top, -480000, 480000) && finiteBetween(area.width, 0, 20000) && finiteBetween(area.height, 0, 20000));
  if (event.type === 'activate') return DESKTOP_GESTURE_CONTROLS.includes(event.control) &&
    (event.buttonKey === undefined || ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.buttonKey));
  if (!Number.isSafeInteger(event.pointerId) || event.pointerId < 0) return false;
  if (event.type === 'cancel') return true;
  if (event.type === 'start') return DESKTOP_GESTURE_CONTROLS.includes(event.control) && typeof event.fromBody === 'boolean' &&
    (event.pointerType === undefined || event.pointerType === 'touch') &&
    finiteBetween(event.pointer?.x, -480000, 480000) && finiteBetween(event.pointer?.y, -480000, 480000) &&
    [event.pointer.shiftKey, event.pointer.altKey, event.pointer.ctrlKey].every(modifier => typeof modifier === 'boolean') &&
    finiteBetween(event.startWidth, 0, 60000) && finiteBetween(event.startHeight, 0, 60000);
  if (event.type !== 'finish' || typeof event.moved !== 'boolean') return false;
  const result = event.result;
  if (!event.moved) return result === undefined;
  if (!result || typeof result !== 'object') return false;
  if (result.kind === 'move') return finiteBetween(result.x, -2048, 2048) && finiteBetween(result.y, -2048, 2048) &&
    (result.dropIndex == null || Number.isSafeInteger(result.dropIndex) && result.dropIndex >= 0 && result.dropIndex < 1000);
  if (result.kind === 'resize') return typeof result.limited === 'boolean' &&
    (result.cssWidth === undefined || finiteBetween(result.cssWidth, 1, 2048)) &&
    (result.cssHeight === undefined || finiteBetween(result.cssHeight, 1, 4096));
  return (result.kind === 'radius' && finiteBetween(result.px, 0, 2048)) ||
    (result.kind === 'fontSize' && finiteBetween(result.px, 1, 512));
}
