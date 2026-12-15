/**
 * Pure capability model for SlightNudge editor overlays, handles, docks, toolbar, and inspector.
 * All UI visibility, enablement, archetype classification, and plain refusal reasons
 * flow strictly from `capabilitiesFor(elementInfo, context)`.
 */

import {
  selectionStyleFor,
  type SelectionVariant,
} from '@/components/slightnudge/selection-style';
import { isTextTag } from '@/components/slightnudge/text-size-scrubber';
import { TEXT_LEAF_TAGS } from '@/lib/slightnudge/source-canvas-contract';
import { classifyLayoutIntent } from './geometry/intent';
import { sharedResizeNotice } from './geometry/resize-measurement';
import { planResize, type MeasuredResize, type ResizeEdge, type ResizePlans } from './geometry/resize-plan';
import type { CssDisplay, CssPosition, LayoutIntent } from './geometry/types';

export type ElementArchetype =
  | 'text'
  | 'media'
  | 'full-width-section'
  | 'container'
  | 'multi-selection'
  | 'readonly';

export type ElementOwnership =
  | 'editable'
  | 'shared-instance'
  | 'component-definition'
  | 'multi-selection'
  | 'dynamic'
  | 'protected'
  | 'readonly';

export type StyleMode = 'tailwind' | 'stylesheet' | 'inline' | 'none';

export interface CapabilityControlStatus {
  visible: boolean;
  enabled: boolean;
  reason?: string;
}

export type DockToolId =
  | 'inspect'
  | 'layout'
  | 'spacing'
  | 'type'
  | 'colors'
  | 'borders'
  | 'effects'
  | 'states'
  | 'code'
  | 'drafts'
  | 'settings';

export type InspectorSectionId =
  | 'header'
  | 'size'
  | 'layout'
  | 'spacing'
  | 'typography'
  | 'fill'
  | 'border'
  | 'effects'
  | 'states'
  | 'source'
  | 'icon'
  | 'action'
  | 'imageContent'
  | 'imageFraming'
  | 'componentProps';

export type InspectorControlId =
  | 'editScope'
  | 'stateSelector'
  | 'themeSelector'
  | 'width'
  | 'height'
  | 'maxWidth'
  | 'maxHeight'
  | 'minWidth'
  | 'minHeight'
  | 'aspectRatioLock'
  | 'display'
  | 'flexDirection'
  | 'flexWrap'
  | 'alignItems'
  | 'justifyContent'
  | 'gap'
  | 'gridTemplateColumns'
  | 'alignSelf'
  | 'flexGrow'
  | 'flexShrink'
  | 'overflow'
  | 'padding'
  | 'paddingSides'
  | 'marginSides'
  | 'fontFamily'
  | 'fontSize'
  | 'fontWeight'
  | 'lineHeight'
  | 'letterSpacing'
  | 'textTransform'
  | 'fontStyle'
  | 'textDecoration'
  | 'alignment'
  | 'textColor'
  | 'backgroundColor'
  | 'backgroundImage'
  | 'borderWidth'
  | 'borderColor'
  | 'borderRadius'
  | 'boxShadow'
  | 'opacity'
  | 'blur'
  | 'transitionDuration'
  | 'transitionTimingFunction';

export interface CapabilityElementInfo {
  tag: string;
  layerKey?: string;
  elementId?: string;
  classes?: string;
  role?: string;
  rect?: { width: number; height: number; top?: number; left?: number };
  computed?: Record<string, string | undefined>;
  textContent?: string;
  textEditable?: boolean;
  textColorEditable?: boolean;
  hasInspectableButtonPart?: boolean;
  hasNonTextChildren?: boolean;
  hasMultipleBlockChildren?: boolean;
  childCount?: number;
  safeToEdit?: boolean;
  editability?: 'static' | 'dynamic' | 'protected' | 'readonly' | 'unsupported';
  refusalReason?: string;
  instance?: boolean | string;
  editingDefinitionStyles?: boolean;
  componentInstancesCount?: number;
  tailwindAvailable?: boolean | null;
  inlineStyleEditable?: boolean;
  cssModuleClass?: string;
  stylesheetEditable?: boolean;
  isIcon?: boolean;
  isText?: boolean;
  isMedia?: boolean;
  isSection?: boolean;
  projected?: boolean;
  layoutEditable?: boolean;
  resizeMeasurement?: MeasuredResize;
  attributes?: Record<string, string | null>;
  parentLayout?: {
    display?: string;
    flexDirection?: string;
    gridColumns?: number;
    position?: string;
    rect?: { width: number; height: number };
  };
  siblingCount?: number;
}

export interface CapabilityContext {
  zoom?: number;
  touchControls?: boolean;
  previewStaticLayout?: boolean;
  previewStaticResize?: boolean;
  sourceOwnershipPending?: boolean;
  viewportWidth?: number | null;
  activeBreakpoint?: string;
  activeVariant?: string;
  theme?: 'light' | 'dark';
  usesDrafts?: boolean;
  repositoryId?: string;
  inlineEditing?: boolean;
  draggingMove?: boolean;
  freeMove?: boolean;
  resizing?: boolean;
  multiSelectedCount?: number;
  busy?: boolean;
  locked?: boolean;
  lockedReason?: string;
  reviewBlocking?: boolean;
  destinationMode?: boolean;
  viewportChanging?: boolean;
  scopeLoading?: boolean;
  aspectLockOverride?: boolean;
  currentVariant?: SelectionVariant;
  requireResizeMeasurement?: boolean;
  parentDisplay?: string;
  supportedResponsiveScopes?: Array<{ name: string; minWidth: number }>;
}

export interface ScopeOptionCapability {
  value: string;
  label: string;
  enabled: boolean;
  reason?: string;
  mapsToBreakpoint?: string;
}

export interface ElementCapabilities {
  archetype: ElementArchetype;
  ownership: ElementOwnership;
  styleMode: StyleMode;
  isText: boolean;
  isMedia: boolean;
  isSection: boolean;
  isIcon: boolean;
  isActionElement: boolean;
  isImage: boolean;
  isFlexContainer: boolean;
  isGridContainer: boolean;
  isFlexOrGridContainer: boolean;
  isFlexItem: boolean;
  isFlexOrGridItem: boolean;
  hasVisibleBackgroundOrBorder: boolean;

  selection: {
    selectable: boolean;
    reason?: string;
    variant: SelectionVariant;
    useOutlineChrome: boolean;
  };

  handles: {
    visible: ResizeEdge[];
    plans: ResizePlans;
    compact: boolean;
    enabled: boolean;
    reason?: string;
    aspectRatioLocked: boolean;
    aspectRatioEditable: boolean;
    radiusGrip: CapabilityControlStatus & { placement: 'canvas' | 'toolbar' };
    textSizeScrubber: CapabilityControlStatus;
  };

  layoutIntent: LayoutIntent | null;

  move: {
    anchorVisible: boolean;
    dragEnabled: boolean;
    dragReason?: string;
    reorderEarlier: CapabilityControlStatus;
    reorderLater: CapabilityControlStatus;
    reparentMoveTo: CapabilityControlStatus;
    duplicate: CapabilityControlStatus;
    wrap: CapabilityControlStatus;
    remove: CapabilityControlStatus;
  };

  toolbar: {
    visible: boolean;
    instanceOnlyBanner: boolean;
    controls: {
      editText: CapabilityControlStatus;
      moveGrip: CapabilityControlStatus;
      fontFamily: CapabilityControlStatus;
      fontSize: CapabilityControlStatus;
      alignment: CapabilityControlStatus;
      fontWeight: CapabilityControlStatus;
      fontStyle: CapabilityControlStatus;
      textDecoration: CapabilityControlStatus;
      overflowWrap: CapabilityControlStatus;
      textColor: CapabilityControlStatus;
      backgroundColor: CapabilityControlStatus;
      borderRadius: CapabilityControlStatus;
      padding: CapabilityControlStatus;
      gap: CapabilityControlStatus;
      moveTo: CapabilityControlStatus;
      duplicate: CapabilityControlStatus;
      wrap: CapabilityControlStatus;
      delete: CapabilityControlStatus;
      editDefinitionStyles: CapabilityControlStatus;
    };
  };

  inspector: {
    scopeOptions: ScopeOptionCapability[];
    stateOptions: Array<{
      value: '' | 'hover' | 'focus-visible' | 'active';
      label: string;
      enabled: boolean;
      reason?: string;
    }>;
    tools: Record<DockToolId, CapabilityControlStatus>;
    sections: Record<InspectorSectionId, CapabilityControlStatus>;
    controls: Record<InspectorControlId, CapabilityControlStatus>;
  };

  refusals: string[];
}

const DEFAULT_RESPONSIVE_SCOPES: ReadonlyArray<{ name: string; minWidth: number }> = [
  { name: 'sm', minWidth: 640 },
  { name: 'md', minWidth: 768 },
  { name: 'lg', minWidth: 1024 },
  { name: 'xl', minWidth: 1280 },
  { name: '2xl', minWidth: 1536 },
];

const PURE_TEXT_LEAF_TAGS = new Set<string>(TEXT_LEAF_TAGS);

const SECTION_LANDMARK_TAGS = new Set([
  'section',
  'main',
  'header',
  'footer',
  'nav',
  'article',
  'aside',
]);

const INTERACTIVE_TEXT_TAGS = new Set(['a', 'button']);

const MEDIA_TAGS = new Set(['img', 'video', 'svg', 'canvas', 'picture', 'source']);

export function isTextColorTarget(element: CapabilityElementInfo): boolean {
  const tag = element.tag.toLowerCase();
  if (element.hasInspectableButtonPart || element.isMedia || element.isIcon || MEDIA_TAGS.has(tag)) return false;
  if (typeof element.textColorEditable === 'boolean') return element.textColorEditable;
  // Older adapters do not report rendered color ownership. A typography
  // utility on a container alone is insufficient to identify editable text.
  if (element.hasNonTextChildren || element.textContent?.trim() === '') return false;
  return PURE_TEXT_LEAF_TAGS.has(tag) || INTERACTIVE_TEXT_TAGS.has(tag) || tag === 'li' ||
    element.role === 'heading' || Boolean(element.isText) || isTextTag(tag, element.classes);
}

const LAYER_ELEMENT_TAGS = new Set([
  'main',
  'section',
  'nav',
  'header',
  'footer',
  'article',
  'aside',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'p',
  'a',
  'button',
  'input',
  'img',
  'form',
]);

/** Returns true for primary semantic source tags materialized immediately into workspace element state. */
export function isCoreInspectableTag(tag: string): boolean {
  return LAYER_ELEMENT_TAGS.has((tag || '').toLowerCase());
}

/** Returns true when a tag supports baseline move / drag-to-nudge positioning in draft mode. */
function isMovableTag(tag: string): boolean {
  return /^(h[1-6]|p|section|div|article|aside|header|footer|nav|main|a|button|img)$/.test(
    (tag || '').toLowerCase()
  );
}

/** Returns true strictly when computed background or border visually renders on screen. */
export function hasVisibleBackgroundOrBorder(computed?: Record<string, string | undefined>): boolean {
  if (!computed) return false;

  const bg = (computed.backgroundColor || '').trim().toLowerCase();
  const hasBgColor =
    Boolean(bg) &&
    bg !== 'transparent' &&
    bg !== 'rgba(0, 0, 0, 0)' &&
    bg !== 'rgba(0,0,0,0)' &&
    bg !== 'initial' &&
    bg !== 'inherit' &&
    bg !== 'unset';
  if (hasBgColor) return true;

  const bgImage = (computed.backgroundImage || '').trim().toLowerCase();
  if (bgImage && bgImage !== 'none' && bgImage !== 'initial' && bgImage !== 'inherit' && bgImage !== 'unset') {
    return true;
  }

  const checkSide = (widthStr?: string, styleStr?: string): boolean => {
    const s = (styleStr || '').trim().toLowerCase();
    if (s === 'none' || s === 'hidden') return false;
    if (!widthStr) return false;
    const nums = widthStr.trim().split(/\s+/).map((tok) => Number.parseFloat(tok));
    return nums.some((n) => Number.isFinite(n) && n > 0);
  };

  if (
    checkSide(computed.borderTopWidth, computed.borderTopStyle ?? computed.borderStyle) ||
    checkSide(computed.borderRightWidth, computed.borderRightStyle ?? computed.borderStyle) ||
    checkSide(computed.borderBottomWidth, computed.borderBottomStyle ?? computed.borderStyle) ||
    checkSide(computed.borderLeftWidth, computed.borderLeftStyle ?? computed.borderStyle)
  ) {
    return true;
  }

  return checkSide(computed.borderWidth, computed.borderStyle);
}

function status(visible: boolean, enabled: boolean, reason?: string): CapabilityControlStatus {
  if (!visible) return { visible: false, enabled: false };
  return enabled ? { visible: true, enabled: true } : { visible: true, enabled: false, reason };
}

const CSS_DISPLAY_VALUES = new Set<CssDisplay>([
  'block',
  'inline-block',
  'inline',
  'flex',
  'inline-flex',
  'grid',
  'inline-grid',
  'contents',
  'none',
]);

function toCssDisplay(value?: string): CssDisplay {
  const normalized = (value || 'block').trim().toLowerCase() as CssDisplay;
  return CSS_DISPLAY_VALUES.has(normalized) ? normalized : 'block';
}

const CSS_POSITION_VALUES = new Set<CssPosition>(['static', 'relative', 'absolute', 'fixed', 'sticky']);

function toCssPosition(value?: string): CssPosition {
  const normalized = (value || 'static').trim().toLowerCase() as CssPosition;
  return CSS_POSITION_VALUES.has(normalized) ? normalized : 'static';
}

/**
 * Pure single source of truth determining handles, overlay visibility, move options,
 * dock tools, toolbar items, inspector sections/controls, and plain refusal reasons.
 */
export function capabilitiesFor(
  elementInfo: CapabilityElementInfo,
  context: CapabilityContext = {}
): ElementCapabilities {
  const tag = (elementInfo.tag || 'div').toLowerCase();
  const classes = elementInfo.classes || '';
  const computed = elementInfo.computed || {};
  const zoom = context.zoom && context.zoom > 0 ? context.zoom : 1;
  const usesDrafts = context.usesDrafts ?? true;
  const multiCount = context.multiSelectedCount ?? 1;
  const activeBreakpoint = context.activeBreakpoint || '';
  const activeVariant = context.activeVariant || '';
  const viewportWidth = context.viewportWidth ?? 1280;
  const parentDisplay = (computed.parentDisplay || context.parentDisplay || elementInfo.parentLayout?.display || 'block').toLowerCase();
  const display = (computed.display || '').toLowerCase();
  const position = (computed.position || 'static').toLowerCase();

  const isFlexContainer = /\bflex\b/.test(display) || (display === '' && /\b(?:inline-flex|flex)\b/.test(classes));
  const isGridContainer = /\bgrid\b/.test(display) || (display === '' && /\b(?:inline-grid|grid)\b/.test(classes));
  const isFlexOrGridContainer = isFlexContainer || isGridContainer;
  const isFlexItem = /\bflex\b/.test(parentDisplay);
  const isFlexOrGridItem = /flex|grid/.test(parentDisplay);

  const visibleBgOrBorder = hasVisibleBackgroundOrBorder(computed);
  const isMedia = Boolean(elementInfo.isMedia) || MEDIA_TAGS.has(tag);
  const isIcon = Boolean(elementInfo.isIcon) || tag === 'svg';
  const isImage = tag === 'img';
  const isActionElement = !elementInfo.instance && INTERACTIVE_TEXT_TAGS.has(tag);

  const roleIsText = elementInfo.role === 'heading';
  const isTypographyTag = !elementInfo.hasInspectableButtonPart && (
    Boolean(elementInfo.isText) ||
    roleIsText ||
    PURE_TEXT_LEAF_TAGS.has(tag) ||
    INTERACTIVE_TEXT_TAGS.has(tag) ||
    (tag === 'li' && !elementInfo.hasMultipleBlockChildren) ||
    (tag === 'div' && elementInfo.textEditable === true && !elementInfo.hasNonTextChildren && Boolean(elementInfo.textContent?.trim())) ||
    isTextTag(tag, classes));
  const canColorText = isTextColorTarget(elementInfo);

  // Determine ownership & refusals
  const hasCssFallback = Boolean(elementInfo.cssModuleClass || elementInfo.stylesheetEditable || elementInfo.inlineStyleEditable);
  const refusals: string[] = [];
  let ownership: ElementOwnership = 'editable';
  if (multiCount > 1) {
    ownership = 'multi-selection';
    refusals.push(`${multiCount} elements are selected.`);
  } else if (elementInfo.editability === 'protected') {
    ownership = 'protected';
    refusals.push(elementInfo.refusalReason || 'This element is protected.');
  } else if (elementInfo.editability === 'dynamic' && !hasCssFallback) {
    ownership = 'dynamic';
    refusals.push(elementInfo.refusalReason || 'Classes or content use a dynamic expression.');
  } else if (
    (elementInfo.safeToEdit === false && !hasCssFallback) ||
    elementInfo.editability === 'readonly' ||
    elementInfo.editability === 'unsupported'
  ) {
    ownership = 'readonly';
    refusals.push(elementInfo.refusalReason || 'This element cannot be safely edited.');
  } else if (elementInfo.instance && !elementInfo.editingDefinitionStyles) {
    ownership = 'shared-instance';
    refusals.push('Shared component instance — edit instance props or open component definition styles.');
  } else if (elementInfo.instance && elementInfo.editingDefinitionStyles) {
    ownership = 'component-definition';
  }

  let styleMode: StyleMode = 'none';
  if (ownership === 'editable' || ownership === 'component-definition') {
    if (elementInfo.cssModuleClass || elementInfo.stylesheetEditable) {
      styleMode = 'stylesheet';
    } else if (elementInfo.tailwindAvailable !== false && elementInfo.safeToEdit !== false) {
      styleMode = 'tailwind';
    } else if (elementInfo.inlineStyleEditable) {
      styleMode = 'inline';
    }
  }

  let interactionLockReason: string | undefined;
  if (context.destinationMode) {
    interactionLockReason = 'Finish choosing a destination container or press Escape.';
  } else if (context.reviewBlocking) {
    interactionLockReason = 'Changes are paused while review state resolves.';
  } else if (context.viewportChanging) {
    interactionLockReason = 'Viewport is updating.';
  } else if (Boolean(activeBreakpoint) && context.scopeLoading) {
    interactionLockReason = 'Loading responsive breakpoint scope.';
  } else if (context.locked) {
    interactionLockReason = context.lockedReason || 'Editor controls are currently locked.';
  } else if (context.busy) {
    interactionLockReason = 'An edit operation is in progress.';
  }
  if (interactionLockReason) refusals.push(interactionLockReason);

  const primaryRefusal = refusals[0];
  const isReadonlyOwner =
    ownership === 'multi-selection' ||
    ownership === 'protected' ||
    ownership === 'dynamic' ||
    ownership === 'readonly';

  // Full-width in-flow container classification
  const hasAuthoredWidth = /\b(?:w-|max-w-|min-w-)/.test(classes);
  const inFlow = position === 'static' || position === 'relative' || position === 'sticky';
  const containerWidth = elementInfo.parentLayout?.rect?.width ?? context.viewportWidth;
  const spansParentWidth =
    Boolean(containerWidth) &&
    Boolean(elementInfo.rect?.width) &&
    elementInfo.rect!.width >= containerWidth! - 4 &&
    !/^inline/.test(display);

  const isSectionLandmark = SECTION_LANDMARK_TAGS.has(tag) && !hasAuthoredWidth && inFlow;
  const isFullWidthFlowBox =
    !isMedia &&
    !isTypographyTag &&
    !hasAuthoredWidth &&
    inFlow &&
    (Boolean(elementInfo.isSection) ||
      isSectionLandmark ||
      (spansParentWidth && !isFlexOrGridItem));

  // Pure text handle archetype vs styled button/pill container
  const isButtonLikeContainer =
    INTERACTIVE_TEXT_TAGS.has(tag) &&
    (Boolean(elementInfo.hasNonTextChildren) || /(?:flex|grid)/.test(display) || visibleBgOrBorder);
  const isPlainTextBlock = tag === 'div' && isTypographyTag &&
    elementInfo.hasNonTextChildren === false && Boolean(elementInfo.textContent?.trim()) &&
    (display === 'block' || display === 'inline-block') && inFlow &&
    !visibleBgOrBorder && (!computed.boxShadow || computed.boxShadow === 'none') &&
    (!computed.overflow || computed.overflow === 'visible') &&
    !/(?:^|\s|:)!?(?:h|min-h|max-h|size|aspect)-/.test(classes) &&
    !(Number.parseFloat(computed.minHeight || '') > 0) && (!computed.maxHeight || computed.maxHeight === 'none');
  const isPureTextHandleArchetype =
    !isMedia &&
    !isSectionLandmark &&
    !isButtonLikeContainer &&
    (PURE_TEXT_LEAF_TAGS.has(tag) ||
      INTERACTIVE_TEXT_TAGS.has(tag) ||
      (tag === 'li' && !elementInfo.hasMultipleBlockChildren) ||
      isPlainTextBlock ||
      Boolean(elementInfo.isText) ||
      roleIsText);

  let archetype: ElementArchetype = 'container';
  if (multiCount > 1) archetype = 'multi-selection';
  else if (isReadonlyOwner) archetype = 'readonly';
  else if (isMedia) archetype = 'media';
  else if (isPureTextHandleArchetype) archetype = 'text';
  else if (isFullWidthFlowBox || Boolean(elementInfo.isSection && !hasAuthoredWidth)) {
    archetype = 'full-width-section';
  }

  const isSection = archetype === 'full-width-section' || SECTION_LANDMARK_TAGS.has(tag);

  // Geometry & handle rules
  const cssW = elementInfo.rect?.width ?? 100;
  const cssH = elementInfo.rect?.height ?? 100;
  const screenW = cssW * zoom;
  const screenH = cssH * zoom;
  const invisibleDisplay = display === 'none' || display === 'contents' || cssW <= 0 || cssH <= 0;

  const baseChrome = selectionStyleFor({
    tag,
    width: cssW,
    height: cssH,
    zoom,
    display,
    role: elementInfo.role,
    borderRadius: computed.borderRadius || '0px',
    isText: archetype === 'text',
    isMedia,
    isContainer: archetype === 'container' || archetype === 'full-width-section',
    isControl: isActionElement && !visibleBgOrBorder ? false : undefined,
    lockedAspect: context.aspectLockOverride ?? isMedia,
    currentVariant: context.currentVariant,
  });

  const shortestScreenSide = Math.min(screenW, screenH);
  // Adjacent resize targets need space between the midpoint and corner.
  const compact = shortestScreenSide < (context.touchControls ? 96 : 48);
  const showSelectionControls =
    !invisibleDisplay &&
    archetype !== 'multi-selection' &&
    archetype !== 'readonly' &&
    !context.destinationMode;
  const canShowDirectControls = showSelectionControls && ownership !== 'shared-instance';
  const canMutateElement = ownership === 'editable' || ownership === 'component-definition';
  const canEditStyles = canMutateElement && !interactionLockReason;
  const singleInstance = (elementInfo.componentInstancesCount ?? 1) === 1;
  const canPreviewStaticLayout = ownership === 'shared-instance' && singleInstance && elementInfo.tailwindAvailable !== false && !hasCssFallback;
  const previewStaticLayout = context.previewStaticLayout === true && canPreviewStaticLayout;
  const previewStaticResize = (context.previewStaticLayout === true || context.previewStaticResize === true) && canPreviewStaticLayout;
  const canResize = showSelectionControls && !elementInfo.projected && elementInfo.layoutEditable !== false;
  const canEditLayout = (canMutateElement || previewStaticResize) && !interactionLockReason;
  const measurement = elementInfo.resizeMeasurement;
  const aspectRatioLocked = isMedia && (context.aspectLockOverride !== false || Boolean(measurement?.aspectFromWidth && !measurement.height));
  const resizeCanUseInline = elementInfo.tailwindAvailable === false && elementInfo.inlineStyleEditable && !activeBreakpoint && !activeVariant;
  const plans = canResize && (styleMode === 'tailwind' || previewStaticResize || resizeCanUseInline) && singleInstance && (!context.requireResizeMeasurement || measurement)
    ? planResize(classes, tag, display, activeBreakpoint || activeVariant, parentDisplay, elementInfo.parentLayout?.flexDirection,
      [], computed.direction, { measured: measurement, textOnly: archetype === 'text', aspectLocked: aspectRatioLocked }) : {};
  const edges = (Object.keys(plans) as ResizeEdge[]).filter(edge => archetype !== 'full-width-section' || edge === 's');
  const preferred = (['se', 'sw', 'e', 'w', 's'] as const).find(edge => edges.includes(edge));
  const hasHorizontal = edges.some(edge => edge === 'e' || edge === 'w');
  const hasVertical = edges.includes('s');
  const cornerClearance = context.touchControls ? 46 : 26;
  const cornerCrowded = !compact && hasHorizontal && hasVertical && !isMedia && (
    baseChrome.variant === 'capsule' ||
    (baseChrome.effectiveRadius * zoom >= 16 && shortestScreenSide / 2 - baseChrome.effectiveRadius * zoom * (1 - Math.SQRT1_2) < cornerClearance)
  );
  const cleanEdges = cornerCrowded ? edges.filter(edge => edge !== 'se' && edge !== 'sw') : edges;
  const visibleHandles = compact && preferred ? [preferred] : cleanEdges;
  const overflowClipped = /^(hidden|clip)$/.test((computed.overflow || computed.overflowX || '').trim().toLowerCase());
  const hasExplicitRadius = Number.parseFloat(computed.borderRadius || '0') > 0;
  const hasButtonBox = isButtonLikeContainer || tag === 'button' || (isActionElement && hasExplicitRadius && display !== 'inline');
  const radiusGripVisible =
    canShowDirectControls &&
    shortestScreenSide > 0 &&
    (hasButtonBox || visibleBgOrBorder || (overflowClipped && hasExplicitRadius));

  // Layout intent classification (reuses geometry/intent.ts)
  const layoutIntent =
    elementInfo.rect && elementInfo.parentLayout
      ? classifyLayoutIntent({
          parent: {
            display: toCssDisplay(parentDisplay),
            position: toCssPosition(elementInfo.parentLayout.position),
            flexDirection:
              elementInfo.parentLayout.flexDirection === 'column' ||
              elementInfo.parentLayout.flexDirection === 'row-reverse' ||
              elementInfo.parentLayout.flexDirection === 'column-reverse'
                ? elementInfo.parentLayout.flexDirection
                : 'row',
            rect: {
              left: 0,
              top: 0,
              width: elementInfo.parentLayout.rect?.width ?? 1200,
              height: elementInfo.parentLayout.rect?.height ?? 800,
            },
          },
          child: {
            id: elementInfo.elementId || elementInfo.layerKey,
            index: 0,
            display: toCssDisplay(display || 'block'),
            position: toCssPosition(position),
            rect: {
              left: elementInfo.rect.left ?? 0,
              top: elementInfo.rect.top ?? 0,
              width: cssW,
              height: cssH,
            },
          },
          siblings: [],
          gesture: { kind: 'move', from: { x: 0, y: 0 }, to: { x: 12, y: 0 } },
        })
      : null;

  const isBaseStateAndScope = !activeBreakpoint && !activeVariant;
  const isInteractionState = ['hover', 'focus', 'focus-visible', 'active'].includes(activeVariant || activeBreakpoint);
  const canEditText =
    isTypographyTag &&
    elementInfo.textEditable !== false &&
    archetype !== 'multi-selection' &&
    !isMedia;
  const canEditInlineTextContent =
    (canEditStyles || (ownership === 'shared-instance' && !interactionLockReason)) &&
    isBaseStateAndScope;
  const editTextDisabledReason = !canMutateElement && ownership !== 'shared-instance'
    ? primaryRefusal
    : interactionLockReason
      ? interactionLockReason
      : !isBaseStateAndScope
        ? 'Switch to All sizes and Default state to edit text content.'
        : undefined;

  const hasSingleEditableStyleContext = canEditStyles;
  const singleStepStructuralReason = usesDrafts
    ? 'Duplicate, wrap, and delete are only available in single-step edit mode (save or exit drafts first).'
    : undefined;
  const structuralEnabled = canEditStyles && !usesDrafts && ownership !== 'shared-instance';
  const structuralReason = primaryRefusal || singleStepStructuralReason;

  // Move options
  const canStructuralMove =
    usesDrafts &&
    (canMutateElement || previewStaticLayout) &&
    elementInfo.layoutEditable !== false &&
    !context.inlineEditing &&
    !context.destinationMode;
  const anchorVisible =
    canStructuralMove &&
    !elementInfo.projected &&
    isMovableTag(tag) &&
    !invisibleDisplay &&
    archetype !== 'multi-selection';
  const dragEnabled =
    anchorVisible &&
    isBaseStateAndScope &&
    !interactionLockReason;
  const dragReason = !dragEnabled
    ? elementInfo.projected
      ? 'The page applies a 3D transform here. Edit layout values in the inspector.'
      : !isBaseStateAndScope
      ? 'To move an element, choose All sizes and the Default state.'
      : primaryRefusal || 'Move is unavailable for this element.'
    : undefined;

  // Responsive scope resolution
  const availableScopes = context.supportedResponsiveScopes || DEFAULT_RESPONSIVE_SCOPES;
  const matchingWidthScopes = availableScopes.filter((s) => viewportWidth >= s.minWidth);
  const highestScope = matchingWidthScopes[matchingWidthScopes.length - 1];
  const tailwindScopeReason = styleMode !== 'tailwind' ? 'Responsive breakpoints require Tailwind CSS.' : undefined;
  const upScopeEnabled = usesDrafts && Boolean(highestScope) && styleMode === 'tailwind';
  const upScopeReason = tailwindScopeReason || (!usesDrafts
    ? 'Responsive scopes require an active draft preview session.'
    : !highestScope
      ? 'Base desktop and mobile widths below 640px edit All sizes directly.'
      : undefined);

  const scopeOptions: ScopeOptionCapability[] = [
    { value: '', label: 'All sizes', enabled: true },
    {
      value: upScopeEnabled && highestScope ? highestScope.name : 'up',
      label: 'This breakpoint and up',
      enabled: upScopeEnabled,
      reason: upScopeReason,
      mapsToBreakpoint: highestScope?.name,
    },
    {
      value: 'only',
      label: 'Only this breakpoint',
      enabled: false,
      reason: 'Tailwind applies min-width responsive cascading; exact single-breakpoint overrides are not supported.',
    },
  ];

  if (
    activeBreakpoint &&
    activeBreakpoint !== 'up' &&
    activeBreakpoint !== 'only' &&
    !scopeOptions.some((opt) => opt.value === activeBreakpoint)
  ) {
    scopeOptions.push({
      value: activeBreakpoint,
      label: `${activeBreakpoint} and up`,
      enabled: true,
      mapsToBreakpoint: activeBreakpoint,
    });
  }

  const stateDisabledReason = isReadonlyOwner
    ? primaryRefusal
    : styleMode !== 'tailwind'
      ? 'Interactive state classes require Tailwind CSS.'
      : undefined;
  const stateOptions: ElementCapabilities['inspector']['stateOptions'] = [
    { value: '', label: 'Default', enabled: true },
    { value: 'hover', label: 'Hover', enabled: !isReadonlyOwner && styleMode === 'tailwind', reason: stateDisabledReason },
    { value: 'focus-visible', label: 'Focus', enabled: !isReadonlyOwner && styleMode === 'tailwind', reason: stateDisabledReason },
    { value: 'active', label: 'Active', enabled: !isReadonlyOwner && styleMode === 'tailwind', reason: stateDisabledReason },
  ];

  const nonMulti = archetype !== 'multi-selection';
  const definitionToolbar = ownership !== 'shared-instance' || context.sourceOwnershipPending === true;
  const canBatchStyle = ownership === 'multi-selection' && !interactionLockReason;
  const styleCtrl = (visible: boolean, batch = false): CapabilityControlStatus =>
    status(
      visible,
      batch ? (hasSingleEditableStyleContext || canBatchStyle) : hasSingleEditableStyleContext,
      primaryRefusal || 'Element cannot be styled here.'
    );

  const opacityUnsupportedReason = 'Opacity property edits are not yet supported by the safe style engine.';
  const constraintReason = isInteractionState
    ? 'Choose Default state or a responsive breakpoint to edit constraints.'
    : primaryRefusal;

  return {
    archetype,
    ownership,
    styleMode,
    isText: isTypographyTag,
    isMedia,
    isSection,
    isIcon,
    isActionElement,
    isImage,
    isFlexContainer,
    isGridContainer,
    isFlexOrGridContainer,
    isFlexItem,
    isFlexOrGridItem,
    hasVisibleBackgroundOrBorder: visibleBgOrBorder,

    selection: {
      selectable: true,
      variant: baseChrome.variant,
      useOutlineChrome: nonMulti && ownership !== 'multi-selection',
    },

    handles: {
      visible: visibleHandles,
      plans,
      compact,
      enabled: canEditLayout && visibleHandles.length > 0,
      reason: visibleHandles.length > 0 && !canEditLayout ? interactionLockReason || primaryRefusal : measurement?.sharedLayout ? sharedResizeNotice : undefined,
      aspectRatioLocked,
      aspectRatioEditable: isMedia && Boolean(measurement?.height && (plans.se || plans.sw)),
      radiusGrip: {
        ...status(radiusGripVisible, canEditStyles, primaryRefusal),
        placement: compact || hasButtonBox || elementInfo.projected || elementInfo.hasInspectableButtonPart ? 'toolbar' : 'canvas',
      },
      textSizeScrubber: status(
        archetype === 'text' && isTypographyTag && canShowDirectControls && canResize && !context.touchControls &&
          !context.inlineEditing && !context.draggingMove && !context.freeMove && !compact,
        canEditStyles,
        primaryRefusal
      ),
    },

    layoutIntent,

    move: {
      anchorVisible,
      dragEnabled,
      dragReason,
      reorderEarlier: status(nonMulti, canEditStyles && usesDrafts, primaryRefusal || 'Reorder requires draft mode.'),
      reorderLater: status(nonMulti, canEditStyles && usesDrafts, primaryRefusal || 'Reorder requires draft mode.'),
      reparentMoveTo: status(nonMulti, canEditStyles && usesDrafts, primaryRefusal || 'Reparenting requires draft mode.'),
      duplicate: status(nonMulti, structuralEnabled, structuralReason),
      wrap: status(nonMulti, structuralEnabled, structuralReason),
      remove: status(nonMulti, structuralEnabled, structuralReason),
    },

    toolbar: {
      visible: nonMulti && !isIcon,
      instanceOnlyBanner: ownership === 'shared-instance' && !context.sourceOwnershipPending,
      controls: {
        editText: status(canEditText, canEditInlineTextContent && !context.sourceOwnershipPending,
          context.sourceOwnershipPending ? 'Checking element ownership.' : editTextDisabledReason),
        moveGrip: status(nonMulti && usesDrafts, dragEnabled, primaryRefusal || 'Drag is unavailable for this element.'),
        fontFamily: styleCtrl(isTypographyTag && definitionToolbar),
        fontSize: styleCtrl(isTypographyTag && definitionToolbar),
        alignment: styleCtrl(isTypographyTag && definitionToolbar),
        fontWeight: styleCtrl(isTypographyTag && definitionToolbar),
        fontStyle: styleCtrl(isTypographyTag && definitionToolbar),
        textDecoration: styleCtrl(isTypographyTag && definitionToolbar),
        overflowWrap: styleCtrl(isTypographyTag && definitionToolbar),
        textColor: styleCtrl(canColorText && definitionToolbar),
        backgroundColor: styleCtrl(definitionToolbar),
        borderRadius: styleCtrl(definitionToolbar),
        padding: styleCtrl(!isTypographyTag && definitionToolbar),
        gap: styleCtrl(!isTypographyTag && isFlexOrGridContainer && definitionToolbar),
        moveTo: status(usesDrafts && ownership !== 'shared-instance', canEditStyles, primaryRefusal),
        duplicate: status(ownership !== 'shared-instance', structuralEnabled, structuralReason),
        wrap: status(ownership !== 'shared-instance', structuralEnabled, structuralReason),
        delete: status(ownership !== 'shared-instance', structuralEnabled, structuralReason),
        editDefinitionStyles: status(
          Boolean(elementInfo.instance) && !elementInfo.editingDefinitionStyles,
          !interactionLockReason,
          interactionLockReason
        ),
      },
    },

    inspector: {
      scopeOptions,
      stateOptions,
      tools: {
        inspect: status(true, true),
        layout: status(nonMulti, canEditStyles, primaryRefusal),
        spacing: status(true, canEditStyles || canBatchStyle, primaryRefusal),
        type: status(nonMulti && isTypographyTag, canEditStyles, primaryRefusal),
        colors: status(true, canEditStyles || canBatchStyle, primaryRefusal),
        borders: status(true, canEditStyles || canBatchStyle, primaryRefusal),
        effects: status(true, (canEditStyles || canBatchStyle) && !isInteractionState, constraintReason),
        states: status(nonMulti, canEditStyles, primaryRefusal),
        code: status(nonMulti, nonMulti, primaryRefusal),
        drafts: status(usesDrafts, true),
        settings: status(true, true),
      },
      sections: {
        header: status(true, true),
        size: status(nonMulti, canEditStyles, primaryRefusal),
        layout: status(nonMulti, canEditStyles, primaryRefusal),
        spacing: status(true, canEditStyles || canBatchStyle, primaryRefusal),
        typography: status(nonMulti && isTypographyTag, canEditStyles, primaryRefusal),
        fill: status(true, canEditStyles || canBatchStyle, primaryRefusal),
        border: status(true, canEditStyles || canBatchStyle, primaryRefusal),
        effects: status(true, (canEditStyles || canBatchStyle) && !isInteractionState, constraintReason),
        states: status(nonMulti, canEditStyles, primaryRefusal),
        source: status(nonMulti, nonMulti, primaryRefusal),
        icon: status(nonMulti && !elementInfo.instance && isIcon, canEditStyles && isBaseStateAndScope, editTextDisabledReason),
        action: status(nonMulti && !elementInfo.instance && isActionElement, canEditStyles && isBaseStateAndScope, editTextDisabledReason),
        imageContent: status(nonMulti && !elementInfo.instance && isImage, canEditStyles && isBaseStateAndScope, editTextDisabledReason),
        imageFraming: status(nonMulti && !elementInfo.instance && isImage, canEditStyles, primaryRefusal),
        componentProps: status(
          nonMulti && (Boolean(elementInfo.instance) || !['svg', 'img', 'source'].includes(tag)),
          !interactionLockReason && isBaseStateAndScope && (elementInfo.componentInstancesCount ?? 1) <= 1,
          interactionLockReason ||
            (!isBaseStateAndScope
              ? 'Switch to All sizes and Default state to edit component props.'
              : (elementInfo.componentInstancesCount ?? 1) > 1
                ? 'This component appears in multiple places; edit props on the owner instance.'
                : undefined)
        ),
      },
      controls: {
        editScope: status(true, !context.locked && !context.busy, interactionLockReason),
        stateSelector: status(true, !isReadonlyOwner, primaryRefusal),
        themeSelector: status(true, true),
        width: styleCtrl(nonMulti),
        height: styleCtrl(nonMulti),
        maxWidth: status(nonMulti, canEditStyles && !isInteractionState, constraintReason),
        maxHeight: status(nonMulti, canEditStyles && !isInteractionState, constraintReason),
        minWidth: status(nonMulti, canEditStyles && !isInteractionState, constraintReason),
        minHeight: status(nonMulti, canEditStyles && !isInteractionState, constraintReason),
        aspectRatioLock: styleCtrl(nonMulti && isMedia),
        display: styleCtrl(nonMulti),
        flexDirection: styleCtrl(nonMulti && isFlexContainer),
        flexWrap: styleCtrl(nonMulti && isFlexContainer),
        alignItems: styleCtrl(nonMulti && isFlexOrGridContainer),
        justifyContent: styleCtrl(nonMulti && isFlexOrGridContainer),
        gap: styleCtrl(nonMulti && isFlexOrGridContainer),
        gridTemplateColumns: styleCtrl(nonMulti && isGridContainer),
        alignSelf: status(nonMulti && isFlexOrGridItem, canEditStyles && !isInteractionState, constraintReason),
        flexGrow: status(nonMulti && isFlexItem, canEditStyles && !isInteractionState, constraintReason),
        flexShrink: status(nonMulti && isFlexItem, canEditStyles && !isInteractionState, constraintReason),
        overflow: styleCtrl(nonMulti),
        padding: styleCtrl(true, true),
        paddingSides: styleCtrl(true, true),
        marginSides: styleCtrl(true, true),
        fontFamily: styleCtrl(nonMulti && isTypographyTag),
        fontSize: styleCtrl(nonMulti && isTypographyTag),
        fontWeight: styleCtrl(nonMulti && isTypographyTag),
        lineHeight: styleCtrl(nonMulti && isTypographyTag),
        letterSpacing: styleCtrl(nonMulti && isTypographyTag),
        textTransform: styleCtrl(nonMulti && isTypographyTag),
        fontStyle: styleCtrl(nonMulti && isTypographyTag),
        textDecoration: styleCtrl(nonMulti && isTypographyTag),
        alignment: styleCtrl(nonMulti && isTypographyTag),
        textColor: styleCtrl(canColorText, true),
        backgroundColor: styleCtrl(true, true),
        backgroundImage: status(true, (canEditStyles || canBatchStyle) && !isInteractionState, constraintReason),
        borderWidth: styleCtrl(true, true),
        borderColor: styleCtrl(true, true),
        borderRadius: styleCtrl(true, true),
        boxShadow: status(true, (canEditStyles || canBatchStyle) && !isInteractionState, constraintReason),
        opacity: styleCtrl(true, true),
        blur: styleCtrl(true, true),
        transitionDuration: styleCtrl(nonMulti),
        transitionTimingFunction: styleCtrl(nonMulti),
      },
    },

    refusals,
  };
}
