'use client';
import { readApiJson } from '@/lib/slightnudge/api-response';

import { AppearanceControls } from './AppearanceControls';
import { ConstraintControls } from './ConstraintControls';
import { LeftToolDock, type LeftTool } from './LeftToolDock';
import { RightToolDock, type DockTool } from './RightToolDock';
import { StretchedRowHeightNotice } from './FramerControls';
import { TypographyPicker } from './TypographyPicker';
import {
  TYPOGRAPHY_FONT_OPTIONS,
  TEXT_STYLE_PRESETS,
  isValidFontFamilyUtility,
  googleFontsStylesheetUrlForUtility,
  formatFontFamilyLabel,
  type TextStylePreset,
} from '@/lib/slightnudge/typography-presets';
import {
  matchPropertyToken,
  extractHexFromColorToken,
  CURATED_COLOR_SWATCHES,
} from '@/lib/slightnudge/surface-presets';
import { extractStyleChangesFromClasses } from '@/lib/slightnudge/style-clipboard';
import { INSERTABLE_ELEMENT_PRESETS } from '@/lib/slightnudge/insert-presets';
import { sliderThumbStyles, minThumbSize, maxThumbSize } from '@/lib/slightnudge/slider-thumb';


import React, { useState, useEffect, useLayoutEffect, useCallback, useMemo, useRef, useSyncExternalStore } from 'react';
import { EditorSurface, type EditorMode } from './EditorSurface';
import { isEditorBillingDenial } from '@/lib/slightnudge/billing';
import { localAccountPath } from '@/lib/slightnudge/cli-callback';
import { EditorDraftControls, EditorDraftStatus, EditorHistoryControls, EditorViewportControls } from './EditorSessionControls';
import { useWindowDock } from '@/components/slightnudge/useWindowDock';
import { ChangeHistory } from '@/components/slightnudge/ChangeHistory';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import type { EditorView } from '@/lib/slightnudge/editor-route';
import { SourceProjectCanvas, getIframeArtboardOffset, type SourceCanvasHandle, type SourceSelection } from '@/components/slightnudge/SourceProjectCanvas';
import type { CanvasZoom } from './CanvasStage';
import { SourceLayers } from '@/components/slightnudge/SourceLayers';
import { LayoutControls } from '@/components/slightnudge/LayoutControls';
import { IconControls } from '@/components/slightnudge/IconControls';
import { ComponentProps } from '@/components/slightnudge/ComponentProps';
import { ActionControls } from '@/components/slightnudge/ActionControls';
import { ImageContent } from '@/components/slightnudge/ImageContent';
import { ImageFraming } from '@/components/slightnudge/ImageFraming';
import type { CanvasLayer, CanvasRenderPatch, CanvasTextEdit, CanvasTextRange, SerializedTransformFrame } from '@/lib/slightnudge/source-canvas-contract';
import { canPreviewDirectDefinition, SourceInspectionCache, sourceInspectionKey, type InspectionTarget } from '@/lib/slightnudge/source-inspection-cache';
import { captureResizePeers, createResizePreview, sharedResizeNotice, type HorizontalResizeLayout } from '@/lib/editor/geometry/resize-measurement';
import { sizePrefixes, type HeightResizeProperty, type ResizeEdge, type ResizePlan, type WidthResizeProperty } from '@/lib/editor/geometry/resize-plan';
import Image from 'next/image';
import reviewStyles from './editor-workspace.module.css';
import type { ChangeSetResult } from '@/lib/slightnudge/client';
import { interactionControls, interactionValue } from '@/lib/slightnudge/interaction-controls';
import type { ResponsiveScope } from '@/lib/slightnudge/tailwind-verifier';
import { INLINE_SPAN_STYLE_PROPERTIES, resolveResponsiveScopes, sourceClassesMatch } from '@/lib/slightnudge/source-canvas-contract';
import { readStudioRecovery, saveStudioRecovery, clearStudioRecovery, type StudioRecoveryRecord } from '@/lib/slightnudge/studio-recovery';
import { parseStudioDraft, serializeStudioDraft, type StudioDraft as DraftSnapshot } from '@/lib/slightnudge/studio-draft-storage';
import { EditorSectionBoundary } from '@/components/slightnudge/EditorSectionBoundary';
import { draftStatusLabel } from '@/lib/slightnudge/draft-status';
import { snapWidth, stepWidth, widthFromPointer } from '@/lib/slightnudge/direct-manipulation';
import { inspectTranslation, readTranslation, snappedMove, translatedClasses, type Translation } from '@/lib/slightnudge/translation';
import {
  Code2,
  SlidersHorizontal,
  Hand,
  Scan,
  Layers2,
  FileText,
  ArrowLeft,
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  Check,
  MousePointer2,
  RotateCcw,
  RotateCw,
  ArrowUpDown,
  Undo2,
  ArrowUp,
  ArrowDown,
  ArrowRight,
  MoreHorizontal,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Pencil,
  Columns2,
  LoaderCircle,
  CircleAlert,
  Trash2,
  Play,
  X,
  GripVertical,
  Move,
  Maximize2,
  Sparkles,
  Copy,
  ClipboardPaste,
  Palette,
  SquareDashed,
  Crop,
  WrapText,
  Lock,
  Unlock,
  FolderGit2,
} from 'lucide-react';
import {
  selectionStyleFor,
  computeSelectionChromeGeometry,
  roundedSelectionOutline,
  nativeSelectionOutline,
  resizePointOnOutline,
  resizePointOnQuad,
  resizeHandleOffsets,
  positionResizeHandles,
  buildCornerArcPath,
  buildCircleArcPath,
  parseBorderRadius,
  defaultRadiusGripInset,
  RADIUS_SCALE_STEPS,
  findNearestRadiusStep,
  exactRadiusStep,
  replaceScopedUtilityToken,
  type SelectionVariant,
  type SelectionChromeStyle,
  type SelectionChromeGeometry,
  type NamedRadiusStep,
} from '@/components/slightnudge/selection-style';
import { CORNER_RADIUS_ICON_PATHS, CORNER_RADIUS_ICON_STROKE, FONT_SIZE_ICON_PATHS, MOVE_ICON_PATHS, MOVE_TAB_FACE, type DesktopGestureControl, type DesktopGestureEvent, type DesktopGestureModel } from '@/lib/slightnudge/desktop-gesture-contract';
import {
  canvasDropIndex, solveCanvasFontSize, solveCanvasMove, solveCanvasRadius, solveCanvasResize,
} from '@/components/slightnudge/canvas-gesture';
import {
  findNearestFontSizeStep,
  exactFontSizeStep,
  type FontSizeStep,
} from '@/components/slightnudge/text-size-scrubber';
import {
  capabilitiesFor,
  hasVisibleBackgroundOrBorder,
  isCoreInspectableTag,
  isTextColorTarget,
  type CapabilityElementInfo,
  type ElementCapabilities,
} from '@/lib/editor/capabilities';
import {
  changeSetAPI,
  previewEditAPI,
  viewDraftAPI,
  applyEditAPI,
  checkApplyOutcomeAPI,
  discardEditAPI,
  undoEditAPI,
  checkUndoOutcomeAPI,
  inspectElementAPI,
  getClientSessionToken,
  inspectComponentPropsAPI,
  enqueueFileOperation,
  getFileQueueStatus,
  subscribeQueueState,
  cancelPendingFileOperations,
  waitForAllFileOperations,
  type InspectResult,
  type QueueNotification,
} from '@/lib/slightnudge/client';
import {
  IDENTITY_MATRIX,
  buildElementToScreenMatrix,
  canvasToScreenMatrix,
  matMultiply,
  roundValue,
  transformPoint,
  transformRectToQuad,
  vecAdd,
  type CanvasSpace,
  type ElementTransformFrame,
  type Matrix2D,
} from '@/lib/editor/geometry';
import {
  buildArtboardToContainerMatrix,
  buildQuadOutlinePath,
  buildResizeProbe,
  outsetQuad,
  createDirectSnapSession,
  extractElementTransformChain,
  findSourceElementInDocument,
  buildWhitespaceStyleChanges,
  hydrateSerializedTransformChain,
  isAffineNonTrivial,
  measureIntrinsicResizeBounds,
  resolveRenderedScale,
  moveDragMode,
  canvasReorderContext,
  transformGuideLineToContainer,
  transformQuadByOffset,
  type ContainerRect,
  type DirectSnapSession,
  type GuideLine,
  type HandleDirection,
  type SiblingRect,
} from '@/components/slightnudge/direct-manipulation-engine';

interface ElementMeta {
  instance?: string;
  revision?: string;
  translation?: Translation;
  id: string;
  name: string;
  tag: string;
  filePath: string;
  line: number;
  column: number;
  classes: string;
  text?: string;
  display: string;
  width: string;
  maxWidth?: string;
  height: string;
  overflow: 'visible' | 'hidden' | 'scroll' | 'auto';
  marginTop: string;
  marginBottom: string;
  marginLeft: string;
  marginRight: string;
  paddingTop: string;
  paddingBottom: string;
  paddingLeft: string;
  paddingRight: string;
  typeface: string;
  fontWeight: string;
  textColor: string;
  bgFill: string;
  borderRadius: string;
  borderStroke: string;
  position: string;
  previewStyle?: React.CSSProperties;
  stateStyles?: Record<string, React.CSSProperties>;
}

function selectionAcceptsTextColor(selection: SourceSelection | undefined, element: ElementMeta | undefined) {
  return isTextColorTarget({
    tag: selection?.tagName || element?.tag || 'div',
    classes: selection?.className ?? element?.classes,
    textContent: selection?.textContent ?? element?.text,
    textColorEditable: selection?.textColorEditable,
    hasNonTextChildren: selection?.hasNonTextChildren,
    hasInspectableButtonPart: selection?.hasInspectableButtonPart,
  });
}

const defaultElements: Record<string, ElementMeta> = {
  hero: {
    id: '',
    name: 'Hero Content Block',
    tag: 'div.hero-block',
    filePath: 'fixtures/1-plain-static.tsx',
    line: 8,
    column: 19,
    classes: 'sn-playground-content p-3',
    display: 'Block',
    width: 'Auto',
    height: 'Auto',
    overflow: 'visible',
    marginTop: '0',
    marginBottom: '0',
    marginLeft: 'Auto',
    marginRight: 'Auto',
    paddingTop: '12',
    paddingBottom: '12',
    paddingLeft: '12',
    paddingRight: '12',
    typeface: 'Inter',
    fontWeight: 'Regular',
    textColor: '17211f',
    bgFill: 'transparent',
    borderRadius: 'rounded-none',
    borderStroke: 'None',
    position: 'Relative',
  },
  text: {
    id: 'target',
    name: 'Headline Text',
    tag: 'h1.headline',
    filePath: 'fixtures/1-plain-static.tsx',
    line: 8,
    column: 361,
    classes: 'ml-2.5 mt-1 text-2xl',
    text: 'Make room for your best work.',
    display: 'Block',
    width: 'Auto',
    height: 'Auto',
    overflow: 'visible',
    marginTop: '1',
    marginBottom: '0',
    marginLeft: '2.5',
    marginRight: '0',
    paddingTop: '0',
    paddingBottom: '0',
    paddingLeft: '0',
    paddingRight: '0',
    typeface: 'Inter',
    fontWeight: 'Semi Bold',
    textColor: '0F172A',
    bgFill: 'transparent',
    borderRadius: 'rounded-none',
    borderStroke: 'None',
    position: 'Relative',
    maxWidth: 'max-w-2xl',
  },
  paragraph: {
    id: '',
    name: 'Subheading Paragraph',
    tag: 'p.subheading',
    filePath: 'fixtures/1-plain-static.tsx',
    line: 8,
    column: 138,
    classes: 'sn-playground-description text-xl max-w-sm',
    text: 'One thoughtful workspace for the people, projects, and plans that move your business forward.',
    display: 'Block',
    width: 'Auto',
    height: 'Auto',
    overflow: 'visible',
    marginTop: '0',
    marginBottom: '0',
    marginLeft: 'Auto',
    marginRight: 'Auto',
    paddingTop: '0',
    paddingBottom: '0',
    paddingLeft: '0',
    paddingRight: '0',
    typeface: 'Inter',
    fontWeight: 'Regular',
    textColor: '697571',
    bgFill: 'transparent',
    borderRadius: 'rounded-none',
    borderStroke: 'None',
    position: 'Relative',
    maxWidth: 'max-w-xl',
  },
  button: {
    id: '',
    name: 'Get started link',
    tag: 'a.cta-btn',
    filePath: 'fixtures/1-plain-static.tsx',
    line: 8,
    column: 512,
    classes: 'sn-playground-primary lg:text-lg',
    text: 'Get started →',
    display: 'Inline-Block',
    width: 'Auto',
    height: 'Auto',
    overflow: 'visible',
    marginTop: '7',
    marginBottom: '0',
    marginLeft: 'Auto',
    marginRight: 'Auto',
    paddingTop: '10',
    paddingBottom: '10',
    paddingLeft: '24',
    paddingRight: '24',
    typeface: 'Inter',
    fontWeight: 'Medium',
    textColor: 'FFFFFF',
    bgFill: 'slate-900',
    borderRadius: 'rounded-lg',
    borderStroke: 'None',
    position: 'Relative',
  },
  nav: {
    id: 'nav',
    name: 'Nav Menu',
    tag: 'nav.site-nav',
    filePath: 'fixtures/1-plain-static.tsx',
    line: 10,
    column: 7,
    classes: 'w-full px-8 py-6 flex items-center justify-between',
    display: 'Flex',
    width: 'Full',
    height: 'Auto',
    overflow: 'visible',
    marginTop: '0',
    marginBottom: '0',
    marginLeft: '0',
    marginRight: '0',
    paddingTop: '24',
    paddingBottom: '24',
    paddingLeft: '32',
    paddingRight: '32',
    typeface: 'Inter',
    fontWeight: 'Medium',
    textColor: '1E293B',
    bgFill: 'transparent',
    borderRadius: 'rounded-none',
    borderStroke: 'None',
    position: 'Relative',
  },
  waitlist: {
    id: 'waitlist',
    name: 'Social Proof Stack',
    tag: 'div.social-proof',
    filePath: 'fixtures/1-plain-static.tsx',
    line: 11,
    column: 7,
    classes: 'flex flex-col items-center space-y-2.5',
    text: 'Join a waitlist of 1200+ members!',
    display: 'Flex',
    width: 'Auto',
    height: 'Auto',
    overflow: 'visible',
    marginTop: '8',
    marginBottom: '0',
    marginLeft: 'Auto',
    marginRight: 'Auto',
    paddingTop: '0',
    paddingBottom: '0',
    paddingLeft: '0',
    paddingRight: '0',
    typeface: 'Inter',
    fontWeight: 'Regular',
    textColor: '64748B',
    bgFill: 'transparent',
    borderRadius: 'rounded-none',
    borderStroke: 'None',
    position: 'Relative',
  },
};

export interface StudioPageItem {
  id: string;
  title: string;
  route: string;
  file: string;
  type: 'app' | 'fixture';
  isAutoDetected?: boolean;
}

const defaultPages: StudioPageItem[] = [
  { id: 'home', title: 'Home', route: '/', file: 'app/page.tsx', type: 'app', isAutoDetected: true },
  { id: 'pricing', title: 'Pricing', route: '/pricing', file: 'app/pricing/page.tsx', type: 'app', isAutoDetected: true },
  { id: 'workspace', title: 'Workspace', route: '/workspace', file: 'app/workspace/page.tsx', type: 'app', isAutoDetected: true },
  { id: 'how-it-works', title: 'How It Works', route: '/how-it-works', file: 'app/how-it-works/page.tsx', type: 'app', isAutoDetected: true },
  { id: 'privacy', title: 'Privacy Policy', route: '/privacy', file: 'app/privacy/page.tsx', type: 'app', isAutoDetected: true },
  { id: 'terms', title: 'Terms of Service', route: '/terms', file: 'app/terms/page.tsx', type: 'app', isAutoDetected: true },
  { id: 'admin', title: 'Admin', route: '/admin', file: 'app/admin/page.tsx', type: 'app', isAutoDetected: true },
  { id: 'dashboard', title: 'Dashboard', route: '/dashboard', file: 'app/dashboard/page.tsx', type: 'app', isAutoDetected: true },
  { id: 'fixture-1', title: 'Product Overview', route: '/fixtures/1', file: 'fixtures/1-plain-static.tsx', type: 'fixture', isAutoDetected: true },
  { id: 'fixture-2', title: 'Feature Section', route: '/fixtures/2', file: 'fixtures/2-several-utilities.tsx', type: 'fixture', isAutoDetected: true },
  { id: 'fixture-3', title: 'Pricing Panel', route: '/fixtures/3', file: 'fixtures/3-conditional-cn.tsx', type: 'fixture', isAutoDetected: true },
  { id: 'fixture-4', title: 'Customer Cards', route: '/fixtures/4', file: 'fixtures/4-shared-component.tsx', type: 'fixture', isAutoDetected: true },
  { id: 'fixture-5', title: 'Responsive Layout', route: '/fixtures/5', file: 'fixtures/5-responsive-classes.tsx', type: 'fixture', isAutoDetected: true },
];

interface PendingEdit {
  ownerPath?: string;
  heads?: Record<string, PendingEdit>;
  groupTransactionId?: string;
  renderPatches?: CanvasRenderPatch[];
  sourceTargets?: { before: { line: number; column: number }; after: { line: number; column: number }; tag: string }[];
  draftBase?: Record<string, ElementMeta>;
  editId?: string;
  sourceSelection?: SourceSelection;
  sourceText?: boolean;
  layerKey: string;
  snapshot: { element: ElementMeta; order: string[] };
  id: string;
  summary: string;
  oldValue: string;
  newValue: string;
  oldClassName?: string;
  newClassName?: string;
  filePath: string;
  line: number;
}

type StudioDraft = DraftSnapshot<ElementMeta, PendingEdit>;
type DraftReplayResult = 'restored' | 'missing' | 'failed';
const missingDraftMessage = 'A draft revision is missing. Use Undo to restore an earlier revision, or discard the draft and reload.';
const draftStorageKey = 'slightnudge:studio:continuous-draft:v1';
function editPath(edit: PendingEdit) { return edit.ownerPath || edit.snapshot.element.filePath; }
function draftIds(edit: PendingEdit | null) { return Object.fromEntries(Object.entries(draftHeads(edit)).map(([file, head]) => [file, head.id])); }
function draftHeads(edit: PendingEdit | null): Record<string, PendingEdit> { return edit ? edit.heads || { [editPath(edit)]: edit } : {}; }
function draftPatches(edit: PendingEdit | null): CanvasRenderPatch[] { return Object.values(draftHeads(edit)).flatMap(head => head.renderPatches || []); }
type DesktopGestureFinish = Extract<DesktopGestureEvent, { type: 'finish' }>;
type CanvasPointerStart = Pick<React.PointerEvent<HTMLElement>,
  'button' | 'pointerType' | 'isPrimary' | 'pointerId' | 'clientX' | 'clientY' | 'shiftKey' | 'altKey' |
  'ctrlKey' | 'metaKey' | 'currentTarget' | 'preventDefault' | 'stopPropagation'> & {
    desktop?: { modelId: number; startWidth: number; startHeight: number };
  };

function gestureFeedbackTransform({ x, y }: { x: number; y: number }) {
  return `translate3d(clamp(8px, ${x + 14}px, calc(100vw - 100% - 8px)), clamp(8px, ${y + 14}px, calc(100dvh - 100% - 8px)), 0)`;
}

function paintResizeFeedback(tag: HTMLElement | null, width: number, height: number, limited: boolean, transform: string) {
  if (!tag) return;
  const dimensions = `W: ${Math.round(width)}px × H: ${Math.round(height)}px`;
  const label = limited ? `${dimensions} · Layout limit` : dimensions;
  if (tag.textContent !== label) tag.textContent = label;
  tag.style.transform = transform;
  tag.style.display = 'block';
}

function undoRenderPatch(patch: CanvasRenderPatch): CanvasRenderPatch {
  return { ...patch, after: patch.before, icon: patch.icon ? { before: patch.icon.after, after: patch.icon.before, beforeClassName: patch.icon.afterClassName, afterClassName: patch.icon.beforeClassName } : undefined,
    attributes: patch.beforeAttributes, className: patch.beforeClassName, text: patch.beforeText, orderAfter: patch.beforeOrder, computed: undefined, sliderThumb: undefined,
    inlineLayout: patch.inlineLayout && Object.fromEntries(Object.entries(patch.inlineLayout).map(([property, value]) => [property, { before: value.after, after: value.before }])),
    textSegments: patch.beforeTextSegments, beforeTextSegments: patch.textSegments,
    itemText: patch.itemText && { ...patch.itemText, before: patch.itemText.after, after: patch.itemText.before } };
}
function composeDraft(previous: PendingEdit | null, file: string, next: PendingEdit | null): PendingEdit | null {
  const heads = { ...draftHeads(previous) }; if (next) heads[file] = next; else delete heads[file];
  const latest = next || Object.values(heads).at(-1); return latest ? { ...latest, heads, renderPatches: Object.values(heads).flatMap(head => head.renderPatches || []) } : null;
}
function rebaseDraftElements(elements: Record<string, ElementMeta>, edit: PendingEdit) {
  return Object.fromEntries(Object.entries(elements).map(([key, element]) => {
    const head = draftHeads(edit)[element.filePath];
    const mapping = head?.sourceTargets?.find(target => target.before.line === element.line && target.before.column === element.column && target.tag === element.tag.split('.')[0]);
    return [key, mapping ? { ...element, line: mapping.after.line, column: mapping.after.column } : element];
  }));
}

interface StudioRecoveryView {
  edit: PendingEdit;
  elements: Record<string, ElementMeta>;
  order: string[];
  accepted: PendingEdit[];
  breakpoint: 'desktop' | 'tablet' | 'mobile';
  activeBreakpoint: string;
  activeVariant: string;
  viewportWidth?: number | null;
}

function isRecoveryElement(value: unknown): value is ElementMeta {
  if (!value || typeof value !== 'object') return false;
  const element = value as ElementMeta;
  return ['filePath', 'classes', 'tag', 'name', 'id'].every(key => typeof element[key as keyof ElementMeta] === 'string') &&
    Number.isSafeInteger(element.line) && element.line > 0 && Number.isSafeInteger(element.column) && element.column > 0 &&
    (element.text === undefined || typeof element.text === 'string');
}

function sourceKey(selection: SourceSelection) { return selection.key || (selection.elementId ? `${selection.path}#${selection.elementId}` : `${selection.path}:${selection.line}:${selection.column}:${selection.tagName}`); }
function canPreviewViteLayout(selection?: SourceSelection | null, resizing = false) {
  return selection?.sourceSizeEditable === true && selection.canMeasureResize === true
    && (selection.sourceNative === true || resizing && selection.sourceMappedLink === true)
    && Boolean(selection.instance) && selection.itemIndex === undefined && !selection.projected;
}

function hasAnotherSourceInstance(target: InspectionTarget, layers: readonly CanvasLayer[]) {
  return Boolean(target.instance && layers.some(layer =>
    layer.path === target.path && layer.line === target.line && layer.column === target.column &&
    layer.revision === target.revision && layer.instance && layer.instance !== target.instance));
}

function CanvasControlIcon({ paths, size = 12, strokeWidth = CORNER_RADIUS_ICON_STROKE, className }: {
  paths: readonly string[]; size?: number; strokeWidth?: number; className?: string;
}) {
  return <svg viewBox="0 0 24 24" width={size} height={size} className={className} fill="none" stroke="currentColor"
    strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {paths.map(path => <path d={path} key={path} />)}
  </svg>;
}

type InlineListTextTarget = { itemIndex: number; itemVariant: number; expectedText: string };

function editableListValue(selection?: SourceSelection | null, inspection?: InspectResult) {
  const item = inspection?.listData;
  if (!item || !selection?.instance || (item.jsxLabel && !selection.itemLabel) ||
      selection.itemIndex === undefined || selection.itemVariant === undefined) return;
  const { textContent, itemIndex, itemVariant } = selection;
  if (!textContent.startsWith(item.prefix) || !textContent.endsWith(item.suffix)) return;
  const value = textContent.slice(item.prefix.length, textContent.length - item.suffix.length);
  if (value) return { item, textContent, itemIndex, itemVariant, value };
}

function reorderDragInstruction(order: { isGrid: boolean; isFlexRow: boolean }) {
  if (order.isGrid) return 'Drag onto a neighboring item to reorder.';
  if (order.isFlexRow) return 'Drag left or right past a sibling to reorder.';
  return 'Drag up or down past a sibling to reorder.';
}

function clipsDescendants(overflow?: string) {
  return /^(?:hidden|clip)(?:\s+(?:hidden|clip))?$/.test(overflow || '');
}

function overlapsRoundedClip(child: CanvasLayer['rect'], frame: CanvasLayer) {
  const { rect, computed } = frame;
  const leftBorder = parseFloat(computed.borderLeftWidth) || 0;
  const rightBorder = parseFloat(computed.borderRightWidth) || 0;
  const topBorder = parseFloat(computed.borderTopWidth) || 0;
  const bottomBorder = parseFloat(computed.borderBottomWidth) || 0;
  const left = rect.left + leftBorder, right = rect.left + rect.width - rightBorder;
  const top = rect.top + topBorder, bottom = rect.top + rect.height - bottomBorder;
  const childRight = child.left + child.width, childBottom = child.top + child.height;
  if (left >= right || top >= bottom || child.width <= 0 || child.height <= 0 ||
    child.left >= right || childRight <= left || child.top >= bottom || childBottom <= top) return false;

  const radii = parseBorderRadius({
    topLeft: computed.borderTopLeftRadius, topRight: computed.borderTopRightRadius,
    bottomRight: computed.borderBottomRightRadius, bottomLeft: computed.borderBottomLeftRadius,
  }, rect.width, rect.height);
  const fromLeft = Math.max(0, child.left - left), fromRight = Math.max(0, right - childRight);
  const fromTop = Math.max(0, child.top - top), fromBottom = Math.max(0, bottom - childBottom);
  // At the padding edge, the child's nearest point to a corner is clipped
  // when it falls inside the corner's square but outside its rounded curve.
  const intersectsCorner = (radius: number, x: number, y: number, borderX: number, borderY: number) => {
    const rx = radius - borderX, ry = radius - borderY;
    return x < rx && y < ry && Math.hypot((rx - x) / rx, (ry - y) / ry) > 1;
  };
  return intersectsCorner(radii.tl, fromLeft, fromTop, leftBorder, topBorder) ||
    intersectsCorner(radii.tr, fromRight, fromTop, rightBorder, topBorder) ||
    intersectsCorner(radii.br, fromRight, fromBottom, rightBorder, bottomBorder) ||
    intersectsCorner(radii.bl, fromLeft, fromBottom, leftBorder, bottomBorder);
}

function toolbarRadiusMetrics(selection: SourceSelection) {
  const { computed, rect } = selection;
  const width = Number.parseFloat(computed.width) || rect.width;
  const height = Number.parseFloat(computed.height) || rect.height;
  const maxRadius = Math.min(2048, Math.floor(Math.min(width, height) / 2));
  const { tl, tr, br, bl } = parseBorderRadius(computed.borderRadius, width, height);
  return { width, height, maxRadius, radius: Math.min(maxRadius, Math.round(Math.max(tl, tr, br, bl))) };
}

function elementFromSource(selection: SourceSelection): ElementMeta {
  const c = selection.computed;
  const baseTokens = selection.className
    .split(/\s+/)
    .map(token => token.replace(/^!|!$/g, ''))
    .filter(token => Boolean(token) && !token.includes(':'));
  const bgColorToken = baseTokens.find(token =>
    /^bg-(?:(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-(?:50|100|200|300|400|500|600|700|800|900|950)|transparent|white|black|current|inherit)$|^bg-\[(?:#|rgb|hsl|oklch)/i.test(token)
  );
  const padUnit = baseTokens.find(token => /^p-(\d+)$/.test(token))?.slice(2);
  return {
    ...defaultElements.hero, id: selection.elementId || '', name: selection.name || selection.textContent.trim().slice(0, 60) || selection.tagName,
    instance: selection.instance, revision: selection.revision, tag: selection.tagName, filePath: selection.path, line: selection.line, column: selection.column, classes: selection.className, text: selection.textContent,
    display: c.display || '', width: baseTokens.find(token => /^w-/.test(token)) || '', maxWidth: baseTokens.find(token => /^max-w-/.test(token)) || '', height: c.height || '',
    fontWeight: c.fontWeight || '', typeface: c.fontFamily || '', textColor: c.color || '', bgFill: bgColorToken ? bgColorToken.slice(3) : c.backgroundColor || '',
    paddingTop: padUnit || c.paddingTop || '', paddingRight: padUnit || c.paddingRight || '', paddingBottom: padUnit || c.paddingBottom || '', paddingLeft: padUnit || c.paddingLeft || '',
    marginTop: c.marginTop || '', marginRight: c.marginRight || '', marginBottom: c.marginBottom || '', marginLeft: c.marginLeft || '',
    borderRadius: baseTokens.find(token => /^rounded(?:-|$)/.test(token)) || '',
    previewStyle: { fontSize: c.fontSize, fontWeight: c.fontWeight, fontFamily: c.fontFamily, fontStyle: c.fontStyle, textAlign: c.textAlign as React.CSSProperties['textAlign'], lineHeight: c.lineHeight, letterSpacing: c.letterSpacing, color: c.color, backgroundColor: c.backgroundColor, borderRadius: c.borderRadius },
  };
}

function isRecoveryEdit(value: unknown): value is PendingEdit {
  if (!value || typeof value !== 'object') return false;
  const edit = value as PendingEdit;
  return ['id', 'filePath', 'summary', 'oldValue', 'newValue', 'layerKey'].every(key => typeof edit[key as keyof PendingEdit] === 'string') &&
    Boolean(edit.id && edit.filePath && edit.snapshot) && isRecoveryElement(edit.snapshot.element) &&
    (edit.ownerPath === undefined || typeof edit.ownerPath === 'string' && edit.ownerPath.length > 0 && edit.ownerPath.length <= 1000 && !edit.ownerPath.startsWith('/') && !/^[a-z]:/i.test(edit.ownerPath) && !edit.ownerPath.split('/').includes('..')) &&
    (!edit.groupTransactionId || /^[0-9a-f-]{36}$/i.test(edit.groupTransactionId)) &&
    (!edit.heads || Object.keys(edit.heads).length <= 16 && Object.entries(edit.heads).every(([file, head]) => !head.heads && isRecoveryEdit(head) && editPath(head) === file)) &&
    Array.isArray(edit.snapshot.order) && edit.snapshot.order.every(key => typeof key === 'string') &&
    (!edit.sourceSelection || (typeof edit.sourceSelection.path === 'string' && typeof edit.sourceSelection.className === 'string'));
}

function isStudioDraft(value: unknown): value is StudioDraft {
  if (!value || typeof value !== 'object') return false;
  const draft = value as StudioDraft;
  return draft.version === 1 && Array.isArray(draft.frames) && draft.frames.length > 0 && draft.frames.length <= 51 && Number.isInteger(draft.cursor) && draft.cursor >= 0 && draft.cursor < draft.frames.length && draft.frames.every(frame => frame && frame.elements && Object.keys(frame.elements).length <= 500 && Object.values(frame.elements).every(isRecoveryElement) && Array.isArray(frame.order) && frame.order.every(key => typeof key === 'string') && (!frame.edit || isRecoveryEdit(frame.edit)));
}

function isRecoveryView(value: unknown, record: StudioRecoveryRecord): value is StudioRecoveryView {
  if (!value || typeof value !== 'object') return false;
  const view = value as StudioRecoveryView;
  return isRecoveryEdit(view.edit) && view.edit.id === record.previewId && view.edit.filePath === record.filePath &&
    (!record.repositoryId || editPath(view.edit) === record.sourcePath) &&
    Boolean(view.elements && typeof view.elements === 'object' && !Array.isArray(view.elements)) && Object.keys(view.elements).length <= 500 &&
    Boolean(view.elements[view.edit.layerKey]) &&
    Object.entries(view.elements).every(([key, element]) => !['__proto__', 'constructor', 'prototype'].includes(key) && isRecoveryElement(element)) &&
    Array.isArray(view.order) && view.order.length <= 20 && view.order.every(key => typeof key === 'string') &&
    Array.isArray(view.accepted) && view.accepted.length <= 20 && view.accepted.every(isRecoveryEdit) &&
    ['desktop', 'tablet', 'mobile'].includes(view.breakpoint) && typeof view.activeBreakpoint === 'string' && typeof view.activeVariant === 'string';
}

const styleOptions = {
  fontSize: ['text-xs', 'text-sm', 'text-base', 'text-lg', 'text-xl', 'text-2xl', 'text-3xl', 'text-4xl', 'text-5xl', 'text-6xl', 'text-7xl', 'text-8xl', 'text-9xl'],
  fontWeight: ['font-thin', 'font-extralight', 'font-light', 'font-normal', 'font-medium', 'font-semibold', 'font-bold', 'font-extrabold', 'font-black'],
  fontFamily: ['font-sans', 'font-serif', 'font-mono'],
  lineHeight: ['leading-none', 'leading-tight', 'leading-snug', 'leading-normal', 'leading-relaxed', 'leading-loose'],
  letterSpacing: ['tracking-tighter', 'tracking-tight', 'tracking-normal', 'tracking-wide', 'tracking-wider', 'tracking-widest'],
  textTransform: ['normal-case', 'capitalize', 'uppercase', 'lowercase'],
  display: ['block', 'inline-block', 'flex', 'inline-flex', 'grid', 'hidden'],
  flexDirection: ['flex-row', 'flex-col'],
  alignItems: ['items-start', 'items-center', 'items-end', 'items-stretch'],
  justifyContent: ['justify-start', 'justify-center', 'justify-between', 'justify-end'],
  width: ['w-auto', 'w-full', 'w-1/2', 'w-1/3', 'w-2/3', 'w-1/4', 'w-3/4'],
  maxWidth: ['max-w-none', 'max-w-sm', 'max-w-md', 'max-w-lg', 'max-w-xl', 'max-w-2xl', 'max-w-3xl', 'max-w-4xl', 'max-w-5xl', 'max-w-6xl', 'max-w-7xl'],
  gap: ['gap-0', 'gap-1', 'gap-2', 'gap-3', 'gap-4', 'gap-6', 'gap-8', 'gap-12'],
  borderRadius: ['rounded-none', 'rounded-sm', 'rounded', 'rounded-md', 'rounded-lg', 'rounded-xl', 'rounded-2xl', 'rounded-3xl', 'rounded-full'],
  textColor: ['text-[#17211f]', 'text-[#697571]', 'text-[#176b55]', 'text-[#b43e35]', 'text-[#ffffff]'],
  backgroundColor: ['bg-[#ffffff]', 'bg-[#f1f3f1]', 'bg-[#176b55]', 'bg-[#17211f]'],
  padding: ['p-0', 'p-1', 'p-2', 'p-3', 'p-4', 'p-6', 'p-8', 'p-12'],
} as const;

const windowZoomPresets = [0.5, 0.75, 1, 1.25, 1.5, 2];
const touchPointerQuery = '(any-pointer: coarse)';

function subscribeToTouchPointer(notify: () => void) {
  const media = window.matchMedia(touchPointerQuery);
  media.addEventListener('change', notify);
  return () => media.removeEventListener('change', notify);
}

const hasTouchPointer = () => window.matchMedia(touchPointerQuery).matches;
const noTouchPointer = () => false;

/** One editing session implementation; mode controls the workspace presentation. */
export function EditorWorkspace({ mode, unified = false, view = 'full', projectId, initialPanel = null }: { mode: EditorMode; unified?: boolean; view?: EditorView; projectId?: string; initialPanel?: 'layers' | 'inspector' | null }) {
  const touchControls = useSyncExternalStore(subscribeToTouchPointer, hasTouchPointer, noTouchPointer);
  const windowMode = unified || mode === 'window';
  const sourceWindowMode = unified ? view === 'full' : windowMode;
  const router = useRouter();
  const changeView = (next: EditorView) => { const url = new URL(location.href); url.searchParams.set('view', next); router.replace(url.pathname + url.search, { scroll: false }); };
  const routeParams = useParams<{ repoId?: string }>();
  const repositoryId = projectId ?? routeParams?.repoId;
  const usesDrafts = true;
  const projectDraftStorageKey = repositoryId ? `${draftStorageKey}:${repositoryId}` : draftStorageKey;
  const [windowPanel, setWindowPanel] = useState<'layers' | 'inspector' | null>(initialPanel);
  const [leftDockTool, setLeftDockTool] = useState<LeftTool>(initialPanel === 'layers' ? 'layers' : null);
  const [leftDockVisible, setLeftDockVisible] = useState<boolean>(true);
  const [rightDockTool, setRightDockTool] = useState<DockTool>(initialPanel === 'inspector' ? 'layout' : null);
  const [rightDockVisible, setRightDockVisible] = useState<boolean>(true);
  const [browseMode, setBrowseMode] = useState(false);
  const [canvasZoom, setCanvasZoom] = useState<CanvasZoom>(sourceWindowMode ? 1 : unified ? 'fit' : 'fit-page');
  const [canvasScale, setCanvasScale] = useState(1);
  const [canvasViewportHeight, setCanvasViewportHeight] = useState(720);
  const visibleCanvasZoom = sourceWindowMode && typeof canvasZoom !== 'number' ? 1 : canvasZoom;
  useEffect(() => { if (unified) setCanvasZoom(view === 'fit' ? 'fit' : 1); }, [unified, view]);
  const [freeMove, setFreeMove] = useState(false);
  const freeMoveTap = useRef<{ id: number; x: number; y: number; activated: boolean } | null>(null);
  const [selectedTextOverflows, setSelectedTextOverflows] = useState(false);
  const [outlineDrag, setOutlineDrag] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      try {
        return localStorage.getItem('slightnudge:outline-drag') === '1';
      } catch { }
    }
    return false;
  });
  useEffect(() => {
    try {
      localStorage.setItem('slightnudge:outline-drag', outlineDrag ? '1' : '0');
    } catch { }
  }, [outlineDrag]);
  const [canvasReset, setCanvasReset] = useState(0);
  const [canvasPan, setCanvasPan] = useState(false);
  const [inspectorWidth, setInspectorWidth] = useState(288);
  const [inspectorCollapsed, setInspectorCollapsed] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [layoutReady, setLayoutReady] = useState(false);
  const workspaceMenuRef = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const dismiss = (event: PointerEvent) => {
      const menu = workspaceMenuRef.current;
      if (menu?.open && event.target instanceof Node && !menu.contains(event.target)) menu.open = false;
    };
    const escape = (event: KeyboardEvent) => {
      const menu = workspaceMenuRef.current;
      if (event.key === 'Escape' && menu?.open) { event.preventDefault(); event.stopPropagation(); menu.open = false; menu.querySelector('summary')?.focus(); }
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', dismiss); document.removeEventListener('keydown', escape); };
  }, []);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('slightnudge:workspace-layout') || 'null');
      if (saved && Number.isFinite(saved.width)) setInspectorWidth(Math.min(360, Math.max(272, saved.width)));
      if (saved?.collapsed === true) setInspectorCollapsed(true);
    } catch { /* Layout preferences are optional. */ }
    setLayoutReady(true);
  }, []);
  useEffect(() => {
    if (layoutReady) try { localStorage.setItem('slightnudge:workspace-layout', JSON.stringify({ width: inspectorWidth, collapsed: inspectorCollapsed })); } catch { /* Editing works without storage. */ }
  }, [layoutReady, inspectorWidth, inspectorCollapsed]);
  const inspectorResize = useRef<{ x: number; width: number } | null>(null);
  const resizeInspector = (clientX: number) => {
    const gesture = inspectorResize.current;
    if (gesture) setInspectorWidth(Math.max(272, Math.min(360, gesture.width + gesture.x - clientX)));
  };
  const sourceCanvas = useRef<SourceCanvasHandle>(null);
  const sourceSelection = useRef<SourceSelection | null>(null);
  const sourceSelections = useRef<Record<string, SourceSelection>>({});
  const [sourceLayers, setSourceLayers] = useState<CanvasLayer[]>([]);
  const sourceLayersRef = useRef<CanvasLayer[]>([]);
  sourceLayersRef.current = sourceLayers;
  const [sourceReady, setSourceReady] = useState(false);
  const sourceReadyRef = useRef(false);
  const currentBridgeDocRef = useRef<string | undefined>(undefined);
  const syncedBridgeStateRef = useRef<{ documentId: string | undefined; draftSignature: string } | null>(null);
  const getDraftSignature = (edit: PendingEdit | null) =>
    Object.entries(draftHeads(edit)).map(([file, head]) => `${file}:${head.id}`).sort().join('|');
  const [viteSourceProject, setViteSourceProject] = useState(false);
  const [destinationMode, setDestinationMode] = useState(false);
  const destinationSource = useRef<string | null>(null);
  const cancelDestination = () => { destinationSource.current = null; setDestinationMode(false); };
  const needsDraftReplay = useRef(false);

  // Selection State: Default to null (shows Image 2 empty state when nothing is selected)
  const [selectedLayer, setSelectedLayerState] = useState<string | null>(null);
  const [selectedLayers, setSelectedLayers] = useState<string[]>([]);
  const selectedLayersRef = useRef<string[]>([]);
  selectedLayersRef.current = selectedLayers;
  const [copiedStyles, setCopiedStyles] = useState<{ classes: string; label: string } | null>(null);
  const handleCopyStylesRef = useRef<() => void>(() => { });
  const handlePasteStylesRef = useRef<() => Promise<void>>(async () => { });
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; key: string | null } | null>(null);
  const contextMenuRef = useRef<{ x: number; y: number; key: string | null } | null>(null);
  contextMenuRef.current = contextMenu;
  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setContextMenu(null);
      }
    };
    window.addEventListener('pointerdown', close);
    window.addEventListener('scroll', close, true);
    window.addEventListener('blur', close);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('blur', close);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [contextMenu]);
  const [definitionStyleKey, setDefinitionStyleKey] = useState<string | null>(null);
  const [inspectionCache] = useState(() => new SourceInspectionCache());
  const [sourceInspection, setSourceInspection] = useState<{ key: string; result: Awaited<ReturnType<typeof inspectElementAPI>> } | null>(null);
  const [inspectionEpoch, setInspectionEpoch] = useState(0);
  const [refusedDefinitionKey, setRefusedDefinitionKey] = useState<string>();
  const warmedLayoutFilesRef = useRef(new Set<string>());
  const cssTargetPathsRef = useRef<Record<string, string>>({});
  useEffect(() => { setDefinitionStyleKey(null); }, [selectedLayer]);
  const reviewRef = useRef<PendingEdit | null>(null);
  const operationRef = useRef(true);
  const recoveryRecordRef = useRef<StudioRecoveryRecord | null>(null);
  const [recoveryBooting, setRecoveryBooting] = useState(true);
  const [restoredOperation, setRestoredOperation] = useState<StudioRecoveryRecord | null>(null);
  const [recoveryError, setRecoveryError] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [recoveryChecking, setRecoveryChecking] = useState(false);
  const recoverySequenceRef = useRef(0);
  const [uncertainApplyId, setUncertainApplyId] = useState<string | null>(null);
  const [sourceConflict, setSourceConflict] = useState<string | null>(null);
  const [draftUnavailable, setDraftUnavailable] = useState(false);
  const activeCapabilitiesRef = useRef<ElementCapabilities | null>(null);
  const undoRecoveryRef = useRef<PendingEdit | null>(null);
  const [uncertainUndoId, setUncertainUndoId] = useState<string | null>(null);
  const [moveOpen, setMoveOpen] = useState(false);
  const moveControlRef = useRef<HTMLDivElement>(null);
  const appliedSnapshots = useRef<PendingEdit[]>([]);
  const inlineSessionRef = useRef<string | null>(null);
  const inlineOriginalTextRef = useRef('');
  const inlinePropRef = useRef<{ key: string; property: string; owner?: import('@/lib/slightnudge/component-ownership').ComponentOwner; definition?: { filePath: string; line: number; column: number; instance?: string } } | null>(null);
  const inlineListTarget = useRef<InlineListTextTarget | null>(null);
  const inlineCommittingRef = useRef(false);
  const textInspectionCache = useRef<Partial<Record<string, Promise<{ safe: boolean; prop?: { key: string; property: string; owner?: import('@/lib/slightnudge/component-ownership').ComponentOwner; definition?: { filePath: string; line: number; column: number; instance?: string } }; error?: string }>>>>({});
  const activeInlineInspection = useRef<Promise<{ safe: boolean; prop?: { key: string; property: string; owner?: import('@/lib/slightnudge/component-ownership').ComponentOwner; definition?: { filePath: string; line: number; column: number; instance?: string } }; error?: string }> | null>(null);
  const deferredInlineCommit = useRef<{ key: string; text: string; textSegments?: CanvasTextEdit } | null>(null);
  const queuedSelectionRef = useRef<string | null | undefined>(undefined);
  const queuedNudgeRef = useRef<{ dir: 'up' | 'down' | 'left' | 'right'; step: number } | null>(null);
  const reviewNotice = repositoryId ? 'Apply or discard the current preview before making another change. Source has not been changed.' : 'Finishing the current edit…';
  const setSelectedLayer = (key: string | null) => {
    if (directDragRef.current) {
      const kind = directDragRef.current.type;
      showToast(
        kind === 'move'
          ? 'Release the Move handle or press Escape to cancel.'
          : kind === 'resize'
            ? 'Release the width handle or press Escape to cancel resizing.'
            : 'Finish the current drag or press Escape to cancel.'
      );
      return;
    }
    if (inlineSessionRef.current && inlineSessionRef.current !== key) {
      const inlineKey = inlineSessionRef.current;
      const inlineSelection = sourceSelections.current[inlineKey];
      if (!sourceCanvas.current || !inlineSelection) {
        inlineSessionRef.current = null;
        setIsInlineEditing(false);
      } else {
        queuedSelectionRef.current = key;
        void sourceCanvas.current.command('finish-text', inlineSelection).then(() => {
          inlineSessionRef.current = null;
          setIsInlineEditing(false);
          if (!operationRef.current && queuedSelectionRef.current !== undefined) {
            const next = queuedSelectionRef.current;
            queuedSelectionRef.current = undefined;
            setSelectedLayer(next);
          }
        }).catch(() => {
          queuedSelectionRef.current = undefined;
          showToast('Finish editing text before switching selection.');
        });
        return;
      }
    }
    if (operationRef.current && usesDrafts) { queuedSelectionRef.current = key; return; }
    if (operationRef.current || blocksReview() || undoRecoveryRef.current) { showToast(undoRecoveryRef.current ? 'Check Undo status before making another change.' : reviewNotice); return; }
    if (!key) {
      setInlineTextRange(null);
      setSelectedLayerState(null);
      setSelectedLayers([]);
      setContextMenu(null);
      sourceSelection.current = null;
      void sourceCanvas.current?.command('select', null).catch(() => { });
      return;
    }
    let target = sourceSelections.current[key];
    if (!target) {
      const found = sourceLayers.find(l => l.key === key);
      if (found) {
        sourceSelections.current[key] = found;
        target = found;
      }
    }
    setSelectedLayers([key]);
    setSelectedLayerState(key);
    setContextMenu(null);
    if (target) {
      sourceSelection.current = target;
      setElements(prev => ({ ...prev, [key]: elementFromSource(target) }));
      void sourceCanvas.current?.command('select', target).catch(() => { });
    }
  };
  const inspectorActive = true;
  const [showFontPicker, setShowFontPicker] = useState(false);
  useEffect(() => {
    setMoveOpen(false);
    setShowFontPicker(false);
    pendingOverlayResetKeyRef.current = null;
    if (guideVRef.current) guideVRef.current.style.display = 'none';
    if (guideHRef.current) guideHRef.current.style.display = 'none';
    if (cursorTagRef.current) cursorTagRef.current.style.display = 'none';
  }, [selectedLayer]);
  useEffect(() => {
    if (!moveOpen) return;
    const outside = (event: PointerEvent) => { if (!moveControlRef.current?.contains(event.target as Node)) setMoveOpen(false); };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault(); event.stopPropagation(); setMoveOpen(false);
      moveControlRef.current?.querySelector<HTMLButtonElement>('button')?.focus();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape, true);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape, true); };
  }, [moveOpen]);
  useLayoutEffect(() => {
    if (!moveOpen) return;
    const control = moveControlRef.current;
    const menu = control?.querySelector<HTMLElement>('#selection-move-controls');
    const canvas = control?.closest('[data-canvas-stage], [data-editor-canvas]');
    if (!control || !menu || !canvas) return;
    const place = () => {
      const grip = control.getBoundingClientRect();
      const clip = canvas.getBoundingClientRect();
      const width = menu.offsetWidth, height = menu.offsetHeight;
      const left = Math.max(8, clip.left + 8);
      const right = Math.min(innerWidth, clip.right) - 8;
      const top = Math.max(8, clip.top + 8);
      const bottom = Math.min(innerHeight, clip.bottom) - 8;
      const centered = grip.left + (grip.width - width) / 2;
      const above = grip.top - height - 8;
      const below = grip.bottom + 8;
      const aboveGrip = control.closest('[data-move-placement]')?.getAttribute('data-move-placement') === 'above';
      const preferred = above >= top && (aboveGrip || below + height > bottom) ? above : below;
      const y = Math.max(top, Math.min(bottom - height, preferred));
      const x = Math.max(left, Math.min(right - width, centered));
      menu.style.setProperty('--move-menu-offset', `${(x - centered) / canvasScale}px`);
      menu.style.top = `${(y - grip.top) / canvasScale}px`;
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(menu);
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    window.addEventListener('slightnudge:selection-synced', place);
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
      window.removeEventListener('slightnudge:selection-synced', place);
    };
  }, [moveOpen, canvasScale]);
  const [sidebarTab, setSidebarTab] = useState<'layers' | 'pages'>('layers');
  const [pages, setPages] = useState<StudioPageItem[]>(defaultPages);
  const [selectedPage, setSelectedPage] = useState<StudioPageItem>(defaultPages.find(page => page.id === 'fixture-1')!);
  const [breakpoint, setBreakpoint] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [activeBreakpoint, setActiveBreakpoint] = useState<string>('');
  const [viewportWidth, setViewportWidth] = useState<number | null>(null);
  const [actualViewportWidth, setActualViewportWidth] = useState(0);
  const viewportChanging = viewportWidth !== null && actualViewportWidth > 0 && viewportWidth !== actualViewportWidth;
  const [initialMediaFontSize, setInitialMediaFontSize] = useState(16);
  const [responsiveScopes, setResponsiveScopes] = useState<ResponsiveScope[]>([]);
  const [scopeLoading, setScopeLoading] = useState(true);
  const [scopeError, setScopeError] = useState('');
  const [tailwindVerified, setTailwindVerified] = useState<boolean | null>(null);
  const resolvedResponsiveScopes = resolveResponsiveScopes(responsiveScopes, initialMediaFontSize);
  const [responsivePreferencesReady, setResponsivePreferencesReady] = useState(false);
  const hasResponsivePreferences = useRef(false);
  const responsivePreferenceKey = `slightnudge:responsive:${repositoryId || 'local'}${repositoryId && !windowMode ? ':setup' : ''}`;
  useEffect(() => {
    hasResponsivePreferences.current = false;
    try {
      const saved = JSON.parse(localStorage.getItem(responsivePreferenceKey) || 'null');
      if (saved && (saved.width === null || Number.isInteger(saved.width) && saved.width >= 240 && saved.width <= 3840) && typeof saved.scope === 'string' && (!saved.scope || /^[a-z0-9][a-z0-9-]{0,31}$/i.test(saved.scope))) { hasResponsivePreferences.current = true; setViewportWidth(saved.width); setActiveBreakpoint(usesDrafts ? saved.scope : ''); }
    } catch { /* A malformed preference does not affect source or drafts. */ }
    setResponsivePreferencesReady(true);
  }, [responsivePreferenceKey]);
  useEffect(() => { if (responsivePreferencesReady) try { localStorage.setItem(responsivePreferenceKey, JSON.stringify({ width: viewportWidth, scope: activeBreakpoint })); } catch { /* Preview preferences are optional. */ } }, [viewportWidth, activeBreakpoint, responsivePreferencesReady, responsivePreferenceKey]);
  const [activeVariant, setActiveVariant] = useState<string>(''); // '', 'hover', 'focus-visible'
  const [showInteractions, setShowInteractions] = useState(false);

  const [activeTab, setActiveTab] = useState<'design' | 'settings'>('design');

  // Accordion Sections State matching Image 2 (Layout, Size, Spacing, Text, Background, Borders, Position)
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    layout: true,
    size: true,
    spacing: true,
    text: true,
    background: false,
    borders: false,
    position: false,
  });

  const toggleSection = (sec: string) => {
    setOpenSections((prev) => ({ ...prev, [sec]: !prev[sec] }));
  };

  // Elements State
  const [elements, setElements] = useState<Record<string, ElementMeta>>(defaultElements);
  const activeElement = (selectedLayer && elements[selectedLayer]) ? elements[selectedLayer] : elements.hero;
  const [editingItem, setEditingItem] = useState<{ key: string; range?: CanvasTextRange } | null>(null);
  const inlineRequestRef = useRef(0);
  const editingDefinitionStyles = Boolean(selectedLayer && definitionStyleKey === selectedLayer);
  const selectedSource = selectedLayer ? sourceSelections.current[selectedLayer] : undefined;
  const selectedInspectionKey = sourceInspectionKey(repositoryId, selectedSource);
  useEffect(() => {
    setEditingItem(previous => previous?.key === selectedInspectionKey ? previous : null);
  }, [selectedInspectionKey]);
  const checkSourceOwnership = Boolean(selectedSource?.instance);
  const currentInspection = (sourceInspection?.key === selectedInspectionKey ? sourceInspection?.result : undefined)
    ?? (selectedInspectionKey ? inspectionCache.peek(selectedInspectionKey) ??
      (checkSourceOwnership ? undefined : inspectionCache.peek(`${selectedInspectionKey}:location`)) : undefined);
  const selectedInstanceCount = sourceLayers.find(layer => layer.key === selectedLayer)?.instances;
  const selectionRepeats = Boolean(repositoryId && (selectedSource?.itemIndex !== undefined || selectedInstanceCount && selectedInstanceCount > 1));
  const selectionHasAnotherInstance = Boolean(repositoryId && selectedSource && hasAnotherSourceInstance(selectedSource, sourceLayers));
  const selectionRestriction = currentInspection?.repeated || currentInspection?.code === 'SOURCE_CHANGED'
    ? currentInspection.reason || 'Refresh the preview and select the element again.'
    : selectionRepeats ? 'This source element renders more than once. Edit the item or its data in source.' : undefined;
  const verifiedLayout = Boolean(checkSourceOwnership && selectedSource?.sourceSizeEditable === true && inspectionCache.hasDirectLayout(repositoryId, selectedSource));
  const inlineLayoutEditable = Boolean(repositoryId && tailwindVerified === false && currentInspection?.inlineStyleEditable);
  const layoutSourceBlocked = Boolean(selectionRestriction || !inlineLayoutEditable && (selectedSource?.sourceSizeEditable === false ||
    currentInspection?.found && !currentInspection.safeToEdit));
  const directDefinitionKey = usesDrafts && selectedInspectionKey && selectedInspectionKey !== refusedDefinitionKey &&
    !selectionRestriction && !selectionHasAnotherInstance && canPreviewDirectDefinition(selectedSource, currentInspection, verifiedLayout) ? selectedLayer : null;
  const awaitingSourceOwnership = checkSourceOwnership && Boolean(selectedInspectionKey) &&
    !currentInspection && !directDefinitionKey && !selectionRestriction && !selectionHasAnotherInstance;
  const awaitingLayoutProof = viteSourceProject && awaitingSourceOwnership && selectedInspectionKey !== refusedDefinitionKey;
  const previewStaticLayout = awaitingLayoutProof && canPreviewViteLayout(selectedSource);
  const previewStaticResize = awaitingLayoutProof && canPreviewViteLayout(selectedSource, true);
  const inspectImportedSelection = useCallback((selection: InspectionTarget, key: string) => {
    const { instance } = selection;
    return inspectionCache.load(instance ? key : `${key}:location`, () => inspectElementAPI({
      repositoryId, filePath: selection.path, line: selection.line, column: selection.column,
      tagName: selection.tagName, instance,
      itemIndex: selection.itemIndex, itemVariant: selection.itemVariant,
      sourceRevision: selection.revision, includeUndoTarget: false,
    }), { repositoryId, target: selection });
  }, [inspectionCache, repositoryId]);
  const previewStyleFor = (element: ElementMeta): React.CSSProperties => ({
    ...element.previewStyle,
    ...(activeVariant ? element.stateStyles?.[activeVariant] : {}),
  });
  const editScope = activeBreakpoint || activeVariant;
  const scopeTokens = (classes: string) => classes.split(/\s+/).filter(token => editScope ? token.startsWith(`${editScope}:`) : !token.includes(':')).map(token => (editScope ? token.slice(editScope.length + 1) : token).replace(/^!|!$/g, ''));
  const responsiveSourcePath = repositoryId && !selectedLayer ? sourceLayers[0]?.path : activeElement.filePath;
  useEffect(() => {
    let cancelled = false; setScopeLoading(true); setScopeError(''); setResponsiveScopes([]); setTailwindVerified(null);
    if (!sourceReady) return;
    if (!responsiveSourcePath) { setScopeLoading(false); return; }
    void (async () => {
      try {
        const token = await getClientSessionToken();
        const response = await fetch('/api/slightnudge/responsive', { method: 'POST', headers: { 'content-type': 'application/json', 'x-slightnudge-token': token }, body: JSON.stringify({ repositoryId, filePath: responsiveSourcePath }) });
        const result = await readApiJson(response); if (!response.ok) throw new Error(result.error || 'Project breakpoints are unavailable.');
        if (!cancelled) { setResponsiveScopes(result.breakpoints); setTailwindVerified(result.tailwindInstalled !== false); }
      } catch (error) {
        if (!cancelled) {
          setScopeError(error instanceof Error ? error.message : 'Project breakpoints are unavailable.');
          setTailwindVerified(false);
        }
      }
      finally { if (!cancelled) setScopeLoading(false); }
    })();
    return () => { cancelled = true; };
  }, [repositoryId, responsiveSourcePath, sourceReady]);


  // Text Draft & Inline Canvas Editing
  const [draftText, setDraftText] = useState<string>(activeElement.text || '');
  const draftTextRef = useRef(draftText);
  draftTextRef.current = draftText;
  const [preparingInlineText, setPreparingInlineText] = useState(false);
  const [isInlineEditing, setIsInlineEditing] = useState<boolean>(false);
  const [inlineCommitKey, setInlineCommitKey] = useState<string | null>(null);
  const [inlineTextRange, setInlineTextRangeState] = useState<{
    key: string;
    start: number;
    end: number;
    text: string;
    spanClassName: string | null;
  } | null>(null);
  const inlineTextRangeRef = useRef(inlineTextRange);
  const setInlineTextRange = useCallback((next: typeof inlineTextRange | ((prev: typeof inlineTextRange) => typeof inlineTextRange)) => {
    const resolved = typeof next === 'function' ? next(inlineTextRangeRef.current) : next;
    inlineTextRangeRef.current = resolved;
    setInlineTextRangeState(resolved);
  }, []);
  const [operationBusy, setBusy] = useState<boolean>(false);
  const [draftReplaying, setDraftReplaying] = useState(false);
  const [draftReplayFailed, setDraftReplayFailed] = useState(false);
  const draftReplayPromise = useRef<Promise<DraftReplayResult> | null>(null);
  const busy = operationBusy || draftReplaying;
  const [showQuickActions, setShowQuickActions] = useState<boolean>(false);
  const [showSliderThumb, setShowSliderThumb] = useState(false);
  const sliderThumbRef = useRef<HTMLButtonElement>(null);
  const formattingRef = useRef<HTMLDivElement>(null);
  const scheduleFormattingPlacement = useRef<(() => void) | null>(null);
  const positionedFormatting = useRef<{ key: string; toolbar: HTMLElement } | null>(null);
  const waitingForFormattingGeometry = useRef<{ key: string; started: number } | null>(null);
  const attachFormatting = useCallback((toolbar: HTMLDivElement | null) => {
    formattingRef.current = toolbar;
    if (toolbar) scheduleFormattingPlacement.current?.();
  }, []);
  const formattingMoreRef = useRef<HTMLButtonElement>(null);
  const quickColorTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (quickColorTimerRef.current) clearTimeout(quickColorTimerRef.current); }, [repositoryId, selectedPage.id]);
  useEffect(() => { setShowQuickActions(false); setShowSliderThumb(false); }, [selectedLayer, breakpoint, activeVariant]);
  useEffect(() => {
    if (!showQuickActions) return;
    const firstOption = formattingRef.current?.querySelector<HTMLElement>('[data-formatting-details] select') || formattingRef.current?.querySelector<HTMLElement>('[data-formatting-details] button:not([aria-label="Close formatting options"])');
    firstOption?.focus();
    const outside = (event: PointerEvent) => { if (!formattingRef.current?.contains(event.target as Node)) setShowQuickActions(false); };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault(); event.stopPropagation(); setShowQuickActions(false); formattingMoreRef.current?.focus();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape, true);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape, true); };
  }, [showQuickActions]);

  useEffect(() => {
    if (!isInlineEditing && selectedLayer && inlineCommitKey !== selectedLayer && elements[selectedLayer]) {
      setDraftText(elements[selectedLayer].text || '');
    }
  }, [selectedLayer, elements, isInlineEditing, inlineCommitKey]);

  // Auto-detect project routes from Next.js filesystem
  const autoDetectPages = useCallback(async (notify = false) => {
    try {
      const res = await fetch('/api/slightnudge/pages');
      if (res.ok) {
        const data = await readApiJson(res);
        if (data.allPages && data.allPages.length > 0) {
          setPages(data.allPages);
          if (notify) {
            showToast(`Auto-detected ${data.allPages.length} routes from Next.js project`);
          }
        }
      }
    } catch (err) {
      console.error('Failed to auto-detect routes:', err);
      showToast(err instanceof Error ? err.message : 'Could not load project routes.');
    }
  }, []);

  const initialPageDiscovery = useRef(false);
  useEffect(() => {
    if (!sourceReady || initialPageDiscovery.current) return;
    initialPageDiscovery.current = true;
    void autoDetectPages(false);
  }, [autoDetectPages, sourceReady]);

  // Pending Source Edits (SaaS Backend Integration)
  const [pendingEdit, setPendingEdit] = useState<PendingEdit | null>(null);
  const [groupProgress, setGroupProgress] = useState<ChangeSetResult | null>(null);
  const [draft, setDraftState] = useState<StudioDraft | null>(null);
  const draftRef = useRef<StudioDraft | null>(null);
  const captureDraftRef = useRef(false);
  const [draftStored, setDraftStored] = useState(true);
  const unstagedTextKey = `${projectDraftStorageKey}:unstaged-text`;
  const unstagedTextRef = useRef<Record<string, string>>({});
  const [unstagedText, setUnstagedText] = useState<Record<string, string>>({});
  useEffect(() => {
    let retained: Record<string, string> = {};
    try {
      const raw = JSON.parse(sessionStorage.getItem(unstagedTextKey) || 'null');
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        retained = Object.fromEntries(Object.entries(raw).filter((entry): entry is [string, string] => typeof entry[1] === 'string'));
      }
    } catch { /* Recovery controls can still retain text in memory. */ }
    unstagedTextRef.current = retained;
    setUnstagedText(retained);
  }, [unstagedTextKey]);
  const storeUnstagedText = (entries: Record<string, string>) => {
    unstagedTextRef.current = entries;
    setUnstagedText(entries);
    try {
      if (Object.keys(entries).length) sessionStorage.setItem(unstagedTextKey, JSON.stringify(entries));
      else sessionStorage.removeItem(unstagedTextKey);
    } catch { /* Keep the wording available in the toolbar while this tab is open. */ }
  };
  const [reviewOpen, setReviewOpen] = useState(false);
  const [saveRequested, setSaveRequested] = useState(false);
  const saveTextRef = useRef<{ key: string; text: string } | null>(null);
  const reviewBlocking = Boolean(!usesDrafts && pendingEdit) || Boolean(uncertainApplyId);
  const blocksReview = () => Boolean(!usesDrafts && reviewRef.current) || Boolean(uncertainApplyId);
  const storeDraft = (value: StudioDraft | null) => {
    if (value) value = { ...value, pageId: selectedPage.id, viewport: { width: viewportWidth, scope: activeBreakpoint, preset: breakpoint } };
    draftRef.current = value; setDraftState(value);
    try {
      if (value) localStorage.setItem(projectDraftStorageKey, serializeStudioDraft(value));
      else localStorage.removeItem(projectDraftStorageKey);
      setDraftStored(true);
      // Keep a copy of the wording until a restorable draft contains it.
      if (value) {
        const entries = Object.entries(unstagedTextRef.current);
        const staged = value.frames[value.cursor].elements;
        const remaining = entries.filter(([key, text]) => staged[key]?.text !== text);
        if (remaining.length < entries.length) storeUnstagedText(Object.fromEntries(remaining));
      }
    } catch { setDraftStored(false); }
  };
  useEffect(() => {
    const current = draftRef.current;
    if (recoveryBooting || recoveryChecking || !current) return;
    if (current.viewport?.width === viewportWidth && current.viewport.scope === activeBreakpoint && current.viewport.preset === breakpoint) return;
    storeDraft(current);
  }, [viewportWidth, activeBreakpoint, breakpoint, recoveryBooting, recoveryChecking]);
  useLayoutEffect(() => {
    if (!captureDraftRef.current || busy || !usesDrafts) return;
    captureDraftRef.current = false;
    const previous = draftRef.current;
    if (!previous) return;
    const frames = [...previous.frames.slice(0, previous.cursor + 1), { elements, order: childOrder, edit: pendingEdit }];
    // Keep the original baseline plus the most recent gestures.
    if (frames.length > 51) frames.splice(1, frames.length - 51);
    storeDraft({ version: 1, frames, cursor: frames.length - 1 });
  }, [elements, pendingEdit, busy]);
  const setReview = (edit: PendingEdit | null) => {
    reviewRef.current = edit;
    setPendingEdit(edit);
  };
  const [isApplying, setIsApplying] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = (msg: string) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToastMessage(msg);
    toastTimer.current = setTimeout(() => setToastMessage(null), 3000);
  };
  const reloadPreview = () => {
    void sourceCanvas.current?.reload().catch(error => showToast(error instanceof Error ? error.message : 'Could not reconnect the preview.'));
  };
  useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);

  // Child layer ordering on artboard canvas (iOS style direct reordering)
  const [childOrder, setChildOrder] = useState<string[]>(['text', 'paragraph', 'button']);
  const [isDraggingMove, setIsDraggingMove] = useState<boolean>(false);
  const [dragLayerKey, setDragLayerKey] = useState<string | null>(null);
  const [dragStartY, setDragStartY] = useState<number>(0);
  const [dragOffset, setDragOffset] = useState<number>(0);
  const [dropSlotIndex, setDropSlotIndex] = useState<number | null>(null);
  const moveGesture = useRef<{ key: string; pointerId: number; capture: HTMLElement; x: number; y: number; base: Translation; scale: number; bounds: { minX: number; maxX: number; minY: number; maxY: number }; next: Translation; moved: boolean } | null>(null);
  const [liveMove, setLiveMove] = useState<({ key: string } & Translation) | null>(null);
  const [moveArmed, setMoveArmed] = useState(false);
  const moveClickSuppressed = useRef(false);

  // Precision Drag to Resize State
  const [isResizing, setIsResizing] = useState<boolean>(false);
  const [resizeHandle, setResizeHandle] = useState<ResizeEdge | null>(null);
  const [liveWidth, setLiveWidth] = useState<number | null>(null);
  const suppressResizeClick = useRef(false);
  const resizeGesture = useRef<{ key: string; handle: string; pointerId: number; capture: HTMLElement; x: number; width: number; scale: number; rem: number; nextWidth: number; token: string; moved: boolean } | null>(null);
  const [dimensionTooltip, setDimensionTooltip] = useState<string | null>(null);

  // Save Queue State
  const [saveQueueState, setSaveQueueState] = useState<QueueNotification>({
    status: 'idle',
    isSaving: false,
    activeCount: 0,
    pendingCount: 0,
  });
  useEffect(() => {
    return subscribeQueueState(setSaveQueueState);
  }, []);

  // Direct Manipulation & Overlay Refs (60fps rAF DOM writes)
  const eventShieldRef = useRef<HTMLDivElement | null>(null);
  const cursorTagRef = useRef<HTMLDivElement | null>(null);
  const guideVRef = useRef<HTMLDivElement | null>(null);
  const guideHRef = useRef<HTMLDivElement | null>(null);
  const dropIndicatorRef = useRef<HTMLDivElement | null>(null);
  const previousVariantRef = useRef<Record<string, SelectionVariant>>({});
  const [aspectLockOverrides, setAspectLockOverrides] = useState<Record<string, boolean>>({});
  const outlineHaloRef = useRef<Record<string, SVGPathElement | null>>({});
  const outlineAccentRef = useRef<Record<string, SVGPathElement | null>>({});
  const handleButtonRefs = useRef<Record<string, Partial<Record<HandleDirection, HTMLButtonElement | null>>>>({});
  const cornerArcRefs = useRef<
    Record<string, Partial<Record<'nw' | 'ne' | 'se' | 'sw', { halo: SVGPathElement | null; accent: SVGPathElement | null }>>>
  >({});
  const radiusGripRef = useRef<Record<string, HTMLButtonElement | null>>({});
  const radiusGripInsetRef = useRef<Record<string, number>>({});
  const [desktopControls, setDesktopControls] = useState<{ key: string; controls: DesktopGestureControl[] } | null>(null);
  const previewHitAreas = useRef<Extract<DesktopGestureEvent, { type: 'controls' }> | null>(null);
  const desktopGestureModelRef = useRef<Omit<DesktopGestureModel, 'id' | 'clip'> | undefined>(undefined);
  const previewDragLockedControls = useRef<HTMLElement[]>([]);
  const finishDesktopGestureRef = useRef<((event: DesktopGestureFinish) => void) | null>(null);
  const cancelDesktopGestureRef = useRef<(() => void) | null>(null);
  const startRawPreviewInputRef = useRef<(() => void) | null>(null);
  const dragIdleWaitersRef = useRef<Array<() => void>>([]);
  const notifyDragIdle = useCallback(() => {
    const waiters = dragIdleWaitersRef.current.splice(0);
    for (const resolve of waiters) resolve();
  }, []);
  const waitForActiveDragEnd = useCallback((key?: string | null) => {
    const drag = directDragRef.current;
    if (!drag || (key && drag.key !== key)) return Promise.resolve();
    return new Promise<void>(resolve => {
      dragIdleWaitersRef.current.push(resolve);
    });
  }, []);

  const directDragRef = useRef<{
    type: 'resize' | 'move' | 'radius' | 'fontSize';
    handle?: HandleDirection;
    pointerId: number;
    capture: HTMLElement;
    desktop?: CanvasPointerStart['desktop'];
    key: string;
    filePath: string;
    startX: number;
    startY: number;
    startLeft: number;
    startTop: number;
    startWidth: number;
    startHeight: number;
    baseTranslation: Translation;
    visualBaseTranslation?: Translation;
    zoom: number;
    siblings: SiblingRect[];
    containerRect?: ContainerRect;
    snapSession?: DirectSnapSession;
    artboardToMain: Matrix2D;
    elementToScreen: Matrix2D;
    elementToArtboard?: Matrix2D;
    wrapperLeft?: number;
    wrapperTop?: number;
    isNonTrivialTransform?: boolean;
    isCircleVariant?: boolean;
    radiusGripInset?: number;
    targetEl: HTMLElement | null;
    initialTargetStyle: string | null;
    outlineOnly?: boolean;
    widthOnlyHeight?: boolean;
    lockedAspect?: boolean;
    initialRadius?: number;
    maxRadius?: number;
    horizontalRadiusScrub?: boolean;
    nextRadiusStep?: NamedRadiusStep;
    initialFontSizeStep?: FontSizeStep;
    nextFontSizeStep?: FontSizeStep;
    resizeLayout?: HorizontalResizeLayout;
    remoteResizeSelection?: SourceSelection;
    resizeFinishing?: boolean;
    inlineTextPending?: boolean;
    resizeIntentId?: number;
    minIntrinsicWidth?: number;
    minIntrinsicHeight?: number;
    resizeWidthProperty?: WidthResizeProperty;
    resizeHeightProperty?: HeightResizeProperty;
    resizeAspectOnly?: boolean;
    nextCssWidth?: number;
    nextCssHeight?: number;
    previewResize?: ReturnType<typeof createResizePreview>;
    resizeLimited?: boolean;
    latestPointer: { x: number; y: number; shiftKey: boolean; altKey: boolean; ctrlKey: boolean; metaKey?: boolean };
    latestPointerTime?: number;
    rafPending: boolean;
    moved: boolean;
    nextWidth: number;
    nextHeight: number;
    nextLeft: number;
    nextTop: number;
    nextTranslation: Translation;
    token: string;
    lastClassEstimateTime: number;
    moveMode?: ReturnType<typeof moveDragMode>;
    reorderContext?: ReturnType<typeof canvasReorderContext>;
    selectThroughPoint?: { x: number; y: number };
  } | null>(null);
  const cancelActiveDragRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    const selection = selectedLayer ? sourceSelections.current[selectedLayer] : undefined;
    if (!sourceReady || !selection || !selectedInspectionKey || selectionRepeats && selection.itemIndex === undefined) {
      setSourceInspection(null);
      return;
    }
    const cacheKey = selection.instance ? selectedInspectionKey : `${selectedInspectionKey}:location`;
    const cached = inspectionCache.peek(cacheKey);
    if (cached) {
      setSourceInspection({ key: selectedInspectionKey, result: cached });
      return;
    }
    setSourceInspection(previous => previous?.key === selectedInspectionKey ? previous : null);
    // A layout proof skips resize inspection, but it carries no text structure.
    if (verifiedLayout && (!selection.textRangeSelectable || selection.inlineTextEditable)) return;
    let cancelled = false;
    void (async () => {
      try {
        await waitForActiveDragEnd(selectedLayer);
        if (cancelled) return;
        const result = await inspectImportedSelection(selection, selectedInspectionKey);
        await waitForActiveDragEnd(selectedLayer);
        if (!cancelled) setSourceInspection({ key: selectedInspectionKey, result });
      } catch (err) {
        if (!cancelled) {
          setSourceInspection({
            key: selectedInspectionKey,
            result: {
              found: false,
              safeToEdit: false,
              refusedSafely: true,
              filePath: selection.path,
              reason: err instanceof Error ? err.message : 'Could not verify source ownership.',
            },
          });
        }
      }
    })();
    return () => { cancelled = true; };
  }, [sourceReady, inspectionEpoch, inspectionCache, selectedLayer, selectedInspectionKey, selectionRepeats, verifiedLayout, inspectImportedSelection, waitForActiveDragEnd]);
  useEffect(() => {
    if (!viteSourceProject || !sourceReady || !sourceLayers.length) return;
    const height = sourceCanvas.current?.getFrame?.()?.clientHeight ?? window.innerHeight;
    const fileCandidates = new Map<string, { layer: CanvasLayer; score: number }>();
    for (const layer of sourceLayers) {
      if (!layer.instance || layer.sourceSizeEditable !== true || layer.instances !== 1 || layer.itemIndex !== undefined || layer.rect.width < 24) continue;
      const warmKey = `${layer.path}:${layer.revision ?? ''}`;
      if (warmedLayoutFilesRef.current.has(warmKey)) continue;
      const visibleHeight = Math.max(0, Math.min(height, layer.rect.top + layer.rect.height) - Math.max(0, layer.rect.top));
      const score = visibleHeight > 0 ? 10_000 + visibleHeight : Math.max(0, 1_000 - Math.abs(layer.rect.top));
      const existing = fileCandidates.get(layer.path);
      if (!existing || score > existing.score) fileCandidates.set(layer.path, { layer, score });
    }
    const batch = [...fileCandidates.values()].sort((a, b) => b.score - a.score).slice(0, 4);
    if (!batch.length) return;
    let cancelled = false;
    const warmFrame = requestAnimationFrame(() => {
      void (async () => {
        for (const { layer } of batch) {
          if (cancelled || operationRef.current) break;
          warmedLayoutFilesRef.current.add(`${layer.path}:${layer.revision ?? ''}`);
          const key = sourceInspectionKey(repositoryId, layer);
          if (!key) continue;
          try {
            await inspectImportedSelection(layer, key);
            if (cancelled) break;
            const current = sourceSelection.current;
            if (current && current.path === layer.path && inspectionCache.hasDirectLayout(repositoryId, current)) {
              setInspectionEpoch(value => value + 1);
            }
          } catch {
            // Warmup is strictly best-effort; avoid failing background preloads.
          }
        }
      })();
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(warmFrame);
    };
  }, [viteSourceProject, sourceReady, sourceLayers, repositoryId, inspectImportedSelection, inspectionCache]);
  const windowDock = useWindowDock(windowMode, () => Boolean(directDragRef.current), isResizing || isDraggingMove);

  // Dynamic DOM refs & element bounding dimensions
  const elementRefs = useRef<Record<string, HTMLElement | null>>({});
  const pendingOverlayResetKeyRef = useRef<string | null>(null);
  const pendingDirectStyleRef = useRef<Record<string, { id: number; targetEl: HTMLElement | null; initialStyle: string | null }>>({});
  const pendingDirectStyleIdRef = useRef(0);
  const bridgeSyncLockRef = useRef(false);
  const draftCommitTailRef = useRef(Promise.resolve());
  const optimisticStyleSeqRef = useRef<Record<string, number>>({});
  const styleIntentIdRef = useRef(0);
  const pendingOptimisticChangesRef = useRef<Record<string, Map<string, { value: string; seq: number; fontUrl?: string }>>>({});
  const cancelledContentRef = useRef(false);
  const inFlightMoveRef = useRef<Record<string, Translation>>({});
  const pendingStyleSettlementRef = useRef<Record<string, number>>({});
  const [pendingStyleSettlements, setPendingStyleSettlements] = useState<Record<string, number>>({});
  const [resizeProbeRetry, setResizeProbeRetry] = useState(0);
  const markStyleSettlementPending = useCallback((key: string | null | undefined, delta: 1 | -1) => {
    if (!key) return;
    const next = Math.max(0, (pendingStyleSettlementRef.current[key] || 0) + delta);
    if (next === 0) delete pendingStyleSettlementRef.current[key];
    else pendingStyleSettlementRef.current[key] = next;
    setPendingStyleSettlements(prev => {
      const current = prev[key] || 0;
      const updated = Math.max(0, current + delta);
      if (updated === current) return prev;
      if (updated === 0) {
        const copy = { ...prev };
        delete copy[key];
        return copy;
      }
      return { ...prev, [key]: updated };
    });
  }, []);
  const [overlayResetTick, setOverlayResetTick] = useState(0);
  const resetOverlayNode = useCallback((key: string | null | undefined, bumpTick = true) => {
    if (!key) return;
    const node = elementRefs.current[key];
    if (node) {
      node.style.width = '100%';
      node.style.height = '100%';
      node.style.transform = '';
      node.style.willChange = '';
    }
    const keyHandles = handleButtonRefs.current[key];
    if (keyHandles) {
      for (const btn of Object.values(keyHandles)) {
        if (!btn) continue;
        btn.style.left = btn.dataset.baseLeft || '';
        btn.style.top = btn.dataset.baseTop || '';
      }
    }
    const gripBtn = radiusGripRef.current[key];
    if (gripBtn) {
      gripBtn.style.left = gripBtn.dataset.baseLeft || '';
      gripBtn.style.top = gripBtn.dataset.baseTop || '';
    }
    if (bumpTick) setOverlayResetTick(tick => tick + 1);
  }, []);
  const restorePendingDirectStyle = useCallback((key: string | null | undefined, expectedId?: number) => {
    if (!key) return;
    const pending = pendingDirectStyleRef.current[key];
    if (!pending) return;
    if (expectedId !== undefined && pending.id !== expectedId) return;
    delete pendingDirectStyleRef.current[key];
    if (pending.targetEl) {
      if (pending.initialStyle === null) pending.targetEl.removeAttribute('style');
      else pending.targetEl.setAttribute('style', pending.initialStyle);
      sourceCanvas.current?.updateSelectionTransform?.(0, 0);
      if (pending.targetEl.isConnected) {
        const r = pending.targetEl.getBoundingClientRect();
        if (r && r.width > 0 && r.height > 0) {
          const { offsetTop, offsetLeft } = getIframeArtboardOffset(sourceCanvas.current?.getFrame?.() ?? null);
          const freshRect = { left: r.left + offsetLeft, top: r.top + offsetTop, width: r.width, height: r.height };
          sourceCanvas.current?.updateSelectionRect?.(freshRect);
          if (sourceSelections.current[key]) {
            sourceSelections.current[key] = {
              ...sourceSelections.current[key],
              rect: freshRect,
            };
          }
          if (sourceSelection.current && sourceKey(sourceSelection.current) === key) {
            sourceSelection.current = {
              ...sourceSelection.current,
              rect: freshRect,
            };
          }
        }
      }
      sourceCanvas.current?.syncSelection?.();
    } else {
      sourceCanvas.current?.updateSelectionTransform?.(0, 0);
      sourceCanvas.current?.syncSelection?.();
    }
  }, []);
  const restoreAllPendingDirectStyles = useCallback(() => {
    for (const key of Object.keys(pendingDirectStyleRef.current)) {
      restorePendingDirectStyle(key);
    }
  }, [restorePendingDirectStyle]);
  const suspendOtherPendingDirectStyles = useCallback((activeKey?: string | null) => {
    const suspended: Array<{ key: string; targetEl: HTMLElement; optimisticStyle: string | null }> = [];
    for (const [k, pending] of Object.entries(pendingDirectStyleRef.current)) {
      if (k === activeKey || !pending.targetEl || !pending.targetEl.isConnected) continue;
      suspended.push({
        key: k,
        targetEl: pending.targetEl,
        optimisticStyle: pending.targetEl.getAttribute('style') ?? null,
      });
      if (pending.initialStyle === null) pending.targetEl.removeAttribute('style');
      else pending.targetEl.setAttribute('style', pending.initialStyle);
    }
    return () => {
      for (const item of suspended) {
        if (!pendingDirectStyleRef.current[item.key] || !item.targetEl.isConnected) continue;
        if (item.optimisticStyle === null) item.targetEl.removeAttribute('style');
        else item.targetEl.setAttribute('style', item.optimisticStyle);
      }
    };
  }, []);

  const resolveCssStyleDeclaration = useCallback((property: string, value: string): string | null => {
    const propKey = property === 'textAlign' ? 'alignment' : property;
    const raw = value.trim();
    if (!raw) return '';
    const weightMap: Record<string, string> = {
      'font-thin': '100', 'font-extralight': '200', 'font-light': '300', 'font-normal': '400',
      'font-medium': '500', 'font-semibold': '600', 'font-bold': '700', 'font-extrabold': '800', 'font-black': '900',
    };
    const sizeMap: Record<string, string> = {
      'text-xs': '0.75rem', 'text-sm': '0.875rem', 'text-base': '1rem', 'text-lg': '1.125rem',
      'text-xl': '1.25rem', 'text-2xl': '1.5rem', 'text-3xl': '1.875rem', 'text-4xl': '2.25rem',
      'text-5xl': '3rem', 'text-6xl': '3.75rem', 'text-7xl': '4.5rem', 'text-8xl': '6rem', 'text-9xl': '8rem',
    };
    const leadingMap: Record<string, string> = {
      'leading-none': '1', 'leading-tight': '1.25', 'leading-snug': '1.375',
      'leading-normal': '1.5', 'leading-relaxed': '1.625', 'leading-loose': '2',
    };
    const trackingMap: Record<string, string> = {
      'tracking-tighter': '-0.05em', 'tracking-tight': '-0.025em', 'tracking-normal': '0em',
      'tracking-wide': '0.025em', 'tracking-wider': '0.05em', 'tracking-widest': '0.1em',
    };
    const resolveExactColor = (token: string): string | null => {
      if (/^(?:text|bg|border)-transparent$/.test(token)) return 'transparent';
      const slash = token.match(/\/(\d{1,3})$/);
      const base = slash ? token.slice(0, slash.index) : token;
      const suffix = base.replace(/^(text|bg|border)-/, '');
      const hex = /^\[(#[0-9a-f]{3,8})\]$/i.exec(suffix)?.[1];
      const preset = CURATED_COLOR_SWATCHES.find(item => item.tokenSuffix === suffix);
      const color = hex ?? preset?.hex ?? null;
      return color && slash ? `color-mix(in oklab, ${color} ${slash[1]}%, transparent)` : color;
    };
    if (propKey === 'fontFamily') {
      const preset = TYPOGRAPHY_FONT_OPTIONS.find(o => o.utility === raw);
      const cssFamily = preset?.previewCssFamily.replace(/'([A-Za-z][\w-]*(?: [A-Za-z][\w-]*)*)'/g, '$1')
        ?? (raw === 'font-sans' ? 'ui-sans-serif, system-ui, sans-serif'
          : raw === 'font-serif' ? 'ui-serif, Georgia, serif'
            : raw === 'font-mono' ? 'ui-monospace, monospace'
              : raw.startsWith('font-[') && raw.endsWith(']') ? raw.slice(6, -1).replace(/_/g, ' ') : raw);
      return cssFamily || null;
    }
    if (propKey === 'fontWeight') return weightMap[raw] ?? raw;
    if (propKey === 'fontSize') return sizeMap[raw] ?? raw.match(/^text-\[(.+)\]$/)?.[1] ?? raw;
    if (propKey === 'fontStyle') return raw === 'italic' ? 'italic' : raw === 'not-italic' ? 'normal' : raw;
    if (propKey === 'textDecoration') return raw === 'underline' ? 'underline' : raw === 'line-through' ? 'line-through' : raw === 'no-underline' ? 'none' : raw;
    if (propKey === 'overflowWrap') {
      if (['break-words', 'wrap-break-word', 'break-word'].includes(raw)) return 'break-word';
      if (['break-normal', 'wrap-normal', 'normal'].includes(raw)) return 'normal';
      return raw === 'wrap-anywhere' || raw === 'anywhere' ? 'anywhere' : null;
    }
    if (propKey === 'alignment') return /^text-(?:left|center|right|justify)$/.test(raw) ? raw.slice(5) : raw;
    if (propKey === 'textColor' || propKey === 'backgroundColor' || propKey === 'borderColor') {
      return resolveExactColor(raw) ?? (/^(?:#[0-9a-f]{3,8}|rgb|hsl|oklch|transparent|inherit|currentColor)/i.test(raw) ? raw : null);
    }
    if (propKey === 'borderWidth') {
      const map: Record<string, string> = { 'border-0': '0px', border: '1px', 'border-2': '2px', 'border-4': '4px', 'border-8': '8px' };
      return map[raw] ?? raw.match(/^border-\[(.+)\]$/)?.[1] ?? raw;
    }
    if (propKey === 'borderRadius') {
      const step = RADIUS_SCALE_STEPS.find(s => s.token === raw);
      return step ? (step.token === 'rounded-full' ? '9999px' : `${step.px}px`) : raw.match(/^rounded-\[(.+)\]$/)?.[1] ?? raw;
    }
    if (propKey === 'lineHeight') return leadingMap[raw] ?? raw.match(/^leading-\[(.+)\]$/)?.[1] ?? raw;
    if (propKey === 'letterSpacing') return trackingMap[raw] ?? raw.match(/^tracking-\[(.+)\]$/)?.[1] ?? raw;
    if (propKey === 'textTransform') return raw === 'normal-case' ? 'none' : raw;
    if (propKey === 'opacity') {
      const op = raw.match(/^opacity-(\d+)$/)?.[1] ?? raw.match(/^opacity-\[([^\]]+)\]$/)?.[1];
      return op ? (op.endsWith('%') ? `${parseFloat(op) / 100}` : Number(op) > 1 ? `${Number(op) / 100}` : op) : raw;
    }
    if (propKey === 'display') return raw === 'hidden' ? 'none' : raw;
    if (propKey === 'flexDirection') return raw === 'flex-row' ? 'row' : raw === 'flex-col' ? 'column' : raw === 'flex-row-reverse' ? 'row-reverse' : raw === 'flex-col-reverse' ? 'column-reverse' : raw;
    if (propKey === 'alignItems') return raw === 'items-start' ? 'flex-start' : raw === 'items-end' ? 'flex-end' : raw === 'items-center' ? 'center' : raw === 'items-stretch' ? 'stretch' : raw === 'items-baseline' ? 'baseline' : raw;
    if (propKey === 'justifyContent') return raw === 'justify-start' ? 'flex-start' : raw === 'justify-end' ? 'flex-end' : raw === 'justify-center' ? 'center' : raw === 'justify-between' ? 'space-between' : raw === 'justify-around' ? 'space-around' : raw === 'justify-evenly' ? 'space-evenly' : raw;
    if (/^(?:padding|margin|gap|rowGap|columnGap)/.test(propKey)) {
      const scaleMatch = raw.match(/^(?:-?[pm][trblxy]?|gap(?:-[xy])?)-(.+)$/)?.[1];
      if (!scaleMatch) return raw;
      if (scaleMatch === 'auto' || scaleMatch === 'px') return scaleMatch === 'px' ? '1px' : 'auto';
      if (/^\d+(?:\.\d+)?$/.test(scaleMatch)) return `${(raw.startsWith('-') ? -1 : 1) * Number(scaleMatch) * 0.25}rem`;
      if (/^\[(.+)\]$/.test(scaleMatch)) return (raw.startsWith('-') ? '-' : '') + scaleMatch.slice(1, -1);
      return raw;
    }
    if (/^(?:width|height|maxWidth|minWidth|maxHeight|minHeight)$/.test(propKey)) {
      const sz = raw.match(/^(?:(?:max|min)-)?[wh]-(.+)$/)?.[1];
      if (!sz) return raw;
      if (sz === 'full') return '100%';
      if (sz === 'auto' || sz === 'none' || sz === 'fit') return sz === 'fit' ? 'fit-content' : sz;
      if (/^\d+\/[1-9]\d*$/.test(sz)) {
        const [a, b] = sz.split('/').map(Number);
        return `${Math.round((a / b) * 10000) / 100}%`;
      }
      if (/^\[(.+)\]$/.test(sz)) return sz.slice(1, -1);
      const maxPresets: Record<string, string> = { sm: '24rem', md: '28rem', lg: '32rem', xl: '36rem', '2xl': '42rem', '3xl': '48rem', '4xl': '56rem', '5xl': '64rem', '6xl': '72rem', '7xl': '80rem' };
      if (propKey === 'maxWidth' && maxPresets[sz]) return maxPresets[sz];
      return /^\d+(?:\.\d+)?$/.test(sz) ? `${Number(sz) * 0.25}rem` : raw;
    }
    return raw;
  }, []);

  const describeOptimisticStyles = useCallback((
    targetEl: HTMLElement,
    changes: Array<{ property: string; value: string }>,
    projectTheme = false
  ) => {
    const weightMap: Record<string, string> = {
      'font-thin': '100', 'font-extralight': '200', 'font-light': '300', 'font-normal': '400',
      'font-medium': '500', 'font-semibold': '600', 'font-bold': '700', 'font-extrabold': '800', 'font-black': '900',
    };
    const sizeMap: Record<string, string> = {
      'text-xs': '0.75rem', 'text-sm': '0.875rem', 'text-base': '1rem', 'text-lg': '1.125rem',
      'text-xl': '1.25rem', 'text-2xl': '1.5rem', 'text-3xl': '1.875rem', 'text-4xl': '2.25rem',
      'text-5xl': '3rem', 'text-6xl': '3.75rem', 'text-7xl': '4.5rem', 'text-8xl': '6rem', 'text-9xl': '8rem',
    };
    const leadingMap: Record<string, string> = {
      'leading-none': '1', 'leading-tight': '1.25', 'leading-snug': '1.375',
      'leading-normal': '1.5', 'leading-relaxed': '1.625', 'leading-loose': '2',
    };
    const trackingMap: Record<string, string> = {
      'tracking-tighter': '-0.05em', 'tracking-tight': '-0.025em', 'tracking-normal': '0em',
      'tracking-wide': '0.025em', 'tracking-wider': '0.05em', 'tracking-widest': '0.1em',
    };
    const resolveExactColor = (token: string): string | null => {
      if (/^(?:text|bg|border)-transparent$/.test(token)) return 'transparent';
      const slash = token.match(/\/(\d{1,3})$/);
      const base = slash ? token.slice(0, slash.index) : token;
      const suffix = base.replace(/^(text|bg|border)-/, '');
      const hex = /^\[(#[0-9a-f]{3,8})\]$/i.exec(suffix)?.[1];
      const preset = CURATED_COLOR_SWATCHES.find(item => item.tokenSuffix === suffix);
      const color = hex ?? (preset && (projectTheme && preset.hex !== 'transparent' ? `var(--color-${suffix}, ${preset.hex})` : preset.hex));
      return color && slash ? `color-mix(in oklab, ${color} ${slash[1]}%, transparent)` : color ?? null;
    };

    for (const { property, value } of changes) {
      const propKey = property === 'textAlign' ? 'alignment' : property;
      if (propKey === 'fontFamily') {
        const preset = TYPOGRAPHY_FONT_OPTIONS.find(o => o.utility === value);
        const cssFamily = preset?.previewCssFamily
          ?? (value === 'font-sans' ? 'ui-sans-serif, system-ui, sans-serif'
            : value === 'font-serif' ? 'ui-serif, Georgia, serif'
              : value === 'font-mono' ? 'ui-monospace, monospace'
                : value.startsWith('font-[') && value.endsWith(']') ? value.slice(6, -1).replace(/_/g, ' ') : '');
        if (cssFamily) targetEl.style.fontFamily = cssFamily;
      } else if (propKey === 'fontWeight' && weightMap[value]) {
        targetEl.style.fontWeight = projectTheme ? `var(--font-weight-${value.slice(5)}, ${weightMap[value]})` : weightMap[value];
      } else if (propKey === 'fontSize') {
        const mapped = sizeMap[value] ?? value.match(/^text-\[(.+)\]$/)?.[1];
        if (mapped) targetEl.style.fontSize = projectTheme && sizeMap[value] ? `var(--${value}, ${mapped})` : mapped;
      } else if (propKey === 'fontStyle') {
        targetEl.style.fontStyle = value === 'italic' ? 'italic' : 'normal';
      } else if (propKey === 'textDecoration') {
        targetEl.style.textDecorationLine = value === 'underline' ? 'underline' : value === 'line-through' ? 'line-through' : 'none';
      } else if (propKey === 'alignment' && /^text-(?:left|center|right|justify)$/.test(value)) {
        targetEl.style.textAlign = value.slice(5);
      } else if (propKey === 'textColor') {
        const c = resolveExactColor(value);
        if (c) targetEl.style.color = c;
      } else if (propKey === 'backgroundColor') {
        const c = resolveExactColor(value);
        if (c) targetEl.style.backgroundColor = c;
      } else if (propKey === 'borderColor') {
        const c = resolveExactColor(value);
        if (c) targetEl.style.borderColor = c;
      } else if (propKey === 'opacity') {
        const op = value.match(/^opacity-(\d+)$/)?.[1] ?? value.match(/^opacity-\[([^\]]+)\]$/)?.[1];
        if (op) targetEl.style.opacity = op.endsWith('%') ? `${parseFloat(op) / 100}` : Number(op) > 1 ? `${Number(op) / 100}` : op;
      } else if (propKey === 'lineHeight') {
        const lh = leadingMap[value] ?? value.match(/^leading-\[(.+)\]$/)?.[1];
        if (lh) targetEl.style.lineHeight = lh;
      } else if (propKey === 'letterSpacing') {
        const ls = trackingMap[value] ?? value.match(/^tracking-\[(.+)\]$/)?.[1];
        if (ls) targetEl.style.letterSpacing = ls;
      } else if (propKey === 'textTransform') {
        targetEl.style.textTransform = value === 'normal-case' ? 'none' : value;
      } else if (propKey === 'whitespace') {
        const ws = value.match(/^whitespace-(normal|nowrap|pre|pre-line|pre-wrap|break-spaces)$/)?.[1];
        if (ws) targetEl.style.whiteSpace = ws;
      } else if (propKey === 'overflowWrap') {
        if (value === 'break-words' || value === 'wrap-break-word') {
          targetEl.style.overflowWrap = 'break-word';
          targetEl.style.wordBreak = 'normal';
        } else if (value === 'wrap-anywhere') {
          targetEl.style.overflowWrap = 'anywhere';
          targetEl.style.wordBreak = 'normal';
        } else if (value === 'break-all') {
          targetEl.style.overflowWrap = 'normal';
          targetEl.style.wordBreak = 'break-all';
        } else if (value === 'break-normal' || value === 'wrap-normal') {
          targetEl.style.overflowWrap = 'normal';
          targetEl.style.wordBreak = 'normal';
        }
      } else if (propKey === 'borderRadius') {
        const step = RADIUS_SCALE_STEPS.find(s => s.token === value);
        const br = step ? (step.token === 'rounded-full' ? '9999px' : `${step.px}px`) : value.match(/^rounded-\[(.+)\]$/)?.[1];
        if (br) targetEl.style.borderRadius = br;
      } else if (propKey === 'display' && /^(?:block|inline|inline-block|flex|inline-flex|grid|inline-grid|hidden)$/.test(value)) {
        targetEl.style.display = value === 'hidden' ? 'none' : value;
      } else if (projectTheme && (propKey === 'padding' || propKey === 'gap')) {
        const prefix = propKey === 'padding' ? 'p-' : 'gap-';
        const amount = value.startsWith(prefix) ? value.slice(prefix.length) : '';
        if (/^\d+(?:\.\d+)?$/.test(amount)) targetEl.style[propKey] = `calc(var(--spacing, 0.25rem) * ${amount})`;
        else if (/^\[\d+(?:\.\d+)?px\]$/.test(amount)) targetEl.style[propKey] = amount.slice(1, -1);
      } else if (projectTheme && propKey === 'maxWidth' && value === 'max-w-none') {
        targetEl.style.maxWidth = 'none';
      } else if (projectTheme && (propKey === 'width' || propKey === 'height')) {
        const size = value.match(/^[wh]-(fit|full|auto|\d+\/[1-9]\d*|\[\d+(?:\.\d+)?(?:px|rem)\])$/)?.[1];
        if (size === 'fit') targetEl.style[propKey] = 'fit-content';
        else if (size === 'full') targetEl.style[propKey] = '100%';
        else if (size === 'auto') targetEl.style[propKey] = 'auto';
        else if (size?.startsWith('[')) targetEl.style[propKey] = size.slice(1, -1);
        else if (size) targetEl.style[propKey] = `calc(${size.replace('/', ' / ')} * 100%)`;
      }
    }
  }, []);

  const applyOptimisticStyleToIframe = useCallback((
    key: string,
    changes: Array<{ property: string; value: string }>,
    fontUrl?: string
  ): number | undefined => {
    const iframeDoc = sourceCanvas.current?.getDocument?.();
    if (!iframeDoc) return undefined;
    if (fontUrl && /^https:\/\/fonts\.googleapis\.com\/css2\?/i.test(fontUrl)) {
      if (!iframeDoc.head.querySelector(`link[data-slightnudge-font="${CSS.escape(fontUrl)}"]`)) {
        const fontLink = iframeDoc.createElement('link');
        fontLink.rel = 'stylesheet';
        fontLink.href = fontUrl;
        fontLink.dataset.slightnudgeFont = fontUrl;
        iframeDoc.head.appendChild(fontLink);
      }
    }
    const targetEl = findSourceElementInDocument(iframeDoc, sourceSelections.current[key] || sourceSelection.current);
    if (!targetEl) return undefined;
    const pending = pendingDirectStyleRef.current[key];
    const initialStyle = pending?.targetEl === targetEl ? pending.initialStyle : targetEl.getAttribute('style');
    const pendingId = ++pendingDirectStyleIdRef.current;
    pendingDirectStyleRef.current[key] = { id: pendingId, targetEl, initialStyle };
    describeOptimisticStyles(targetEl, changes);
    if (targetEl.isConnected) {
      sourceCanvas.current?.syncSelection?.();
    }
    return pendingId;
  }, [describeOptimisticStyles]);
  const [formattingPosition, setFormattingPosition] = useState<{ visible: boolean; menuSide: 'above' | 'below'; menuAlign?: 'left' | 'right'; nearBottom?: boolean } | null>(null);
  const [elementDimensions, setElementDimensions] = useState<Record<string, { w: number; h: number }>>({
    text: { w: 672, h: 114 },
    paragraph: { w: 576, h: 48 },
    button: { w: 146, h: 40 },
    waitlist: { w: 260, h: 54 },
    hero: { w: 780, h: 360 },
  });

  const receiveSourceLayers = (layers: CanvasLayer[]) => {
    const valid = layers.filter(layer => layer && typeof layer.key === 'string' && typeof layer.path === 'string' && typeof layer.className === 'string' && typeof layer.tagName === 'string' && layer.computed && Number.isSafeInteger(layer.line) && Number.isSafeInteger(layer.column));
    setSourceLayers(valid);
    const selection = sourceSelection.current;
    const selectionKey = selection ? sourceKey(selection) : null;
    for (const layer of valid) {
      // Selection and geometry messages carry the live resize and transform metadata.
      if (layer.key === selectionKey && layer.revision === selection?.revision) continue;
      sourceSelections.current[layer.key] = layer;
    }
    const meaningful = valid.filter(layer => isCoreInspectableTag(layer.tagName) || layer.className.includes('sn-playground-content') || layer.key === selectedLayer);
    setElements(previous => ({
      ...previous,
      ...Object.fromEntries(meaningful.map(layer => {
        const prev = previous[layer.key];
        const hasPendingOptimistic = Boolean(
          prev && (
            (pendingStyleSettlementRef.current[layer.key] || 0) > 0 ||
            pendingOptimisticChangesRef.current[layer.key]?.size
          )
        );
        if (hasPendingOptimistic && prev) return [layer.key, prev];
        return [layer.key, { ...elementFromSource(layer), ...(inlineSessionRef.current === layer.key && prev ? { text: prev.text } : {}) }];
      })),
    }));
  };
  const prefetchTextInspection = (selection: SourceSelection) => {
    if (!usesDrafts || !(selection.inlineTextEditable || selection.formattedTextEditable) || !capabilitiesFor({ tag: selection.tagName, classes: selection.className,
      computed: selection.computed, textEditable: true, textContent: selection.textContent, hasNonTextChildren: selection.hasNonTextChildren }).isText) return;
    const key = sourceKey(selection);
    if (textInspectionCache.current[key]) return;
    const stableLocalId = !repositoryId ? selection.elementId : undefined;
    textInspectionCache.current[key] = (async () => {
      try {
        const inspectionKey = sourceInspectionKey(repositoryId, selection);
        const inspection = inspectionKey ? await inspectImportedSelection(selection, inspectionKey)
          : await inspectElementAPI({ repositoryId, filePath: selection.path, line: selection.line, column: selection.column, elementId: stableLocalId, tagName: selection.tagName });
        const exactLocation = Boolean(stableLocalId) || (inspection.line === selection.line && inspection.column === selection.column);
        if (!inspection.found || inspection.tagName !== selection.tagName || !exactLocation) {
          return { safe: false, error: inspection.textReason || inspection.reason || 'This text is generated by the project and cannot be edited directly. Nothing was changed.' };
        }
        if (selection.formattedTextEditable) {
          const parts = draftedTextSegments(selection) ?? inspection.textSegments;
          const ownsText = !selection.instance || definitionStyleKey === key || inspection.directTextEdit;
          return parts?.length && ownsText && parts.map(part => part.text).join('') === selection.textContent
            ? { safe: true } : { safe: false, error: inspection.textReason || 'The formatted text could not be matched to its source.' };
        }
        if (!inspection.textEditable || (selection.instance && definitionStyleKey !== key && !(inspection.directTextEdit ?? inspection.directEdit))) {
          if (activeBreakpoint || activeVariant) {
            return { safe: false, error: 'Choose All sizes and Default to edit component text.' };
          }
          const info = await inspectComponentPropsAPI({ repositoryId, filePath: selection.path, line: selection.line, column: selection.column, elementId: stableLocalId, instance: selection.instance, tagName: selection.tagName, parentPreviewId: draftHeads(reviewRef.current)[selection.path]?.id, drafts: draftIds(reviewRef.current) });
          const field = info.fields.find(f => f.type === 'text' && (!f.target || f.target === 'text'));
          if (!field) {
            return { safe: false, error: info.reason || inspection.textReason || 'This text is controlled by its source provider.' };
          }
          if (field.value !== selection.textContent) {
            return { safe: false, error: 'Rendered text differs from its prop. Let the page settle or edit its provider in source.' };
          }
          return {
            safe: true,
            prop: { key, property: field.name, owner: info.owner, ...(info.owner ? { definition: { filePath: selection.path, line: selection.line, column: selection.column, instance: selection.instance } } : {}) }
          };
        }
        return { safe: true };
      } catch (err) {
        return { safe: false, error: err instanceof Error ? err.message : 'The text source could not be inspected.' };
      }
    })();
  };
  const receiveSourceSelection = (selection: SourceSelection, shiftKey = false) => {
    const key = sourceKey(selection); sourceSelections.current[key] = selection;
    setSelectedTextOverflows(Boolean(selection.textOverflowsBox));
    if (selection.inlineSpanRange) {
      setInlineTextRange({
        key,
        start: selection.inlineSpanRange.start,
        end: selection.inlineSpanRange.end,
        text: selection.inlineSpanRange.text,
        spanClassName: selection.inlineSpanRange.spanClassName ?? null,
      });
    } else if (inlineTextRangeRef.current?.key !== key) {
      setInlineTextRange(null);
    }
    setElements(previous => {
      const prev = previous[key];
      const hasPendingOptimistic = Boolean(
        prev && (
          (pendingStyleSettlementRef.current[key] || 0) > 0 ||
          pendingOptimisticChangesRef.current[key]?.size
        )
      );
      if (hasPendingOptimistic && prev) return previous;
      return { ...previous, [key]: elementFromSource(selection) };
    });
    if (operationRef.current || draftReplayPromise.current) { if (usesDrafts) queuedSelectionRef.current = key; return; }
    if (blocksReview() || undoRecoveryRef.current) return;
    if (!shiftKey && sourceInspection && !sourceInspection.result.found && sourceInspection.key === sourceInspectionKey(repositoryId, selection)) {
      setInspectionEpoch(value => value + 1);
    }
    setContextMenu(null);
    sourceCanvas.current?.updateSelectionTransform?.(0, 0);
    if (shiftKey) {
      const current = selectedLayersRef.current;
      let next: string[];
      if (current.includes(key)) {
        next = current.filter((item) => item !== key);
      } else {
        next = current.length ? [...current, key] : [key];
      }
      setSelectedLayers(next);
      const nextPrimary = next.length > 0 ? next[next.length - 1] : null;
      sourceSelection.current = nextPrimary ? (sourceSelections.current[nextPrimary] || selection) : null;
      setSelectedLayerState(nextPrimary);
      setActiveVariant('');
      return;
    }
    setSelectedLayers([key]);
    sourceSelection.current = selection; setSelectedLayerState(key); setActiveVariant('');
  };
  const recordSourceDimensions = (key: string, rect: { width: number; height: number }) => {
    const newW = Math.round(rect.width);
    const newH = Math.round(rect.height);
    setElementDimensions(previous => {
      const prev = previous[key];
      if (prev && prev.w === newW && prev.h === newH) return previous;
      return { ...previous, [key]: { w: newW, h: newH } };
    });
  };
  const receiveSourceGeometry = (selection: SourceSelection, transient?: boolean) => {
    const key = sourceKey(selection); sourceSelections.current[key] = selection;
    if (selectedLayer === key) {
      sourceSelection.current = selection;
      const nextOverflow = Boolean(selection.textOverflowsBox);
      setSelectedTextOverflows(prev => prev === nextOverflow ? prev : nextOverflow);
    }
    const resize = directDragRef.current;
    if (transient && resize?.type === 'resize' && resize.key === key && resize.moved && resize.remoteResizeSelection) {
      const localBox = resize.isNonTrivialTransform ? selection.transformChain?.at(-1) : undefined;
      const width = selection.resizedWidth ?? localBox?.width ?? selection.rect.width;
      const height = selection.resizedHeight ?? localBox?.height ?? selection.rect.height;
      paintResizeFeedback(cursorTagRef.current, width, height, Boolean(resize.resizeLimited || selection.resizeLimited), gestureFeedbackTransform(resize.latestPointer));
    }
    if (transient) return;
    recordSourceDimensions(key, selection.rect);
    if (pendingOverlayResetKeyRef.current === key) {
      setOverlayResetTick(tick => tick + 1);
    }
  };
  useLayoutEffect(() => {
    if (pendingOverlayResetKeyRef.current && pendingOverlayResetKeyRef.current === selectedLayer) {
      const key = pendingOverlayResetKeyRef.current;
      pendingOverlayResetKeyRef.current = null;
      resetOverlayNode(key, false);
    }
  }, [elementDimensions, overlayResetTick, selectedLayer, resetOverlayNode]);
  const markDraftUnavailable = () => {
    needsDraftReplay.current = false;
    setDraftUnavailable(true);
  };
  const replaySourceDraft = async (edit: PendingEdit | null, options?: { preferCachedPatches?: boolean }): Promise<DraftReplayResult> => {
    if (!sourceReadyRef.current) { needsDraftReplay.current = Object.keys(draftHeads(edit)).length > 0; return 'failed'; }
    if (draftReplayPromise.current) return draftReplayPromise.current;
    setDraftReplayFailed(false);
    const heads = Object.values(draftHeads(edit));
    const canRestoreCached = Boolean(
      options?.preferCachedPatches &&
      (heads.length === 0 || heads.every(head => Array.isArray(head.renderPatches) && head.renderPatches.length > 0))
    );
    if (canRestoreCached) {
      const fastRestore = (async (): Promise<DraftReplayResult> => {
        try {
          restoreAllPendingDirectStyles();
          await sourceCanvas.current?.command('restore', null, { patches: draftPatches(edit) });
          needsDraftReplay.current = false;
          syncedBridgeStateRef.current = { documentId: currentBridgeDocRef.current, draftSignature: getDraftSignature(edit) };
          return 'restored';
        } catch {
          return 'failed';
        } finally {
          draftReplayPromise.current = null;
        }
      })();
      draftReplayPromise.current = fastRestore;
      if (await fastRestore === 'restored') return 'restored';
      if (!sourceReadyRef.current) { needsDraftReplay.current = heads.length > 0; return 'failed'; }
    }
    setDraftReplaying(true);
    const replay = (async (): Promise<DraftReplayResult> => {
      try {
        const responses = await Promise.all(heads.map(head => viewDraftAPI({
          previewId: head.id, filePath: head.filePath, repositoryId, sourcePath: editPath(head),
        })));
        const patches: CanvasRenderPatch[] = [];
        for (const { response, result } of responses) {
          if (!response.ok) {
            const msg = typeof result.error === 'string' ? result.error : 'The draft could not be rendered.';
            if (result.code === 'PREVIEW_EXPIRED') {
              if (edit === reviewRef.current && !uncertainApplyId && !recoveryRecordRef.current) markDraftUnavailable();
              return 'missing';
            }
            if (/changed outside|outside this draft/i.test(msg)) {
              setSourceConflict(msg);
            }
            throw new Error(msg);
          }
          for (const patch of result.renderPatches as CanvasRenderPatch[]) {
            const prior = edit?.renderPatches?.find(checked =>
              checked.before.path === patch.before.path && checked.before.line === patch.before.line
              && checked.before.column === patch.before.column && checked.before.instance === patch.before.instance
              && checked.before.itemIndex === patch.before.itemIndex
              && checked.after.revision === patch.after.revision);
            patches.push({ ...patch, computed: prior?.computed });
          }
        }
        restoreAllPendingDirectStyles();
        await sourceCanvas.current?.command('restore', null, { patches });
        needsDraftReplay.current = false;
        syncedBridgeStateRef.current = { documentId: currentBridgeDocRef.current, draftSignature: getDraftSignature(edit) };
        return 'restored';
      } catch (error) {
        if (needsDraftReplay.current) setDraftReplayFailed(true);
        showToast(error instanceof Error ? error.message : 'The draft could not be rendered.');
        return 'failed';
      }
      finally { draftReplayPromise.current = null; setDraftReplaying(false); }
    })();
    draftReplayPromise.current = replay;
    return replay;
  };
  useEffect(() => {
    if (!sourceReady || recoveryBooting || recoveryChecking || operationBusy || isApplying || draftUnavailable || !needsDraftReplay.current) return;
    if (!Object.keys(draftHeads(reviewRef.current)).length) { needsDraftReplay.current = false; return; }
    void replaySourceDraft(reviewRef.current);
  }, [sourceReady, recoveryBooting, recoveryChecking, operationBusy, isApplying, draftUnavailable]);
  useEffect(() => {
    if (!usesDrafts || busy || isApplying || draftReplaying || operationRef.current || draftReplayPromise.current || inlineSessionRef.current || inlineCommittingRef.current || deferredInlineCommit.current || queuedSelectionRef.current === undefined) return;
    const key = queuedSelectionRef.current; queuedSelectionRef.current = undefined;
    setSelectedLayerState(key);
    setSelectedLayers(key ? [key] : []);
    if (key && sourceSelections.current[key]) {
      sourceSelection.current = sourceSelections.current[key];
      void sourceCanvas.current?.command('select', sourceSelections.current[key]).catch(() => setSelectedLayerState(null));
    } else if (key === null) {
      sourceSelection.current = null;
      void sourceCanvas.current?.command('select', null).catch(() => { });
    }
  }, [busy, isApplying, draftReplaying, inlineCommitKey, repositoryId]);

  useLayoutEffect(() => {
    if (!selectedLayer) {
      positionedFormatting.current = null;
      waitingForFormattingGeometry.current = null;
      setSelectedTextOverflows(false);
      setFormattingPosition(null);
      return;
    }
    if (liveMove || isResizing || isDraggingMove) return;

    let animation = 0;
    let placementRetry: ReturnType<typeof setTimeout> | undefined;
    let observer: ResizeObserver | null = null;
    let domObserver: MutationObserver | null = null;
    let observedNode: HTMLElement | null = null;
    let observedToolbar: HTMLElement | null = null;
    let iframeWin: Window | null = null;
    const canUsePreviewHitAreas = !browseMode && !canvasPan && !outlineDrag &&
      (touchControls || window.matchMedia('(pointer:fine) and (hover:hover)').matches) &&
      new URLSearchParams(window.location.search).get('desktopGestures') !== '0';

    const schedule = () => {
      if (animation) return;
      animation = requestAnimationFrame(() => { animation = 0; update(); });
    };
    const update = () => {
      const node = elementRefs.current[selectedLayer];
      const toolbar = formattingRef.current;
      const canvas = node?.closest('main[data-editor-canvas]');
      if (toolbar?.inert) return;
      if (!node || !toolbar || !canvas) {
        toolbar?.removeAttribute('data-sn-positioned');
        setFormattingPosition(null);
        return;
      }

      if (!observer) {
        observer = new ResizeObserver(schedule);
        observer.observe(canvas);
      }
      if (node !== observedNode) {
        if (observedNode) observer.unobserve(observedNode);
        observer.observe(node);
        domObserver?.disconnect();
        domObserver = new MutationObserver(schedule);
        domObserver.observe(node, { childList: true });
        if (node.parentElement) domObserver.observe(node.parentElement, { attributes: true, attributeFilter: ['style'] });
        observedNode = node;
      }
      if (toolbar !== observedToolbar) {
        if (observedToolbar) observer.unobserve(observedToolbar);
        observer.observe(toolbar);
        observedToolbar = toolbar;
      }

      const hitReport = previewHitAreas.current;
      const nativeModel = sourceCanvas.current?.nativeGestureModelFor(selectedLayer);
      const source = sourceSelections.current[selectedLayer];
      const mayReceiveLayoutControls = source && !source.projected && (source.computed.display !== 'inline' || source.tagName === 'img');
      const expectsPreviewHitAreas = canUsePreviewHitAreas && nativeModel !== undefined &&
        (nativeModel !== null || mayReceiveLayoutControls);
      const positioned = positionedFormatting.current;
      if (expectsPreviewHitAreas && (hitReport?.key !== selectedLayer || hitReport.modelId !== nativeModel) &&
          (positioned?.key !== selectedLayer || positioned.toolbar !== toolbar)) {
        // Place new controls with the preview's hit areas to avoid moving the
        // toolbar under the first click when those measurements arrive.
        let waiting = waitingForFormattingGeometry.current;
        if (waiting?.key !== selectedLayer) waiting = waitingForFormattingGeometry.current = { key: selectedLayer, started: performance.now() };
        const remaining = 180 - (performance.now() - waiting.started);
        if (remaining > 0) {
          toolbar.removeAttribute('data-sn-positioned');
          clearTimeout(placementRetry);
          placementRetry = setTimeout(schedule, remaining);
          return;
        }
      }
      clearTimeout(placementRetry);
      waitingForFormattingGeometry.current = null;

      const selection = node.getBoundingClientRect();
      const frame = canvas.getBoundingClientRect();
      const width = toolbar.offsetWidth || 284;
      const height = toolbar.offsetHeight || 33;
      const viewportW = window.innerWidth;
      const viewportH = window.innerHeight;

      // Absolute safe boundaries: the toolbar must NEVER clip outside viewport or docks/panels
      let safeTop = 14;
      const headerEl = document.querySelector('header');
      if (headerEl) {
        const hRect = headerEl.getBoundingClientRect();
        if (hRect.bottom > 0 && hRect.top < viewportH * 0.3) {
          safeTop = Math.max(safeTop, Math.round(hRect.bottom) + 8);
        }
      }
      if (frame.top > safeTop && frame.top < viewportH * 0.3) {
        safeTop = Math.max(safeTop, Math.round(frame.top) + 8);
      }

      let safeBottom = viewportH - 14;
      // Bottom dock check: ONLY apply if an element is actually docked at the bottom half of the screen
      const bottomDockEl = document.querySelector('[data-dock-position="bottom"], [data-editor-dock="bottom"]');
      if (bottomDockEl) {
        const bRect = bottomDockEl.getBoundingClientRect();
        if (bRect.top > viewportH * 0.5 && bRect.top < viewportH) {
          safeBottom = Math.min(safeBottom, Math.round(bRect.top) - 10);
        }
      }
      if (frame.bottom < safeBottom && frame.bottom > viewportH * 0.7) {
        safeBottom = Math.min(safeBottom, Math.round(frame.bottom) - 8);
      }

      let safeLeft = 14;
      let safeRight = viewportW - 14;
      for (const panel of document.querySelectorAll('[data-editor-rail], [data-editor-panel]')) {
        const pRect = panel.getBoundingClientRect();
        if (pRect.width > 0 && pRect.height > 0) {
          if (pRect.left < viewportW * 0.4) {
            safeLeft = Math.max(safeLeft, Math.round(pRect.right) + 12);
          } else if (pRect.right > viewportW * 0.6) {
            safeRight = Math.min(safeRight, Math.round(pRect.left) - 12);
          }
        }
      }
      if (frame.left > safeLeft && frame.left < viewportW * 0.5) {
        safeLeft = Math.max(safeLeft, Math.round(frame.left) + 8);
      }
      if (frame.right < safeRight && frame.right > viewportW * 0.5) {
        safeRight = Math.min(safeRight, Math.round(frame.right) - 8);
      }

      // Hard clamp bounds to guarantee window boundaries are strictly respected under all screen sizes & panel states
      safeLeft = Math.max(14, Math.min(safeLeft, viewportW - width - 14));
      safeRight = Math.min(viewportW - 14, Math.max(safeRight, safeLeft + width));
      safeTop = Math.max(14, Math.min(safeTop, viewportH - height - 14));
      safeBottom = Math.max(safeTop + height + 10, Math.min(viewportH - 14, safeBottom));

      const bounds = { left: safeLeft, right: safeRight, top: safeTop, bottom: safeBottom };

      const visible = selection.width > 0 && selection.height > 0 &&
        selection.bottom > bounds.top && selection.top < bounds.bottom && selection.right > bounds.left && selection.left < bounds.right;
      const clampLeft = (left: number) => Math.max(bounds.left, Math.min(left, bounds.right - width));
      const clampTop = (top: number) => Math.max(bounds.top, Math.min(top, bounds.bottom - height));

      const iframe = sourceCanvas.current?.getFrame?.();
      const preview = iframe?.getBoundingClientRect();
      const nativeGuards = preview && iframe?.offsetWidth && iframe.offsetHeight && hitReport?.key === selectedLayer
        ? hitReport.hitAreas.map(({ control, left, top, width, height }) => {
            const scaleX = preview.width / iframe.offsetWidth;
            const scaleY = preview.height / iframe.offsetHeight;
            const x = preview.left + iframe.clientLeft * scaleX + left * scaleX;
            const y = preview.top + iframe.clientTop * scaleY + top * scaleY;
            return { control, left: x, right: x + width * scaleX, top: y, bottom: y + height * scaleY };
          })
        : [];
      const move = nativeGuards.find(area => area.control === 'move') ??
        node.querySelector('[data-sn-move-anchor], [aria-label="Move element"]')?.getBoundingClientRect();
      const moveClearance = 10;
      const moveGuard = move ? {
        left: move.left - moveClearance,
        right: move.right + moveClearance,
        top: move.top - moveClearance,
        bottom: move.bottom + moveClearance,
      } : null;
      const resizeGuards = [
        ...nativeGuards.filter(area => area.control !== 'move'),
        ...Array.from(node.querySelectorAll('[data-resize-handle], [data-radius-grip]'), handle => handle.getBoundingClientRect()),
      ];
      const overlap = (left: number, top: number, rect: { left: number; right: number; top: number; bottom: number }) =>
        Math.max(0, Math.min(left + width, rect.right) - Math.max(left, rect.left)) *
        Math.max(0, Math.min(top + height, rect.bottom) - Math.max(top, rect.top));

      const isActionEl = ['button', 'a'].includes((latestElementsRef.current[selectedLayer]?.tag || '').toLowerCase());
      const isRange = sourceSelections.current[selectedLayer]?.attributes?.type === 'range';
      const clearance = isRange ? 8 + maxThumbSize * resolveStageScale(selectedLayer) / 2 : 8;
      const clearAboveTop = Math.min(selection.top, ...resizeGuards.map(rect => rect.top)) - height - clearance;
      const clearBelowTop = Math.max(selection.bottom, ...resizeGuards.map(rect => rect.bottom)) + clearance;
      const moveIsAbove = Boolean(move && move.bottom <= selection.top + 6);
      const moveIsBelow = Boolean(move && move.top >= selection.bottom - 6);
      const aboveY = moveIsAbove && move ? Math.min(clearAboveTop, move.top - height - moveClearance) : clearAboveTop;
      const belowY = moveIsBelow && move ? Math.max(clearBelowTop, move.bottom + moveClearance) : clearBelowTop;
      const hasSpaceAbove = aboveY >= bounds.top;
      const hasSpaceBelow = belowY + height <= bounds.bottom;

      const rawCandidates: [number, number][] = [];
      if (isActionEl) {
        if (hasSpaceBelow) {
          rawCandidates.push(
            [selection.left + (selection.width - width) / 2, belowY],
            [selection.left, belowY],
            [selection.right - width, belowY]
          );
        }
        if (hasSpaceAbove) {
          rawCandidates.push(
            [selection.left + (selection.width - width) / 2, aboveY],
            [selection.left, aboveY],
            [selection.right - width, aboveY]
          );
        }
      } else {
        if (hasSpaceAbove) {
          rawCandidates.push(
            [selection.left, aboveY],
            [selection.left + (selection.width - width) / 2, aboveY],
            [selection.right - width, aboveY]
          );
        }
        if (hasSpaceBelow) {
          rawCandidates.push(
            [selection.left, belowY],
            [selection.left + (selection.width - width) / 2, belowY],
            [selection.right - width, belowY]
          );
        }
      }
      if (!rawCandidates.length) {
        const controlBounds = moveGuard ? [...resizeGuards, moveGuard] : resizeGuards;
        const left = Math.min(selection.left, ...controlBounds.map(rect => rect.left)) - width - clearance;
        const right = Math.max(selection.right, ...controlBounds.map(rect => rect.right)) + clearance;
        rawCandidates.push(
          [left, selection.top],
          [right, selection.top],
          [selection.left + (selection.width - width) / 2, bounds.top + 8],
          [selection.left, bounds.top + 8]
        );
      }

      const contentGuards: Array<{ left: number; right: number; top: number; bottom: number }> = [];
      const textGuards: typeof contentGuards = [];
      if (preview) {
        const left = preview.left - width - clearance, right = preview.right + clearance;
        const top = preview.top - height - clearance, bottom = preview.bottom + clearance;
        if (left >= bounds.left) rawCandidates.push([left, selection.top]);
        if (right + width <= bounds.right) rawCandidates.push([right, selection.top]);
        if (top >= bounds.top) rawCandidates.push([selection.left, top]);
        if (bottom + height <= bounds.bottom) rawCandidates.push([selection.left, bottom]);
      }
      if (preview && iframe?.offsetWidth && iframe.offsetHeight) {
        const scaleX = preview.width / iframe.offsetWidth;
        const scaleY = preview.height / iframe.offsetHeight;
        const x = preview.left + iframe.clientLeft * scaleX;
        const y = preview.top + iframe.clientTop * scaleY;
        const surroundingText = sourceSelections.current[selectedLayer]?.surroundingTextRects;
        if (Array.isArray(surroundingText)) {
          for (const rect of surroundingText.slice(0, 32)) {
            if (!rect || ![rect.left, rect.top, rect.width, rect.height].every(Number.isFinite) || rect.width <= 0 || rect.height <= 0) continue;
            // Keep the text attached to the live selection through canvas zoom and scrolling.
            const left = selection.left + rect.left * scaleX;
            const top = selection.top + rect.top * scaleY;
            textGuards.push({ left: left - 4, top: top - 4, right: left + rect.width * scaleX + 4, bottom: top + rect.height * scaleY + 4 });
          }
          if (textGuards.length) textGuards.push(selection);
        }
        const candidateTops = [...new Set(rawCandidates.map(([, y]) => clampTop(y)))];
        for (const layer of sourceLayersRef.current) {
          const { rect, tagName, computed } = layer;
          if (layer.key === selectedLayer || !rect?.width || !rect.height ||
            !(/^(h[1-6]|p|span|label|a|button|li|input|select|textarea)$/i.test(tagName) ||
              computed.display?.startsWith('inline') && layer.textContent?.trim())) continue;
          const top = y + rect.top * scaleY, bottom = top + rect.height * scaleY;
          const left = x + rect.left * scaleX, right = left + rect.width * scaleX;
          if (right > bounds.left && left < bounds.right && bottom > bounds.top && top < bounds.bottom) {
            contentGuards.push({ left, right, top, bottom });
          }
        }
        // Keep the normal positions, and look for space beside any text or control they would cover.
        for (const top of candidateTops) {
          const neighbors = contentGuards.filter(rect => rect.bottom > top && rect.top < top + height &&
            rect.right > selection.left && rect.left < selection.right);
          if (!neighbors.length) continue;
          const left = Math.min(...neighbors.map(rect => rect.left)) - width - clearance;
          const right = Math.max(...neighbors.map(rect => rect.right)) + clearance;
          if (left >= bounds.left) rawCandidates.push([left, top]);
          if (right + width <= bounds.right) rawCandidates.push([right, top]);
        }
      }

      const scorePosition = ([x, y]: [number, number], index = 0) => {
        const left = clampLeft(x), top = clampTop(y);
        const selOverlap = overlap(left, top, selection);
        const moveOverlap = moveGuard ? overlap(left, top, moveGuard) : 0;
        const resizeOverlap = resizeGuards.reduce((area, rect) => area + overlap(left, top, rect), 0);
        const contentOverlap = contentGuards.reduce((area, rect) => area + overlap(left, top, rect), 0);
        const textOverlap = textGuards.reduce((area, rect) => area + overlap(left, top, rect), 0);
        const score = selOverlap * 50
          + moveOverlap * 120
          + resizeOverlap * 120
          + contentOverlap * 3
          + textOverlap * 50
          + (preview ? overlap(left, top, preview) * .5 : 0)
          + Math.abs(selection.top - (top + height / 2)) * .1
          + Math.max(0, left - selection.right, selection.left - left - width) * .3
          + (Math.abs(left - x) + Math.abs(top - y)) * 10
          + index;
        return { left, top, score, coversHandle: moveOverlap > 0 || resizeOverlap > 0, coversText: textOverlap > .5, coversContent: contentOverlap > .5 };
      };
      const preferPosition = (a: ReturnType<typeof scorePosition>, b: ReturnType<typeof scorePosition>) => {
        if (a.coversHandle !== b.coversHandle) return a.coversHandle ? b : a;
        if (a.coversText !== b.coversText) return a.coversText ? b : a;
        if (a.coversContent !== b.coversContent) return a.coversContent ? b : a;
        return a.score <= b.score ? a : b;
      };
      let best = rawCandidates.map(scorePosition).reduce(preferPosition);
      if (visible && (best.coversHandle || best.coversText || best.coversContent)) {
        const findClearPosition = (obstacles: typeof contentGuards) => {
          const ordered = [...obstacles].sort((a, b) => a.left - b.left);
          const tops = new Set([best.top, bounds.top, bounds.bottom - height,
            ...obstacles.flatMap(rect => [clampTop(rect.top - height), clampTop(rect.bottom)])]);
          const preferredLeft = best.left;
          for (const top of tops) {
            let start = bounds.left;
            const considerGap = (end: number) => {
              if (end - start < width) return;
              const left = Math.max(start, Math.min(preferredLeft, end - width));
              best = preferPosition(best, scorePosition([left, top]));
            };
            for (const rect of ordered) {
              if (rect.bottom <= top || rect.top >= top + height || rect.right <= start) continue;
              considerGap(Math.min(bounds.right, rect.left));
              start = Math.max(start, rect.right);
            }
            considerGap(bounds.right);
          }
        };
        const handles = moveGuard ? [...resizeGuards, moveGuard] : resizeGuards;
        findClearPosition([...handles, ...textGuards, ...contentGuards]);
        if (textGuards.length && (best.coversHandle || best.coversText)) findClearPosition([...handles, ...textGuards]);
        if (best.coversHandle) findClearPosition(handles);
      }
      const menu = toolbar.querySelector<HTMLElement>('[data-formatting-details]');
      const menuW = menu?.offsetWidth || 276;
      const menuH = menu?.offsetHeight || 220;
      const menuSide: 'above' | 'below' =
        best.top + height + 8 + menuH > bounds.bottom && best.top - menuH - 8 >= bounds.top
          ? 'above'
          : 'below';
      const menuAlign: 'left' | 'right' =
        best.left + width - menuW < bounds.left
          ? 'left'
          : 'right';

      const nearBottom = best.top > viewportH - 320;
      const left = `${best.left}px`, top = `${best.top}px`;
      const moved = toolbar.style.left !== left || toolbar.style.top !== top;
      if (moved) {
        toolbar.style.left = left;
        toolbar.style.top = top;
      }
      toolbar.toggleAttribute('data-sn-positioned', visible);
      positionedFormatting.current = visible ? { key: selectedLayer, toolbar } : null;
      if (moved) sourceCanvas.current?.syncDesktopGestures();

      setFormattingPosition(previous =>
        previous &&
          previous.visible === visible &&
          previous.menuSide === menuSide &&
          previous.menuAlign === menuAlign &&
          previous.nearBottom === nearBottom
          ? previous
          : { visible, menuSide, menuAlign, nearBottom }
      );
    };

    scheduleFormattingPlacement.current = schedule;
    update();

    window.addEventListener('scroll', schedule, true);
    window.addEventListener('resize', schedule);
    window.addEventListener('slightnudge:selection-synced', schedule);
    window.addEventListener('slightnudge:preview-scroll', schedule);

    const iframeEl = sourceCanvas.current?.getFrame?.() || document.querySelector('iframe');
    try {
      iframeWin = iframeEl?.contentWindow || null;
      if (iframeWin) iframeWin.addEventListener('scroll', schedule, { passive: true });
    } catch { }

    return () => {
      cancelAnimationFrame(animation);
      clearTimeout(placementRetry);
      scheduleFormattingPlacement.current = null;
      if (observer) observer.disconnect();
      if (domObserver) domObserver.disconnect();
      window.removeEventListener('scroll', schedule, true);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('slightnudge:selection-synced', schedule);
      window.removeEventListener('slightnudge:preview-scroll', schedule);
      if (iframeWin) {
        try { iframeWin.removeEventListener('scroll', schedule); } catch { }
      }
    };
  }, [selectedLayer, sourceLayers, sourceReady, repositoryId, breakpoint, showQuickActions, isInlineEditing, freeMove, liveMove, isResizing, isDraggingMove, childOrder, windowMode, windowPanel, windowDock.position, definitionStyleKey, directDefinitionKey, selectionRestriction, awaitingSourceOwnership, browseMode, canvasPan, outlineDrag, touchControls]);

  const resolveStageScale = (layerKey?: string): number => {
    const iframeEl = sourceCanvas.current?.getFrame?.();
    const renderedWidth = iframeEl && iframeEl.clientWidth > 0 ? iframeEl.getBoundingClientRect().width : null;
    const host = layerKey ? elementRefs.current[layerKey]?.closest('[data-zoom]') : null;
    const attrZoom = host ? Number(host.getAttribute('data-zoom')) : NaN;
    return resolveRenderedScale({
      renderedWidth,
      layoutWidth: iframeEl?.clientWidth ?? null,
      domAttrZoom: Number.isFinite(attrZoom) && attrZoom > 0 ? attrZoom : null,
      logicalZoom: typeof canvasZoom === 'number' && Number.isFinite(canvasZoom) && canvasZoom > 0 ? canvasZoom : null,
    });
  };

  const collectSiblingSnapRects = (excludeKey: string): SiblingRect[] => {
    const siblings: SiblingRect[] = [];
    if (!sourceLayers || sourceLayers.length === 0) return siblings;
    for (const layer of sourceLayers) {
      if (layer.key !== excludeKey && layer.rect) {
        siblings.push({
          left: layer.rect.left,
          top: layer.rect.top,
          right: layer.rect.left + layer.rect.width,
          bottom: layer.rect.top + layer.rect.height,
          width: layer.rect.width,
          height: layer.rect.height,
          centerX: layer.rect.left + layer.rect.width / 2,
          centerY: layer.rect.top + layer.rect.height / 2,
        });
      }
    }
    return siblings;
  };

  const captureGestureMatrices = (
    layerKey: string,
    targetEl: HTMLElement | null,
    scale: number,
    serializedChain?: readonly SerializedTransformFrame[]
  ): {
    artboardToMain: Matrix2D;
    stageToScreen: Matrix2D;
    elementToScreen: Matrix2D;
    elementToArtboard: Matrix2D;
    chain: ElementTransformFrame[];
  } => {
    const stageToScreen = canvasToScreenMatrix({ originX: 0, originY: 0, panX: 0, panY: 0, zoom: scale });
    const iframeEl = sourceCanvas.current?.getFrame?.();
    const mainEl = elementRefs.current[layerKey]?.closest('[data-editor-canvas]') as HTMLElement | null;
    let artboardToMain = IDENTITY_MATRIX;
    if (iframeEl && mainEl) {
      const iframeBox = iframeEl.getBoundingClientRect();
      const mainBox = mainEl.getBoundingClientRect();
      artboardToMain = buildArtboardToContainerMatrix(
        iframeBox.left,
        iframeBox.top,
        mainBox.left,
        mainBox.top,
        mainEl.clientLeft,
        mainEl.clientTop,
        mainEl.scrollLeft,
        mainEl.scrollTop,
        scale
      );
    }
    let elementToArtboard = IDENTITY_MATRIX;
    let linearLocal = IDENTITY_MATRIX;
    let chain: ElementTransformFrame[] = [];
    try {
      chain = targetEl
        ? extractElementTransformChain(targetEl)
        : hydrateSerializedTransformChain(serializedChain);
      if (chain.length > 0) {
        const artboardSpace: CanvasSpace = { originX: 0, originY: 0, panX: 0, panY: 0, zoom: 1 };
        elementToArtboard = buildElementToScreenMatrix(chain, artboardSpace);
        linearLocal = [
          elementToArtboard[0],
          elementToArtboard[1],
          elementToArtboard[2],
          elementToArtboard[3],
          0,
          0,
        ];
      }
    } catch { }
    const elementToScreen = matMultiply(stageToScreen, linearLocal);
    return { artboardToMain, stageToScreen, elementToScreen, elementToArtboard, chain };
  };

  const startDragMove = (layerKey: string, e: CanvasPointerStart, options?: { selectThroughOnTap?: boolean }) => {
    e.stopPropagation();
    if (e.button !== 0 || (e.pointerType === 'touch' && !e.isPrimary) || blocksReview() || undoRecoveryRef.current || directDragRef.current) return;
    if (selectedLayer !== layerKey || !activeCapabilities.move.dragEnabled) {
      showToast(activeCapabilities.move.dragReason || 'Select an editable element before moving it.');
      return;
    }
    const targetElem = elements[layerKey] || activeElement;
    const actualSelection = sourceSelections.current[layerKey] || sourceSelection.current;
    const moveMode = moveDragMode(freeMove, e.altKey);
    if (moveMode === 'translate' && actualSelection?.computed.display === 'inline' && actualSelection.tagName !== 'img') {
      showToast('Free Move needs a box. Move the containing element or use flow spacing.');
      return;
    }
    const reorderContext = moveMode === 'reorder' ? canvasReorderContext(layerKey, actualSelection ?? undefined, sourceLayers) : undefined;
    if (moveMode === 'reorder' && !reorderContext) {
      moveClickSuppressed.current = !moveOpen;
      if (!moveOpen) setMoveOpen(true);
      return;
    }
    const node = elementRefs.current[layerKey];
    const frame = node?.closest('[data-selection-artboard]');
    if (!node || !frame) return;
    const previewOwnsDrag = Boolean(e.desktop && e.pointerType !== 'touch');

    try {
      const base = moveMode === 'translate' ? inFlightMoveRef.current[layerKey] ?? readTranslation(targetElem.classes, actualSelection?.inlineTranslate) : { x: 0, y: 0 };
      if (moveMode === 'translate' && !previewOwnsDrag) {
        node.style.setProperty('transition', 'none', 'important');
        node.style.willChange = 'transform';
      }
      const zoom = resolveStageScale(layerKey);

      // Imported previews use the frame bridge for the full Move lifecycle.
      const iframeDoc = sourceCanvas.current?.getDocument?.();
      const targetEl = e.desktop || repositoryId && moveMode === 'translate' ? null : findSourceElementInDocument(iframeDoc, actualSelection);
      const visualBaseTranslation: Translation = (() => {
        if (!targetEl || moveMode !== 'translate') return base;
        try {
          const raw = (targetEl.ownerDocument?.defaultView?.getComputedStyle(targetEl)?.translate || '').trim();
          if (!raw || raw === 'none') return { x: 0, y: 0 };
          const parts = raw.split(/\s+/);
          const x = parseFloat(parts[0] || '0');
          const y = parseFloat(parts[1] || '0');
          return {
            x: Number.isFinite(x) ? x : 0,
            y: Number.isFinite(y) ? y : 0,
          };
        } catch {
          return { ...base };
        }
      })();
      const pendingDirect = pendingDirectStyleRef.current[layerKey];
      const initialTargetStyle =
        pendingDirect && pendingDirect.targetEl === targetEl
          ? pendingDirect.initialStyle
          : (targetEl?.getAttribute('style') || null);
      if (moveMode === 'translate' && targetEl && !bridgeSyncLockRef.current) {
        targetEl.style.setProperty('transition', 'none', 'important');
        targetEl.style.willChange = 'translate, transform';
      }
      sourceCanvas.current?.updateSelectionTransform?.(0, 0);

      const siblings = previewOwnsDrag ? [] : collectSiblingSnapRects(layerKey);
      const snapSession = previewOwnsDrag ? undefined : createDirectSnapSession(siblings);
      const { artboardToMain, stageToScreen } = captureGestureMatrices(layerKey, targetEl, zoom, actualSelection?.transformChain);

      e.preventDefault();
      if (!e.desktop) try {
        e.currentTarget.focus({ preventScroll: true });
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch { }

      moveClickSuppressed.current = false;
      if (!previewOwnsDrag) {
        setMoveArmed(true);
        setIsDraggingMove(true);
      }

      if (!e.desktop && eventShieldRef.current) {
        eventShieldRef.current.style.display = 'block';
        eventShieldRef.current.style.cursor = 'move';
      }

      directDragRef.current = {
        type: 'move',
        pointerId: e.pointerId,
        capture: e.currentTarget,
        desktop: e.desktop,
        key: layerKey,
        filePath: targetElem.filePath,
        startX: e.clientX,
        startY: e.clientY,
        startLeft: actualSelection?.rect?.left || 0,
        startTop: actualSelection?.rect?.top || 0,
        startWidth: e.desktop?.startWidth ?? node.offsetWidth,
        startHeight: e.desktop?.startHeight ?? node.offsetHeight,
        baseTranslation: base,
        visualBaseTranslation,
        zoom,
        siblings,
        snapSession,
        artboardToMain,
        elementToScreen: stageToScreen,
        targetEl: moveMode === 'translate' ? targetEl : null,
        initialTargetStyle,
        outlineOnly: moveMode === 'translate' && outlineDrag,
        latestPointer: { x: e.clientX, y: e.clientY, shiftKey: e.shiftKey, altKey: e.altKey, ctrlKey: e.ctrlKey || e.metaKey, metaKey: e.metaKey },
        rafPending: false,
        moved: false,
        nextWidth: node.offsetWidth,
        nextHeight: node.offsetHeight,
        nextLeft: actualSelection?.rect?.left || 0,
        nextTop: actualSelection?.rect?.top || 0,
        nextTranslation: base,
        token: '',
        lastClassEstimateTime: 0,
        reorderContext,
        moveMode,
        ...(options?.selectThroughOnTap ? { selectThroughPoint: { x: e.clientX, y: e.clientY } } : {}),
      };
      if (typeof window !== 'undefined') (window as any).__slightnudge_gesture_active = true;
      if (!e.desktop && repositoryId && moveMode === 'translate' && !targetEl && !outlineDrag) startRawPreviewInputRef.current?.();
    } catch (error) {
      if (typeof window !== 'undefined') (window as any).__slightnudge_gesture_active = false;
      setIsDraggingMove(false);
      setMoveArmed(false);
      showToast(error instanceof Error ? error.message : 'This element cannot be moved safely.');
    }
  };

  const startResize = (handle: ResizeEdge, e: CanvasPointerStart, plan = activeCapabilities.handles.plans[handle]) => {
    e.stopPropagation();
    e.preventDefault();
    if (blocksReview() || undoRecoveryRef.current || directDragRef.current) return;
    if (e.button !== 0 || (e.pointerType === 'touch' && !e.isPrimary) || !selectedLayer || !admittedResize?.resize || !plan) return;

    // A tap in the expanded touch area can still select the element underneath it.
    const dot = !e.desktop && touchControls && e.pointerType === 'touch'
      ? e.currentTarget.querySelector(`.${reviewStyles.handleDot}`)?.getBoundingClientRect()
      : undefined;
    const selectThroughPoint = dot && (
      Math.abs(e.clientX - dot.left - dot.width / 2) > 11 || Math.abs(e.clientY - dot.top - dot.height / 2) > 11
    ) ? { x: e.clientX, y: e.clientY } : undefined;

    const key = selectedLayer;
    const previewOwnsDrag = Boolean(e.desktop && e.pointerType !== 'touch');
    const renderedElement = elements[key] || activeElement;
    const targetElem = renderedElement;
    const actualSelection = sourceSelections.current[key] || sourceSelection.current;

    const zoom = resolveStageScale(key);
    const wrapperLeft = actualSelection?.rect?.left || 0;
    const wrapperTop = actualSelection?.rect?.top || 0;

    // Check same-origin iframe target element
    const iframeDoc = sourceCanvas.current?.getDocument?.();
    const targetEl = e.desktop ? null : findSourceElementInDocument(iframeDoc, actualSelection);
    const pendingDirect = pendingDirectStyleRef.current[key];
    const initialTargetStyle =
      pendingDirect && pendingDirect.targetEl === targetEl
        ? pendingDirect.initialStyle
        : (targetEl?.getAttribute('style') ?? null);
    const node = elementRefs.current[key];
    if (node && !previewOwnsDrag) {
      node.style.setProperty('transition', 'none', 'important');
      node.style.willChange = 'transform, width, height';
    }
    if (targetEl && !bridgeSyncLockRef.current) {
      targetEl.style.setProperty('transition', 'none', 'important');
      targetEl.style.willChange = 'width, max-width, height';
    }

    const siblings = previewOwnsDrag ? [] : collectSiblingSnapRects(key);
    const snapSession = previewOwnsDrag ? undefined : createDirectSnapSession(siblings);
    const { artboardToMain, elementToScreen, elementToArtboard, chain } = captureGestureMatrices(
      key,
      targetEl,
      zoom,
      actualSelection?.transformChain
    );
    const localFrame = chain.length > 0 ? chain[chain.length - 1] : null;
    const isNonTrivialTransform = isAffineNonTrivial(elementToArtboard);
    const elRect = targetEl?.getBoundingClientRect();
    const currentW =
      (isNonTrivialTransform
        ? targetEl
          ? targetEl.offsetWidth
          : localFrame?.width
        : elRect ? elRect.width : elementRefs.current[key]?.offsetWidth) ||
      actualSelection?.rect?.width ||
      672;
    const currentH =
      (isNonTrivialTransform
        ? targetEl
          ? targetEl.offsetHeight
          : localFrame?.height
        : elRect ? elRect.height : elementRefs.current[key]?.offsetHeight) ||
      actualSelection?.rect?.height ||
      114;
    const { offsetTop, offsetLeft } = getIframeArtboardOffset(sourceCanvas.current?.getFrame?.() ?? null);
    const startLeft = isNonTrivialTransform ? 0 : (elRect ? elRect.left + offsetLeft : wrapperLeft);
    const startTop = isNonTrivialTransform ? 0 : (elRect ? elRect.top + offsetTop : wrapperTop);

    // Synchronize selection container immediately at pointerdown
    if (!isNonTrivialTransform && elRect && sourceCanvas.current?.updateSelectionRectDirect) {
      sourceCanvas.current.updateSelectionRectDirect({
        left: startLeft,
        top: startTop,
        width: currentW,
        height: currentH,
      });
    }

    if (!e.desktop) try {
      e.currentTarget.focus({ preventScroll: true });
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch { }

    if (!e.desktop && eventShieldRef.current) {
      eventShieldRef.current.style.display = 'block';
      eventShieldRef.current.style.cursor = getComputedStyle(e.currentTarget).cursor;
    }

    if (!previewOwnsDrag) {
      setIsResizing(true);
      setResizeHandle(handle);
    }
    if (typeof window !== 'undefined') (window as any).__slightnudge_gesture_active = true;

    const widthOnlyHeight = activeCapabilities.archetype === 'text';
    const bounds = measureIntrinsicResizeBounds(targetEl, currentW, currentH, { widthOnlyHeight, isMedia: activeCapabilities.isMedia });
    const resizeLayout = admittedResize;
    const resize: NonNullable<(typeof directDragRef)['current']> = {
      type: 'resize',
      handle,
      pointerId: e.pointerId,
      capture: e.currentTarget,
      desktop: e.desktop,
      key,
      filePath: targetElem.filePath,
      startX: e.clientX,
      startY: e.clientY,
      startLeft,
      startTop,
      startWidth: e.desktop?.startWidth ?? currentW,
      startHeight: e.desktop?.startHeight ?? currentH,
      baseTranslation: { x: 0, y: 0 },
      zoom,
      siblings,
      snapSession,
      artboardToMain,
      elementToScreen,
      elementToArtboard,
      wrapperLeft,
      wrapperTop,
      isNonTrivialTransform,
      isCircleVariant: previousVariantRef.current[key] === 'circle',
      radiusGripInset: radiusGripInsetRef.current[key],
      targetEl,
      initialTargetStyle,
      outlineOnly: outlineDrag,
      resizeLayout,
      previewResize: targetEl && !outlineDrag ? createResizePreview(targetEl, captureResizePeers(targetEl)) : undefined,
      widthOnlyHeight,
      minIntrinsicWidth: Math.min(currentW, bounds.minWidth),
      minIntrinsicHeight: Math.min(currentH, bounds.minHeight),
      lockedAspect: plan.ratioLocked || (!activeCapabilities.isMedia &&
        /\baspect-(?:square|video|\[[^\]]+\])\b/.test(renderedElement.classes || actualSelection?.className || '')),
      resizeWidthProperty: plan.axis === 'width' ? resizeLayout.resize?.width : undefined,
      resizeHeightProperty: plan.axis === 'height' || plan.secondary ? resizeLayout.resize?.height : undefined,
      resizeAspectOnly: handle.length > 1 && plan.ratioLocked && !plan.secondary,
      remoteResizeSelection: targetEl ? undefined : actualSelection ?? undefined,
      selectThroughPoint,
      latestPointer: { x: e.clientX, y: e.clientY, shiftKey: e.shiftKey, altKey: e.altKey, ctrlKey: e.ctrlKey || e.metaKey, metaKey: e.metaKey },
      rafPending: false,
      moved: false,
      nextWidth: currentW,
      nextHeight: currentH,
      nextLeft: startLeft,
      nextTop: startTop,
      nextTranslation: { x: 0, y: 0 },
      token: '',
      lastClassEstimateTime: 0,
    };
    directDragRef.current = resize;
    if (!e.desktop && repositoryId && !targetEl && !resize.outlineOnly) startRawPreviewInputRef.current?.();
  };

  // Direct 60fps Corner Radius Dragging
  const startRadiusDrag = (e: CanvasPointerStart) => {
    e.stopPropagation();
    e.preventDefault();
    if (blocksReview() || undoRecoveryRef.current || directDragRef.current) return;
    if (e.button !== 0) return;

    const key = selectedLayer || 'text';
    const renderedElement = elements[key] || activeElement;
    const targetElem = renderedElement;
    const actualSelection = sourceSelections.current[key] || sourceSelection.current;

    const zoom = resolveStageScale(key);
    const iframeDoc = sourceCanvas.current?.getDocument?.();
    const targetEl = e.desktop ? null : findSourceElementInDocument(iframeDoc, actualSelection);
    const pendingDirect = pendingDirectStyleRef.current[key];
    const initialTargetStyle =
      pendingDirect && pendingDirect.targetEl === targetEl
        ? pendingDirect.initialStyle
        : (targetEl?.getAttribute('style') || null);
    if (targetEl && !bridgeSyncLockRef.current) {
      targetEl.style.setProperty('transition', 'none', 'important');
      targetEl.style.willChange = 'border-radius';
    }

    const toolbarRadius = actualSelection && e.currentTarget.closest('[data-sn-toolbar]') ? toolbarRadiusMetrics(actualSelection) : null;
    const { artboardToMain, elementToScreen, elementToArtboard } = captureGestureMatrices(
      key,
      toolbarRadius ? null : targetEl,
      zoom,
      toolbarRadius ? undefined : actualSelection?.transformChain
    );
    const isNonTrivialTransform = isAffineNonTrivial(elementToArtboard);
    const currentW = toolbarRadius?.width || (isNonTrivialTransform && targetEl?.offsetWidth) || elementRefs.current[key]?.offsetWidth || actualSelection?.rect?.width || 200;
    const currentH = toolbarRadius?.height || (isNonTrivialTransform && targetEl?.offsetHeight) || elementRefs.current[key]?.offsetHeight || actualSelection?.rect?.height || 100;
    const startLeft = actualSelection?.rect?.left || 0;
    const startTop = actualSelection?.rect?.top || 0;

    const parsedRadii = parseBorderRadius(renderedElement.borderRadius || actualSelection?.computed?.borderRadius, currentW, currentH);
    const initialR = toolbarRadius?.radius ?? Math.max(parsedRadii.tl, parsedRadii.tr, parsedRadii.br, parsedRadii.bl);
    const maxRadius = toolbarRadius?.maxRadius ?? Math.min(currentW, currentH) / 2;

    const wrapperLeft = actualSelection?.rect?.left || 0;
    const wrapperTop = actualSelection?.rect?.top || 0;

    if (!e.desktop) try {
      e.currentTarget.focus({ preventScroll: true });
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch { }

    if (!e.desktop && eventShieldRef.current) {
      eventShieldRef.current.style.display = 'block';
      eventShieldRef.current.style.cursor = toolbarRadius ? 'ew-resize' : 'crosshair';
    }
    if (typeof window !== 'undefined') (window as any).__slightnudge_gesture_active = true;

    directDragRef.current = {
      type: 'radius',
      pointerId: e.pointerId,
      capture: e.currentTarget,
      desktop: e.desktop,
      key,
      filePath: targetElem.filePath,
      startX: e.clientX,
      startY: e.clientY,
      startLeft,
      startTop,
      startWidth: e.desktop?.startWidth ?? currentW,
      startHeight: e.desktop?.startHeight ?? currentH,
      baseTranslation: { x: 0, y: 0 },
      zoom,
      siblings: [],
      artboardToMain,
      elementToScreen,
      elementToArtboard,
      wrapperLeft,
      wrapperTop,
      isNonTrivialTransform,
      targetEl,
      initialTargetStyle,
      outlineOnly: outlineDrag,
      initialRadius: initialR,
      maxRadius,
      horizontalRadiusScrub: Boolean(toolbarRadius),
      nextRadiusStep: exactRadiusStep(initialR, maxRadius, Boolean(toolbarRadius)),
      latestPointer: { x: e.clientX, y: e.clientY, shiftKey: e.shiftKey, altKey: e.altKey, ctrlKey: e.ctrlKey || e.metaKey, metaKey: e.metaKey },
      rafPending: false,
      moved: false,
      nextWidth: currentW,
      nextHeight: currentH,
      nextLeft: startLeft,
      nextTop: startTop,
      nextTranslation: { x: 0, y: 0 },
      token: '',
      lastClassEstimateTime: 0,
    };
  };

  // Direct 60fps Vertical Font Size Scrubbing (press and drag up/down)
  const startFontSizeScrub = (e: CanvasPointerStart) => {
    if (e.button !== 0) return;
    if (blocksReview() || undoRecoveryRef.current || directDragRef.current) return;
    e.preventDefault();
    e.stopPropagation();

    const key = selectedLayer || 'text';
    const renderedElement = elements[key] || activeElement;
    const actualSelection = sourceSelections.current[key] || sourceSelection.current;
    const zoom = resolveStageScale(key);
    const iframeDoc = sourceCanvas.current?.getDocument?.();
    const targetEl = e.desktop ? null : findSourceElementInDocument(iframeDoc, actualSelection);
    const pendingDirect = pendingDirectStyleRef.current[key];
    const initialTargetStyle =
      pendingDirect && pendingDirect.targetEl === targetEl
        ? pendingDirect.initialStyle
        : (targetEl?.getAttribute('style') || null);
    if (targetEl && !bridgeSyncLockRef.current) {
      targetEl.style.setProperty('transition', 'none', 'important');
      targetEl.style.willChange = 'font-size';
    }
    const computedFont = targetEl ? getComputedStyle(targetEl).fontSize : (actualSelection?.computed?.fontSize || '16px');
    const parsedComputedPx = Math.round(parseFloat(computedFont));
    const initialStep = Number.isFinite(parsedComputedPx) && parsedComputedPx > 0
      ? exactFontSizeStep(parsedComputedPx)
      : findNearestFontSizeStep(computedFont || renderedElement.classes);

    const { artboardToMain, elementToScreen, elementToArtboard } = captureGestureMatrices(
      key,
      targetEl,
      zoom,
      actualSelection?.transformChain
    );

    const startW = elementRefs.current[key]?.offsetWidth || actualSelection?.rect?.width || 200;
    const startH = elementRefs.current[key]?.offsetHeight || actualSelection?.rect?.height || 40;
    const startLeft = actualSelection?.rect?.left || 0;
    const startTop = actualSelection?.rect?.top || 0;

    if (!e.desktop) try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch { }

    if (!e.desktop && eventShieldRef.current) {
      eventShieldRef.current.style.display = 'block';
      eventShieldRef.current.style.cursor = 'ns-resize';
    }
    if (typeof window !== 'undefined') (window as any).__slightnudge_gesture_active = true;

    directDragRef.current = {
      type: 'fontSize',
      pointerId: e.pointerId,
      capture: e.currentTarget,
      desktop: e.desktop,
      key,
      filePath: renderedElement.filePath,
      startX: e.clientX,
      startY: e.clientY,
      startLeft,
      startTop,
      startWidth: startW,
      startHeight: startH,
      baseTranslation: { x: 0, y: 0 },
      zoom,
      siblings: [],
      artboardToMain,
      elementToScreen,
      elementToArtboard,
      wrapperLeft: startLeft,
      wrapperTop: startTop,
      targetEl,
      initialTargetStyle,
      outlineOnly: outlineDrag,
      initialFontSizeStep: initialStep,
      nextFontSizeStep: initialStep,
      ...(!e.desktop && { selectThroughPoint: { x: e.clientX, y: e.clientY } }),
      latestPointer: { x: e.clientX, y: e.clientY, shiftKey: e.shiftKey, altKey: e.altKey, ctrlKey: e.ctrlKey || e.metaKey, metaKey: e.metaKey },
      rafPending: false,
      moved: false,
      nextWidth: startW,
      nextHeight: startH,
      nextLeft: startLeft,
      nextTop: startTop,
      nextTranslation: { x: 0, y: 0 },
      token: '',
      lastClassEstimateTime: 0,
    };
  };

  const handleRadiusKeyDown = (e: Pick<React.KeyboardEvent, 'key' | 'shiftKey' | 'repeat' | 'currentTarget' | 'preventDefault' | 'stopPropagation'>) => {
    if (!['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.repeat || directDragRef.current || blocksReview() || undoRecoveryRef.current || !selectedLayer) return;

    const key = selectedLayer;
    const actualSel = sourceSelections.current[key] || sourceSelection.current;
    const currentEl = elements[key] || activeElement;
    const explicitScope = activeBreakpoint || activeVariant || '';
    const increasing = e.key === 'ArrowUp' || e.key === 'ArrowRight';
    let scope = explicitScope;
    let nextStep: NamedRadiusStep;
    if (actualSel && e.currentTarget.closest('[data-sn-toolbar]')) {
      const { radius, maxRadius } = toolbarRadiusMetrics(actualSel);
      const increment = e.shiftKey ? 10 : 1;
      const nextRadius = e.key === 'Home' ? 0 : e.key === 'End' ? maxRadius : radius + (increasing ? increment : -increment);
      nextStep = exactRadiusStep(nextRadius, maxRadius, true);
      if (nextStep.px === radius) return;
      scope = resolveEffectiveStyleScopeRef.current(currentEl.classes, 'borderRadius', explicitScope);
    } else {
      const currentToken = currentEl.borderRadius || actualSel?.computed.borderRadius || 'rounded-none';
      let index = RADIUS_SCALE_STEPS.findIndex(step => step.token === currentToken);
      if (index < 0) {
        const width = elementRefs.current[key]?.offsetWidth || actualSel?.rect.width || 100;
        const height = elementRefs.current[key]?.offsetHeight || actualSel?.rect.height || 100;
        const { tl, tr, br, bl } = parseBorderRadius(currentToken, width, height);
        const nearest = findNearestRadiusStep(Math.max(tl, tr, br, bl), Math.min(width, height) / 2);
        index = RADIUS_SCALE_STEPS.indexOf(nearest);
      }
      const last = RADIUS_SCALE_STEPS.length - 1;
      const nextIndex = e.key === 'Home' ? 0 : e.key === 'End' ? last : Math.max(0, Math.min(last, index + (increasing ? 1 : -1)));
      nextStep = RADIUS_SCALE_STEPS[nextIndex];
    }

    const targetElem = currentEl;
    const prevSnapshot = targetElem ? { ...targetElem } : null;

    // Optimistically update elements state
    setElements(prev => {
      const el = prev[key];
      if (!el) return prev;
      const newClasses = replaceScopedUtilityToken(
        el.classes,
        scope,
        token => /^rounded(?:-none|-sm|-md|-lg|-xl|-2xl|-3xl|-full|-\[[^\]]+\])?$/.test(token),
        nextStep.token && nextStep.token !== 'rounded-none' ? nextStep.token : null
      );
      return {
        ...prev,
        [key]: {
          ...el,
          borderRadius: nextStep.token,
          classes: newClasses,
        },
      };
    });

    void enqueueFileOperation(
      targetElem.filePath,
      async () => {
        const ok = Boolean(
          await triggerBackendPreview(
            'style',
            {
              property: 'borderRadius',
              value: nextStep.token,
              breakpoint: scope,
            },
            key,
            undefined,
            true
          )
        );
        if (!ok) {
          throw new Error('Could not save keyboard radius.');
        }
        return true;
      },
      {
        onRollback: () => {
          if (prevSnapshot) {
            setElements(prev => (prev[key] ? { ...prev, [key]: prevSnapshot } : prev));
          }
          showToast('Could not save keyboard radius.');
        },
      }
    ).catch(() => { });
  };

  // Backend Integration: Trigger Preview on Style/Text/Nudge/Reorder
  const latestElementsRef = useRef(elements);
  latestElementsRef.current = elements;
  const latestActiveElementRef = useRef(activeElement);
  latestActiveElementRef.current = activeElement;
  const latestScopeRef = useRef({ breakpoint: activeBreakpoint, variant: activeVariant });
  latestScopeRef.current = { breakpoint: activeBreakpoint, variant: activeVariant };
  const resolveEffectiveStyleScope = useCallback((classes: string, property: string, explicitScope: string) => {
    if (explicitScope) return explicitScope;
    if (!usesDrafts || !responsiveScopes.length) return '';
    const effectiveWidth = (actualViewportWidth > 0 ? actualViewportWidth : null) ?? viewportWidth ?? 1440;
    const matchers: Record<string, RegExp> = {
      fontSize: /^text-(?:xs|sm|base|lg|xl|[2-9]xl|\[\d+(?:\.\d+)?(?:px|rem|em)\]|\[length:[^\]]+\])$/,
      width: /^w-(?:\d+(?:\.\d+)?|px|full|screen|svw|dvw|lvw|min|max|fit|auto|1\/2|1\/3|2\/3|1\/4|3\/4|\[[^\]]+\])$/,
      maxWidth: /^max-w-(?:none|xs|sm|md|lg|xl|[2-7]xl|full|min|max|fit|prose|screen-(?:sm|md|lg|xl|2xl)|\[[^\]]+\])$/,
      height: /^h-(?:\d+(?:\.\d+)?|px|full|screen|svh|dvh|lvh|min|max|fit|\[[^\]]+\])$/,
      minHeight: /^min-h-(?:\d+(?:\.\d+)?|px|full|screen|svh|dvh|lvh|min|max|fit|\[[^\]]+\])$/,
      borderRadius: /^rounded(?:-none|-sm|-md|-lg|-xl|-2xl|-3xl|-full|-\[[^\]]+\])?$/,
      padding: /^p-(?:\d+(?:\.\d+)?|px|\[[^\]]+\])$/,
    };
    const matcher = matchers[property];
    if (!matcher) return '';
    const tokens = classes.split(/\s+/).map(t => t.replace(/^!|!$/g, '')).filter(Boolean);
    const matchingScopes = responsiveScopes
      .filter(s => effectiveWidth >= s.minWidth)
      .sort((a, b) => a.minWidth - b.minWidth);
    let winning = '';
    for (const s of matchingScopes) {
      const prefix = `${s.name}:`;
      if (tokens.some(t => t.startsWith(prefix) && !t.slice(prefix.length).includes(':') && matcher.test(t.slice(prefix.length)))) {
        winning = s.name;
      }
    }
    return winning;
  }, [usesDrafts, responsiveScopes, actualViewportWidth, viewportWidth]);
  const resolveEffectiveStyleScopeRef = useRef(resolveEffectiveStyleScope);
  resolveEffectiveStyleScopeRef.current = resolveEffectiveStyleScope;
  const triggerBackendPreview = useCallback(
    async (
      kind: 'style' | 'inline-style' | 'stylesheet-style' | 'class-token' | 'text' | 'text-span' | 'list-data' | 'nudge' | 'reorder' | 'reparent' | 'move' | 'image' | 'action' | 'icon' | 'component' | 'variant-prop' | 'duplicate' | 'delete' | 'wrap' | 'insert',
      payload: Record<string, any>,
      layerKeyOverride?: string,
      commitVisual?: () => void,
      background = false,
      beforeBridgePreview?: () => void,
      optimisticMeta?: { baselineElement: typeof activeElement; seq: number; afterBridgePreview?: () => void },
      styleIntentId?: number,
    ): Promise<boolean | undefined> => {
      if (draftUnavailable) return false;
      const draftDocument = currentBridgeDocRef.current;
      if (background && directDragRef.current) await waitForActiveDragEnd();
      if (directDragRef.current) return;
      if (background && usesDrafts && (!sourceReadyRef.current || currentBridgeDocRef.current !== draftDocument)) {
        showToast('The preview reconnected before this edit could be staged. Try the edit again.');
        return false;
      }
      if (!background && (operationRef.current || draftReplayPromise.current || blocksReview() || undoRecoveryRef.current)) {
        showToast(undoRecoveryRef.current ? 'Check Undo status before making another change.' : reviewNotice);
        return;
      }
      const isStructuralOp = ['insert', 'duplicate', 'delete', 'wrap'].includes(kind);
      if (isStructuralOp && usesDrafts && (inlineCommittingRef.current || getFileQueueStatus().inFlight)) {
        showToast('Wait for the pending draft updates before changing page structure.');
        return false;
      }
      if ((kind === 'reorder' || kind === 'reparent') && !usesDrafts) {
        showToast('Open the editing window to arrange source elements.');
        return;
      }
      const activeKey = layerKeyOverride || selectedLayer;
      if (!activeKey && kind !== 'insert') return;
      const renderedElement = activeKey
        ? optimisticMeta?.baselineElement || latestElementsRef.current[activeKey]
        : activeElement;
      if (!renderedElement) { showToast('Select the source element again before editing.'); return; }
      const owner = kind === 'component' ? payload.owner as import('@/lib/slightnudge/component-ownership').ComponentOwner | undefined : undefined;
      const selectedSourceElement = activeKey && !owner ? sourceSelections.current[activeKey] : undefined;
      const confirmedClassName = selectedSourceElement?.className ?? renderedElement.classes;
      let targetElem = owner
        ? { ...renderedElement, filePath: owner.filePath, line: owner.line, column: owner.column, tag: owner.tagName, id: '' }
        : activeKey
          ? { ...renderedElement, classes: confirmedClassName }
          : { ...renderedElement, filePath: selectedPage.file, line: 0, column: 0, id: '', tag: 'section', classes: '' };
      const targetSelection = activeKey && !owner ? {
        path: targetElem.filePath, line: targetElem.line, column: targetElem.column,
        tagName: targetElem.tag.split('.')[0], revision: targetElem.revision, instance: targetElem.instance,
        itemIndex: selectedSourceElement?.itemIndex, itemVariant: selectedSourceElement?.itemVariant,
      } : undefined;
      const targetInspectionKey = sourceInspectionKey(repositoryId, targetSelection);
      const verifiedInspection = targetInspectionKey ? inspectionCache.peek(targetInspectionKey) ?? inspectionCache.peek(`${targetInspectionKey}:location`) : undefined;
      const draftFilePath = kind === 'stylesheet-style'
        ? (typeof payload.stylesheetPath === 'string' && payload.stylesheetPath) || (activeKey ? cssTargetPathsRef.current[activeKey] : undefined) || targetElem.filePath
        : targetElem.filePath;
      if (usesDrafts && !background && !isStructuralOp) {
        // All draft writers must start from the latest verified revision of this file.
        return enqueueFileOperation(draftFilePath, () => {
          if (!sourceReadyRef.current || currentBridgeDocRef.current !== draftDocument) {
            showToast('The preview reconnected before this edit could be staged. Try the edit again.');
            return Promise.resolve(false);
          }
          return triggerBackendPreview(kind, payload, activeKey ?? undefined, commitVisual, true, beforeBridgePreview, optimisticMeta, styleIntentId);
        }).catch(() => false);
      }
      const fileHead = draftHeads(reviewRef.current)[draftFilePath];
      if (isStructuralOp) {
        if (fileHead) {
          showToast('Save or discard staged changes before inserting, wrapping, duplicating, or deleting elements.');
          return;
        }
      }
      if (usesDrafts && !fileHead && Object.keys(draftHeads(reviewRef.current)).length >= 16) {
        showToast('This change set already contains 16 files. Save it before editing another source file.');
        return;
      }
      const snapshot = { element: { ...renderedElement }, order: [...childOrder] };
      if (!background) {
        operationRef.current = true;
        setBusy(true);
      }
      let finishDraftCommit: (() => void) | undefined;
      try {
        if (kind === 'list-data') {
          const selected = activeKey ? sourceSelections.current[activeKey] : undefined;
          const canvas = sourceCanvas.current;
          if (!canvas || !selected || selected.itemIndex !== payload.itemIndex || selected.itemVariant !== payload.itemVariant || !verifiedInspection?.listData || !selected.instance) throw new Error('Select the item value again.');
          await canvas.command('verify', selected, { expectedText: payload.expectedText, expectedItemVariant: payload.itemVariant });
        }
        if (isStructuralOp) {
          if (repositoryId && targetSelection?.instance) {
            const inspection = targetInspectionKey ? await inspectImportedSelection(targetSelection, targetInspectionKey) : undefined;
            if (!inspection?.directEdit) {
              showToast(inspection?.reason || 'This component’s structure can only be changed when its use is verified.');
              return;
            }
          }
          const result = await previewEditAPI({
            ...(repositoryId ? { repositoryId, sourcePath: targetElem.filePath } : {}),
            kind,
            filePath: targetElem.filePath,
            ...(activeKey ? {
              line: targetElem.line,
              column: targetElem.column,
              elementId: targetInspectionKey ? undefined : targetElem.id,
              tagName: targetElem.tag.split('.')[0],
              className: targetElem.classes,
              sourceRevision: targetSelection?.revision,
            } : {}),
            ...payload,
          });
          if (!result.success || !result.id) {
            showToast(`⚠️ ${result.refusalReason || result.error || 'Operation refused'}`);
            return false;
          }
          const applied = await applyEditAPI(result.id, repositoryId ? { repositoryId, sourcePath: targetElem.filePath } : {});
          if (!applied.success) {
            await discardEditAPI(result.id).catch(() => { });
            showToast(`⚠️ ${applied.error || 'Could not apply source edit.'}`);
            return false;
          }
          appliedSnapshots.current.push({
            id: result.id, editId: applied.editId, filePath: result.filePath, line: result.line ?? targetElem.line,
            layerKey: activeKey || 'root', snapshot: { element: targetElem, order: [...childOrder] },
            draftBase: activeKey ? { [activeKey]: targetElem } : {},
            summary: result.summary || kind, oldValue: result.oldValue || '', newValue: result.newValue || '',
          });
          if (kind === 'delete') {
            setSelectedLayerState(null);
            setSelectedLayers([]);
            sourceSelection.current = null;
          }
          const msg = kind === 'insert'
            ? `Inserted ${payload.presetName || 'element'}.`
            : kind === 'duplicate'
              ? 'Element duplicated.'
              : kind === 'delete'
                ? 'Element deleted.'
                : 'Element wrapped in container.';
          showToast(msg);
          try { await sourceCanvas.current?.reload(); } catch { }
          return true;
        }
        const inspection = { found: true, safeToEdit: true, textEditable: true, tagName: targetElem.tag.split('.')[0], line: targetElem.line, column: targetElem.column, reason: undefined, textReason: undefined };
        if (!repositoryId && targetElem.id && inspection.found && inspection.safeToEdit && inspection.tagName === targetElem.tag.split('.')[0]) {
          targetElem = { ...targetElem, line: inspection.line!, column: inspection.column! };
        }
        if (!inspection.found || !inspection.safeToEdit ||
          inspection.tagName !== targetElem.tag.split('.')[0] ||
          inspection.line !== targetElem.line || inspection.column !== targetElem.column) {
          showToast(inspection.reason || 'The source target could not be verified. Nothing was changed.');
          return;
        }
        if (kind === 'text' && !inspection.textEditable) {
          showToast(inspection.textReason || 'This text is not a literal at this source location. Nothing was changed.');
          return;
        }
        const state = kind === 'text' || kind === 'list-data' || kind === 'class-token' ? '' : typeof payload.breakpoint === 'string' ? payload.breakpoint : activeBreakpoint || activeVariant;
        if (!['', 'hover', 'focus', 'focus-visible', 'active', 'dark'].includes(state) && !responsiveScopes.some(scope => scope.name === state)) {
          showToast('This breakpoint cannot yet be previewed precisely. Nothing was changed.');
          return;
        }
        if (state && kind !== 'style') {
          showToast('Text, spacing, and structural edits use the Default state. Select Default first.');
          return;
        }
        const importedScopeSupported = !state || (usesDrafts && (
          responsiveScopes.some(scope => scope.name === state) ||
          ['hover', 'focus', 'focus-visible', 'active', 'dark'].includes(state)
        ));
        if (repositoryId && (!importedScopeSupported || kind === 'move' && !usesDrafts)) {
          showToast('This live-page operation is not yet visually verified. Nothing was changed.');
          return;
        }
        const verifiedTargetLayout = Boolean(targetSelection && inspectionCache.hasDirectLayout(repositoryId, targetSelection));
        // The preview API checks the current component callers before staging this drag.
        const layoutDrag = background && (kind === 'move' || kind === 'style' && Boolean(payload.resizeAxis));
        const pendingLayoutProof = layoutDrag && viteSourceProject && activeKey &&
          verifiedInspection?.directEdit === undefined && !verifiedInspection?.repeated &&
          verifiedInspection?.code !== 'SOURCE_CHANGED' && (!verifiedInspection?.found || verifiedInspection.safeToEdit) &&
          canPreviewViteLayout(sourceSelections.current[activeKey], kind === 'style');
        const directDefinition = Boolean(usesDrafts && kind !== 'component' && targetInspectionKey && targetInspectionKey !== refusedDefinitionKey &&
          (pendingLayoutProof || canPreviewDirectDefinition(targetSelection, verifiedInspection, verifiedTargetLayout) || kind === 'text' && verifiedInspection?.directTextEdit || kind === 'list-data' && verifiedInspection?.listData));
        const explicitDefinition = activeKey && definitionStyleKey === activeKey && !directDefinition && ['style', 'text', 'nudge', 'move'].includes(kind);
        const result = await previewEditAPI({
          ...(usesDrafts ? { draft: true, parentPreviewId: fileHead?.id } : {}),
          ...(repositoryId ? { repositoryId, sourcePath: targetElem.filePath } : {}),
          kind,
          filePath: targetElem.filePath,
          instance: explicitDefinition ? undefined : renderedElement.instance,
          directDefinition,
          line: targetElem.line,
          column: targetElem.column,
          elementId: targetInspectionKey ? undefined : targetElem.id,
          tagName: targetElem.tag.split('.')[0],
          className: targetElem.classes,
          sourceRevision: targetSelection?.revision,
          ...payload,
          breakpoint: state,
          preferDarkFill: usesDrafts && !state && kind === 'style' && payload.property === 'backgroundColor'
            && selectedSourceElement?.prefersDark === true,
        });

        if (result.responsiveScopes) setResponsiveScopes(result.responsiveScopes);
        const verifyRenderedStyle = async (selection?: SourceSelection) => {
          if (!sourceCanvas.current || !selection || !result.utilities?.length || !result.css) return false;
          const verified = await sourceCanvas.current.command('verify-style', selection, {
            utilities: result.utilities,
            probeCss: result.css,
            responsiveMedia: result.responsiveMedia,
            ...(kind === 'text-span' ? { range: { start: payload.start, end: payload.end, text: payload.selectedText } } : {}),
          });
          return verified?.styleVerified === true;
        };
        if (result.success && result.changed === false) {
          beforeBridgePreview?.();
          if (kind === 'move' && styleIntentId !== undefined) sourceCanvas.current?.sendStyleIntent(styleIntentId);
          if (activeKey && pendingOverlayResetKeyRef.current === activeKey) {
            pendingOverlayResetKeyRef.current = null;
          }
          if (activeKey) resetOverlayNode(activeKey);
          try {
            const verified = await verifyRenderedStyle(activeKey ? sourceSelections.current[activeKey] : undefined);
            showToast(verified ? 'The preview already shows this value.' : 'No source change was staged.');
          } catch (error) {
            showToast(error instanceof Error ? error.message : 'The preview could not verify this value.');
            return false;
          }
          return true;
        }
        if (result.success && (result.id || result.draftClean)) {
          // Preparing source can overlap across files. Applying a preview
          // replaces the canvas CSS, so compose it from the latest draft.
          const previousCommit = draftCommitTailRef.current;
          draftCommitTailRef.current = new Promise<void>(resolve => { finishDraftCommit = resolve; });
          await previousCommit;
          if (!result.layoutDeclarations && kind !== 'inline-style' && kind !== 'stylesheet-style' && kind !== 'text' && kind !== 'text-span' && kind !== 'list-data' && kind !== 'image' && kind !== 'action' && kind !== 'icon' && kind !== 'component' && kind !== 'reorder' && kind !== 'reparent' && kind !== 'duplicate' && kind !== 'delete' && kind !== 'wrap' && typeof result.newClassName !== 'string') {
            if (result.id) await discardEditAPI(result.id);
            showToast('The complete source styles could not be verified. Nothing was changed.');
            return;
          }
          const actualSelection = (activeKey ? sourceSelections.current[activeKey] : undefined) || sourceSelection.current;
          const composedTargetPath = result.targetSourcePath || draftFilePath;
          const otherPatches = Object.values(draftHeads(reviewRef.current)).filter(head => editPath(head) !== composedTargetPath).flatMap(head => head.renderPatches || []);
          const composedPatches = [...otherPatches, ...(result.renderPatches || [])];
          let rendered: SourceSelection | undefined;
          let bridgePreviewApplied = false;
          let resumeOtherPendingStyles: (() => void) | null = null;
          let pendingRestoredInBridge = false;
          const requireDraftDocument = () => {
            if (usesDrafts && (!sourceReadyRef.current || currentBridgeDocRef.current !== draftDocument)) {
              throw new Error('The preview reconnected before this edit was verified. Try the edit again.');
            }
          };
          try {
            await waitForActiveDragEnd();
            requireDraftDocument();
            if (!sourceCanvas.current || !actualSelection) throw new Error('Select the actual source element again.');
            const classArgument = result.renderPatches?.some(patch => patch.classArgument
              && patch.before.path === actualSelection.path
              && (patch.before.elementId ? patch.before.elementId === actualSelection.elementId
                : patch.before.line === actualSelection.line && patch.before.column === actualSelection.column));
            if (kind !== 'text' && kind !== 'text-span' && !classArgument && typeof result.oldClassName === 'string' && !sourceClassesMatch(actualSelection.className, result.oldClassName)) throw new Error('Rendered classes differ from the source. Select a stable source element.');
            const restorePatches = kind === 'image' || kind === 'action' || kind === 'icon' || kind === 'component' || kind === 'list-data' || kind === 'text-span' || kind === 'text' && Boolean(payload.textSegments);
            const willUseRestore = restorePatches || ((kind === 'reorder' || kind === 'reparent') && result.draftClean);
            const activePendingStyle = activeKey ? pendingDirectStyleRef.current[activeKey] : undefined;
            const passRestoreToBridge = Boolean(!willUseRestore && activePendingStyle?.targetEl);
            const shouldSuspendOthers = Boolean(
              willUseRestore ||
              (payload.property && Object.hasOwn(sizePrefixes, payload.property))
            );
            if (!passRestoreToBridge) {
              beforeBridgePreview?.();
              if (activeKey && pendingDirectStyleRef.current[activeKey]) {
                restorePendingDirectStyle(activeKey);
              }
            }
            if (shouldSuspendOthers) resumeOtherPendingStyles = suspendOtherPendingDirectStyles(activeKey);
            bridgeSyncLockRef.current = true;
            rendered = willUseRestore ? await sourceCanvas.current.command('restore', null, {
              patches: restorePatches ? composedPatches : otherPatches,
              stagedTextTarget: kind === 'text' || kind === 'list-data' || kind === 'component' && commitVisual ? actualSelection : undefined,
            }) : await sourceCanvas.current.command('preview', actualSelection, {
              kind, property: kind === 'nudge' ? (payload.direction === 'left' || payload.direction === 'right' ? 'marginLeft' : 'marginTop') : payload.property,
              styleIntentId,
              ...(passRestoreToBridge && activePendingStyle ? { restoreInitialStyle: activePendingStyle.initialStyle } : {}),
              direction: kind === 'nudge' ? payload.direction : undefined,
              utility: kind === 'nudge' || kind === 'style' || kind === 'class-token' ? result.newValue || payload.value || payload.token : payload.value,
              value: kind === 'text' ? payload.value : (kind === 'inline-style' || kind === 'stylesheet-style' ? actualSelection.className : result.newClassName),
              cssProperty: result.cssProperty,
              cssValue: result.cssValue,
              layoutDeclarations: result.layoutDeclarations,
              fontUrl: payload.fontUrl || (kind === 'style' && payload.property === 'fontFamily' ? googleFontsStylesheetUrlForUtility(payload.value) || undefined : undefined),
              utilities: result.utilities,
              x: payload.x, y: payload.y, css: usesDrafts && result.renderPatches ? composedPatches.map(patch => patch.css || '').join('\n') : (result.css || result.previewCss),
              resizeAxis: payload.resizeAxis,
              probeCss: result.css || result.previewCss,
              replaceCss: usesDrafts && Boolean(result.renderPatches),
              responsiveMedia: result.responsiveMedia,
              patches: composedPatches,
            });
            bridgePreviewApplied = true;
            if (kind === 'text-span') await verifyRenderedStyle(actualSelection);
            if (passRestoreToBridge && activeKey && activePendingStyle) {
              if (pendingDirectStyleRef.current[activeKey]?.id === activePendingStyle.id) {
                delete pendingDirectStyleRef.current[activeKey];
              }
              sourceCanvas.current?.updateSelectionTransform?.(0, 0);
              pendingRestoredInBridge = true;
            }
            if (usesDrafts && result.renderPatches) {
              await waitForActiveDragEnd();
              requireDraftDocument();
              const checked = await sourceCanvas.current.command('check', actualSelection, { patches: composedPatches });
              if (checked?.renderPatches) { const owned = result.renderPatches; result.renderPatches = checked.renderPatches.filter(patch => owned.some(candidate => candidate.before.path === patch.before.path && candidate.before.line === patch.before.line && candidate.before.column === patch.before.column && candidate.before.elementId === patch.before.elementId && candidate.before.itemIndex === patch.before.itemIndex)); }
              if (kind === 'list-data' && checked?.path && sourceKey(checked) === activeKey) rendered = checked;
            }
          } catch (error) {
            bridgeSyncLockRef.current = false;
            if (!pendingRestoredInBridge) beforeBridgePreview?.();
            if (result.id) await discardEditAPI(result.id);
            if (usesDrafts && bridgePreviewApplied) {
              if (!sourceReadyRef.current) {
                needsDraftReplay.current = Object.keys(draftHeads(reviewRef.current)).length > 0;
              } else {
                const replayed = await replaySourceDraft(reviewRef.current, { preferCachedPatches: true });
                if (replayed === 'failed') {
                  if (sourceReadyRef.current) {
                    reloadPreview();
                    setSelectedLayerState(null);
                    setSelectedLayers([]);
                  } else {
                    needsDraftReplay.current = Object.keys(draftHeads(reviewRef.current)).length > 0;
                  }
                }
              }
            } else if (!usesDrafts) {
              reloadPreview(); setSelectedLayerState(null); setSelectedLayers([]);
            }
            throw error;
          } finally {
            bridgeSyncLockRef.current = false;
            resumeOtherPendingStyles?.();
            optimisticMeta?.afterBridgePreview?.();
          }
          if (!state) commitVisual?.();
          if (rendered && activeKey) {
            sourceSelections.current[activeKey] = rendered;
            if (activeKey === selectedLayer) {
              setSelectedTextOverflows(Boolean(rendered.textOverflowsBox));
            }
            if (sourceSelection.current && sourceKey(sourceSelection.current) === activeKey) {
              sourceSelection.current = rendered;
              sourceCanvas.current?.updateSelectionRect?.(rendered.rect);
            }
          }
          const isStaleOptimistic = activeKey ? (optimisticMeta !== undefined && optimisticStyleSeqRef.current[activeKey] !== optimisticMeta.seq) : false;
          if (kind === 'text-span' && activeKey && typeof result.spanClassName === 'string') {
            const nextSpanClassName = result.spanClassName;
            setInlineTextRange(prev => prev && prev.key === activeKey ? { ...prev, spanClassName: nextSpanClassName } : prev);
          }
          if (!isStaleOptimistic && activeKey) {
            setElements(previous => ({
              ...previous, [activeKey]: {
                ...previous[activeKey], ...(rendered ? elementFromSource(rendered) : {}),
                classes: rendered?.className ?? result.newClassName ?? previous[activeKey].classes,
                text: kind === 'text' ? payload.value : rendered?.textContent ?? previous[activeKey].text,
              }
            }));
          }
          if (activeKey && pendingOverlayResetKeyRef.current === activeKey) {
            setOverlayResetTick(tick => tick + 1);
          }
          if (usesDrafts && !draftRef.current) storeDraft({ version: 1, frames: [{ elements, order: childOrder, edit: null }], cursor: 0 });
          if (usesDrafts) captureDraftRef.current = true;
          const touchedKeys = new Set([...(activeKey ? [activeKey] : []), ...(draftRef.current?.frames.slice(1).flatMap(frame => frame.edit ? [frame.edit.layerKey] : []) || [])]);
          const draftBase = Object.fromEntries([...touchedKeys].map(key => [key, draftRef.current?.frames[0].elements[key] || elements[key]]).filter(([, value]) => Boolean(value)));
          if (kind === 'stylesheet-style' && activeKey && result.targetSourcePath) {
            cssTargetPathsRef.current[activeKey] = result.targetSourcePath;
          }
          const nextHead: PendingEdit | null = result.draftClean ? null : {
            ownerPath: result.ownerPath || result.targetSourcePath || (owner ? owner.filePath : undefined),
            renderPatches: result.renderPatches,
            sourceTargets: result.sourceTargets,
            draftBase: usesDrafts ? draftBase : undefined,
            sourceSelection: actualSelection || undefined,
            sourceText: kind === 'text',
            layerKey: activeKey || 'root',
            snapshot,
            id: result.id!,
            summary: result.summary || `${payload.property || kind} modified`,
            oldValue: result.oldValue || '',
            newValue: result.newValue || '',
            oldClassName: result.oldClassName,
            newClassName: result.newClassName,
            filePath: result.filePath,
            line: result.line || targetElem.line,
          };
          const nextComposedReview = usesDrafts ? composeDraft(reviewRef.current, composedTargetPath, nextHead) : nextHead;
          setReview(nextComposedReview);
          if (usesDrafts) {
            syncedBridgeStateRef.current = { documentId: currentBridgeDocRef.current, draftSignature: getDraftSignature(nextComposedReview) };
          }
          return true;
        } else {
          if (usesDrafts && result.code === 'PREVIEW_EXPIRED' && fileHead?.id === draftHeads(reviewRef.current)[draftFilePath]?.id) {
            markDraftUnavailable();
            return false;
          }
          if (directDefinition && targetInspectionKey && result.code === 'COMPONENT_OWNERSHIP_UNVERIFIED') setRefusedDefinitionKey(targetInspectionKey);
          showToast(`⚠️ ${result.refusalReason || result.error || 'Edit refused'}`);
        }
      } catch (err: any) {
        showToast(`⚠️ ${err?.message || 'Could not prepare preview'}`);
      } finally {
        finishDraftCommit?.();
        if (!background) {
          setBusy(false);
          operationRef.current = false;
        }
        if (queuedSelectionRef.current !== undefined) {
          const key = queuedSelectionRef.current; queuedSelectionRef.current = undefined;
          setSelectedLayerState(key);
          setSelectedLayers(key ? [key] : []);
          if (key && sourceSelections.current[key]) { sourceSelection.current = sourceSelections.current[key]; void sourceCanvas.current?.command('select', sourceSelections.current[key]).catch(() => { }); }
        }
        if (queuedNudgeRef.current !== null) {
          const nudge = queuedNudgeRef.current;
          queuedNudgeRef.current = null;
          nudgeTranslation(nudge.dir, nudge.step);
        }
      }
    },
    [activeBreakpoint, activeVariant, activeElement, elements, selectedLayer, selectedPage, childOrder, repositoryId, usesDrafts, responsiveScopes, definitionStyleKey, refusedDefinitionKey, inspectionCache, inspectImportedSelection, waitForActiveDragEnd, viteSourceProject, draftUnavailable]
  );
  const triggerBackendPreviewRef = useRef(triggerBackendPreview);
  triggerBackendPreviewRef.current = triggerBackendPreview;

  // 60fps Unified Direct Manipulation Pointer Engine
  useEffect(() => {
    let animationId = 0;

    const applyGuidesToOverlay = (_guides: readonly GuideLine[], _artboardToMain: Matrix2D, _moved: boolean) => {
      if (guideVRef.current) guideVRef.current.style.display = 'none';
      if (guideHRef.current) guideHRef.current.style.display = 'none';
    };

    const syncAxisAlignedOutline = (
      gesture: NonNullable<typeof directDragRef.current>,
      width: number,
      height: number,
      fontSizePxOverride?: number
    ) => {
      const overlayNode = elementRefs.current[gesture.key];
      const haloEl = outlineHaloRef.current[gesture.key];
      const accentEl = outlineAccentRef.current[gesture.key];
      if (haloEl && accentEl) {
        haloEl.style.transition = 'none';
        accentEl.style.transition = 'none';
      }
      const renderedElem = latestElementsRef.current[gesture.key] || latestActiveElementRef.current;
      const liveCss = gesture.targetEl ? getComputedStyle(gesture.targetEl) : null;
      const radii = gesture.type !== 'radius' && liveCss
        ? parseBorderRadius(
          {
            topLeft: liveCss.borderTopLeftRadius,
            topRight: liveCss.borderTopRightRadius,
            bottomRight: liveCss.borderBottomRightRadius,
            bottomLeft: liveCss.borderBottomLeftRadius,
          },
          width,
          height
        )
        : parseBorderRadius(renderedElem.borderRadius, width, height);
      const fontSizePx =
        fontSizePxOverride ??
        (parseFloat(liveCss ? liveCss.fontSize : (sourceSelections.current[gesture.key]?.computed?.fontSize || '16')) || 16);
      const hasBoxChrome = Boolean(
        liveCss &&
        ((liveCss.backgroundColor && liveCss.backgroundColor !== 'rgba(0, 0, 0, 0)' && liveCss.backgroundColor !== 'transparent') ||
          parseFloat(liveCss.borderTopWidth || '0') > 0 ||
          parseFloat(liveCss.borderRightWidth || '0') > 0 ||
          parseFloat(liveCss.borderBottomWidth || '0') > 0 ||
          parseFloat(liveCss.borderLeftWidth || '0') > 0)
      );
      const isTextDrag = !hasBoxChrome && (previousVariantRef.current[gesture.key] === 'text' || gesture.widthOnlyHeight || gesture.type === 'fontSize');
      const padDragX = isTextDrag ? Math.max(4, Math.ceil(fontSizePx * 0.06)) : 2;
      const padDragY = isTextDrag ? Math.max(4, Math.ceil(fontSizePx * 0.1)) : 2;
      if (haloEl && accentEl) {
        const outline = roundedSelectionOutline(width, height, radii, padDragX, padDragY);
        haloEl.setAttribute('d', outline.path);
        accentEl.setAttribute('d', outline.path);
        if (overlayNode) positionResizeHandles(overlayNode, outline);
      }
      const arcMap = cornerArcRefs.current[gesture.key];
      if (arcMap) {
        const maxR = Math.min(width, height) / 2;
        const clampedRadii = {
          tl: Math.min(radii.tl, maxR),
          tr: Math.min(radii.tr, maxR),
          br: Math.min(radii.br, maxR),
          bl: Math.min(radii.bl, maxR),
        };
        const corners: readonly ('nw' | 'ne' | 'se' | 'sw')[] = ['nw', 'ne', 'se', 'sw'];
        for (const corner of corners) {
          const pair = arcMap[corner];
          if (!pair || (!pair.halo && !pair.accent)) continue;
          const arc = gesture.isCircleVariant
            ? buildCircleArcPath(corner, width, gesture.zoom)
            : buildCornerArcPath(corner, width, height, clampedRadii, gesture.zoom);
          if (pair.halo) {
            pair.halo.style.transition = 'none';
            pair.halo.setAttribute('d', arc.path);
          }
          if (pair.accent) {
            pair.accent.style.transition = 'none';
            pair.accent.setAttribute('d', arc.path);
          }
          const btn = handleButtonRefs.current[gesture.key]?.[corner];
          if (btn) {
            btn.style.left = `${arc.center.x}px`;
            btn.style.top = `${arc.center.y}px`;
          }
        }
      }
    };

    const commitMeasuredSelectionRect = (
      gesture: NonNullable<typeof directDragRef.current>,
      fontSizeCssOverride?: string
    ) => {
      if (!gesture.targetEl) return;
      const elBox = gesture.targetEl.getBoundingClientRect();
      if (!elBox || elBox.width <= 0 || elBox.height <= 0) return;
      const { offsetTop, offsetLeft } = getIframeArtboardOffset(sourceCanvas.current?.getFrame?.() ?? null);
      const updatedRect = {
        left: elBox.left + offsetLeft,
        top: elBox.top + offsetTop,
        width: elBox.width,
        height: elBox.height,
      };
      sourceCanvas.current?.updateSelectionRect?.(updatedRect, fontSizeCssOverride);
      const existing = sourceSelections.current[gesture.key];
      if (existing) {
        sourceSelections.current[gesture.key] = {
          ...existing,
          rect: updatedRect,
          computed: fontSizeCssOverride ? { ...existing.computed, fontSize: fontSizeCssOverride } : existing.computed,
        };
      }
      if (sourceSelection.current && sourceKey(sourceSelection.current) === gesture.key) {
        sourceSelection.current = {
          ...sourceSelection.current,
          rect: updatedRect,
          computed: fontSizeCssOverride ? { ...sourceSelection.current.computed, fontSize: fontSizeCssOverride } : sourceSelection.current.computed,
        };
      }
    };
    const sendMeasuredGesture = (key: string, styles: Record<string, number | boolean>, selection = sourceSelections.current[key]) => {
      if (!selection) return;
      sourceCanvas.current?.sendGesture?.(selection, { ...styles, measureGeometry: true });
    };
    const cancelRemoteGesture = (key: string) => {
      sourceCanvas.current?.cancelGesture(sourceSelections.current[key]);
    };

    const onTick = () => {
      const gesture = directDragRef.current;
      if (!gesture) return;
      gesture.rafPending = false;

      const p = gesture.latestPointer;
      const tagTransform = gestureFeedbackTransform(p);
      const overlayNode = elementRefs.current[gesture.key];

      if (gesture.type === 'resize' && gesture.handle) {
        const widthStyleProp = gesture.resizeWidthProperty;
        const heightStyleProp = gesture.resizeHeightProperty;
        const session = gesture.snapSession ?? (gesture.snapSession = createDirectSnapSession(gesture.siblings));
        const solved = solveCanvasResize(gesture, p, gesture.handle, session, sourceSelections.current[gesture.key]?.className);
        if (!solved) return;
        const { preserveAutoHeight, alignStart, centerHorizontally, cssWidth, cssHeight } = solved;
        let res = solved.rect;
        gesture.moved = true;
        gesture.nextWidth = solved.width;
        gesture.nextHeight = solved.height;
        gesture.resizeLimited = solved.limited;
        gesture.nextLeft = res.left;
        gesture.nextTop = preserveAutoHeight ? gesture.startTop : res.top;
        gesture.nextCssWidth = widthStyleProp ? cssWidth : undefined;
        gesture.nextCssHeight = heightStyleProp ? cssHeight : undefined;

        // Apply continuous dimensions to target element immediately so layout/text reflows smoothly in the iframe at 60fps
        if (gesture.targetEl && !gesture.outlineOnly && !bridgeSyncLockRef.current) {
          const fitted = gesture.previewResize?.({
            width: widthStyleProp && { property: widthStyleProp, value: cssWidth },
            height: heightStyleProp && { property: heightStyleProp, value: cssHeight },
            alignStart,
            centerHorizontally,
          });
          if (fitted) {
            gesture.nextCssWidth = fitted.cssWidth;
            gesture.nextCssHeight = fitted.cssHeight;
            gesture.resizeLimited ||= fitted.limited;
          }
          // Always measure actual rendered geometry so axis-aligned selection box never decouples from element!
          if (!gesture.isNonTrivialTransform) {
            const elBox = gesture.targetEl.getBoundingClientRect();
            if (elBox && elBox.width > 0 && elBox.height > 0) {
              const { offsetTop, offsetLeft } = getIframeArtboardOffset(sourceCanvas.current?.getFrame?.() ?? null);
              const liveLeft = elBox.left + offsetLeft;
              const liveTop = elBox.top + offsetTop;
              const liveW = elBox.width;
              const liveH = elBox.height;
              gesture.nextWidth = liveW;
              gesture.nextHeight = liveH;
              gesture.nextTop = liveTop;
              gesture.nextLeft = liveLeft;
              res = {
                left: liveLeft,
                top: liveTop,
                width: liveW,
                height: liveH,
                right: liveLeft + liveW,
                bottom: liveTop + liveH,
              };
              sourceCanvas.current?.updateSelectionRectDirect?.({
                left: liveLeft,
                top: liveTop,
                width: liveW,
                height: liveH,
              });
            } else {
              const liveH = gesture.targetEl.offsetHeight;
              if (liveH && liveH > 0) {
                gesture.nextHeight = liveH;
                res = { ...res, height: liveH };
              }
            }
          } else {
            const liveW = gesture.targetEl.offsetWidth || gesture.nextWidth;
            const liveH = gesture.targetEl.offsetHeight || gesture.nextHeight;
            gesture.nextWidth = liveW;
            gesture.nextHeight = liveH;
            res = { ...res, width: liveW, height: liveH, right: res.left + liveW, bottom: res.top + liveH };
          }
        } else if (!gesture.targetEl && sourceCanvas.current && !gesture.outlineOnly) {
          if (gesture.moved) {
            sendMeasuredGesture(gesture.key, {
              ...(widthStyleProp ? { [widthStyleProp]: cssWidth } : {}),
              ...(heightStyleProp ? { [heightStyleProp]: cssHeight } : {}),
              ...(centerHorizontally ? { centerHorizontally: true } : {}),
              ...(alignStart ? { alignStart: true } : {}),
            }, gesture.remoteResizeSelection);
          }
          // The preview measures the box after layout. Only that box is drawn.
          return;
        }
        // 1. Direct overlay write (transform + width/height for axis-aligned; oriented Quad for rotated/flipped/skewed)
        const haloEl = outlineHaloRef.current[gesture.key];
        const accentEl = outlineAccentRef.current[gesture.key];
        if (haloEl && accentEl) {
          haloEl.style.transition = 'none';
          accentEl.style.transition = 'none';
        }
        if (gesture.isNonTrivialTransform && gesture.elementToArtboard) {
          const wrapperOffX = -(gesture.wrapperLeft ?? 0);
          const wrapperOffY = -(gesture.wrapperTop ?? 0);
          const artboardQuad = transformRectToQuad(gesture.elementToArtboard, res);
          const wrapperQuad = transformQuadByOffset(artboardQuad, wrapperOffX, wrapperOffY);
          const outlineQuad = outsetQuad(wrapperQuad, haloEl && accentEl ? 2 : 0);
          if (haloEl && accentEl) {
            const d = buildQuadOutlinePath(outlineQuad, 0);
            haloEl.setAttribute('d', d);
            accentEl.setAttribute('d', d);
          }
          const keyRefs = handleButtonRefs.current[gesture.key];
          if (keyRefs) {
            for (const [dir, btn] of Object.entries(keyRefs)) {
              if (!btn) continue;
              const point = resizePointOnQuad(outlineQuad, dir as HandleDirection);
              btn.style.left = `${point.x}px`;
              btn.style.top = `${point.y}px`;
            }
          }
          const gripBtn = radiusGripRef.current[gesture.key];
          if (gripBtn) {
            const gripInset = gesture.radiusGripInset ?? Math.max(14 / Math.max(0.25, gesture.zoom), 14);
            const gripPt = transformPoint(gesture.elementToArtboard, {
              x: res.left + gripInset,
              y: res.top + gripInset,
            });
            gripBtn.style.left = `${gripPt.x + wrapperOffX}px`;
            gripBtn.style.top = `${gripPt.y + wrapperOffY}px`;
          }
        } else {
          if (overlayNode) {
            if (gesture.targetEl) {
              overlayNode.style.width = '100%';
              overlayNode.style.height = '100%';
              overlayNode.style.transform = '';
            } else {
              overlayNode.style.width = `${roundValue(gesture.nextWidth, 'nearest', 1)}px`;
              overlayNode.style.height = `${roundValue(gesture.nextHeight, 'nearest', 1)}px`;
              const dx = gesture.nextLeft - gesture.startLeft;
              const dy = gesture.nextTop - gesture.startTop;
              if (Math.abs(dx) > 0.1 || Math.abs(dy) > 0.1) {
                overlayNode.style.transform = `translate3d(${roundValue(dx, 'nearest', 1)}px, ${roundValue(dy, 'nearest', 1)}px, 0)`;
              } else {
                overlayNode.style.transform = '';
              }
            }
          }

          // Direct SVG outline & corner arc update
          syncAxisAlignedOutline(gesture, gesture.nextWidth, gesture.nextHeight);
        }

        // 3. Smart 1px guides transformed into <main> coordinate space (keep hidden for width-only CTA drags)
        applyGuidesToOverlay(
          preserveAutoHeight || gesture.resizeLimited ? [] : solved.guides,
          gesture.artboardToMain,
          gesture.moved
        );

        // 4. Live cursor W x H tag
        paintResizeFeedback(cursorTagRef.current, gesture.nextWidth, gesture.nextHeight, Boolean(gesture.resizeLimited), tagTransform);
      } else if (gesture.type === 'move') {
        const session = gesture.snapSession ?? (gesture.snapSession = createDirectSnapSession(gesture.siblings));
        const { moved, x: snappedX, y: snappedY } = solveCanvasMove(gesture, p, session, gesture.moveMode === 'translate');
        gesture.moved = moved;
        gesture.nextTranslation = { x: snappedX, y: snappedY };

        if (gesture.moveMode === 'translate') {
          const dx = snappedX - gesture.baseTranslation.x;
          const dy = snappedY - gesture.baseTranslation.y;
          const visualBase = gesture.visualBaseTranslation ?? gesture.baseTranslation;
          if (gesture.targetEl && !gesture.outlineOnly && !bridgeSyncLockRef.current) {
            gesture.targetEl.style.translate = `${visualBase.x + dx}px ${visualBase.y + dy}px`;
          }
          if (!gesture.targetEl && sourceCanvas.current && !gesture.outlineOnly) {
            if (gesture.moved) sendMeasuredGesture(gesture.key, { x: snappedX, y: snappedY });
          } else {
            const artboardDelta = (() => {
              if (!gesture.isNonTrivialTransform || !gesture.elementToArtboard) return { x: dx, y: dy };
              const originPt = transformPoint(gesture.elementToArtboard, { x: 0, y: 0 });
              const movedPt = transformPoint(gesture.elementToArtboard, { x: dx, y: dy });
              return { x: movedPt.x - originPt.x, y: movedPt.y - originPt.y };
            })();
            if (sourceCanvas.current?.updateSelectionTransform) {
              sourceCanvas.current.updateSelectionTransform(artboardDelta.x, artboardDelta.y);
            } else if (overlayNode) {
              overlayNode.style.transform = `translate3d(${artboardDelta.x}px, ${artboardDelta.y}px, 0)`;
            }
          }
        }

        // Keep smart guide lines hidden during Move so laser crosshairs never slice across canvas elements
        if (guideVRef.current) guideVRef.current.style.display = 'none';
        if (guideHRef.current) guideHRef.current.style.display = 'none';

        if (gesture.reorderContext && gesture.moved) {
          const ctx = gesture.reorderContext;
          const { siblingsInOrder, selfIndex, isFlexRow, isGrid } = ctx;
          ctx.prospectiveDropIndex = canvasDropIndex(gesture, snappedX - gesture.baseTranslation.x, snappedY - gesture.baseTranslation.y, ctx);
          if (ctx.prospectiveDropIndex !== null) {
            if (dropIndicatorRef.current) {
              if (ctx.prospectiveDropIndex !== null) {
                const targetSib = siblingsInOrder[ctx.prospectiveDropIndex];
                if (targetSib.rect) {
                  const targetRect = targetSib.rect;
                  const isInsertingBefore = ctx.prospectiveDropIndex <= selfIndex;
                  const indicator = dropIndicatorRef.current;

                  const isHorizontalFlow = isFlexRow || (!isGrid && Math.abs(targetRect.top - gesture.startTop) < Math.min(targetRect.height, gesture.startHeight) * 0.75);

                  if (isGrid) {
                    const isDiffRow = Math.abs(targetRect.top - gesture.startTop) > targetRect.height / 2;
                    if (isDiffRow) {
                      const insertY = isInsertingBefore ? targetRect.top - 2 : targetRect.top + targetRect.height - 2;
                      const p1 = transformPoint(gesture.artboardToMain, { x: targetRect.left, y: insertY });
                      const p2 = transformPoint(gesture.artboardToMain, { x: targetRect.left + targetRect.width, y: insertY });
                      indicator.dataset.orientation = 'horizontal';
                      indicator.style.display = 'block';
                      indicator.style.left = `${Math.round(Math.min(p1.x, p2.x))}px`;
                      indicator.style.top = `${Math.round(p1.y)}px`;
                      indicator.style.width = `${Math.round(Math.abs(p2.x - p1.x))}px`;
                      indicator.style.height = '2px';
                    } else {
                      const insertX = isInsertingBefore ? targetRect.left - 2 : targetRect.left + targetRect.width - 2;
                      const p1 = transformPoint(gesture.artboardToMain, { x: insertX, y: targetRect.top });
                      const p2 = transformPoint(gesture.artboardToMain, { x: insertX, y: targetRect.top + targetRect.height });
                      indicator.dataset.orientation = 'vertical';
                      indicator.style.display = 'block';
                      indicator.style.left = `${Math.round(p1.x)}px`;
                      indicator.style.top = `${Math.round(Math.min(p1.y, p2.y))}px`;
                      indicator.style.width = '2px';
                      indicator.style.height = `${Math.round(Math.abs(p2.y - p1.y))}px`;
                    }
                  } else if (isHorizontalFlow) {
                    const insertX = isInsertingBefore ? targetRect.left - 2 : targetRect.left + targetRect.width - 2;
                    const p1 = transformPoint(gesture.artboardToMain, { x: insertX, y: targetRect.top });
                    const p2 = transformPoint(gesture.artboardToMain, { x: insertX, y: targetRect.top + targetRect.height });
                    indicator.dataset.orientation = 'vertical';
                    indicator.style.display = 'block';
                    indicator.style.left = `${Math.round(p1.x)}px`;
                    indicator.style.top = `${Math.round(Math.min(p1.y, p2.y))}px`;
                    indicator.style.width = '2px';
                    indicator.style.height = `${Math.round(Math.abs(p2.y - p1.y))}px`;
                  } else {
                    const insertY = isInsertingBefore ? targetRect.top - 2 : targetRect.top + targetRect.height - 2;
                    const p1 = transformPoint(gesture.artboardToMain, { x: targetRect.left, y: insertY });
                    const p2 = transformPoint(gesture.artboardToMain, { x: targetRect.left + targetRect.width, y: insertY });
                    indicator.dataset.orientation = 'horizontal';
                    indicator.style.display = 'block';
                    indicator.style.left = `${Math.round(Math.min(p1.x, p2.x))}px`;
                    indicator.style.top = `${Math.round(p1.y)}px`;
                    indicator.style.width = `${Math.round(Math.abs(p2.x - p1.x))}px`;
                    indicator.style.height = '2px';
                  }

                  if (cursorTagRef.current) {
                    const sibName = targetSib.name || targetSib.tagName;
                    cursorTagRef.current.style.display = 'block';
                    cursorTagRef.current.textContent = isInsertingBefore ? `Insert before "${sibName}"` : `Insert after "${sibName}"`;
                    cursorTagRef.current.style.transform = tagTransform;
                  }
                }
              } else {
                dropIndicatorRef.current.style.display = 'none';
              }
            }
          } else if (dropIndicatorRef.current) dropIndicatorRef.current.style.display = 'none';
        }

        if (cursorTagRef.current && gesture.moved && (!gesture.reorderContext || gesture.reorderContext.prospectiveDropIndex === null)) {
          cursorTagRef.current.style.display = 'block';
          cursorTagRef.current.textContent = gesture.moveMode === 'translate'
            ? `Free Move · X ${snappedX}px · Y ${snappedY}px`
            : gesture.reorderContext ? reorderDragInstruction(gesture.reorderContext) : 'Hold Alt or Option before dragging to move freely.';
          cursorTagRef.current.style.transform = tagTransform;
        }
      } else if (gesture.type === 'radius') {
        const { moved, step: snapped, px: targetRadiusPx } = solveCanvasRadius(gesture, p,
          gesture.initialRadius ?? 0, gesture.maxRadius ?? 50, Boolean(gesture.horizontalRadiusScrub));
        gesture.moved = moved;
        gesture.nextRadiusStep = snapped;

        if (gesture.targetEl && !gesture.outlineOnly && !bridgeSyncLockRef.current) {
          gesture.targetEl.style.borderRadius = `${targetRadiusPx}px`;
        } else if (!gesture.targetEl && gesture.moved && !gesture.outlineOnly) {
          sendMeasuredGesture(gesture.key, { borderRadius: targetRadiusPx });
        }

        const haloEl = outlineHaloRef.current[gesture.key];
        const accentEl = outlineAccentRef.current[gesture.key];
        if (haloEl && accentEl && !gesture.isNonTrivialTransform && (gesture.targetEl || gesture.outlineOnly)) {
          const padX = Number(overlayNode?.getAttribute('data-base-pad-x') || 0);
          const padY = Number(overlayNode?.getAttribute('data-base-pad-y') || 0);
          const r = targetRadiusPx;
          const outline = roundedSelectionOutline(gesture.startWidth, gesture.startHeight, { tl: r, tr: r, br: r, bl: r }, padX, padY);
          haloEl.setAttribute('d', outline.path);
          accentEl.setAttribute('d', outline.path);
          if (overlayNode) positionResizeHandles(overlayNode, outline);
        }

        const gripBtn = radiusGripRef.current[gesture.key];
        if (gripBtn) {
          const gripInset = defaultRadiusGripInset(targetRadiusPx, Math.min(gesture.startWidth, gesture.startHeight), gesture.zoom);
          if (gesture.isNonTrivialTransform && gesture.elementToArtboard) {
            const gripPt = transformPoint(gesture.elementToArtboard, {
              x: gripInset,
              y: gripInset,
            });
            const wrapperOffX = gesture.startLeft - (gesture.wrapperLeft ?? gesture.startLeft);
            const wrapperOffY = gesture.startTop - (gesture.wrapperTop ?? gesture.startTop);
            gripBtn.style.left = `${gripPt.x + wrapperOffX}px`;
            gripBtn.style.top = `${gripPt.y + wrapperOffY}px`;
          } else {
            gripBtn.style.left = `${gripInset}px`;
            gripBtn.style.top = `${gripInset}px`;
          }
          const tooltip = gripBtn.querySelector(`.${reviewStyles.radiusTooltip}`);
          if (tooltip) {
            tooltip.textContent = `${Math.round(targetRadiusPx)}px`;
          }
        }

        if (cursorTagRef.current && gesture.moved) {
          cursorTagRef.current.style.display = 'block';
          const tagText = p.altKey
            ? `Radius: ${snapped.name} (${targetRadiusPx}px) [Alt per-corner not supported]`
            : `Radius: ${snapped.name} (${targetRadiusPx}px)`;
          cursorTagRef.current.textContent = tagText;
          cursorTagRef.current.style.transform = tagTransform;
        }
      } else if (gesture.type === 'fontSize' && gesture.initialFontSizeStep) {
        const { moved, step: exactStep } = solveCanvasFontSize(gesture, p, gesture.initialFontSizeStep);
        if (moved) {
          gesture.moved = true;
          setIsResizing(true);
        }
        gesture.nextFontSizeStep = exactStep;

        if (gesture.moved && gesture.targetEl && !gesture.outlineOnly && !bridgeSyncLockRef.current) {
          gesture.targetEl.style.fontSize = `${exactStep.px}px`;
          const elBox = gesture.targetEl.getBoundingClientRect();
          if (elBox && elBox.width > 0 && elBox.height > 0) {
            const { offsetTop, offsetLeft } = getIframeArtboardOffset(sourceCanvas.current?.getFrame?.() ?? null);
            const liveLeft = elBox.left + offsetLeft;
            const liveTop = elBox.top + offsetTop;
            gesture.nextLeft = liveLeft;
            gesture.nextTop = liveTop;
            gesture.nextWidth = elBox.width;
            gesture.nextHeight = elBox.height;
            sourceCanvas.current?.updateSelectionRectDirect?.({
              left: liveLeft,
              top: liveTop,
              width: elBox.width,
              height: elBox.height,
            });
            const overlayNode = elementRefs.current[gesture.key];
            if (overlayNode) {
              overlayNode.style.width = '100%';
              overlayNode.style.height = '100%';
              overlayNode.style.transform = '';
            }
            syncAxisAlignedOutline(gesture, elBox.width, elBox.height, exactStep.px);
          }
        } else if (!gesture.targetEl && gesture.moved && !gesture.outlineOnly) {
          sendMeasuredGesture(gesture.key, { fontSize: exactStep.px });
        }
        if (cursorTagRef.current && gesture.moved) {
          cursorTagRef.current.style.display = 'block';
          cursorTagRef.current.textContent = `Size: ${exactStep.label}`;
          cursorTagRef.current.style.transform = tagTransform;
        }
      }
    };

    const cleanupVisuals = (activeGesture?: typeof directDragRef.current) => {
      for (const control of previewDragLockedControls.current.splice(0)) control.inert = false;
      window.removeEventListener('pointerrawupdate', onRawPointerUpdate);
      cancelAnimationFrame(animationId);
      animationId = 0;
      const gesture = activeGesture ?? directDragRef.current;
      if (gesture) {
        const overlayNode = elementRefs.current[gesture.key];
        if (overlayNode) {
          overlayNode.style.willChange = '';
          overlayNode.style.removeProperty('transition');
          overlayNode.style.transform = '';
        }
        if (gesture.targetEl) {
          gesture.targetEl.style.willChange = '';
          gesture.targetEl.style.removeProperty('transition');
        }
        sourceCanvas.current?.updateSelectionTransform?.(0, 0);
      }
      if (typeof window !== 'undefined') (window as any).__slightnudge_gesture_active = false;
      notifyDragIdle();
      sourceCanvas.current?.syncSelection?.();
      sourceCanvas.current?.measureNow?.();
      if (eventShieldRef.current) eventShieldRef.current.style.display = 'none';
      if (guideVRef.current) guideVRef.current.style.display = 'none';
      if (guideHRef.current) guideHRef.current.style.display = 'none';
      if (dropIndicatorRef.current) dropIndicatorRef.current.style.display = 'none';
      if (cursorTagRef.current) cursorTagRef.current.style.display = 'none';
      for (const el of Object.values(outlineHaloRef.current)) {
        if (el) el.style.transition = '';
      }
      for (const el of Object.values(outlineAccentRef.current)) {
        if (el) el.style.transition = '';
      }
      for (const map of Object.values(cornerArcRefs.current)) {
        for (const pair of Object.values(map)) {
          if (pair?.halo) pair.halo.style.transition = '';
          if (pair?.accent) pair.accent.style.transition = '';
        }
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const gesture = directDragRef.current;
      if (!gesture || gesture.desktop || gesture.resizeFinishing || e.pointerId !== gesture.pointerId) return;

      const remoteLayout = !gesture.targetEl && !gesture.outlineOnly &&
        (gesture.type === 'resize' || gesture.type === 'move' && gesture.moveMode === 'translate');
      const last = e.getCoalescedEvents?.().at(-1) ?? e;
      const next = {
        x: last.clientX,
        y: last.clientY,
        shiftKey: last.shiftKey,
        altKey: last.altKey,
        ctrlKey: last.ctrlKey || last.metaKey,
      };
      if (gesture.latestPointerTime !== undefined) {
        // The regular event can repeat the same sample after the raw event.
        if (last.timeStamp < gesture.latestPointerTime) return;
        gesture.latestPointerTime = last.timeStamp;
        const previous = gesture.latestPointer;
        if (next.x === previous.x && next.y === previous.y && next.shiftKey === previous.shiftKey &&
          next.altKey === previous.altKey && next.ctrlKey === previous.ctrlKey) return;
      }
      gesture.latestPointer = next;

      // Give the preview the first sample immediately and coalesce the rest.
      if (remoteLayout && !animationId) onTick();
      else gesture.rafPending = true;
      if (!animationId) {
        animationId = requestAnimationFrame(() => {
          animationId = 0;
          if (directDragRef.current?.rafPending) onTick();
        });
      }
    };
    const onRawPointerUpdate = (event: Event) => onPointerMove(event as PointerEvent);

    const finishGesture = async (event: PointerEvent | DesktopGestureFinish) => {
      const gesture = directDragRef.current;
      if (!gesture || gesture.resizeFinishing || event.pointerId !== gesture.pointerId) return;
      const remoteResize = gesture.remoteResizeSelection;
      if ('modelId' in event) {
        if (gesture.desktop?.modelId !== event.modelId || gesture.key !== event.key) return;
        const result = event.result;
        gesture.moved = event.moved;
        if (result?.kind === 'move' && gesture.type === 'move') {
          gesture.nextTranslation = { x: result.x, y: result.y };
          if (gesture.reorderContext) {
            const target = result.dropIndex;
            gesture.reorderContext.prospectiveDropIndex = typeof target === 'number' &&
              target < gesture.reorderContext.siblingsInOrder.length && target !== gesture.reorderContext.selfIndex ? target : null;
          }
        } else if (result?.kind === 'resize' && gesture.type === 'resize') {
          gesture.nextCssWidth = result.cssWidth;
          gesture.nextCssHeight = result.cssHeight;
          gesture.resizeLimited = result.limited;
        } else if (result?.kind === 'radius' && gesture.type === 'radius') {
          gesture.nextRadiusStep = exactRadiusStep(result.px, gesture.maxRadius ?? 50, Boolean(gesture.horizontalRadiusScrub));
        } else if (result?.kind === 'fontSize' && gesture.type === 'fontSize') {
          gesture.nextFontSizeStep = exactFontSizeStep(result.px);
        } else if (event.moved) {
          cancelDrag();
          return;
        }
      } else {
        if (gesture.desktop) return;
        window.removeEventListener('pointerrawupdate', onRawPointerUpdate);
        const releaseMoved = event.clientX !== gesture.latestPointer.x || event.clientY !== gesture.latestPointer.y;
        gesture.latestPointer = {
          x: event.clientX,
          y: event.clientY,
          shiftKey: event.shiftKey,
          altKey: event.altKey,
          ctrlKey: event.ctrlKey || event.metaKey,
        };
        if (gesture.rafPending || gesture.type === 'move' && releaseMoved || gesture.type === 'resize' &&
          (gesture.moved || Math.hypot(event.clientX - gesture.startX, event.clientY - gesture.startY) >= 3)) {
          if (animationId) {
            cancelAnimationFrame(animationId);
            animationId = 0;
          }
          onTick();
        }
      }
      if (eventShieldRef.current) eventShieldRef.current.style.display = 'none';
      if (remoteResize && gesture.moved && !gesture.outlineOnly) {
        gesture.resizeFinishing = true;
        gesture.resizeIntentId = ++styleIntentIdRef.current;
        try {
          // The iframe processes its final style update before taking this measurement.
          const measured = await sourceCanvas.current?.command('measure-resize', remoteResize, {
            current: true, localBox: gesture.isNonTrivialTransform, holdResizeId: gesture.resizeIntentId,
          });
          if (directDragRef.current !== gesture) return;
          const width = measured?.resizedWidth, height = measured?.resizedHeight;
          if (!width || !height || !Number.isFinite(width) || !Number.isFinite(height)) throw new Error('Could not confirm the resized element. Select it again and retry.');
          if (!gesture.isNonTrivialTransform || typeof measured.resizeLimited === 'boolean') {
            gesture.nextWidth = width;
            gesture.nextHeight = height;
          }
          if (measured.resizeLimited) {
            gesture.resizeLimited = true;
            gesture.nextCssWidth = measured.resizeCssWidth;
            gesture.nextCssHeight = measured.resizeCssHeight;
          } else if (typeof measured.resizeCssHeight === 'number') {
            gesture.nextCssHeight = measured.resizeCssHeight;
          }
        } catch (error) {
          if (directDragRef.current !== gesture) return;
          cancelDrag();
          showToast(error instanceof Error ? error.message : 'Could not confirm the resized element.');
          return;
        }
      }
      directDragRef.current = null;

      try {
        if (gesture.capture.hasPointerCapture(gesture.pointerId)) {
          gesture.capture.releasePointerCapture(gesture.pointerId);
        }
      } catch { }

      const overlayNode = elementRefs.current[gesture.key];
      const activeScope = latestScopeRef.current.breakpoint || latestScopeRef.current.variant || '';

      try {
        if (gesture.type === 'resize') {
          setIsResizing(false);
          setResizeHandle(null);

          const prevEl = latestElementsRef.current[gesture.key];
          const prevElSnapshot = prevEl ? { ...prevEl } : null;
          const prevClasses = prevEl?.classes || '';
          const widthProp = gesture.resizeWidthProperty, heightProp = gesture.resizeHeightProperty;
          const widthEdit = gesture.moved && widthProp && gesture.nextCssWidth !== undefined &&
            Math.abs(gesture.nextWidth - gesture.startWidth) > 0.5
            ? { property: widthProp, value: `${sizePrefixes[widthProp]}-[${gesture.nextCssWidth}px]` } : undefined;
          const heightEdit = gesture.moved && heightProp && gesture.nextCssHeight !== undefined &&
            Math.abs(gesture.nextHeight - gesture.startHeight) > 0.5
            ? { property: heightProp, value: `${sizePrefixes[heightProp]}-[${gesture.nextCssHeight}px]` } : undefined;
          const primary = widthEdit || heightEdit;
          if (!primary && gesture.resizeLimited) showToast(sharedResizeNotice);
          if (primary) {
            const centered = widthEdit && gesture.resizeLayout?.needsAutoMargins && !/\b(mx-auto|m-auto)\b/.test(prevClasses);
            const changes: Array<{ property: string; value: string }> = [primary];
            if (centered) changes.push({ property: 'marginInline', value: 'mx-auto' });
            if (heightEdit && gesture.resizeLayout?.needsStartAlignment) changes.push({ property: 'alignSelf', value: 'self-start' });
            const resizeScope = resolveEffectiveStyleScopeRef.current(prevClasses, primary.property, activeScope);
            if (gesture.targetEl && !gesture.outlineOnly) commitMeasuredSelectionRect(gesture);
            markStyleSettlementPending(gesture.key, 1);
            const pendingStyleId = ++pendingDirectStyleIdRef.current;
            pendingDirectStyleRef.current[gesture.key] = {
              id: pendingStyleId,
              targetEl: gesture.targetEl,
              initialStyle: gesture.initialTargetStyle,
            };
            pendingOverlayResetKeyRef.current = gesture.key;
            if (gesture.targetEl && !gesture.outlineOnly) resetOverlayNode(gesture.key);

            setElements(prev => {
              const currentEl = prev[gesture.key];
              if (!currentEl) return prev;
              const edits = widthEdit && heightEdit ? [...changes, heightEdit] : changes;
              const updatedClasses = edits.reduce((classes, edit) => replaceScopedUtilityToken(classes,
                resizeScope, token => matchPropertyToken(edit.property, token), edit.value), currentEl.classes || '');
              return {
                ...prev,
                [gesture.key]: {
                  ...currentEl,
                  ...(widthEdit?.property === 'width' ? { width: widthEdit.value } : {}),
                  ...(widthEdit?.property === 'maxWidth' ? { maxWidth: widthEdit.value } : {}),
                  classes: updatedClasses,
                },
              };
            });

            const previewPayload: Record<string, unknown> = {
              ...primary,
              breakpoint: resizeScope,
              resizeAxis: widthEdit ? 'width' : 'height',
              ...(changes.length > 1 ? { changes } : {}),
              ...(widthEdit && heightEdit ? { resizePair: heightEdit } : {}),
            };

            // Background save via client-side queue (never blocking input)
            void enqueueFileOperation(
              gesture.filePath,
              async () => {
                const ok = await triggerBackendPreviewRef.current(
                  'style',
                  previewPayload,
                  gesture.key,
                  undefined,
                  true,
                  () => restorePendingDirectStyle(gesture.key),
                  undefined,
                  gesture.resizeIntentId,
                );
                if (!ok) {
                  throw new Error('PREVIEW_REJECTED');
                }
                return true;
              },
              {
                onRollback: () => {
                  restorePendingDirectStyle(gesture.key, pendingStyleId);
                  if (!gesture.targetEl) cancelRemoteGesture(gesture.key);
                  if (pendingOverlayResetKeyRef.current === gesture.key) {
                    pendingOverlayResetKeyRef.current = null;
                  }
                  resetOverlayNode(gesture.key);
                  sourceCanvas.current?.syncSelection?.();
                  if (prevElSnapshot) {
                    setElements(prev => {
                      const current = prev[gesture.key];
                      if (!current) return prev;
                      const text = gesture.inlineTextPending ? current.text : prevElSnapshot.text;
                      return { ...prev, [gesture.key]: { ...prevElSnapshot, text } };
                    });
                  }
                },
              }
            ).catch((err) => { if (err?.message !== 'PREVIEW_REJECTED') console.warn('[Resize Rollback]:', err); })
             .finally(() => {
               if (gesture.resizeIntentId) sourceCanvas.current?.sendStyleIntent(gesture.resizeIntentId);
               markStyleSettlementPending(gesture.key, -1);
             });
          } else {
            if (gesture.resizeIntentId) sourceCanvas.current?.sendStyleIntent(gesture.resizeIntentId);
            if (gesture.targetEl) {
              gesture.targetEl.style.willChange = '';
              if (gesture.initialTargetStyle === null) gesture.targetEl.removeAttribute('style');
              else gesture.targetEl.setAttribute('style', gesture.initialTargetStyle);
            } else if (gesture.moved) cancelRemoteGesture(gesture.key);
            if (pendingOverlayResetKeyRef.current === gesture.key) {
              pendingOverlayResetKeyRef.current = null;
            }
            resetOverlayNode(gesture.key);
            if (!gesture.moved && gesture.selectThroughPoint) {
              sourceCanvas.current?.selectAtPoint?.(gesture.selectThroughPoint.x, gesture.selectThroughPoint.y);
            }
          }
        } else if (gesture.type === 'move') {
          setIsDraggingMove(false);
          setMoveArmed(false);
          if (gesture.moved) {
            moveClickSuppressed.current = true;
          }

          if (dropIndicatorRef.current) dropIndicatorRef.current.style.display = 'none';

          const reorderCtx = gesture.reorderContext;
          const willReorder = gesture.moved && reorderCtx && reorderCtx.prospectiveDropIndex !== null && reorderCtx.prospectiveDropIndex !== reorderCtx.selfIndex;

          if (willReorder) {
            const targetSib = reorderCtx.siblingsInOrder[reorderCtx.prospectiveDropIndex!];
            const targetIndex = reorderCtx.allSiblings.findIndex(layer => layer.key === targetSib.key);

            if (targetIndex !== -1) {
              if (gesture.targetEl) {
                gesture.targetEl.style.willChange = '';
                if (gesture.initialTargetStyle === null) gesture.targetEl.removeAttribute('style');
                else gesture.targetEl.setAttribute('style', gesture.initialTargetStyle);
              }
              if (overlayNode) {
                overlayNode.style.width = '100%';
                overlayNode.style.height = '100%';
                overlayNode.style.transform = '';
              }
              sourceCanvas.current?.updateSelectionTransform?.(0, 0);

              markStyleSettlementPending(gesture.key, 1);
              const pendingStyleId = ++pendingDirectStyleIdRef.current;
              pendingDirectStyleRef.current[gesture.key] = {
                id: pendingStyleId,
                targetEl: gesture.targetEl,
                initialStyle: gesture.initialTargetStyle,
              };
              pendingOverlayResetKeyRef.current = gesture.key;
              if (gesture.targetEl) resetOverlayNode(gesture.key);

              void enqueueFileOperation(
                gesture.filePath,
                async () => {
                  try {
                    const ok = Boolean(await triggerBackendPreviewRef.current(
                      'reorder',
                      { targetIndex },
                      gesture.key,
                      undefined,
                      true,
                      () => restorePendingDirectStyle(gesture.key)
                    ));
                    if (!ok) {
                      throw new Error('PREVIEW_REJECTED');
                    }
                    return true;
                  } finally {
                    if (inFlightMoveRef.current[gesture.key] === gesture.nextTranslation) {
                      delete inFlightMoveRef.current[gesture.key];
                    }
                  }
                },
                {
                  onRollback: () => {
                    restorePendingDirectStyle(gesture.key, pendingStyleId);
                    if (!gesture.targetEl) cancelRemoteGesture(gesture.key);
                    sourceCanvas.current?.updateSelectionTransform?.(0, 0);
                    if (inFlightMoveRef.current[gesture.key] === gesture.nextTranslation) {
                      delete inFlightMoveRef.current[gesture.key];
                    }
                    if (pendingOverlayResetKeyRef.current === gesture.key) {
                      pendingOverlayResetKeyRef.current = null;
                    }
                    resetOverlayNode(gesture.key);
                  },
                }
              ).catch((err) => { if (err?.message !== 'PREVIEW_REJECTED') console.warn('[Reorder Rollback]:', err); })
               .finally(() => markStyleSettlementPending(gesture.key, -1));
              return;
            }
          }

          const changed = gesture.moveMode === 'translate' && gesture.moved && (gesture.nextTranslation.x !== gesture.baseTranslation.x || gesture.nextTranslation.y !== gesture.baseTranslation.y);
          if (changed) {
            const prevEl = latestElementsRef.current[gesture.key];
            const prevElSnapshot = prevEl ? { ...prevEl } : null;
            const visualBase = gesture.visualBaseTranslation ?? gesture.baseTranslation;
            const moveDx = gesture.nextTranslation.x - gesture.baseTranslation.x;
            const moveDy = gesture.nextTranslation.y - gesture.baseTranslation.y;
            const visualTranslateX = visualBase.x + moveDx;
            const visualTranslateY = visualBase.y + moveDy;
            const moveIntentId = gesture.targetEl ? undefined : ++styleIntentIdRef.current;
            const pendingStyleId = gesture.targetEl ? ++pendingDirectStyleIdRef.current : undefined;
            if (overlayNode) {
              overlayNode.style.width = '100%';
              overlayNode.style.height = '100%';
              overlayNode.style.transform = '';
            }
            if (gesture.targetEl) {
              gesture.targetEl.style.willChange = '';
              gesture.targetEl.style.translate = `${visualTranslateX}px ${visualTranslateY}px`;
              const elBox = gesture.targetEl.getBoundingClientRect();
              if (elBox && elBox.width > 0 && elBox.height > 0) {
                commitMeasuredSelectionRect(gesture);
              }
              sourceCanvas.current?.updateSelectionTransform?.(0, 0);
            }
            if (pendingStyleId !== undefined) {
              pendingDirectStyleRef.current[gesture.key] = {
                id: pendingStyleId,
                targetEl: gesture.targetEl,
                initialStyle: gesture.initialTargetStyle,
              };
              setElements(prev => {
                const currentEl = prev[gesture.key];
                if (!currentEl) return prev;
                try {
                  const classes = translatedClasses(currentEl.classes || '', gesture.nextTranslation);
                  return { ...prev, [gesture.key]: { ...currentEl, classes } };
                } catch { return prev; }
              });
            } else {
              sourceCanvas.current?.sendGesture?.(sourceSelections.current[gesture.key], {
                ...gesture.nextTranslation, holdMoveId: moveIntentId, measureGeometry: true,
              });
              sourceCanvas.current?.updateSelectionTransform?.(0, 0);
            }
            inFlightMoveRef.current[gesture.key] = gesture.nextTranslation;
            markStyleSettlementPending(gesture.key, 1);
            pendingOverlayResetKeyRef.current = gesture.key;
            if (gesture.targetEl) resetOverlayNode(gesture.key);

            void enqueueFileOperation(
              gesture.filePath,
              async () => {
                try {
                  const ok = Boolean(await triggerBackendPreviewRef.current(
                    'move',
                    gesture.nextTranslation,
                    gesture.key,
                    undefined,
                    true,
                    pendingStyleId === undefined ? undefined : () => restorePendingDirectStyle(gesture.key, pendingStyleId),
                    undefined,
                    moveIntentId
                  ));
                  if (!ok) {
                    throw new Error('PREVIEW_REJECTED');
                  }
                  return true;
                } finally {
                  if (inFlightMoveRef.current[gesture.key] === gesture.nextTranslation) {
                    delete inFlightMoveRef.current[gesture.key];
                  }
                }
              },
              {
                onRollback: () => {
                  if (pendingStyleId !== undefined) restorePendingDirectStyle(gesture.key, pendingStyleId);
                  if (moveIntentId !== undefined) sourceCanvas.current?.sendStyleIntent(moveIntentId);
                  if (inFlightMoveRef.current[gesture.key] === gesture.nextTranslation) {
                    delete inFlightMoveRef.current[gesture.key];
                  }
                  if (pendingOverlayResetKeyRef.current === gesture.key) {
                    pendingOverlayResetKeyRef.current = null;
                  }
                  resetOverlayNode(gesture.key);
                  if (gesture.targetEl && prevElSnapshot) {
                    setElements(prev => (prev[gesture.key] ? { ...prev, [gesture.key]: prevElSnapshot } : prev));
                  }
                },
              }
            ).catch((err) => { if (err?.message !== 'PREVIEW_REJECTED') console.warn('[Move Rollback]:', err); })
             .finally(() => markStyleSettlementPending(gesture.key, -1));
          } else {
            if (gesture.moved && reorderCtx) setMoveOpen(true);
            if (gesture.targetEl) {
              gesture.targetEl.style.willChange = '';
              if (gesture.initialTargetStyle === null) gesture.targetEl.removeAttribute('style');
              else gesture.targetEl.setAttribute('style', gesture.initialTargetStyle);
            } else if (gesture.moved && gesture.moveMode === 'translate') cancelRemoteGesture(gesture.key);
            sourceCanvas.current?.updateSelectionTransform?.(0, 0);
            delete pendingDirectStyleRef.current[gesture.key];
            if (pendingOverlayResetKeyRef.current === gesture.key) {
              pendingOverlayResetKeyRef.current = null;
            }
            resetOverlayNode(gesture.key);
            if (!gesture.moved && gesture.selectThroughPoint) {
              sourceCanvas.current?.selectAtPoint?.(gesture.selectThroughPoint.x, gesture.selectThroughPoint.y);
            }
          }
        } else if (gesture.type === 'radius') {
          if (gesture.moved && gesture.nextRadiusStep && (!gesture.horizontalRadiusScrub || gesture.nextRadiusStep.px !== gesture.initialRadius)) {
            const step = gesture.nextRadiusStep;
            const prevEl = latestElementsRef.current[gesture.key];
            const prevElSnapshot = prevEl ? { ...prevEl } : null;
            const radiusScope = resolveEffectiveStyleScopeRef.current(prevEl?.classes || '', 'borderRadius', activeScope);

            if (gesture.targetEl) {
              gesture.targetEl.style.willChange = '';
            }
            markStyleSettlementPending(gesture.key, 1);
            const pendingStyleId = ++pendingDirectStyleIdRef.current;
            pendingDirectStyleRef.current[gesture.key] = {
              id: pendingStyleId,
              targetEl: gesture.targetEl,
              initialStyle: gesture.initialTargetStyle,
            };
            pendingOverlayResetKeyRef.current = gesture.key;

            // Optimistically update elements state with the new border radius token and classes
            setElements(prev => {
              const el = prev[gesture.key];
              if (!el) return prev;
              const newClasses = replaceScopedUtilityToken(
                el.classes,
                radiusScope,
                tok => /^rounded(?:-none|-sm|-md|-lg|-xl|-2xl|-3xl|-full|-\[[^\]]+\])?$/.test(tok),
                step.token && step.token !== 'rounded-none' ? step.token : null
              );
              return {
                ...prev,
                [gesture.key]: {
                  ...el,
                  borderRadius: step.token,
                  classes: newClasses,
                },
              };
            });
            setOverlayResetTick(tick => tick + 1);

            // Non-blocking background save via enqueueFileOperation
            void enqueueFileOperation(
              gesture.filePath,
              async () => {
                const ok = Boolean(
                  await triggerBackendPreviewRef.current(
                    'style',
                    {
                      property: 'borderRadius',
                      value: step.token,
                      breakpoint: radiusScope,
                    },
                    gesture.key,
                    undefined,
                    true,
                    () => restorePendingDirectStyle(gesture.key)
                  )
                );
                if (!ok) {
                  throw new Error('PREVIEW_REJECTED');
                }
                return true;
              },
              {
                onRollback: () => {
                  restorePendingDirectStyle(gesture.key, pendingStyleId);
                  if (!gesture.targetEl) cancelRemoteGesture(gesture.key);
                  if (pendingOverlayResetKeyRef.current === gesture.key) {
                    pendingOverlayResetKeyRef.current = null;
                  }
                  resetOverlayNode(gesture.key);
                  if (prevElSnapshot) {
                    setElements(prev => (prev[gesture.key] ? { ...prev, [gesture.key]: prevElSnapshot } : prev));
                  }
                },
              }
            ).catch((err) => { if (err?.message !== 'PREVIEW_REJECTED') console.warn('[Radius Rollback]:', err); })
             .finally(() => markStyleSettlementPending(gesture.key, -1));
          } else {
            if (gesture.targetEl) {
              gesture.targetEl.style.willChange = '';
              if (gesture.initialTargetStyle === null) gesture.targetEl.removeAttribute('style');
              else gesture.targetEl.setAttribute('style', gesture.initialTargetStyle);
            } else if (gesture.moved) cancelRemoteGesture(gesture.key);
            if (pendingOverlayResetKeyRef.current === gesture.key) {
              pendingOverlayResetKeyRef.current = null;
            }
            resetOverlayNode(gesture.key);
          }
        } else if (gesture.type === 'fontSize') {
          setIsResizing(false);
          const step = gesture.nextFontSizeStep;
          if (gesture.moved && step && gesture.initialFontSizeStep && step.token !== gesture.initialFontSizeStep.token) {
            const prevEl = latestElementsRef.current[gesture.key];
            const prevElSnapshot = prevEl ? { ...prevEl } : null;
            const fontScope = resolveEffectiveStyleScopeRef.current(prevEl?.classes || '', 'fontSize', activeScope);
            if (gesture.targetEl) {
              gesture.targetEl.style.willChange = '';
              gesture.targetEl.style.fontSize = `${step.px}px`;
              if (!gesture.outlineOnly) {
                commitMeasuredSelectionRect(gesture, `${step.px}px`);
              }
            }
            markStyleSettlementPending(gesture.key, 1);
            const pendingStyleId = ++pendingDirectStyleIdRef.current;
            pendingDirectStyleRef.current[gesture.key] = {
              id: pendingStyleId,
              targetEl: gesture.targetEl,
              initialStyle: gesture.initialTargetStyle,
            };
            pendingOverlayResetKeyRef.current = gesture.key;
            if (gesture.targetEl && !gesture.outlineOnly) resetOverlayNode(gesture.key);

            setElements(prev => {
              const el = prev[gesture.key];
              if (!el) return prev;
              const newClasses = replaceScopedUtilityToken(
                el.classes || '',
                fontScope,
                tok => /^text-(?:xs|sm|base|lg|xl|[2-9]xl|\[\d+(?:\.\d+)?(?:px|rem|em)\]|\[length:[^\]]+\])$/.test(tok),
                step.token
              );
              return {
                ...prev,
                [gesture.key]: {
                  ...el,
                  classes: newClasses,
                },
              };
            });

            void enqueueFileOperation(
              gesture.filePath,
              async () => {
                const ok = Boolean(
                  await triggerBackendPreviewRef.current(
                    'style',
                    { property: 'fontSize', value: step.token, breakpoint: fontScope },
                    gesture.key,
                    undefined,
                    true,
                    () => restorePendingDirectStyle(gesture.key)
                  )
                );
                if (!ok) {
                  throw new Error('PREVIEW_REJECTED');
                }
                return true;
              },
              {
                onRollback: () => {
                  restorePendingDirectStyle(gesture.key, pendingStyleId);
                  if (!gesture.targetEl) cancelRemoteGesture(gesture.key);
                  resetOverlayNode(gesture.key);
                  if (prevElSnapshot) {
                    setElements(prev => (prev[gesture.key] ? { ...prev, [gesture.key]: prevElSnapshot } : prev));
                  }
                },
              }
            ).catch((err) => { if (err?.message !== 'PREVIEW_REJECTED') console.warn('[FontSize Rollback]:', err); })
             .finally(() => markStyleSettlementPending(gesture.key, -1));
          } else {
            if (gesture.targetEl) {
              gesture.targetEl.style.willChange = '';
              if (gesture.initialTargetStyle === null) gesture.targetEl.removeAttribute('style');
              else gesture.targetEl.setAttribute('style', gesture.initialTargetStyle);
            } else if (gesture.moved) cancelRemoteGesture(gesture.key);
            if (pendingOverlayResetKeyRef.current === gesture.key) {
              pendingOverlayResetKeyRef.current = null;
            }
            resetOverlayNode(gesture.key);
            if (!gesture.moved && gesture.selectThroughPoint) {
              sourceCanvas.current?.selectAtPoint?.(gesture.selectThroughPoint.x, gesture.selectThroughPoint.y);
            }
          }
        }
      } finally {
        setIsResizing(false);
        setResizeHandle(null);
        setIsDraggingMove(false);
        setMoveArmed(false);
        cleanupVisuals(gesture);
      }
    };

    const cancelDrag = (restoredInPreview = false) => {
      const gesture = directDragRef.current;
      if (!gesture) return;
      directDragRef.current = null;
      if (gesture.resizeIntentId) sourceCanvas.current?.sendStyleIntent(gesture.resizeIntentId);
      cleanupVisuals(gesture);

      try {
        if (gesture.capture.hasPointerCapture(gesture.pointerId)) {
          gesture.capture.releasePointerCapture(gesture.pointerId);
        }
      } catch { }

      delete pendingDirectStyleRef.current[gesture.key];
      if (pendingOverlayResetKeyRef.current === gesture.key) {
        pendingOverlayResetKeyRef.current = null;
      }

      if (gesture.targetEl) {
        if (gesture.initialTargetStyle === null) gesture.targetEl.removeAttribute('style');
        else gesture.targetEl.setAttribute('style', gesture.initialTargetStyle);
        const storedSelection = sourceSelections.current[gesture.key];
        if (storedSelection?.rect) {
          sourceCanvas.current?.updateSelectionRect?.(storedSelection.rect);
        }
      } else if (!restoredInPreview) cancelRemoteGesture(gesture.key);
      sourceCanvas.current?.updateSelectionTransform?.(0, 0);

      resetOverlayNode(gesture.key);

      if (gesture.type === 'resize' || gesture.type === 'fontSize') {
        setIsResizing(false);
        setResizeHandle(null);
      } else if (gesture.type === 'move') {
        moveClickSuppressed.current = true;
        setMoveOpen(false);
        setIsDraggingMove(false);
        setMoveArmed(false);
      }
    };

    const onPointerCancel = (event: PointerEvent) => {
      if (!directDragRef.current?.desktop && event.pointerId === directDragRef.current?.pointerId) cancelDrag();
    };

    const onLostPointerCapture = (event: PointerEvent) => {
      const gesture = directDragRef.current;
      if (!gesture || gesture.resizeFinishing || gesture.pointerId !== event.pointerId) return;
      if (event.target === gesture.capture || !gesture.capture.isConnected) cancelDrag();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && directDragRef.current) {
        e.preventDefault();
        e.stopImmediatePropagation();
        cancelDrag();
      }
    };

    const onWindowBlur = () => { if (!directDragRef.current?.desktop) cancelDrag(); };
    const onPointerUp = (event: PointerEvent) => { void finishGesture(event); };
    finishDesktopGestureRef.current = event => { void finishGesture(event); };
    cancelDesktopGestureRef.current = () => cancelDrag(true);
    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
    window.addEventListener('lostpointercapture', onLostPointerCapture);
    window.addEventListener('blur', onWindowBlur);
    window.addEventListener('keydown', onKeyDown, true);
    cancelActiveDragRef.current = cancelDrag;
    startRawPreviewInputRef.current = () => {
      const gesture = directDragRef.current;
      if (gesture && window.isSecureContext && 'onpointerrawupdate' in window) {
        gesture.latestPointerTime = 0;
        window.addEventListener('pointerrawupdate', onRawPointerUpdate, { passive: true });
      }
    };

    return () => {
      cancelActiveDragRef.current = null;
      startRawPreviewInputRef.current = null;
      finishDesktopGestureRef.current = null;
      cancelDesktopGestureRef.current = null;
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
      window.removeEventListener('lostpointercapture', onLostPointerCapture);
      window.removeEventListener('blur', onWindowBlur);
      window.removeEventListener('keydown', onKeyDown, true);
      cleanupVisuals();
    };
  }, []);

  const resizeWithKeyboard = (event: Pick<React.KeyboardEvent, 'key' | 'shiftKey' | 'repeat' | 'preventDefault' | 'stopPropagation'>, edge?: ResizePlan) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault(); event.stopPropagation();
    if (event.repeat || directDragRef.current || blocksReview() || undoRecoveryRef.current || !selectedLayer || !admittedResize) return;
    const primary = edge ?? activeCapabilities.handles.plans.e ?? activeCapabilities.handles.plans.w;
    const plan = event.key === 'ArrowUp' || event.key === 'ArrowDown' ? primary?.secondary ?? primary : primary;
    const selection = sourceSelections.current[selectedLayer];
    if (!plan || !selection) return;
    const current = selection.rect[plan.axis];
    if (!current) return;
    const step = event.shiftKey ? 10 : 1;
    const horizontal = plan.axis === 'width';
    const alignStart = !horizontal && admittedResize.needsStartAlignment;
    const min = Math.min(current, horizontal ? admittedResize.minContentWidth ?? admittedResize.textWidth?.min ?? 1 : admittedResize.minContentHeight ?? 1);
    const max = horizontal ? Math.max(current, Math.min(2048, admittedResize.availableWidth ?? Infinity, admittedResize.textWidth?.max ?? Infinity))
      : alignStart ? current : Math.max(current, Math.min(4096, admittedResize.maxHeight ?? Infinity));
    const next = Math.max(min, Math.min(max, event.key === 'Home' ? min : event.key === 'End' ? max : current +
      (event.key === 'ArrowRight' || event.key === 'ArrowDown' ? step : -step)));
    if (Math.abs(next - current) < 0.5) return;
    const inset = horizontal ? admittedResize.widthInset + (plan.property === 'flexBasis' ? admittedResize.basisOffset ?? 0 : 0)
      : admittedResize.heightInset ?? 0;
    const value = `${sizePrefixes[plan.property]}-[${Math.max(1, Math.round(next - inset))}px]`;
    const key = selectedLayer;
    const targetElem = elements[key] || activeElement;
    const prevSnapshot = targetElem ? { ...targetElem } : null;
    const scope = resolveEffectiveStyleScope(targetElem.classes || '', plan.property, plan.scope);
    const mutation = { property: plan.property, value };
    const changes: Array<{ property: string; value: string }> = [mutation];
    if (horizontal && admittedResize.needsAutoMargins) changes.push({ property: 'marginInline', value: 'mx-auto' });
    if (alignStart) changes.push({ property: 'alignSelf', value: 'self-start' });

    // Optimistic update immediately
    setElements(previous => {
      const el = previous[key];
      if (!el) return previous;
      const updatedClasses = changes.reduce((classes, edit) => replaceScopedUtilityToken(classes,
        scope, token => matchPropertyToken(edit.property, token), edit.value), el.classes || '');
      return {
        ...previous,
        [key]: {
          ...el,
          ...(plan.property === 'width' ? { width: value } : {}),
          ...(plan.property === 'maxWidth' ? { maxWidth: value } : {}),
          classes: updatedClasses,
        },
      };
    });

    // Non-blocking background save
    void enqueueFileOperation(
      targetElem.filePath,
      async () => {
        const ok = Boolean(
          await triggerBackendPreview(
            'style',
            { ...mutation, breakpoint: scope, resizeAxis: plan.axis, ...(changes.length > 1 ? { changes } : {}) },
            key,
            undefined,
            true
          )
        );
        if (!ok) {
          throw new Error('Could not save keyboard resize.');
        }
        return true;
      },
      {
        onRollback: () => {
          if (prevSnapshot) {
            setElements(previous => (previous[key] ? { ...previous, [key]: prevSnapshot } : previous));
          }
        },
      }
    ).catch(() => { });
  };

  // Cancel manipulation, navigate up hierarchy or clear selection on Escape key; Alt+Cmd/Ctrl+C & V for Copy/Paste Styles
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (e.altKey && (e.metaKey || e.ctrlKey)) {
        const lower = e.key.toLowerCase();
        if ((lower === 'c' || e.code === 'KeyC') && selectedLayer) {
          e.preventDefault();
          handleCopyStylesRef.current();
          return;
        }
        if ((lower === 'v' || e.code === 'KeyV') && selectedLayer) {
          e.preventDefault();
          void handlePasteStylesRef.current();
          return;
        }
      }
      if (e.key === 'Escape') {
        if (contextMenu) {
          e.preventDefault();
          setContextMenu(null);
          return;
        }
        if (isInlineEditing && inlineSessionRef.current) {
          e.preventDefault();
          cancelInlineText(inlineSessionRef.current);
          return;
        }
        if (destinationSource.current) { cancelDestination(); return; }
        if (windowMode && (windowPanel || (leftDockVisible && leftDockTool !== null) || (rightDockVisible && rightDockTool !== null)) && !isDraggingMove && !isResizing) {
          setWindowPanel(null);
          if (leftDockVisible && leftDockTool !== null) setLeftDockTool(null);
          if (rightDockVisible && rightDockTool !== null) setRightDockTool(null);
          return;
        }
        if (isDraggingMove) {
          setIsDraggingMove(false);
          setDragLayerKey(null);
          setDragOffset(0);
          setDropSlotIndex(null);
        } else if (isResizing) {
          setIsResizing(false);
          setResizeHandle(null);
          setLiveWidth(null);
          setDimensionTooltip(null);
        } else if (selectedLayer) {
          const parentKey = sourceSelections.current[selectedLayer]?.parentKey || sourceLayers.find(l => l.key === selectedLayer)?.parentKey;
          if (parentKey) {
            setSelectedLayer(parentKey);
          } else {
            setSelectedLayer(null);
          }
        }
      } else if (e.key === 'Enter' && selectedLayer && !isInlineEditing && !isDraggingMove && !isResizing && !contextMenu) {
        if (e.target instanceof HTMLElement && e.target.closest('button, a, summary, [role="button"], [role="menuitem"], [role="combobox"], [role="option"]')) return;
        const childLayer = sourceLayers.find(l => l.parentKey === selectedLayer);
        if (childLayer) {
          e.preventDefault();
          setSelectedLayer(childLayer.key);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [contextMenu, isInlineEditing, isDraggingMove, isResizing, windowMode, windowPanel, leftDockVisible, leftDockTool, rightDockVisible, rightDockTool, selectedLayer, sourceLayers]);

  const restoreSnapshot = (edit: PendingEdit) => {
    inlineSessionRef.current = null;
    if (edit.draftBase) setElements(previous => ({ ...previous, ...edit.draftBase }));
    else setElements(prev => ({ ...prev, [edit.layerKey]: { ...edit.snapshot.element } }));
    setChildOrder([...edit.snapshot.order]);
    setDraftText(edit.snapshot.element.text || '');
    setIsInlineEditing(false);
    setLiveWidth(null);
  };

  const navigateDraft = (direction: -1 | 1) => {
    const current = draftRef.current;
    if (!usesDrafts || !current || operationRef.current || draftReplayPromise.current || busy || uncertainApplyId || undoRecoveryRef.current || directDragRef.current) return false;
    if (inlineCommittingRef.current || getFileQueueStatus().inFlight) {
      showToast('Wait for the pending draft updates before changing history.');
      return true;
    }
    let cursor = current.cursor + direction;
    if (cursor < 0 || cursor >= current.frames.length) return true;
    operationRef.current = true; setBusy(true);
    void (async () => {
      let frame = current.frames[cursor];
      let result = await replaySourceDraft(frame.edit);
      while (result === 'missing') {
        cursor += direction;
        if (cursor < 0 || cursor >= current.frames.length) {
          showToast('That draft revision expired. Your current draft is still open.');
          return;
        }
        frame = current.frames[cursor];
        result = await replaySourceDraft(frame.edit);
      }
      if (result !== 'restored') return;
      setDraftUnavailable(false);
      setSourceConflict(null);
      inlineSessionRef.current = null;
      setInlineTextRange(null);
      for (const [k, el] of Object.entries(frame.elements)) {
        if (sourceSelections.current[k]) {
          sourceSelections.current[k] = {
            ...sourceSelections.current[k],
            className: el.classes,
            textContent: el.text ?? sourceSelections.current[k].textContent,
          };
        }
      }
      if (sourceSelection.current) {
        const sk = sourceKey(sourceSelection.current);
        if (sourceSelections.current[sk]) sourceSelection.current = sourceSelections.current[sk];
      }
      setElements(frame.elements); setChildOrder(frame.order); setReview(frame.edit);
      if (selectedLayer && !frame.elements[selectedLayer]) setSelectedLayerState(null);
      setLiveWidth(null); setIsInlineEditing(false); storeDraft({ ...current, cursor });
    })().finally(() => { operationRef.current = false; setBusy(false); });
    return true;
  };

  const restoreStoredDraft = async () => {
    if (!usesDrafts) return false;
    try {
      const raw = localStorage.getItem(projectDraftStorageKey);
      if (!raw) return false;
      const value = parseStudioDraft(raw);
      if (!isStudioDraft(value)) throw new Error('The saved draft could not be restored.');
      const frame = value.frames[value.cursor];
      const viewport = value.viewport;
      if (viewport && (viewport.width === null || Number.isInteger(viewport.width) && viewport.width >= 240 && viewport.width <= 3840) && typeof viewport.scope === 'string' && (!viewport.scope || /^[a-z0-9][a-z0-9-]{0,31}$/i.test(viewport.scope)) && ['desktop', 'tablet', 'mobile'].includes(viewport.preset)) {
        setViewportWidth(viewport.width); setActiveBreakpoint(viewport.scope); setBreakpoint(viewport.preset);
      }
      const file = ((frame.edit || value.frames.find(value => value.edit)?.edit) ? editPath((frame.edit || value.frames.find(value => value.edit)?.edit)!) : undefined);
      const page = defaultPages.find(page => page.id === value.pageId) || defaultPages.find(page => page.file === file);
      if (!repositoryId && page && page.id !== selectedPage.id) { sourceReadyRef.current = false; setSourceReady(false); setSelectedPage(page); }
      needsDraftReplay.current = Object.keys(draftHeads(frame.edit)).length > 0;
      setElements(frame.elements); setChildOrder(frame.order); setReview(frame.edit);
      draftRef.current = value; setDraftState(value);
      operationRef.current = false; setRecoveryBooting(false);
      if (frame.edit) {
        const targetEdit = frame.edit;
        void (async () => {
          try {
            if (targetEdit.groupTransactionId) {
              const group = await changeSetAPI('status', targetEdit.groupTransactionId, [], repositoryId);
              if (reviewRef.current !== targetEdit) return;
              if (group.success && ['saved', 'undone'].includes(group.state || '')) { setElements(rebaseDraftElements(frame.elements, targetEdit)); storeDraft(null); setReview(null); }
              else { setUncertainApplyId(targetEdit.id); showToast(group.error || 'This change set needs recovery. Use Resume Save.'); }
              return;
            }
            if (Object.keys(draftHeads(targetEdit)).length > 1) return;
            const outcome = await checkApplyOutcomeAPI(targetEdit.id, repositoryId ? { repositoryId, sourcePath: editPath(targetEdit) } : {});
            if (reviewRef.current !== targetEdit) return;
            if (outcome.success) { setElements(rebaseDraftElements(frame.elements, targetEdit)); storeDraft(null); setReview(null); }
            else if (outcome.code === 'SOURCE_CHANGED') showToast('The previous draft is preserved. Discard it and reconnect to edit the current source.');
            else if (outcome.code !== 'APPLY_NOT_APPLIED' && outcome.code !== 'APPLY_UNCERTAIN') showToast('Your draft is restored. The source needs checking before Save.');
          } catch { }
        })();
      }
      return true;
    } catch (error) { setDraftStored(false); showToast(error instanceof Error ? error.message : 'Draft recovery is unavailable.'); return false; }
  };

  const preserveOperation = (kind: 'apply' | 'undo', edit: PendingEdit) => {
    const compact = (value: PendingEdit): PendingEdit => !usesDrafts ? value : { ...value, draftBase: undefined, sourceTargets: undefined, heads: value.heads ? Object.fromEntries(Object.entries(value.heads).map(([file, head]) => [file, { ...head, draftBase: undefined, sourceTargets: undefined, renderPatches: undefined }])) : undefined };
    const view: StudioRecoveryView = {
      edit: compact(edit), elements: !usesDrafts ? elements : { hero: defaultElements.hero, [edit.layerKey]: elements[edit.layerKey] || edit.snapshot.element }, order: childOrder,
      accepted: appliedSnapshots.current.slice(repositoryId ? -20 : -5).map(compact),
      breakpoint, activeBreakpoint, activeVariant, viewportWidth,
    };
    const record = saveStudioRecovery({
      kind, previewId: edit.id, editId: edit.editId, filePath: edit.filePath,
      repositoryId, sourcePath: repositoryId ? editPath(edit) : undefined, view
    });
    recoveryRecordRef.current = record;
    return record;
  };
  const finishOperationRecovery = (retainCheckpoint = false) => {
    if (!retainCheckpoint) {
      if (recoveryRecordRef.current) clearStudioRecovery(recoveryRecordRef.current);
      recoveryRecordRef.current = null;
    }
  };

  async function reconcileRestoredOperation(record: StudioRecoveryRecord) {
    if (recoveryChecking || !isRecoveryView(record.view, record)) return;
    const sequence = ++recoverySequenceRef.current;
    setRecoveryChecking(true); setRecoveryError('');
    const view = record.view;
    try {
      if (view.edit.groupTransactionId) {
        const group = await changeSetAPI('status', view.edit.groupTransactionId, [], record.repositoryId);
        setGroupProgress(group.success ? null : group);
        if (sequence !== recoverySequenceRef.current || recoveryRecordRef.current?.operationId !== record.operationId) return;
        const expected = record.kind === 'apply' ? 'saved' : 'undone';
        if (group.success && group.state === expected) {
          // A retained receipt can predate a new unsaved draft. Confirming that
          // older operation must never delete the newer browser draft.
          let newerDraft = false;
          try {
            const raw = localStorage.getItem(projectDraftStorageKey);
            const stored = raw ? parseStudioDraft(raw) : null;
            if (stored !== null && !isStudioDraft(stored)) throw new Error('Invalid saved draft');
            newerDraft = Boolean(stored && stored.frames[stored.cursor].edit?.groupTransactionId !== view.edit.groupTransactionId);
          } catch { setRecoveryError('The source operation is confirmed, but the saved draft could not be read. Its browser data has been preserved.'); return; }
          if (newerDraft) {
            if (!await restoreStoredDraft()) { setRecoveryError('The newer draft could not be restored. Its browser data has been preserved.'); return; }
            appliedSnapshots.current = [...view.accepted.filter(edit => edit.groupTransactionId !== view.edit.groupTransactionId), ...(record.kind === 'apply' ? [{ ...view.edit, editId: view.edit.groupTransactionId }] : [])];
            setRestoredOperation(null); finishOperationRecovery(true); operationRef.current = false;
            showToast('Your current draft is restored. The earlier change-set operation is confirmed.'); return;
          }
        }
        if (!group.success || group.state !== expected || group.sourceCurrent === false) {
          setRecoveryError(group.error || `This change set needs explicit ${record.kind === 'apply' ? 'Save' : 'Undo'} recovery. No source write was retried.`);
          return;
        }
        appliedSnapshots.current = [...view.accepted.filter(edit => edit.groupTransactionId !== view.edit.groupTransactionId), ...(record.kind === 'apply' ? [{ ...view.edit, editId: view.edit.groupTransactionId }] : [])];
        setReview(null); storeDraft(null); setSelectedLayerState(null);
        setUncertainApplyId(null); setUncertainUndoId(null); undoRecoveryRef.current = null;
        finishOperationRecovery(true); setRestoredOperation(null); operationRef.current = false;
        showToast('Change-set recovery confirmed. Reconnect the preview if needed.');
        return;
      }
      const context = record.repositoryId ? { repositoryId: record.repositoryId, sourcePath: record.sourcePath } : {};
      const result = record.kind === 'apply'
        ? await checkApplyOutcomeAPI(record.previewId, context)
        : await checkUndoOutcomeAPI(record.filePath, { ...context, previewId: record.previewId, editId: record.editId });
      if (sequence !== recoverySequenceRef.current || recoveryRecordRef.current?.operationId !== record.operationId) return;
      const historicalConflict = !result.success && ['SOURCE_CHANGED', 'APPLY_ALREADY_UNDONE'].includes(result.code || '') || result.success && 'sourceCurrent' in result && result.sourceCurrent === false;
      if (historicalConflict && usesDrafts && await restoreStoredDraft()) {
        appliedSnapshots.current = [...view.accepted];
        finishOperationRecovery(); setRestoredOperation(null); operationRef.current = false;
        showToast('Your draft is restored. Source changes need resolving before Save.'); return;
      }
      if (!result.success && result.code !== 'APPLY_NOT_APPLIED' && result.code !== 'UNDO_NOT_APPLIED') {
        setRecoveryError(result.error || 'The operation is still unconfirmed. Checking again will only read its status.');
        return;
      }
      if (result.success && 'sourceCurrent' in result && result.sourceCurrent === false) {
        setRecoveryError('Undo is recorded, but the source changed afterward. Inspect the current source before restoring this editing view.');
        return;
      }
      appliedSnapshots.current = [...view.accepted];
      if (record.kind === 'apply') {
        if (result.success) {
          appliedSnapshots.current = [...view.accepted.filter(edit => edit.id !== record.previewId), { ...view.edit, editId: result.editId }];
          if (usesDrafts) setElements(rebaseDraftElements(view.elements, view.edit));
          setReview(null);
        } else if (usesDrafts) {
          // Local review can be restored without writing. Apply is still an
          // explicit action against the server's frozen proposal and source.
          setReview(view.edit); setSelectedLayerState(view.edit.layerKey);
        } else {
          restoreSnapshot(view.edit); setReview(null); setSelectedLayerState(null);
        }
      } else if (result.success) {
        appliedSnapshots.current = view.accepted.filter(edit => edit.id !== record.previewId);
        if (!('sourceCurrent' in result) || result.sourceCurrent !== false) restoreSnapshot(view.edit);
      }
      setUncertainApplyId(null); setUncertainUndoId(null); undoRecoveryRef.current = null;
      finishOperationRecovery(true); setRestoredOperation(null); operationRef.current = false;
      if (usesDrafts) await restoreStoredDraft();
      showToast(result.success
        ? `${record.kind === 'apply' ? 'Save' : 'Undo'} confirmed after reconnecting.${repositoryId ? ' Connect the project preview to continue.' : ''}`
        : record.kind === 'apply'
          ? repositoryId ? 'The save did not run. Reconnect and preview the change again.' : 'The save did not run. Your review is restored; Apply or Discard when ready.'
          : 'Undo did not run. Explicitly choose Undo when you are ready.');
    } finally { if (sequence === recoverySequenceRef.current) setRecoveryChecking(false); }
  }

  useEffect(() => {
    recoverySequenceRef.current++;
    operationRef.current = true;
    recoveryRecordRef.current = null;
    setRestoredOperation(null); setRecoveryError(''); setRecoveryChecking(false);
    const recovered = readStudioRecovery(repositoryId);
    if (recovered.status === 'empty') { void restoreStoredDraft().finally(() => { operationRef.current = false; setRecoveryBooting(false); }); return; }
    if (recovered.status === 'unavailable' || !isRecoveryView(recovered.record.view, recovered.record)) {
      setRecoveryError(recovered.status === 'unavailable' ? recovered.error : 'The saved editing view is incomplete. Inspect the current source before starting another session.');
      setRecoveryBooting(false); return;
    }
    const record = recovered.record;
    const view = record.view as StudioRecoveryView;
    const restoredPage = defaultPages.find(page => page.file === editPath(view.edit));
    if (!repositoryId && restoredPage) setSelectedPage(restoredPage);
    recoveryRecordRef.current = record;
    setElements(view.elements); setChildOrder(view.order); appliedSnapshots.current = view.accepted;
    if (!hasResponsivePreferences.current) {
      setBreakpoint(view.breakpoint); setActiveBreakpoint(usesDrafts ? view.activeBreakpoint : '');
      setViewportWidth(typeof view.viewportWidth === 'number' && Number.isInteger(view.viewportWidth) && view.viewportWidth >= 240 && view.viewportWidth <= 3840 ? view.viewportWidth : null);
    }
    setActiveVariant(view.activeVariant);
    setSelectedLayerState(repositoryId ? null : view.edit.layerKey);
    setRestoredOperation(record); setRecoveryBooting(false);
    // Restoring a tab only checks status. It cannot send Apply or Undo.
    void reconcileRestoredOperation(record);
    return () => { recoverySequenceRef.current++; };
    // Restore once for this project. Later interaction uses the explicit check.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repositoryId]);

  const runGroupOperation = async (kind: 'save' | 'undo', initial: PendingEdit, recovering = false) => {
    if ((operationRef.current || busy || isApplying) && !recovering) return;
    operationRef.current = true; setIsApplying(true);
    let edit = initial, committed = false;
    const newTransaction = !initial.groupTransactionId;
    try {
      if (!edit.groupTransactionId) {
        if (!sourceCanvas.current) throw new Error('Reconnect the source preview before saving.');
        const checked = await sourceCanvas.current.command('check', edit.sourceSelection, { patches: draftPatches(edit) });
        edit = { ...edit, groupTransactionId: crypto.randomUUID(), renderPatches: checked?.renderPatches || draftPatches(edit) };
        setReview(edit);
        const current = draftRef.current;
        if (current) storeDraft({ ...current, frames: current.frames.map((frame, index) => index === current.cursor ? { ...frame, edit } : frame) });
      }
      preserveOperation(kind === 'save' ? 'apply' : 'undo', edit);
      if (kind === 'save' && !recovering && !uncertainApplyId && edit.renderPatches?.some(patch => patch.order)) await sourceCanvas.current?.command('restore', null, { patches: [] });
      const result = await changeSetAPI(kind, edit.groupTransactionId!, Object.values(draftHeads(edit)).map(head => ({ previewId: head.id, filePath: editPath(head) })), repositoryId);
      if (!result.success || result.state !== (kind === 'save' ? 'saved' : 'undone')) {
        if (kind === 'save' && newTransaction && (['GROUP_REFUSED', 'GROUP_AUTH_DENIED', 'PREVIEW_EXPIRED'].includes(result.code || '') || isEditorBillingDenial(result.code))) {
          const unbound = { ...edit, groupTransactionId: undefined };
          setReview(unbound); finishOperationRecovery(); setUncertainApplyId(null);
          setGroupProgress(result.code === 'PREVIEW_EXPIRED' ? null : result);
          const current = draftRef.current;
          if (current) storeDraft({ ...current, frames: current.frames.map((frame, index) => index === current.cursor ? { ...frame, edit: unbound } : frame) });
          if (result.code === 'PREVIEW_EXPIRED') markDraftUnavailable();
          else showToast(result.error || 'The change set was refused before source writes. Your draft is preserved.');
          return;
        }
        if (kind === 'save') { setReview(edit); setUncertainApplyId(edit.id); }
        else { undoRecoveryRef.current = edit; setUncertainUndoId(edit.id); }
        setGroupProgress(result);
        if (result.code === 'GROUP_RECOVERY_REQUIRED' || /changed outside/i.test(result.error || '')) {
          setSourceConflict(result.error || 'A source file changed outside this change set.');
        }
        setRecoveryError(recovering ? result.error || 'This change set still needs recovery.' : '');
        showToast(result.error || 'The change set is incomplete. Check its status or explicitly resume it.');
        return;
      }
      committed = true; setGroupProgress(null);
      if (kind === 'save') appliedSnapshots.current.push({ ...edit, editId: edit.groupTransactionId });
      else { appliedSnapshots.current = appliedSnapshots.current.filter(value => value.groupTransactionId !== edit.groupTransactionId); restoreSnapshot(edit); }
      setUncertainApplyId(null); setUncertainUndoId(null); undoRecoveryRef.current = null;
      setSourceConflict(null);
      setReview(null); storeDraft(null); setReviewOpen(false); setSelectedLayerState(null);
      if (kind === 'save') setElements(previous => rebaseDraftElements(previous, edit));
      setRecoveryError(''); setRestoredOperation(null); finishOperationRecovery(true);
      const expected = kind === 'save' ? edit.renderPatches : edit.renderPatches?.map(undoRenderPatch);
      if (result.sourceCurrent === false) { showToast('The change set is recorded, but source changed afterward. Reconnect and inspect the current source.'); return; }
      try {
        await sourceCanvas.current?.reload(undefined, undefined, undefined, expected);
      } catch (reloadError) {
        if (!viteSourceProject) throw reloadError;
      }
      showToast(kind === 'save' ? 'Change set saved' : 'Change set undone');
    } catch (error) {
      if (committed) showToast('The source operation is recorded. Reconnect the preview to verify its rendered state.');
      else { showToast(error instanceof Error ? error.message : 'The change-set operation could not be confirmed.'); if (edit.groupTransactionId && recoveryRecordRef.current) { if (kind === 'save') setUncertainApplyId(edit.id); else { undoRecoveryRef.current = edit; setUncertainUndoId(edit.id); } } }
    } finally { operationRef.current = false; setIsApplying(false); }
  };

  const applySourceEdit = async () => {
    let edit = reviewRef.current;
    if (!edit || operationRef.current || draftUnavailable) return;
    if (edit.groupTransactionId || Object.keys(draftHeads(edit)).length > 1) { await runGroupOperation('save', edit); return; }
    let restoredForWrite = false;
    operationRef.current = true;
    setIsApplying(true);
    try {
      if (edit.sourceSelection && uncertainApplyId !== edit.id) {
        if (!sourceCanvas.current) throw new Error('Reconnect the actual project before applying.');
        const rendered = await sourceCanvas.current.command('check', edit.sourceSelection, { patches: edit.renderPatches });
        if (rendered?.renderPatches) { edit = { ...edit, renderPatches: rendered.renderPatches }; setReview(edit); }
      }
      const context = repositoryId ? { repositoryId, sourcePath: editPath(edit) } : {};
      if (uncertainApplyId !== edit.id) preserveOperation('apply', edit);
      if (usesDrafts && uncertainApplyId !== edit.id && edit.renderPatches?.some(patch => patch.order)) {
        // React still owns the pre-save host parents. Restore those nodes before
        // HMR reconciles the new source, then verify the saved revision below.
        await sourceCanvas.current?.command('restore', null, { patches: [] }); restoredForWrite = true;
      }
      const result = uncertainApplyId === edit.id
        ? await checkApplyOutcomeAPI(edit.id, context)
        : await applyEditAPI(edit.id, context);
      if (result.success) {
        setUncertainApplyId(null);
        setSourceConflict(null);
        appliedSnapshots.current.push({ ...edit, editId: result.editId });
        setReview(null);
        if (usesDrafts) {
          const savedEdit = edit;
          setElements(previous => rebaseDraftElements(previous, savedEdit));
          storeDraft(null); setReviewOpen(false);
          setSelectedLayerState(null);
        } else {
          setSelectedLayerState(null);
        }
        finishOperationRecovery(true);
        try {
          if (usesDrafts) {
            await sourceCanvas.current?.reload(undefined, undefined, undefined, edit.renderPatches);
          } else {
            await sourceCanvas.current?.reload(edit.sourceSelection, edit.sourceText ? undefined : edit.newClassName, edit.sourceText ? edit.newValue : undefined, edit.renderPatches);
          }
        } catch (reloadError) {
          if (!viteSourceProject) throw reloadError;
        }
        showToast('Changes saved');
      } else if (result.code === 'APPLY_NOT_APPLIED') {
        finishOperationRecovery(true);
        setUncertainApplyId(null);
        showToast(result.error || 'The original source is unchanged. Apply this reviewed change again, or discard it.');
      } else if (result.code === 'SOURCE_CHANGED' || result.code === 'APPLY_ALREADY_UNDONE' || result.code === 'PREVIEW_EXPIRED') {
        finishOperationRecovery();
        setUncertainApplyId(null);
        if (usesDrafts && result.code === 'PREVIEW_EXPIRED') {
          markDraftUnavailable();
          return;
        }
        if (usesDrafts && result.code === 'SOURCE_CHANGED') {
          const conflictMsg = result.error && /draft is preserved/i.test(result.error)
            ? result.error
            : 'The source changed outside this draft. Your draft is preserved; discard it to reload the current source.';
          setSourceConflict(conflictMsg);
          setReviewOpen(true);
          showToast(conflictMsg);
          return;
        }
        if (usesDrafts && edit.draftBase) {
          const msg = result.error || 'Source changed. Your draft is preserved.';
          if (/changed outside|outside this draft/i.test(msg)) setSourceConflict(msg);
          showToast(msg);
          return;
        }
        if (repositoryId) reloadPreview();
        restoreSnapshot(edit);
        setReview(null);
        setSelectedLayerState(null);
        showToast(result.error || 'Source changed after preview. Select again.');
      } else {
        if (result.code === 'APPLY_UNCERTAIN' || result.code === 'SOURCE_RECOVERY_REQUIRED' || uncertainApplyId === edit.id) setUncertainApplyId(edit.id);
        else finishOperationRecovery();
        showToast(result.error || 'Could not apply change. Your review is still available.');
      }
    } catch (cause) {
      showToast(cause instanceof Error ? cause.message : 'Could not apply change. Your review is still available.');
    } finally {
      if (restoredForWrite && reviewRef.current?.id === edit.id && !uncertainApplyId) { await sourceCanvas.current?.command('restore', null, { patches: edit.renderPatches || [] }).catch(() => { needsDraftReplay.current = true; }); }
      operationRef.current = false;
      setIsApplying(false);
    }
  };

  const requestSave = () => {
    if (draftUnavailable || !uncertainApplyId && needsDraftReplay.current) return;
    if (!usesDrafts || uncertainApplyId) { void applySourceEdit(); return; }
    if (operationRef.current || directDragRef.current) return;
    if (inlineSessionRef.current) {
      void sourceCanvas.current?.command('finish-text', sourceSelections.current[inlineSessionRef.current]).then(() => { saveTextRef.current = null; setSaveRequested(true); }).catch(error => showToast(error.message));
      return;
    }
    if (inlineCommittingRef.current) {
      saveTextRef.current = null;
      setSaveRequested(true);
      return;
    }
    saveTextRef.current = selectedLayer && typeof activeElement.text === 'string' && draftText !== activeElement.text ? { key: selectedLayer, text: draftText } : null;
    inlineSessionRef.current = null; setIsInlineEditing(false);
    if (saveTextRef.current && !inlineCommittingRef.current) {
      setInlineCommitKey(saveTextRef.current.key);
      void updateText(saveTextRef.current.text)?.finally(() => setInlineCommitKey(null));
    }
    setSaveRequested(true);
  };
  useEffect(() => {
    if (!saveRequested || busy || operationRef.current || inlineCommittingRef.current || deferredInlineCommit.current || saveQueueState.activeCount > 0 || saveQueueState.pendingCount > 0) return;
    setSaveRequested(false);
    const text = saveTextRef.current; saveTextRef.current = null;
    if (text && elements[text.key]?.text !== text.text) { showToast('The text could not be added to your draft. Nothing was saved.'); return; }
    void applySourceEdit();
  }, [saveRequested, busy, elements, pendingEdit, isInlineEditing, inlineCommitKey, saveQueueState.activeCount, saveQueueState.pendingCount]);

  const discardPendingEdit = async (forceClear = false) => {
    const canDiscardConflict = forceClear || Boolean(sourceConflict);
    if (usesDrafts && (draftRef.current || canDiscardConflict) && (!uncertainApplyId || canDiscardConflict) && (!operationRef.current || forceClear)) {
      operationRef.current = true;
      setIsApplying(true);
      try {
        if (!await waitForAllFileOperations() || inlineCommittingRef.current) {
          showToast('Your draft is still updating. Try discarding again when it finishes.');
          return;
        }
        inlineSessionRef.current = null;
        setIsInlineEditing(false);
        const staleIds = new Set<string>();
        for (const frame of draftRef.current?.frames || []) {
          for (const head of Object.values(draftHeads(frame.edit))) {
            if (head.id) staleIds.add(head.id);
          }
        }
        for (const head of Object.values(draftHeads(reviewRef.current))) {
          if (head.id) staleIds.add(head.id);
        }
        const baseline = draftRef.current?.frames[0];
        restoreAllPendingDirectStyles();
        inFlightMoveRef.current = {};
        pendingOptimisticChangesRef.current = {};
        if (baseline) {
          setElements(baseline.elements);
          setChildOrder(baseline.order);
        }
        setUncertainApplyId(null);
        setGroupProgress(null);
        setRecoveryError('');
        setRestoredOperation(null);
        finishOperationRecovery(true);
        const resolvedConflict = Boolean(sourceConflict || forceClear);
        setSourceConflict(null);
        setDraftUnavailable(false);
        setReview(null);
        storeDraft(null);
        setReviewOpen(false);
        if (resolvedConflict || await replaySourceDraft(null) !== 'restored') {
          reloadPreview();
          setSelectedLayerState(null);
          setSelectedLayers([]);
        }
        void Promise.all([...staleIds].map(id => discardEditAPI(id).catch(() => false)));
        showToast(resolvedConflict ? 'Draft cleared. Synced with current source.' : 'Draft discarded');
        return;
      } finally {
        operationRef.current = false;
        setIsApplying(false);
      }
    }
    const edit = reviewRef.current;
    if (!edit || operationRef.current) return;
    if (uncertainApplyId === edit.id) { showToast('Check save status before discarding. The source may already contain this change.'); return; }
    operationRef.current = true;
    setIsApplying(true);
    try {
      const discarded = await discardEditAPI(edit.id);
      if (!discarded) { showToast('Could not discard the preview. Please try again.'); return; }
      if (edit.sourceSelection) {
        try { await sourceCanvas.current?.command('discard', edit.sourceSelection); }
        catch { reloadPreview(); }
        setSelectedLayerState(null);
      }
      restoreSnapshot(edit);
      if (recoveryRecordRef.current?.previewId === edit.id) finishOperationRecovery();
      setReview(null);
      showToast('Discarded visual adjustment');
    } finally {
      operationRef.current = false;
      setIsApplying(false);
    }
  };

  const handleUndo = async () => {
    if (directDragRef.current?.type === 'move') { showToast('Release the Move handle or press Escape to cancel.'); return; }
    if (directDragRef.current) { showToast('Release the resize handle or press Escape to cancel resizing.'); return; }
    if (inlineCommittingRef.current || getFileQueueStatus().inFlight) { showToast('Finishing pending edit…'); return; }
    if (navigateDraft(-1)) return;
    if (operationRef.current || blocksReview()) { showToast(reviewNotice); return; }
    const last = undoRecoveryRef.current || appliedSnapshots.current.at(-1);
    if (!last) { showToast('There is no applied edit from this Studio session to undo.'); return; }
    if (last.groupTransactionId) { await runGroupOperation('undo', last); return; }
    if (!repositoryId && editPath(last) !== selectedPage.file) {
      const page = defaultPages.find(page => page.file === editPath(last));
      showToast(`Open ${page?.title || 'the last saved page'} before undoing its source change.`);
      return;
    }
    operationRef.current = true;
    setBusy(true);
    try {
      const context = { previewId: last.id, editId: last.editId, ...(repositoryId ? { repositoryId, sourcePath: editPath(last) } : {}) };
      if (!undoRecoveryRef.current) preserveOperation('undo', last);
      const result = undoRecoveryRef.current ? await checkUndoOutcomeAPI(last.filePath, context) : await undoEditAPI(last.filePath, context);
      if (result.success) {
        undoRecoveryRef.current = null; setUncertainUndoId(null);
        appliedSnapshots.current.pop();
        if (result.sourceCurrent !== false) restoreSnapshot(last);
        if (!usesDrafts) { setSelectedLayerState(null); await sourceCanvas.current?.reload(result.sourceCurrent === false ? undefined : last.sourceSelection, result.sourceCurrent === false || last.sourceText ? undefined : last.oldClassName, result.sourceCurrent === false ? undefined : last.sourceText ? last.sourceSelection?.textContent : undefined); }
        else {
          setSelectedLayerState(null);
          const expected = result.sourceCurrent === false ? undefined : last.renderPatches?.map(undoRenderPatch);
          await sourceCanvas.current?.reload(undefined, undefined, undefined, expected);
        }
        finishOperationRecovery(true);
        showToast(result.message || 'Restored previous source state');
      } else {
        if (result.code === 'UNDO_NOT_APPLIED') { finishOperationRecovery(true); undoRecoveryRef.current = null; setUncertainUndoId(null); }
        else if (['UNDO_UNCERTAIN', 'UNDO_RECOVERY_REQUIRED', 'OUTCOME_SCOPE_MISMATCH', 'UNDO_UNKNOWN', 'UNDO_TARGET_CHANGED'].includes(result.code || '') && (undoRecoveryRef.current || result.code === 'UNDO_UNCERTAIN' || result.code === 'UNDO_RECOVERY_REQUIRED')) { undoRecoveryRef.current = last; setUncertainUndoId(last.id); }
        else finishOperationRecovery();
        showToast(result.error || 'Could not confirm Undo. Check its status before continuing.');
      }
    } catch (cause) { showToast(cause instanceof Error ? cause.message : 'Undo could not be verified. Reconnect the project before editing again.'); }
    finally { operationRef.current = false; setBusy(false); }
  };

  // Undo and spacing shortcuts. Escape is owned by the gesture/selection handler.
  useEffect(() => {
    const handleSave = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') { e.preventDefault(); if (!(e.target instanceof Element && e.target.closest('dialog[open]'))) requestSave(); }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.target instanceof HTMLElement && (e.target.isContentEditable || e.target.closest('dialog[open], input, textarea, select'))) return;
      if ((e.metaKey || e.ctrlKey) && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) {
        e.preventDefault(); navigateDraft(1);
      } else if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        handleUndo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        const dup = activeCapabilitiesRef.current?.move.duplicate;
        if (selectedLayer && !busy && !isApplying && dup?.enabled) {
          void triggerBackendPreview('duplicate', {});
        } else if (selectedLayer && dup?.reason) {
          showToast(dup.reason);
        }
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedLayer && !isInlineEditing && !busy && !isApplying) {
        e.preventDefault();
        const rem = activeCapabilitiesRef.current?.move.remove;
        if (rem?.enabled) {
          void triggerBackendPreview('delete', {});
        } else if (rem?.reason) {
          showToast(rem.reason);
        }
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'g') {
        e.preventDefault();
        const wrapCap = activeCapabilitiesRef.current?.move.wrap;
        if (selectedLayer && !busy && !isApplying && wrapCap?.enabled) {
          void triggerBackendPreview('wrap', { containerTag: 'div', containerClassName: 'flex flex-col' });
        } else if (selectedLayer && wrapCap?.reason) {
          showToast(wrapCap.reason);
        }
      } else if (selectedLayer && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        // Controls own their arrow keys. The Move handle has its own handler;
        // navigating toolbar buttons or menus must never move source content.
        if (e.defaultPrevented || e.target instanceof Element && e.target.closest('button, a, summary, [role="separator"], [role="menu"], [role="dialog"], [role="slider"], [role="tablist"]')) return;
        e.preventDefault();
        const dir = e.key === 'ArrowUp' ? 'up' : e.key === 'ArrowDown' ? 'down' : e.key === 'ArrowLeft' ? 'left' : 'right';
        nudgeTranslation(dir, e.shiftKey ? 16 : 4);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keydown', handleSave, true);
    return () => { window.removeEventListener('keydown', handleKeyDown); window.removeEventListener('keydown', handleSave, true); };
  }, [activeElement.filePath, selectedLayer, elements, pendingEdit, activeBreakpoint, activeVariant, draft, uncertainApplyId, isApplying, draftText, freeMove, busy, isInlineEditing, saveQueueState.activeCount, saveQueueState.pendingCount, selectedPage.id, repositoryId, draftUnavailable]);

  const applyTokenSnapshot = (el: typeof activeElement, property: string, value: string, scope: string) => {
    const propKey = property === 'textAlign' ? 'alignment' : property;
    const nextToken =
      propKey === 'fontStyle'
        ? (value === 'italic' ? 'italic' : null)
        : propKey === 'textDecoration'
          ? (value === 'underline' ? 'underline' : null)
          : value;
    const nextClasses = replaceScopedUtilityToken(
      el.classes,
      scope,
      (token) => matchPropertyToken(propKey, token),
      nextToken,
    );
    const updated = { ...el, classes: nextClasses };
    if (propKey === 'padding') {
      const stripped = value.replace('p-', '');
      updated.paddingLeft = stripped;
      updated.paddingRight = stripped;
      updated.paddingTop = stripped;
      updated.paddingBottom = stripped;
    } else if (propKey === 'fontWeight') {
      updated.fontWeight = ({ 'font-normal': 'Regular', 'font-semibold': 'Semi Bold', 'font-bold': 'Bold', 'font-extrabold': 'Extra Bold' } as Record<string, string>)[value] || value.replace('font-', '');
    } else if (propKey === 'textColor') {
      updated.textColor = extractHexFromColorToken(value).replace('#', '').toUpperCase();
    } else if (propKey === 'backgroundColor') {
      updated.bgFill = value.replace('bg-', '');
    } else if (propKey === 'display') {
      updated.display = value;
    } else if (propKey === 'borderRadius') {
      updated.borderRadius = value;
    } else if (propKey === 'fontFamily') {
      updated.typeface = formatFontFamilyLabel(value);
    } else if (propKey === 'width') {
      updated.width = value;
    } else if (propKey === 'maxWidth') {
      updated.maxWidth = value;
    }
    return updated;
  };

  // Update property helper (0ms optimistic visual + serialized background AST/Tailwind queue; supports batch multi-select)
  const queueStyleChangeForKey = (
    key: string,
    changes: Array<{ property: string; value: string }>,
    payload: Record<string, any>
  ) => {
    const prevSnapshot = latestElementsRef.current[key];
    if (!prevSnapshot) return;
    const explicitScope = activeBreakpoint || activeVariant || '';
    if (activeVariant) {
      showToast('Edit this state in source. The live canvas cannot verify state changes.');
      return;
    }
    const normalizedChanges = changes.map(c => ({ property: c.property === 'textAlign' ? 'alignment' : c.property, value: c.value }));
    const checksSharedLayout = normalizedChanges.some(({ property }) => Object.hasOwn(sizePrefixes, property));
    const scope = resolveEffectiveStyleScope(prevSnapshot.classes, normalizedChanges[0].property, explicitScope);

    if (!['', 'hover', 'focus', 'focus-visible', 'active', 'dark'].includes(scope) && !responsiveScopes.some(s => s.name === scope)) {
      showToast('This breakpoint cannot yet be previewed precisely. Nothing was changed.');
      return;
    }
    const importedScopeSupported = !scope || (usesDrafts && (
      responsiveScopes.some(s => s.name === scope) ||
      ['hover', 'focus', 'focus-visible', 'active', 'dark'].includes(scope)
    ));
    if (repositoryId && !importedScopeSupported) {
      showToast('This live-page operation is not yet visually verified. Nothing was changed.');
      return;
    }

    const fontChange = normalizedChanges.find(c => c.property === 'fontFamily');
    const resolvedFontUrl = payload.fontUrl || (fontChange ? googleFontsStylesheetUrlForUtility(fontChange.value) || undefined : undefined);

    if (usesDrafts && !draftRef.current) {
      storeDraft({ version: 1, frames: [{ elements: latestElementsRef.current, order: childOrder, edit: null }], cursor: 0 });
    }

    const seq = (optimisticStyleSeqRef.current[key] || 0) + 1;
    optimisticStyleSeqRef.current[key] = seq;
    markStyleSettlementPending(key, 1);

    const selection = sourceSelections.current[key];
    const canvas = sourceCanvas.current;
    let styleIntentId: number | undefined;
    const actionColor = /^(a|button)$/.test(prevSnapshot.tag) &&
      normalizedChanges.some(({ property }) => property === 'textColor' || property === 'backgroundColor');
    if (!checksSharedLayout && !actionColor && !scope && repositoryId && usesDrafts && canvas && selection && !directDragRef.current && !inlineSessionRef.current) {
      const declaration = document.createElement('span');
      describeOptimisticStyles(declaration, normalizedChanges, true);
      const style = declaration.style;
      const previewStyles = new Map(Array.from(style, name => [name, style.getPropertyValue(name)] as const));
      // CSSOM cannot expand a var() shorthand until it is on the actual page.
      for (const shorthand of ['padding', 'gap', 'border-color', 'border-radius']) {
        const value = style.getPropertyValue(shorthand);
        if (value) previewStyles.set(shorthand, value);
      }
      const styles = [...previewStyles].filter(([, value]) => value !== '');
      if (styles.length) {
        styleIntentId = ++styleIntentIdRef.current;
        canvas.sendStyleIntent(styleIntentId, selection, styles);
      }
    }

    const usesLocalOptimisticStyle = !checksSharedLayout && !actionColor && !scope && !repositoryId;
    if (usesLocalOptimisticStyle || styleIntentId !== undefined) {
      let propMap = pendingOptimisticChangesRef.current[key];
      if (!propMap) {
        propMap = new Map();
        pendingOptimisticChangesRef.current[key] = propMap;
      }
      for (const ch of normalizedChanges) {
        propMap.set(ch.property, {
          value: ch.value,
          seq,
          fontUrl: ch.property === 'fontFamily' ? resolvedFontUrl : undefined,
        });
      }
    }
    if (usesLocalOptimisticStyle) {
      setElements((prev) => {
        let el = prev[key];
        if (!el) return prev;
        for (const ch of normalizedChanges) {
          el = applyTokenSnapshot(el, ch.property, ch.value, scope);
        }
        return { ...prev, [key]: el };
      });
      applyOptimisticStyleToIframe(key, normalizedChanges, resolvedFontUrl);
    }

    const flushRemainingOptimistic = (dropUpToSeq: number, removeExactSeq?: number) => {
      const propMap = pendingOptimisticChangesRef.current[key];
      if (!propMap) return;
      const remaining: Array<{ property: string; value: string }> = [];
      let nextFontUrl: string | undefined;
      for (const [prop, entry] of propMap.entries()) {
        if (removeExactSeq !== undefined ? entry.seq === removeExactSeq : entry.seq <= dropUpToSeq) {
          propMap.delete(prop);
        } else {
          remaining.push({ property: prop, value: entry.value });
          if (entry.fontUrl) nextFontUrl = entry.fontUrl;
        }
      }
      if (propMap.size === 0) {
        delete pendingOptimisticChangesRef.current[key];
      } else if (remaining.length > 0 && usesLocalOptimisticStyle) {
        applyOptimisticStyleToIframe(key, remaining, nextFontUrl);
      }
    };

    void enqueueFileOperation(
      prevSnapshot.filePath,
      async () => {
        const keyCaps = key === selectedLayer ? activeCapabilitiesRef.current : null;
        const inspectedForKey = key === selectedLayer ? sourceInspection?.result : undefined;
        const mode = keyCaps?.styleMode ?? (inspectedForKey?.cssModuleClass ? 'stylesheet' : (tailwindVerified === false && inspectedForKey?.inlineStyleEditable ? 'inline' : 'tailwind'));
        const isDirectCss = mode === 'stylesheet' || mode === 'inline';
        if (isDirectCss) {
          const cssProp = normalizedChanges[0].property;
          const cssVal = resolveCssStyleDeclaration(cssProp, normalizedChanges[0].value);
          if (cssVal === null) {
            showToast('Choose a value supported by this project’s CSS.');
            throw new Error('PREVIEW_REJECTED');
          }
          const directKind = mode === 'stylesheet' ? 'stylesheet-style' : 'inline-style';
          const ok = Boolean(
            await triggerBackendPreviewRef.current(
              directKind,
              {
                property: cssProp,
                value: cssVal,
                ...(mode === 'stylesheet' && inspectedForKey?.cssModuleFile ? { stylesheetPath: inspectedForKey.cssModuleFile } : {}),
                ...(mode === 'stylesheet' && inspectedForKey?.cssModuleClass ? { selector: `.${inspectedForKey.cssModuleClass.replace(/^[^.]+\./, '')}` } : {}),
                ...(selection?.revision ? { sourceRevision: selection.revision } : {}),
                ...(resolvedFontUrl ? { fontUrl: resolvedFontUrl } : {}),
              },
              key,
              undefined,
              true,
              () => restorePendingDirectStyle(key),
              {
                baselineElement: prevSnapshot,
                seq,
                afterBridgePreview: repositoryId ? undefined : () => flushRemainingOptimistic(seq),
              },
              styleIntentId,
            )
          );
          if (!ok) {
            throw new Error('PREVIEW_REJECTED');
          }
          return true;
        }
        const ok = Boolean(
          await triggerBackendPreviewRef.current(
            'style',
            { ...payload, breakpoint: scope, ...(selection?.revision ? { sourceRevision: selection.revision } : {}),
              ...(resolvedFontUrl ? { fontUrl: resolvedFontUrl } : {}) },
            key,
            undefined,
            true,
            () => restorePendingDirectStyle(key),
            {
              baselineElement: prevSnapshot,
              seq,
              afterBridgePreview: repositoryId ? undefined : () => flushRemainingOptimistic(seq),
            },
            styleIntentId,
          )
        );
        if (!ok) {
          throw new Error('PREVIEW_REJECTED');
        }
        return true;
      },
      {
        onRollback: () => {
          restorePendingDirectStyle(key);
          flushRemainingOptimistic(seq, seq);
          if (!repositoryId && prevSnapshot && optimisticStyleSeqRef.current[key] === seq) {
            setElements(prev => (prev[key] ? { ...prev, [key]: prevSnapshot } : prev));
          }
        },
      }
    ).catch((err) => {
      if (err?.message !== 'PREVIEW_REJECTED') console.warn('[Style Queue Error]:', err);
    }).finally(() => {
      if (styleIntentId !== undefined) {
        canvas?.sendStyleIntent(styleIntentId);
        flushRemainingOptimistic(seq, seq);
      }
      markStyleSettlementPending(key, -1);
    });
  };

  const styleTargetKeys = () => selectedLayersRef.current.length > 1
    ? [...selectedLayersRef.current]
    : selectedLayer ? [selectedLayer] : [];

  const queueStyleChange = (
    changes: Array<{ property: string; value: string }>,
    payload: Record<string, any>,
    targetKeys = styleTargetKeys()
  ) => {
    if (targetKeys.length === 0 || changes.length === 0) return;
    if (operationRef.current || draftReplayPromise.current || blocksReview() || undoRecoveryRef.current) {
      showToast(undoRecoveryRef.current ? 'Check Undo status before making another change.' : reviewNotice);
      return;
    }
    if (changes.some(change => change.property === 'textColor') &&
      !targetKeys.every(key => selectionAcceptsTextColor(sourceSelections.current[key], latestElementsRef.current[key]))) {
      showToast('Select the text you want to recolor. This selection does not control its text color.');
      return;
    }
    for (const key of targetKeys) {
      queueStyleChangeForKey(key, changes, payload);
    }
  };

  const queueInlineTextSpanStyle = (
    key: string,
    range: { key: string; start: number; end: number; text: string; spanClassName: string | null },
    property: string,
    value: string,
  ) => {
    const prevSnapshot = latestElementsRef.current[key] ? { ...latestElementsRef.current[key] } : null;
    if (!prevSnapshot) return;
    const selection = sourceSelections.current[key];
    const scope = resolveEffectiveStyleScope(range.spanClassName || '', property, activeBreakpoint || activeVariant || '');
    const fontUrl = property === 'fontFamily' ? googleFontsStylesheetUrlForUtility(value) || undefined : undefined;
    markStyleSettlementPending(key, 1);
    void enqueueFileOperation(
      prevSnapshot.filePath,
      async () => {
        if (inlineSessionRef.current === key && selection) {
          const editedText = draftTextRef.current;
          const baselineText = selection.textContent ?? prevSnapshot.text ?? '';
          inlineSessionRef.current = null;
          setIsInlineEditing(false);
          if (editedText && editedText !== baselineText) {
            const committed = await sourceCanvas.current?.command('finish-text', selection);
            const value = committed?.textCommit?.text ?? editedText;
            const saved = await triggerBackendPreviewRef.current('text', { value, textSegments: committed?.textCommit?.textSegments }, key, () => {
              setElements(prev => (prev[key] ? { ...prev, [key]: { ...prev[key], text: value } } : prev));
            }, true);
            if (!saved) {
              await sourceCanvas.current?.command('cancel-text', selection).catch(() => {});
              throw new Error('PREVIEW_REJECTED');
            }
          } else {
            await sourceCanvas.current?.command('cancel-text', selection).catch(() => {});
          }
        }
        const ok = Boolean(
          await triggerBackendPreviewRef.current(
            'text-span',
            {
              start: range.start,
              end: range.end,
              selectedText: range.text,
              property,
              value,
              breakpoint: scope,
              ...(sourceSelections.current[key]?.revision ? { sourceRevision: sourceSelections.current[key].revision } : {}),
              ...(fontUrl ? { fontUrl } : {}),
            },
            key,
            undefined,
            true,
          )
        );
        if (!ok) throw new Error('PREVIEW_REJECTED');
        return true;
      },
    ).catch((err) => {
      if (err?.message !== 'PREVIEW_REJECTED') console.warn('[TextSpan Style Error]:', err);
    }).finally(() => markStyleSettlementPending(key, -1));
  };

  const updateStyle = (property: string, value: string, targetKeys?: string[]) => {
    const propKey = property === 'textAlign' ? 'alignment' : property;
    const activeRange = inlineTextRangeRef.current;
    if (
      !targetKeys
      && selectedLayer
      && activeRange
      && activeRange.key === selectedLayer
      && (INLINE_SPAN_STYLE_PROPERTIES as ReadonlySet<string>).has(propKey)
    ) {
      queueInlineTextSpanStyle(selectedLayer, activeRange, propKey, value);
      return;
    }
    if (propKey === 'whitespace') {
      const keys = targetKeys ?? styleTargetKeys();
      const targetKey = keys[0];
      const classes = (targetKey ? latestElementsRef.current[targetKey]?.classes : activeElement.classes) || '';
      const selection = targetKey ? sourceSelections.current[targetKey] : undefined;
      const parentLayer = selection?.parentKey ? sourceLayers.find(l => l.key === selection.parentKey) : undefined;
      const scope = resolveEffectiveStyleScope(classes, propKey, activeBreakpoint || activeVariant || '');
      const changes = buildWhitespaceStyleChanges(classes, value, scope, {
        display: selection?.computed.display,
        parentDisplay: selection?.computed.parentDisplay ?? parentLayer?.computed.display,
        parentFlexDirection: parentLayer?.computed.flexDirection,
        overflowX: selection?.computed.overflowX || selection?.computed.overflow,
      });
      queueStyleChange(changes, {
        property: propKey,
        value,
        ...(changes.length > 1 ? { changes } : {}),
      }, targetKeys);
      return;
    }
    queueStyleChange([{ property: propKey, value }], { property: propKey, value }, targetKeys);
  };

  const applyStylePreset = (preset: { id?: string; label: string; changes: Array<{ property: string; value: string }>; fontUrl?: string }) => {
    if (preset.changes.length === 0) return;
    queueStyleChange(preset.changes, {
      property: preset.changes[0].property,
      value: preset.changes[0].value,
      changes: preset.changes,
      summaryLabel: `${preset.label} style`,
      fontUrl: preset.fontUrl,
    });
  };

  const handleCopyStyles = () => {
    if (!selectedLayer) return;
    const classes = (latestElementsRef.current[selectedLayer]?.classes ?? activeElement.classes ?? '').trim();
    setCopiedStyles({ classes, label: activeElement.tag });
    try { void navigator.clipboard?.writeText(classes)?.catch(() => { }); } catch { }
    showToast('Styles copied');
  };
  handleCopyStylesRef.current = handleCopyStyles;

  const handlePasteStyles = async () => {
    if (!selectedLayer) return;
    let rawClasses = copiedStyles?.classes ?? '';
    if (!rawClasses) {
      try {
        rawClasses = (await navigator.clipboard?.readText()) || '';
      } catch {
        rawClasses = '';
      }
    }
    const includeTypography = selectedLayersRef.current.length > 1
      ? selectedLayersRef.current.every(k => capabilitiesFor({
        tag: latestElementsRef.current[k]?.tag || 'div',
        computed: sourceSelections.current[k]?.computed || {},
      }).isText)
      : activeCapabilities.isText;
    const { changes: copiedChanges, fontUrl } = extractStyleChangesFromClasses(rawClasses, {
      includeTypography,
    });
    const changes = copiedChanges.filter(change => change.property !== 'textColor' || activeCapabilities.inspector.controls.textColor.visible);
    if (changes.length === 0) {
      showToast('No copied styles to paste yet. Copy styles from an element first.');
      return;
    }
    queueStyleChange(changes, {
      property: changes[0].property,
      value: changes[0].value,
      changes,
      summaryLabel: 'Paste styles',
      ...(fontUrl ? { fontUrl } : {}),
    });
    showToast(selectedLayersRef.current.length > 1 ? `Pasted styles to ${selectedLayersRef.current.length} elements` : 'Styles pasted');
  };
  handlePasteStylesRef.current = handlePasteStyles;

  const handleInsertAsset = async (presetId: string) => {
    const preset = INSERTABLE_ELEMENT_PRESETS.find(item => item.id === presetId);
    if (!preset) return;
    await triggerBackendPreview('insert', { presetId, presetName: preset.name });
  };

  const handleClassTokenChange = (operation: 'add' | 'remove', rawToken: string) => {
    if (!selectedLayer) return;
    const token = rawToken.trim();
    if (!token) return;
    if (operationRef.current || draftReplayPromise.current || blocksReview() || undoRecoveryRef.current) {
      showToast(undoRecoveryRef.current ? 'Check Undo status before making another change.' : reviewNotice);
      return;
    }
    const key = selectedLayer;
    const prevSnapshot = latestElementsRef.current[key] || activeElement;
    const prevTokens = (prevSnapshot.classes || '').split(/\s+/).filter(Boolean);
    if (operation === 'add' && prevTokens.includes(token)) {
      showToast(`'${token}' is already applied.`);
      return;
    }
    if (operation === 'remove' && !prevTokens.includes(token)) return;
    const nextTokens = operation === 'add'
      ? [...prevTokens, token]
      : prevTokens.filter(t => t !== token);
    const nextClassString = nextTokens.join(' ');
    const seq = (optimisticStyleSeqRef.current[key] || 0) + 1;
    optimisticStyleSeqRef.current[key] = seq;
    markStyleSettlementPending(key, 1);

    if (usesDrafts && !draftRef.current) {
      storeDraft({ version: 1, frames: [{ elements: latestElementsRef.current, order: childOrder, edit: null }], cursor: 0 });
    }
    const nextSnapshot = { ...prevSnapshot, classes: nextClassString };
    latestElementsRef.current = { ...latestElementsRef.current, [key]: nextSnapshot };
    setElements(prev => {
      const el = prev[key];
      if (!el) return prev;
      return { ...prev, [key]: { ...el, classes: nextClassString } };
    });

    void enqueueFileOperation(
      prevSnapshot.filePath,
      async () => {
        const ok = Boolean(
          await triggerBackendPreviewRef.current(
            'class-token',
            { operation, token },
            key,
            undefined,
            true,
            undefined,
            { baselineElement: prevSnapshot, seq }
          )
        );
        if (!ok) throw new Error('PREVIEW_REJECTED');
        return true;
      },
      {
        onRollback: () => {
          if (prevSnapshot && optimisticStyleSeqRef.current[key] === seq) {
            setElements(prev => (prev[key] ? { ...prev, [key]: prevSnapshot } : prev));
          }
        },
      }
    ).catch((err) => {
      if (err?.message !== 'PREVIEW_REJECTED') console.warn('[Class Token Error]:', err);
    }).finally(() => markStyleSettlementPending(key, -1));
  };

  const updateElementProp = (
    key: string, val: string,
    backendChange?: { kind: 'style' | 'text' | 'reorder' | 'nudge'; prop?: string; val?: string }
  ) => {
    if (!selectedLayer) return;
    if (!backendChange) {
      showToast('This control cannot yet write a verified source change. Nothing was changed.');
      return;
    }
    if (backendChange.kind === 'text') { updateText(val); return; }
    if (backendChange.kind === 'style' && backendChange.prop && backendChange.val) {
      updateStyle(backendChange.prop, backendChange.val);
    }
  };

  const updateText = (newVal?: string) => {
    const entered = newVal !== undefined ? newVal : draftText;
    const textVal = activeCapabilities.isActionElement ? entered.trim() : entered;
    if (!selectedLayer || !textVal.trim() || textVal === activeElement.text) return;
    const key = selectedLayer;
    return triggerBackendPreview('text', { value: textVal }, key, () => {
      setElements(prev => ({ ...prev, [key]: { ...prev[key], text: textVal } }));
    });
  };

  function draftedTextSegments(selection: SourceSelection) {
    return draftHeads(reviewRef.current)[selection.path]?.renderPatches?.find(patch =>
      patch.before.path === selection.path && patch.before.line === selection.line && patch.before.column === selection.column && patch.textSegments)?.textSegments;
  }
  const beginInlineText = (key: string, range?: CanvasTextRange, started = false) => {
    const selection = sourceSelections.current[key];
    if (!selection) return;
    const refuseStarted = () => {
      if (started) void sourceCanvas.current?.command('cancel-text', selection).catch(() => {});
    };
    if (!usesDrafts || operationRef.current || inlineSessionRef.current || inlineCommittingRef.current || draftReplayPromise.current || busy || blocksReview() || undoRecoveryRef.current) {
      if (inlineSessionRef.current !== key) refuseStarted();
      return;
    }
    if (activeBreakpoint || activeVariant) {
      refuseStarted();
      showToast('Choose All sizes and the Default state to edit text.');
      return;
    }
    const request = ++inlineRequestRef.current;
    const inspectionKey = sourceInspectionKey(repositoryId, selection);
    const selectionIsCurrent = () => request === inlineRequestRef.current && sourceSelection.current && sourceKey(sourceSelection.current) === key &&
      sourceSelection.current.revision === selection.revision;
    const openLiveField = (item?: InlineListTextTarget) => {
      inlineSessionRef.current = key;
      inlineOriginalTextRef.current = selection.textContent || '';
      inlinePropRef.current = null;
      inlineListTarget.current = item ?? null;
      activeInlineInspection.current = null;
      setInlineTextRange(range ? { key, ...range, spanClassName: range.spanClassName ?? null } : null);
      setSelectedLayerState(key);
      draftTextRef.current = selection.textContent || '';
      setDraftText(selection.textContent || '');
      setIsInlineEditing(true);
      setShowQuickActions(false);
      if (!started) void sourceCanvas.current?.command('begin-text', selection, { range, item }).catch(error => {
        if (inlineSessionRef.current !== key || request !== inlineRequestRef.current) return;
        cancelInlineText(key, false);
        showToast(error.message);
      });
    };
    if (selection.itemIndex !== undefined) {
      if (!inspectionKey) return;
      void inspectImportedSelection(selection, inspectionKey).then(inspection => {
        if (!selectionIsCurrent() || operationRef.current || inlineSessionRef.current || draftReplayPromise.current) return;
        const value = editableListValue(sourceSelection.current, inspection);
        if (!value || hasAnotherSourceInstance(selection, sourceLayersRef.current)) {
          showToast(inspection.reason || 'The item’s text could not be matched to an editable source value.');
          return;
        }
        const { item, textContent, itemIndex, itemVariant } = value;
        if (!item.numeric && !item.jsxLabel && !item.prefix && !item.suffix && selection.inlineTextEditable && selection.textRangeSelectable) {
          openLiveField({ itemIndex, itemVariant, expectedText: textContent });
        } else setEditingItem({ key: inspectionKey, range });
      }).catch(error => {
        if (selectionIsCurrent()) showToast(error instanceof Error ? error.message : 'Could not verify this item’s text.');
      });
      return;
    }
    if (!(selection.inlineTextEditable || selection.formattedTextEditable) || !capabilitiesFor({
        tag: selection.tagName,
        classes: selection.className,
        computed: selection.computed,
        hasNonTextChildren: selection.hasNonTextChildren,
        textEditable: true,
        textContent: selection.textContent,
      }).isText) {
      refuseStarted();
      return;
    }

    if (!textInspectionCache.current[key]) {
      prefetchTextInspection(selection);
    }
    const inspectPromise = textInspectionCache.current[key];
    const verifiedText = inspectionKey && inspectionCache.peek(inspectionKey)?.directTextEdit;
    if (!started && selection.instance && definitionStyleKey !== key && !verifiedText && inspectPromise) {
      void inspectPromise.then(res => {
        if (!selectionIsCurrent() || operationRef.current || inlineSessionRef.current || directDragRef.current || draftReplayPromise.current) return;
        if (!res.safe) {
          if (textInspectionCache.current[key] === inspectPromise) delete textInspectionCache.current[key];
          if (res.error) showToast(res.error);
          return;
        }
        openLiveField();
        activeInlineInspection.current = inspectPromise;
        inlinePropRef.current = res.prop ?? null;
      });
      return;
    }

    openLiveField();
    activeInlineInspection.current = inspectPromise || null;
    if (inspectPromise) {
      void inspectPromise.then(res => {
        if (inlineSessionRef.current !== key || request !== inlineRequestRef.current) return;
        if (!res.safe) {
          if (textInspectionCache.current[key] === inspectPromise) delete textInspectionCache.current[key];
          cancelInlineText(key);
          if (res.error) showToast(res.error);
        } else if (res.prop) {
          inlinePropRef.current = res.prop;
        }
      });
    }
  };
  const finishInlineText = async (key: string, text: string, textSegments?: CanvasTextEdit) => {
    if (inlineSessionRef.current !== key) return;
    const trimLabel = ['a', 'button'].includes(elements[key]?.tag);
    const original = trimLabel ? inlineOriginalTextRef.current.trim() : inlineOriginalTextRef.current;
    if (trimLabel) text = text.trim();
    if (!text.trim()) { cancelInlineText(key); showToast('Empty text was not applied. The previous wording is restored.'); return; }
    if (text !== original && unstagedTextRef.current[key] !== text) {
      storeUnstagedText({ ...unstagedTextRef.current, [key]: text });
    }
    if (operationRef.current) { deferredInlineCommit.current = { key, text, textSegments }; return; }
    const listTarget = inlineListTarget.current;
    inlineListTarget.current = null;
    inlineSessionRef.current = null; setIsInlineEditing(false); setDraftText(text);
    setInlineTextRange(null);
    if (text === original) {
      if (queuedSelectionRef.current !== undefined) {
        const next = queuedSelectionRef.current;
        queuedSelectionRef.current = undefined;
        setSelectedLayerState(next);
        if (next && sourceSelections.current[next]) {
          sourceSelection.current = sourceSelections.current[next];
          void sourceCanvas.current?.command('select', sourceSelections.current[next]).catch(() => { });
        } else if (next === null) {
          sourceSelection.current = null;
          void sourceCanvas.current?.command('select', null).catch(() => { });
        }
      }
      return;
    }

    inlineCommittingRef.current = true; setInlineCommitKey(key);
    const selection = sourceSelections.current[key];
    const documentId = currentBridgeDocRef.current;
    const drag = directDragRef.current;
    const resize = drag?.desktop && drag.type === 'resize' && drag.key === key ? drag : null;
    const inspection = activeInlineInspection.current ?? undefined;
    activeInlineInspection.current = null;
    const knownProp = inlinePropRef.current?.key === key ? inlinePropRef.current : null;
    inlinePropRef.current = null;
    const stageText = async (result: Awaited<typeof inspection>) => {
      if (!sourceReadyRef.current || currentBridgeDocRef.current !== documentId) {
        setSaveRequested(false);
        showToast('The preview reconnected before this text could be staged. Your wording is available in the toolbar.');
        return;
      }
      if (result && !result.safe) {
        setSaveRequested(false);
        cancelInlineText(key);
        if (result.error) showToast(result.error);
        return;
      }
      delete textInspectionCache.current[key];

      const prop = result?.prop ?? knownProp;
      const success = await triggerBackendPreviewRef.current(listTarget ? 'list-data' : prop ? 'component' : 'text', {
        value: text, textSegments, breakpoint: '', ...listTarget, ...(prop ? { property: prop.property, owner: prop.owner, definition: prop.definition } : {}),
      }, key, () => setElements(previous => ({ ...previous, [key]: { ...previous[key], text } })), true);
      if (!success) {
        setSaveRequested(false);
        if (currentBridgeDocRef.current === documentId) await sourceCanvas.current?.command('cancel-text', sourceSelections.current[key]);
      }
    };
    try {
      if (resize) {
        // Queue the wording now, but keep all draft writes off the pointer path.
        resize.inlineTextPending = true;
        await enqueueFileOperation(resize.filePath, async () => {
          await waitForActiveDragEnd(key);
          await stageText(await inspection);
        });
      } else {
        const filePath = selection?.path ?? latestElementsRef.current[key]?.filePath;
        if (!filePath) throw new Error('Select the source text again before editing.');
        if (selection?.instance) {
          const result = await inspection;
          const ownerFile = (result?.prop ?? knownProp)?.owner?.filePath;
          await enqueueFileOperation(ownerFile ?? filePath, () => stageText(result));
        } else {
          await enqueueFileOperation(filePath, async () => stageText(await inspection));
        }
      }
    } catch (error) {
      setSaveRequested(false);
      showToast(error instanceof Error ? error.message : 'Could not stage the text edit.');
    } finally {
      inlineCommittingRef.current = false; setInlineCommitKey(null);
      if (queuedSelectionRef.current !== undefined) {
        const next = queuedSelectionRef.current;
        queuedSelectionRef.current = undefined;
        setSelectedLayerState(next);
        if (next && sourceSelections.current[next]) {
          sourceSelection.current = sourceSelections.current[next];
          void sourceCanvas.current?.command('select', sourceSelections.current[next]).catch(() => { });
        } else if (next === null) {
          sourceSelection.current = null;
          void sourceCanvas.current?.command('select', null).catch(() => { });
        }
      }
    }
  };
  const cancelInlineText = (key: string, notifyPreview = true) => {
    inlineRequestRef.current++;
    inlinePropRef.current = null;
    inlineListTarget.current = null;
    activeInlineInspection.current = null;
    deferredInlineCommit.current = null;
    inlineSessionRef.current = null; setIsInlineEditing(false); setDraftText(elements[key]?.text || '');
    setInlineTextRange(null);
    if (notifyPreview) void sourceCanvas.current?.command('cancel-text', sourceSelections.current[key]).catch(() => { });
  };
  useEffect(() => {
    if (busy || operationRef.current || !deferredInlineCommit.current) return;
    const commit = deferredInlineCommit.current; deferredInlineCommit.current = null;
    finishInlineText(commit.key, commit.text, commit.textSegments);
  }, [busy]);
  const receiveSourceText = (type: string, selection?: SourceSelection, text?: string, shift?: boolean, extra?: any, details?: { started?: boolean; textSegments?: CanvasTextEdit }) => {
    if (type === 'text-selection' && selection) {
      const key = sourceKey(selection);
      if (!extra || typeof extra.start !== 'number' || typeof extra.end !== 'number' || typeof extra.text !== 'string') {
        if (inlineTextRangeRef.current?.key === key) setInlineTextRange(null);
        return;
      }
      setInlineTextRange({
        key,
        start: extra.start,
        end: extra.end,
        text: extra.text,
        spanClassName: typeof extra.spanClassName === 'string' ? extra.spanClassName : null,
      });
      return;
    }
    if (type === 'text-draft') {
      setInlineTextRange(null);
      draftTextRef.current = text || '';
      setDraftText(text || '');
      if (selectedLayer) {
        const liveEl = findSourceElementInDocument(sourceCanvas.current?.getDocument?.(), sourceSelections.current[selectedLayer]);
        const liveView = liveEl?.ownerDocument?.defaultView;
        if (liveEl && liveView) {
          const st = liveView.getComputedStyle(liveEl);
          const ov = st.overflowWrap === 'normal' && st.wordBreak !== 'break-all' && st.whiteSpace !== 'nowrap' && liveEl.scrollWidth > liveEl.clientWidth + 2;
          setSelectedTextOverflows(prev => prev === ov ? prev : ov);
        }
      }
      return;
    }
    if (type === 'text-commit' && selection) { finishInlineText(sourceKey(selection), text || '', details?.textSegments); return; }
    if (type === 'text-cancel' && selection) {
      const key = sourceKey(selection);
      if (inlineSessionRef.current === key) cancelInlineText(key, false);
      return;
    }
    if (type === 'text-request' && selection) {
      receiveSourceSelection(selection);
      const range = extra && Number.isInteger(extra.start) && Number.isInteger(extra.end) && typeof extra.text === 'string'
        ? { start: extra.start, end: extra.end, text: extra.text } : undefined;
      beginInlineText(sourceKey(selection), range, details?.started);
      return;
    }
    if (type === 'save-request') { saveTextRef.current = null; setSaveRequested(true); return; }
    if (type === 'shortcut') {
      if (text === 'alt-mod-c') { handleCopyStylesRef.current(); return; }
      if (text === 'alt-mod-v') { void handlePasteStylesRef.current(); return; }
      if (text === 'Escape') {
        if (contextMenuRef.current) { setContextMenu(null); return; }
        if (directDragRef.current) { cancelActiveDragRef.current?.(); return; }
        if (destinationSource.current) cancelDestination();
        else if (windowMode && (windowPanel || rightDockTool !== null)) {
          setWindowPanel(null);
          setRightDockTool(null);
        } else if (selectedLayer) {
          const parentKey = sourceSelections.current[selectedLayer]?.parentKey || sourceLayers.find(l => l.key === selectedLayer)?.parentKey;
          if (parentKey) setSelectedLayer(parentKey);
          else setSelectedLayer(null);
        }
      } else if (text?.toLowerCase() === 's') requestSave();
      else if (text?.toLowerCase() === 'y' || (text?.toLowerCase() === 'z' && shift)) navigateDraft(1);
      else if (text?.toLowerCase() === 'z') void handleUndo();
      else if (selectedLayer && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(text || '')) {
        const dir = text === 'ArrowUp' ? 'up' : text === 'ArrowDown' ? 'down' : text === 'ArrowLeft' ? 'left' : 'right';
        nudgeTranslation(dir, shift ? 16 : 4);
      }
    }
  };

  const reorderSibling = (direction: 'earlier' | 'later') => {
    if (!selectedLayer) return;
    const order = canvasReorderContext(selectedLayer, sourceSelections.current[selectedLayer], sourceLayers);
    if (!order) return;
    const next = order.siblingsInOrder[order.selfIndex + (direction === 'earlier' ? -1 : 1)];
    if (!next) return;
    void triggerBackendPreview('reorder', { targetIndex: order.allSiblings.findIndex(layer => layer.key === next.key) });
  };

  const nudgeTranslation = (direction: 'up' | 'down' | 'left' | 'right', step = 4) => {
    if (!selectedLayer) return;
    if (operationRef.current) {
      queuedNudgeRef.current = { dir: direction, step };
      return;
    }
    if (!activeCapabilities.move.dragEnabled) { showToast(activeCapabilities.move.dragReason || 'To move an element, choose All sizes and the Default state.'); return; }

    const computed = selectedLayer ? sourceSelections.current[selectedLayer]?.computed : undefined;
    const isOutOfFlow = computed?.position === 'absolute' || computed?.position === 'fixed';

    if (isOutOfFlow && !freeMove) { showToast('Enable Free Move to change the position of this element.'); return; }
    if (freeMove) {
      if (computed?.display === 'inline' && activeElement.tag !== 'img') {
        showToast('Free Move needs a box. Move the containing element or use flow spacing.');
        return;
      }
      const key = selectedLayer;
      const documentId = currentBridgeDocRef.current;
      const nudge = async () => {
        if (usesDrafts && (!sourceReadyRef.current || currentBridgeDocRef.current !== documentId)) {
          showToast('The preview reconnected before this edit could be staged. Try the edit again.');
          return;
        }
        const current = sourceSelections.current[key];
        const base = readTranslation(current?.className ?? activeElement.classes, current?.inlineTranslate);
        const next = vecAdd(base, {
          x: direction === 'left' ? -step : direction === 'right' ? step : 0,
          y: direction === 'up' ? -step : direction === 'down' ? step : 0,
        });
        return triggerBackendPreview('move', next, key, undefined, usesDrafts);
      };
      const queued = usesDrafts ? enqueueFileOperation(activeElement.filePath, nudge) : nudge();
      void queued.catch(error => showToast(error instanceof Error ? error.message : 'This element cannot be moved safely.'));
    } else {
      // Swap translate-y out for margin/gap in flow layout so elements push each other instead of overlapping!
      void triggerBackendPreview('nudge', { direction, stepSize: step >= 16 ? 'big' : 'normal' });
    }
  };

  const stepFontSize = (delta: number) => {
    const tokens = scopeTokens(activeElement.classes);
    const currentClass = tokens.find(t => /^text-(?:xs|sm|base|lg|xl|[2-9]xl|\[\d+(?:\.\d+)?(?:px|rem|em)\])$/.test(t)) || 'text-base';
    const sizes = styleOptions.fontSize as readonly string[];
    let curIdx = sizes.indexOf(currentClass);
    if (curIdx < 0) {
      const pxMatch = currentClass.match(/^text-\[(\d+(?:\.\d+)?)px\]$/);
      const px = pxMatch ? parseFloat(pxMatch[1]) : FONT_SIZE_TO_PX[currentClass.replace('text-', '')] || parseFloat(String(previewStyleFor(activeElement).fontSize || '16')) || 16;
      const nearest = findNearestFontSizeStep(`text-[${Math.round(px)}px]`).token;
      curIdx = sizes.indexOf(nearest);
      if (curIdx < 0) {
        let bestDist = Infinity;
        sizes.forEach((tok, i) => {
          const tPx = FONT_SIZE_TO_PX[tok.replace('text-', '')] || 16;
          const dist = Math.abs(tPx - px);
          if (dist < bestDist) { bestDist = dist; curIdx = i; }
        });
      }
    }
    const nextIdx = Math.max(0, Math.min(sizes.length - 1, (curIdx >= 0 ? curIdx : 2) + delta));
    const nextVal = sizes[nextIdx];
    updateStyle('fontSize', nextVal);
  };

  const stepPadding = (delta: number) => {
    const currentClass = scopeTokens(activeElement.classes).find(t => /^p-\d+$/.test(t)) || 'p-4';
    const curIdx = (styleOptions.padding as readonly string[]).indexOf(currentClass);
    const nextIdx = Math.max(0, Math.min(styleOptions.padding.length - 1, (curIdx >= 0 ? curIdx : 4) + delta));
    const nextVal = styleOptions.padding[nextIdx];
    updateStyle('padding', nextVal);
  };

  const stepGap = (delta: number) => {
    const currentClass = activeElement.classes.match(/gap-(\d+)/)?.[0] || 'gap-2';
    const curIdx = (styleOptions.gap as readonly string[]).indexOf(currentClass);
    const nextIdx = Math.max(0, Math.min(styleOptions.gap.length - 1, (curIdx >= 0 ? curIdx : 2) + delta));
    const nextVal = styleOptions.gap[nextIdx];
    updateStyle('gap', nextVal);
  };

  const FONT_SIZE_TO_PX: Record<string, number> = {
    xs: 12,
    sm: 14,
    base: 16,
    lg: 18,
    xl: 20,
    '2xl': 24,
    '3xl': 30,
    '4xl': 36,
    '5xl': 48,
    '6xl': 60,
    '7xl': 72,
    '8xl': 96,
    '9xl': 128,
  };

  const activeFormattingTokens = () => {
    const range = inlineTextRangeRef.current;
    if (selectedLayer && range && range.key === selectedLayer) {
      return (range.spanClassName || '').split(/\s+/).filter(Boolean);
    }
    return scopeTokens(activeElement.classes);
  };

  const pendingFormattingValue = (property: string) => selectedLayer
    ? pendingOptimisticChangesRef.current[selectedLayer]?.get(property)?.value : undefined;

  const toggleBold = () => {
    const range = inlineTextRangeRef.current;
    const isRange = Boolean(selectedLayer && range && range.key === selectedLayer);
    const active = isRange
      ? activeFormattingTokens().some(token => ['font-bold', 'font-extrabold', 'font-black'].includes(token))
      : isBold;
    updateStyle('fontWeight', active ? 'font-normal' : 'font-bold');
  };

  const toggleItalic = () => {
    const nextVal = (inlineTextRangeRef.current?.key === selectedLayer ? activeFormattingTokens().includes('italic') : isItalic) ? 'not-italic' : 'italic';
    updateStyle('fontStyle', nextVal);
  };

  const toggleUnderline = () => {
    const nextVal = (inlineTextRangeRef.current?.key === selectedLayer ? activeFormattingTokens().includes('underline') : isUnderline) ? 'no-underline' : 'underline';
    updateStyle('textDecoration', nextVal);
  };

  const selectedParent = sourceLayers.find(layer => layer.key === selectedSource?.parentKey);
  const selectedSize = selectedSource?.rect;
  const flexSiblingWidths = selectedParent?.computed.display?.includes('flex') && selectedParent.computed.flexDirection?.startsWith('row')
    ? sourceLayers.filter(layer => layer.parentKey === selectedParent.key).map(layer => [layer.key, layer.rect.width, layer.computed.marginLeft, layer.computed.marginRight])
    : undefined;
  const resizeScopeKey = selectedSource && selectedLayer ? JSON.stringify([
    selectedLayer, selectedSource.revision, selectedSource.parentKey, selectedSource.computed.display,
    selectedSource.computed.position, selectedSource.computed.direction, selectedSource.computed.parentDisplay,
    selectedParent?.computed.flexDirection, actualViewportWidth, activeBreakpoint, activeVariant,
  ]) : '';
  const resizeKey = selectedSource && resizeScopeKey ? JSON.stringify([
    resizeScopeKey, selectedSource.className, selectedSource.textContent, selectedSize?.width, selectedSize?.height,
    selectedSource.computed.minWidth, selectedSource.computed.maxWidth,
    selectedSource.computed.minHeight, selectedSource.computed.maxHeight,
    selectedSource.projected, selectedParent?.rect.width, selectedParent?.rect.height, selectedParent?.className, flexSiblingWidths, pendingEdit?.id,
  ]) : '';
  const resizeSourceBlocked = layoutSourceBlocked || tailwindVerified === false && !inlineLayoutEditable || selectionHasAnotherInstance && !editingDefinitionStyles;
  const canProbeResize = inlineLayoutEditable || tailwindVerified !== false && (!repositoryId || selectedSource?.sourceSizeEditable === true || currentInspection?.safeToEdit === true);
  const resizeMeasurementReady = selectedSource?.canMeasureResize === true && !selectedSource.projected;
  const [resizeAdmissions, setResizeAdmissions] = useState(() => new Map<string, { key: string; layout: HorizontalResizeLayout }>());
  const resizeDocumentRef = useRef(0);
  // A draft can change the geometry and defer probing while its live edit is held.
  // Keep the last measurement for this source and layout context across reselection.
  const admission = resizeAdmissions.get(resizeScopeKey);
  const resizeMeasured = admission?.key === resizeKey;
  const admittedResize = sourceReady && !resizeSourceBlocked && selectedLayers.length <= 1 && resizeMeasurementReady
    ? admission?.layout : undefined;
  const pendingResizeSettlement = Boolean(
    selectedLayer && (
      (pendingStyleSettlements[selectedLayer] ?? 0) > 0 ||
      pendingDirectStyleRef.current[selectedLayer] ||
      pendingOptimisticChangesRef.current[selectedLayer]?.size
    )
  );
  useEffect(() => {
    if (!sourceReady || !selectedLayer || !resizeKey || resizeSourceBlocked || !canProbeResize || !resizeMeasurementReady || resizeMeasured || isResizing || pendingResizeSettlement || directDragRef.current || selectedLayers.length > 1) return;
    const selection = sourceSelections.current[selectedLayer];
    if (!selection?.canMeasureResize || selection.projected) return;
    const display = selection.computed.display;
    const caps = capabilitiesFor({ tag: selection.tagName, classes: selection.className, computed: selection.computed,
      textContent: selection.textContent, hasNonTextChildren: selection.hasNonTextChildren,
      hasInspectableButtonPart: selection.hasInspectableButtonPart });
    if (!caps.handles.visible.length) return;
    let cancelled = false;
    const documentRevision = resizeDocumentRef.current;
    void (async () => {
      if (!repositoryId && selection.sourceSizeEditable !== true) {
        const check = await inspectElementAPI({ filePath: selection.path, line: selection.line,
          column: selection.column, tagName: selection.tagName, elementId: selection.elementId, includeUndoTarget: false });
        if (!check.found || !check.safeToEdit || check.line !== selection.line || check.column !== selection.column) return;
      }
      if (cancelled || sourceKey(selection) !== selectedLayer) return;
      const parent = sourceLayersRef.current.find(layer => layer.key === selection.parentKey);
      const classes = selection.className;
      const probe = buildResizeProbe({
        classes,
        width: selection.rect.width,
        tag: selection.tagName,
        archetype: caps.archetype,
        isMedia: caps.isMedia,
        isText: caps.archetype === 'text',
        display,
        parentDisplay: selection.computed.parentDisplay,
        parentFlexDirection: parent?.computed.flexDirection,
        flexBasis: selection.computed.flexBasis,
        maxHeight: selection.computed.maxHeight,
      });
      if (display === 'none' || display === 'contents') return;
      const measureReply = await sourceCanvas.current?.command('measure-resize', selection, { probe });
      if (measureReply?.resizeDeferred) {
        window.setTimeout(() => { if (!cancelled) setResizeProbeRetry(value => value + 1); }, 60);
        return;
      }
      const layout = measureReply?.resizeLayout;
      if (!cancelled && documentRevision === resizeDocumentRef.current && layout &&
        !(pendingStyleSettlementRef.current[selectedLayer] > 0) &&
        !pendingDirectStyleRef.current[selectedLayer] &&
        !pendingOptimisticChangesRef.current[selectedLayer]?.size) setResizeAdmissions(previous => {
        const next = new Map(previous);
        next.delete(resizeScopeKey);
        next.set(resizeScopeKey, { key: resizeKey, layout });
        if (next.size > 32) next.delete(next.keys().next().value!);
        return next;
      });
    })().catch(() => {
      if (!cancelled) window.setTimeout(() => { if (!cancelled) setResizeProbeRetry(value => value + 1); }, 150);
    });
    return () => { cancelled = true; };
  }, [sourceReady, selectedLayer, selectedLayers.length, resizeScopeKey, resizeKey, resizeSourceBlocked, canProbeResize, resizeMeasurementReady, resizeMeasured, isResizing, pendingResizeSettlement, resizeProbeRetry, repositoryId]);

  const aspectLockOverride = selectedLayer ? aspectLockOverrides[selectedLayer] : undefined;
  const activeCapabilities: ElementCapabilities = useMemo(() => {
    const sel = selectedLayer ? sourceSelections.current[selectedLayer] : undefined;
    const parentLayer = sel?.parentKey ? sourceLayers.find(l => l.key === sel.parentKey) : undefined;
    return capabilitiesFor(
      {
        tag: activeElement.tag || 'div',
        layerKey: selectedLayer || undefined,
        elementId: activeElement.id || undefined,
        classes: activeElement.classes || '',
        rect: sel?.rect,
        computed: sel?.computed || {},
        projected: sel?.projected,
        layoutEditable: !layoutSourceBlocked,
        resizeMeasurement: admittedResize?.resize,
        hasInspectableButtonPart: sel?.hasInspectableButtonPart,
        hasNonTextChildren: sel?.hasNonTextChildren,
        textEditable: (currentInspection?.textEditable !== false || Boolean(currentInspection?.propSource)) && sel?.inlineTextEditable !== false,
        textContent: sel?.textContent,
        textColorEditable: selectedLayers.length > 1
          ? selectedLayers.every(key => selectionAcceptsTextColor(sourceSelections.current[key], latestElementsRef.current[key]))
          : sel?.textColorEditable,
        instance: directDefinitionKey ? undefined : activeElement.instance,
        safeToEdit: selectionRestriction ? false : (currentInspection?.found && !currentInspection.safeToEdit ? false : undefined),
        refusalReason: selectionRestriction || (currentInspection?.found && !currentInspection.safeToEdit ? currentInspection.reason : undefined),
        tailwindAvailable: tailwindVerified,
        inlineStyleEditable: currentInspection?.inlineStyleEditable,
        cssModuleClass: currentInspection?.cssModuleClass,
        editingDefinitionStyles: Boolean(editingDefinitionStyles),
        componentInstancesCount: selectedLayer ? sourceLayers.find(l => l.key === selectedLayer)?.instances : undefined,
        parentLayout: parentLayer ? { display: parentLayer.computed?.display, flexDirection: parentLayer.computed?.flexDirection, rect: parentLayer.rect } : undefined,
      },
      {
        zoom: canvasScale,
        touchControls,
        previewStaticLayout,
        previewStaticResize,
        sourceOwnershipPending: awaitingSourceOwnership,
        viewportWidth: (actualViewportWidth > 0 ? actualViewportWidth : null) ?? viewportWidth ?? 1280,
        activeBreakpoint,
        activeVariant,
        usesDrafts,
        repositoryId,
        inlineEditing: isInlineEditing,
        draggingMove: isDraggingMove,
        freeMove: freeMove && !isInlineEditing,
        resizing: isResizing,
        busy: busy || isApplying,
        reviewBlocking,
        destinationMode,
        viewportChanging,
        scopeLoading,
        multiSelectedCount: selectedLayers.length,
        aspectLockOverride,
        currentVariant: selectedLayer ? previousVariantRef.current[selectedLayer] : undefined,
        requireResizeMeasurement: true,
      }
    );
  }, [selectedLayer, selectedLayers, activeElement, activeBreakpoint, activeVariant, usesDrafts, repositoryId, isInlineEditing, isDraggingMove, freeMove, isResizing, busy, isApplying, reviewBlocking, destinationMode, viewportChanging, scopeLoading, actualViewportWidth, viewportWidth, canvasScale, touchControls, previewStaticLayout, previewStaticResize, awaitingSourceOwnership, editingDefinitionStyles, directDefinitionKey, selectionRestriction, layoutSourceBlocked, sourceLayers, admittedResize, currentInspection, tailwindVerified, aspectLockOverride]);
  activeCapabilitiesRef.current = activeCapabilities;
  const widthResizeEdge = activeCapabilities.handles.plans.e ? 'e' : activeCapabilities.handles.plans.w ? 'w' : null;
  const openDefinitionStyles = async () => {
    const key = selectedLayer, selection = key ? sourceSelections.current[key] : undefined;
    if (!key || !selection?.instance || operationRef.current || busy || isApplying || blocksReview() || directDragRef.current) return;
    operationRef.current = true; setBusy(true);
    try {
      const elementId = repositoryId ? undefined : selection.elementId;
      const inspection = await inspectElementAPI({ repositoryId, filePath: selection.path, line: selection.line, column: selection.column, elementId, tagName: selection.tagName });
      const exactLocation = Boolean(elementId) || (inspection.line === selection.line && inspection.column === selection.column);
      if (!inspection.found || !inspection.safeToEdit || !exactLocation || inspection.tagName !== selection.tagName) { showToast(inspection.reason || 'This definition cannot be edited safely. Nothing was changed.'); return; }
      if (sourceSelection.current && sourceKey(sourceSelection.current) === key) {
        delete textInspectionCache.current[key];
        setDefinitionStyleKey(key);
      }
    } catch (error) { showToast(error instanceof Error ? error.message : 'The definition could not be inspected.'); }
    finally { operationRef.current = false; setBusy(false); }
  };
  const currentGapClass = activeElement.classes.match(/gap-(\d+)/)?.[0] || 'gap-2';
  const currentGapLabel = currentGapClass.replace('gap-', '');
  const pendingWeight = pendingFormattingValue('fontWeight');
  const isBold = pendingWeight ? ['font-bold', 'font-extrabold', 'font-black'].includes(pendingWeight)
    : Number(previewStyleFor(activeElement).fontWeight) >= 700 || (!activeVariant && ['Bold', 'Extra Bold'].includes(activeElement.fontWeight)) || scopeTokens(activeElement.classes).some(token => ['font-bold', 'font-extrabold', 'font-black'].includes(token));
  const isItalic = (pendingFormattingValue('fontStyle') ?? selectedSource?.computed.fontStyle ?? scopeTokens(activeElement.classes).find(token => token === 'italic')) === 'italic';
  const isUnderline = (pendingFormattingValue('textDecoration') ?? selectedSource?.computed.textDecorationLine ?? scopeTokens(activeElement.classes).find(token => token === 'underline'))?.split(/\s+/).includes('underline') ?? false;

  // Responsive artboard width
  const responsiveWidth = viewportWidth ?? (breakpoint === 'mobile' ? 375 : breakpoint === 'tablet' ? 768 : undefined);
  const artboardWidth = responsiveWidth ? `${responsiveWidth}px` : '100%';

  // Contextual formatting controls share the inspector's neutral surfaces.
  const renderMoveControl = (previewOwnsMove: boolean) => {
    const supported = activeCapabilities.move.dragEnabled;
    const disabled = busy || isApplying || isResizing || reviewBlocking || Boolean(uncertainUndoId) || !supported;
    const order = selectedLayer ? canvasReorderContext(selectedLayer, selectedSource, sourceLayers) : undefined;
    const position = selectedSource?.computed.position;
    const needsFreeMove = position === 'absolute' || position === 'fixed';
    const reorderHint = order ? reorderDragInstruction(order) : '';
    const freeMoveHint = touchControls ? 'Enable Free Move to drag in any direction.'
      : 'Enable Free Move or hold Alt or Option before dragging. Hold Ctrl or Cmd for 1 px precision.';
    const dragHint = touchControls ? 'Drag to move freely. Tap for arrow controls.'
      : 'Drag to move freely. Hold Ctrl or Cmd for 1 px precision. Click for arrow controls.';
    const hint = !supported ? activeCapabilities.move.dragReason : freeMove
      ? dragHint
      : [reorderHint, freeMoveHint].filter(Boolean).join(' ');
    return (
      <div ref={moveControlRef} className={reviewStyles.moveControl} onClick={event => event.stopPropagation()}
        onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setMoveOpen(false); }}>
        {!previewOwnsMove && <button type="button" className={reviewStyles.moveTrigger} aria-label="Move element" aria-expanded={moveOpen} title={hint}
          aria-pressed={moveArmed || Boolean(liveMove)} onPointerDown={event => { if (selectedLayer) startDragMove(selectedLayer, event); }}
          aria-keyshortcuts="ArrowUp ArrowDown ArrowLeft ArrowRight" aria-describedby="selection-move-hint"
          onKeyDown={event => {
            const directions: Record<string, 'up' | 'down' | 'left' | 'right'> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
            const direction = directions[event.key];
            if (!direction) return;
            event.preventDefault(); event.stopPropagation();
            if (!event.repeat && !disabled) { setMoveOpen(false); nudgeTranslation(direction); }
          }}
          aria-controls="selection-move-controls" disabled={disabled} onClick={event => {
            const suppress = moveClickSuppressed.current;
            moveClickSuppressed.current = false;
            if (!suppress || event.detail === 0) setMoveOpen(value => !value);
          }}>
          <span className={reviewStyles.moveTab} aria-hidden="true" />
          <CanvasControlIcon paths={MOVE_ICON_PATHS} strokeWidth={2} className={reviewStyles.moveIcon} size={MOVE_TAB_FACE.icon} />
        </button>}
        <span id="selection-move-hint" className="sr-only">{hint} Escape cancels.</span>
        {moveOpen && <div id="selection-move-controls" className={reviewStyles.movePopover} role="group" aria-label="Move selected element">
          <div className={reviewStyles.moveHeading}><span>Move element</span><span>{freeMove ? '4 px steps' : 'Flow spacing'}</span></div>
          <button type="button" className={reviewStyles.freeMoveToggle} aria-pressed={freeMove} disabled={disabled} onClick={() => setFreeMove(value => !value)}>Free Move</button>
          <div className={reviewStyles.movePad}>
            {([
              ['up', ArrowUp, 'Move up'], ['left', ArrowLeft, 'Move left'],
              ['down', ArrowDown, 'Move down'], ['right', ArrowRight, 'Move right'],
            ] as const).map(([direction, Icon, label]) => <button type="button" key={direction} aria-label={label}
              data-direction={direction} disabled={disabled || needsFreeMove && !freeMove} onClick={() => { setMoveOpen(false); nudgeTranslation(direction); }}><Icon size={16} /></button>)}
          </div>
          {!freeMove && <p>{hint}</p>}
        </div>}
      </div>
    );
  };

  const forwardPreviewWheel = (event: React.WheelEvent<HTMLElement>) => {
    if (!sourceWindowMode || directDragRef.current || event.ctrlKey || event.metaKey) return;
    if (event.target instanceof Element && event.target.closest('[data-formatting-details], select, input, textarea')) return;
    sourceCanvas.current?.scrollViewport?.(event.deltaX, event.deltaY, event.deltaMode);
  };

  const renderHUDBar = () => {
    const locked = busy || isApplying || reviewBlocking || Boolean(uncertainUndoId) || destinationMode || viewportChanging || awaitingSourceOwnership || Boolean(activeBreakpoint) && scopeLoading;
    const outerCorners = outerCornerLayer && !isInlineEditing && (
      <button type="button" className={reviewStyles.editTextControl} disabled={locked}
        title="Select the container that defines the outer corners"
        onClick={() => {
          if (operationRef.current || directDragRef.current || inlineSessionRef.current) return;
          void sourceCanvas.current?.command('select', outerCornerLayer).catch(error => showToast(error.message));
        }}>Outer corners</button>
    );
    const listValue = editableListValue(selectedSource, currentInspection);
    if (selectedLayer && selectedInspectionKey && selectionRestriction && !selectionHasAnotherInstance && listValue) {
      if (isInlineEditing && inlineSessionRef.current === selectedLayer) return null;
      const { item, textContent, itemIndex, itemVariant, value } = listValue;
      return createPortal(
        <div ref={attachFormatting} role="toolbar" aria-label="List item data" className={reviewStyles.floatingFormatting} onWheel={forwardPreviewWheel}
          onClick={event => event.stopPropagation()}>
          {editingItem?.key === selectedInspectionKey ? (
            <form key={selectedInspectionKey} className={reviewStyles.formattingBar} onSubmit={event => {
              event.preventDefault();
              const value = new FormData(event.currentTarget).get('value');
              if (typeof value !== 'string') return;
              void triggerBackendPreview('list-data', { itemIndex, itemVariant, value, expectedText: textContent }, selectedLayer).then(success => {
                if (success) setEditingItem(null);
              });
            }} onKeyDown={event => {
              if (event.key === 'Escape') { event.stopPropagation(); setEditingItem(null); }
            }}>
              {item.numeric && <span className="pl-2 text-xs capitalize text-slate-600">{item.field}</span>}
              {item.prefix && <span className="pl-1 text-xs text-slate-600">{item.prefix}</span>}
              <input autoFocus name="value" aria-label={item.numeric ? 'Item amount' : item.jsxLabel ? 'Label text' : 'Item text'} required maxLength={2000}
                defaultValue={value} inputMode={item.numeric ? 'decimal' : 'text'} disabled={locked}
                onFocus={event => {
                  const range = editingItem.range;
                  if (!range) return;
                  const start = range.start - item.prefix.length;
                  const end = range.end - item.prefix.length;
                  if (start >= 0 && end <= value.length && value.slice(start, end) === range.text) event.currentTarget.setSelectionRange(start, end);
                }}
                className={`${item.numeric ? 'w-20' : 'w-48'} rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900`} />
              {item.suffix && <span className="text-xs text-slate-600">{item.suffix}</span>}
              <button type="submit" disabled={locked}>Preview</button>
              <button type="button" onClick={() => setEditingItem(null)} disabled={locked}>Cancel</button>
            </form>
          ) : (
            <div className={reviewStyles.formattingBar}>
              <button type="button" className={reviewStyles.editTextControl} onMouseDown={event => event.preventDefault()}
                onClick={() => beginInlineText(selectedLayer, inlineTextRange?.key === selectedLayer ? inlineTextRange : undefined)}
                disabled={locked}><Pencil size={13} />{item.jsxLabel ? 'Edit label' : item.numeric ? 'Edit item data' : 'Edit text'}</button>
            </div>
          )}
        </div>, document.body);
    }
    if (selectedLayer && selectionRestriction) {
      const item = currentInspection?.listData;
      const checkingItem = selectedSource?.itemIndex !== undefined && !currentInspection;
      const hasItemText = currentInspection?.code !== 'SOURCE_CHANGED' && selectionRepeats && sourceLayers.some(layer =>
        layer.parentKey === selectedLayer && layer.itemIndex !== undefined && layer.itemVariant !== undefined && /^(?:h[1-6]|p)$/.test(layer.tagName));
      const reason = checkingItem ? 'Checking this item’s text…' : item?.jsxLabel && !selectionHasAnotherInstance && !selectedSource?.itemLabel
        ? selectedSource?.itemLabel === undefined ? 'Update the project’s editing adapter to edit this label.' : 'The rendered label does not match its source.'
        : hasItemText ? 'These items share one layout. Select the text inside this item to edit its value.' : selectionRestriction;
      const location = selectedSource && currentInspection?.code !== 'SOURCE_CHANGED' && `${selectedSource.path}:${selectedSource.line}:${selectedSource.column}`;
      return createPortal(
        <div ref={attachFormatting} className={reviewStyles.floatingFormatting} onWheel={forwardPreviewWheel}
          onClick={event => event.stopPropagation()}>
          <div className={reviewStyles.formattingBar}>
            <span role="status" className="px-2 text-xs text-slate-700">{reason}</span>
            {!checkingItem && location && <button type="button" className={reviewStyles.editTextControl} title={location} onClick={async () => {
              try { await navigator.clipboard.writeText(location); showToast('Source location copied.'); }
              catch { showToast(location); }
            }}><Copy size={13} />Copy source location</button>}
          </div>
        </div>, document.body);
    }
    if (!selectedLayer || !activeCapabilities.toolbar.visible) return null;
    const selection = sourceSelections.current[selectedLayer];
    const activeInlineRange = inlineTextRange?.key === selectedLayer ? inlineTextRange : null;
    const editFormattedText = Boolean(selection?.formattedTextEditable && usesDrafts && !activeBreakpoint && !activeVariant &&
      (!selection.instance || currentInspection?.directTextEdit || editingDefinitionStyles) &&
      (draftedTextSegments(selection) ?? currentInspection?.textSegments)?.length);
    if (activeCapabilities.toolbar.instanceOnlyBanner) return createPortal(<div ref={attachFormatting} role="toolbar" aria-label="Selection formatting" className={reviewStyles.floatingFormatting} data-menu-side={formattingPosition?.menuSide} data-menu-align={formattingPosition?.menuAlign} onWheel={forwardPreviewWheel} onClick={event => event.stopPropagation()}><div className={reviewStyles.formattingBar}>
      {!isInlineEditing && (activeCapabilities.toolbar.controls.editText.visible || editFormattedText) && <button type="button" className={reviewStyles.editTextControl}
        disabled={locked || !editFormattedText && !activeCapabilities.toolbar.controls.editText.enabled} title={activeCapabilities.toolbar.controls.editText.reason}
        onMouseDown={event => event.preventDefault()} onClick={() => beginInlineText(selectedLayer, activeInlineRange ?? undefined)}><Pencil size={13} /><span>Edit text</span></button>}
      <button type="button" className={reviewStyles.editTextControl} disabled={locked} title="Resize and style the source element. Changes affect every use of this definition." onClick={() => void openDefinitionStyles()}><span>Edit definition</span></button>
      <button type="button" className={reviewStyles.editTextControl} disabled={locked} onClick={() => { setWindowPanel('inspector'); setRightDockVisible(true); setRightDockTool('inspect'); requestAnimationFrame(() => document.querySelector<HTMLElement>('[aria-label="Component properties"] textarea, [aria-label="Component properties"] select')?.focus()) }}><SlidersHorizontal size={13} /><span>Instance props</span></button>
      {outerCorners}
    </div></div>, document.body);
    const isRangeInput = selection?.tagName === 'input' && selection.attributes?.type === 'range';
    const thumbStyles = isRangeInput && usesDrafts && !activeBreakpoint && !activeVariant
      && selection.sourceSizeEditable !== false && currentInspection?.safeToEdit !== false && !currentInspection?.partialClassName
      && (selection.sourceSizeEditable || currentInspection?.safeToEdit)
      ? sliderThumbStyles(activeElement.classes) : {};
    const canEditThumb = Boolean(thumbStyles.color || thumbStyles.size);
    const radiusControl = activeCapabilities.handles.radiusGrip;
    const toolbarRadius = selection && radiusControl.placement === 'toolbar' && radiusControl.visible && !isInlineEditing ? toolbarRadiusMetrics(selection) : null;
    const order = canvasReorderContext(selectedLayer, selection, sourceLayers);
    const siblings = order?.siblingsInOrder ?? [];
    const siblingIndex = order?.selfIndex ?? -1;
    const canArrange = usesDrafts && (!activeElement.instance || directDefinitionKey) && !activeVariant && !activeBreakpoint && Boolean(order);
    const tokens = scopeTokens(activeElement.classes);
    const activeTokens = activeInlineRange
      ? (activeInlineRange.spanClassName || '').split(/\s+/).filter(Boolean)
      : tokens;
    const effectiveBold = activeInlineRange
      ? activeTokens.some(token => ['font-bold', 'font-extrabold', 'font-black'].includes(token))
      : isBold;
    const effectiveItalic = activeInlineRange ? activeTokens.includes('italic') : isItalic;
    const effectiveUnderline = activeInlineRange ? activeTokens.includes('underline') : isUnderline;
    const alignmentToken = pendingFormattingValue('alignment') ?? tokens.find(token => ['text-left', 'text-center', 'text-right'].includes(token)) ?? '';
    const selectedNode = elementRefs.current[selectedLayer];
    const alignment = alignmentToken.slice(5) || (selectedNode ? getComputedStyle(selectedNode.querySelector('h1, p, button, a') || selectedNode).textAlign : 'left');
    const AlignmentIcon = alignment === 'center' ? AlignCenter : alignment === 'right' || alignment === 'end' ? AlignRight : AlignLeft;
    const sizes = [12, 14, 16, 18, 20, 24, 30, 36, 48, 60, 72, 96, 128];
    const pendingSize = activeInlineRange ? undefined : pendingFormattingValue('fontSize');
    const authoredSize = [pendingSize, ...activeTokens].find(token => token && (styleOptions.fontSize as readonly string[]).includes(token));
    const wrapToken = pendingFormattingValue('overflowWrap') ?? tokens.find(token => /^(?:break-words|wrap-break-word|wrap-anywhere|break-all)$/.test(token)) ?? selection?.computed.overflowWrap ?? '';
    const wrapsLongWords = /^(?:break-words|wrap-break-word|wrap-anywhere|break-all|break-word|anywhere)$/.test(wrapToken);
    const fontFamilyToken = (activeInlineRange ? undefined : pendingFormattingValue('fontFamily')) ?? activeTokens.find(token => isValidFontFamilyUtility(token));
    const renderedFamily = !activeInlineRange && activeCapabilities.styleMode !== 'tailwind'
      ? selection?.computed.fontFamily?.split(',')[0].trim().replace(/^["']|["']$/g, '') : undefined;
    const fontFamilyLabel = fontFamilyToken ? formatFontFamilyLabel(fontFamilyToken) : renderedFamily || formatFontFamilyLabel('');
    const renderedSize = activeInlineRange ? NaN : Number.parseFloat(String(activeElement.previewStyle?.fontSize || ''));
    const customSize = (!pendingSize || pendingSize !== authoredSize) && Number.isFinite(renderedSize) &&
      (!authoredSize || Math.abs(renderedSize - sizes[(styleOptions.fontSize as readonly string[]).indexOf(authoredSize)]) > .1);
    const textColors = [
      ['Charcoal', 'text-slate-900', '#0f172a'], ['Gray', 'text-slate-600', '#475569'],
      ['Green', 'text-emerald-600', '#059669'], ['Blue', 'text-blue-600', '#2563eb'],
      ['Rose', 'text-rose-600', '#e11d48'], ['White', 'text-white', '#ffffff'], ['Black', 'text-black', '#000000'],
    ];
    const fills = [
      ['None', 'bg-transparent', 'transparent'], ['White', 'bg-white', '#ffffff'],
      ['Mist', 'bg-slate-50', '#f8fafc'], ['Charcoal', 'bg-slate-900', '#0f172a'],
      ['Green', 'bg-emerald-600', '#059669'], ['Blue', 'bg-blue-600', '#2563eb'],
      ['Rose', 'bg-rose-500', '#f43f5e'], ['Pink', 'bg-pink-500', '#ec4899'],
    ];
    const colorSections: { label: string; property: string; colors: string[][] }[] = [
      ...(activeCapabilities.toolbar.controls.textColor.visible ? [{ label: 'Text color', property: 'textColor', colors: textColors }] : []),
      ...(activeCapabilities.toolbar.controls.backgroundColor.visible ? [{ label: 'Fill', property: 'backgroundColor', colors: fills }] : []),
    ];
    const { editText, fontSize, fontFamily, fontWeight, alignment: alignmentControl } = activeCapabilities.toolbar.controls;
    const fontSizeControl = fontSize.visible ? (
      <label className={reviewStyles.fontSizeControl}>
        <span className="sr-only">Font size</span>
        <select disabled={locked || !fontSize.enabled} value={customSize ? '__computed' : authoredSize || ''}
          onChange={event => updateStyle('fontSize', event.target.value)}>
          <option value="" disabled>Auto</option>
          {customSize && <option value="__computed" disabled>{Math.round(renderedSize * 10) / 10}</option>}
          {styleOptions.fontSize.map((value, index) => <option key={value} value={value}>{sizes[index]}</option>)}
        </select><ChevronDown size={10} aria-hidden="true" />
      </label>
    ) : null;
    const editTextButton = !isInlineEditing && (editText.visible || editFormattedText) ? (
      <button type="button" className={reviewStyles.editTextControl} disabled={locked || !(editText.enabled || editFormattedText)} onMouseDown={event => event.preventDefault()} onClick={() => {
        setShowQuickActions(false);
        if (usesDrafts) beginInlineText(selectedLayer, activeInlineRange ?? undefined);
        else {
          setOpenSections(previous => ({ ...previous, text: true }));
          requestAnimationFrame(() => {
            const input = document.querySelector<HTMLInputElement>('input[aria-label="Content"]');
            input?.focus(); input?.select();
          });
        }
      }}><Pencil size={13} strokeWidth={1.7} /><span>Edit text</span></button>
    ) : null;
    const selectionTargetBadge = activeInlineRange ? (
      <span
        data-sn-selection-chip="true"
        className="inline-flex items-center gap-1 rounded-[5px] bg-[#ECFDF5] border border-[#A7F3D0] px-1.5 py-0.5 text-[11px] font-medium text-[#065F46] max-w-[148px] shrink-0"
        title={`Selected text “${activeInlineRange.text}”`}
      >
        <span className="truncate">Selection · “{activeInlineRange.text}”</span>
        <button
          type="button"
          aria-label="Clear phrase selection"
          onMouseDown={e => e.preventDefault()}
          onClick={() => {
            setInlineTextRange(null);
            if (selection) void sourceCanvas.current?.command('clear-text-selection', selection).catch(() => {});
          }}
          className="rounded-full p-0.5 hover:bg-[#D1FAE5] text-[#047857] cursor-pointer shrink-0"
        >
          <X size={10} />
        </button>
      </span>
    ) : null;
    const previewOwnsRadius = Boolean(toolbarRadius && desktopControls?.key === selectedLayer &&
      desktopControls?.controls.includes('toolbarRadius') && (desktopGestures || directDragRef.current?.desktop));
    const hud = (
      <div ref={attachFormatting} role="toolbar" aria-label="Selection formatting" data-sn-toolbar="true"
        aria-busy={awaitingSourceOwnership || undefined}
        data-sn-desktop-radius={previewOwnsRadius || undefined}
        className={reviewStyles.floatingFormatting} data-menu-side={formattingPosition?.menuSide} data-menu-align={formattingPosition?.menuAlign}
        onWheel={forwardPreviewWheel}
        onClick={event => event.stopPropagation()}
        onBlur={event => { if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget as Node)) { setShowQuickActions(false); setShowFontPicker(false); setShowSliderThumb(false); } }}>
        <div className={reviewStyles.formattingBar}>
          {activeCapabilities.isText ? <>
            {editTextButton && <>{editTextButton}<span className={reviewStyles.formatDivider} aria-hidden="true" /></>}
            {selectionTargetBadge && <>{selectionTargetBadge}<span className={reviewStyles.formatDivider} aria-hidden="true" /></>}
            {fontFamily.visible && <button
              type="button"
              aria-label="Typeface"
              aria-haspopup="dialog"
              aria-expanded={showFontPicker}
              disabled={locked || !fontFamily.enabled}
              title={fontFamilyLabel}
              onMouseDown={e => e.preventDefault()}
              onClick={() => {
                setShowQuickActions(false);
                setShowFontPicker(v => !v);
              }}
              className="h-[26px] px-2 rounded-[6px] flex items-center gap-1 text-[11.5px] font-medium text-[#1F2D24] hover:bg-[#F2F5F3] transition cursor-pointer disabled:opacity-40 max-w-[118px]"
            >
              <span className="truncate">
                {fontFamilyLabel || 'Aa'}
              </span>
              <ChevronDown size={10} className="shrink-0 opacity-70" />
            </button>}
            {fontSizeControl}
            {fontWeight.visible && <button type="button" className={reviewStyles.formatIcon} aria-label="Toggle bold" title="Bold"
              disabled={locked || !fontWeight.enabled} aria-pressed={effectiveBold} onMouseDown={e => e.preventDefault()} onClick={toggleBold}><strong>B</strong></button>}
            {alignmentControl.visible && <label className={reviewStyles.primaryFormatSelect}>
              <span aria-hidden="true"><AlignmentIcon size={14} /><ChevronDown size={10} /></span>
              <select aria-label="Text alignment" disabled={locked || !alignmentControl.enabled} value={alignmentToken} onChange={event => updateStyle('alignment', event.target.value)}>
                <option value="" disabled>Inherited alignment</option><option value="text-left">Align left</option>
                <option value="text-center">Align center</option><option value="text-right">Align right</option>
              </select>
            </label>}
            {activeCapabilities.toolbar.controls.overflowWrap.visible && (
              <button
                type="button"
                className={reviewStyles.formatIcon}
                aria-label="Wrap long words"
                aria-pressed={wrapsLongWords}
                title="Wrap long words (break-words)"
                disabled={locked || !activeCapabilities.toolbar.controls.overflowWrap.enabled}
                onClick={() => updateStyle('overflowWrap', wrapsLongWords ? 'break-normal' : 'break-words')}
              >
                <WrapText size={14} />
              </button>
            )}
          </> : activeCapabilities.isActionElement && editTextButton ? editTextButton : <>
            <span className={reviewStyles.elementTag}>{activeElement.tag}</span>
            <label className={reviewStyles.paddingControl}><span>Padding</span>
              <select aria-label="Padding" disabled={locked} value={tokens.find(token => (styleOptions.padding as readonly string[]).includes(token)) || ''}
                onChange={event => updateStyle('padding', event.target.value)}>
                <option value="" disabled>Auto</option>
                {styleOptions.padding.map(value => <option key={value} value={value}>{value.slice(2)}</option>)}
              </select>
            </label>
          </>}
          {canEditThumb && (
            <button type="button" ref={sliderThumbRef} className={reviewStyles.editTextControl} disabled={locked}
              aria-haspopup="dialog" aria-expanded={showSliderThumb} title="Edit the slider knob"
              onClick={() => { setShowQuickActions(false); setShowFontPicker(false); setShowSliderThumb(open => !open); }}>Thumb</button>
          )}
          {activeCapabilities.handles.aspectRatioEditable && (
            <button type="button" className={reviewStyles.editTextControl} disabled={locked || isResizing}
              aria-label="Lock aspect ratio" aria-pressed={activeCapabilities.handles.aspectRatioLocked}
              title={activeCapabilities.handles.aspectRatioLocked ? 'Unlock aspect ratio' : 'Lock aspect ratio'}
              onClick={() => setAspectLockOverrides(previous => ({
                ...previous, [selectedLayer]: !activeCapabilities.handles.aspectRatioLocked,
              }))}>
              {activeCapabilities.handles.aspectRatioLocked ? <Lock size={12} /> : <Unlock size={12} />}
              <span>Ratio</span>
            </button>
          )}
          {toolbarRadius && (
            <button
              type="button"
              role="slider"
              data-radius-grip="true"
              data-sn-toolbar-radius="true"
              aria-hidden={previewOwnsRadius || undefined}
              tabIndex={previewOwnsRadius ? -1 : undefined}
              className={reviewStyles.radiusScrubber}
              aria-label="Adjust corner radius"
              aria-valuemin={0}
              aria-valuemax={toolbarRadius.maxRadius}
              aria-valuenow={toolbarRadius.radius}
              aria-valuetext={`${toolbarRadius.radius}px`}
              title="Drag sideways or use the arrow keys to adjust the selected element's corners"
              disabled={locked || !radiusControl.enabled}
              onPointerDown={startRadiusDrag}
              onKeyDown={handleRadiusKeyDown}
            ><CanvasControlIcon paths={CORNER_RADIUS_ICON_PATHS} size={13} />Radius {toolbarRadius.radius}px</button>
          )}
          {outerCorners}
          <span className={reviewStyles.formatDivider} aria-hidden="true" />
          <button ref={formattingMoreRef} type="button" className={reviewStyles.formatIcon} aria-label="More formatting options"
            aria-haspopup="dialog" aria-expanded={showQuickActions} aria-controls={showQuickActions ? 'selection-formatting-details' : undefined}
            onClick={() => { setShowSliderThumb(false); setShowQuickActions(value => !value); }}
            onKeyDown={event => { if (event.key === 'ArrowDown') { event.preventDefault(); event.stopPropagation(); setShowQuickActions(true); } }}>
            <MoreHorizontal size={16} />
          </button>
          {awaitingSourceOwnership && <span role="status" title="Checking element" className="mx-1.5 size-3 shrink-0 animate-spin rounded-full border border-[#6B887A] border-t-transparent"><span className="sr-only">Checking element…</span></span>}
        </div>
        {selectedTextOverflows && !wrapsLongWords && !showFontPicker && !showQuickActions && activeCapabilities.toolbar.controls.overflowWrap.visible && activeCapabilities.toolbar.controls.overflowWrap.enabled && (
          <button
            type="button"
            disabled={locked}
            onClick={() => updateStyle('overflowWrap', 'break-words')}
            className="mt-1.5 inline-flex items-center gap-1.5 rounded-full border border-[#C6DFD3] bg-white/95 px-2.5 py-1 text-[11px] font-medium text-[#156948] shadow-sm hover:bg-[#ECFDF5] hover:border-[#16845B] transition cursor-pointer disabled:opacity-45"
          >
            <WrapText size={12} aria-hidden="true" />
            <span>Text overflows box · Wrap long words</span>
          </button>
        )}
        {canEditThumb && showSliderThumb && (
          <div role="dialog" aria-label="Slider thumb" data-formatting-details className={reviewStyles.formatDetails}
            onKeyDown={event => {
              if (event.key !== 'Escape') return;
              event.stopPropagation(); setShowSliderThumb(false); sliderThumbRef.current?.focus();
            }}>
            <div className={reviewStyles.formatDetailsHeading}><span>Slider thumb</span>
              <button type="button" aria-label="Close slider thumb controls"
                onClick={() => { setShowSliderThumb(false); sliderThumbRef.current?.focus(); }}><X size={13} /></button>
            </div>
            <form key={selectedLayer} onSubmit={event => {
              event.preventDefault();
              const fields = new FormData(event.currentTarget);
              const color = String(fields.get('color') ?? '').trim();
              const size = String(fields.get('size') ?? '').trim();
              const thumbColor = color && color !== thumbStyles.color?.value ? color : undefined;
              const thumbSize = size && size !== thumbStyles.size?.value ? size : undefined;
              if (!thumbColor && !thumbSize) return;
              void triggerBackendPreview('class-token', { operation: 'slider-thumb', thumbColor, thumbSize }, selectedLayer).then(success => {
                if (success) setShowSliderThumb(false);
              });
            }}>
              {thumbStyles.color && <label className={reviewStyles.formatOptionRow}>Thumb color
                <input name="color" type={thumbStyles.color.value ? 'color' : 'text'} aria-label="Thumb color"
                  defaultValue={thumbStyles.color.value ?? ''} placeholder="#2563eb" pattern="#[0-9A-Fa-f]{6}" maxLength={7}
                  disabled={locked} className="h-7 w-28 rounded border border-slate-200 bg-white px-2" />
              </label>}
              {thumbStyles.size && <label className={reviewStyles.formatOptionRow}>Thumb size (px)
                <input name="size" type="number" aria-label="Thumb size (px)" placeholder="Keep current"
                  defaultValue={thumbStyles.size.value ?? ''} min={minThumbSize} max={maxThumbSize} step={1}
                  disabled={locked} className="h-7 w-28 rounded border border-slate-200 bg-white px-2" />
              </label>}
              <button type="submit" className={reviewStyles.editTextControl} disabled={locked}>Preview thumb</button>
            </form>
          </div>
        )}
        {showFontPicker && (
          <div
            className="self-start"
            style={
              formattingPosition?.nearBottom
                ? { position: 'absolute', bottom: 'calc(100% + 6px)', left: 0, zIndex: 90 }
                : { marginTop: 6, zIndex: 90 }
            }
          >
            <TypographyPicker
              currentFontUtility={fontFamilyToken || ''}
              disabled={locked}
              onSelectFont={value => updateStyle('fontFamily', value)}
              onSelectPreset={preset => applyStylePreset(preset)}
              onClose={() => setShowFontPicker(false)}
            />
          </div>
        )}
        {showQuickActions && <div id="selection-formatting-details" role="dialog" aria-label="Quick actions"
          data-formatting-details className={`${reviewStyles.formatDetails} ${windowMode ? reviewStyles.compactDetails : ''}`}>
          <>
            <div className={reviewStyles.formatDetailsHeading}><span>{activeCapabilities.isText ? 'Text options' : 'Element options'}</span>
              <button type="button" aria-label="Close formatting options" onClick={() => { setShowQuickActions(false); formattingMoreRef.current?.focus(); }}><X size={13} /></button>
            </div>
            {activeCapabilities.toolbar.controls.fontStyle.visible && (
              <div className={reviewStyles.formatOptionRow}><span>Style</span><div className={reviewStyles.formatButtonGroup}>
                <button type="button" aria-label="Toggle italic" aria-pressed={effectiveItalic} disabled={locked} onMouseDown={e => e.preventDefault()} onClick={toggleItalic}><i>I</i><span>Italic</span></button>
                <button type="button" aria-label="Toggle underline" aria-pressed={effectiveUnderline} disabled={locked} onMouseDown={e => e.preventDefault()} onClick={toggleUnderline}><u>U</u><span>Underline</span></button>
              </div></div>
            )}
            {colorSections.map(({ label, property, colors }) => {
              const prefix = property === 'textColor' ? 'text' : 'bg';
              const colorLocked = locked || (!activeInlineRange && !(property === 'textColor' ? activeCapabilities.toolbar.controls.textColor : activeCapabilities.toolbar.controls.backgroundColor).enabled);
              const currentColorTok = [...activeTokens].reverse().find(tok => matchPropertyToken(property, tok)) || '';
              const currentHex = extractHexFromColorToken(currentColorTok);
              return (
                <div className={reviewStyles.formatColorSection} key={label}>
                  <span>{label}</span>
                  <div className={reviewStyles.formatSwatches} role="group" aria-label={label}>
                    <label
                      title={`Custom ${label.toLowerCase()}`}
                      aria-label={`Custom ${label.toLowerCase()}`}
                      style={{
                        position: 'relative',
                        display: 'grid',
                        placeItems: 'center',
                        width: 26,
                        height: 26,
                        borderRadius: '50%',
                        cursor: colorLocked ? 'default' : 'pointer',
                        flexShrink: 0,
                      }}
                    >
                      <span
                        style={{
                          width: 19,
                          height: 19,
                          borderRadius: '50%',
                          border: '1px solid rgba(0,0,0,0.12)',
                          background: 'conic-gradient(from 0deg, #ef4444, #f59e0b, #10b981, #3b82f6, #8b5cf6, #ec4899, #ef4444)',
                        }}
                      />
                      <input
                        type="color"
                        disabled={colorLocked}
                        defaultValue={currentHex}
                        key={`quick-${property}-${currentHex}`}
                        aria-label={`${label}: Custom color`}
                        onChange={(e) => {
                          const nextVal = `${prefix}-[${e.target.value.toLowerCase()}]`;
                          if (quickColorTimerRef.current) clearTimeout(quickColorTimerRef.current);
                          if (nextVal === currentColorTok) return;
                          const targetKeys = styleTargetKeys();
                          const revisions = targetKeys.map(key => sourceSelections.current[key]?.revision);
                          quickColorTimerRef.current = setTimeout(() => {
                            quickColorTimerRef.current = null;
                            if (targetKeys.some((key, index) => !latestElementsRef.current[key] ||
                              sourceSelections.current[key]?.revision !== revisions[index])) return;
                            updateStyle(property, nextVal, targetKeys);
                          }, 150);
                        }}
                        style={{ position: 'absolute', inset: 0, opacity: 0, width: '100%', height: '100%', cursor: 'pointer' }}
                      />
                    </label>
                    {colors.slice(0, 7).map(([name, value, color]) => <button type="button" key={value} disabled={colorLocked}
                      aria-label={`${label}: ${name}`} title={name} aria-pressed={activeTokens.includes(value)}
                      onMouseDown={e => e.preventDefault()}
                      onClick={() => {
                        updateStyle(property, value);
                        setShowQuickActions(false);
                        formattingMoreRef.current?.focus({ preventScroll: true });
                      }}>
                      <span style={{ background: color }} className={value === 'bg-transparent' ? reviewStyles.noFill : undefined} />
                    </button>)}
                  </div>
                </div>
              );
            })}
            {canArrange && <div className={reviewStyles.arrangeOptions} role="group" aria-label="Order in container">
              <span>Order in container</span><div className="flex gap-2">
                <button type="button" disabled={locked || siblingIndex === 0} onClick={() => { setShowQuickActions(false); reorderSibling('earlier'); }}><ArrowUp size={13} /><span>Move earlier</span></button>
                <button type="button" disabled={locked || siblingIndex === siblings.length - 1} onClick={() => { setShowQuickActions(false); reorderSibling('later'); }}><ArrowDown size={13} /><span>Move later</span></button>
              </div>
            </div>}
          </>
          <div className={reviewStyles.formatMenuFooter}>
            {usesDrafts && !activeVariant && !activeBreakpoint && (
              <button type="button" disabled={locked} onClick={() => { if (!selectedLayer) return; destinationSource.current = selectedLayer; setDestinationMode(true); setShowQuickActions(false); }}>
                <span className="flex items-center gap-2"><ArrowUpRight size={13} className="text-slate-500" /><span>Move to…</span></span>
              </button>
            )}
            <button type="button" disabled={locked} onClick={() => { setShowQuickActions(false); void triggerBackendPreview('duplicate', {}); }}>
              <span className="flex items-center gap-2"><Copy size={13} className="text-slate-500" /><span>Duplicate</span></span>
              <kbd className="text-[10px] text-slate-400 font-mono">Cmd+D</kbd>
            </button>
            <button type="button" disabled={locked} onClick={() => { setShowQuickActions(false); void triggerBackendPreview('wrap', { containerTag: 'div', containerClassName: 'flex flex-col' }); }}>
              <span className="flex items-center gap-2"><Layers2 size={13} className="text-slate-500" /><span>Wrap in container</span></span>
              <kbd className="text-[10px] text-slate-400 font-mono">Cmd+G</kbd>
            </button>
            {(() => {
              const isCropped = /\boverflow-(hidden|clip)\b/.test(activeElement.classes);
              return (
                <button
                  type="button"
                  disabled={locked}
                  onClick={() => {
                    setShowQuickActions(false);
                    void updateStyle('overflow', isCropped ? 'overflow-visible' : 'overflow-hidden');
                  }}
                  title={isCropped ? 'Remove overflow clipping (make content visible)' : 'Clip/crop content overflowing this element'}
                >
                  <span className="flex items-center gap-2">
                    <Crop size={13} className={isCropped ? 'text-emerald-600' : 'text-slate-500'} />
                    <span>{isCropped ? 'Uncrop content (visible)' : 'Crop content (overflow-hidden)'}</span>
                  </span>
                  <span className="text-[10px] text-slate-400 font-mono">{isCropped ? 'Cropped' : 'Visible'}</span>
                </button>
              );
            })()}
            <button type="button" disabled={locked} onClick={() => { setShowQuickActions(false); void triggerBackendPreview('delete', {}); }}>
              <span className="flex items-center gap-2"><Trash2 size={13} className="text-rose-500" /><span>Delete</span></span>
              <kbd className="text-[10px] text-slate-400 font-mono">Del</kbd>
            </button>
            <div className="my-1 border-t border-slate-100" />
            <button type="button" onClick={() => {
              handleCopyStyles();
              setShowQuickActions(false); formattingMoreRef.current?.focus();
            }}>
              <span className="flex items-center gap-2"><Copy size={13} className="text-slate-500" /><span>Copy styles</span></span>
              <kbd className="text-[10px] text-slate-400 font-mono">Alt+Cmd+C</kbd>
            </button>
            <button type="button" disabled={locked} onClick={() => {
              setShowQuickActions(false);
              void handlePasteStyles();
            }}>
              <span className="flex items-center gap-2"><ClipboardPaste size={13} className="text-slate-500" /><span>Paste styles</span></span>
              <kbd className="text-[10px] text-slate-400 font-mono">Alt+Cmd+V</kbd>
            </button>
            <button type="button" disabled={locked} onClick={() => { setSelectedLayer(null); setShowQuickActions(false); }}>
              <span className="flex items-center gap-2"><X size={13} className="text-slate-400" /><span>Deselect</span></span>
              <kbd className="text-[10px] text-slate-400 font-mono">Esc</kbd>
            </button>
          </div>
        </div>}
      </div>
    );
    return createPortal(hud, document.body);
  };

  const resizeHandlePresentation: Record<ResizeEdge, { label: string; styleClass: string }> = {
    e: { label: 'Resize width from right', styleClass: reviewStyles.handleE },
    w: { label: 'Resize width from left', styleClass: reviewStyles.handleW },
    s: { label: 'Resize height from bottom', styleClass: reviewStyles.handleS },
    se: { label: 'Resize from bottom right', styleClass: reviewStyles.handleSe },
    sw: { label: 'Resize from bottom left', styleClass: reviewStyles.handleSw },
  };

  const buildDesktopGestures = (): Omit<DesktopGestureModel, 'id' | 'clip'> | undefined => {
    if (!sourceReady || !selectedLayer || !selectedSource || !usesDrafts || selectedLayers.length !== 1 ||
      browseMode || destinationMode || canvasPan || outlineDrag || busy || isApplying || recoveryChecking ||
      reviewBlocking || uncertainUndoId || selectedSource.projected || selectedSource.visible === false ||
      typeof window === 'undefined' || (!touchControls && !window.matchMedia('(pointer:fine) and (hover:hover)').matches) ||
      new URLSearchParams(window.location.search).get('desktopGestures') === '0') return;
    const { rect, computed, path, line, column, elementId, instance, revision } = selectedSource;
    const key = sourceKey(selectedSource);
    const scale = resolveStageScale(selectedLayer);
    const textOutline = activeCapabilities.archetype === 'text' && !activeCapabilities.hasVisibleBackgroundOrBorder;
    const order = canvasReorderContext(selectedLayer, selectedSource, sourceLayers);
    const canTranslate = computed.display !== 'inline' || selectedSource.tagName === 'img';
    const moveBase = activeCapabilities.move.dragEnabled && (canTranslate || order)
      ? inFlightMoveRef.current[selectedLayer] ?? inspectTranslation(activeElement.classes, selectedSource.inlineTranslate).position
      : undefined;
    const move = moveBase ? {
      free: freeMove, canTranslate,
      base: moveBase,
      title: touchControls ? freeMove ? 'Drag to move freely. Tap for arrow controls.' :
        order ? reorderDragInstruction(order) : 'Enable Free Move to drag, or tap for arrow controls.' :
        freeMove ? 'Drag to move freely. Hold Ctrl or Cmd for 1 px precision.' :
        order ? reorderDragInstruction(order) : 'Hold Alt or Option before dragging to move freely.',
      order: order && {
        selfIndex: order.selfIndex, isGrid: order.isGrid, isFlexRow: order.isFlexRow,
        siblingsInOrder: order.siblingsInOrder.map(sibling => ({ rect: sibling.rect, name: sibling.name || sibling.tagName })),
      },
    } : undefined;
    const resize = admittedResize?.resize && activeCapabilities.handles.enabled && activeCapabilities.handles.visible.length ? {
      layout: admittedResize,
      plans: activeCapabilities.handles.plans,
      labels: Object.fromEntries(activeCapabilities.handles.visible.map(edge => {
        const label = resizeHandlePresentation[edge].label;
        return [edge, edge.length === 2 && activeCapabilities.handles.aspectRatioLocked ? label + ' (aspect ratio locked)' : label];
      })),
      lockedAspect: activeCapabilities.handles.aspectRatioLocked,
    } : undefined;
    const size = selectedSource.transformChain?.at(-1) ?? rect;
    const parsed = parseBorderRadius(activeElement.borderRadius || computed.borderRadius, size.width, size.height);
    const radius = activeCapabilities.handles.radiusGrip.enabled && activeCapabilities.handles.radiusGrip.placement === 'canvas' ? {
      inset: radiusGripInsetRef.current[selectedLayer] ?? 0, initial: Math.max(parsed.tl, parsed.tr, parsed.bl, parsed.br),
      max: Math.min(size.width, size.height) / 2,
    } : undefined;
    const toolbarRadius = activeCapabilities.handles.radiusGrip.enabled && activeCapabilities.handles.radiusGrip.placement === 'toolbar' &&
      formattingPosition?.visible ? toolbarRadiusMetrics(selectedSource) : undefined;
    const computedFont = Math.round(parseFloat(computed.fontSize));
    const fontSize = activeCapabilities.handles.textSizeScrubber.visible && activeCapabilities.handles.textSizeScrubber.enabled
      ? Number.isFinite(computedFont) && computedFont > 0 ? exactFontSizeStep(computedFont) : findNearestFontSizeStep(activeElement.classes)
      : undefined;
    if (!move && !resize && !radius && !toolbarRadius && !fontSize) return;
    return { key, selection: { path, line, column, elementId, instance, revision }, scale, siblings: collectSiblingSnapRects(selectedLayer),
      paddedOutline: !selectedSource.nativeOutline, textOutline, widthOnlyHeight: activeCapabilities.archetype === 'text', move, resize, radius,
      toolbarRadius: toolbarRadius && { initial: toolbarRadius.radius, max: toolbarRadius.maxRadius }, fontSize,
      ...(touchControls && { touch: { compact: activeCapabilities.handles.compact, tiny: activeCapabilities.selection.variant === 'tiny' } }) };
  };
  const desktopGestures = directDragRef.current?.desktop ? desktopGestureModelRef.current : buildDesktopGestures();
  desktopGestureModelRef.current = desktopGestures;
  useLayoutEffect(() => {
    if (!desktopGestures) {
      previewHitAreas.current = null;
      if (desktopControls) setDesktopControls(null);
    }
  }, [desktopGestures, desktopControls]);

  const receiveDesktopGesture = (event: DesktopGestureEvent) => {
    if (event.type === 'controls') {
      previewHitAreas.current = event;
      scheduleFormattingPlacement.current?.();
      setDesktopControls(prev => prev?.key === event.key && prev.controls.join() === event.controls.join() ?
        prev : { key: event.key, controls: event.controls });
      return;
    }
    if (event.type === 'cancel') {
      const gesture = directDragRef.current;
      if (gesture?.desktop?.modelId === event.modelId && gesture.pointerId === event.pointerId && gesture.key === event.key) {
        cancelDesktopGestureRef.current?.();
      }
      return;
    }
    if (event.type === 'finish') { finishDesktopGestureRef.current?.(event); return; }
    const node = event.control === 'toolbarRadius' ? formattingRef.current?.querySelector<HTMLElement>('[data-sn-toolbar-radius]') : elementRefs.current[event.key];
    if (!node || event.key !== selectedLayer || busy || isApplying || operationRef.current || directDragRef.current ||
      undoRecoveryRef.current || blocksReview() || !desktopGestures) return false;
    const preventDefault = () => {};
    const stopPropagation = () => {};
    if (event.type === 'activate') {
      if (event.control === 'move') {
        const directions = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' } as const;
        const direction = event.buttonKey && directions[event.buttonKey as keyof typeof directions];
        if (direction) { setMoveOpen(false); nudgeTranslation(direction); }
        else if (!event.buttonKey) setMoveOpen(open => !open);
      } else if (event.buttonKey) {
        const key = event.buttonKey;
        const input = { key, shiftKey: Boolean(event.shiftKey), repeat: false, currentTarget: node, preventDefault, stopPropagation };
        if (event.control === 'radius' || event.control === 'toolbarRadius') handleRadiusKeyDown(input);
        else if (event.control === 'fontSize') {
          if (key === 'ArrowUp' || key === 'ArrowDown') stepFontSize(key === 'ArrowUp' ? 1 : -1);
        } else {
          const plan = activeCapabilities.handles.plans[event.control as ResizeEdge];
          if (plan) resizeWithKeyboard(input, plan);
        }
      }
      return true;
    }
    const input: CanvasPointerStart = {
      button: 0, isPrimary: true, pointerType: event.pointerType ?? 'mouse', pointerId: event.pointerId,
      clientX: event.pointer.x, clientY: event.pointer.y, currentTarget: node,
      shiftKey: event.pointer.shiftKey, altKey: event.pointer.altKey, ctrlKey: event.pointer.ctrlKey, metaKey: false,
      desktop: { modelId: event.modelId, startWidth: event.startWidth, startHeight: event.startHeight },
      preventDefault, stopPropagation,
    };
    if (event.control === 'move') startDragMove(event.key, input);
    else if (event.control === 'radius' || event.control === 'toolbarRadius') startRadiusDrag(input);
    else if (event.control === 'fontSize') startFontSizeScrub(input);
    else {
      const edge = event.control as ResizeEdge;
      const plan = activeCapabilities.handles.plans[edge];
      if (plan) startResize(edge, input, plan);
    }
    const started = Boolean(directDragRef.current);
    if (started && event.pointerType !== 'touch' && (event.control === 'move' || event.control.length <= 2)) {
      // The preview paints this drag. Lock the surrounding controls without rendering the workspace mid-frame.
      const workspace = node.closest('[aria-label="Visual editing workspace"]');
      const controls = Array.from(workspace?.querySelectorAll<HTMLElement>('[aria-label="Editor toolbar"], [data-editor-panel], [data-editor-rail]') ?? []);
      if (formattingRef.current) controls.push(formattingRef.current);
      previewDragLockedControls.current = controls.filter(control => !control.inert);
      for (const control of previewDragLockedControls.current) control.inert = true;
    }
    return started;
  };

  const renderSourceSelection = (selection: SourceSelection) => {
    const layerKey = sourceKey(selection);
    if (selectedLayer !== layerKey || !elements[layerKey]) return null;
    const zoomVal = canvasScale;
    const renderedElem = elements[layerKey] || activeElement;
    const activeDrag = directDragRef.current;
    const isActiveBoxDrag = Boolean(
      activeDrag &&
      activeDrag.key === layerKey &&
      activeDrag.moved &&
      (activeDrag.type === 'fontSize' || activeDrag.type === 'resize') &&
      (activeDrag.targetEl || activeDrag.outlineOnly)
    );
    const currentW = isActiveBoxDrag ? activeDrag!.nextWidth : selection.rect.width;
    const currentH = isActiveBoxDrag ? activeDrag!.nextHeight : selection.rect.height;
    const iframeDoc = sourceCanvas.current?.getDocument?.();
    const targetEl = findSourceElementInDocument(iframeDoc, selection);
    const liveCss = targetEl && targetEl.isConnected ? targetEl.ownerDocument?.defaultView?.getComputedStyle(targetEl) : null;
    const currentRadius = liveCss
      ? {
        topLeft: liveCss.borderTopLeftRadius,
        topRight: liveCss.borderTopRightRadius,
        bottomRight: liveCss.borderBottomRightRadius,
        bottomLeft: liveCss.borderBottomLeftRadius,
      }
      : (selection.computed.borderRadius || renderedElem.borderRadius || '0px');
    const liveComputed = liveCss
      ? {
        ...selection.computed,
        fontSize: liveCss.fontSize || selection.computed.fontSize,
        backgroundColor: liveCss.backgroundColor || selection.computed.backgroundColor,
        backgroundImage: liveCss.backgroundImage || selection.computed.backgroundImage,
        borderStyle: liveCss.borderStyle || selection.computed.borderStyle,
        borderWidth: liveCss.borderTopWidth || selection.computed.borderWidth,
        borderTopWidth: liveCss.borderTopWidth || selection.computed.borderTopWidth,
        borderRightWidth: liveCss.borderRightWidth || selection.computed.borderRightWidth,
        borderBottomWidth: liveCss.borderBottomWidth || selection.computed.borderBottomWidth,
        borderLeftWidth: liveCss.borderLeftWidth || selection.computed.borderLeftWidth,
        borderTopStyle: liveCss.borderTopStyle || selection.computed.borderTopStyle,
        borderRightStyle: liveCss.borderRightStyle || selection.computed.borderRightStyle,
        borderBottomStyle: liveCss.borderBottomStyle || selection.computed.borderBottomStyle,
        borderLeftStyle: liveCss.borderLeftStyle || selection.computed.borderLeftStyle,
        overflow: liveCss.overflow || selection.computed.overflow,
        overflowX: liveCss.overflowX || selection.computed.overflowX,
        borderRadius: liveCss.borderRadius || selection.computed.borderRadius,
      }
      : selection.computed;
    const transformChain = selection.projected ? [] : targetEl
      ? extractElementTransformChain(targetEl)
      : hydrateSerializedTransformChain(selection.transformChain);
    const lastFrame = transformChain.length > 0 ? transformChain[transformChain.length - 1] : null;
    const boxW = lastFrame && lastFrame.width > 0 ? lastFrame.width : currentW;
    const boxH = lastFrame && lastFrame.height > 0 ? lastFrame.height : currentH;
    const resizeDrag = activeDrag?.type === 'resize' && activeDrag.key === layerKey ? activeDrag : null;

    const parentLayer = selection.parentKey ? sourceLayers.find(l => l.key === selection.parentKey) : undefined;
    const elInfo: CapabilityElementInfo = {
      tag: renderedElem.tag || selection.tagName,
      layerKey,
      elementId: renderedElem.id || selection.elementId,
      classes: renderedElem.classes || selection.className || '',
      role: selection.attributes?.role || undefined,
      rect: { width: resizeDrag?.startWidth ?? boxW, height: resizeDrag?.startHeight ?? boxH, left: selection.rect.left, top: selection.rect.top },
      computed: liveComputed,
      projected: selection.projected,
      layoutEditable: !layoutSourceBlocked,
      hasInspectableButtonPart: selection.hasInspectableButtonPart,
      hasNonTextChildren: targetEl ? Array.from(targetEl.children).some(ch => !/^(span|strong|em|b|i|small|br|wbr)$/i.test(ch.tagName)) : selection.hasNonTextChildren,
      textContent: selection.textContent,
      resizeMeasurement: (resizeDrag?.resizeLayout ?? admittedResize)?.resize,
      instance: directDefinitionKey === layerKey ? undefined : selection.instance,
      safeToEdit: selectionRestriction ? false : (currentInspection?.found && !currentInspection.safeToEdit ? false : undefined),
      refusalReason: selectionRestriction || (currentInspection?.found && !currentInspection.safeToEdit ? currentInspection.reason : undefined),
      tailwindAvailable: tailwindVerified,
      inlineStyleEditable: currentInspection?.inlineStyleEditable,
      cssModuleClass: currentInspection?.cssModuleClass,
      editingDefinitionStyles: definitionStyleKey === layerKey,
      attributes: selection.attributes,
      parentLayout: parentLayer ? { display: parentLayer.computed?.display, flexDirection: parentLayer.computed?.flexDirection, rect: parentLayer.rect } : undefined,
    };
    const elCaps = capabilitiesFor(elInfo, {
      zoom: zoomVal,
      touchControls,
      previewStaticLayout: layerKey === selectedLayer && previewStaticLayout,
      previewStaticResize: layerKey === selectedLayer && previewStaticResize,
      viewportWidth: actualViewportWidth ?? viewportWidth ?? 1280,
      activeBreakpoint,
      activeVariant,
      usesDrafts,
      repositoryId,
      inlineEditing: isInlineEditing && inlineSessionRef.current === layerKey,
      draggingMove: isDraggingMove,
      freeMove,
      resizing: isResizing,
      busy: busy || isApplying,
      reviewBlocking,
      destinationMode,
      viewportChanging,
      scopeLoading,
      multiSelectedCount: selectedLayers.length,
      aspectLockOverride: aspectLockOverrides[layerKey],
      currentVariant: previousVariantRef.current[layerKey],
      requireResizeMeasurement: true,
    });
    const aspectLocked = elCaps.handles.aspectRatioLocked;
    const chrome = selectionStyleFor({
      tag: renderedElem.tag || selection.tagName,
      role: elInfo.role,
      display: selection.computed.display,
      width: boxW,
      height: boxH,
      borderRadius: currentRadius,
      isText: elCaps.archetype === 'text',
      isMedia: elCaps.isMedia,
      isControl: elCaps.isActionElement && elCaps.archetype !== 'text',
      zoom: zoomVal,
      lockedAspect: aspectLocked,
      currentVariant: previousVariantRef.current[layerKey],
    });
    previousVariantRef.current[layerKey] = elCaps.selection.variant;
    const radiusGripInset = Math.max(chrome.radiusGrip.inset, elCaps.handles.visible.includes('w') ? (touchControls ? 36 : 24) / zoomVal : 0);
    radiusGripInsetRef.current[layerKey] = radiusGripInset;

    const chromeGeom: SelectionChromeGeometry | null =
      transformChain.length > 0
        ? computeSelectionChromeGeometry(
          transformChain,
          { originX: 0, originY: 0, panX: 0, panY: 0, zoom: 1 },
          elCaps.handles.visible
        )
        : null;
    const isOriented = Boolean(chromeGeom?.isNonTrivialTransform);

    const drawSvgOutline = !selection.projected && (!selection.nativeOutline || activeDrag?.key === layerKey && activeDrag.outlineOnly);
    const isTextSelection = elCaps.archetype === 'text' && !elCaps.hasVisibleBackgroundOrBorder;
    const liveFontSize =
      isActiveBoxDrag && activeDrag?.type === 'fontSize' && targetEl
        ? getComputedStyle(targetEl).fontSize
        : liveComputed?.fontSize;
    const fontSizePx = parseFloat(liveFontSize || '16') || 16;
    const padX = isTextSelection ? Math.max(4, Math.ceil(fontSizePx * 0.06)) : 2;
    const padY = isTextSelection ? Math.max(4, Math.ceil(fontSizePx * 0.1)) : 2;
    const outlineQuad = drawSvgOutline && isOriented && chromeGeom
      ? outsetQuad(transformQuadByOffset(chromeGeom.prediction.quad, -selection.rect.left, -selection.rect.top), 2)
      : null;
    const svgOutline = drawSvgOutline && !outlineQuad
      ? roundedSelectionOutline(currentW, currentH, chrome.outlineRadii, padX, padY)
      : null;
    const radiusCss = liveCss ?? selection.computed;
    const nativeOutline = !drawSvgOutline && elCaps.handles.visible.length > 0
      ? nativeSelectionOutline(isOriented ? boxW : currentW, isOriented ? boxH : currentH, {
        topLeft: radiusCss.borderTopLeftRadius,
        topRight: radiusCss.borderTopRightRadius,
        bottomRight: radiusCss.borderBottomRightRadius,
        bottomLeft: radiusCss.borderBottomLeftRadius,
      })
      : null;
    const outlinePath = outlineQuad ? buildQuadOutlinePath(outlineQuad, 0) : svgOutline?.path;
    const directFreeMove = freeMove && layerKey === selectedLayer && elCaps.move.dragEnabled && !isInlineEditing && !destinationMode;
    const ownedControls = (desktopGestures || activeDrag?.desktop) && desktopControls?.key === layerKey ? desktopControls.controls : [];
    const ownsMove = ownedControls.includes('move');
    const moveAboveClearance = touchControls ? (elCaps.handles.compact ? 72 : 58) : 42;

    return (
      <div
        key={layerKey}
        ref={element => {
          elementRefs.current[layerKey] = element;
          if (element) scheduleFormattingPlacement.current?.();
        }}
        className={`${reviewStyles.sourceSelection} ${outlineDrag ? reviewStyles.sourceSelectionOutline : ''}`}
        aria-label="Selected source element"
        data-sn-selection-box="true"
        data-sn-desktop-selection={ownedControls.length ? 'true' : undefined}
        data-touch-controls={touchControls || undefined}
        data-free-move={directFreeMove ? 'true' : undefined}
        data-dragging-move={directFreeMove && isDraggingMove ? 'true' : undefined}
        data-sn-file={selection.path}
        data-sn-line={String(selection.line)}
        data-sn-col={String(selection.column)}
        data-sn-tag={(renderedElem.tag || selection.tagName).toLowerCase()}
        data-sn-id={renderedElem.id || selection.elementId || undefined}
        data-sn-instance={selection.instance || undefined}
        data-selection-variant={elCaps.selection.variant}
        data-selection-archetype={elCaps.archetype}
        data-selection-compact={elCaps.handles.compact ? 'true' : undefined}
        data-resize-measured={elInfo.resizeMeasurement ? 'true' : undefined}
        data-sn-archetype={elCaps.archetype}
        data-aspect-locked={elCaps.handles.aspectRatioLocked ? 'true' : undefined}
        data-selection-oriented={isOriented ? 'true' : undefined}
        data-selection-projected={selection.projected ? 'true' : undefined}
        data-selection-native-outline={selection.nativeOutline ? 'true' : undefined}
        data-base-pad-x={String(padX)}
        data-base-pad-y={String(padY)}
        onPointerDown={e => {
          if (e.button !== 0) return;
          const target = e.target instanceof Element ? e.target : null;
          if (target?.closest('button, [role="slider"], [data-sn-move-anchor], [data-formatting-details], input, select, textarea')) return;
          if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
            e.stopPropagation();
            sourceCanvas.current?.selectAtPoint?.(e.clientX, e.clientY);
            return;
          }
          if (!directFreeMove || ownsMove) return;
          startDragMove(layerKey, e, { selectThroughOnTap: true });
        }}
        onClick={e => e.stopPropagation()}
        onWheel={forwardPreviewWheel}
        onContextMenu={e => {
          e.preventDefault();
          e.stopPropagation();
          if (directDragRef.current) return;
          setContextMenu({ x: e.clientX, y: e.clientY, key: layerKey });
        }}
        onDoubleClick={e => {
          e.stopPropagation();
          if (elCaps.isText && elCaps.toolbar.controls.editText.enabled) {
            beginInlineText(layerKey);
          } else if (elCaps.isText && elCaps.toolbar.controls.editText.reason) {
            showToast(elCaps.toolbar.controls.editText.reason);
          }
        }}
        style={{
          width: '100%',
          height: '100%',
          fontSize: selection.computed.fontSize,
          textAlign: selection.computed.textAlign as React.CSSProperties['textAlign'],
          pointerEvents: isInlineEditing && inlineSessionRef.current === layerKey || directFreeMove && ownsMove
            ? 'none' : directFreeMove && !ownsMove ? 'auto' : undefined,
          cursor: directFreeMove ? (isDraggingMove ? 'grabbing' : 'grab') : undefined,
        }}
      >
        {/* SVG Overlay layer with dual-stroke 1.5px accent over 1px white halo */}
        {drawSvgOutline && !ownedControls.length && <svg
          key={overlayResetTick}
          className={reviewStyles.selectionSvg}
          style={{ inset: 0, width: '100%', height: '100%', overflow: 'visible' }}
        >
          {/* 1. Halo outline */}
          <path
            ref={el => { outlineHaloRef.current[layerKey] = el; }}
            d={outlinePath}
            className={reviewStyles.outlineHalo}
          />
          {/* 2. Accent outline */}
          <path
            ref={el => { outlineAccentRef.current[layerKey] = el; }}
            d={outlinePath}
            className={`${reviewStyles.outlineAccent} ${outlineDrag ? reviewStyles.outlineDashed : ''}`}
          />
        </svg>}

        {/* Move anchor */}
        {elCaps.move.anchorVisible && (
          <div
            data-sn-move-anchor="true"
            data-sn-desktop-move={ownsMove || undefined}
            data-free-move={freeMove ? 'true' : undefined}
            data-move-above-clearance={moveAboveClearance}
            data-move-near-resize={elCaps.handles.visible.includes('s') || undefined}
            className={reviewStyles.moveAnchor}
            style={{
              '--move-face-width': `${MOVE_TAB_FACE.width}px`,
              '--move-face-height': `${touchControls ? MOVE_TAB_FACE.touchHeight : MOVE_TAB_FACE.height}px`,
              '--move-face-radius': `${MOVE_TAB_FACE.radius}px`,
              '--move-icon-size': `${touchControls ? MOVE_TAB_FACE.touchIcon : MOVE_TAB_FACE.icon}px`,
              ...(drawSvgOutline && !outlineQuad ? { '--move-outline-padding': `${padY}px` } : {}),
            } as React.CSSProperties}
          >
            {renderMoveControl(ownsMove)}
          </div>
        )}

        {!ownedControls.includes('radius') && elCaps.handles.radiusGrip.visible && elCaps.handles.radiusGrip.placement === 'canvas' && !isInlineEditing && !isDraggingMove && (() => {
          let gripLeft = radiusGripInset;
          let gripTop = radiusGripInset;
          if (isOriented && chromeGeom) {
            const gripPt = transformPoint(chromeGeom.prediction.matrix, {
              x: radiusGripInset,
              y: radiusGripInset,
            });
            gripLeft = gripPt.x - selection.rect.left;
            gripTop = gripPt.y - selection.rect.top;
          }
          return (
            <button
              ref={el => { radiusGripRef.current[layerKey] = el; }}
              type="button"
              role="slider"
              data-radius-grip="true"
              data-base-left={`${gripLeft}px`}
              data-base-top={`${gripTop}px`}
              aria-label="Adjust corner radius"
              aria-description="Drag or use the arrow keys to adjust the corners."
              aria-valuemin={0}
              aria-valuemax={Math.round(Math.min(boxW, boxH) / 2)}
              aria-valuenow={Math.round(chrome.effectiveRadius)}
              aria-valuetext={`${Math.round(chrome.effectiveRadius)}px radius`}
              disabled={!elCaps.handles.radiusGrip.enabled}
              className={reviewStyles.radiusGrip}
              style={{
                left: `${gripLeft}px`,
                top: `${gripTop}px`,
              }}
              onPointerDown={startRadiusDrag}
              onKeyDown={handleRadiusKeyDown}
              onClick={e => e.stopPropagation()}
            >
              <CanvasControlIcon paths={CORNER_RADIUS_ICON_PATHS} className={reviewStyles.radiusGripIcon} />
              <span className={reviewStyles.radiusTooltip}>
                {chrome.effectiveRadius > 0 ? `${Math.round(chrome.effectiveRadius)}px` : 'Radius'}
              </span>
            </button>
          );
        })()}

        {!ownedControls.includes('fontSize') && elCaps.handles.textSizeScrubber.visible && elCaps.handles.textSizeScrubber.enabled && usesDrafts && (
          <div
            role="slider"
            tabIndex={0}
            data-scrub-zone="font-size"
            aria-label="Drag vertically to resize text size"
            aria-description="Use the arrow keys to change font size. Double-click to edit text."
            aria-orientation="vertical"
            aria-valuemin={12}
            aria-valuemax={128}
            aria-valuenow={Math.round(fontSizePx)}
            aria-valuetext={`${Math.round(fontSizePx)}px font size`}
            className={reviewStyles.textSizeCenterZone}
            onPointerDown={startFontSizeScrub}
            onClick={e => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === 'ArrowUp') {
                e.preventDefault();
                e.stopPropagation();
                stepFontSize(1);
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                e.stopPropagation();
                stepFontSize(-1);
              }
            }}
          ><CanvasControlIcon paths={FONT_SIZE_ICON_PATHS} size={14} /></div>
        )}

        {!isDraggingMove && elCaps.handles.visible.map(dir => {
              if (ownedControls.includes(dir)) return null;
              const plan = elCaps.handles.plans[dir];
              if (!plan) return null;
              const handle = resizeHandlePresentation[dir];
              const isCorner = dir.length > 1;
              const size = plan.axis === 'height' ? boxH : boxW;
              const trackLimitsHeight = (plan.axis === 'height' || plan.secondary) && (resizeDrag?.resizeLayout ?? admittedResize)?.needsStartAlignment;

              const rectOutline = svgOutline ?? nativeOutline;
              let position = outlineQuad ? resizePointOnQuad(outlineQuad, dir) : rectOutline && resizePointOnOutline(rectOutline, dir);
              if (position && nativeOutline && isOriented && chromeGeom) {
                const point = transformPoint(chromeGeom.prediction.matrix, position);
                position = { x: point.x - selection.rect.left, y: point.y - selection.rect.top };
              }
              if (!position) return null;
              const customStyle = {
                ...resizeHandleOffsets(position, dir, Boolean(nativeOutline && !isOriented)),
                cursor: isOriented ? chromeGeom?.edgeCursors[dir] : undefined,
              };

              return (
                <button
                  key={dir}
                  data-handle-dir={dir}
                  data-resize-handle={dir}
                  data-aspect-locked={isCorner && elCaps.handles.aspectRatioLocked ? 'true' : undefined}
                  data-base-left={customStyle.left}
                  data-base-top={customStyle.top}
                  ref={el => {
                    if (!handleButtonRefs.current[layerKey]) handleButtonRefs.current[layerKey] = {};
                    handleButtonRefs.current[layerKey][dir] = el;
                  }}
                  type="button"
                  role="slider"
                  aria-label={isCorner && elCaps.handles.aspectRatioLocked ? `${handle.label} (aspect ratio locked)` : handle.label}
                  aria-description={trackLimitsHeight ? 'Height can shrink within the shared row.' : undefined}
                  aria-orientation={plan.axis === 'height' ? 'vertical' : 'horizontal'}
                  aria-valuemin={1}
                  aria-valuemax={plan.axis === 'height' ? trackLimitsHeight ? Math.round(resizeDrag?.startHeight ?? boxH) : 4096 : 2048}
                  aria-valuenow={Math.round(size)}
                  aria-valuetext={`${Math.round(size)} pixels ${plan.axis === 'height' ? 'high' : 'wide'}`}
                  data-resizing={isResizing && resizeHandle === dir || undefined}
                  disabled={!elCaps.handles.enabled || isInlineEditing}
                  className={`${reviewStyles.resizeHandle} ${handle.styleClass}`}
                  style={customStyle}
                  onPointerDown={e => startResize(dir, e, plan)}
                  onKeyDown={event => resizeWithKeyboard(event, plan)}
                  onClick={e => e.stopPropagation()}
                >
                  <span className={reviewStyles.handleDot} aria-hidden="true" />
                </button>
              );
            })}
      </div>
    );
  };


  const renderHistoryControls = () => <EditorHistoryControls
    historyDisabled={busy || isApplying || isInlineEditing || isResizing || moveArmed}
    undoDisabled={busy || isApplying || moveArmed || isResizing || Boolean(uncertainApplyId)}
    redoDisabled={!draft || draft.cursor >= draft.frames.length - 1 || busy || isApplying || Boolean(uncertainApplyId) || moveArmed || isResizing}
    undoLabel={uncertainUndoId ? undoRecoveryRef.current?.groupTransactionId ? 'Resume Undo' : 'Check Undo status' : 'Undo'}
    showRedo={usesDrafts} onHistory={() => setHistoryOpen(true)} onUndo={handleUndo} onRedo={() => navigateDraft(1)}
  />;
  const restoringPreview = usesDrafts && !draftUnavailable && (recoveryBooting ||
    Boolean(pendingEdit && (!sourceReady || needsDraftReplay.current)));
  const draftStatus = draftUnavailable ? 'Draft revision missing' : uncertainApplyId
    ? draftStatusLabel({ count: draft?.cursor || 0, files: pendingEdit ? Object.keys(draftHeads(pendingEdit)).length : 0, stored: draftStored, saving: isApplying, uncertain: true, feedback: 'error' })
    : isApplying
      ? draftStatusLabel({ count: draft?.cursor || 0, files: pendingEdit ? Object.keys(draftHeads(pendingEdit)).length : 0, stored: draftStored, saving: true })
      : restoringPreview || draftReplaying
        ? draftReplayFailed ? 'Draft restore interrupted' : 'Restoring draft…'
        : busy || inlineCommitKey || saveQueueState.activeCount > 0 || saveQueueState.pendingCount > 0
          ? 'Updating draft…'
          : selectedLayer && typeof activeElement.text === 'string' && draftText !== activeElement.text
            ? 'Editing text…'
            : draft
              ? (draftStored
                ? `Draft saved · ${draft.cursor} ${draft.cursor === 1 ? 'change' : 'changes'}${Object.keys(draftHeads(pendingEdit)).length > 1 ? ' · ' + Object.keys(draftHeads(pendingEdit)).length + ' files' : ''}`
                : 'Draft in memory')
              : draftStatusLabel({ count: 0, files: 0, stored: true });
  const renderDraftControls = () => {
    const isIdle = draftStatus === 'No pending changes';
    const isTransient = draftStatus === 'Restoring draft…' || draftStatus === 'Updating draft…' || draftStatus === 'Saving…';
    const recovery = Object.entries(unstagedText).filter(([key]) => key !== inlineCommitKey).at(-1);

    return (
      <div className="flex items-center gap-1.5">
        {recovery && <div className="inline-flex items-center rounded-md border border-amber-300 bg-amber-50 text-amber-900">
          <button type="button" className="px-2 py-1 font-medium" onClick={async () => {
            try { await navigator.clipboard.writeText(recovery[1]); showToast('Unstaged wording copied.'); }
            catch { showToast('Could not copy the unstaged wording.'); }
          }}>Copy unstaged text</button>
          <button type="button" aria-label="Dismiss unstaged text" className="px-1.5 py-1" onClick={() => {
            const entries = { ...unstagedTextRef.current };
            delete entries[recovery[0]];
            storeUnstagedText(entries);
          }}><X size={12} /></button>
        </div>}
        {!isIdle ? (
          <span
            role="status"
            aria-label="Draft status"
            aria-live="polite"
            className="hidden sm:inline-flex items-center gap-1.5 h-7 px-2.5 rounded-[8px] border border-slate-900/[0.09] bg-[#f5f5f7] shadow-[0_1px_2px_rgba(0,0,0,0.03)] text-[12px] font-medium tracking-[-0.012em] text-[#1d1d1f] shrink-0 whitespace-nowrap tabular-nums"
          >
            {isTransient ? (
              <LoaderCircle size={12} className="animate-spin text-[#6e6e73] shrink-0" />
            ) : draftUnavailable || restoringPreview && draftReplayFailed ? (
              <CircleAlert size={12} className="text-amber-700 shrink-0" />
            ) : (
              <Check size={12} strokeWidth={2.2} className="text-[#3a3a3c] shrink-0" />
            )}
            <span>{draftStatus}</span>
          </span>
        ) : (
          <span className="hidden xl:inline-flex items-center gap-1.5 h-7 px-2.5 rounded-[8px] border border-slate-900/[0.09] bg-[#f5f5f7] shadow-[0_1px_2px_rgba(0,0,0,0.03)] text-[12px] font-medium tracking-[-0.012em] text-[#3a3a3c] shrink-0 whitespace-nowrap">
            <Check size={12} strokeWidth={2.2} className="text-[#6e6e73] shrink-0" />
            <span>Saved</span>
          </span>
        )}
        {saveQueueState.status === 'error' && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[12px] tracking-[-0.012em] font-medium bg-rose-50 text-rose-700 border border-rose-200/80 shrink-0" role="alert">
            <CircleAlert size={12} />
            <span>{saveQueueState.message || 'Save error'}</span>
          </span>
        )}
        {isInlineEditing && <button type="button" className="shrink-0 h-7 rounded-[7px] border border-slate-900/12 bg-white px-2.5 text-[12px] tracking-[-0.012em] font-medium text-[#1d1d1f] hover:bg-[#f5f5f7] transition-colors"
          onClick={() => {
            const key = inlineSessionRef.current;
            if (key) void sourceCanvas.current?.command('finish-text', sourceSelections.current[key]).catch(error => showToast(error.message));
          }}>Done editing text</button>}
        <span className="hidden sm:inline-block h-3.5 w-px bg-slate-900/10 shrink-0" aria-hidden="true" />
        <a href={localAccountPath} target="_blank" rel="noreferrer" className="shrink-0 inline-flex items-center h-7 rounded-[7px] px-1.5 text-[12px] font-medium tracking-[-0.012em] text-[#3a3a3c] hover:text-[#1d1d1f] hover:bg-black/[0.04] transition-colors">Account</a>
        {usesDrafts && <EditorDraftControls
          saveLabel={uncertainApplyId ? pendingEdit?.groupTransactionId ? 'Resume Save' : 'Check save' : 'Save changes'}
          disabled={draftUnavailable || restoringPreview && !uncertainApplyId || (!pendingEdit && !saveQueueState.isSaving && !inlineCommitKey && draftText === activeElement.text) || busy || isApplying || moveArmed || isResizing || destinationMode}
          onSave={requestSave}
          onDiscard={() => void discardPendingEdit()}
          hasDraft={Boolean(pendingEdit || sourceConflict)}
        />}
      </div>
    );
  };
  const renderCanvasControls = (includeHistory = false) => <EditorViewportControls
    viewport={breakpoint} requestedWidth={viewportWidth}
    disabled={busy || isApplying || isInlineEditing || isResizing || moveArmed || Boolean(liveMove)}
    onViewport={(value, width) => { setBreakpoint(value); setViewportWidth(width); }}
    responsive={{
      width: actualViewportWidth, requestedWidth: viewportWidth, scope: activeBreakpoint, scopes: resolvedResponsiveScopes, loading: scopeLoading, error: scopeError, scopeDisabled: !usesDrafts,
      disabled: !sourceReady || busy || isApplying || isInlineEditing || isResizing || moveArmed || destinationMode || Boolean(liveMove) || Boolean(uncertainApplyId) || Boolean(uncertainUndoId),
      onWidth: setViewportWidth,
      onScope: name => { setActiveBreakpoint(name); setActiveVariant(''); const scope = resolvedResponsiveScopes.find(item => item.name === name); if (scope) setViewportWidth(Math.ceil(scope.minWidth)); }
    }}
  >{includeHistory && renderHistoryControls()}</EditorViewportControls>;

  const renderGroupProgress = () => groupProgress && <section className={reviewStyles.groupProgress} aria-label="Change-set recovery">
    <strong>{groupProgress.state === 'undoing' ? 'Undo needs recovery' : 'Save needs recovery'}</strong>
    <p>{groupProgress.error || 'This operation has not completed. Explicitly resume it before editing.'}</p>
    {!!groupProgress.members?.length && <ul>{groupProgress.members.map(member => <li key={member.previewId}><span title={member.sourcePath || member.filePath}>{member.sourcePath || member.filePath}</span><small>{member.written ? 'Written' : 'Needs confirmation'}</small></li>)}</ul>}
  </section>;

  const breadcrumbHierarchy = useMemo<CanvasLayer[]>(() => {
    if (!selectedLayer || !sourceLayers.length) return [];
    const layersByKey = new Map<string, CanvasLayer>(sourceLayers.map(l => [l.key, l]));
    const chain: CanvasLayer[] = [];
    let currentKey: string | undefined = selectedLayer;
    const visited = new Set<string>();

    while (currentKey && !visited.has(currentKey)) {
      visited.add(currentKey);
      const layer = layersByKey.get(currentKey);
      if (layer) {
        chain.unshift(layer);
        currentKey = layer.parentKey;
      } else {
        break;
      }
    }
    return chain;
  }, [selectedLayer, sourceLayers]);

  const selectedLayerInTree = breadcrumbHierarchy.at(-1);
  const outerCornerLayer = selectedSource && selectedLayerInTree && !selectionRepeats ? breadcrumbHierarchy.slice(0, -1).findLast(layer => {
    const { computed } = layer;
    if ((layer.instances ?? 1) !== 1 || layer.itemIndex !== undefined ||
      !clipsDescendants(computed.overflow) || !hasVisibleBackgroundOrBorder(computed) ||
      (repositoryId && hasAnotherSourceInstance(layer, sourceLayers))) return false;
    // Use the child and parent measurements from the same tree snapshot.
    if (!selectedSource.projected) return overlapsRoundedClip(selectedLayerInTree.rect, layer);
    const rounded = [computed.borderTopLeftRadius, computed.borderTopRightRadius, computed.borderBottomLeftRadius, computed.borderBottomRightRadius]
      .some(value => Number.parseFloat(value || '') > 0);
    const authoredRadius = layer.className.split(/\s+/).some(token => matchPropertyToken('borderRadius', token.split(':').at(-1) || ''));
    return rounded || authoredRadius;
  }) : undefined;

  const getBreadcrumbLabel = (layer: CanvasLayer) => {
    const friendly: Record<string, string> = {
      main: 'Page',
      section: 'Section',
      nav: 'Navbar',
      header: 'Header',
      footer: 'Footer',
      hero: 'Hero',
      article: 'Article',
      aside: 'Aside',
      h1: 'H1',
      h2: 'H2',
      h3: 'H3',
      h4: 'H4',
      p: 'Paragraph',
      a: 'Link',
      button: 'Button',
      img: 'Image',
      form: 'Form',
      div: 'Container',
    };
    if (layer.elementId) return `${friendly[layer.tagName] || layer.tagName}#${layer.elementId}`;
    if (friendly[layer.name]) return friendly[layer.name];
    if (layer.name && layer.name !== layer.tagName) return layer.name;
    return friendly[layer.tagName] || layer.tagName;
  };

  return (
    <>
      <style jsx global>{`
        body {
          font-family: var(--font-inter), -apple-system, BlinkMacSystemFont, sans-serif;
          background-color: #F8F9FA;
          color: #1E293B;
          overflow: hidden;
        }
        .font-manrope {
          font-family: var(--font-manrope), var(--font-inter), sans-serif;
        }
        ::-webkit-scrollbar {
          width: 4px;
          height: 4px;
        }
        ::-webkit-scrollbar-track {
          background: transparent;
        }
        ::-webkit-scrollbar-thumb {
          background: #E2E8F0;
          border-radius: 9999px;
        }
        ::-webkit-scrollbar-thumb:hover {
          background: #CBD5E1;
        }
      `}</style>

      {/* Main Studio Shell: Fullscreen SlightNudge SaaS Environment */}
      <div aria-label="Visual editing workspace" aria-busy={busy || isApplying || recoveryBooting || recoveryChecking || restoringPreview && !draftReplayFailed || saveQueueState.activeCount > 0 || saveQueueState.pendingCount > 0} data-editor-view={unified ? view : undefined} data-editor-legacy={!unified || undefined} data-window-panel={windowPanel || ''} data-focus-mode={!windowMode && focusMode || undefined} data-inspector-collapsed={!windowMode && inspectorCollapsed || undefined} data-selected-source={repositoryId && selectedLayer ? `${activeElement.filePath}:${activeElement.line}:${activeElement.column}:${activeElement.tag}` : undefined} className={`${reviewStyles.studioShell} ${windowMode ? reviewStyles.windowShell : reviewStyles.classicShell} fixed inset-0 z-50 flex flex-col h-screen w-screen bg-[#F8F9FA] select-none text-slate-800 text-xs overflow-hidden`}>
        {historyOpen && createPortal(<ChangeHistory repositoryId={repositoryId} draft={draft?.frames.slice(1).map((frame, index) => ({ summary: frame.edit?.summary || 'Restored original value', state: index < draft.cursor ? 'draft' as const : 'redo' as const })) || []} recovery={Boolean(uncertainApplyId || uncertainUndoId || restoredOperation || recoveryError)} onClose={() => setHistoryOpen(false)} />, document.body)}
        {recoveryBooting && <p role="status" className={reviewStyles.recoveryBootStatus}>Checking your saved draft…</p>}
        {(restoredOperation || recoveryError) && <div className={reviewStyles.recoveryOverlay}>
          <section className={reviewStyles.recoveryCard} role="dialog" aria-modal="true" aria-label="Recover previous source operation">
            <span className={reviewStyles.recoveryIcon}><RotateCcw size={19} /></span>
            <h2>{restoredOperation ? `Confirm your last ${restoredOperation.kind === 'apply' ? 'save' : 'Undo'}` : 'Your editing session needs attention'}</h2>
            <p>The editor reopened before this operation was fully confirmed. Check its status to continue safely.</p>
            {restoredOperation && <code>{restoredOperation.sourcePath || restoredOperation.filePath}</code>}
            {recoveryError && <p role="alert" className={reviewStyles.recoveryError}>{recoveryError}</p>}
            {restoredOperation && <button type="button" autoFocus disabled={recoveryChecking}
              onClick={() => void reconcileRestoredOperation(restoredOperation)}>{recoveryChecking ? 'Checking status…' : `Check ${restoredOperation.kind === 'apply' ? 'save' : 'Undo'} status`}</button>}
            {restoredOperation && isRecoveryView(restoredOperation.view, restoredOperation) && restoredOperation.view.edit.groupTransactionId && <button type="button" disabled={recoveryChecking || isApplying} onClick={() => { if (isRecoveryView(restoredOperation.view, restoredOperation)) void runGroupOperation(restoredOperation.kind === 'apply' ? 'save' : 'undo', restoredOperation.view.edit, true); }}>Resume {restoredOperation.kind === 'apply' ? 'Save' : 'Undo'}</button>}
            {renderGroupProgress()}
            <small>Status checks never repeat a source write.</small>
          </section>
        </div>}
        <div style={{ display: 'contents' }} inert={recoveryBooting || Boolean(restoredOperation) || Boolean(recoveryError)}>

          {/* Toast Notification */}
          {toastMessage && (
            <div role="status" aria-label="Editor notice" className="fixed top-4 left-1/2 -translate-x-1/2 z-[115] bg-[#14221c]/[0.97] text-slate-50 text-xs font-medium px-4 py-2 rounded-full shadow-2xl flex items-center space-x-2 border border-white/10 animate-fade-in">
              <span>{toastMessage}</span>
            </div>
          )}

          {/* Workspace Body: Left Sidebar + Center Canvas + Right Inspector */}
          <div data-editor-workspace className="min-h-0 flex-1 flex overflow-hidden">

            {/* ======================================================== */}
            {/* LEFT SIDEBAR / FLOATING LIGHT DOCK                       */}
            {/* ======================================================== */}
            {windowMode ? (
              <LeftToolDock
                visible={leftDockVisible}
                activeTool={leftDockTool}
                onToggleTool={(tool) => {
                  setLeftDockVisible(true);
                  setLeftDockTool(tool);
                }}
                onClose={() => {
                  setLeftDockVisible(false);
                }}
                sourceLayers={sourceLayers}
                selectedLayer={selectedLayer}
                onSelectLayer={setSelectedLayer}
                pages={repositoryId ? [] : pages.filter(page => /^fixture-[1-5]$/.test(page.id))}
                selectedPage={selectedPage}
                onSelectPage={(page) => {
                  if (operationRef.current || blocksReview() || undoRecoveryRef.current) {
                    showToast(undoRecoveryRef.current ? 'Check Undo status before making another change.' : reviewNotice);
                    return;
                  }
                  if (draftRef.current && page.id !== selectedPage.id) {
                    showToast('Save or discard this page’s draft before switching source files.');
                    return;
                  }
                  setSelectedLayerState(null);
                  sourceReadyRef.current = false;
                  setSourceReady(false);
                  setSourceLayers([]);
                  setSelectedPage(page);
                  showToast(`Opened ${page.title}`);
                }}
                activeElement={activeElement}
                repositoryId={repositoryId}
                uncertainUndoId={uncertainUndoId}
                onUndo={handleUndo}
                onInsertAsset={(presetId) => { void handleInsertAsset(presetId); }}
                insertDisabled={busy || isApplying || Boolean(repositoryId && !sourceReady) || Boolean(blocksReview())}
              />
            ) : (
              <aside data-editor-panel="layers" className="w-60 bg-white border-r border-[#E5E7EB] flex flex-col shrink-0 z-20">
                {windowMode && <div className={reviewStyles.windowPanelHeader}><strong>Layers</strong><button type="button" aria-label="Close layers" onClick={() => setWindowPanel(null)}><X size={14} /></button></div>}
                {/* Brand header aligns with the editor toolbar. */}
                <div data-editor-brand className="h-12 px-3 border-b border-[#E5E7EB] flex items-center justify-between shrink-0 bg-white select-none">
                  <Link href="/workspace" className="flex items-center space-x-2 text-slate-900 hover:opacity-85 transition" title="Back to workspace">
                    <Image
                      src="/icon.svg"
                      alt="SlightNudge"
                      width={20}
                      height={20}
                      className="w-5 h-5 rounded-md shadow-2xs object-contain"
                      unoptimized
                    />
                    <span className="font-semibold text-xs tracking-tight text-[#26342C]">SlightNudge</span>
                  </Link>

                  {!windowMode && <details ref={workspaceMenuRef} className={reviewStyles.workspaceMenu}>
                    <summary aria-label="Workspace options" title="Workspace options"><MoreHorizontal size={16} /></summary>
                    <div>
                      <strong title={repositoryId || selectedPage.title}>{repositoryId || selectedPage.title}</strong>
                      <Link href="/workspace">Projects <ArrowUpRight size={13} /></Link>
                      <button type="button" disabled={!sourceReady || busy || isApplying || recoveryBooting || recoveryChecking || reviewBlocking || Boolean(uncertainUndoId)} onClick={event => { sourceCanvas.current?.openWindow(); event.currentTarget.closest('details')?.removeAttribute('open'); }}>Open editing window <ArrowUpRight size={13} /></button>
                      <button type="button" onClick={event => { setFocusMode(true); event.currentTarget.closest('details')?.removeAttribute('open'); }}>Focus canvas</button>
                    </div>
                  </details>}
                </div>

                {/* 2. Sidebar Tabs: Layers & Pages */}
                <div data-editor-tabs className="h-11 px-3 border-b border-[#F1F5F9] flex items-center justify-between text-xs shrink-0 bg-white" role="group" aria-label="Workspace panels">
                  <div className="flex items-center space-x-3 h-full">
                    <button
                      aria-pressed={sidebarTab === 'layers'} onClick={() => setSidebarTab('layers')}
                      className={`h-full flex items-center space-x-1.5 font-medium border-b-2 transition ${sidebarTab === 'layers'
                        ? 'border-[#059669] text-slate-900 font-semibold'
                        : 'border-transparent text-slate-500 hover:text-slate-700'
                        }`}
                    >
                      <Layers2 size={15} strokeWidth={1.7} aria-hidden="true" />
                      <span>Layers</span>
                    </button>

                    {!repositoryId && <button
                      aria-pressed={sidebarTab === 'pages'} onClick={() => setSidebarTab('pages')}
                      className={`h-full flex items-center space-x-1.5 font-medium border-b-2 transition ${sidebarTab === 'pages'
                        ? 'border-[#059669] text-slate-900 font-semibold'
                        : 'border-transparent text-slate-500 hover:text-slate-700'
                        }`}
                    >
                      <FileText size={15} strokeWidth={1.7} aria-hidden="true" />
                      <span>Pages</span>
                    </button>}
                  </div>

                </div>

                {/* Sidebar Content: Layers Tree OR Pages List */}
                {repositoryId || sidebarTab === 'layers' ? (
                  <SourceLayers layers={sourceLayers} selected={selectedLayer} onSelect={setSelectedLayer} />
                ) : (
                  /* Pages Selection Panel: Pure Native List */
                  <div className="flex-1 overflow-y-auto px-2 py-3 space-y-0.5 text-xs text-slate-700">
                    {pages.filter(page => /^fixture-[1-5]$/.test(page.id)).map((page) => {
                      const isSelected = selectedPage.id === page.id;
                      return (
                        <div
                          key={page.id}
                          onClick={() => {
                            if (operationRef.current || blocksReview() || undoRecoveryRef.current) { showToast(undoRecoveryRef.current ? 'Check Undo status before making another change.' : reviewNotice); return; }
                            if (draftRef.current && page.id !== selectedPage.id) {
                              showToast('Save or discard this page’s draft before switching source files.');
                              return;
                            }
                            setSelectedLayerState(null); sourceReadyRef.current = false; setSourceReady(false); setSourceLayers([]); setSelectedPage(page);
                            showToast(`Opened ${page.title}`);
                          }}
                          className={`flex items-center justify-between px-2 py-1.5 rounded cursor-pointer transition ${isSelected
                            ? 'bg-[#EFF5F0] text-[#1B5E3B] font-medium'
                            : 'hover:bg-slate-50 text-slate-700'
                            }`}
                        >
                          <div className="flex items-center space-x-2 truncate">
                            <svg
                              className={`w-3.5 h-3.5 shrink-0 ${isSelected ? 'text-[#059669]' : 'text-slate-400'}`}
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                            >
                              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                              <polyline points="14 2 14 8 20 8" />
                            </svg>
                            <span className="text-[11.5px] truncate">{page.title}</span>
                          </div>

                          <span className={`text-[10px] font-mono shrink-0 ml-2 ${isSelected ? 'text-[#059669]' : 'text-slate-400'}`}>
                            {page.route}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Bottom Actions: Undo & Source Location */}
                <div className="border-t border-[#F1F5F9] p-2.5 shrink-0 space-y-2">
                  {uncertainUndoId && <p role="status" className="px-2 text-[11px] text-amber-800">Undo status unconfirmed. Editing is paused until it is checked.</p>}
                  {uncertainUndoId && <button
                    onClick={handleUndo}
                    className="w-full flex items-center justify-between px-2.5 py-1.5 rounded bg-slate-50 hover:bg-slate-100 text-slate-700 font-medium text-[11px] transition"
                    title="Undo last source edit (Ctrl+Z)"
                  >
                    <span className="flex items-center space-x-1.5">
                      <Undo2 size={13} className="text-slate-500" />
                      <span>{uncertainUndoId ? undoRecoveryRef.current?.groupTransactionId ? 'Resume Undo' : 'Check Undo status' : 'Undo edit'}</span>
                    </span>
                    <span className="text-[9px] font-mono text-slate-400">Ctrl+Z</span>
                  </button>}

                  <div className="flex items-center gap-2 px-2 py-1.5 text-[11px] text-slate-400" title={activeElement.filePath}>
                    <Code2 size={13} className="shrink-0" />
                    <span className="truncate">{repositoryId && !selectedLayer ? 'Select an element' : (selectedLayer ? activeElement.filePath : selectedPage.file).split(/[\\/]/).pop()}</span>
                  </div>
                </div>
              </aside>
            )}

            {/* ======================================================== */}
            {/* CENTER CANVAS COLUMN                                     */}
            {/* ======================================================== */}
            <div className={`${reviewStyles.editorColumn} flex-1 flex flex-col overflow-hidden bg-[#F8F9FA]`}>
              {windowMode && (
                <header className={`${reviewStyles.editorTopbar} flex items-center justify-between border-b border-slate-900/[0.08] bg-white px-4 h-11 shrink-0 z-30 select-none gap-3`} aria-label="Editor toolbar">
                  {/* Left: Brand, workspace switcher, breadcrumbs & trailing canvas utilities */}
                  <div className="flex items-center gap-2 min-w-0 w-full">
                    <div className="flex items-center gap-1 flex-1 min-w-0 overflow-hidden">
                      <Link
                        href="/workspace"
                        aria-label="SlightNudge · Back to projects"
                        className="flex items-center gap-1.5 pr-1 text-[#1d1d1f] hover:opacity-80 transition-opacity shrink-0"
                      >
                        <Image src="/icon.svg" alt="" width={20} height={20} className="rounded-[5px] shrink-0" unoptimized />
                        <span className="text-[13px] font-semibold tracking-[-0.02em]">SlightNudge</span>
                      </Link>

                      <Link
                        href="/workspace"
                        title="Switch or import projects"
                        className="inline-flex items-center gap-1 h-7 px-2 rounded-[7px] border border-slate-900/[0.12] bg-white hover:bg-[#f5f5f7] text-[12px] font-medium tracking-[-0.012em] text-[#1d1d1f] transition-colors shrink-0"
                      >
                        <FolderGit2 size={12} className="text-[#6e6e73] shrink-0" />
                        <span>Projects</span>
                      </Link>

                      {breadcrumbHierarchy.length > 0 && (() => {
                        const activeLayer = breadcrumbHierarchy[breadcrumbHierarchy.length - 1]!;
                        const parentLayer = breadcrumbHierarchy.length > 1
                          ? breadcrumbHierarchy[breadcrumbHierarchy.length - 2]!
                          : null;
                        const activeLabel = getBreadcrumbLabel(activeLayer);
                        const parentLabel = parentLayer ? getBreadcrumbLabel(parentLayer) : '';
                        return (
                          <>
                            <span className="h-3.5 w-px bg-slate-900/10 mx-1 shrink-0" aria-hidden="true" />
                            {parentLayer && (
                              <>
                                <button
                                  type="button"
                                  onClick={(e) => { e.stopPropagation(); setSelectedLayer(parentLayer.key); }}
                                  title={`Select parent container <${parentLayer.tagName}>`}
                                  className="hidden 2xl:inline-block min-w-0 max-w-[115px] truncate text-[12px] font-medium tracking-[-0.012em] text-[#6e6e73] hover:text-[#1d1d1f] px-1.5 py-0.5 rounded-[5px] hover:bg-black/[0.04] transition-colors cursor-pointer"
                                >
                                  {parentLabel}
                                </button>
                                <ChevronRight size={11} className="hidden 2xl:block text-[#aeaeb2] stroke-[2] shrink-0" />
                              </>
                            )}
                            <span
                              title={`${activeLabel} <${activeLayer.tagName}>`}
                              className="inline-block min-w-0 max-w-[135px] truncate h-6 leading-6 px-2 rounded-[6px] bg-[#f2f2f7] text-[#1d1d1f] text-[12px] font-medium tracking-[-0.012em] shrink"
                            >
                              {activeLabel}
                            </span>
                          </>
                        );
                      })()}

                      {selectedLayer && activeElement.filePath && (
                        <span
                          title={`${activeElement.filePath}:${activeElement.line}`}
                          className="hidden 2xl:inline-block min-w-0 max-w-[125px] truncate text-[#86868b] font-mono text-[11px] pl-2 ml-1 border-l border-slate-900/10 shrink"
                        >
                          {activeElement.filePath.split(/[\\/]/).pop()}:{activeElement.line}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {usesDrafts && !browseMode && (activeCapabilities.move.anchorVisible || freeMove) && (
                        <button type="button" className={reviewStyles.freeMoveToolbar} aria-label="Free Move" aria-pressed={freeMove}
                          title="Free Move · drag directly on the element or Move tab in any direction"
                          disabled={busy || isApplying || isInlineEditing || isResizing || moveArmed || reviewBlocking || Boolean(uncertainUndoId) || (!freeMove && !activeCapabilities.move.dragEnabled)}
                          onPointerDown={event => {
                            freeMoveTap.current = event.pointerType === 'touch' && event.isPrimary
                              ? { id: event.pointerId, x: event.clientX, y: event.clientY, activated: false } : null;
                          }}
                          onPointerCancel={event => {
                            if (freeMoveTap.current?.id === event.pointerId) freeMoveTap.current = null;
                          }}
                          onPointerUp={event => {
                            const tap = freeMoveTap.current;
                            if (tap?.id !== event.pointerId || Math.hypot(event.clientX - tap.x, event.clientY - tap.y) > 8) return;
                            if (!event.currentTarget.contains(document.elementFromPoint(event.clientX, event.clientY))) return;
                            // Touch browsers can suppress a click immediately after a canvas drag.
                            tap.activated = true;
                            event.currentTarget.click();
                          }}
                          onClick={event => {
                            if (event.detail > 0 && freeMoveTap.current?.activated) return;
                            setMoveOpen(false);
                            setFreeMove(value => !value);
                          }}>
                          <Move size={13} aria-hidden="true" />
                          <span className="hidden sm:inline">Free Move</span>
                        </button>
                      )}

                      <div className="relative inline-flex items-center h-7 px-2 rounded-[7px] bg-white hover:bg-[#f5f5f7] border border-slate-900/[0.12] focus-within:ring-2 focus-within:ring-slate-900/15 text-[12px] font-medium tracking-[-0.012em] text-[#1d1d1f] transition-colors cursor-pointer group">
                        <span className="flex items-center gap-1.5 pointer-events-none">
                          <span className="tabular-nums font-medium text-[#1d1d1f]">
                            {typeof visibleCanvasZoom === 'number' ? `${Math.round(visibleCanvasZoom * 100)}%`
                              : visibleCanvasZoom === 'fit' ? 'Fit width' : 'Fit page'}
                          </span>
                          <ChevronDown size={11} className="text-[#8e8e93] stroke-[2] group-hover:text-[#1d1d1f] transition-colors" />
                        </span>
                        <select
                          aria-label="Canvas zoom"
                          value={visibleCanvasZoom}
                          disabled={busy || isApplying || isInlineEditing || isResizing || moveArmed || Boolean(liveMove)}
                          onChange={event => {
                            const value = event.target.value;
                            if (value === 'full') {
                              setCanvasZoom(1);
                              changeView('full');
                            } else if (value === 'fit') {
                              setCanvasZoom('fit');
                              if (sourceWindowMode) changeView('fit');
                              else setCanvasReset(previous => previous + 1);
                            } else if (value === 'fit-page') {
                              setCanvasZoom('fit-page');
                            } else setCanvasZoom(Number(value));
                          }}
                          className="absolute inset-0 opacity-0 cursor-pointer w-full h-full text-[12px]"
                        >
                          {(unified || !sourceWindowMode) && <option value="fit">Fit width</option>}
                          {!sourceWindowMode && <option value="fit-page">Fit page</option>}
                          {unified && !sourceWindowMode && <option value="full">Full view</option>}
                          {windowZoomPresets.map(v => (
                            <option key={v} value={v}>{Math.round(v * 100)}%</option>
                          ))}
                          {typeof visibleCanvasZoom === 'number' && !windowZoomPresets.includes(visibleCanvasZoom) && (
                            <option value={visibleCanvasZoom}>{Math.round(visibleCanvasZoom * 100)}%</option>
                          )}
                        </select>
                      </div>
                      <button
                        type="button"
                        aria-label="Refresh preview"
                        title="Refresh preview (preserves in-memory drafts)"
                        disabled={busy || isApplying || isResizing || moveArmed || Boolean(liveMove) || Boolean(uncertainApplyId) || Boolean(uncertainUndoId)}
                        onClick={() => sourceCanvas.current?.refresh?.()}
                        className="inline-flex items-center justify-center w-7 h-7 rounded-[7px] bg-white hover:bg-[#f5f5f7] border border-slate-900/[0.12] text-[#3a3a3c] hover:text-[#1d1d1f] transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-default shrink-0"
                      >
                        <RotateCw size={13} aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  {/* Center: True centered mode switcher */}
                  {(() => {
                    const enterBrowseMode = () => {
                      if (inlineSessionRef.current) {
                        showToast('Finish editing text first.');
                        return;
                      }
                      if (reviewRef.current) {
                        setSelectedLayer(null);
                        return;
                      }
                      setSelectedLayerState(null);
                      setBrowseMode(true);
                    };
                    const toggleMode = () => {
                      if (browseMode) setBrowseMode(false);
                      else enterBrowseMode();
                    };
                    return (
                      <div role="group" aria-label="Page interaction" className={reviewStyles.modeToggleGroup}>
                        <button
                          type="button"
                          aria-pressed={!browseMode}
                          data-active={!browseMode}
                          onClick={() => setBrowseMode(false)}
                          className={reviewStyles.modeToggleLabel}
                        >
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={browseMode}
                          aria-label="Toggle between Edit and Browse"
                          disabled={!browseMode && (busy || isApplying)}
                          onClick={toggleMode}
                          className={reviewStyles.modeSliderTrack}
                        >
                          <span className={reviewStyles.modeSliderThumb} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-pressed={!pendingEdit ? browseMode : undefined}
                          data-active={browseMode}
                          title={pendingEdit ? 'Hide selection controls and keep your draft' : undefined}
                          disabled={busy || isApplying}
                          onClick={enterBrowseMode}
                          className={reviewStyles.modeToggleLabel}
                        >
                          <span>{pendingEdit ? 'Preview draft' : 'Browse'}</span>
                        </button>
                      </div>
                    );
                  })()}

                  {/* Right: History controls + Draft save/discard */}
                  <div className="flex items-center gap-1.5 shrink-0 justify-self-end">
                    {renderHistoryControls()}
                    {renderDraftControls()}
                  </div>
                </header>
              )}

              {usesDrafts && <EditorDraftStatus status={draftStatus} />}

              {/* Canvas Main Scroll Area */}
              <main
                data-editor-canvas data-free-canvas={!sourceWindowMode || undefined}
                onClick={() => setSelectedLayer(null)}
                className="flex-1 overflow-auto bg-[#F8F9FA] relative flex flex-col justify-between p-6 md:p-12 items-center"
              >
                {selectedLayer && !browseMode && inspectorActive && !liveMove && !isResizing && !isDraggingMove && renderHUDBar()}
                {selectedLayers.length > 1 && !browseMode && inspectorActive && !liveMove && !isResizing && !isDraggingMove && !directDragRef.current && (
                  <div
                    role="toolbar"
                    aria-label="Multi-selection batch controls"
                    data-sn-multi-toolbar="true"
                    onClick={e => e.stopPropagation()}
                    className="fixed top-14 left-1/2 -translate-x-1/2 z-[95] h-9 px-2 rounded-xl bg-white/[0.98] border border-slate-200/90 shadow-lg flex items-center gap-1.5 text-xs text-slate-700"
                  >
                    <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 font-semibold text-[11px]">
                      {selectedLayers.length} selected
                    </span>
                    <span className="h-4 w-px bg-slate-200" aria-hidden="true" />
                    <button
                      type="button"
                      onClick={() => { setRightDockVisible(true); setRightDockTool('colors'); }}
                      className="px-2 py-1 rounded-md hover:bg-slate-100 font-medium text-slate-700 transition cursor-pointer"
                    >
                      Colors
                    </button>
                    <button
                      type="button"
                      disabled={busy || isApplying || reviewBlocking}
                      onClick={() => void handlePasteStyles()}
                      className="px-2 py-1 rounded-md hover:bg-slate-100 font-medium text-slate-700 transition cursor-pointer flex items-center gap-1 disabled:opacity-40"
                    >
                      <ClipboardPaste size={13} className="text-slate-500" />
                      <span>Paste styles</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedLayer(null)}
                      className="p-1 rounded-md hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition cursor-pointer"
                      aria-label="Deselect all"
                      title="Deselect (Esc)"
                    >
                      <X size={13} />
                    </button>
                  </div>
                )}
                {(draftUnavailable || sourceConflict) && (
                  <div
                    role="alert"
                    aria-label={draftUnavailable ? 'Draft unavailable' : 'Source conflict'}
                    onClick={event => event.stopPropagation()}
                    className="fixed top-14 left-1/2 -translate-x-1/2 z-[96] w-max max-w-[calc(100%-1rem)] sm:max-w-xl px-3.5 py-2 rounded-xl bg-amber-50/[0.98] border border-amber-300/80 shadow-lg flex items-center gap-3 text-[12px] text-amber-950"
                  >
                    <CircleAlert size={15} className="text-amber-600 shrink-0" />
                    <span className="leading-snug">{draftUnavailable ? missingDraftMessage : sourceConflict}</span>
                    <button
                      type="button"
                      disabled={isApplying}
                      onClick={() => void discardPendingEdit(true)}
                      className="shrink-0 h-7 px-2.5 rounded-lg bg-amber-900 hover:bg-amber-950 text-white font-medium text-[11.5px] transition-colors cursor-pointer disabled:opacity-50"
                    >
                      Discard draft &amp; reload
                    </button>
                    {!draftUnavailable && <button
                      type="button"
                      onClick={() => setSourceConflict(null)}
                      aria-label="Dismiss source conflict notice"
                      className="shrink-0 p-1 rounded-md text-amber-700 hover:bg-amber-200/60 transition-colors cursor-pointer"
                    >
                      <X size={13} />
                    </button>}
                  </div>
                )}
                {destinationMode && <div className={reviewStyles.destinationBanner} role="status" aria-label="Choose move destination" onClick={event => event.stopPropagation()}><span>Choose a container · Insert at end</span><button type="button" onClick={cancelDestination}>Cancel <kbd>Esc</kbd></button></div>}
                <EditorSurface mode={mode} view={unified ? view : undefined} width={responsiveWidth ?? 1200} responsiveWidth={responsiveWidth} zoom={canvasZoom} reset={canvasReset} pan={canvasPan} disabled={busy || isApplying || isInlineEditing || isResizing || moveArmed || Boolean(liveMove)} onZoom={setCanvasZoom} onRenderedScale={setCanvasScale} onViewportHeight={setCanvasViewportHeight}>
                  <EditorSectionBoundary name="Canvas">
                    <SourceProjectCanvas ref={sourceCanvas} repositoryId={repositoryId} localPageId={selectedPage.id} width={artboardWidth} windowMode={sourceWindowMode} canvasViewportHeight={unified ? canvasViewportHeight : undefined} continuousDraft={Boolean(repositoryId)} browseMode={browseMode} destinationMode={destinationMode} onViteProject={setViteSourceProject}
                      draftRestore={restoringPreview ? {
                        label: recoveryBooting ? 'Checking your saved draft…' : draftReplayFailed ? 'The draft could not be restored.' : 'Restoring draft…',
                        retry: draftReplayFailed && sourceReady ? () => void replaySourceDraft(reviewRef.current) : undefined,
                      } : undefined}
                      onViewport={(width, fontSize) => { setActualViewportWidth(width); if (fontSize) setInitialMediaFontSize(fontSize); }}
                      onDestination={selection => { const key = destinationSource.current; if (!key) return; cancelDestination(); void triggerBackendPreview('reparent', { destination: { path: selection.path, line: selection.line, column: selection.column, tagName: selection.tagName, elementId: selection.elementId, revision: selection.revision } }, key); }}
                      blocked={busy || isApplying || recoveryChecking || reviewBlocking || Boolean(uncertainUndoId)}
                      onNotice={showToast} onSelect={receiveSourceSelection} onLayers={receiveSourceLayers} onGeometry={receiveSourceGeometry}
                      onContextMenu={(sel, pos) => {
                        if (operationRef.current || blocksReview() || undoRecoveryRef.current || directDragRef.current || isInlineEditing) return;
                        const key = sel ? sourceKey(sel) : selectedLayer;
                        if (sel && key) {
                          sourceSelections.current[key] = sel;
                          setElements(prev => ({ ...prev, [key]: elementFromSource(sel) }));
                          if (!selectedLayersRef.current.includes(key)) {
                            setSelectedLayers([key]);
                            setSelectedLayerState(key);
                            sourceSelection.current = sel;
                          }
                        }
                        setContextMenu(key ? { x: pos.x, y: pos.y, key } : null);
                      }}
                      secondarySelections={selectedLayers.filter(k => k !== selectedLayer).map(k => sourceSelections.current[k]).filter((s): s is SourceSelection => Boolean(s))}
                      onReady={documentId => {
                        const sameLiveDoc = Boolean(documentId && syncedBridgeStateRef.current?.documentId === documentId);
                        currentBridgeDocRef.current = documentId;
                        resizeDocumentRef.current++;
                        setResizeAdmissions(previous => previous.size ? new Map() : previous);
                        if (!sameLiveDoc) {
                          warmedLayoutFilesRef.current.clear();
                          if (repositoryId) {
                            inspectionCache.clear();
                            setRefusedDefinitionKey(undefined);
                            textInspectionCache.current = {};
                            setSourceInspection(null);
                            setInspectionEpoch(value => value + 1);
                          }
                        }
                        sourceReadyRef.current = true;
                        setSourceReady(true);
                        const hasActiveDraft = Object.keys(draftHeads(reviewRef.current)).length > 0;
                        const alreadySynced = sameLiveDoc && syncedBridgeStateRef.current?.draftSignature === getDraftSignature(reviewRef.current);
                        needsDraftReplay.current = hasActiveDraft && !alreadySynced;
                        if (hasActiveDraft && !alreadySynced && !draftUnavailable && !operationRef.current && !recoveryBooting && !recoveryChecking && !isApplying) void replaySourceDraft(reviewRef.current);
                      }}
                      onDisconnect={() => {
                        previewHitAreas.current = null;
                        setDesktopControls(null);
                        sourceReadyRef.current = false;
                        setSourceReady(false);
                        cancelActiveDragRef.current?.();
                        const editing = inlineSessionRef.current;
                        if (editing) {
                          const wording = draftTextRef.current;
                          if (wording !== inlineOriginalTextRef.current) storeUnstagedText({ ...unstagedTextRef.current, [editing]: wording });
                          cancelInlineText(editing, false);
                        }
                      }}
                      onClearSelection={() => {
                        if (!operationRef.current && !blocksReview()) {
                          if (inlineSessionRef.current) cancelInlineText(inlineSessionRef.current);
                          setInlineTextRange(null);
                          cancelDestination();
                          sourceSelection.current = null;
                          setSelectedLayerState(null);
                          setSelectedLayers([]);
                          setContextMenu(null);
                          if (guideVRef.current) guideVRef.current.style.display = 'none';
                          if (guideHRef.current) guideHRef.current.style.display = 'none';
                          if (dropIndicatorRef.current) dropIndicatorRef.current.style.display = 'none';
                          if (cursorTagRef.current) cursorTagRef.current.style.display = 'none';
                        }
                      }}
                      desktopGestures={desktopGestures} onDesktopGesture={receiveDesktopGesture}
                      onText={receiveSourceText} renderSelection={renderSourceSelection}
                    />
                  </EditorSectionBoundary>
                </EditorSurface>

                {/* Transparent event shield during active drag */}
                <div ref={eventShieldRef} className={reviewStyles.eventShield} style={{ display: 'none' }} onClick={e => e.stopPropagation()} />

                {/* Smart snapping guides */}
                <div ref={guideVRef} className={reviewStyles.smartGuideV} style={{ display: 'none' }} />
                <div ref={guideHRef} className={reviewStyles.smartGuideH} style={{ display: 'none' }} />

                {/* Framer-grade spatial drop insertion indicator */}
                <div ref={dropIndicatorRef} data-sn-reorder-indicator="true" className={reviewStyles.dropInsertionIndicator} style={{ display: 'none' }} />

                {/* Live W x H dimension tag next to cursor */}
                <div ref={cursorTagRef} data-sn-gesture-feedback className={reviewStyles.cursorTag} style={{ display: 'none' }} />

              </main>

              {/* Legacy fallback canvas footer: ONLY for non-windowMode legacy fallback */}
              {!windowMode && <div className={reviewStyles.canvasFooter} role="region" aria-label="Canvas controls">
                <button type="button" className={reviewStyles.panelToggle} aria-label={focusMode ? 'Restore sidebars' : 'Focus canvas'} aria-pressed={focusMode} title={focusMode ? 'Restore sidebars' : 'Focus canvas'} onClick={() => setFocusMode(value => !value)}><Columns2 size={15} /></button>
                {<div className={reviewStyles.canvasViewTools} role="group" aria-label="Canvas navigation">
                  <button type="button" aria-label="Select elements" title="Select elements" aria-pressed={!canvasPan} onClick={() => setCanvasPan(false)}><MousePointer2 size={16} /></button>
                  <button type="button" aria-label="Pan canvas" title="Pan canvas · drag to move the view" aria-pressed={canvasPan} disabled={busy || isApplying || isInlineEditing || isResizing || moveArmed || Boolean(liveMove)} onClick={() => setCanvasPan(value => !value)}><Hand size={16} /></button>
                  <select aria-label="Canvas zoom" value={canvasZoom} disabled={busy || isApplying || isInlineEditing || isResizing || moveArmed || Boolean(liveMove)} onChange={event => setCanvasZoom(event.target.value === 'fit-page' ? 'fit-page' : Number(event.target.value))}>
                    <option value="fit-page">Fit page</option>
                    {[.1, .25, .5, .75, 1, 1.5, 2].map(value => <option key={value} value={value}>{Math.round(value * 100)}%</option>)}
                    {typeof canvasZoom === 'number' && ![.1, .25, .5, .75, 1, 1.5, 2].includes(canvasZoom) && <option value={canvasZoom}>{Math.round(canvasZoom * 100)}%</option>}
                  </select>
                  <button type="button" aria-label="Fit page to canvas" title="Fit page to canvas" disabled={busy || isApplying || isInlineEditing || isResizing || moveArmed || Boolean(liveMove)} onClick={() => { setCanvasZoom('fit-page'); setCanvasReset(value => value + 1); }}><Scan size={15} /></button>
                  <button
                    type="button"
                    aria-label="Toggle lightweight outline drag"
                    title={outlineDrag ? "Outline-only drag active (wireframe preview for zero reflow)" : "Enable lightweight outline drag"}
                    aria-pressed={outlineDrag}
                    disabled={busy || isApplying || isInlineEditing || isResizing || moveArmed || Boolean(liveMove)}
                    onClick={() => setOutlineDrag(v => !v)}
                    className={`p-1.5 text-xs rounded border transition-colors ${outlineDrag ? 'bg-emerald-50 text-emerald-700 border-emerald-300 font-medium' : 'text-slate-600 border-transparent hover:bg-slate-100'}`}
                  >
                    <SquareDashed size={14} />
                  </button>
                </div>}
                {renderCanvasControls()}
                <button type="button" className={reviewStyles.panelToggle} aria-label={inspectorCollapsed || focusMode ? 'Show design panel' : 'Hide design panel'} aria-expanded={!inspectorCollapsed && !focusMode} title={inspectorCollapsed || focusMode ? 'Show design panel' : 'Hide design panel'} onClick={() => { if (focusMode) { setFocusMode(false); setInspectorCollapsed(false); } else setInspectorCollapsed(value => !value); }}><Pencil size={14} /></button>
                {(inspectorCollapsed || focusMode) && <div className={reviewStyles.collapsedActions}>{renderHistoryControls()}{renderDraftControls()}</div>}
              </div>}
            </div>

            {/* ======================================================== */}
            {/* RIGHT INSPECTOR / FLOATING LIGHT DOCK                    */}
            {/* ======================================================== */}
            {windowMode ? (
              <RightToolDock
                visible={rightDockVisible}
                selectedLayer={selectedLayer}
                activeElement={activeElement}
                computed={selectedLayer ? sourceSelections.current[selectedLayer]?.computed || {} : {}}
                draft={draft}
                usesDrafts={usesDrafts}
                busy={busy}
                isApplying={isApplying}
                reviewBlocking={reviewBlocking}
                destinationMode={destinationMode}
                viewportChanging={viewportChanging}
                activeVariant={activeVariant}
                activeBreakpoint={activeBreakpoint}
                capabilities={activeCapabilities}
                repositoryId={repositoryId}
                pendingEdit={pendingEdit}
                sourceSelections={sourceSelections.current}
                sourceLayers={sourceLayers}
                canvasControls={renderCanvasControls(false)}
                activeToolOverride={rightDockTool}
                onActiveToolChange={setRightDockTool}
                onUpdateStyle={updateStyle}
                onApplyTextPreset={applyStylePreset}
                onApplyStylePreset={applyStylePreset}
                onRequestSave={requestSave}
                onDiscardDraft={() => void discardPendingEdit()}
                onDeselect={() => setSelectedLayer(null)}
                onSetActiveVariant={setActiveVariant}
                onUndo={handleUndo}
                onRedo={() => navigateDraft(1)}
                onTriggerBackendPreview={triggerBackendPreview}
                multiSelectedCount={selectedLayers.length}
                needsStartAlignment={Boolean(admittedResize?.needsStartAlignment)}
                onAddClassToken={(tok) => handleClassTokenChange('add', tok)}
                onRemoveClassToken={(tok) => handleClassTokenChange('remove', tok)}
                overviewControls={selectedLayer ? (
                  <div className="space-y-2.5">
                    {activeCapabilities.ownership === 'shared-instance' && !awaitingSourceOwnership && <div className="space-y-2 text-xs">
                      <p>Resize and typography edits affect every use of this definition.</p>
                      <button type="button" className="rounded-md border px-2 py-1" disabled={busy || isApplying || reviewBlocking || destinationMode || isResizing} onClick={() => void openDefinitionStyles()}>Edit definition</button>
                    </div>}
                    {editingDefinitionStyles && <div className="space-y-2 text-xs">
                      <p>Editing the shared definition. Changes affect every use.</p>
                      <button type="button" className="rounded-md border px-2 py-1" onClick={() => { delete textInspectionCache.current[selectedLayer]; setDefinitionStyleKey(null); }}>Return to instance controls</button>
                    </div>}
                    {activeCapabilities.inspector.sections.componentProps.visible && (
                      <ComponentProps
                        key={`props:${selectedLayer}`}
                        drafts={draftIds(pendingEdit)}
                        source={{ filePath: activeElement.filePath, line: activeElement.line, column: activeElement.column, elementId: activeElement.id, instance: activeElement.instance, tagName: activeElement.tag, repositoryId }}
                        parentPreviewId={draftHeads(pendingEdit)[activeElement.filePath]?.id}
                        disabled={!activeCapabilities.inspector.sections.componentProps.enabled}
                        onChange={(property, value, owner) => triggerBackendPreview('component', { property, value, owner, ...(owner ? { definition: { filePath: activeElement.filePath, line: activeElement.line, column: activeElement.column, instance: activeElement.instance } } : {}) })}
                      />
                    )}
                    {activeCapabilities.inspector.sections.icon.visible && (
                      <IconControls
                        key={selectedLayer}
                        selectionKey={selectedLayer}
                        source={{ filePath: activeElement.filePath, line: activeElement.line, column: activeElement.column, elementId: activeElement.id, tagName: 'svg', repositoryId }}
                        parentPreviewId={draftHeads(pendingEdit)[activeElement.filePath]?.id}
                        instances={sourceLayers.find(layer => layer.key === selectedLayer)?.instances || 1}
                        scoped={Boolean(activeBreakpoint || activeVariant)}
                        disabled={!activeCapabilities.inspector.sections.icon.enabled}
                        onChange={(property, value) => triggerBackendPreview('icon', { property, value })}
                      />
                    )}
                    {activeCapabilities.inspector.sections.action.visible && (
                      <ActionControls
                        key={selectedLayer}
                        selectionKey={selectedLayer}
                        attributes={sourceSelections.current[selectedLayer]?.attributes}
                        source={{ filePath: activeElement.filePath, line: activeElement.line, column: activeElement.column, elementId: activeElement.id, tagName: activeElement.tag, repositoryId }}
                        parentPreviewId={draftHeads(pendingEdit)[activeElement.filePath]?.id}
                        instances={sourceLayers.find(layer => layer.key === selectedLayer)?.instances || 1}
                        scoped={Boolean(activeBreakpoint || activeVariant)}
                        disabled={!activeCapabilities.inspector.sections.action.enabled}
                        onChange={(property, value) => triggerBackendPreview('action', { property, value })}
                      />
                    )}
                    {activeCapabilities.inspector.sections.imageContent.visible && (
                      <>
                        <ImageContent
                          key={selectedLayer}
                          selectionKey={selectedLayer}
                          attributes={sourceSelections.current[selectedLayer]?.attributes}
                          repositoryId={repositoryId}
                          scoped={Boolean(activeBreakpoint || activeVariant)}
                          disabled={!activeCapabilities.inspector.sections.imageContent.enabled}
                          onChange={(property, value) => triggerBackendPreview('image', { property, value })}
                        />
                        <ImageFraming
                          classes={activeElement.classes}
                          computed={selectedLayer ? sourceSelections.current[selectedLayer]?.computed || {} : {}}
                          scope={activeBreakpoint || activeVariant}
                          disabled={!activeCapabilities.inspector.sections.imageFraming.enabled}
                          onChange={updateStyle}
                        />
                      </>
                    )}
                  </div>
                ) : undefined}
                layoutExtraControls={selectedLayer ? (
                  <div className="space-y-3 pt-3 border-t border-[#E7ECE9]">
                    {/* Position & Flow Movement (Push without Overlapping) */}
                    <div className="p-2.5 bg-[#F8FAF9] rounded-[10px] border border-[#E2E8E4] space-y-2.5">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-1.5">
                          <Move size={13} className="text-[#1B835A]" />
                          <span className="text-[11.5px] font-semibold text-[#1F2E25]">Position & Flow</span>
                        </div>
                        <span className="text-[10px] font-medium text-[#65766C] bg-white px-1.5 py-0.5 rounded border border-[#E2E8E4]">
                          {selectedLayer && sourceSelections.current[selectedLayer]?.computed?.position === 'absolute' ? 'Absolute' : 'In Flow (Margin)'}
                        </span>
                      </div>

                      {/* 4-Way Directional Movement Pad */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[10.5px] text-[#65766C]">
                          <span>Nudge flow position</span>
                          <span className="text-[9.5px] text-[#84948B]">Push without overlap</span>
                        </div>
                        <div className="grid grid-cols-3 gap-1 max-w-[120px] mx-auto">
                          <div />
                          <button
                            type="button"
                            aria-label="Push up"
                            title="Push up (ArrowUp) · Decreases top margin"
                            disabled={busy || isApplying}
                            onClick={() => nudgeTranslation('up', 4)}
                            className="h-7 rounded-md bg-white border border-[#D5DED8] hover:bg-[#F0F4F2] hover:border-[#1B835A] flex items-center justify-center text-[#2A3B31] transition shadow-2xs active:scale-95 disabled:opacity-40 cursor-pointer"
                          >
                            <ArrowUp size={13} strokeWidth={2} />
                          </button>
                          <div />
                          <button
                            type="button"
                            aria-label="Push left"
                            title="Push left (ArrowLeft) · Decreases left margin"
                            disabled={busy || isApplying}
                            onClick={() => nudgeTranslation('left', 4)}
                            className="h-7 rounded-md bg-white border border-[#D5DED8] hover:bg-[#F0F4F2] hover:border-[#1B835A] flex items-center justify-center text-[#2A3B31] transition shadow-2xs active:scale-95 disabled:opacity-40 cursor-pointer"
                          >
                            <ArrowLeft size={13} strokeWidth={2} />
                          </button>
                          <button
                            type="button"
                            aria-label="Push down"
                            title="Push down (ArrowDown) · Increases top margin (pushes rest of page)"
                            disabled={busy || isApplying}
                            onClick={() => nudgeTranslation('down', 4)}
                            className="h-7 rounded-md bg-white border border-[#D5DED8] hover:bg-[#F0F4F2] hover:border-[#1B835A] flex items-center justify-center text-[#2A3B31] transition shadow-2xs active:scale-95 disabled:opacity-40 cursor-pointer"
                          >
                            <ArrowDown size={13} strokeWidth={2} />
                          </button>
                          <button
                            type="button"
                            aria-label="Push right"
                            title="Push right (ArrowRight) · Increases left margin"
                            disabled={busy || isApplying}
                            onClick={() => nudgeTranslation('right', 4)}
                            className="h-7 rounded-md bg-white border border-[#D5DED8] hover:bg-[#F0F4F2] hover:border-[#1B835A] flex items-center justify-center text-[#2A3B31] transition shadow-2xs active:scale-95 disabled:opacity-40 cursor-pointer"
                          >
                            <ArrowRight size={13} strokeWidth={2} />
                          </button>
                        </div>
                      </div>

                      {/* Reorder in Flow */}
                      <div className="pt-2 border-t border-[#E8EEEA] space-y-1.5">
                        <span className="text-[10.5px] font-medium text-[#65766C] block">Flow Order</span>
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            aria-label="Move earlier in flow"
                            title="Move earlier among siblings"
                            disabled={busy || isApplying}
                            onClick={() => reorderSibling('earlier')}
                            className="h-7 rounded-md bg-white border border-[#D5DED8] hover:bg-[#F0F4F2] flex items-center justify-center space-x-1 text-[11px] font-medium text-[#2A3B31] transition shadow-2xs disabled:opacity-40 cursor-pointer"
                          >
                            <ArrowUp size={12} />
                            <span>Earlier</span>
                          </button>
                          <button
                            type="button"
                            aria-label="Move later in flow"
                            title="Move later among siblings"
                            disabled={busy || isApplying}
                            onClick={() => reorderSibling('later')}
                            className="h-7 rounded-md bg-white border border-[#D5DED8] hover:bg-[#F0F4F2] flex items-center justify-center space-x-1 text-[11px] font-medium text-[#2A3B31] transition shadow-2xs disabled:opacity-40 cursor-pointer"
                          >
                            <ArrowDown size={12} />
                            <span>Later</span>
                          </button>
                        </div>
                      </div>

                      {/* Structure Actions */}
                      <div className="pt-2 border-t border-[#E8EEEA] space-y-1.5">
                        <span className="text-[10.5px] font-medium text-[#65766C] block">Structure</span>
                        <div className="grid grid-cols-3 gap-1">
                          <button
                            type="button"
                            title="Duplicate element (Cmd+D)"
                            disabled={busy || isApplying}
                            onClick={() => void triggerBackendPreview('duplicate', {})}
                            className="h-7 rounded-md bg-white border border-[#D5DED8] hover:bg-[#F0F4F2] flex items-center justify-center space-x-1 text-[10.5px] font-medium text-[#2A3B31] transition shadow-2xs disabled:opacity-40 cursor-pointer"
                          >
                            <Copy size={11} />
                            <span>Copy</span>
                          </button>
                          <button
                            type="button"
                            title="Wrap in container (Cmd+G)"
                            disabled={busy || isApplying}
                            onClick={() => void triggerBackendPreview('wrap', { containerTag: 'div', containerClassName: 'flex flex-col' })}
                            className="h-7 rounded-md bg-white border border-[#D5DED8] hover:bg-[#F0F4F2] flex items-center justify-center space-x-1 text-[10.5px] font-medium text-[#2A3B31] transition shadow-2xs disabled:opacity-40 cursor-pointer"
                          >
                            <Layers2 size={11} />
                            <span>Wrap</span>
                          </button>
                          <button
                            type="button"
                            title="Delete element (Del)"
                            disabled={busy || isApplying}
                            onClick={() => void triggerBackendPreview('delete', {})}
                            className="h-7 rounded-md bg-white border border-[#D5DED8] hover:bg-rose-50 hover:border-rose-300 hover:text-rose-700 flex items-center justify-center space-x-1 text-[10.5px] font-medium text-[#2A3B31] transition shadow-2xs disabled:opacity-40 cursor-pointer"
                          >
                            <Trash2 size={11} />
                            <span>Del</span>
                          </button>
                        </div>
                      </div>
                    </div>

                    {!repositoryId && widthResizeEdge && (
                      <div className={reviewStyles.resizeBar}>
                        <button
                          type="button"
                          aria-label="Drag to resize width"
                          aria-pressed={isResizing}
                          aria-describedby="selection-width-hint"
                          aria-keyshortcuts="ArrowLeft ArrowRight Home End"
                          onKeyDown={resizeWithKeyboard}
                          disabled={busy || isApplying || reviewBlocking || Boolean(uncertainUndoId) || Boolean(liveMove) || moveArmed}
                          onPointerDown={event => startResize(widthResizeEdge, event)}
                        >
                          <ArrowUpDown size={12} style={{ transform: 'rotate(90deg)' }} />
                          <span>Resize</span>
                          <span className={reviewStyles.resizeValue}>{liveWidth || elementDimensions[selectedLayer]?.w || 0}px</span>
                        </button>
                      </div>
                    )}
                    <ConstraintControls
                      classes={activeElement.classes}
                      computed={selectedLayer ? sourceSelections.current[selectedLayer]?.computed || {} : {}}
                      scope={activeBreakpoint || activeVariant}
                      capabilities={activeCapabilities}
                      disabled={busy || isApplying || reviewBlocking || destinationMode || viewportChanging}
                      onChange={updateStyle}
                    />
                  </div>
                ) : undefined}
              />
            ) : (
              <aside data-editor-panel="inspector" style={windowMode ? undefined : { width: inspectorWidth }} className="w-[288px] bg-white border-l border-[#E5E7EB] flex flex-col shrink-0 z-20 overflow-hidden shadow-xs">
                {!windowMode && <div role="separator" aria-label="Resize design panel" aria-orientation="vertical" aria-valuemin={272} aria-valuemax={360} aria-valuenow={inspectorWidth} tabIndex={0} className={reviewStyles.inspectorDivider}
                  onPointerDown={event => { if (event.button !== 0) return; event.preventDefault(); inspectorResize.current = { x: event.clientX, width: inspectorWidth }; event.currentTarget.setPointerCapture(event.pointerId); }}
                  onPointerMove={event => resizeInspector(event.clientX)} onPointerUp={event => { if (!inspectorResize.current) return; resizeInspector(event.clientX); inspectorResize.current = null; event.currentTarget.releasePointerCapture(event.pointerId); }} onPointerCancel={() => { inspectorResize.current = null; }} onLostPointerCapture={() => { inspectorResize.current = null; }}
                  onDoubleClick={() => setInspectorWidth(288)} onKeyDown={event => { if (['ArrowLeft', 'ArrowRight', 'Home'].includes(event.key)) { event.preventDefault(); event.stopPropagation(); setInspectorWidth(value => event.key === 'Home' ? 288 : Math.max(272, Math.min(360, value + (event.key === 'ArrowLeft' ? 8 : -8)))); } }} />}
                {/* Visual Editor Header */}
                <div className="h-12 px-3.5 border-b border-[#E5E7EB] flex items-center justify-between shrink-0 bg-white">
                  <div className="flex items-center space-x-2">
                    <div className="w-5 h-5 rounded-md bg-[#EFF5F0] text-[#247253] border border-[#E1EBE4] flex items-center justify-center shrink-0">
                      <MousePointer2 size={12} className="text-[#247253]" />
                    </div>
                    <div>
                      <span className="font-semibold text-xs text-[#26342C] block leading-tight">Visual editor</span>
                    </div>
                    {selectedLayer && (
                      <span className="text-[10px] font-mono text-slate-400 bg-slate-50 px-1.5 py-0.5 rounded border border-slate-200/60 truncate max-w-[85px]">
                        &lt;{activeElement.tag.split('.')[0]}&gt;
                      </span>
                    )}
                  </div>
                  {!windowMode && <button type="button" aria-label="Hide design panel" title="Hide design panel" onClick={() => setInspectorCollapsed(true)} className={reviewStyles.panelToggle}><ChevronRight size={14} /></button>}
                  {windowMode && <button type="button" aria-label="Close design panel" onClick={() => setWindowPanel(null)} className={reviewStyles.windowLaunch}><X size={14} /></button>}
                </div>

                {/* Inspector Content */}
                {!restoredOperation && renderGroupProgress()}
                {usesDrafts && draft && <div className={reviewStyles.draftSummary}>
                  <button type="button" aria-label={reviewOpen ? 'Hide changes' : 'Review changes'} onClick={() => { if (!selectedLayer && pendingEdit) setSelectedLayerState(pendingEdit.layerKey); setReviewOpen(value => !value); }} aria-expanded={reviewOpen}>{reviewOpen ? 'Hide changes' : 'Review changes'}<span>{draft.cursor}</span></button>
                  <button type="button" onClick={() => void discardPendingEdit()} disabled={busy || isApplying || (Boolean(uncertainApplyId) && !sourceConflict)}>Discard draft</button>
                  {reviewOpen && Object.keys(draftHeads(pendingEdit)).length > 1 && <ul aria-label="Change-set files" className={reviewStyles.changeSetFiles}>{Object.values(draftHeads(pendingEdit)).map(head => <li key={head.id}><Code2 size={12} /><span title={editPath(head)}>{editPath(head)}</span></li>)}</ul>}
                  {reviewOpen && <ol aria-label="Draft change history">{draft.frames.slice(1, draft.cursor + 1).map((frame, index) => <li key={index}>{frame.edit?.summary || 'Restored original value'}</li>)}</ol>}
                </div>}
                {!selectedLayer ? (
                  <div className={reviewStyles.emptyInspector}>
                    <MousePointer2 size={18} strokeWidth={1.5} />
                    <strong>Select an element to edit</strong>
                    <p>Click the page or choose a layer.</p>
                  </div>
                ) : (
                  /* SELECTED ELEMENT STATE (Clean SaaS Design Inspector) */
                  <div className="flex-1 flex flex-col overflow-hidden">
                    {selectedLayer && activeCapabilities.inspector.sections.componentProps.visible && <ComponentProps key={`props:${selectedLayer}`} drafts={draftIds(pendingEdit)} source={{ filePath: activeElement.filePath, line: activeElement.line, column: activeElement.column, elementId: activeElement.id, instance: activeElement.instance, tagName: activeElement.tag, repositoryId }} parentPreviewId={draftHeads(pendingEdit)[activeElement.filePath]?.id} disabled={!activeCapabilities.inspector.sections.componentProps.enabled} onChange={(property, value, owner) => triggerBackendPreview('component', { property, value, owner, ...(owner ? { definition: { filePath: activeElement.filePath, line: activeElement.line, column: activeElement.column, instance: activeElement.instance } } : {}) })} />}
                    {selectedLayer && activeCapabilities.inspector.sections.icon.visible && <IconControls key={selectedLayer} selectionKey={selectedLayer} source={{ filePath: activeElement.filePath, line: activeElement.line, column: activeElement.column, elementId: activeElement.id, tagName: 'svg', repositoryId }} parentPreviewId={draftHeads(pendingEdit)[activeElement.filePath]?.id} instances={sourceLayers.find(layer => layer.key === selectedLayer)?.instances || 1} scoped={Boolean(activeBreakpoint || activeVariant)} disabled={!activeCapabilities.inspector.sections.icon.enabled} onChange={(property, value) => triggerBackendPreview('icon', { property, value })} />}
                    {selectedLayer && activeCapabilities.inspector.sections.action.visible && <ActionControls key={selectedLayer} selectionKey={selectedLayer} attributes={sourceSelections.current[selectedLayer]?.attributes} source={{ filePath: activeElement.filePath, line: activeElement.line, column: activeElement.column, elementId: activeElement.id, tagName: activeElement.tag, repositoryId }} parentPreviewId={draftHeads(pendingEdit)[activeElement.filePath]?.id} instances={sourceLayers.find(layer => layer.key === selectedLayer)?.instances || 1} scoped={Boolean(activeBreakpoint || activeVariant)} disabled={!activeCapabilities.inspector.sections.action.enabled} onChange={(property, value) => triggerBackendPreview('action', { property, value })} />}
                    {selectedLayer && activeCapabilities.inspector.sections.imageContent.visible && <ImageContent key={selectedLayer} selectionKey={selectedLayer} attributes={sourceSelections.current[selectedLayer]?.attributes} repositoryId={repositoryId} scoped={Boolean(activeBreakpoint || activeVariant)} disabled={!activeCapabilities.inspector.sections.imageContent.enabled} onChange={(property, value) => triggerBackendPreview('image', { property, value })} />}
                    {activeCapabilities.inspector.sections.imageFraming.visible && <ImageFraming classes={activeElement.classes} computed={selectedLayer ? sourceSelections.current[selectedLayer]?.computed || {} : {}} scope={activeBreakpoint || activeVariant} disabled={!activeCapabilities.inspector.sections.imageFraming.enabled} onChange={updateStyle} />}
                    {/* One source review, alongside the selected element's controls. */}
                    {pendingEdit && (!usesDrafts || reviewOpen || uncertainApplyId) && (
                      <section className={reviewStyles.review} aria-label="Review source change" aria-busy={isApplying}>
                        <div className={reviewStyles.heading}>
                          <h2>{repositoryId ? 'Review change' : 'Draft changes'}</h2>
                          <span className={reviewStyles.status}>{uncertainApplyId === pendingEdit.id ? 'Save status unconfirmed' : 'Not saved to source'}</span>
                        </div>
                        <p className={reviewStyles.summary}>{pendingEdit.summary}</p>
                        <div className={reviewStyles.source}>
                          <Code2 size={12} strokeWidth={1.5} aria-hidden="true" />
                          <span title={`${pendingEdit.filePath}:${pendingEdit.line}`}>
                            {pendingEdit.filePath}:{pendingEdit.line}
                          </span>
                        </div>
                        <div className={reviewStyles.diff}>
                          <div className={reviewStyles.diffRow}>
                            <span>Before</span>
                            <pre aria-label="Before change">{pendingEdit.oldValue || 'Empty value'}</pre>
                          </div>
                          <div className={reviewStyles.diffRow}>
                            <span>After</span>
                            <pre aria-label="After change">{pendingEdit.newValue || 'Empty value'}</pre>
                          </div>
                        </div>
                        <div className={reviewStyles.actions}>
                          <button type="button" onMouseDown={event => event.preventDefault()} onClick={requestSave} disabled={isApplying || busy} className={reviewStyles.apply}>
                            <span>{isApplying ? (uncertainApplyId ? 'Checking…' : 'Saving…') : uncertainApplyId === pendingEdit.id ? 'Check save status' : repositoryId ? 'Apply to code' : 'Save changes'}</span>
                          </button>
                          <button type="button" onClick={() => void discardPendingEdit()} disabled={isApplying || (uncertainApplyId === pendingEdit.id && !sourceConflict)}>Discard</button>
                        </div>
                      </section>
                    )}

                    {/* Inspector tabs */}
                    <div className="flex border-b border-[#E5E7EB] px-3 shrink-0 bg-white sticky top-0 z-10">
                      <button
                        type="button"
                        aria-pressed={activeTab === 'design'} onClick={() => setActiveTab('design')}
                        className={`py-2 px-3 text-xs font-semibold relative transition cursor-pointer ${activeTab === 'design' ? 'text-[#2F342F]' : 'text-slate-500 hover:text-slate-900'
                          }`}
                      >
                        Design
                        {activeTab === 'design' && (
                          <span className="absolute bottom-0 left-2 right-2 h-[2px] bg-[#414A3E] rounded-full"></span>
                        )}
                      </button>
                      <button
                        type="button"
                        aria-pressed={activeTab === 'settings'} onClick={() => setActiveTab('settings')}
                        className={`py-2 px-3 text-xs font-medium relative transition cursor-pointer ${activeTab === 'settings' ? 'text-[#2F342F]' : 'text-slate-500 hover:text-slate-900'
                          }`}
                      >
                        Source
                        {activeTab === 'settings' && (
                          <span className="absolute bottom-0 left-2 right-2 h-[2px] bg-[#414A3E] rounded-full"></span>
                        )}
                      </button>
                    </div>

                    {/* Inspector Content */}
                    <div className={`${reviewStyles.inspectorControls} flex-1 overflow-y-auto`}>
                      {activeElement.instance && editingDefinitionStyles && <div className="border-b border-[#edf0ed] px-4 py-3 text-xs" role="note" aria-label="Definition style scope"><strong>Shared definition</strong><p className="mt-1 text-[#89938d]">Definition edits affect every use. Props above still change this instance.</p><button type="button" onClick={() => setDefinitionStyleKey(null)} className="mt-2 rounded border border-[#e6eae7] px-2 py-1">Return to instance controls</button></div>}
                      {activeCapabilities.ownership === 'shared-instance' && !awaitingSourceOwnership ? (<div className="space-y-3 px-4 py-4 text-xs leading-relaxed text-[#89938d]"><p>Props above change this instance. Layout and typography belong to the shared definition.</p><button type="button" disabled={busy || isApplying || reviewBlocking || destinationMode || moveArmed || isResizing} onClick={() => void openDefinitionStyles()} className="rounded-md border border-[#e6eae7] bg-white px-3 py-2 font-medium text-[#3c4b41] disabled:opacity-50">Edit shared definition</button><p>Definition edits affect every use and must pass the source safety checks.</p></div>) : activeTab === 'design' ? (
                        <div className="p-3.5 space-y-4 text-xs text-slate-700">

                          <div className={reviewStyles.states}>
                            <span className={reviewStyles.stateLabel}>State</span>
                            <div className={reviewStyles.segments} role="group" aria-label="Element state">
                              {[
                                { id: '', label: 'Default' },
                                { id: 'hover', label: 'Hover' },
                                { id: 'focus-visible', label: 'Focus' },
                                { id: 'active', label: 'Pressed' },
                                { id: 'dark', label: 'Dark' },
                              ].map((variant) => (
                                <button
                                  key={variant.id}
                                  type="button"
                                  disabled={Boolean(activeBreakpoint) && Boolean(variant.id)}
                                  title={variant.id ? 'Inspect state utilities. Edit them in source.' : undefined}
                                  onClick={() => {
                                    if (operationRef.current || blocksReview() || undoRecoveryRef.current) { showToast(undoRecoveryRef.current ? 'Check Undo status before making another change.' : reviewNotice); return; }
                                    setActiveVariant(variant.id);
                                  }}
                                  aria-pressed={activeVariant === variant.id}
                                >
                                  {variant.label}
                                </button>
                              ))}
                            </div>
                            {activeVariant && <p>State styles are read-only in the canvas. Edit them in source.</p>}
                          </div>

                          <AppearanceControls key={`${selectedLayer || activeElement.id || activeElement.filePath}:${activeBreakpoint || activeVariant}`} classes={activeElement.classes} computed={selectedLayer ? sourceSelections.current[selectedLayer]?.computed || {} : {}} scope={activeBreakpoint || activeVariant} disabled={busy || isApplying || reviewBlocking || destinationMode || viewportChanging} onChange={updateStyle} />
                          <ConstraintControls classes={activeElement.classes} computed={selectedLayer ? sourceSelections.current[selectedLayer]?.computed || {} : {}} scope={activeBreakpoint || activeVariant} capabilities={activeCapabilities} disabled={busy || isApplying || reviewBlocking || destinationMode || viewportChanging} onChange={updateStyle} />

                          <section className={reviewStyles.interactions} aria-label="Transitions">
                            <button type="button" className={reviewStyles.disclosure} aria-expanded={showInteractions} onClick={() => setShowInteractions(value => !value)}>
                              {showInteractions ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                              <span>Transitions</span>
                            </button>
                            {showInteractions && (
                              <div className={reviewStyles.controlRows}>
                                {interactionControls.map(control => (
                                  <label key={control.property}>
                                    <span>{control.label}</span>
                                    <select
                                      aria-label={control.label}
                                      value={interactionValue(activeElement.classes, control.property, editScope)}
                                      disabled={busy || reviewBlocking}
                                      onChange={e => updateStyle(control.property, e.target.value)}
                                    >
                                      <option value="" disabled>{activeVariant ? 'Inherit default' : 'Not set in source'}</option>
                                      {control.options.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                                    </select>
                                  </label>
                                ))}
                                <p>Your device’s reduced-motion preference is respected in this preview.</p>
                              </div>
                            )}
                          </section>

                          {/* ---------------------------------------------------- */}
                          {/* Section: Layout                                      */}
                          {/* ---------------------------------------------------- */}
                          <div className="space-y-2">
                            <button
                              type="button"
                              aria-expanded={openSections.layout} onClick={() => toggleSection('layout')}
                              className="w-full flex items-center justify-between text-left font-semibold text-xs text-slate-800 cursor-pointer select-none"
                            >
                              <span className="flex items-center space-x-1.5">
                                {openSections.layout ? (
                                  <ChevronDown size={13} className="text-slate-400 shrink-0" />
                                ) : (
                                  <ChevronRight size={13} className="text-slate-400 shrink-0" />
                                )}
                                <span>Layout</span>
                              </span>
                            </button>

                            {openSections.layout && (
                              <>
                                <StretchedRowHeightNotice
                                  visible={Boolean(admittedResize?.needsStartAlignment && activeCapabilities.inspector.controls.alignSelf.visible && activeCapabilities.inspector.controls.alignSelf.enabled && !scopeTokens(activeElement.classes).includes('self-start'))}
                                  disabled={busy || isApplying || reviewBlocking || destinationMode}
                                  onDecouple={() => updateStyle('alignSelf', 'self-start')}
                                />
                                <LayoutControls classes={activeElement.classes} computed={selectedLayer ? sourceSelections.current[selectedLayer]?.computed || {} : {}} disabled={busy || isApplying || reviewBlocking || destinationMode} scope={activeBreakpoint || activeVariant} capabilities={activeCapabilities} onChange={updateStyle} />
                              </>
                            )}
                          </div>

                          <hr className="border-[#F1F5F9]" />

                          {/* ---------------------------------------------------- */}
                          {/* Section: Size                                        */}
                          {/* ---------------------------------------------------- */}
                          <div className="space-y-2">
                            <button
                              type="button"
                              aria-expanded={openSections.size} onClick={() => toggleSection('size')}
                              className="w-full flex items-center justify-between text-left font-semibold text-xs text-slate-800 cursor-pointer select-none"
                            >
                              <span className="flex items-center space-x-1.5">
                                {openSections.size ? (
                                  <ChevronDown size={13} className="text-slate-400 shrink-0" />
                                ) : (
                                  <ChevronRight size={13} className="text-slate-400 shrink-0" />
                                )}
                                <span>Size</span>
                              </span>
                            </button>

                            {openSections.size && (
                              <div className="space-y-2.5 pt-0.5 text-xs">
                                {/* Width */}
                                <div className="flex items-center justify-between">
                                  <span className={reviewStyles.propertyLabel}>Width</span>
                                  <div className="relative w-36">
                                    <select
                                      aria-label="Width"
                                      disabled={busy || isApplying || reviewBlocking || destinationMode}
                                      value={activeElement.width}
                                      onChange={(e) => updateStyle('width', e.target.value)}
                                      className="w-full bg-white border border-[#E2E8F0] rounded-md px-2.5 py-1.5 text-xs text-slate-800 appearance-none focus:outline-none focus:border-[#059669] focus:ring-1 focus:ring-emerald-500/20"
                                    >
                                      <option value="" disabled>Inherited / custom</option>
                                      <option value="w-auto">Auto</option>
                                      <option value="w-full">Full</option>
                                      <option value="w-1/2">1/2</option>
                                      <option value="w-fit">Fit</option>
                                    </select>
                                    <ChevronDown size={12} className="text-slate-400 absolute right-2.5 top-2.5 pointer-events-none" />
                                  </div>
                                </div>

                                {!repositoryId && selectedLayer && widthResizeEdge && <div className={reviewStyles.resizeBar}>
                                  <button type="button" aria-label="Drag to resize width" aria-pressed={isResizing}
                                    aria-describedby="selection-width-hint" aria-keyshortcuts="ArrowLeft ArrowRight Home End" onKeyDown={resizeWithKeyboard}
                                    disabled={busy || isApplying || reviewBlocking || Boolean(uncertainUndoId) || Boolean(liveMove) || moveArmed}
                                    onPointerDown={event => startResize(widthResizeEdge, event)}>
                                    <ArrowUpDown size={12} style={{ transform: 'rotate(90deg)' }} />
                                    <span>Resize</span><span className={reviewStyles.resizeValue}>{liveWidth || elementDimensions[selectedLayer]?.w || 0}px</span>
                                  </button>
                                </div>}
                              </div>
                            )}
                          </div>

                          <hr className="border-[#F1F5F9]" />

                          {/* ---------------------------------------------------- */}
                          {/* Section: Spacing (The Box Model Diagram)             */}
                          {/* ---------------------------------------------------- */}
                          <div className="space-y-2">
                            <button
                              type="button"
                              aria-expanded={openSections.spacing} onClick={() => toggleSection('spacing')}
                              className="w-full flex items-center justify-between text-left font-semibold text-xs text-slate-800 cursor-pointer select-none"
                            >
                              <span className="flex items-center space-x-1.5">
                                {openSections.spacing ? (
                                  <ChevronDown size={13} className="text-slate-400 shrink-0" />
                                ) : (
                                  <ChevronRight size={13} className="text-slate-400 shrink-0" />
                                )}
                                <span>Spacing</span>
                              </span>
                            </button>

                            {openSections.spacing && (
                              <div className={reviewStyles.controlRows}>
                                <label>
                                  <span>Padding</span>
                                  <select aria-label="Padding" disabled={busy || isApplying || reviewBlocking || destinationMode} value={scopeTokens(activeElement.classes).find(token => /^p-\d+$/.test(token)) || ''} onChange={e => updateStyle('padding', e.target.value)}>
                                    <option value="" disabled>Not set in source</option>
                                    {['p-0', 'p-1', 'p-2', 'p-3', 'p-4', 'p-6', 'p-8', 'p-10', 'p-12'].map(value => <option key={value} value={value}>{value.slice(2)} units</option>)}
                                  </select>
                                </label>
                                <p>Applies equally to all four sides.</p>
                              </div>
                            )}
                          </div>

                          <hr className="border-[#F1F5F9]" />

                          {/* ---------------------------------------------------- */}
                          {/* Section: Text                                        */}
                          {/* ---------------------------------------------------- */}
                          {activeCapabilities.inspector.sections.typography.visible && <div className="space-y-2">
                            <button
                              type="button"
                              aria-expanded={openSections.text} onClick={() => toggleSection('text')}
                              className="w-full flex items-center justify-between text-left font-semibold text-xs text-slate-800 cursor-pointer select-none"
                            >
                              <span className="flex items-center space-x-1.5">
                                {openSections.text ? (
                                  <ChevronDown size={13} className="text-slate-400 shrink-0" />
                                ) : (
                                  <ChevronRight size={13} className="text-slate-400 shrink-0" />
                                )}
                                <span>Text</span>
                              </span>
                            </button>

                            {openSections.text && (
                              <div className="space-y-2.5 pt-0.5 text-xs">
                                {/* Typeface */}
                                <div className="flex items-center justify-between">
                                  <span className={reviewStyles.propertyLabel}>Typeface</span>
                                  <div className="relative w-36">
                                    {(() => {
                                      const authoredFont = scopeTokens(activeElement.classes).find(token => isValidFontFamilyUtility(token)) || '';
                                      const inCatalog = TYPOGRAPHY_FONT_OPTIONS.some(o => o.utility === authoredFont);
                                      return (
                                        <select
                                          disabled={busy || isApplying || reviewBlocking || destinationMode}
                                          value={authoredFont}
                                          onChange={e => updateStyle('fontFamily', e.target.value)}
                                          className="w-full bg-white border border-[#E2E8F0] rounded-md px-2.5 py-1.5 text-xs text-slate-800 appearance-none focus:outline-none focus:border-[#059669] disabled:opacity-50"
                                        >
                                          <option value="" disabled>Inherited</option>
                                          {authoredFont && !inCatalog && (
                                            <option value={authoredFont} disabled>{formatFontFamilyLabel(authoredFont)}</option>
                                          )}
                                          {TYPOGRAPHY_FONT_OPTIONS.map(opt => (
                                            <option key={opt.id} value={opt.utility}>{opt.label}</option>
                                          ))}
                                        </select>
                                      );
                                    })()}
                                    <ChevronDown size={12} className="text-slate-400 absolute right-2.5 top-2.5 pointer-events-none" />
                                  </div>
                                </div>

                                {/* Weight - Protected: Needed by test/studio-restore.test.ts */}
                                <div className="flex items-center justify-between">
                                  <span className={reviewStyles.propertyLabel}>Weight</span>
                                  <div className="relative w-36">
                                    <select
                                      disabled={busy || isApplying || reviewBlocking || destinationMode}
                                      value={scopeTokens(activeElement.classes).find(token => /^font-(normal|medium|semibold|bold|extrabold)$/.test(token)) || ''}
                                      onChange={e => updateStyle('fontWeight', e.target.value)}
                                      className="w-full bg-white border border-[#E2E8F0] rounded-md px-2.5 py-1.5 text-xs text-slate-800 appearance-none focus:outline-none focus:border-[#059669] disabled:opacity-50"
                                    >
                                      <option value="" disabled>Inherited</option>
                                      <option value="font-normal">Regular</option>
                                      <option value="font-medium">Medium</option>
                                      <option value="font-semibold">Semibold</option>
                                      <option value="font-bold">Bold</option>
                                      <option value="font-extrabold">Extra bold</option>
                                    </select>
                                    <ChevronDown size={12} className="text-slate-400 absolute right-2.5 top-2.5 pointer-events-none" />
                                  </div>
                                </div>

                                {/* Size */}
                                <div className="flex items-center justify-between">
                                  <span className={reviewStyles.propertyLabel}>Size</span>
                                  <div className="relative w-36">
                                    {(() => {
                                      const authoredFontToken = scopeTokens(activeElement.classes).find(token => /^text-(?:xs|sm|base|lg|xl|[2-9]xl|\[\d+(?:\.\d+)?(?:px|rem|em)\])$/.test(token)) || '';
                                      const presetFontTokens = ['text-xs', 'text-sm', 'text-base', 'text-lg', 'text-xl', 'text-2xl', 'text-3xl', 'text-4xl', 'text-5xl', 'text-6xl', 'text-7xl', 'text-8xl', 'text-9xl'];
                                      const hasCustomFontToken = Boolean(authoredFontToken) && !presetFontTokens.includes(authoredFontToken);
                                      return (
                                        <select
                                          disabled={busy || isApplying || reviewBlocking || destinationMode}
                                          value={authoredFontToken}
                                          onChange={(e) => updateStyle('fontSize', e.target.value)}
                                          className="w-full bg-white border border-[#E2E8F0] rounded-md px-2.5 py-1.5 text-xs text-slate-800 appearance-none focus:outline-none focus:border-[#059669] disabled:opacity-50"
                                        >
                                          <option value="" disabled>Inherited</option>
                                          {hasCustomFontToken && <option value={authoredFontToken} disabled>{authoredFontToken.replace(/^text-\[|\]$/g, '')}</option>}
                                          <option value="text-xs">Extra small</option>
                                          <option value="text-sm">SM</option>
                                          <option value="text-base">Base</option>
                                          <option value="text-lg">LG</option>
                                          <option value="text-xl">XL</option>
                                          <option value="text-2xl">2XL</option>
                                          <option value="text-3xl">3XL</option>
                                          <option value="text-4xl">4XL</option>
                                          <option value="text-5xl">5XL</option>
                                          <option value="text-6xl">6XL</option>
                                          <option value="text-7xl">7XL</option>
                                          <option value="text-8xl">8XL</option>
                                          <option value="text-9xl">9XL</option>
                                        </select>
                                      );
                                    })()}
                                    <ChevronDown size={12} className="text-slate-400 absolute right-2.5 top-2.5 pointer-events-none" />
                                  </div>
                                </div>

                                {/* Alignment */}
                                <div className="flex items-center justify-between">
                                  <span className={reviewStyles.propertyLabel}>Align</span>
                                  <div className="flex items-center space-x-1 w-36 bg-slate-50 p-0.5 rounded-md border border-slate-200">
                                    {[
                                      { id: 'text-left', label: 'Left', icon: <AlignLeft size={12} /> },
                                      { id: 'text-center', label: 'Center', icon: <AlignCenter size={12} /> },
                                      { id: 'text-right', label: 'Right', icon: <AlignRight size={12} /> },
                                    ].map((al) => (
                                      <button
                                        key={al.id}
                                        type="button"
                                        disabled={busy || isApplying || reviewBlocking || destinationMode}
                                        onClick={() => updateStyle('textAlign', al.id)}
                                        className={`flex-1 py-1 flex items-center justify-center rounded text-xs transition cursor-pointer disabled:opacity-50 ${activeElement.classes.includes(al.id) || (al.id === 'text-left' && !activeElement.classes.includes('text-center') && !activeElement.classes.includes('text-right'))
                                          ? 'bg-white text-emerald-700 shadow-2xs font-semibold'
                                          : 'text-slate-400 hover:text-slate-700'
                                          }`}
                                        title={al.label}
                                      >
                                        {al.icon}
                                      </button>
                                    ))}
                                  </div>
                                </div>

                                {/* Color */}
                                {activeCapabilities.inspector.controls.textColor.visible && <div className="flex items-center justify-between">
                                  <span className={reviewStyles.propertyLabel}>Color</span>
                                  <select aria-label="Text color" disabled={!activeCapabilities.inspector.controls.textColor.enabled} value={scopeTokens(activeElement.classes).find(token => ['text-slate-900', 'text-slate-600', 'text-emerald-600', 'text-blue-600', 'text-rose-600', 'text-white', 'text-black'].includes(token)) || ''} onChange={e => updateStyle('textColor', e.target.value)} className="w-36 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs disabled:opacity-50">
                                    <option value="" disabled>Inherited / custom</option>
                                    <option value="text-slate-900">Charcoal</option><option value="text-slate-600">Gray</option>
                                    <option value="text-emerald-600">Green</option><option value="text-blue-600">Blue</option>
                                    <option value="text-rose-600">Rose</option><option value="text-white">White</option><option value="text-black">Black</option>
                                  </select>
                                </div>}

                                {/* Content */}
                                <div className="flex items-center justify-between">
                                  <span className={reviewStyles.propertyLabel}>Content</span>
                                  <input
                                    type="text"
                                    aria-label="Content"
                                    disabled={busy || isApplying || reviewBlocking || destinationMode || !activeCapabilities.toolbar.controls.editText.enabled}
                                    value={draftText}
                                    onFocus={() => { cancelledContentRef.current = false; }}
                                    onChange={(e) => setDraftText(e.target.value)}
                                    onBlur={() => { if (!cancelledContentRef.current && draftText !== activeElement.text && draftText.trim()) updateText(draftText); }}
                                    onKeyDown={(e) => {
                                      e.stopPropagation();
                                      if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); }
                                      if (e.key === 'Escape') { e.preventDefault(); cancelledContentRef.current = true; setDraftText(activeElement.text || ''); e.currentTarget.blur(); }
                                    }}
                                    placeholder="Edit text content..."
                                    className="w-36 bg-white border border-[#E2E8F0] rounded-md px-2.5 py-1.5 text-xs text-slate-800 focus:outline-none focus:border-[#059669] disabled:opacity-50"
                                  />
                                </div>
                              </div>
                            )}
                          </div>}

                          <hr className="border-[#F1F5F9]" />

                          {/* ---------------------------------------------------- */}
                          {/* Section: Background (Collapsible)                    */}
                          {/* ---------------------------------------------------- */}
                          <div>
                            <button
                              type="button"
                              aria-expanded={openSections.background} onClick={() => toggleSection('background')}
                              className="w-full flex items-center justify-between text-left font-semibold text-xs text-slate-800 cursor-pointer select-none"
                            >
                              <span className="flex items-center space-x-1.5">
                                {openSections.background ? (
                                  <ChevronDown size={13} className="text-slate-400 shrink-0" />
                                ) : (
                                  <ChevronRight size={13} className="text-slate-400 shrink-0" />
                                )}
                                <span>Background</span>
                              </span>
                            </button>
                            {openSections.background && (
                              <div className="pt-2 text-xs text-slate-500 space-y-2">
                                <div className="flex items-center justify-between">
                                  <span className="text-[11px]">Fill</span>
                                  <div className="relative w-36">
                                    <select
                                      aria-label="Fill color" value={activeElement.bgFill}
                                      onChange={(e) => updateStyle('backgroundColor', `bg-${e.target.value}`)}
                                      className="w-full bg-white border border-[#E2E8F0] rounded-md px-2.5 py-1.5 text-xs text-slate-800 appearance-none focus:outline-none focus:border-[#059669]"
                                    >
                                      {!['transparent', 'white', 'slate-50', 'slate-900', 'emerald-600', 'blue-600', 'rose-500'].includes(activeElement.bgFill) && <option value={activeElement.bgFill} disabled>Custom fill</option>}
                                      <option value="transparent">Transparent</option>
                                      <option value="white">White</option>
                                      <option value="slate-50">Slate 50</option>
                                      <option value="slate-900">Slate 900</option>
                                      <option value="emerald-600">Emerald 600</option>
                                      <option value="blue-600">Blue 600</option>
                                      <option value="rose-500">Rose 500</option>
                                    </select>
                                    <ChevronDown size={11} className="text-slate-400 absolute right-2.5 top-2.5 pointer-events-none" />
                                  </div>
                                </div>
                              </div>
                            )}
                          </div>

                          <hr className="border-[#F1F5F9]" />

                          {/* ---------------------------------------------------- */}
                          {/* Section: Borders (Collapsible)                       */}
                          {/* ---------------------------------------------------- */}
                          <div>
                            <button
                              type="button"
                              aria-expanded={openSections.borders} onClick={() => toggleSection('borders')}
                              className="w-full flex items-center justify-between text-left font-semibold text-xs text-slate-800 cursor-pointer select-none"
                            >
                              <span className="flex items-center space-x-1.5">
                                {openSections.borders ? (
                                  <ChevronDown size={13} className="text-slate-400 shrink-0" />
                                ) : (
                                  <ChevronRight size={13} className="text-slate-400 shrink-0" />
                                )}
                                <span>Borders</span>
                              </span>
                            </button>
                            {openSections.borders && (
                              <div className="pt-2 text-xs text-slate-500 space-y-2">
                                <div className="flex items-center justify-between">
                                  <span className="text-[11px]">Radius</span>
                                  <div className="relative w-36">
                                    <select
                                      aria-label="Corner radius" value={activeElement.borderRadius || '__computed'}
                                      onChange={(e) => updateStyle('borderRadius', e.target.value)}
                                      className="w-full bg-white border border-[#E2E8F0] rounded-md px-2.5 py-1.5 text-xs text-slate-800 appearance-none focus:outline-none focus:border-[#059669]"
                                    >
                                      {!activeElement.borderRadius && <option value="__computed" disabled>Custom · {activeElement.previewStyle?.borderRadius || 'inherited'}</option>}
                                      <option value="rounded-none">Square</option>
                                      <option value="rounded-sm">Small</option>
                                      <option value="rounded-md">Medium</option>
                                      <option value="rounded-lg">Large</option>
                                      <option value="rounded-xl">Extra Large</option>
                                      <option value="rounded-full">Pill</option>
                                    </select>
                                    <ChevronDown size={11} className="text-slate-400 absolute right-2.5 top-2.5 pointer-events-none" />
                                  </div>
                                </div>

                                <div className="flex items-center justify-between">
                                  <span className="text-[11px]">Width</span>
                                  <div className="relative w-36">
                                    <select
                                      value={activeElement.classes.match(/\bborder(-[0248])?\b/)?.[0] || 'border-0'}
                                      onChange={(e) => updateStyle('borderWidth', e.target.value)}
                                      className="w-full bg-white border border-[#E2E8F0] rounded-md px-2.5 py-1.5 text-xs text-slate-800 appearance-none focus:outline-none focus:border-[#059669]"
                                    >
                                      <option value="border-0">None (0px)</option>
                                      <option value="border">Thin (1px)</option>
                                      <option value="border-2">Medium (2px)</option>
                                      <option value="border-4">Thick (4px)</option>
                                    </select>
                                    <ChevronDown size={11} className="text-slate-400 absolute right-2.5 top-2.5 pointer-events-none" />
                                  </div>
                                </div>

                                <div className="flex items-center justify-between">
                                  <span className="text-[11px]">Color</span>
                                  <div className="relative w-36">
                                    <select
                                      value={activeElement.classes.match(/\bborder-(slate|emerald|blue|rose|transparent)-\d+\b|\bborder-(transparent|white|black)\b/)?.[0] || 'border-transparent'}
                                      onChange={(e) => updateStyle('borderColor', e.target.value)}
                                      className="w-full bg-white border border-[#E2E8F0] rounded-md px-2.5 py-1.5 text-xs text-slate-800 appearance-none focus:outline-none focus:border-[#059669]"
                                    >
                                      <option value="border-transparent">Transparent</option>
                                      <option value="border-slate-200">Slate 200</option>
                                      <option value="border-slate-900">Slate 900</option>
                                      <option value="border-emerald-500">Emerald 500</option>
                                    </select>
                                    <ChevronDown size={11} className="text-slate-400 absolute right-2.5 top-2.5 pointer-events-none" />
                                  </div>
                                </div>
                              </div>
                            )}
                          </div>

                        </div>
                      ) : (
                        /* SETTINGS TAB */
                        <div className="p-3.5 space-y-3.5 text-xs text-slate-700">
                          <div className="space-y-1">
                            <div className="text-[11.5px] font-semibold text-slate-900">Element & Workspace Metadata</div>
                            <div className="text-[10.5px] text-slate-500">Connected AST nudger and local source adapter.</div>
                          </div>

                          <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5 font-mono text-[10.5px]">
                            <div className="flex justify-between">
                              <span className="text-slate-500 font-sans">Tag / Name:</span>
                              <span className="text-slate-900 font-semibold">{activeElement.tag}</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-slate-500 font-sans">Element ID:</span>
                              <span className="text-slate-700 font-mono">{activeElement.id}</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-slate-500 font-sans">Source File:</span>
                              <span className="text-slate-900 truncate max-w-[130px]">{activeElement.filePath}</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-slate-500 font-sans">Target Line:</span>
                              <span className="text-emerald-700 font-bold">{activeElement.line}</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-slate-500 font-sans">AST Status:</span>
                              <span className="text-emerald-600 font-semibold">Checked before preview</span>
                            </div>
                          </div>

                          <div className="space-y-1.5 pt-1 text-[11px]">
                            <div className="font-semibold text-slate-800">Element Tailwind Classes</div>
                            <div className="p-2 rounded bg-slate-50 border border-slate-200 font-mono text-[10px] text-slate-600 break-all leading-relaxed">
                              {activeElement.classes}
                            </div>
                          </div>

                          <div className="pt-2">
                            <Link
                              href="/workspace"
                              className="w-full flex items-center justify-center space-x-1.5 py-1.5 px-3 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium transition shadow-2xs"
                            >
                              <span>Switch Repository / Project</span>
                              <ArrowUpRight size={12} />
                            </Link>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Footer: Deselect action */}
                    <div className="h-10 px-3.5 border-t border-[#F1F5F9] bg-white flex items-center justify-between text-xs text-slate-500 shrink-0">
                      <button
                        type="button"
                        onClick={() => setSelectedLayer(null)}
                        className="flex items-center space-x-1.5 text-slate-600 hover:text-slate-900 font-medium px-1.5 py-1 rounded hover:bg-slate-50 transition cursor-pointer"
                      >
                        <RotateCcw size={13} />
                        <span>Deselect</span>
                      </button>
                      <span className="text-[10px] text-slate-400 truncate max-w-[155px]" title="Edit freely. Save changes when ready.">
                        {repositoryId ? 'Review before saving' : 'Ctrl+S to save changes'}
                      </span>
                    </div>
                  </div>
                )}
                {!windowMode && <footer className={reviewStyles.inspectorFooter} aria-label="Save and history">
                  {renderHistoryControls()}{renderDraftControls()}
                </footer>}
              </aside>
            )}

          </div>
        </div>
      </div>
      {contextMenu && typeof document !== 'undefined' && createPortal((() => {
        const locked = busy || isApplying || reviewBlocking || Boolean(uncertainUndoId) || destinationMode || viewportChanging || (Boolean(activeBreakpoint) && scopeLoading);
        const ctxKey = contextMenu.key || selectedLayer;
        const ctxSel = ctxKey ? sourceSelections.current[ctxKey] : undefined;
        const ctxEl = ctxKey ? (latestElementsRef.current[ctxKey] || elements[ctxKey] || activeElement) : activeElement;
        const ctxCaps = capabilitiesFor(
          {
            tag: ctxEl.tag || 'div',
            layerKey: ctxKey || undefined,
            elementId: ctxEl.id || undefined,
            classes: ctxEl.classes || '',
            rect: ctxSel?.rect,
            computed: ctxSel?.computed || {},
            instance: ctxEl.instance,
          },
          { multiSelectedCount: selectedLayers.length, usesDrafts, repositoryId }
        );
        const ctxParentKey = ctxSel?.parentKey;
        const ctxSiblings = ctxParentKey
          ? sourceLayers.filter(l => l.parentKey === ctxParentKey && l.path === ctxEl.filePath && (l.computed.order || '0') === (ctxSel?.computed.order || '0'))
          : [];
        const ctxSiblingIndex = ctxKey ? ctxSiblings.findIndex(l => l.key === ctxKey) : -1;
        const canCtxArrange = usesDrafts && !ctxEl.instance && !activeVariant && !activeBreakpoint && ctxSiblingIndex >= 0 && ctxSiblings.length > 1;
        const isCropped = /\boverflow-(hidden|clip)\b/.test(ctxEl.classes || '');
        const left = typeof window !== 'undefined' ? Math.max(8, Math.min(contextMenu.x, window.innerWidth - 236)) : contextMenu.x;
        const top = typeof window !== 'undefined' ? Math.max(8, Math.min(contextMenu.y, window.innerHeight - 360)) : contextMenu.y;
        const itemCls = 'w-full px-2.5 py-1.5 rounded-lg text-left text-[12px] text-slate-700 hover:bg-slate-100/90 disabled:opacity-40 disabled:pointer-events-none flex items-center justify-between gap-3 transition-colors cursor-pointer';
        return (
          <div
            role="menu"
            aria-label="Canvas element actions"
            data-sn-context-menu="true"
            onPointerDown={e => e.stopPropagation()}
            onClick={e => e.stopPropagation()}
            onContextMenu={e => e.preventDefault()}
            style={{ position: 'fixed', left, top, zIndex: 130, width: 224 }}
            className="p-1.5 rounded-xl bg-white/[0.98] border border-slate-200/90 shadow-xl text-slate-800 select-none"
          >
            <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 flex items-center justify-between">
              <span>{selectedLayers.length > 1 ? `${selectedLayers.length} elements` : `<${(ctxEl.tag || 'element').toLowerCase()}>`}</span>
              {ctxEl.id ? <span className="font-mono lowercase text-slate-400 truncate max-w-[95px]">#{ctxEl.id}</span> : null}
            </div>
            {ctxCaps.isText && ctxKey && selectedLayers.length <= 1 && (
              <button type="button" role="menuitem" disabled={locked} className={itemCls} onClick={() => {
                setContextMenu(null);
                if (usesDrafts) beginInlineText(ctxKey);
              }}>
                <span className="flex items-center gap-2"><Pencil size={13} className="text-slate-500" /><span>Edit text</span></span>
              </button>
            )}
            <button type="button" role="menuitem" className={itemCls} onClick={() => { setContextMenu(null); handleCopyStyles(); }}>
              <span className="flex items-center gap-2"><Copy size={13} className="text-slate-500" /><span>Copy styles</span></span>
              <kbd className="text-[10px] text-slate-400 font-mono">Alt+Cmd+C</kbd>
            </button>
            <button type="button" role="menuitem" disabled={locked} className={itemCls} onClick={() => { setContextMenu(null); void handlePasteStyles(); }}>
              <span className="flex items-center gap-2"><ClipboardPaste size={13} className="text-slate-500" /><span>Paste styles</span></span>
              <kbd className="text-[10px] text-slate-400 font-mono">Alt+Cmd+V</kbd>
            </button>
            <div className="my-1 border-t border-slate-100" />
            <button type="button" role="menuitem" disabled={locked || selectedLayers.length > 1} className={itemCls} onClick={() => { setContextMenu(null); void triggerBackendPreview('duplicate', {}, ctxKey || undefined); }}>
              <span className="flex items-center gap-2"><Copy size={13} className="text-slate-500" /><span>Duplicate</span></span>
              <kbd className="text-[10px] text-slate-400 font-mono">Cmd+D</kbd>
            </button>
            <button type="button" role="menuitem" disabled={locked || selectedLayers.length > 1} className={itemCls} onClick={() => { setContextMenu(null); void triggerBackendPreview('wrap', { containerTag: 'div', containerClassName: 'flex flex-col' }, ctxKey || undefined); }}>
              <span className="flex items-center gap-2"><Layers2 size={13} className="text-slate-500" /><span>Wrap in container</span></span>
              <kbd className="text-[10px] text-slate-400 font-mono">Cmd+G</kbd>
            </button>
            {canCtxArrange && selectedLayers.length <= 1 && (
              <>
                <button type="button" role="menuitem" disabled={locked || ctxSiblingIndex === 0} className={itemCls} onClick={() => { setContextMenu(null); reorderSibling('earlier'); }}>
                  <span className="flex items-center gap-2"><ArrowUp size={13} className="text-slate-500" /><span>Move earlier</span></span>
                </button>
                <button type="button" role="menuitem" disabled={locked || ctxSiblingIndex === ctxSiblings.length - 1} className={itemCls} onClick={() => { setContextMenu(null); reorderSibling('later'); }}>
                  <span className="flex items-center gap-2"><ArrowDown size={13} className="text-slate-500" /><span>Move later</span></span>
                </button>
              </>
            )}
            <button type="button" role="menuitem" disabled={locked} className={itemCls} onClick={() => { setContextMenu(null); void updateStyle('overflow', isCropped ? 'overflow-visible' : 'overflow-hidden'); }}>
              <span className="flex items-center gap-2"><Crop size={13} className={isCropped ? 'text-emerald-600' : 'text-slate-500'} /><span>{isCropped ? 'Uncrop content' : 'Crop content'}</span></span>
            </button>
            <div className="my-1 border-t border-slate-100" />
            <button type="button" role="menuitem" disabled={locked || selectedLayers.length > 1} className={`${itemCls} text-rose-600 hover:bg-rose-50`} onClick={() => { setContextMenu(null); void triggerBackendPreview('delete', {}, ctxKey || undefined); }}>
              <span className="flex items-center gap-2"><Trash2 size={13} className="text-rose-500" /><span>Delete</span></span>
              <kbd className="text-[10px] text-rose-400 font-mono">Del</kbd>
            </button>
            <button type="button" role="menuitem" className={itemCls} onClick={() => { setContextMenu(null); setSelectedLayer(null); }}>
              <span className="flex items-center gap-2"><X size={13} className="text-slate-400" /><span>Deselect</span></span>
              <kbd className="text-[10px] text-slate-400 font-mono">Esc</kbd>
            </button>
          </div>
        );
      })(), document.body)}
    </>
  );
}
