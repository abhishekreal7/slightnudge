'use client';
import { useRouter } from 'next/navigation';
import { readApiJson } from '@/lib/slightnudge/api-response';


import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlignCenter, AlignLeft, AlignRight, ArrowDown, ArrowUp, ArrowUpDown, Check, ChevronDown, ChevronsDown, ChevronsUp, CircleAlert, Code2, Columns2, GripVertical, Laptop2, LayoutGrid, Layers, LoaderCircle, MoreHorizontal, MousePointer2, Pencil, Play, RotateCcw, Sparkles, Trash2, Type, Undo2, X } from 'lucide-react';
import { getClientSessionToken, undoEditAPI, type UndoContext } from '@/lib/slightnudge/client';
import { capabilitiesFor } from '@/lib/editor/capabilities';
import {
  captureResizePeers,
  createResizePreview,
  measureHorizontalResizeLayout,
  sharedResizeNotice,
  type HorizontalResizeLayout,
} from '@/lib/editor/geometry/resize-measurement';
import { sizePrefixes, type ResizeEdge, type ResizePlan } from '@/lib/editor/geometry/resize-plan';
import { solveResize } from '@/lib/editor/geometry';
import { buildResizeProbe, buildWhitespaceStyleChanges, classifyOverlayFlowIntent } from './direct-manipulation-engine';
import type {
  ChildLayoutDescriptor,
  CssDisplay,
  CssPosition,
  FlexDirection,
  FlexWrap,
  FlowSiblingDescriptor,
  ParentLayoutDescriptor,
  WritingDirection,
  WritingMode,
} from '@/lib/editor/geometry';

interface SelectedElementInfo {
  tagName: string;
  id?: string;
  className: string;
  textContent?: string;
  filePath: string;
  line: string | number;
  column?: string | number;
  rect: { top: number; left: number; width: number; height: number };
  clickedRect?: { top: number; left: number; width: number; height: number };
  safeToEdit?: boolean;
  refusalReason?: string;
  textEditable?: boolean;
  textReason?: string;
  propSource?: string;
}
interface PendingEdit {
  id: string;
  filePath: string;
  line?: number;
  summary: string;
  oldValue: string;
  newValue: string;
  oldClassName?: string;
  newClassName?: string;
  previewType?: 'className' | 'textContent' | 'imageSource' | 'reorder';
  originalDomValue?: string;
  targetIndex?: number;
}

const styleOptions = {
  fontSize: ['text-xs', 'text-sm', 'text-base', 'text-lg', 'text-xl', 'text-2xl', 'text-3xl', 'text-4xl', 'text-5xl', 'text-6xl', 'text-7xl'],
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

const propertyNames = {
  fontSize: 'Text size', fontWeight: 'Weight', fontFamily: 'Font family', lineHeight: 'Line height', letterSpacing: 'Letter spacing', textTransform: 'Case', textColor: 'Text color',
  alignment: 'Alignment', backgroundColor: 'Fill color', padding: 'Padding', display: 'Display', flexDirection: 'Direction', alignItems: 'Align items', justifyContent: 'Justify content', width: 'Width', maxWidth: 'Max width', gap: 'Gap', borderRadius: 'Corner radius',
  margin: 'Margin', whitespace: 'Whitespace wrap',
} as const;
const breakpoints = [['', 'Base'], ['sm', '≥640'], ['md', '≥768'], ['lg', '≥1024'], ['xl', '≥1280'], ['2xl', '≥1536']] as const;

const utilityPatterns: Record<string, RegExp> = {
  fontSize: /^text-(?:xs|sm|base|lg|xl|[2-7]xl|\[length:)/,
  fontWeight: /^font-(?:thin|extralight|light|normal|medium|semibold|bold|extrabold|black)$/,
  fontFamily: /^font-(?:sans|serif|mono)$/,
  lineHeight: /^leading-(?:none|tight|snug|normal|relaxed|loose)$/,
  letterSpacing: /^tracking-(?:tighter|tight|normal|wide|wider|widest)$/,
  textTransform: /^(?:uppercase|lowercase|capitalize|normal-case)$/,
  textColor: /^text-(?:\[|[a-z]+(?:-\d{2,3})?$)/,
  alignment: /^text-(?:left|center|right|justify)$/,
  backgroundColor: /^bg-(?:\[|[a-z]+(?:-\d{2,3})?$)/,
  padding: /^p[trblxy]?-(?:\d+(?:\.\d+)?|\[)/,
  display: /^(?:block|inline-block|flex|inline-flex|grid|hidden)$/,
  width: /^w-(?:auto|fit|full|1\/2|1\/3|2\/3|1\/4|3\/4)$/,
  maxWidth: /^max-w-(?:none|sm|md|lg|xl|2xl|3xl|4xl|5xl|6xl|7xl)$/,
  whitespace: /^whitespace-(?:normal|nowrap|pre|pre-line|pre-wrap|break-spaces)$/,
  gap: /^gap-(?:0|1|2|3|4|6|8|10|12|16)$/,
  borderRadius: /^rounded(?:-(?:none|sm|md|lg|xl|2xl|3xl|full))?$/,
  justifyContent: /^justify-(?:start|end|center|between|around|evenly)$/,
  alignItems: /^items-(?:start|end|center|baseline|stretch)$/,
  flexDirection: /^flex-(?:row|col)(?:-reverse)?$/,
  margin: /^(-?)m[trblxy]?-(?:\d+(?:\.\d+)?|\[)/,
};

export function applyMarginInline(element: HTMLElement, className: string) {
  if (!element || !element.style) return;
  const tokens = (className || '').split(/\s+/).filter(Boolean);
  const hasResponsiveMt = tokens.some((t) => /^(?:sm|md|lg|xl|2xl):-?mt-/.test(t));
  const hasResponsiveMl = tokens.some((t) => /^(?:sm|md|lg|xl|2xl):-?ml-/.test(t));
  let foundMt = false;
  let foundMl = false;

  for (const t of tokens) {
    const mtMatch = !hasResponsiveMt ? t.match(/^(-?)mt-([0-9.]+)$/) : null;
    if (mtMatch) {
      foundMt = true;
      const sign = mtMatch[1] ? -1 : 1;
      const num = parseFloat(mtMatch[2]);
      element.style.marginTop = `${sign * num * 4}px`;
    }
    const mlMatch = !hasResponsiveMl ? t.match(/^(-?)ml-([0-9.]+)$/) : null;
    if (mlMatch) {
      foundMl = true;
      const sign = mlMatch[1] ? -1 : 1;
      const num = parseFloat(mlMatch[2]);
      element.style.marginLeft = `${sign * num * 4}px`;
    }
  }

  if (!foundMt && element.style.marginTop) {
    element.style.marginTop = '';
  }
  if (!foundMl && element.style.marginLeft) {
    element.style.marginLeft = '';
  }
}

function applyOptimisticInlineStyle(element: HTMLElement, property: keyof typeof propertyNames, value: string) {
  switch (property) {
    case 'backgroundColor': {
      const hex = value.match(/#([0-9a-f]{6})/i)?.[0];
      if (hex) element.style.backgroundColor = hex;
      else if (value === 'bg-white') element.style.backgroundColor = '#ffffff';
      else if (value === 'bg-black') element.style.backgroundColor = '#000000';
      else if (value === 'bg-transparent') element.style.backgroundColor = 'transparent';
      break;
    }
    case 'textColor': {
      const hex = value.match(/#([0-9a-f]{6})/i)?.[0];
      if (hex) element.style.color = hex;
      else if (value === 'text-white') element.style.color = '#ffffff';
      else if (value === 'text-black') element.style.color = '#000000';
      break;
    }
    case 'borderRadius': {
      const radiusMap: Record<string, string> = {
        'rounded-none': '0px',
        'rounded-sm': '0.125rem',
        'rounded': '0.25rem',
        'rounded-md': '0.375rem',
        'rounded-lg': '0.5rem',
        'rounded-xl': '0.75rem',
        'rounded-2xl': '1rem',
        'rounded-3xl': '1.5rem',
        'rounded-full': '9999px',
      };
      if (radiusMap[value]) element.style.borderRadius = radiusMap[value];
      break;
    }
    case 'padding': {
      const paddingMap: Record<string, string> = {
        'p-0': '0px',
        'p-1': '0.25rem',
        'p-2': '0.5rem',
        'p-3': '0.75rem',
        'p-4': '1rem',
        'p-6': '1.5rem',
        'p-8': '2rem',
        'p-12': '3rem',
      };
      if (paddingMap[value]) {
        element.style.padding = paddingMap[value];
      }
      break;
    }
    case 'fontSize': {
      const fontMap: Record<string, string> = {
        'text-xs': '0.75rem',
        'text-sm': '0.875rem',
        'text-base': '1rem',
        'text-lg': '1.125rem',
        'text-xl': '1.25rem',
        'text-2xl': '1.5rem',
        'text-3xl': '1.875rem',
        'text-4xl': '2.25rem',
        'text-5xl': '3rem',
        'text-6xl': '3.75rem',
        'text-7xl': '4.5rem',
      };
      if (fontMap[value]) element.style.fontSize = fontMap[value];
      break;
    }
    case 'fontWeight': {
      const weightMap: Record<string, string> = {
        'font-normal': '400',
        'font-medium': '500',
        'font-semibold': '600',
        'font-bold': '700',
        'font-extrabold': '800',
        'font-black': '900',
      };
      if (weightMap[value]) element.style.fontWeight = weightMap[value];
      break;
    }
    case 'alignment': {
      const alignMap: Record<string, string> = {
        'text-left': 'left',
        'text-center': 'center',
        'text-right': 'right',
        'text-justify': 'justify',
      };
      if (alignMap[value]) element.style.textAlign = alignMap[value];
      break;
    }
    case 'gap': {
      const gapMap: Record<string, string> = {
        'gap-0': '0px',
        'gap-1': '0.25rem',
        'gap-2': '0.5rem',
        'gap-3': '0.75rem',
        'gap-4': '1rem',
        'gap-6': '1.5rem',
        'gap-8': '2rem',
        'gap-12': '3rem',
      };
      if (gapMap[value]) element.style.gap = gapMap[value];
      break;
    }
    case 'width': {
      if (value === 'w-auto') element.style.width = 'auto';
      else if (value === 'w-full') element.style.width = '100%';
      break;
    }
    case 'maxWidth': {
      const maxWMap: Record<string, string> = {
        'max-w-none': 'none',
        'max-w-sm': '24rem',
        'max-w-md': '28rem',
        'max-w-lg': '32rem',
        'max-w-xl': '36rem',
        'max-w-2xl': '42rem',
      };
      if (maxWMap[value]) element.style.maxWidth = maxWMap[value];
      break;
    }
    case 'display': {
      element.style.display = value;
      break;
    }
    case 'flexDirection': {
      if (value === 'flex-row') element.style.flexDirection = 'row';
      else if (value === 'flex-col') element.style.flexDirection = 'column';
      break;
    }
    case 'alignItems': {
      const itemMap: Record<string, string> = {
        'items-start': 'flex-start',
        'items-center': 'center',
        'items-end': 'flex-end',
        'items-baseline': 'baseline',
        'items-stretch': 'stretch',
      };
      if (itemMap[value]) element.style.alignItems = itemMap[value];
      break;
    }
    case 'justifyContent': {
      const justifyMap: Record<string, string> = {
        'justify-start': 'flex-start',
        'justify-center': 'center',
        'justify-end': 'flex-end',
        'justify-between': 'space-between',
        'justify-around': 'space-around',
        'justify-evenly': 'space-evenly',
      };
      if (justifyMap[value]) element.style.justifyContent = justifyMap[value];
      break;
    }
    case 'margin': {
      applyMarginInline(element, value);
      break;
    }
  }
}

function computeOptimisticClassName(currentClass: string, property: keyof typeof propertyNames, value: string, breakpoint = '') {
  const pattern = utilityPatterns[property];
  const tokens = currentClass.split(/\s+/).filter(Boolean);
  const prefix = breakpoint ? `${breakpoint}:` : '';
  const nextToken = `${prefix}${value}`;

  if (property === 'padding') {
    const remaining = tokens.filter((t) => !(t.startsWith(prefix) && /^p[trblxy]?-/.test(t.slice(prefix.length))));
    remaining.push(nextToken);
    return remaining.join(' ');
  }

  if (property === 'margin') {
    const remaining = tokens.filter((t) => !(t.startsWith(prefix) && /^(-?)m[trblxy]?-/.test(t.slice(prefix.length))));
    remaining.push(nextToken);
    return remaining.join(' ');
  }

  if (pattern) {
    const index = tokens.findIndex((t) => t.startsWith(prefix) && pattern.test(t.slice(prefix.length)));
    if (index >= 0) {
      tokens[index] = nextToken;
      return tokens.join(' ');
    }
  }
  tokens.push(nextToken);
  return tokens.join(' ');
}

function hasBreakpointClass(className: string, value: string, breakpoint: string) {
  return className.split(/\s+/).includes(breakpoint ? `${breakpoint}:${value}` : value);
}

function getListedStyleValue(className: string, values: readonly string[], breakpoint: string) {
  const activeIndex = breakpoints.findIndex(([value]) => value === breakpoint);
  for (let index = activeIndex; index >= 0; index -= 1) {
    const value = values.find((candidate) => hasBreakpointClass(className, candidate, breakpoints[index][0]));
    if (value) return value;
  }
  return '';
}

const fontSizePixelMap: Record<string, string> = {
  xs: '12px',
  sm: '14px',
  base: '16px',
  lg: '18px',
  xl: '20px',
  '2xl': '24px',
  '3xl': '30px',
  '4xl': '36px',
  '5xl': '48px',
  '6xl': '60px',
  '7xl': '72px',
  '8xl': '96px',
  '9xl': '128px',
};

const spacingPixelMap: Record<string, string> = {
  '0': '0px',
  '0.5': '2px',
  '1': '4px',
  '1.5': '6px',
  '2': '8px',
  '2.5': '10px',
  '3': '12px',
  '3.5': '14px',
  '4': '16px',
  '5': '20px',
  '6': '24px',
  '7': '28px',
  '8': '32px',
  '9': '36px',
  '10': '40px',
  '11': '44px',
  '12': '48px',
  '14': '56px',
  '16': '64px',
  '20': '80px',
  '24': '96px',
};

export type SessionUndoTarget = { filePath: string; context: UndoContext };

export function SlightNudgeOverlay({
  defaultFilePath,
  zoom = 100,
  undoTargets,
  onUndoApplied,
}: {
  defaultFilePath?: string;
  zoom?: number;
  undoTargets: React.RefObject<SessionUndoTarget[]>;
  onUndoApplied: () => void;
}) {
  const getPreviewScale = useCallback((): number => {
    if (typeof zoom === 'number' && zoom > 0 && zoom !== 100) {
      return zoom / 100;
    }
    const frame = document.querySelector('.sn-preview-frame') as HTMLElement | null;
    if (frame) {
      const transform = window.getComputedStyle(frame).transform;
      if (transform && transform !== 'none') {
        try {
          const matrix = new DOMMatrix(transform);
          if (matrix.a && matrix.a > 0) return matrix.a;
        } catch {
          // ignore
        }
      }
    }
    return 1;
  }, [zoom]);
  const [active, setActive] = useState(true);
  const [hoveredRect, setHoveredRect] = useState<SelectedElementInfo['rect'] | null>(null);
  const [selected, setSelected] = useState<SelectedElementInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [warning, setWarning] = useState(false);
  const [pendingEdit, setPendingEdit] = useState<PendingEdit | null>(null);
  const [openSection, setOpenSection] = useState<'text' | 'arrange' | 'spacing' | 'layout' | 'type' | 'color' | 'surface'>('type');
  const [draftText, setDraftText] = useState('');
  const [activeBreakpoint, setActiveBreakpoint] = useState('');
  const [canUndo, setCanUndo] = useState(undoTargets.current.length > 0);
  const [isInlineEditing, setIsInlineEditing] = useState(false);
  const [buttonMode, setButtonMode] = useState<'shell' | 'content'>('shell');
  const [showExploreMore, setShowExploreMore] = useState(false);
  const [exploreTab, setExploreTab] = useState<'text' | 'element' | 'columns' | 'box' | 'code' | 'inspect'>('box');
  const inlineInitialTextRef = useRef<string>('');
  const [isResizing, setIsResizing] = useState(false);
  const [resizeBadge, setResizeBadge] = useState<string | null>(null);
  const [resizeDelta, setResizeDelta] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [isDraggingMove, setIsDraggingMove] = useState(false);
  const [dragCursor, setDragCursor] = useState<{ x: number; y: number } | null>(null);
  const [moveNotice, setMoveNotice] = useState<string | null>(null);
  const [moveShift, setMoveShift] = useState<{ x: number; y: number } | null>(null);
  const [dropIndicator, setDropIndicator] = useState<{
    direction: 'earlier' | 'later' | 'top' | 'bottom' | 'invalid';
    top: number;
    left: number;
    width?: number;
    height?: number;
    isInvalid?: boolean;
    orientation?: 'horizontal' | 'vertical';
  } | null>(null);
  const selectedNodeRef = useRef<HTMLElement | null>(null);
  const tailwindVerifiedRef = useRef<Record<string, boolean>>({});
  const [tailwindVerified, setTailwindVerified] = useState<boolean | null>(null);
  const [measuredResize, setMeasuredResize] = useState<{ elementKey: string; key: string; layout: HorizontalResizeLayout } | null>(null);
  const router = useRouter();
  const additionalClasses = useRef<string[]>([]);
  const undoInFlight = useRef(false);
  const undoUncertainRef = useRef(false);
  const [undoUncertain, setUndoUncertain] = useState(false);
  const originalStyleRef = useRef<string | null>(null);
  const originalPositionRef = useRef<{ parent: HTMLElement; nextSibling: HTMLElement | null } | null>(null);

  const updateSelectedRect = useCallback(() => {
    if (!selectedNodeRef.current) return;
    const rect = selectedNodeRef.current.getBoundingClientRect();
    setSelected((current) => current ? { ...current, rect: { top: rect.top + window.scrollY, left: rect.left + window.scrollX, width: rect.width, height: rect.height } } : null);
  }, []);

  const animateSelectionRect = useCallback((durationMs = 260) => {
    const start = performance.now();
    const tick = (now: number) => {
      updateSelectedRect();
      if (now - start < durationMs) {
        requestAnimationFrame(tick);
      }
    };
    requestAnimationFrame(tick);
  }, [updateSelectedRect]);

  const resolveSource = useCallback((element: HTMLElement) => {
    const source = element.closest<HTMLElement>('[data-source-file]') || element;
    const filePath = source.dataset.sourceFile || defaultFilePath || '';
    return { filePath, line: source.dataset.sourceLine || '', column: source.dataset.sourceColumn || '' };
  }, [defaultFilePath]);

  const isSyncingRef = useRef(false);
  const pendingReviewRef = useRef<PendingEdit | null>(null);
  pendingReviewRef.current = pendingEdit;
  const reviewNotice = 'Apply or discard the current preview before making another change. Source has not been changed.';

  const previewChange = useCallback(async (payload: Record<string, unknown>) => {
    if (undoUncertainRef.current) { setNotice('Check Undo status before making another change.'); return; }
    if (isSyncingRef.current || pendingReviewRef.current) {
      setNotice(reviewNotice);
      return;
    }
    isSyncingRef.current = true;
    setBusy(true);
    setNotice(null);
    try {
      const token = await getClientSessionToken();
      const response = await fetch('/api/slightnudge/preview', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-slightnudge-token': token }, body: JSON.stringify(payload),
      });
      const result = await readApiJson(response);
      if (!response.ok || !result.success) throw new Error(result.error || 'Could not prepare this change.');
      if (result.changed === false) {
        setNotice(result.message || 'No source change is needed.');
        return;
      }
      const preview = { ...result, originalDomValue: selectedNodeRef.current?.textContent ?? undefined } as PendingEdit;
      if (selectedNodeRef.current && preview.previewType === 'textContent') {
        selectedNodeRef.current.textContent = preview.newValue;
      } else if (selectedNodeRef.current && preview.previewType === 'reorder') {
        const el = selectedNodeRef.current;
        const parent = el.parentElement;
        if (parent) {
          if (!originalPositionRef.current) {
            originalPositionRef.current = {
              parent,
              nextSibling: el.nextElementSibling as HTMLElement | null,
            };
          }

          // FLIP First: record visual bounding rects before DOM swap
          const scale = getPreviewScale();
          const allChildren = Array.from(parent.children) as HTMLElement[];
          const firstRects = new Map<HTMLElement, DOMRect>();
          allChildren.forEach((child) => {
            firstRects.set(child, child.getBoundingClientRect());
          });

          const slotMatch = preview.summary.match(/to slot (\d+)/);
          const targetIdx = preview.targetIndex !== undefined
            ? preview.targetIndex
            : (slotMatch ? parseInt(slotMatch[1], 10) : undefined);
          if (targetIdx !== undefined) {
            const allKids = Array.from(parent.children) as HTMLElement[];
            const curIdx = allKids.indexOf(el);
            if (curIdx >= 0) {
              const order = [...allKids];
              const [moved] = order.splice(curIdx, 1);
              order.splice(targetIdx, 0, moved);
              order.forEach((c) => parent.appendChild(c));
            }
          } else if (preview.summary.includes('top')) {
            const first = parent.firstElementChild;
            if (first && first !== el) first.before(el);
          } else if (preview.summary.includes('bottom')) {
            const last = parent.lastElementChild;
            if (last && last !== el) last.after(el);
          } else if (preview.summary.includes('earlier')) {
            el.previousElementSibling?.before(el);
          } else if (preview.summary.includes('later')) {
            el.nextElementSibling?.after(el);
          }

          // FLIP Invert: instantaneously cancel visual displacement with transition none
          const updatedChildren = Array.from(parent.children) as HTMLElement[];
          const invertMap = new Map<HTMLElement, { x: number; y: number }>();
          updatedChildren.forEach((child) => {
            const firstR = firstRects.get(child);
            if (firstR) {
              // Clear previous drag transform so lastR reflects true resting DOM position
              child.style.transition = 'none';
              child.style.transform = '';
              const lastR = child.getBoundingClientRect();
              const invertX = (firstR.left - lastR.left) / scale;
              const invertY = (firstR.top - lastR.top) / scale;
              invertMap.set(child, { x: invertX, y: invertY });
              if (Math.abs(invertX) > 0.5 || Math.abs(invertY) > 0.5) {
                child.style.transform = `translate3d(${invertX}px, ${invertY}px, 0)`;
              }
            }
          });

          // FLIP Play: glide smoothly to final resting places over ~220ms (capped to <=8px per frame)
          requestAnimationFrame(() => {
            updatedChildren.forEach((child) => {
              const inv = invertMap.get(child);
              const dist = inv ? Math.hypot(inv.x, inv.y) * scale : 0;
              const dur = Math.max(220, Math.round(dist / 0.06));
              child.style.transition = `transform ${dur}ms cubic-bezier(0.25, 0.1, 0.25, 1)`;
              child.style.transform = '';
            });
          });
        }
        animateSelectionRect(260);
      } else if (selectedNodeRef.current && preview.previewType === 'className') {
        if (typeof preview.newClassName !== 'string' || typeof preview.oldClassName !== 'string') {
          throw new Error('This preview is missing its complete class list. Source has not been changed.');
        }
        const nextClasses = preview.newClassName;
        selectedNodeRef.current.className = [nextClasses, ...additionalClasses.current].filter(Boolean).join(' ');
        applyMarginInline(selectedNodeRef.current, nextClasses);
        setSelected((current) => current ? { ...current, className: nextClasses } : current);
        animateSelectionRect(260);
      }
      pendingReviewRef.current = preview;
      setPendingEdit(preview);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not prepare this change.');
    } finally {
      isSyncingRef.current = false;
      setBusy(false);
    }
  }, [animateSelectionRect, pendingEdit]);

  const discardPreview = useCallback(async () => {
    const pending = pendingEdit;
    if (!pending) return;
    if (selectedNodeRef.current && selectedNodeRef.current.isConnected) {
      if (pending.previewType === 'textContent') {
        selectedNodeRef.current.textContent = pending.originalDomValue ?? pending.oldValue;
        setDraftText(pending.originalDomValue ?? pending.oldValue);
      } else if (pending.previewType === 'reorder') {
        const el = selectedNodeRef.current;
        if (originalPositionRef.current) {
          const { parent, nextSibling } = originalPositionRef.current;
          if (nextSibling && nextSibling.parentElement === parent) {
            nextSibling.before(el);
          } else if (parent.isConnected) {
            parent.appendChild(el);
          }
          originalPositionRef.current = null;
        }
        animateSelectionRect(260);
      } else {
        const originalClasses = pending.oldClassName ?? pending.oldValue;
        selectedNodeRef.current.className = [originalClasses, ...additionalClasses.current].filter(Boolean).join(' ');
        applyMarginInline(selectedNodeRef.current, originalClasses);
        setSelected((current) => current ? { ...current, className: originalClasses } : current);
      }
      if (originalStyleRef.current !== null) {
        if (originalStyleRef.current) {
          selectedNodeRef.current.setAttribute('style', originalStyleRef.current);
        } else {
          selectedNodeRef.current.removeAttribute('style');
        }
      }
      animateSelectionRect(260);
    }
    setPendingEdit(null);
    try {
      const token = await getClientSessionToken();
      const response = await fetch(`/api/slightnudge/preview?id=${encodeURIComponent(pending.id)}`, {
        method: 'DELETE', headers: { 'x-slightnudge-token': token },
      });
      if (!response.ok) setNotice('Preview dismissed. It will expire automatically.');
      else setNotice('Change discarded. Source is unchanged.');
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Preview dismissed. It will expire automatically.'); }
  }, [animateSelectionRect, pendingEdit]);

  const applyPreview = useCallback(async () => {
    if (!pendingEdit || busy) return;
    setBusy(true); setNotice(null);
    try {
      const token = await getClientSessionToken();
      const response = await fetch('/api/slightnudge/apply', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-slightnudge-token': token },
        body: JSON.stringify({ previewId: pendingEdit.id }),
      });
      const result = await readApiJson(response);
      if (!response.ok || !result.success) {
        if (result.code === 'SOURCE_CHANGED') {
          await discardPreview();
          setSelected(null);
          selectedNodeRef.current = null;
          window.dispatchEvent(new CustomEvent('slightnudge:selection', { detail: null }));
        }
        throw new Error(result.error || 'Could not apply this change.');
      }
      if (selectedNodeRef.current && result.previewType === 'textContent' && typeof result.value === 'string') {
        selectedNodeRef.current.textContent = result.value;
        setDraftText(result.value);
        setSelected((current) => current ? { ...current, textContent: result.value } : null);
      } else if (selectedNodeRef.current && result.previewType === 'imageSource' && typeof result.value === 'string' && selectedNodeRef.current instanceof HTMLImageElement) {
        selectedNodeRef.current.setAttribute('src', result.value);
        setSelected((current) => current ? { ...current, imageSource: result.value } : null);
      } else if (selectedNodeRef.current && result.previewType === 'reorder') {
        animateSelectionRect(260);
      } else {
        if (selectedNodeRef.current && typeof result.className === 'string') {
          selectedNodeRef.current.className = [result.className, ...additionalClasses.current].filter(Boolean).join(' ');
          applyMarginInline(selectedNodeRef.current, result.className);
        }
        setSelected((current) => current ? { ...current, className: result.className || current.className } : null);
      }
      if (selectedNodeRef.current) {
        if (originalStyleRef.current) {
          selectedNodeRef.current.setAttribute('style', originalStyleRef.current);
        } else {
          selectedNodeRef.current.removeAttribute('style');
        }
        if (selectedNodeRef.current.className) {
          applyMarginInline(selectedNodeRef.current, selectedNodeRef.current.className);
        }
      }
      originalStyleRef.current = selectedNodeRef.current?.getAttribute('style') || '';
      originalPositionRef.current = null;
      setPendingEdit(null);
      undoTargets.current.push({ filePath: pendingEdit.filePath, context: { previewId: pendingEdit.id, editId: result.editId } });
      if (undoTargets.current.length > 100) undoTargets.current.shift();
      setCanUndo(true);
      setNotice(result.message);
      animateSelectionRect(260);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not apply this change.');
    } finally { setBusy(false); }
  }, [animateSelectionRect, busy, discardPreview, pendingEdit, undoTargets]);

  const inspect = useCallback(async (element: HTMLElement, info: SelectedElementInfo) => {
    if (!info.filePath) {
      setSelected((current) => current ? { ...current, safeToEdit: false, refusalReason: 'This preview does not include a source mapping yet.' } : null);
      return;
    }
    setBusy(true);
    try {
      const response = await fetch('/api/slightnudge/inspect', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filePath: info.filePath,
          line: Number(info.line) || undefined,
          column: Number(info.column) || undefined,
          elementId: element.id || undefined,
          tagName: info.tagName,
          className: info.className,
          rect: info.rect,
          clickedRect: info.clickedRect,
        }),
      });
      const result = await readApiJson(response);
      if (typeof result.className === 'string' && element.isConnected) {
        const authored = new Set<string>(result.className.split(/\s+/));
        additionalClasses.current = result.partialClassName ? [...element.classList].filter(token => !authored.has(token)) : [];
        element.className = [result.className, ...additionalClasses.current].filter(Boolean).join(' ');
        applyMarginInline(element, result.className);
      }
      setSelected((current) => {
        return current ? {
          ...current,
          ...(typeof result.className === 'string' ? { className: result.className } : {}),
          safeToEdit: Boolean(result.safeToEdit),
          refusalReason: result.reason,
          textEditable: result.textEditable,
          textReason: result.textReason,
          propSource: result.propSource,
        } : null;
      });
      requestAnimationFrame(updateSelectedRect);
    } catch {
      setSelected((current) => current ? { ...current, safeToEdit: false, refusalReason: 'Could not inspect this source file.' } : null);
    } finally { setBusy(false); }
  }, [updateSelectedRect]);

  const startInlineEditing = useCallback(() => {
    if (undoUncertainRef.current) { setNotice('Check Undo status before selecting another element.'); return; }
    if (isSyncingRef.current || pendingReviewRef.current) { setNotice(reviewNotice); return; }
    if (!selected || !selectedNodeRef.current) return;
    if (selected.safeToEdit !== true) {
      setWarning(true);
      setNotice(selected.refusalReason || 'Select an editable element first.');
      window.setTimeout(() => setWarning(false), 900);
      return;
    }
    if (selected.textEditable === false) {
      setWarning(true);
      setNotice(selected.textReason || 'This text cannot be edited directly.');
      window.setTimeout(() => setWarning(false), 900);
      return;
    }
    const el = selectedNodeRef.current;
    inlineInitialTextRef.current = el.textContent || '';
    setIsInlineEditing(true);
    el.contentEditable = 'true';
    el.spellcheck = false;
    el.focus();
    try {
      const range = document.createRange();
      range.selectNodeContents(el);
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
    } catch { /* fallback */ }
    requestAnimationFrame(updateSelectedRect);
  }, [selected, updateSelectedRect]);

  const finishInlineEditing = useCallback((save: boolean) => {
    if (!selectedNodeRef.current) {
      setIsInlineEditing(false);
      return;
    }
    const el = selectedNodeRef.current;
    el.contentEditable = 'false';
    setIsInlineEditing(false);
    const newText = (el.textContent || '').trim();
    const oldText = inlineInitialTextRef.current;
    if (save && newText && newText !== oldText) {
      // The verified preview owns the displayed change. Restore the original
      // first so a refusal also restores what was actually in the source.
      el.textContent = oldText;
      setDraftText(newText);
      setSelected((cur) => cur ? { ...cur, textContent: oldText } : null);
      animateSelectionRect(260);
      if (selected && selected.safeToEdit === true) {
        void previewChange({
          kind: 'text',
          filePath: selected.filePath,
          line: Number(selected.line) || undefined,
          column: Number(selected.column) || undefined,
          elementId: selected.id,
          value: newText,
        });
      }
    } else if (!save) {
      el.textContent = oldText;
      setDraftText(oldText);
      setSelected((cur) => cur ? { ...cur, textContent: oldText } : null);
      animateSelectionRect(260);
    }
  }, [animateSelectionRect, previewChange, selected]);

  useEffect(() => {
    if (!isInlineEditing || !selectedNodeRef.current) return;
    const el = selectedNodeRef.current;
    const onInput = () => {
      updateSelectedRect();
      setDraftText(el.textContent || '');
    };
    const onBlur = (e: FocusEvent) => {
      const related = e.relatedTarget as HTMLElement | null;
      if (related?.closest('#slightnudge-ui')) return;
      finishInlineEditing(true);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        finishInlineEditing(true);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        finishInlineEditing(false);
      }
    };
    el.addEventListener('input', onInput);
    el.addEventListener('blur', onBlur);
    el.addEventListener('keydown', onKeyDown);
    return () => {
      el.removeEventListener('input', onInput);
      el.removeEventListener('blur', onBlur);
      el.removeEventListener('keydown', onKeyDown);
    };
  }, [finishInlineEditing, isInlineEditing, updateSelectedRect]);

  const undo = useCallback(async () => {
    if (busy || undoInFlight.current) return;
    if (pendingEdit) { await discardPreview(); return; }
    undoInFlight.current = true;
    setBusy(true); setNotice(null);
    try {
      const target = undoTargets.current.at(-1);
      if (!target) throw new Error('There is no accepted edit from this session to undo.');
      const result = await undoEditAPI(target.filePath, target.context);
      undoUncertainRef.current = !result.success && ['UNDO_UNCERTAIN', 'UNDO_RECOVERY_REQUIRED', 'UNDO_UNKNOWN', 'UNDO_TARGET_CHANGED', 'OUTCOME_SCOPE_MISMATCH'].includes(result.code || '');
      setUndoUncertain(undoUncertainRef.current);
      if (!result.success) throw new Error(result.error || 'Check Undo status before continuing.');
      undoTargets.current.pop();
      setCanUndo(undoTargets.current.length > 0);
      onUndoApplied();
      router.refresh();
      setNotice(result.message || 'Undid the last visual change.');
      selectedNodeRef.current = null;
      setSelected(null);
      window.dispatchEvent(new CustomEvent('slightnudge:selection', { detail: null }));
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Could not undo this edit.'); }
    finally { undoInFlight.current = false; setBusy(false); }
  }, [busy, discardPreview, onUndoApplied, pendingEdit, router, undoTargets]);

  useEffect(() => {
    const onResizeOrScroll = () => updateSelectedRect();
    window.addEventListener('resize', onResizeOrScroll);
    window.addEventListener('scroll', onResizeOrScroll, true);
    return () => { window.removeEventListener('resize', onResizeOrScroll); window.removeEventListener('scroll', onResizeOrScroll, true); };
  }, [updateSelectedRect]);

  useEffect(() => {
    const onLayerSelect = (event: Event) => {
      const detail = (event as CustomEvent<{ filePath: string; line: string; column: string; tagName: string }>).detail;
      if (!active || !detail || pendingReviewRef.current || isSyncingRef.current || busy) return;
      const root = document.querySelector<HTMLElement>('.sn-preview-content');
      const target = root && Array.from(root.querySelectorAll<HTMLElement>('[data-source-file][data-source-line]')).find((element) =>
        element.tagName.toLowerCase() === detail.tagName &&
        element.getAttribute('data-source-file') === detail.filePath &&
        element.getAttribute('data-source-line') === detail.line &&
        (element.getAttribute('data-source-column') || '') === detail.column,
      );
      if (!target) return;
      const sourceNode = target.closest<HTMLElement>('[data-source-file]') || target;
      const source = resolveSource(sourceNode);
      const rect = sourceNode.getBoundingClientRect();
      const info: SelectedElementInfo = {
        tagName: target.tagName.toLowerCase(),
        id: sourceNode.id || undefined,
        className: typeof target.className === 'string' ? target.className : '',
        textContent: sourceNode.textContent || '',
        filePath: source.filePath,
        line: source.line,
        column: source.column,
        rect: { top: rect.top + scrollY, left: rect.left + scrollX, width: rect.width, height: rect.height },
        clickedRect: { top: rect.top + scrollY, left: rect.left + scrollX, width: rect.width, height: rect.height },
        safeToEdit: defaultFilePath || source.filePath?.startsWith('fixtures/') ? true : undefined,
      };
      selectedNodeRef.current = sourceNode;
      originalStyleRef.current = sourceNode.getAttribute('style') || '';

      setDraftText(sourceNode.textContent || '');
      setSelected(info);
      setHoveredRect(null);
      setNotice(null);
      setButtonMode('shell');
      setOpenSection(capabilitiesFor({ tag: info.tagName }).isText ? 'type' : 'layout');
      window.dispatchEvent(new CustomEvent('slightnudge:selection', { detail: { filePath: info.filePath, line: info.line, column: info.column, tagName: info.tagName } }));
      void inspect(sourceNode, info);
    };
    window.addEventListener('slightnudge:select-source', onLayerSelect);
    return () => window.removeEventListener('slightnudge:select-source', onLayerSelect);
  }, [active, busy, defaultFilePath, inspect, pendingEdit, resolveSource]);

  useEffect(() => {
    const onUndo = () => { void undo(); };
    window.addEventListener('slightnudge:undo', onUndo);
    return () => window.removeEventListener('slightnudge:undo', onUndo);
  }, [undo]);

  useEffect(() => {
    if (!active) return;
    const onPointerMove = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target || target.closest('#slightnudge-ui') || !target.closest('.sn-preview-content')) { setHoveredRect(null); return; }
      const rect = target.getBoundingClientRect();
      setHoveredRect({ top: rect.top + scrollY, left: rect.left + scrollX, width: rect.width, height: rect.height });
    };
    const onClick = (event: MouseEvent) => {
      const rawTarget = event.target as HTMLElement | null;
      const target = rawTarget;
      if (!target || target.closest('#slightnudge-ui') || !target.closest('.sn-preview-content')) return;
      if (pendingReviewRef.current || isSyncingRef.current || busy) {
        event.preventDefault(); event.stopPropagation();
        setNotice(reviewNotice);
        return;
      }
      if (isInlineEditing) {
        if (selectedNodeRef.current && (target === selectedNodeRef.current || selectedNodeRef.current.contains(target))) {
          return;
        }
        finishInlineEditing(true);
        event.preventDefault(); event.stopPropagation();
        return;
      }
      event.preventDefault(); event.stopPropagation();
      const sourceNode = target.closest<HTMLElement>('[data-source-file]') || target;
      const targetRect = target.getBoundingClientRect();
      const markerRect = sourceNode.getBoundingClientRect();
      const source = resolveSource(sourceNode);
      const isPlayground = Boolean(defaultFilePath || source.filePath?.startsWith('fixtures/'));
      const info: SelectedElementInfo = {
        tagName: target.tagName.toLowerCase(), id: sourceNode.id || undefined,
        className: typeof target.className === 'string' ? target.className : '',
        textContent: sourceNode.textContent || '',
        filePath: source.filePath, line: source.line, column: source.column,
        rect: { top: markerRect.top + scrollY, left: markerRect.left + scrollX, width: markerRect.width, height: markerRect.height },
        clickedRect: { top: targetRect.top + scrollY, left: targetRect.left + scrollX, width: targetRect.width, height: targetRect.height },
        safeToEdit: isPlayground ? true : undefined,
      };
      selectedNodeRef.current = sourceNode;
      try {
        applyMarginInline(sourceNode, typeof target.className === 'string' ? target.className : '');
      } catch { /* fallback */ }
      originalStyleRef.current = sourceNode.getAttribute('style') || '';

      setDraftText(sourceNode.textContent || '');
      setPendingEdit(null); setSelected(info); setHoveredRect(null); setNotice(null);
      window.dispatchEvent(new CustomEvent('slightnudge:selection', { detail: { filePath: info.filePath, line: info.line, column: info.column, tagName: info.tagName } }));
      setButtonMode('shell');
      setOpenSection(capabilitiesFor({ tag: info.tagName }).isText ? 'type' : 'layout');
      void inspect(sourceNode, info);
    };
    const onDoubleClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target || target.closest('#slightnudge-ui') || !target.closest('.sn-preview-content')) return;
      const sourceNode = target.closest<HTMLElement>('[data-source-file]') || target;
      if (sourceNode === selectedNodeRef.current && capabilitiesFor({ tag: selected?.tagName || '' }).isText) {
        event.preventDefault();
        event.stopPropagation();
        startInlineEditing();
      }
    };
    const onEscapeOrNudge = async (event: KeyboardEvent) => {
      if (isInlineEditing || event.defaultPrevented) return;
      if (event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.closest('input, textarea, select'))) return;
      if (busy) { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') event.preventDefault(); return; }
      if (event.key === 'Escape') {
        if (isDraggingMove || isResizing) return;
        if (pendingEdit) { void discardPreview(); return; }
        setSelected(null); window.dispatchEvent(new CustomEvent('slightnudge:selection', { detail: null })); selectedNodeRef.current = null; originalStyleRef.current = null; setNotice(null); return;
      }
      if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'z') { event.preventDefault(); if (!event.repeat) void undo(); return; }
      if (pendingReviewRef.current || isSyncingRef.current) {
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter'].includes(event.key)) {
          event.preventDefault(); setNotice(reviewNotice);
        }
        return;
      }
      if (event.key === 'Enter' && selected && capabilitiesFor({ tag: selected.tagName, textEditable: selected.textEditable }).toolbar.controls.editText.visible) {
        event.preventDefault();
        startInlineEditing();
        return;
      }
      if (!selected || !selectedNodeRef.current || !['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
      event.preventDefault();
      if (selected.safeToEdit !== true) { setWarning(true); setNotice(selected.refusalReason || 'Select an editable element first.'); window.setTimeout(() => setWarning(false), 900); return; }

      // Alt+Shift+ArrowUp / Alt+Shift+ArrowDown: Move directly to top or bottom
      if (event.altKey && event.shiftKey && event.key === 'ArrowUp') {
        await previewChange({ kind: 'reorder', filePath: selected.filePath, line: Number(selected.line) || undefined, column: Number(selected.column) || undefined, elementId: selected.id, direction: 'top' });
        return;
      }
      if (event.altKey && event.shiftKey && event.key === 'ArrowDown') {
        await previewChange({ kind: 'reorder', filePath: selected.filePath, line: Number(selected.line) || undefined, column: Number(selected.column) || undefined, elementId: selected.id, direction: 'bottom' });
        return;
      }

      // Alt+Arrow: Reorder earlier / later
      if (event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowLeft')) {
        await previewChange({ kind: 'reorder', filePath: selected.filePath, line: Number(selected.line) || undefined, column: Number(selected.column) || undefined, elementId: selected.id, direction: 'earlier' });
        return;
      }
      if (event.altKey && (event.key === 'ArrowDown' || event.key === 'ArrowRight')) {
        await previewChange({ kind: 'reorder', filePath: selected.filePath, line: Number(selected.line) || undefined, column: Number(selected.column) || undefined, elementId: selected.id, direction: 'later' });
        return;
      }

      // Regular Arrow keys: Spacing nudge
      const direction = event.key === 'ArrowRight' ? 'right' : event.key === 'ArrowLeft' ? 'left' : event.key === 'ArrowDown' ? 'down' : 'up';
      await previewChange({ kind: 'nudge', filePath: selected.filePath, line: Number(selected.line) || undefined, column: Number(selected.column) || undefined, elementId: selected.id, direction, stepSize: event.shiftKey ? 'big' : 'normal' });
    };
    document.addEventListener('pointerover', onPointerMove, true);
    document.addEventListener('click', onClick, true);
    document.addEventListener('dblclick', onDoubleClick, true);
    document.addEventListener('keydown', onEscapeOrNudge);
    return () => {
      document.removeEventListener('pointerover', onPointerMove, true);
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('dblclick', onDoubleClick, true);
      document.removeEventListener('keydown', onEscapeOrNudge);
    };
  }, [active, busy, defaultFilePath, discardPreview, finishInlineEditing, inspect, isDraggingMove, isInlineEditing, isResizing, pendingEdit, previewChange, resolveSource, selected, startInlineEditing, undo, updateSelectedRect]);

  async function updateStyle(property: keyof typeof propertyNames, value: string, breakpoint = activeBreakpoint) {
    if (!selected || selected.safeToEdit !== true || !selectedNodeRef.current) return;
    if (property === 'textColor' && !overlayCaps?.inspector.controls.textColor.enabled) return;
    const domEl = selectedNodeRef.current;
    const style = getComputedStyle(domEl);
    const parentStyle = domEl.parentElement ? getComputedStyle(domEl.parentElement) : undefined;
    const changes = property === 'whitespace'
      ? buildWhitespaceStyleChanges(selected.className, value, breakpoint, {
        display: style.display,
        parentDisplay: parentStyle?.display,
        parentFlexDirection: parentStyle?.flexDirection,
        overflowX: style.overflowX || style.overflow,
      })
      : [{ property, value }];
    await previewChange({
      kind: 'style',
      filePath: selected.filePath,
      line: Number(selected.line) || undefined,
      column: Number(selected.column) || undefined,
      elementId: selected.id,
      property,
      value,
      breakpoint,
      ...(changes.length > 1 ? { changes } : {}),
    });
  }

  async function updateText() {
    if (!selected || selected.safeToEdit !== true || !selectedNodeRef.current) return;
    await previewChange({
      kind: 'text',
      filePath: selected.filePath,
      line: Number(selected.line) || undefined,
      column: Number(selected.column) || undefined,
      elementId: selected.id,
      value: draftText,
    });
  }

  const currentFontSize = useMemo(() => {
    if (!selected) return 'text-base';
    return styleOptions.fontSize.find((f) => selected.className.split(/\s+/).includes(f)) || 'text-base';
  }, [selected]);

  const currentFontSizeLabel = useMemo(() => {
    return currentFontSize.replace('text-', '');
  }, [currentFontSize]);

  const stepFontSize = useCallback((delta: number) => {
    if (!selected) return;
    const currentIndex = (styleOptions.fontSize as readonly string[]).indexOf(currentFontSize);
    const validIndex = currentIndex === -1 ? 2 : currentIndex;
    const nextIndex = Math.max(0, Math.min(styleOptions.fontSize.length - 1, validIndex + delta));
    void updateStyle('fontSize', styleOptions.fontSize[nextIndex]);
  }, [currentFontSize, selected, updateStyle]);

  const isBold = useMemo(() => {
    return Boolean(selected?.className.match(/\bfont-(semibold|bold|extrabold|black)\b/));
  }, [selected]);

  const toggleBold = useCallback(() => {
    if (!selected) return;
    void updateStyle('fontWeight', isBold ? 'font-normal' : 'font-bold');
  }, [isBold, selected, updateStyle]);

  const currentAlign = useMemo(() => {
    if (!selected) return 'text-left';
    return selected.className.match(/\btext-(left|center|right)\b/)?.[0] || 'text-left';
  }, [selected]);

  const currentPadding = useMemo(() => {
    if (!selected) return 'p-4';
    return styleOptions.padding.find((p) => selected.className.split(/\s+/).includes(p)) || 'p-4';
  }, [selected]);

  const stepPadding = useCallback((delta: number) => {
    if (!selected) return;
    const currentIndex = (styleOptions.padding as readonly string[]).indexOf(currentPadding);
    const validIndex = currentIndex === -1 ? 4 : currentIndex;
    const nextIndex = Math.max(0, Math.min(styleOptions.padding.length - 1, validIndex + delta));
    void updateStyle('padding', styleOptions.padding[nextIndex]);
  }, [currentPadding, selected, updateStyle]);

  const currentGap = useMemo(() => {
    if (!selected) return 'gap-4';
    return styleOptions.gap.find((g) => selected.className.split(/\s+/).includes(g)) || 'gap-4';
  }, [selected]);

  const stepGap = useCallback((delta: -1 | 1) => {
    if (!selected) return;
    const currentIndex = (styleOptions.gap as readonly string[]).indexOf(currentGap);
    const validIndex = currentIndex === -1 ? 4 : currentIndex;
    const nextIndex = Math.max(0, Math.min(styleOptions.gap.length - 1, validIndex + delta));
    void updateStyle('gap', styleOptions.gap[nextIndex]);
  }, [currentGap, selected, updateStyle]);

  const isButtonElement = Boolean(
    selected && (
      selected.tagName === 'button' ||
      (selected.tagName === 'a' && (selected.className.includes('btn') || selected.className.includes('button') || selected.className.includes('cta') || selected.className.includes('rounded') || selected.className.includes('bg-') || selected.className.includes('px-'))) ||
      selected.className.includes('btn') ||
      selected.className.includes('button')
    )
  );

  const hasPrevSibling = Boolean(selectedNodeRef.current?.previousElementSibling);
  const hasNextSibling = Boolean(selectedNodeRef.current?.nextElementSibling);

  const selectedElementKey = selected ? `${selected.filePath}:${selected.line}:${selected.column || ''}:${selected.tagName}` : '';
  const selectedResizeKey = selected
    ? `${selectedElementKey}:${selected.className}:${Math.round(selected.rect.width)}x${Math.round(selected.rect.height)}:${activeBreakpoint}`
    : '';
  const activeResizeLayout = tailwindVerified !== false && selected?.safeToEdit === true && measuredResize?.elementKey === selectedElementKey
    ? measuredResize.layout
    : undefined;

  useEffect(() => {
    const filePath = selected?.filePath;
    if (!filePath) {
      setTailwindVerified(null);
      return;
    }
    if (Object.hasOwn(tailwindVerifiedRef.current, filePath)) {
      setTailwindVerified(tailwindVerifiedRef.current[filePath]);
      return;
    }
    let cancelled = false;
    setTailwindVerified(null);
    void (async () => {
      try {
        const token = await getClientSessionToken();
        const response = await fetch('/api/slightnudge/responsive', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-slightnudge-token': token },
          body: JSON.stringify({ filePath }),
        });
        const ok = response.ok;
        tailwindVerifiedRef.current[filePath] = ok;
        if (!cancelled) setTailwindVerified(ok);
      } catch {
        if (!cancelled) setTailwindVerified(false);
      }
    })();
    return () => { cancelled = true; };
  }, [selected?.filePath]);

  useEffect(() => {
    const domEl = selectedNodeRef.current;
    if (!selected || !selectedResizeKey || !domEl?.isConnected || selected.safeToEdit !== true || tailwindVerified === false || isResizing) {
      return;
    }
    const style = getComputedStyle(domEl);
    const parentEl = domEl.parentElement;
    const parentStyle = parentEl ? getComputedStyle(parentEl) : undefined;
    const computed: Record<string, string> = {
      display: style.display,
      position: style.position,
      borderRadius: style.borderRadius,
      backgroundColor: style.backgroundColor,
      backgroundImage: style.backgroundImage,
      borderWidth: style.borderWidth,
      borderStyle: style.borderStyle,
      overflow: style.overflow,
      overflowX: style.overflowX,
      boxShadow: style.boxShadow,
      minHeight: style.minHeight,
      maxHeight: style.maxHeight,
      flexBasis: style.flexBasis,
      direction: style.direction,
      parentDisplay: parentStyle?.display || '',
    };
    const baseCaps = capabilitiesFor(
      {
        tag: selected.tagName,
        classes: selected.className,
        rect: selected.rect,
        computed,
        editability: 'static',
        safeToEdit: true,
        textEditable: selected.textEditable,
        textContent: selected.textContent,
        hasNonTextChildren: Array.from(domEl.children).some(child => !/^(span|strong|em|b|i|small|br|wbr)$/i.test(child.tagName)),
      },
      { zoom: getPreviewScale(), activeBreakpoint, usesDrafts: false }
    );
    if (!baseCaps.handles.visible.length) return;
    const probe = buildResizeProbe({
      classes: selected.className,
      width: selected.rect.width,
      tag: selected.tagName,
      archetype: baseCaps.archetype,
      isMedia: baseCaps.isMedia,
      isText: baseCaps.archetype === 'text',
      display: style.display,
      parentDisplay: parentStyle?.display,
      parentFlexDirection: parentStyle?.flexDirection,
      flexBasis: style.flexBasis,
      maxHeight: style.maxHeight,
    });
    const layout = measureHorizontalResizeLayout(domEl, probe);
    if (layout.resize) {
      setMeasuredResize({ elementKey: selectedElementKey, key: selectedResizeKey, layout });
    }
  }, [activeBreakpoint, getPreviewScale, isResizing, selected, selectedElementKey, selectedResizeKey, tailwindVerified]);

  const handleResizeStart = useCallback((dir: ResizeEdge, plan: ResizePlan, e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const domEl = selectedNodeRef.current;
    if (e.button !== 0 || !selected || !domEl || !activeResizeLayout?.resize || pendingReviewRef.current || isSyncingRef.current) return;
    const captureEl = e.currentTarget as HTMLElement;
    try {
      captureEl.setPointerCapture(e.pointerId);
    } catch { /* fallback */ }

    setIsResizing(true);
    const startX = e.clientX;
    const startY = e.clientY;
    const scale = getPreviewScale();
    const initialInlineStyle = domEl.getAttribute('style');
    const startRect = domEl.getBoundingClientRect();
    const startW = domEl.offsetWidth || startRect.width || selected.rect.width;
    const startH = domEl.offsetHeight || startRect.height || selected.rect.height;
    const widthProp = plan.axis === 'width' ? activeResizeLayout.resize.width : undefined;
    const heightProp = plan.axis === 'height' || plan.secondary ? activeResizeLayout.resize.height : undefined;
    const aspectOnly = dir.length > 1 && plan.ratioLocked && !plan.secondary;
    const minW = Math.min(startW, activeResizeLayout.minContentWidth ?? 1);
    const maxW = Math.max(startW, Math.min(activeResizeLayout.availableWidth ?? Infinity, activeResizeLayout.textWidth?.max ?? Infinity, 2048));
    let nextW = startW;
    let nextH = startH;
    let nextCssWidth: number | undefined;
    let nextCssHeight: number | undefined;
    let resizeLimited = false;
    let moved = false;
    domEl.style.setProperty('transition', 'none', 'important');
    const fitResize = createResizePreview(domEl, captureResizePeers(domEl));

    const onPointerMove = (moveEvent: PointerEvent) => {
      if (moveEvent.pointerId !== e.pointerId) return;
      const dx = (moveEvent.clientX - startX) / scale;
      const dy = (moveEvent.clientY - startY) / scale;
      const dragDist = widthProp && (heightProp || aspectOnly) ? Math.hypot(dx, dy) : Math.abs(widthProp ? dx : dy);
      if (dragDist >= 3) moved = true;
      if (!moved) return;

      const solved = solveResize({
        startRect: { left: 0, top: 0, width: startW, height: startH },
        handle: dir,
        pointerDeltaScreen: { x: dx, y: dy },
        constraints: {
          fromCenter: moveEvent.altKey,
          fromCenterX: activeResizeLayout.centered && (dir.includes('e') || dir.includes('w')),
          aspectRatio: aspectOnly || Boolean(widthProp && heightProp && (plan.ratioLocked ? !moveEvent.shiftKey : moveEvent.shiftKey)),
          minWidth: minW,
          maxWidth: maxW,
          minHeight: Math.min(startH, activeResizeLayout.minContentHeight ?? 1),
          maxHeight: heightProp === 'height' && activeResizeLayout.maxHeight !== undefined
            ? Math.max(startH, activeResizeLayout.maxHeight) : undefined,
        },
      });
      const alignStart = Boolean(heightProp && activeResizeLayout.needsStartAlignment);
      const targetW = Math.min(maxW, Math.max(minW, solved.rect.width));
      const targetH = !heightProp && !aspectOnly ? startH : alignStart ? Math.min(solved.rect.height, startH) : Math.max(1, solved.rect.height);
      const cssW = Math.min(2048, Math.max(1, Math.round(targetW - activeResizeLayout.widthInset - (widthProp === 'flexBasis' ? activeResizeLayout.basisOffset ?? 0 : 0))));
      const cssH = Math.min(4096, Math.max(1, Math.round(targetH - (activeResizeLayout.heightInset ?? 0))));
      const fitted = fitResize({
        width: widthProp && { property: widthProp, value: cssW },
        height: heightProp && { property: heightProp, value: cssH },
        centerHorizontally: Boolean(widthProp && activeResizeLayout.needsAutoMargins),
        alignStart,
      });
      resizeLimited = (alignStart && solved.rect.height - startH > 0.5) || fitted.limited;
      nextCssWidth = fitted.cssWidth;
      nextCssHeight = fitted.cssHeight;
      const box = domEl.getBoundingClientRect();
      nextW = domEl.offsetWidth || box.width;
      nextH = domEl.offsetHeight || box.height;
      requestAnimationFrame(updateSelectedRect);
      const dimensions = `${Math.round(nextW)} × ${Math.round(nextH)}`;
      setResizeBadge(resizeLimited ? `${dimensions} · Layout limit` : dimensions);
    };

    const cleanup = (commit: boolean) => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('keydown', onKeyDown, true);
      try {
        captureEl.releasePointerCapture(e.pointerId);
      } catch { /* fallback */ }
      domEl.setAttribute('style', initialInlineStyle ?? '');
      if (initialInlineStyle === null) domEl.removeAttribute('style');

      const widthEdit = commit && moved && widthProp && nextCssWidth !== undefined && Math.abs(nextW - startW) > 0.5
        ? { property: widthProp, value: `${sizePrefixes[widthProp]}-[${nextCssWidth}px]` }
        : undefined;
      const heightEdit = commit && moved && heightProp && nextCssHeight !== undefined && Math.abs(nextH - startH) > 0.5
        ? { property: heightProp, value: `${sizePrefixes[heightProp]}-[${nextCssHeight}px]` }
        : undefined;
      const primary = widthEdit || heightEdit;
      if (commit && !primary && resizeLimited) setNotice(sharedResizeNotice);
      if (primary) {
        const changes: Array<{ property: string; value: string }> = [primary];
        if (widthEdit && activeResizeLayout.needsAutoMargins && !/\b(mx-auto|m-auto)\b/.test(selected.className)) {
          changes.push({ property: 'marginInline', value: 'mx-auto' });
        }
        if (heightEdit && activeResizeLayout.needsStartAlignment) {
          changes.push({ property: 'alignSelf', value: 'self-start' });
        }
        void previewChange({
          kind: 'style',
          filePath: selected.filePath,
          line: Number(selected.line) || undefined,
          column: Number(selected.column) || undefined,
          elementId: selected.id,
          ...primary,
          breakpoint: activeBreakpoint,
          ...(changes.length > 1 ? { changes } : {}),
          ...(widthEdit && heightEdit ? { resizePair: heightEdit } : {}),
        });
      }
      setIsResizing(false);
      setResizeBadge(null);
      setResizeDelta({ w: 0, h: 0 });
      requestAnimationFrame(updateSelectedRect);
    };

    const onPointerUp = (event: PointerEvent) => {
      if (event.pointerId !== e.pointerId) return;
      onPointerMove(event);
      cleanup(true);
    };
    const onPointerCancel = (event: PointerEvent) => {
      if (event.pointerId === e.pointerId) cleanup(false);
    };
    const onBlur = () => cleanup(false);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopImmediatePropagation();
      cleanup(false);
    };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
    window.addEventListener('blur', onBlur);
    window.addEventListener('keydown', onKeyDown, true);
  }, [activeBreakpoint, activeResizeLayout, getPreviewScale, previewChange, selected, updateSelectedRect]);

  const handleMoveDragStart = useCallback((e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!selected || !selectedNodeRef.current) return;

    const startX = e.clientX;
    const startY = e.clientY;
    const el = selectedNodeRef.current;
    const parent = el.parentElement;
    if (!parent) return;

    setIsDraggingMove(true);
    setMoveNotice(null);
    setDragCursor({ x: e.clientX, y: e.clientY });

    const allSiblings = Array.from(parent.children) as HTMLElement[];
    const currentIndex = allSiblings.indexOf(el);
    if (currentIndex === -1 || allSiblings.length <= 1) {
      setMoveNotice(`Cannot reorder: this element is the only child in <${parent.tagName.toLowerCase()}>.`);
      const cleanupOnly = () => {
        window.removeEventListener('pointerup', cleanupOnly);
        window.removeEventListener('pointercancel', cleanupOnly);
        setIsDraggingMove(false);
        setDragCursor(null);
        setDropIndicator(null);
        setMoveNotice(null);
      };
      window.addEventListener('pointerup', cleanupOnly);
      window.addEventListener('pointercancel', cleanupOnly);
      return;
    }

    const elRect = el.getBoundingClientRect();
    const parentRect = parent.getBoundingClientRect();
    const siblingRects = allSiblings.map((s) => s.getBoundingClientRect());

    // Classify flow axis, reverse/RTL semantics, and unsupported layout constraints via lib/editor/geometry
    const pStyle = window.getComputedStyle(parent);
    const cStyle = window.getComputedStyle(el);
    const normalizeDisplay = (d: string): CssDisplay => {
      if (d === 'inline-grid') return 'inline-grid';
      if (d.includes('grid')) return 'grid';
      if (d === 'inline-flex') return 'inline-flex';
      if (d.includes('flex')) return 'flex';
      if (d === 'inline-block') return 'inline-block';
      if (d === 'inline') return 'inline';
      if (d === 'contents') return 'contents';
      if (d === 'none') return 'none';
      return 'block';
    };
    const normalizePosition = (p: string): CssPosition =>
      p === 'relative' || p === 'absolute' || p === 'fixed' || p === 'sticky' ? p : 'static';

    const parentDesc: ParentLayoutDescriptor = {
      display: normalizeDisplay(pStyle.display),
      position: normalizePosition(pStyle.position),
      rect: { left: parentRect.left, top: parentRect.top, width: parentRect.width, height: parentRect.height },
      flexDirection: (['row', 'row-reverse', 'column', 'column-reverse'].includes(pStyle.flexDirection)
        ? pStyle.flexDirection
        : 'row') as FlexDirection,
      flexWrap: (['nowrap', 'wrap', 'wrap-reverse'].includes(pStyle.flexWrap)
        ? pStyle.flexWrap
        : 'nowrap') as FlexWrap,
      direction: (pStyle.direction === 'rtl' ? 'rtl' : 'ltr') as WritingDirection,
      writingMode: (['vertical-rl', 'vertical-lr'].includes(pStyle.writingMode)
        ? pStyle.writingMode
        : 'horizontal-tb') as WritingMode,
    };
    const childDesc: ChildLayoutDescriptor = {
      index: currentIndex,
      display: normalizeDisplay(cStyle.display),
      position: normalizePosition(cStyle.position),
      rect: { left: elRect.left, top: elRect.top, width: elRect.width, height: elRect.height },
    };
    const sibDescs: FlowSiblingDescriptor[] = siblingRects.map((sr, idx) => ({
      index: idx,
      display: normalizeDisplay(window.getComputedStyle(allSiblings[idx]).display),
      position: normalizePosition(window.getComputedStyle(allSiblings[idx]).position),
      rect: { left: sr.left, top: sr.top, width: sr.width, height: sr.height },
    }));

    const isGrid = parentDesc.display === 'grid' || parentDesc.display === 'inline-grid';
    const isFlexWrap = (parentDesc.display === 'flex' || parentDesc.display === 'inline-flex') && parentDesc.flexWrap !== 'nowrap';
    const elCenter = { x: elRect.left + elRect.width / 2, y: elRect.top + elRect.height / 2 };
    const probeHoriz = classifyOverlayFlowIntent({
      parent: parentDesc,
      child: childDesc,
      siblings: sibDescs,
      gesture: { kind: 'move', from: elCenter, to: { x: elCenter.x + 120, y: elCenter.y } },
    });
    const probeVert = classifyOverlayFlowIntent({
      parent: parentDesc,
      child: childDesc,
      siblings: sibDescs,
      gesture: { kind: 'move', from: elCenter, to: { x: elCenter.x, y: elCenter.y + 120 } },
    });

    let isHorizontal = false;
    let isReverseVisual = false;
    if (probeHoriz.kind === 'reorder-in-flow' && probeHoriz.axis === 'horizontal') {
      isHorizontal = true;
      isReverseVisual = probeHoriz.visualDirection === 'reverse';
    } else if (probeVert.kind === 'reorder-in-flow' && probeVert.axis === 'vertical') {
      isHorizontal = false;
      isReverseVisual = probeVert.visualDirection === 'reverse';
    } else if (parentDesc.display.includes('flex') && !parentDesc.flexDirection?.startsWith('column')) {
      isHorizontal = true;
      isReverseVisual = parentDesc.flexDirection === 'row-reverse' ? parentDesc.direction !== 'rtl' : parentDesc.direction === 'rtl';
    } else if (allSiblings.length >= 2) {
      const s0 = siblingRects[0];
      const s1 = siblingRects[1];
      if (Math.abs(s1.left - s0.left) > Math.abs(s1.top - s0.top) + 20) {
        isHorizontal = true;
      }
    }

    // Pre-calculate exact resting slot rects for all permutation slots in page coordinates
    const slotRestingRects = new Map<number, { top: number; left: number; width: number; height: number }>();
    const startScrollX = window.scrollX;
    const startScrollY = window.scrollY;
    for (let k = 0; k < allSiblings.length; k++) {
      const order = [...allSiblings];
      const [moved] = order.splice(currentIndex, 1);
      order.splice(k, 0, moved);
      order.forEach((c) => parent.appendChild(c));
      const r = el.getBoundingClientRect();
      slotRestingRects.set(k, {
        top: r.top + startScrollY,
        left: r.left + startScrollX,
        width: r.width,
        height: r.height,
      });
    }
    // Restore original DOM order immediately
    allSiblings.forEach((c) => parent.appendChild(c));

    // Initialize FLIP smooth transitions on all siblings and dragged element (220ms)
    allSiblings.forEach((s) => {
      s.style.transition = 'transform 220ms cubic-bezier(0.25, 0.1, 0.25, 1)';
    });
    el.style.transition = 'transform 220ms cubic-bezier(0.25, 0.1, 0.25, 1)';

    let currentDropDirection: 'earlier' | 'later' | 'top' | 'bottom' | 'nudge-up' | 'nudge-down' | 'nudge-left' | 'nudge-right' | null = null;
    let currentDropTargetIndex: number | undefined = undefined;
    let lastAppliedSlot = currentIndex;

    const resetTransforms = (smooth = true) => {
      lastAppliedSlot = currentIndex;
      if (smooth) {
        el.style.transition = 'transform 220ms cubic-bezier(0.25, 0.1, 0.25, 1)';
        el.style.transform = '';
        allSiblings.forEach((s) => {
          s.style.transition = 'transform 220ms cubic-bezier(0.25, 0.1, 0.25, 1)';
          s.style.transform = '';
        });
      } else {
        el.style.transition = '';
        el.style.transform = '';
        allSiblings.forEach((s) => {
          s.style.transition = '';
          s.style.transform = '';
        });
      }
      setMoveShift(null);
    };

    const onPointerMove = (moveEvent: PointerEvent) => {
      const cursorX = moveEvent.clientX;
      const cursorY = moveEvent.clientY;
      setDragCursor({ x: cursorX, y: cursorY });

      const scale = getPreviewScale();
      const rawDx = cursorX - startX;
      const rawDy = cursorY - startY;
      const dx = rawDx / scale;
      const dy = rawDy / scale;

      // STEP 1e: Refuse 2D grid and wrapping layouts cleanly
      if (isGrid || isFlexWrap) {
        resetTransforms(false);
        currentDropDirection = null;
        currentDropTargetIndex = undefined;
        setDropIndicator(null);
        setMoveNotice('Grid and wrapping layouts do not support drag reordering yet.');
        return;
      }

      // 1. Container boundary check with comfortable tolerance (120-160px)
      if (!isHorizontal) {
        const isFarOutsideX = cursorX < parentRect.left - 100 || cursorX > parentRect.right + 100;
        const isFarOutsideY = cursorY < parentRect.top - 160 || cursorY > parentRect.bottom + 160;
        if (isFarOutsideX || isFarOutsideY) {
          resetTransforms(false);
          currentDropDirection = null;
          currentDropTargetIndex = undefined;
          let redTop = elRect.top + window.scrollY;
          let redLeft = elRect.left + window.scrollX;
          let redWidth: number | undefined = elRect.width;
          let redHeight: number | undefined = 3;
          let orientation: 'horizontal' | 'vertical' = 'horizontal';

          if (cursorX < parentRect.left - 100) {
            orientation = 'vertical';
            redLeft = parentRect.left + window.scrollX - 2;
            redTop = parentRect.top + window.scrollY;
            redWidth = undefined;
            redHeight = parentRect.height;
          } else if (cursorX > parentRect.right + 100) {
            orientation = 'vertical';
            redLeft = parentRect.right + window.scrollX + 2;
            redTop = parentRect.top + window.scrollY;
            redWidth = undefined;
            redHeight = parentRect.height;
          } else if (cursorY < parentRect.top - 160) {
            redTop = parentRect.top + window.scrollY - 2;
            redLeft = parentRect.left + window.scrollX;
            redWidth = parentRect.width;
          } else {
            redTop = parentRect.bottom + window.scrollY + 2;
            redLeft = parentRect.left + window.scrollX;
            redWidth = parentRect.width;
          }

          setDropIndicator({
            direction: 'invalid',
            isInvalid: true,
            orientation,
            top: redTop,
            left: redLeft,
            width: redWidth,
            height: redHeight,
          });
          setMoveNotice(`Cannot move outside <${parent.tagName.toLowerCase()}>`);
          return;
        }
      } else {
        const isFarOutsideY = cursorY < parentRect.top - 100 || cursorY > parentRect.bottom + 100;
        const isFarOutsideX = cursorX < parentRect.left - 160 || cursorX > parentRect.right + 160;
        if (isFarOutsideX || isFarOutsideY) {
          resetTransforms(false);
          currentDropDirection = null;
          currentDropTargetIndex = undefined;
          setDropIndicator({
            direction: 'invalid',
            isInvalid: true,
            orientation: isFarOutsideX ? 'vertical' : 'horizontal',
            top: elRect.top + window.scrollY,
            left: elRect.left + window.scrollX,
            width: elRect.width,
            height: elRect.height,
          });
          setMoveNotice(`Cannot move outside <${parent.tagName.toLowerCase()}>`);
          return;
        }
      }

      // 2. Orthogonal drag warning only when gesture is predominantly perpendicular (>1.8x and >60px)
      if (!isHorizontal && Math.abs(dx) > Math.abs(dy) * 1.8 && Math.abs(dx) > 60) {
        resetTransforms(false);
        currentDropDirection = null;
        currentDropTargetIndex = undefined;
        const isLeft = dx < 0;
        setDropIndicator({
          direction: 'invalid',
          orientation: 'vertical',
          isInvalid: true,
          top: elRect.top + window.scrollY,
          left: isLeft ? elRect.left + window.scrollX - 3 : elRect.right + window.scrollX + 2,
          height: elRect.height,
        });
        setMoveNotice(isLeft ? 'No space: cannot move left in vertical layout' : 'No space: cannot move right in vertical layout');
        return;
      }
      if (isHorizontal && Math.abs(dy) > Math.abs(dx) * 1.8 && Math.abs(dy) > 60) {
        resetTransforms(false);
        currentDropDirection = null;
        currentDropTargetIndex = undefined;
        const isUp = dy < 0;
        setDropIndicator({
          direction: 'invalid',
          orientation: 'horizontal',
          isInvalid: true,
          top: isUp ? elRect.top + window.scrollY - 3 : elRect.bottom + window.scrollY + 2,
          left: elRect.left + window.scrollX,
          width: elRect.width,
        });
        setMoveNotice(isUp ? 'No space: cannot move up in horizontal layout' : 'No space: cannot move down in horizontal layout');
        return;
      }

      const isAltDrag = Boolean(moveEvent.altKey);

      if (isAltDrag) {
        // Option A: Alt+Drag = Spacing nudge along gesture axis
        const isPredominantlyHorizontal = Math.abs(dx) > Math.abs(dy);
        const nudgeDisp = isPredominantlyHorizontal ? dx : dy;
        if (Math.abs(nudgeDisp) >= 4) {
          allSiblings.forEach((s) => {
            if (s !== el) s.style.transform = '';
          });
          let dir: 'nudge-up' | 'nudge-down' | 'nudge-left' | 'nudge-right';
          let noticeText = '';
          if (!isPredominantlyHorizontal) {
            dir = dy < 0 ? 'nudge-up' : 'nudge-down';
            const snappedStep = Math.abs(dy) >= 16 ? 16 : 4;
            const visualDy = dy < 0 ? -snappedStep : snappedStep;
            noticeText = dy < 0 ? `Alt+Drag: release to nudge up (-${snappedStep}px)` : `Alt+Drag: release to nudge down (+${snappedStep}px)`;
            el.style.transform = `translate3d(0, ${visualDy}px, 0)`;
            setMoveShift({ x: 0, y: visualDy });
            currentDropTargetIndex = snappedStep;
          } else {
            dir = dx < 0 ? 'nudge-left' : 'nudge-right';
            const snappedStep = Math.abs(dx) >= 16 ? 16 : 4;
            const visualDx = dx < 0 ? -snappedStep : snappedStep;
            noticeText = dx < 0 ? `Alt+Drag: release to nudge left (-${snappedStep}px)` : `Alt+Drag: release to nudge right (+${snappedStep}px)`;
            el.style.transform = `translate3d(${visualDx}px, 0, 0)`;
            setMoveShift({ x: visualDx, y: 0 });
            currentDropTargetIndex = snappedStep;
          }
          currentDropDirection = dir;
          setDropIndicator(null);
          setMoveNotice(noticeText);
          return;
        } else {
          resetTransforms(true);
          currentDropDirection = null;
          currentDropTargetIndex = undefined;
          setDropIndicator(null);
          setMoveNotice('Alt+Drag: drag to adjust spacing');
          return;
        }
      }

      // Option A: Normal Drag = Reorder Only
      const primaryDisp = isHorizontal ? dx : dy;
      if (Math.abs(primaryDisp) < 4) {
        resetTransforms(true);
        currentDropDirection = null;
        currentDropTargetIndex = undefined;
        setDropIndicator(null);
        setMoveNotice(null);
        return;
      }

      // STEP 1b: Boundary thresholding: <25px leaves unchanged, >=25px swaps by 1 place
      let targetSlot = currentIndex;
      const stepThreshold = 25;
      const signedDisp = isHorizontal ? rawDx : rawDy;
      const logicalDisp = isReverseVisual ? -signedDisp : signedDisp;
      const stepSize = isHorizontal ? 220 : 120;

      if (logicalDisp >= stepThreshold) {
        const steps = Math.min(allSiblings.length - 1 - currentIndex, Math.floor((logicalDisp - stepThreshold) / stepSize) + 1);
        targetSlot = currentIndex + steps;
      } else if (logicalDisp <= -stepThreshold) {
        const steps = Math.min(currentIndex, Math.floor((-logicalDisp - stepThreshold) / stepSize) + 1);
        targetSlot = currentIndex - steps;
      }

      if (targetSlot === currentIndex) {
        // Dragging less than boundary: leaves order unchanged and no sibling moves
        if (lastAppliedSlot !== currentIndex) {
          lastAppliedSlot = currentIndex;
          allSiblings.forEach((s) => {
            if (s !== el) {
              s.style.transition = 'transform 200ms linear';
              s.style.transform = '';
            }
          });
        }
        if (isHorizontal) {
          el.style.transform = `translate3d(${dx}px, 0, 0)`;
          setMoveShift({ x: rawDx, y: 0 });
        } else {
          el.style.transform = `translate3d(0, ${dy}px, 0)`;
          setMoveShift({ x: 0, y: rawDy });
        }
        currentDropDirection = null;
        currentDropTargetIndex = undefined;
        if (primaryDisp < -10 && currentIndex === 0) {
          setDropIndicator({
            direction: 'invalid',
            orientation: isHorizontal ? 'vertical' : 'horizontal',
            isInvalid: true,
            top: isHorizontal ? elRect.top + window.scrollY : elRect.top + window.scrollY - 3,
            left: isHorizontal ? elRect.left + window.scrollX - 3 : elRect.left + window.scrollX,
            width: isHorizontal ? undefined : elRect.width,
            height: isHorizontal ? elRect.height : undefined,
          });
          setMoveNotice(isHorizontal ? 'No space: already leftmost element in container' : 'No space: already first element in container');
        } else if (primaryDisp > 10 && currentIndex === allSiblings.length - 1) {
          setDropIndicator({
            direction: 'invalid',
            orientation: isHorizontal ? 'vertical' : 'horizontal',
            isInvalid: true,
            top: isHorizontal ? elRect.top + window.scrollY : elRect.bottom + window.scrollY + 3,
            left: isHorizontal ? elRect.right + window.scrollX + 3 : elRect.left + window.scrollX,
            width: isHorizontal ? undefined : elRect.width,
            height: isHorizontal ? elRect.height : undefined,
          });
          setMoveNotice(isHorizontal ? 'No space: already rightmost element in container' : 'No space: already last element in container');
        } else {
          setDropIndicator(null);
          setMoveNotice(null);
        }
        return;
      }

      let direction: 'earlier' | 'later' | 'top' | 'bottom';
      if (targetSlot === 0) {
        direction = 'top';
      } else if (targetSlot === allSiblings.length - 1) {
        direction = 'bottom';
      } else if (targetSlot < currentIndex) {
        direction = 'earlier';
      } else {
        direction = 'later';
      }

      // STEP 1c: FLIP smooth displacement of non-dragged siblings
      if (targetSlot !== lastAppliedSlot) {
        lastAppliedSlot = targetSlot;
        for (let j = 0; j < allSiblings.length; j++) {
          if (j === currentIndex) continue;
          const sib = allSiblings[j];
          if (targetSlot > currentIndex && j > currentIndex && j <= targetSlot) {
            // Sibling j glides up/left into slot j - 1
            const prevR = siblingRects[j - 1];
            const currR = siblingRects[j];
            const sX = isHorizontal ? (prevR.left - currR.left) / scale : 0;
            const sY = isHorizontal ? 0 : (prevR.top - currR.top) / scale;
            const dist = isHorizontal ? Math.abs(prevR.left - currR.left) : Math.abs(prevR.top - currR.top);
            const dur = Math.max(220, Math.min(2500, Math.round(dist / 0.14)));
            sib.style.transition = `transform ${dur}ms linear`;
            sib.style.transform = `translate3d(${sX}px, ${sY}px, 0)`;
          } else if (targetSlot < currentIndex && j >= targetSlot && j < currentIndex) {
            // Sibling j glides down/right into slot j + 1
            const nextR = siblingRects[j + 1];
            const currR = siblingRects[j];
            const sX = isHorizontal ? (nextR.left - currR.left) / scale : 0;
            const sY = isHorizontal ? 0 : (nextR.top - currR.top) / scale;
            const dist = isHorizontal ? Math.abs(nextR.left - currR.left) : Math.abs(nextR.top - currR.top);
            const dur = Math.max(220, Math.min(2500, Math.round(dist / 0.14)));
            sib.style.transition = `transform ${dur}ms linear`;
            sib.style.transform = `translate3d(${sX}px, ${sY}px, 0)`;
          } else {
            sib.style.transition = 'transform 200ms linear';
            sib.style.transform = 'translate3d(0, 0, 0)';
          }
        }
      }

      const targetRect = siblingRects[targetSlot];
      if (isHorizontal) {
        el.style.transform = `translate3d(${dx}px, 0, 0)`;
        setMoveShift({ x: rawDx, y: 0 });
      } else {
        el.style.transform = `translate3d(0, ${dy}px, 0)`;
        setMoveShift({ x: 0, y: rawDy });
      }

      // Drop line shows exactly where the element will land (within 2px)
      const resting = slotRestingRects.get(targetSlot);
      const topCoord = resting ? resting.top : targetRect.top + startScrollY;
      const leftCoord = resting ? resting.left : targetRect.left + startScrollX;
      const widthCoord = resting ? resting.width : targetRect.width;
      const heightCoord = resting ? resting.height : targetRect.height;

      if (!isHorizontal) {
        setDropIndicator({
          direction,
          orientation: 'horizontal',
          isInvalid: false,
          top: topCoord,
          left: leftCoord,
          width: widthCoord,
        });
      } else {
        setDropIndicator({
          direction,
          orientation: 'vertical',
          isInvalid: false,
          top: topCoord,
          left: leftCoord,
          height: heightCoord,
        });
      }

      currentDropDirection = direction;
      currentDropTargetIndex = targetSlot;

      if (direction === 'top') {
        setMoveNotice(`Move to top (slot 1 of ${allSiblings.length})`);
      } else if (direction === 'bottom') {
        setMoveNotice(`Move to bottom (slot ${allSiblings.length} of ${allSiblings.length})`);
      } else {
        setMoveNotice(`Move to slot ${targetSlot + 1} of ${allSiblings.length}`);
      }
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', cleanup);
      window.removeEventListener('pointercancel', cleanup);
      window.removeEventListener('keydown', onKeyDown);
      setIsDraggingMove(false);
      setDragCursor(null);
      setDropIndicator(null);
      setMoveNotice(null);
      setMoveShift(null);

      const directionToApply = currentDropDirection;
      const targetIndexToApply = currentDropTargetIndex;
      if (!directionToApply) {
        resetTransforms(true);
      }

      if (directionToApply && selected) {
        if (directionToApply.startsWith('nudge-')) {
          const dir = directionToApply === 'nudge-up' ? 'up' : directionToApply === 'nudge-down' ? 'down' : directionToApply === 'nudge-left' ? 'left' : 'right';
          const dispPx = Math.abs(currentDropTargetIndex ?? 4);
          void previewChange({
            kind: 'nudge',
            filePath: selected.filePath,
            line: Number(selected.line) || undefined,
            column: Number(selected.column) || undefined,
            elementId: selected.id,
            direction: dir,
            stepSize: dispPx >= 16 ? 'big' : 'normal',
          }).finally(() => {
            resetTransforms(false);
            requestAnimationFrame(updateSelectedRect);
          });
        } else {
          void previewChange({
            kind: 'reorder',
            filePath: selected.filePath,
            line: Number(selected.line) || undefined,
            column: Number(selected.column) || undefined,
            elementId: selected.id,
            tagName: selected.tagName,
            className: selected.className,
            direction: directionToApply,
            targetIndex: targetIndexToApply,
          }).finally(() => {
            resetTransforms(false);
            requestAnimationFrame(updateSelectedRect);
          });
        }
      } else {
        requestAnimationFrame(updateSelectedRect);
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        currentDropDirection = null;
        currentDropTargetIndex = undefined;
        cleanup();
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', cleanup);
    window.addEventListener('pointercancel', cleanup);
    window.addEventListener('keydown', onKeyDown, true);
    return;
  }, [previewChange, selected, updateSelectedRect]);

  const hudPlacement = useMemo(() => {
    if (!selected || !selectedNodeRef.current) return { top: 12, left: 12 };
    const el = selectedNodeRef.current;
    const prevSibling = el.previousElementSibling as HTMLElement | null;
    let gapAbove = Number.NEGATIVE_INFINITY;
    if (prevSibling) {
      const prevRect = prevSibling.getBoundingClientRect();
      gapAbove = selected.rect.top - (prevRect.bottom + window.scrollY);
    } else {
      const parent = el.parentElement;
      if (parent) {
        const parentRect = parent.getBoundingClientRect();
        gapAbove = selected.rect.top - (parentRect.top + window.scrollY);
      }
    }
    let top: number;
    if (selected.rect.top >= 60 && gapAbove >= 48) {
      top = selected.rect.top - 46;
    } else {
      const section = el.closest('section');
      const safeTop = section ? section.getBoundingClientRect().top + window.scrollY + 12 : 12;
      top = Math.max(12, Math.min(safeTop, selected.rect.top - 52));
    }
    const left = Math.max(12, selected.rect.left);
    return { top, left };
  }, [selected]);

  const viewportWidth = typeof window === 'undefined' ? 1280 : window.innerWidth;
  const inspectorInset = viewportWidth <= 700 ? 0 : viewportWidth <= 1100 ? 294 : 326;
  const hudWidthLimit = viewportWidth <= 700 ? Math.max(240, viewportWidth - 24) : Math.min(420, viewportWidth * 0.25);
  const hudLeft = Math.min(
    Math.max(12, selected?.rect.left ?? 12),
    Math.max(12, viewportWidth - inspectorInset - hudWidthLimit - 12),
  );

  const guardReviewInteraction = (event: React.SyntheticEvent) => {
    if (!pendingReviewRef.current && !isSyncingRef.current) return;
    const target = event.target as HTMLElement;
    if (target.closest('.sn-pending-dock')) return;
    if ('key' in event && event.key === 'Tab') return;
    event.preventDefault(); event.stopPropagation();
    setNotice(reviewNotice);
  };

  const overlayNode = selectedNodeRef.current?.isConnected ? selectedNodeRef.current : null;
  const overlayStyle = overlayNode ? getComputedStyle(overlayNode) : null;
  const overlayParent = overlayNode?.parentElement ?? null;
  const overlayParentStyle = overlayParent ? getComputedStyle(overlayParent) : null;
  const overlayCaps = selected
    ? capabilitiesFor(
      {
        tag: selected.tagName,
        classes: selected.className,
        rect: selected.rect,
        computed: overlayStyle ? {
          display: overlayStyle.display,
          position: overlayStyle.position,
          borderRadius: overlayStyle.borderRadius,
          backgroundColor: overlayStyle.backgroundColor,
          backgroundImage: overlayStyle.backgroundImage,
          borderWidth: overlayStyle.borderWidth,
          borderStyle: overlayStyle.borderStyle,
          overflow: overlayStyle.overflow,
          overflowX: overlayStyle.overflowX,
          boxShadow: overlayStyle.boxShadow,
          minHeight: overlayStyle.minHeight,
          maxHeight: overlayStyle.maxHeight,
          direction: overlayStyle.direction,
          parentDisplay: overlayParentStyle?.display,
        } : undefined,
        parentLayout: overlayParent && overlayParentStyle ? {
          display: overlayParentStyle.display,
          flexDirection: overlayParentStyle.flexDirection,
          position: overlayParentStyle.position,
          rect: overlayParent.getBoundingClientRect(),
        } : undefined,
        editability: selected.safeToEdit === false ? 'readonly' : 'static',
        safeToEdit: selected.safeToEdit,
        refusalReason: selected.refusalReason,
        textEditable: selected.textEditable,
        textContent: selected.textContent,
        hasNonTextChildren: Array.from(overlayNode?.children ?? []).some(child => !/^(span|strong|em|b|i|small|br|wbr)$/i.test(child.tagName)),
        resizeMeasurement: activeResizeLayout?.resize,
      },
      {
        zoom: getPreviewScale(),
        activeBreakpoint,
        usesDrafts: false,
        requireResizeMeasurement: true,
      }
    )
    : null;

  const HANDLE_COORDS: Record<string, { left: string; top: string; label: string; cursor: string }> = {
    nw: { left: '0%', top: '0%', label: 'Resize from top left', cursor: 'nwse-resize' },
    n: { left: '50%', top: '0%', label: 'Resize from top', cursor: 'ns-resize' },
    ne: { left: '100%', top: '0%', label: 'Resize from top right', cursor: 'nesw-resize' },
    e: { left: '100%', top: '50%', label: 'Resize width from right', cursor: 'ew-resize' },
    se: { left: '100%', top: '100%', label: 'Resize from bottom right', cursor: 'nwse-resize' },
    s: { left: '50%', top: '100%', label: 'Resize height from bottom', cursor: 'ns-resize' },
    sw: { left: '0%', top: '100%', label: 'Resize from bottom left', cursor: 'nesw-resize' },
    w: { left: '0%', top: '50%', label: 'Resize width from left', cursor: 'ew-resize' },
  };

  return <div id="slightnudge-ui" onPointerDownCapture={guardReviewInteraction} onClickCapture={guardReviewInteraction} onKeyDownCapture={guardReviewInteraction}>
    {active && hoveredRect && !selected && <div className="sn-hover-outline" style={{ top: hoveredRect.top, left: hoveredRect.left, width: hoveredRect.width, height: hoveredRect.height }} aria-hidden="true" />}
    {selected && (
      <div
        id="slightnudge-selected-box"
        data-sn-selection-box="true"
        data-sn-file={selected.filePath}
        data-sn-line={String(selected.line)}
        data-sn-col={String(selected.column || '')}
        data-sn-tag={selected.tagName}
        data-sn-id={selected.id || undefined}
        data-sn-archetype={overlayCaps?.archetype}
        data-resize-measured={activeResizeLayout?.resize ? 'true' : undefined}
        className={`sn-selection-outline ${warning ? 'is-warning' : ''} ${isInlineEditing ? 'is-editing' : ''} ${isDraggingMove ? 'is-dragging' : ''} ${dropIndicator?.isInvalid ? 'is-invalid-drop' : ''}`}
        style={{
          top: selected.rect.top,
          left: selected.rect.left,
          width: selected.rect.width,
          height: selected.rect.height,
          transform: moveShift ? `translate3d(${moveShift.x}px, ${moveShift.y}px, 0)` : undefined,
          transition: isResizing ? 'none' : 'transform 0.22s cubic-bezier(0.16, 1, 0.3, 1), all 0.24s cubic-bezier(0.16, 1, 0.3, 1)',
        }}
        aria-hidden="true"
      >
        {overlayCaps?.move.anchorVisible && !isInlineEditing && (
          <div
            data-sn-move-anchor="true"
            data-move-placement={selected.rect.top < 42 ? 'below' : 'above'}
            className={`sn-drag-move-bar ${isDraggingMove ? 'is-dragging' : ''} ${dropIndicator?.isInvalid ? 'is-invalid' : ''}`}
            onPointerDown={handleMoveDragStart}
            title="Drag to swap order with siblings (or use Arrow keys to nudge margin)"
          >
            <GripVertical size={11} /> Move
            {moveNotice && !isDraggingMove && <span className={`sn-move-feedback-badge ${dropIndicator?.isInvalid ? 'is-invalid' : ''}`}>{moveNotice}</span>}
          </div>
        )}
        {!isInlineEditing && !isDraggingMove && overlayCaps && overlayCaps.handles.visible.map((dir) => {
          const meta = HANDLE_COORDS[dir];
          const plan = overlayCaps.handles.plans[dir];
          if (!meta || !plan) return null;
          return (
            <button
              key={dir}
              type="button"
              data-handle-dir={dir}
              data-resize-handle={dir}
              aria-label={meta.label}
              title={meta.label}
              disabled={!overlayCaps.handles.enabled}
              className={`sn-resize-handle ${isResizing ? 'is-resizing' : ''}`}
              style={{ left: meta.left, top: meta.top, cursor: meta.cursor }}
              onPointerDown={(e) => handleResizeStart(dir, plan, e)}
              onClick={(e) => e.stopPropagation()}
            >
              <span className="sn-handleDot" />
            </button>
          );
        })}
        {resizeBadge && <div className="sn-resize-badge">{resizeBadge}</div>}
      </div>
    )}

    {dropIndicator && (
      <div
        className={`sn-drop-line ${dropIndicator.isInvalid ? 'is-invalid' : ''} ${dropIndicator.orientation === 'vertical' ? 'is-vertical' : ''}`}
        style={{
          top: dropIndicator.top,
          left: dropIndicator.left,
          width: dropIndicator.width,
          height: dropIndicator.height,
        }}
        aria-hidden="true"
      />
    )}

    {selected && isDraggingMove && dragCursor && (
      <div
        className={`sn-drag-ghost-chip ${dropIndicator?.isInvalid ? 'is-invalid' : ''}`}
        style={{
          position: 'fixed',
          left: `${dragCursor.x + 14}px`,
          top: `${dragCursor.y + 14}px`,
        }}
        aria-hidden="true"
      >
        <GripVertical size={12} />
        <span>Move &lt;{selected.tagName}&gt;</span>
        {moveNotice && <span className={`sn-move-feedback-badge ${dropIndicator?.isInvalid ? 'is-invalid' : ''}`}>{moveNotice}</span>}
      </div>
    )}

    {selected && selected.safeToEdit !== false && (
      <div
        className="sn-canvas-hud"
        style={{
          top: `${hudPlacement.top}px`,
          left: `${hudLeft}px`,
          opacity: isDraggingMove ? 0 : 1,
          pointerEvents: isDraggingMove ? 'none' : 'auto',
          transition: isResizing || isDraggingMove ? 'none' : 'top 0.24s cubic-bezier(0.16, 1, 0.3, 1), left 0.24s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.15s',
        }}
      >
        <div className="sn-hud-badge" title={`HTML Tag: <${selected.tagName}>`}>
          <span className="sn-hud-tag-bracket">&lt;</span>
          <span className="sn-hud-tag-name">{selected.tagName}</span>
          <span className="sn-hud-tag-bracket">&gt;</span>
        </div>
        {isInlineEditing ? (
          <>
            <div className="sn-hud-editing-hint">
              <span className="sn-pending-dot" />
              <span>Typing directly on canvas…</span>
              <kbd>↵ Enter</kbd> save <kbd>Esc</kbd> cancel
            </div>
            <div className="sn-hud-divider" />
            <button
              type="button"
              title="Save text change (Enter)"
              aria-label="Save text change"
              className="sn-hud-btn sn-hud-edit-btn is-active"
              onClick={() => finishInlineEditing(true)}
            >
              <Check size={12} /> Done
            </button>
          </>
        ) : (
          <>
            {isButtonElement ? (
              <>
                <div className="sn-hud-group" title="Switch between Button Shell and Content">
                  <button
                    type="button"
                    className={`sn-hud-btn ${buttonMode === 'shell' ? 'is-active' : ''}`}
                    onClick={() => setButtonMode('shell')}
                    title="Button Shell (Surface, Shape & Size)"
                  >
                    <Layers size={11} style={{ marginRight: 3 }} /> Shell
                  </button>
                  <button
                    type="button"
                    className={`sn-hud-btn ${buttonMode === 'content' ? 'is-active' : ''}`}
                    onClick={() => setButtonMode('content')}
                    title="Button Content (Text, Font & Color)"
                  >
                    <Type size={11} style={{ marginRight: 3 }} /> Content
                  </button>
                </div>
                <div className="sn-hud-divider" />
                {buttonMode === 'shell' ? (
                  <>
                    <div className="sn-hud-group" title="Corner Shape">
                      <button
                        type="button"
                        title="Square corners"
                        disabled={selected.safeToEdit !== true}
                        className={`sn-hud-btn ${selected.className.includes('rounded-none') ? 'is-active' : ''}`}
                        onClick={() => void updateStyle('borderRadius', 'rounded-none')}
                        style={{ fontSize: '10px', padding: '0 5px' }}
                      >
                        Square
                      </button>
                      <button
                        type="button"
                        title="Rounded corners"
                        disabled={selected.safeToEdit !== true}
                        className={`sn-hud-btn ${selected.className.includes('rounded-lg') || selected.className.includes('rounded-md') ? 'is-active' : ''}`}
                        onClick={() => void updateStyle('borderRadius', 'rounded-lg')}
                        style={{ fontSize: '10px', padding: '0 5px' }}
                      >
                        Round
                      </button>
                      <button
                        type="button"
                        title="Pill shape"
                        disabled={selected.safeToEdit !== true}
                        className={`sn-hud-btn ${selected.className.includes('rounded-full') ? 'is-active' : ''}`}
                        onClick={() => void updateStyle('borderRadius', 'rounded-full')}
                        style={{ fontSize: '10px', padding: '0 5px' }}
                      >
                        Pill
                      </button>
                    </div>
                    <div className="sn-hud-divider" />
                    <div className="sn-hud-stepper" title="Button padding (size)">
                      <span className="sn-hud-stepper-label">PAD</span>
                      <button
                        type="button"
                        title="Decrease padding"
                        disabled={selected.safeToEdit !== true}
                        onClick={() => stepPadding(-1)}
                        className="sn-hud-step-btn"
                      >
                        −
                      </button>
                      <span className="sn-hud-step-value">{currentPadding.replace('p-', '')}</span>
                      <button
                        type="button"
                        title="Increase padding"
                        disabled={selected.safeToEdit !== true}
                        onClick={() => stepPadding(1)}
                        className="sn-hud-step-btn"
                      >
                        +
                      </button>
                    </div>
                    <div className="sn-hud-divider" />
                    <div className="sn-hud-stepper" title="Space to text above (delete or add gap)">
                      <span className="sn-hud-stepper-label">SPACE</span>
                      <button
                        type="button"
                        title="Delete space above (nudge up)"
                        aria-label="Delete space above"
                        disabled={selected.safeToEdit !== true}
                        onClick={() => {
                          void previewChange({
                            kind: 'nudge',
                            filePath: selected.filePath,
                            line: Number(selected.line) || undefined,
                            column: Number(selected.column) || undefined,
                            elementId: selected.id,
                            direction: 'up',
                            stepSize: 'normal',
                          });
                        }}
                        className="sn-hud-step-btn"
                      >
                        −
                      </button>
                      <span className="sn-hud-step-value" style={{ minWidth: 26, fontSize: 10 }}>
                        {(() => {
                          const match = selected.className.match(/(-?mt-[0-9.]+)/);
                          return match ? match[1].replace('mt-', '') : 'auto';
                        })()}
                      </span>
                      <button
                        type="button"
                        title="Add space above (nudge down)"
                        aria-label="Add space above"
                        disabled={selected.safeToEdit !== true}
                        onClick={() => {
                          void previewChange({
                            kind: 'nudge',
                            filePath: selected.filePath,
                            line: Number(selected.line) || undefined,
                            column: Number(selected.column) || undefined,
                            elementId: selected.id,
                            direction: 'down',
                            stepSize: 'normal',
                          });
                        }}
                        className="sn-hud-step-btn"
                      >
                        +
                      </button>
                    </div>
                    <div className="sn-hud-divider" />
                    <div className="sn-hud-swatch-group" title="Surface fill color">
                      {styleOptions.backgroundColor.map((bgVal) => {
                        const hex = bgVal.match(/#([0-9a-f]{6})/i)?.[0] || '#ffffff';
                        const isCur = hasBreakpointClass(selected.className, bgVal, activeBreakpoint);
                        return (
                          <button
                            key={bgVal}
                            type="button"
                            title={`Fill: ${hex}`}
                            disabled={selected.safeToEdit !== true}
                            className={`sn-hud-swatch ${isCur ? 'is-active' : ''}`}
                            style={{ background: hex }}
                            onClick={() => void updateStyle('backgroundColor', bgVal)}
                          />
                        );
                      })}
                    </div>
                  </>
                ) : (
                  <>
                    {selected.textEditable !== false && (
                      <>
                        <button
                          type="button"
                          title="Edit text directly on canvas (Double-click or Enter)"
                          aria-label="Edit text directly on canvas"
                          disabled={selected.safeToEdit !== true}
                          className="sn-hud-btn sn-hud-edit-btn"
                          onClick={startInlineEditing}
                        >
                          <Pencil size={11} />
                          <span>Edit text</span>
                        </button>
                        <div className="sn-hud-divider" />
                      </>
                    )}
                    <div className="sn-hud-stepper" title="Font size">
                      <span className="sn-hud-stepper-label">SIZE</span>
                      <button
                        type="button"
                        title="Decrease font size"
                        aria-label="Decrease font size"
                        disabled={selected.safeToEdit !== true}
                        onClick={() => stepFontSize(-1)}
                        className="sn-hud-step-btn"
                      >
                        −
                      </button>
                      <span className="sn-hud-step-value">{currentFontSizeLabel}</span>
                      <button
                        type="button"
                        title="Increase font size"
                        aria-label="Increase font size"
                        disabled={selected.safeToEdit !== true}
                        onClick={() => stepFontSize(1)}
                        className="sn-hud-step-btn"
                      >
                        +
                      </button>
                    </div>
                    <div className="sn-hud-divider" />
                    <div className="sn-hud-group">
                      <button
                        type="button"
                        title="Toggle bold"
                        aria-label="Toggle bold"
                        disabled={selected.safeToEdit !== true}
                        className={`sn-hud-btn ${isBold ? 'is-active' : ''}`}
                        onClick={toggleBold}
                      >
                        <strong>B</strong>
                      </button>
                    </div>
                    {overlayCaps?.toolbar.controls.textColor.visible && <><div className="sn-hud-divider" />
                      <div className="sn-hud-swatch-group" title="Text color">
                        {styleOptions.textColor.slice(0, 4).map((txtVal) => {
                          const hex = txtVal.match(/#([0-9a-f]{6})/i)?.[0] || '#ffffff';
                          const isCur = hasBreakpointClass(selected.className, txtVal, activeBreakpoint);
                          return (
                            <button
                              key={txtVal}
                              type="button"
                              title={`Text: ${hex}`}
                              disabled={selected.safeToEdit !== true}
                              className={`sn-hud-swatch ${isCur ? 'is-active' : ''}`}
                              style={{ background: hex }}
                              onClick={() => void updateStyle('textColor', txtVal)}
                            />
                          );
                        })}
                      </div></>}
                  </>
                )}
              </>
            ) : (
              <>
                {capabilitiesFor({ tag: selected.tagName, textEditable: selected.textEditable }).toolbar.controls.editText.visible && (
                  <>
                    <button
                      type="button"
                      title="Edit text directly on canvas (Double-click or Enter)"
                      aria-label="Edit text directly on canvas"
                      disabled={selected.safeToEdit !== true}
                      className="sn-hud-btn sn-hud-edit-btn"
                      onClick={startInlineEditing}
                    >
                      <Pencil size={11} />
                      <span>Edit text</span>
                    </button>
                    <div className="sn-hud-divider" />
                  </>
                )}
                {capabilitiesFor({ tag: selected.tagName }).isText ? (
                  <>
                    <div className="sn-hud-stepper" title="Font size">
                      <span className="sn-hud-stepper-label">SIZE</span>
                      <button
                        type="button"
                        title="Decrease font size"
                        aria-label="Decrease font size"
                        disabled={selected.safeToEdit !== true}
                        onClick={() => stepFontSize(-1)}
                        className="sn-hud-step-btn"
                      >
                        −
                      </button>
                      <span className="sn-hud-step-value">{currentFontSizeLabel}</span>
                      <button
                        type="button"
                        title="Increase font size"
                        aria-label="Increase font size"
                        disabled={selected.safeToEdit !== true}
                        onClick={() => stepFontSize(1)}
                        className="sn-hud-step-btn"
                      >
                        +
                      </button>
                    </div>
                    <div className="sn-hud-divider" />
                    <div className="sn-hud-group">
                      <button
                        type="button"
                        title="Toggle bold"
                        aria-label="Toggle bold"
                        disabled={selected.safeToEdit !== true}
                        className={`sn-hud-btn ${isBold ? 'is-active' : ''}`}
                        onClick={toggleBold}
                      >
                        <strong>B</strong>
                      </button>
                    </div>
                    <div className="sn-hud-divider" />
                    <div className="sn-hud-group">
                      <button
                        type="button"
                        title="Align left"
                        aria-label="Align left"
                        disabled={selected.safeToEdit !== true}
                        className={`sn-hud-btn ${currentAlign === 'text-left' ? 'is-active' : ''}`}
                        onClick={() => void updateStyle('alignment', 'text-left')}
                      >
                        <AlignLeft size={13} />
                      </button>
                      <button
                        type="button"
                        title="Align center"
                        aria-label="Align center"
                        disabled={selected.safeToEdit !== true}
                        className={`sn-hud-btn ${currentAlign === 'text-center' ? 'is-active' : ''}`}
                        onClick={() => void updateStyle('alignment', 'text-center')}
                      >
                        <AlignCenter size={13} />
                      </button>
                      <button
                        type="button"
                        title="Align right"
                        aria-label="Align right"
                        disabled={selected.safeToEdit !== true}
                        className={`sn-hud-btn ${currentAlign === 'text-right' ? 'is-active' : ''}`}
                        onClick={() => void updateStyle('alignment', 'text-right')}
                      >
                        <AlignRight size={13} />
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="sn-hud-stepper" title="Padding">
                      <span className="sn-hud-stepper-label">PAD</span>
                      <button
                        type="button"
                        title="Decrease padding"
                        disabled={selected.safeToEdit !== true}
                        onClick={() => stepPadding(-1)}
                        className="sn-hud-step-btn"
                      >
                        −
                      </button>
                      <span className="sn-hud-step-value">{currentPadding.replace('p-', '')}</span>
                      <button
                        type="button"
                        title="Increase padding"
                        disabled={selected.safeToEdit !== true}
                        onClick={() => stepPadding(1)}
                        className="sn-hud-step-btn"
                      >
                        +
                      </button>
                    </div>
                    <div className="sn-hud-divider" />
                    <div className="sn-hud-stepper" title="Gap">
                      <span className="sn-hud-stepper-label">GAP</span>
                      <button
                        type="button"
                        title="Decrease gap"
                        disabled={selected.safeToEdit !== true}
                        onClick={() => stepGap(-1)}
                        className="sn-hud-step-btn"
                      >
                        −
                      </button>
                      <span className="sn-hud-step-value">{currentGap.replace('gap-', '')}</span>
                      <button
                        type="button"
                        title="Increase gap"
                        disabled={selected.safeToEdit !== true}
                        onClick={() => stepGap(1)}
                        className="sn-hud-step-btn"
                      >
                        +
                      </button>
                    </div>
                  </>
                )}
              </>
            )}
            {canUndo && (
              <>
                <div className="sn-hud-divider" />
                <button
                  type="button"
                  title={undoUncertain ? 'Check Undo status' : 'Undo last change (Ctrl+Z)'}
                  aria-label={undoUncertain ? 'Check Undo status' : 'Undo last change'}
                  disabled={busy}
                  className="sn-hud-btn"
                  onClick={() => void undo()}
                >
                  <RotateCcw size={12} />
                </button>
              </>
            )}
            <div className="sn-hud-divider" />
            {/* Three Dot Button: Explore More (Image 2) */}
            <button
              type="button"
              title="Explore more element properties"
              aria-label="Explore more"
              aria-expanded={showExploreMore}
              className={`sn-hud-btn ${showExploreMore ? 'is-active' : ''}`}
              onClick={() => setShowExploreMore((prev) => !prev)}
              style={{ padding: '0 6px' }}
            >
              <MoreHorizontal size={14} />
            </button>
          </>
        )}
      </div>
    )}

    {showExploreMore && selected && selected.safeToEdit !== false && (
      <div
        className="sn-explore-card"
        style={{
          position: 'absolute',
          top: `${hudPlacement.top + 42}px`,
          left: `${hudLeft}px`,
          zIndex: 9999,
          width: '350px',
          background: '#ffffff',
          borderRadius: '12px',
          boxShadow: '0 20px 40px rgba(0,0,0,0.18), 0 1px 3px rgba(0,0,0,0.1)',
          border: '1px solid rgba(0,0,0,0.1)',
          overflow: 'hidden',
          fontSize: '12px',
          color: '#1e293b',
        }}
      >
        {/* Top Dark Header Bar with Icon Tabs */}
        <div style={{ background: '#0B0F17', color: '#ffffff', padding: '8px 12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', color: '#94a3b8' }}>
            <button
              type="button"
              onClick={() => setExploreTab('text')}
              style={{ padding: '4px', borderRadius: '4px', border: 0, background: 'transparent', cursor: 'pointer', color: exploreTab === 'text' ? '#ffffff' : '#94a3b8' }}
              title="Typography & Text"
            >
              <Type size={14} />
            </button>
            <button
              type="button"
              onClick={() => setExploreTab('element')}
              style={{ padding: '4px', borderRadius: '4px', border: 0, background: 'transparent', cursor: 'pointer', color: exploreTab === 'element' ? '#ffffff' : '#94a3b8' }}
              title="Selected element type" aria-label="Selected element type"
            >
              <Play size={13} />
            </button>
            <button
              type="button"
              onClick={() => setExploreTab('columns')}
              style={{ padding: '4px', borderRadius: '4px', border: 0, background: 'transparent', cursor: 'pointer', color: exploreTab === 'columns' ? '#ffffff' : '#94a3b8' }}
              title="Columns & Layout"
            >
              <Columns2 size={13} />
            </button>
            <button
              type="button"
              onClick={() => setExploreTab('box')}
              style={{ padding: '4px', borderRadius: '4px', border: 0, background: 'transparent', cursor: 'pointer', color: exploreTab === 'box' ? '#ffffff' : '#94a3b8' }}
              title="Box Model"
            >
              <LayoutGrid size={13} />
            </button>
            <button
              type="button"
              onClick={() => setExploreTab('code')}
              style={{ padding: '4px', borderRadius: '4px', border: 0, background: 'transparent', cursor: 'pointer', color: exploreTab === 'code' ? '#ffffff' : '#94a3b8' }}
              title="JSX & Code"
            >
              <Code2 size={14} />
            </button>
            <button
              type="button"
              onClick={() => setExploreTab('inspect')}
              style={{ padding: '4px', borderRadius: '4px', border: 0, background: 'transparent', cursor: 'pointer', color: exploreTab === 'inspect' ? '#ffffff' : '#94a3b8' }}
              title="Inspect Element"
            >
              <Laptop2 size={13} />
            </button>
          </div>
          <button
            type="button"
            onClick={() => setShowExploreMore(false)}
            style={{ padding: '4px', borderRadius: '4px', border: 0, background: 'transparent', cursor: 'pointer', color: '#94a3b8', display: 'flex', alignItems: 'center' }}
            title="Close explore inspector"
          >
            <X size={14} />
          </button>
        </div>

        {/* Tab Body */}
        {exploreTab === 'box' && (
          <div style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ color: '#64748b', fontSize: '11px', fontWeight: 500 }}>Box Name</span>
              <span style={{ fontFamily: 'monospace', fontSize: '11px', fontWeight: 600, color: '#0f172a' }}>#{selected.id || selected.tagName}</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ color: '#64748b', fontSize: '11px', fontWeight: 500 }}>Tag</span>
              <span style={{ fontFamily: 'monospace', fontSize: '11px', color: '#475569' }}>&lt;{selected.tagName}&gt;</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ color: '#64748b', fontSize: '11px', fontWeight: 500 }}>Display</span>
              <div style={{ display: 'flex', gap: '4px' }}>
                {['block', 'flex', 'grid', 'hidden'].map((disp) => (
                  <button
                    key={disp}
                    type="button"
                    onClick={() => void updateStyle('display', disp)}
                    style={{
                      padding: '2px 6px',
                      fontSize: '10px',
                      borderRadius: '4px',
                      border: '1px solid #e2e8f0',
                      background: selected.className.includes(disp) ? '#059669' : '#f8fafc',
                      color: selected.className.includes(disp) ? '#ffffff' : '#475569',
                      cursor: 'pointer',
                    }}
                  >
                    {disp}
                  </button>
                ))}
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', opacity: 0.6 }}>
              <span style={{ color: '#64748b', fontSize: '11px', fontWeight: 500 }}>Overflow</span>
              <span style={{ fontSize: '10px', color: '#94a3b8' }} title="Overflow: not supported in source editor">Not supported</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', opacity: 0.6 }}>
              <span style={{ color: '#64748b', fontSize: '11px', fontWeight: 500 }}>Opacity</span>
              <span style={{ fontSize: '10px', color: '#94a3b8' }} title="Opacity: not supported in source editor">Not supported</span>
            </div>
          </div>
        )}

        {exploreTab === 'text' && (
          <div style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ color: '#64748b', fontSize: '11px', fontWeight: 500 }}>Weight</span>
              <div style={{ display: 'flex', gap: '4px' }}>
                {['font-normal', 'font-medium', 'font-semibold', 'font-bold'].map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => void updateStyle('fontWeight', w)}
                    style={{
                      padding: '2px 6px',
                      fontSize: '10px',
                      borderRadius: '4px',
                      border: '1px solid #e2e8f0',
                      background: selected.className.includes(w) ? '#059669' : '#f8fafc',
                      color: selected.className.includes(w) ? '#ffffff' : '#475569',
                      cursor: 'pointer',
                    }}
                  >
                    {w.replace('font-', '')}
                  </button>
                ))}
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ color: '#64748b', fontSize: '11px', fontWeight: 500 }}>Align</span>
              <div style={{ display: 'flex', gap: '4px' }}>
                <button type="button" onClick={() => void updateStyle('alignment', 'text-left')} style={{ padding: '4px', borderRadius: '4px', border: '1px solid #e2e8f0', background: '#f8fafc', cursor: 'pointer' }} title="Left"><AlignLeft size={13} /></button>
                <button type="button" onClick={() => void updateStyle('alignment', 'text-center')} style={{ padding: '4px', borderRadius: '4px', border: '1px solid #e2e8f0', background: '#f8fafc', cursor: 'pointer' }} title="Center"><AlignCenter size={13} /></button>
                <button type="button" onClick={() => void updateStyle('alignment', 'text-right')} style={{ padding: '4px', borderRadius: '4px', border: '1px solid #e2e8f0', background: '#f8fafc', cursor: 'pointer' }} title="Right"><AlignRight size={13} /></button>
              </div>
            </div>
          </div>
        )}

        {exploreTab === 'columns' && (
          <div style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ color: '#64748b', fontSize: '11px', fontWeight: 500 }}>Direction</span>
              <div style={{ display: 'flex', gap: '4px' }}>
                {['flex-row', 'flex-col'].map((dir) => (
                  <button
                    key={dir}
                    type="button"
                    onClick={() => void updateStyle('flexDirection', dir)}
                    style={{
                      padding: '2px 6px',
                      fontSize: '10px',
                      borderRadius: '4px',
                      border: '1px solid #e2e8f0',
                      background: selected.className.includes(dir) ? '#059669' : '#f8fafc',
                      color: selected.className.includes(dir) ? '#ffffff' : '#475569',
                      cursor: 'pointer',
                    }}
                  >
                    {dir.replace('flex-', '')}
                  </button>
                ))}
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ color: '#64748b', fontSize: '11px', fontWeight: 500 }}>Gap</span>
              <div style={{ display: 'flex', gap: '4px' }}>
                {['gap-1', 'gap-2', 'gap-4', 'gap-6'].map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => void updateStyle('gap', g)}
                    style={{
                      padding: '2px 6px',
                      fontSize: '10px',
                      borderRadius: '4px',
                      border: '1px solid #e2e8f0',
                      background: selected.className.includes(g) ? '#059669' : '#f8fafc',
                      color: selected.className.includes(g) ? '#ffffff' : '#475569',
                      cursor: 'pointer',
                    }}
                  >
                    {g.replace('gap-', '')}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {exploreTab === 'code' && (
          <div style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '8px', fontFamily: 'monospace', fontSize: '10.5px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: '#64748b' }}>File:</span><span style={{ color: '#0f172a' }}>{selected.filePath}</span></div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: '#64748b' }}>Location:</span><span style={{ color: '#0f172a' }}>Line {selected.line}{selected.column ? `:${selected.column}` : ''}</span></div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: '#64748b' }}>Classes:</span><span style={{ color: '#0f172a', maxWidth: '200px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{selected.className}</span></div>
          </div>
        )}

        {exploreTab === 'inspect' && (
          <div style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '11px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: '#64748b' }}>Width / Height:</span><span>{Math.round(selected.rect.width)} × {Math.round(selected.rect.height)} px</span></div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: '#64748b' }}>Position:</span><span>Top {Math.round(selected.rect.top)}, Left {Math.round(selected.rect.left)}</span></div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: '#64748b' }}>Safe to Edit:</span><span style={{ color: selected.safeToEdit ? '#059669' : '#dc2626' }}>{selected.safeToEdit ? 'Verified AST Target' : 'Refused Safely'}</span></div>
          </div>
        )}

        {exploreTab === 'element' && (
          <div style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '11px' }}>
            <div style={{ color: '#64748b' }}>Selected element · &lt;{selected.tagName}&gt;</div>
            <div style={{ opacity: 0.6, fontSize: '10.5px', color: '#94a3b8' }}>This panel displays the selected element type.</div>
          </div>
        )}
      </div>
    )}

    <aside className="sn-inspector-panel" aria-label="Visual inspector">
      <div className="sn-inspector-header"><div className="sn-inspector-title"><span className="sn-inspector-icon"><MousePointer2 size={16} /></span><div><strong>Visual editor</strong><span>{active ? 'Select a page element' : 'Selection paused'}</span></div></div><button className={`sn-inspector-toggle ${active ? 'is-active' : ''}`} type="button" disabled={busy} onClick={() => { if (pendingEdit) void discardPreview(); setActive((value) => !value); setSelected(null); window.dispatchEvent(new CustomEvent('slightnudge:selection', { detail: null })); selectedNodeRef.current = null; }} aria-pressed={active}>{active ? 'On' : 'Off'}</button></div>

      {!selected && notice && <p className="sn-review-status" role="status">{notice}</p>}
      {!selected ? <div className="sn-inspector-empty"><span><MousePointer2 size={20} /></span><strong>Choose something to refine</strong><p>Click any element in the preview to inspect its source and adjust its styles.</p><div className="sn-shortcut"><kbd>Esc</kbd> clear selection <i /> <kbd>↑</kbd><kbd>↓</kbd><kbd>←</kbd><kbd>→</kbd> spacing</div></div> : <>
        <div className="sn-selected-summary"><div className="sn-element-name"><span>&lt;{selected.tagName}{selected.id ? `#${selected.id}` : ''}&gt;</span>{busy && <LoaderCircle className="sn-spinner" size={14} />}</div><code>{selected.filePath || 'No source mapping'}{selected.line ? `:${selected.line}${selected.column ? `:${selected.column}` : ''}` : ''}</code>{selected.safeToEdit === false && <p className="sn-safety-warning" id="slightnudge-safety-warning"><CircleAlert size={14} />{selected.refusalReason || 'This component cannot be edited safely.'}</p>}{selected.safeToEdit === true && <p className="sn-safety-safe" id="slightnudge-safety-ok"><Check size={14} />Source mapping verified · select a control to preview</p>}
        </div>
        {pendingEdit && (
          <div className="sn-pending-dock" aria-live="polite">
            <div className="sn-pending-info">
              <div className="sn-pending-badge">
                <span className="sn-pending-dot" />
                <span>{pendingEdit.summary}</span>
              </div>
              <span style={{ fontSize: '11px', color: '#64748b' }}>Not saved to source</span>
            </div>
            <div className="sn-review-diff">
              <code className="sn-review-file">{pendingEdit.filePath}{pendingEdit.line ? `:${pendingEdit.line}` : ''}</code>
              <div><span>Before</span><pre aria-label="Before change">{pendingEdit.oldValue}</pre></div>
              <div><span>After</span><pre aria-label="After change">{pendingEdit.newValue}</pre></div>
            </div>
            <div className="sn-pending-actions">
              <button type="button" className="sn-dock-btn sn-dock-discard" disabled={busy} onClick={() => void discardPreview()}>
                Discard
              </button>
              <button type="button" className="sn-dock-btn sn-dock-apply" disabled={busy} onClick={() => void applyPreview()}>
                {busy ? <LoaderCircle className="sn-spinner" size={12} /> : <Check size={12} />} Apply to code
              </button>
            </div>
          </div>
        )}
        <div className="sn-inspector-sections">
          <InspectorSection title="Text" icon={<Type size={15} />} open={openSection === 'text'} onClick={() => setOpenSection(openSection === 'text' ? 'type' : 'text')}>
            {selected.textEditable === false ? (
              <p className="sn-control-hint" style={{ color: '#b43e35', padding: '0.25rem 0' }}>
                {selected.textReason || 'This text cannot be edited directly.'}
              </p>
            ) : (
              <>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
                  <span style={{ fontSize: '11px', fontWeight: 600, color: '#37352f' }}>Content</span>
                  <button
                    type="button"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '3px 7px', background: '#f7f7f5', border: '1px solid rgba(55, 53, 47, 0.12)', borderRadius: '5px', color: '#37352f', fontSize: '10px', fontWeight: 600, cursor: 'pointer' }}
                    onClick={startInlineEditing}
                    disabled={selected.safeToEdit !== true}
                  >
                    <Pencil size={10} /> Type on canvas
                  </button>
                </div>
                <label className="sn-control-group sn-text-editor" style={{ marginTop: 0 }}><textarea value={draftText} maxLength={2000} disabled={selected.safeToEdit !== true} onChange={(event) => setDraftText(event.target.value)} aria-label="Selected element text" /><small>{draftText.length} / 2,000 characters · supports one plain text value</small></label>
                <button type="button" className="sn-button sn-button-primary sn-text-preview-button" disabled={selected.safeToEdit !== true || !draftText.trim() || draftText === (selected.textContent || '')} onClick={() => void updateText()}>{busy ? <LoaderCircle className="sn-spinner" size={15} /> : <Check size={15} />} Preview text</button>
              </>
            )}
          </InspectorSection>
          <InspectorSection title="Arrange" icon={<ArrowUpDown size={15} />} open={openSection === 'arrange'} onClick={() => setOpenSection(openSection === 'arrange' ? 'spacing' : 'arrange')}>
            <p className="sn-control-hint">Reorder element within its parent container by swapping sibling JSX in code.</p>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginTop: '6px' }}>
              <button
                type="button"
                className="sn-button sn-button-secondary"
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', fontSize: '11px', padding: '8px 10px' }}
                disabled={selected.safeToEdit !== true}
                onClick={() => void previewChange({ kind: 'reorder', filePath: selected.filePath, line: Number(selected.line) || undefined, column: Number(selected.column) || undefined, elementId: selected.id, direction: 'earlier' })}
              >
                <ArrowUp size={14} /> Move earlier
              </button>
              <button
                type="button"
                className="sn-button sn-button-secondary"
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', fontSize: '11px', padding: '8px 10px' }}
                disabled={selected.safeToEdit !== true}
                onClick={() => void previewChange({ kind: 'reorder', filePath: selected.filePath, line: Number(selected.line) || undefined, column: Number(selected.column) || undefined, elementId: selected.id, direction: 'later' })}
              >
                <ArrowDown size={14} /> Move later
              </button>
            </div>
          </InspectorSection>
          <InspectorSection title="Spacing" icon={<Columns2 size={15} />} open={openSection === 'spacing'} onClick={() => setOpenSection(openSection === 'spacing' ? 'type' : 'spacing')}>
            <ControlGroup label="Padding (inside box)">
              {styleOptions.padding.map((value) => (
                <StyleChip key={value} value={value} property="padding" selectedClassName={selected.className} breakpoint={activeBreakpoint} disabled={selected.safeToEdit !== true} onChange={updateStyle} />
              ))}
            </ControlGroup>
            <ControlGroup label="Container gap (between items)">
              {styleOptions.gap.map((value) => (
                <StyleChip key={value} value={value} property="gap" selectedClassName={selected.className} breakpoint={activeBreakpoint} disabled={selected.safeToEdit !== true} onChange={updateStyle} />
              ))}
            </ControlGroup>
            <div style={{ marginTop: '14px', paddingTop: '12px', borderTop: '1px solid #edf0ee' }}>
              <span style={{ display: 'block', marginBottom: '6px', color: '#7f8a83', fontSize: '10px' }}>Margin offset (fine-tune)</span>
              <p className="sn-control-hint">Nudge outer margin (mt / ml) without altering flex flow.</p>
              <div className="sn-arrow-pad">
                <button type="button" aria-label="Move up" onClick={() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }))}>↑</button>
                <button type="button" aria-label="Move left" onClick={() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }))}>←</button>
                <button type="button" aria-label="Move down" onClick={() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))}>↓</button>
                <button type="button" aria-label="Move right" onClick={() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))}>→</button>
              </div>
            </div>
          </InspectorSection>
          <div className="sn-breakpoint-picker">
            <span>Styles at</span>
            <div className="sn-breakpoint-options">{breakpoints.map(([value, label]) => <button type="button" key={value || 'base'} className={activeBreakpoint === value ? 'is-selected' : ''} aria-pressed={activeBreakpoint === value} onClick={() => setActiveBreakpoint(value)}>{label}</button>)}</div>
            <small className="sn-breakpoint-help">{activeBreakpoint ? 'Changes apply at this width and up.' : 'Changes apply at every width.'}</small>
          </div>
          <InspectorSection title="Layout" icon={<Columns2 size={15} />} open={openSection === 'layout'} onClick={() => setOpenSection(openSection === 'layout' ? 'type' : 'layout')}>
            <ControlGroup label="Display">{styleOptions.display.map((value) => <StyleChip key={value} value={value} property="display" selectedClassName={selected.className} breakpoint={activeBreakpoint} disabled={selected.safeToEdit !== true} onChange={updateStyle} />)}</ControlGroup>
            <ControlGroup label="Flex direction">{styleOptions.flexDirection.map((value) => <StyleChip key={value} value={value} property="flexDirection" selectedClassName={selected.className} breakpoint={activeBreakpoint} disabled={selected.safeToEdit !== true} onChange={updateStyle} />)}</ControlGroup>
            <ControlGroup label="Align items (cross-axis)">{styleOptions.alignItems.map((value) => <StyleChip key={value} value={value} property="alignItems" selectedClassName={selected.className} breakpoint={activeBreakpoint} disabled={selected.safeToEdit !== true} onChange={updateStyle} />)}</ControlGroup>
            <ControlGroup label="Justify content (main-axis)">{styleOptions.justifyContent.map((value) => <StyleChip key={value} value={value} property="justifyContent" selectedClassName={selected.className} breakpoint={activeBreakpoint} disabled={selected.safeToEdit !== true} onChange={updateStyle} />)}</ControlGroup>
            <ControlGroup label="Width">{styleOptions.width.map((value) => <StyleChip key={value} value={value} property="width" selectedClassName={selected.className} breakpoint={activeBreakpoint} disabled={selected.safeToEdit !== true} onChange={updateStyle} />)}</ControlGroup>
            <ControlGroup label="Max width">{styleOptions.maxWidth.map((value) => <StyleChip key={value} value={value} property="maxWidth" selectedClassName={selected.className} breakpoint={activeBreakpoint} disabled={selected.safeToEdit !== true} onChange={updateStyle} />)}</ControlGroup>
          </InspectorSection>
          <InspectorSection title="Typography" icon={<Type size={15} />} open={openSection === 'type'} onClick={() => setOpenSection(openSection === 'type' ? 'spacing' : 'type')}>
            <div className="sn-type-control-list">
              <TypographySelect label="Size" property="fontSize" values={styleOptions.fontSize} selectedClassName={selected.className} breakpoint={activeBreakpoint} disabled={selected.safeToEdit !== true} onChange={updateStyle} format={(value) => value.replace('text-', '')} sample={(value) => <span className="sn-type-specimen" style={{ fontSize: value ? `${Math.min(22, 11 + styleOptions.fontSize.findIndex((item) => item === value) * 1.2)}px` : '15px' }}>Aa</span>} />
              <TypographySelect label="Typeface" property="fontFamily" values={styleOptions.fontFamily} selectedClassName={selected.className} breakpoint={activeBreakpoint} disabled={selected.safeToEdit !== true} onChange={updateStyle} format={(value) => value.replace('font-', '')} sample={(value) => <span className={`sn-type-specimen ${value.replace('font-', 'is-')}`}>Aa</span>} />
              <TypographySelect label="Weight" property="fontWeight" values={styleOptions.fontWeight} selectedClassName={selected.className} breakpoint={activeBreakpoint} disabled={selected.safeToEdit !== true} onChange={updateStyle} format={(value) => value.replace('font-', '')} sample={(value) => <span className="sn-type-specimen" style={{ fontWeight: value ? [100, 200, 300, 400, 500, 600, 700, 800, 900][styleOptions.fontWeight.findIndex((item) => item === value)] : 500 }}>Aa</span>} />
              <TypographySelect label="Line height" property="lineHeight" values={styleOptions.lineHeight} selectedClassName={selected.className} breakpoint={activeBreakpoint} disabled={selected.safeToEdit !== true} onChange={updateStyle} format={(value) => value.replace('leading-', '')} />
              <TypographySelect label="Letter spacing" property="letterSpacing" values={styleOptions.letterSpacing} selectedClassName={selected.className} breakpoint={activeBreakpoint} disabled={selected.safeToEdit !== true} onChange={updateStyle} format={(value) => value.replace('tracking-', '')} />
              <TypographySelect label="Text case" property="textTransform" values={styleOptions.textTransform} selectedClassName={selected.className} breakpoint={activeBreakpoint} disabled={selected.safeToEdit !== true} onChange={updateStyle} format={(value) => value.replace('-case', '')} />
            </div>
            <ControlGroup label="Alignment"><div className="sn-align-group"><button type="button" className={hasBreakpointClass(selected.className, 'text-left', activeBreakpoint) ? 'is-selected' : ''} aria-pressed={hasBreakpointClass(selected.className, 'text-left', activeBreakpoint)} aria-label="Align left" disabled={selected.safeToEdit !== true} onClick={() => void updateStyle('alignment', 'text-left')}><AlignLeft size={16} /></button><button type="button" className={hasBreakpointClass(selected.className, 'text-center', activeBreakpoint) ? 'is-selected' : ''} aria-pressed={hasBreakpointClass(selected.className, 'text-center', activeBreakpoint)} aria-label="Align center" disabled={selected.safeToEdit !== true} onClick={() => void updateStyle('alignment', 'text-center')}><AlignCenter size={16} /></button><button type="button" className={hasBreakpointClass(selected.className, 'text-right', activeBreakpoint) ? 'is-selected' : ''} aria-pressed={hasBreakpointClass(selected.className, 'text-right', activeBreakpoint)} aria-label="Align right" disabled={selected.safeToEdit !== true} onClick={() => void updateStyle('alignment', 'text-right')}><AlignRight size={16} /></button></div></ControlGroup>
          </InspectorSection>
          {overlayCaps?.inspector.controls.textColor.visible && <InspectorSection title="Color" icon={<span className="sn-color-glyph" />} open={openSection === 'color'} onClick={() => setOpenSection(openSection === 'color' ? 'spacing' : 'color')}>
            <ControlGroup label="Text">{styleOptions.textColor.map((value) => <ColorSwatch key={value} value={value} property="textColor" classes={selected.className} breakpoint={activeBreakpoint} disabled={selected.safeToEdit !== true} onChange={updateStyle} />)}</ControlGroup>
          </InspectorSection>}
          <InspectorSection title="Surface" icon={<span className="sn-surface-glyph" />} open={openSection === 'surface'} onClick={() => setOpenSection(openSection === 'surface' ? 'spacing' : 'surface')}>
            <ControlGroup label="Fill">{styleOptions.backgroundColor.map((value) => <ColorSwatch key={value} value={value} property="backgroundColor" classes={selected.className} breakpoint={activeBreakpoint} disabled={selected.safeToEdit !== true} onChange={updateStyle} />)}</ControlGroup>
            <ControlGroup label="Corner radius">{styleOptions.borderRadius.map((value) => <StyleChip key={value} value={value} property="borderRadius" selectedClassName={selected.className} breakpoint={activeBreakpoint} disabled={selected.safeToEdit !== true} onChange={updateStyle} />)}</ControlGroup>

          </InspectorSection>
        </div>
        <div className="sn-inspector-footer"><button type="button" disabled={busy} onClick={() => { if (pendingEdit) void discardPreview(); setSelected(null); window.dispatchEvent(new CustomEvent('slightnudge:selection', { detail: null })); selectedNodeRef.current = null; originalStyleRef.current = null; setNotice(null); }}><RotateCcw size={14} /> Deselect</button><span id="slightnudge-nudge-notice">{notice || 'Changes require review before they reach source.'}</span></div>
      </>}
    </aside>
  </div>;
}

function InspectorSection({ title, icon, open, onClick, children }: { title: string; icon: React.ReactNode; open: boolean; onClick: () => void; children: React.ReactNode }) {
  return <section className={`sn-inspector-section sn-inspector-section-${title.toLowerCase()} ${open ? 'is-open' : ''}`}><button type="button" className="sn-inspector-section-toggle" onClick={onClick} aria-expanded={open}>{icon}<span>{title}</span><ChevronDown size={14} /></button>{open && <div className="sn-inspector-section-body">{children}</div>}</section>;
}

function ControlGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="sn-control-group"><span>{label}</span><div>{children}</div></div>;
}

function TypographySelect({ label, property, values, selectedClassName, breakpoint, disabled, onChange, format, sample }: { label: string; property: 'fontSize' | 'fontWeight' | 'fontFamily' | 'lineHeight' | 'letterSpacing' | 'textTransform'; values: readonly string[]; selectedClassName: string; breakpoint: string; disabled: boolean; onChange: (property: keyof typeof propertyNames, value: string) => void; format: (value: string) => string; sample?: (value: string) => React.ReactNode }) {
  const selectedValue = getListedStyleValue(selectedClassName, values, breakpoint);
  return <label className="sn-type-control-row"><span className="sn-type-control-label">{label}</span><span className="sn-type-select-shell">{sample?.(selectedValue)}<select aria-label={label} value={selectedValue} disabled={disabled} onChange={(event) => { if (event.target.value) onChange(property, event.target.value); }}><option value="" disabled>Default / custom</option>{values.map((value) => <option key={value} value={value}>{format(value)}</option>)}</select><ChevronDown size={14} aria-hidden="true" /></span></label>;
}

function StyleChip({ value, property, selectedClassName, breakpoint, disabled, onChange }: { value: string; property: keyof typeof propertyNames; selectedClassName: string; breakpoint: string; disabled: boolean; onChange: (property: keyof typeof propertyNames, value: string) => void }) {
  const label = value.replace(/^(?:max-w-|rounded-|font-|leading-|tracking-|w-|gap-|justify-|items-|flex-|p-)/, '').replace(/-/g, ' ');
  return <button type="button" className={`sn-style-chip ${hasBreakpointClass(selectedClassName, value, breakpoint) ? 'is-selected' : ''}`} disabled={disabled} onClick={() => onChange(property, value)}>{label}</button>;
}

function ColorSwatch({ value, property, classes, breakpoint, disabled, onChange }: { value: string; property: 'textColor' | 'backgroundColor'; classes: string; breakpoint: string; disabled: boolean; onChange: (property: 'textColor' | 'backgroundColor', value: string) => void }) {
  const color = value.match(/#([0-9a-f]{6})/i)?.[0] || '#ffffff';
  return <button type="button" className={`sn-color-swatch ${hasBreakpointClass(classes, value, breakpoint) ? 'is-selected' : ''}`} style={{ '--swatch-color': color } as React.CSSProperties} aria-label={`${propertyNames[property]} ${color}`} title={color} disabled={disabled} onClick={() => onChange(property, value)} />;
}
