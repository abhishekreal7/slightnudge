'use client';

import type { TextStylePreset } from '@/lib/slightnudge/typography-presets';
import React, { useState, useEffect, useRef } from 'react';
import {
  ChevronDown,
  X,
  Save,
  RotateCcw,
  LayoutGrid,
  Type,
  Pipette,
  Sparkle,
  Square,
  MousePointerClick,
  Code2,
  History,
  Ruler,
  Settings,
  Sliders,
  Lock,
  Unlock,
} from 'lucide-react';
import {
  LayoutMatrix,
  BoxModelControl,
  TypographyStudio,
  AppearanceStudio,
  StretchedRowHeightNotice,
  appleTypographyStyle,
} from './FramerControls';
import { AppearanceControls } from './AppearanceControls';
import { ColorPicker } from './ColorPicker';
import { capabilitiesFor, type ElementCapabilities } from '@/lib/editor/capabilities';
import { sharedResizeNotice } from '@/lib/editor/geometry/resize-measurement';
import { matchPropertyToken } from '@/lib/slightnudge/surface-presets';

export type DockTool =
  | 'inspect'
  | 'type'
  | 'layout'
  | 'spacing'
  | 'colors'
  | 'borders'
  | 'effects'
  | 'states'
  | 'code'
  | 'drafts'
  | 'settings'
  | null;

export interface RightToolDockProps {
  visible?: boolean;
  selectedLayer: string | null;
  activeElement: {
    tag: string;
    classes: string;
    id?: string;
    filePath?: string;
    line?: number | string;
    column?: number | string;
    width?: string;
    text?: string;
    instance?: string;
  };
  computed?: Record<string, string>;
  draft?: { cursor: number; frames: Array<{ edit?: { summary?: string } | null }> } | null;
  usesDrafts?: boolean;
  busy?: boolean;
  isApplying?: boolean;
  reviewBlocking?: boolean;
  destinationMode?: boolean;
  viewportChanging?: boolean;
  activeVariant: string;
  activeBreakpoint: string;
  capabilities?: ElementCapabilities;
  repositoryId?: string;
  pendingEdit?: any;
  sourceSelections?: Record<string, any>;
  sourceLayers?: any[];
  overviewControls?: React.ReactNode;
  layoutExtraControls?: React.ReactNode;
  canvasControls?: React.ReactNode;
  activeToolOverride?: DockTool | undefined;
  onActiveToolChange?: (tool: DockTool) => void;
  onUpdateStyle: (property: string, value: string) => void;
  onApplyTextPreset?: (preset: TextStylePreset) => void;
  onApplyStylePreset?: (preset: { id: string; label: string; changes: Array<{ property: string; value: string }>; fontUrl?: string }) => void;
  onRequestSave: () => void;
  onDiscardDraft: () => void;
  onDeselect: () => void;
  onSetActiveVariant: (v: string) => void;
  onUndo?: () => void;
  onRedo?: () => void;
  onTriggerBackendPreview?: (kind: any, payload: any) => void;
  multiSelectedCount?: number;
  needsStartAlignment?: boolean;
  onAddClassToken?: (token: string) => void;
  onRemoveClassToken?: (token: string) => void;
}

export function RightToolDock({
  visible = true,
  selectedLayer,
  activeElement,
  computed = {},
  draft,
  usesDrafts = true,
  busy = false,
  isApplying = false,
  reviewBlocking = false,
  destinationMode = false,
  viewportChanging = false,
  activeVariant,
  activeBreakpoint,
  capabilities,
  repositoryId,
  overviewControls,
  layoutExtraControls,
  canvasControls,
  activeToolOverride,
  onActiveToolChange,
  onUpdateStyle,
  onApplyTextPreset,
  onApplyStylePreset,
  onRequestSave,
  onDiscardDraft,
  onDeselect,
  onSetActiveVariant,
  onTriggerBackendPreview,
  multiSelectedCount = 1,
  needsStartAlignment = false,
  onAddClassToken,
  onRemoveClassToken,
}: RightToolDockProps) {
  const [internalTool, setInternalTool] = useState<DockTool>(null);
  const [lockAspect, setLockAspect] = useState(false);
  const [newClassDraft, setNewClassDraft] = useState('');
  const activeTool = activeToolOverride !== undefined ? activeToolOverride : internalTool;
  const setActiveTool = (next: DockTool | ((prev: DockTool) => DockTool)) => {
    const resolved = typeof next === 'function' ? next(activeTool) : next;
    setInternalTool(resolved);
    onActiveToolChange?.(resolved);
  };
  const disabled = busy || reviewBlocking || destinationMode || viewportChanging;
  const scope = activeBreakpoint || activeVariant;
  const caps = capabilities ?? capabilitiesFor(
    { tag: activeElement.tag || 'div', classes: activeElement.classes || '', computed, instance: activeElement.instance },
    { usesDrafts, activeBreakpoint, activeVariant, busy, reviewBlocking, destinationMode, viewportChanging, multiSelectedCount }
  );
  const styleDisabledReason =
    !selectedLayer
      ? 'Select an element first.'
      : caps.inspector.controls.width.reason ||
      caps.inspector.tools.colors.reason ||
      caps.move.dragReason ||
      (busy ? 'An edit is in progress.' : reviewBlocking ? 'Resolve staged review first.' : viewportChanging ? 'Viewport is updating.' : 'Style controls are unavailable for this element.');
  const styleDisabled = disabled || !(caps.inspector.controls.width.enabled || caps.inspector.tools.colors.enabled);
  const prevSelectedRef = useRef(selectedLayer);

  useEffect(() => {
    setLockAspect(false);
    setNewClassDraft('');
    if (prevSelectedRef.current && !selectedLayer && activeTool !== null && activeTool !== 'drafts' && activeTool !== 'settings') {
      setActiveTool(null);
    }
    prevSelectedRef.current = selectedLayer;
  }, [selectedLayer]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select, [contenteditable="true"]')) return;

      if (e.key === 'Escape' && activeTool !== null) {
        e.stopPropagation();
        setActiveTool(null);
        return;
      }

      const key = e.key.toLowerCase();
      const toolMap: Record<string, DockTool> = {
        v: 'inspect',
        l: 'layout',
        s: 'spacing',
        t: 'type',
        c: 'colors',
        r: 'borders',
        b: 'borders',
        e: 'effects',
        h: 'states',
        ',': 'settings',
      };

      if (toolMap[key]) {
        e.preventDefault();
        toggleTool(toolMap[key]);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeTool]);

  const toggleTool = (tool: DockTool) => {
    setActiveTool((current) => (current === tool ? null : tool));
  };

  const draftCount = draft?.cursor || 0;
  const tagLabel = activeElement.tag ? `<${activeElement.tag.split('.')[0]}>` : 'Element';
  const showTooltips = activeTool === null;

  const scopedList = activeElement.classes
    .split(/\s+/)
    .map(t => t.replace(/^!|!$/g, ''))
    .filter(t => scope ? t.startsWith(`${scope}:`) && !t.slice(scope.length + 1).includes(':') : !t.includes(':'))
    .map(t => (scope ? t.slice(scope.length + 1) : t));
  const widthVal =
    (!scope ? activeElement.width : '') ||
    [...scopedList].reverse().find(t => matchPropertyToken('width', t)) ||
    '';
  const isCustomWidth = Boolean(widthVal) && !['w-auto', 'w-full', 'w-1/2', 'w-fit'].includes(widthVal);
  const heightVal = [...scopedList].reverse().find(t => matchPropertyToken('height', t)) || '';
  const aspectVal = [...scopedList].reverse().find(t => matchPropertyToken('aspectRatio', t)) || '';
  const positionVal = [...scopedList].reverse().find(t => matchPropertyToken('position', t)) || '';
  const zIndexVal = [...scopedList].reverse().find(t => matchPropertyToken('zIndex', t)) || '';
  const currentBgColor = [...scopedList].reverse().find(t => matchPropertyToken('backgroundColor', t)) || '';
  const currentTextColor = [...scopedList].reverse().find(t => matchPropertyToken('textColor', t)) || '';
  const colsMatch = scopedList.find(t => /^grid-cols-(?:\d+|\[[^\]]+\])$/.test(t));
  const colsVal = colsMatch || '';
  const isCustomCols = Boolean(colsVal) && !['grid-cols-1', 'grid-cols-2', 'grid-cols-3', 'grid-cols-4'].includes(colsVal);
  const selfAlignVal = [...scopedList].reverse().find(t => /^self-(?:auto|start|center|end|stretch)$/.test(t)) || 'self-auto';
  const showStretchedRowNotice = Boolean(
    needsStartAlignment &&
    caps.inspector.controls.alignSelf.visible &&
    caps.inspector.controls.alignSelf.enabled &&
    selfAlignVal !== 'self-start'
  );

  const normalizeSizeInput = (prefix: 'w' | 'h', raw: string): string | null => {
    const clean = raw.trim().toLowerCase();
    if (!clean) return null;
    if (clean === 'hug') return `${prefix}-fit`;
    if (clean === 'fill') return `${prefix}-full`;
    if (/^(auto|full|screen|min|max|fit|px)$/.test(clean)) return `${prefix}-${clean}`;
    if (/^\d+(?:\.\d+)?$/.test(clean)) return `${prefix}-[${Math.max(1, Math.round(Number(clean)))}px]`;
    if (/^\d+(?:\.\d+)?(?:px|rem|em|%|vw|vh|dvh|svh|lvh|ch)$/.test(clean)) return `${prefix}-[${clean}]`;
    return null;
  };

  const renderedWidthPx = Math.round(parseFloat(computed?.width || '0')) || 0;
  const renderedHeightPx = Math.round(parseFloat(computed?.height || '0')) || 0;
  const formatDimensionDisplay = (tok: string, prefix: 'w' | 'h'): string => {
    if (!tok) return '';
    if (tok.startsWith(`${prefix}-[`)) return tok.slice(prefix.length + 2, -1);
    return tok.replace(new RegExp(`^${prefix}-`), '');
  };
  const parseNumericPx = (tok: string, fallbackPx: number): number => {
    const m = tok.match(/\[(\d+(?:\.\d+)?)px\]$/);
    if (m) return Math.round(parseFloat(m[1]));
    return fallbackPx > 0 ? fallbackPx : 100;
  };
  const applyDimensionValue = (axis: 'w' | 'h', raw: string) => {
    const prop = axis === 'w' ? 'width' : 'height';
    const currentTok = axis === 'w' ? widthVal : heightVal;
    const util = normalizeSizeInput(axis, raw);
    if (!util || util === currentTok) return;
    const pxMatch = util.match(/\[(\d+(?:\.\d+)?)px\]$/);
    if (lockAspect && pxMatch && renderedWidthPx > 0 && renderedHeightPx > 0 && onTriggerBackendPreview) {
      const nextPx = Math.max(1, Math.round(parseFloat(pxMatch[1])));
      const ratio = renderedWidthPx / renderedHeightPx;
      const otherPx = axis === 'w' ? Math.max(1, Math.round(nextPx / ratio)) : Math.max(1, Math.round(nextPx * ratio));
      if (axis === 'w') {
        void onTriggerBackendPreview('style', {
          property: 'width',
          value: util,
          breakpoint: scope,
          resizePair: { property: 'height', value: `h-[${otherPx}px]` },
        });
      } else {
        void onTriggerBackendPreview('style', {
          property: 'width',
          value: `w-[${otherPx}px]`,
          breakpoint: scope,
          resizePair: { property: 'height', value: util },
        });
      }
      return;
    }
    onUpdateStyle(prop, util);
  };
  const commitDimensionInput = (axis: 'w' | 'h', input: HTMLInputElement) => {
    const requested = input.value;
    if (requested === input.defaultValue) return;
    input.value = input.defaultValue;
    applyDimensionValue(axis, requested);
  };
  const handleDimensionKeyDown = (axis: 'w' | 'h', e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === 'Escape') {
      if (e.key === 'Escape') e.currentTarget.value = e.currentTarget.defaultValue;
      e.currentTarget.blur();
      return;
    }
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    const step = e.shiftKey ? 10 : 1;
    const delta = e.key === 'ArrowUp' ? step : -step;
    const tok = axis === 'w' ? widthVal : heightVal;
    const fallback = axis === 'w' ? renderedWidthPx : renderedHeightPx;
    const curPx = parseNumericPx(tok, fallback);
    const nextPx = Math.max(1, curPx + delta);
    applyDimensionValue(axis, `${nextPx}px`);
  };

  const railBtnClass = (active: boolean) =>
    `w-[38px] h-[38px] rounded-full flex items-center justify-center transition-all cursor-pointer ${active
      ? 'bg-[#16845B] text-white shadow-[0_4px_12px_rgba(22,132,91,0.28)] scale-105 font-bold'
      : 'text-[#5A6960] hover:text-[#14221B] hover:bg-[#EFF4F1] active:scale-95'
    }`;

  const tooltipClass =
    'pointer-events-none absolute right-[calc(100%+14px)] top-1/2 -translate-y-1/2 px-2.5 py-1 rounded-lg bg-white/[0.98] border border-[#DCE3DF] text-[11px] font-medium text-[#1D2B24] shadow-[0_8px_20px_rgba(15,23,42,0.12)] opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 group-focus-within:opacity-100 group-focus-within:translate-x-0 transition-all duration-150 whitespace-nowrap flex items-center gap-1.5 z-50';

  const kbdClass = 'text-[9px] px-1 py-0.5 rounded bg-[#EFF3F0] text-[#5B6961] font-mono';

  return (
    <>
      {/* 1. LIGHT FROSTED GLASS DESIGN RAIL (Smooth 340ms Slide-In, 28px margin from border) */}
      <aside
        data-editor-rail="right"
        data-dock-visible={visible ? 'true' : 'false'}
        aria-hidden={!visible}
        aria-label="Design tools dock"
        className="fixed right-[28px] top-1/2 z-50 select-none flex flex-col items-center pointer-events-auto"
      >
        <div
          role="toolbar"
          aria-label="Pro Studio Tools"
          className="w-[52px] py-3 px-1.5 rounded-full bg-white/[0.98] border border-[#DCE3DF] shadow-[0_14px_36px_-8px_rgba(15,23,42,0.12),0_4px_12px_rgba(15,23,42,0.05)] flex flex-col items-center gap-1.5 transition-all duration-200"
        >
          {/* 1. Select & Inspect */}
          <div className="relative group flex items-center justify-center">
            <button
              type="button"
              aria-label={selectedLayer ? `Inspecting ${tagLabel}` : 'Inspect tool'}
              title={selectedLayer ? `Inspecting ${tagLabel}` : 'Select & Move (V)'}
              onClick={() => toggleTool('inspect')}
              className={
                activeTool === 'inspect'
                  ? railBtnClass(true)
                  : selectedLayer
                    ? 'w-[38px] h-[38px] rounded-full flex items-center justify-center text-[#16845B] bg-[#ECFDF5] hover:bg-[#D1FAE5] transition-all cursor-pointer'
                    : railBtnClass(false)
              }
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4.5 4.5L11.5 21L14 14L21 11.5L4.5 4.5Z" />
              </svg>
            </button>
            {showTooltips && (
              <div className={tooltipClass}>
                <span>{selectedLayer ? `Inspect ${tagLabel}` : 'Select & Move'}</span>
                <kbd className={kbdClass}>V</kbd>
              </div>
            )}
          </div>

          <span className="w-6 h-[1px] bg-[#E4EAE6] my-0.5" />

          {/* 2. Layout */}
          <div className="relative group flex items-center justify-center">
            <button
              type="button"
              aria-label="Layout and display"
              title="Layout & Shapes (Display, Flex, Grid, Columns)"
              onClick={() => toggleTool('layout')}
              className={railBtnClass(activeTool === 'layout')}
            >
              <LayoutGrid size={18} strokeWidth={2} />
            </button>
            {showTooltips && (
              <div className={tooltipClass}>
                <span>Layout &amp; Grid</span>
                <kbd className={kbdClass}>L</kbd>
              </div>
            )}
          </div>

          {/* 3. Spacing */}
          <div className="relative group flex items-center justify-center">
            <button
              type="button"
              aria-label="Spacing and padding"
              title="Spacing & Box Model (Padding, Margin, Gap)"
              onClick={() => toggleTool('spacing')}
              className={railBtnClass(activeTool === 'spacing')}
            >
              <Ruler size={18} strokeWidth={2} />
            </button>
            {showTooltips && (
              <div className={tooltipClass}>
                <span>Spacing &amp; Padding</span>
                <kbd className={kbdClass}>S</kbd>
              </div>
            )}
          </div>

          {/* 4. Typography */}
          {(!selectedLayer || caps.inspector.tools.type.visible) && (
            <div className="relative group flex items-center justify-center">
              <button
                type="button"
                aria-label="Typography"
                title={caps.inspector.tools.type.reason || 'Typography (Typeface, Size, Weight, Align)'}
                onClick={() => toggleTool('type')}
                className={railBtnClass(activeTool === 'type')}
              >
                <Type size={18} strokeWidth={2.2} />
              </button>
              {showTooltips && (
                <div className={tooltipClass}>
                  <span>Typography</span>
                  <kbd className={kbdClass}>T</kbd>
                </div>
              )}
            </div>
          )}

          {/* 5. Colors & Fills */}
          <div className="relative group flex items-center justify-center">
            <button
              type="button"
              aria-label="Colors and styles"
              title="Colors & Fills (Palette, Background, Text)"
              onClick={() => toggleTool('colors')}
              className={railBtnClass(activeTool === 'colors')}
            >
              <Pipette size={18} strokeWidth={2} />
            </button>
            {showTooltips && (
              <div className={tooltipClass}>
                <span>Colors &amp; Fills</span>
                <kbd className={kbdClass}>C</kbd>
              </div>
            )}
          </div>

          {/* 6. Border & Radius */}
          <div className="relative group flex items-center justify-center">
            <button
              type="button"
              aria-label="Borders and radius"
              title="Borders & Radius (Corner Radius, Stroke)"
              onClick={() => toggleTool('borders')}
              className={railBtnClass(activeTool === 'borders')}
            >
              <Square size={18} strokeWidth={2} />
            </button>
            {showTooltips && (
              <div className={tooltipClass}>
                <span>Border &amp; Radius</span>
                <kbd className={kbdClass}>R</kbd>
              </div>
            )}
          </div>

          {/* 7. Shadows & Effects */}
          <div className="relative group flex items-center justify-center">
            <button
              type="button"
              aria-label="Shadows and effects"
              title="Shadows, Blurs & Visual Effects"
              onClick={() => toggleTool('effects')}
              className={railBtnClass(activeTool === 'effects')}
            >
              <Sparkle size={18} strokeWidth={2} />
            </button>
            {showTooltips && (
              <div className={tooltipClass}>
                <span>Shadows &amp; Effects</span>
                <kbd className={kbdClass}>E</kbd>
              </div>
            )}
          </div>

          {/* 8. States */}
          <div className="relative group flex items-center justify-center">
            <button
              type="button"
              aria-label="States"
              title="Interactive States (Default, Hover, Focus, Pressed)"
              onClick={() => toggleTool('states')}
              className={
                activeVariant && activeTool !== 'states'
                  ? 'w-[38px] h-[38px] rounded-full flex items-center justify-center bg-[#ECFDF5] text-[#16845B] border border-[#A7F3D0] transition-all cursor-pointer'
                  : railBtnClass(activeTool === 'states')
              }
            >
              <MousePointerClick size={18} strokeWidth={2} />
            </button>
            {showTooltips && (
              <div className={tooltipClass}>
                <span>Interactive States</span>
                <kbd className={kbdClass}>H</kbd>
              </div>
            )}
          </div>

          <span className="w-6 h-[1px] bg-[#E4EAE6] my-1" />

          {/* 9. Source Code */}
          <div className="relative group flex items-center justify-center">
            <button
              type="button"
              aria-label="Inspect source code"
              title="Inspect TSX Source & Tailwind Classes"
              onClick={() => toggleTool('code')}
              className={railBtnClass(activeTool === 'code')}
            >
              <Code2 size={18} strokeWidth={2} />
            </button>
            {showTooltips && (
              <div className={tooltipClass}>
                <span>Source Code</span>
                <kbd className={kbdClass}>&lt;/&gt;</kbd>
              </div>
            )}
          </div>

          {/* 10. Staged Edits Counter */}
          {usesDrafts && (
            <div className="relative group flex items-center justify-center">
              {draftCount > 0 ? (
                <button
                  type="button"
                  aria-label={`Review ${draftCount} staged changes`}
                  title={`Review ${draftCount} staged changes (⌘S)`}
                  onClick={() => toggleTool('drafts')}
                  className={`w-[34px] h-[34px] rounded-full bg-gradient-to-b from-[#189466] to-[#11714D] text-white font-bold text-[13px] flex items-center justify-center shadow-[0_2px_10px_rgba(22,132,91,0.35)] hover:brightness-105 active:scale-95 transition-all cursor-pointer ${activeTool === 'drafts' ? 'ring-2 ring-[#16845B] ring-offset-2 ring-offset-white' : ''
                    }`}
                >
                  {draftCount}
                </button>
              ) : (
                <button
                  type="button"
                  aria-label="History and staged edits"
                  title="History & Staged Edits (⌘S)"
                  onClick={() => toggleTool('drafts')}
                  className={railBtnClass(activeTool === 'drafts')}
                >
                  <History size={17} strokeWidth={2.1} />
                </button>
              )}

              {showTooltips && (
                <div className={tooltipClass}>
                  <span>{draftCount > 0 ? `${draftCount} Staged Edits` : 'History & Edits'}</span>
                  <kbd className={kbdClass}>⌘S</kbd>
                </div>
              )}
            </div>
          )}

          {/* Subtle separator */}
          <div className="w-5 h-[1px] bg-[#E2E8E4] my-0.5" />

          {/* 11. Canvas Settings & Viewport Controls */}
          <div className="relative group flex items-center justify-center">
            <button
              type="button"
              aria-label="Canvas settings and responsive viewport"
              title="Canvas & Viewport Settings (,)"
              onClick={() => toggleTool('settings')}
              className={railBtnClass(activeTool === 'settings')}
            >
              <Settings size={18} strokeWidth={1.8} />
            </button>
            {showTooltips && (
              <div className={tooltipClass}>
                <span>Canvas & Viewport</span>
                <kbd className={kbdClass}>,</kbd>
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* 2. CONTEXTUAL LIGHT FLYOUT CARD (Vertically centered beside rail at right: 96px) */}
      {activeTool !== null && (
        <div
          data-editor-panel="inspector"
          data-dock-visible={visible ? 'true' : 'false'}
          aria-hidden={!visible}
          role="dialog"
          aria-label={`${activeTool} controls`}
          style={appleTypographyStyle}
          className="fixed right-[96px] top-1/2 z-50 w-[308px] max-h-[calc(100vh-150px)] flex flex-col overflow-hidden bg-white/[0.98] border border-[#DCE3DF] rounded-[16px] shadow-[0_24px_56px_-12px_rgba(15,23,42,0.15),0_8px_20px_rgba(15,23,42,0.06)] text-xs text-[#1D2B24] antialiased"
        >
          {/* Header */}
          <div className="flex items-center justify-between px-4 pt-3.5 pb-3 border-b border-[#E7ECE9] shrink-0">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-[13px] tracking-[-0.022em] text-[#14221B]">
                {activeTool === 'inspect' && 'Element Overview'}
                {activeTool === 'type' && 'Typography Studio'}
                {activeTool === 'layout' && 'Layout & Display'}
                {activeTool === 'spacing' && 'Spacing & Box Model'}
                {activeTool === 'colors' && 'Colors & Fills'}
                {activeTool === 'borders' && 'Borders & Radius'}
                {activeTool === 'effects' && 'Shadows & Effects'}
                {activeTool === 'states' && 'Interactive States'}
                {activeTool === 'code' && 'Source Code'}
                {activeTool === 'drafts' && `Draft Changes (${draftCount})`}
                {activeTool === 'settings' && 'Canvas & Viewport'}
              </span>
              {selectedLayer && activeTool !== 'drafts' && activeTool !== 'settings' && (
                <span className="text-[10.5px] font-mono text-[#156948] bg-[#ECFDF5] px-2 py-0.5 rounded-[5px] border border-[#A7F3D0] font-medium tracking-tight truncate max-w-[110px]">
                  {multiSelectedCount > 1 ? `${multiSelectedCount} selected` : tagLabel}
                </span>
              )}
            </div>
            <button
              type="button"
              aria-label="Close panel"
              onClick={() => setActiveTool(null)}
              className="text-[#7B8880] hover:text-[#1D2B24] hover:bg-[#EFF4F1] p-1 rounded-[6px] transition cursor-pointer"
            >
              <X size={14} />
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3">
            {!selectedLayer && activeTool !== 'drafts' && activeTool !== 'settings' ? (
              <div className="py-6 px-3 text-center text-[#64746C]">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="mx-auto mb-2 text-[#8E9C94]">
                  <path d="M12 19l7-7 3 3-7 7-3-3z" />
                  <path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z" />
                </svg>
                <p className="text-xs font-medium text-[#1D2B24]">Select an element</p>
                <p className="text-[11px] text-[#64746C] mt-0.5">Click any element on the canvas to inspect &amp; style it.</p>
              </div>
            ) : (
              <>
                {activeTool === 'inspect' && (
                  <div className="space-y-2.5 text-[11px]">
                    <div className="flex justify-between py-1 border-b border-[#EFF3F0]">
                      <span className="text-[#627168]">Tag</span>
                      <span className="font-mono font-medium text-[#14221B]">{activeElement.tag}</span>
                    </div>
                    {activeElement.id && (
                      <div className="flex justify-between py-1 border-b border-[#EFF3F0]">
                        <span className="text-[#627168]">ID</span>
                        <span className="font-mono text-[#16845B]">#{activeElement.id}</span>
                      </div>
                    )}
                    {activeElement.filePath && (
                      <div className="flex justify-between py-1 border-b border-[#EFF3F0]">
                        <span className="text-[#627168]">Source</span>
                        <span className="font-mono text-[#35443C] truncate max-w-[165px]" title={`${activeElement.filePath}:${activeElement.line || ''}`}>
                          {activeElement.filePath.split(/[\\/]/).pop()}{activeElement.line ? `:${activeElement.line}` : ''}
                        </span>
                      </div>
                    )}
                    <StretchedRowHeightNotice
                      visible={showStretchedRowNotice}
                      disabled={styleDisabled}
                      disabledReason={styleDisabledReason}
                      onDecouple={() => onUpdateStyle('alignSelf', 'self-start')}
                    />
                    {overviewControls && <div className="-mx-4 border-t border-[#EFF3F0] mt-2">{overviewControls}</div>}
                    <div className="pt-1 flex items-center justify-between">
                      <button
                        type="button"
                        onClick={onDeselect}
                        className="w-full py-1.5 text-center text-[#35443C] hover:text-rose-700 bg-[#F5F7F6] hover:bg-rose-50 border border-[#E2E7E4] hover:border-rose-200 rounded-lg font-medium transition cursor-pointer text-xs"
                      >
                        Deselect Element
                      </button>
                    </div>
                  </div>
                )}

                {activeTool === 'layout' && (
                  <div className="space-y-3">
                    {caps.handles.reason === sharedResizeNotice && <p className="text-[11px] text-[#627168]">Resize handles stop where nearby elements would change size.</p>}
                    <StretchedRowHeightNotice
                      visible={showStretchedRowNotice}
                      disabled={styleDisabled}
                      disabledReason={styleDisabledReason}
                      onDecouple={() => onUpdateStyle('alignSelf', 'self-start')}
                    />
                    <div className="grid grid-cols-[1fr_22px_1fr] gap-1 items-start">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-1">
                          <label className="text-[11px] text-[#627168] font-medium">W</label>
                          <input
                            type="text"
                            aria-label="Custom width"
                            disabled={styleDisabled}
                            defaultValue={formatDimensionDisplay(widthVal, 'w')}
                            key={`w:${widthVal}`}
                            placeholder={renderedWidthPx > 0 ? `${renderedWidthPx}px` : 'auto'}
                            onBlur={(e) => commitDimensionInput('w', e.currentTarget)}
                            onKeyDown={(e) => handleDimensionKeyDown('w', e)}
                            className="h-[30px] w-full rounded-[8px] border border-[#DCE3DF] bg-[#F7F9F8] px-2 text-right font-mono text-[11px] tabular-nums text-[#1D2B24] outline-none focus:border-[#16845B]"
                          />
                        </div>
                        <div className="relative">
                          <select
                            aria-label="Width"
                            disabled={styleDisabled}
                            title={styleDisabled ? styleDisabledReason : undefined}
                            value={widthVal}
                            onChange={(e) => onUpdateStyle('width', e.target.value)}
                            className="w-full h-[30px] bg-[#F7F9F8] hover:bg-[#EFF3F0] border border-[#DCE3DF] rounded-[8px] px-2 pr-6 text-[11.5px] font-medium text-[#1D2B24] appearance-none focus:outline-none focus:border-[#16845B] cursor-pointer transition disabled:opacity-40"
                          >
                            <option value="" disabled className="bg-white text-slate-900">Sizing…</option>
                            {isCustomWidth && <option value={widthVal} disabled className="bg-white text-slate-900">{formatDimensionDisplay(widthVal, 'w')}</option>}
                            <option value="w-auto" className="bg-white text-slate-900">Auto</option>
                            <option value="w-full" className="bg-white text-slate-900">Fill (100%)</option>
                            <option value="w-1/2" className="bg-white text-slate-900">1/2 (50%)</option>
                            <option value="w-fit" className="bg-white text-slate-900">Hug content</option>
                          </select>
                          <ChevronDown size={11} className="text-[#64746C] absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                        </div>
                      </div>

                      <div className="flex justify-center pt-0.5">
                        <button
                          type="button"
                          aria-label="Lock aspect ratio"
                          aria-pressed={lockAspect}
                          title={lockAspect ? 'Aspect ratio locked' : 'Lock aspect ratio'}
                          disabled={styleDisabled}
                          onClick={() => setLockAspect(v => !v)}
                          className={`h-[30px] w-[24px] flex items-center justify-center rounded-[6px] border transition cursor-pointer ${lockAspect ? 'border-[#16845B] bg-[#ECFDF5] text-[#156948]' : 'border-transparent text-[#7B8880] hover:bg-[#EFF4F1] hover:text-[#1D2B24]'}`}
                        >
                          {lockAspect ? <Lock size={11} /> : <Unlock size={11} />}
                        </button>
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-1">
                          <label className="text-[11px] text-[#627168] font-medium">H</label>
                          <input
                            type="text"
                            aria-label="Custom height"
                            disabled={styleDisabled}
                            defaultValue={formatDimensionDisplay(heightVal, 'h')}
                            key={`h:${heightVal}`}
                            placeholder={renderedHeightPx > 0 ? `${renderedHeightPx}px` : 'auto'}
                            onBlur={(e) => commitDimensionInput('h', e.currentTarget)}
                            onKeyDown={(e) => handleDimensionKeyDown('h', e)}
                            className="h-[30px] w-full rounded-[8px] border border-[#DCE3DF] bg-[#F7F9F8] px-2 text-right font-mono text-[11px] tabular-nums text-[#1D2B24] outline-none focus:border-[#16845B]"
                          />
                        </div>
                        <div className="relative">
                          <select
                            aria-label="Height"
                            disabled={styleDisabled}
                            value={heightVal}
                            onChange={(e) => onUpdateStyle('height', e.target.value)}
                            className="w-full h-[30px] bg-[#F7F9F8] hover:bg-[#EFF3F0] border border-[#DCE3DF] rounded-[8px] px-2 pr-6 text-[11.5px] font-medium text-[#1D2B24] appearance-none focus:outline-none focus:border-[#16845B] cursor-pointer transition disabled:opacity-40"
                          >
                            <option value="" disabled className="bg-white text-slate-900">Sizing…</option>
                            {heightVal && !['h-auto', 'h-full', 'h-screen', 'h-fit'].includes(heightVal) && (
                              <option value={heightVal} disabled className="bg-white text-slate-900">{formatDimensionDisplay(heightVal, 'h')}</option>
                            )}
                            <option value="h-auto" className="bg-white text-slate-900">Auto</option>
                            <option value="h-full" className="bg-white text-slate-900">Fill (100%)</option>
                            <option value="h-screen" className="bg-white text-slate-900">Screen (100vh)</option>
                            <option value="h-fit" className="bg-white text-slate-900">Hug content</option>
                          </select>
                          <ChevronDown size={11} className="text-[#64746C] absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                        </div>
                      </div>
                    </div>

                    {/* Aspect Ratio + Position + Z-Index */}
                    <div className="grid grid-cols-3 gap-1">
                      <select
                        aria-label="Aspect Ratio"
                        disabled={styleDisabled}
                        value={aspectVal}
                        onChange={(e) => onUpdateStyle('aspectRatio', e.target.value)}
                        className="h-[30px] rounded-[8px] border border-[#DCE3DF] bg-[#F7F9F8] px-1.5 text-[11px] font-medium text-[#1D2B24] focus:outline-none focus:border-[#16845B]"
                      >
                        <option value="" disabled>Ratio</option>
                        <option value="aspect-auto">Auto</option>
                        <option value="aspect-square">1:1</option>
                        <option value="aspect-video">16:9</option>
                      </select>
                      <select
                        aria-label="Position"
                        disabled={styleDisabled}
                        value={positionVal}
                        onChange={(e) => onUpdateStyle('position', e.target.value)}
                        className="h-[30px] rounded-[8px] border border-[#DCE3DF] bg-[#F7F9F8] px-1.5 text-[11px] font-medium text-[#1D2B24] focus:outline-none focus:border-[#16845B]"
                      >
                        <option value="" disabled>Pos</option>
                        <option value="static">Static</option>
                        <option value="relative">Relative</option>
                        <option value="sticky">Sticky</option>
                        <option value="absolute">Absolute</option>
                        <option value="fixed">Fixed</option>
                      </select>
                      <select
                        aria-label="Z-Index"
                        disabled={styleDisabled}
                        value={zIndexVal}
                        onChange={(e) => onUpdateStyle('zIndex', e.target.value)}
                        className="h-[30px] rounded-[8px] border border-[#DCE3DF] bg-[#F7F9F8] px-1.5 text-[11px] font-medium text-[#1D2B24] focus:outline-none focus:border-[#16845B]"
                      >
                        <option value="" disabled>Z-Index</option>
                        <option value="z-auto">Auto</option>
                        <option value="z-0">z-0</option>
                        <option value="z-10">z-10</option>
                        <option value="z-20">z-20</option>
                        <option value="z-30">z-30</option>
                        <option value="z-50">z-50</option>
                      </select>
                    </div>

                    {caps.inspector.controls.gridTemplateColumns.visible && (
                      <div className="space-y-1">
                        <div className="flex items-center justify-between">
                          <label className="text-[11.5px] text-[#627168] font-medium tracking-[-0.01em]">Layout columns</label>
                          <span className="font-mono text-[10px] text-[#495850] bg-[#F3F6F4] px-1.5 py-0.5 rounded-[4px] border border-[#E1E7E3] tracking-tight tabular-nums">
                            {colsVal || 'auto'}
                          </span>
                        </div>
                        <div className="relative">
                          <select
                            aria-label="Layout columns"
                            disabled={disabled || !caps.inspector.controls.gridTemplateColumns.enabled}
                            title={!caps.inspector.controls.gridTemplateColumns.enabled ? caps.inspector.controls.gridTemplateColumns.reason : undefined}
                            value={colsVal}
                            onChange={(e) => onUpdateStyle('gridTemplateColumns', e.target.value)}
                            className="w-full h-[30px] bg-[#F7F9F8] hover:bg-[#EFF3F0] border border-[#DCE3DF] rounded-[8px] px-2.5 text-[11.5px] font-medium tracking-[-0.015em] text-[#1D2B24] appearance-none focus:outline-none focus:border-[#16845B] cursor-pointer transition disabled:opacity-40"
                          >
                            <option value="" disabled className="bg-white text-slate-900">Columns (auto)</option>
                            {isCustomCols && <option value={colsVal} disabled className="bg-white text-slate-900">{colsVal}</option>}
                            <option value="grid-cols-1" className="bg-white text-slate-900">1 Col</option>
                            <option value="grid-cols-2" className="bg-white text-slate-900">2 Cols</option>
                            <option value="grid-cols-3" className="bg-white text-slate-900">3 Cols</option>
                            <option value="grid-cols-4" className="bg-white text-slate-900">4 Cols</option>
                          </select>
                          <ChevronDown size={12} className="text-[#64746C] absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        </div>
                      </div>
                    )}

                    <LayoutMatrix
                      classes={activeElement.classes}
                      computed={computed}
                      scope={scope}
                      capabilities={caps}
                      disabled={styleDisabled}
                      disabledReason={styleDisabledReason}
                      onChange={onUpdateStyle}
                    />
                    {layoutExtraControls}
                  </div>
                )}

                {activeTool === 'type' && (
                  caps.inspector.sections.typography.visible ? (
                    <TypographyStudio
                      classes={activeElement.classes}
                      scope={scope}
                      showTextColor={caps.inspector.controls.textColor.visible}
                      disabled={styleDisabled || !caps.inspector.sections.typography.enabled}
                      disabledReason={!caps.inspector.sections.typography.enabled ? (caps.inspector.sections.typography.reason || styleDisabledReason) : styleDisabledReason}
                      onChange={onUpdateStyle}
                      onApplyPreset={onApplyTextPreset}
                    />
                  ) : (
                    <p className="py-3 text-[11px] text-[#64746C]">Typography controls apply only to text-capable elements.</p>
                  )
                )}

                {activeTool === 'spacing' && (
                  <BoxModelControl
                    classes={activeElement.classes}
                    scope={scope}
                    disabled={styleDisabled}
                    disabledReason={styleDisabledReason}
                    onChange={onUpdateStyle}
                    onBatchChange={onApplyStylePreset ? (changes, label) => onApplyStylePreset({ id: 'spacing-batch', label: label || 'Spacing', changes }) : undefined}
                  />
                )}

                {activeTool === 'colors' && (
                  <div className="space-y-3.5">
                    <ColorPicker
                      label="Background Fill"
                      prefix="bg"
                      value={currentBgColor}
                      disabled={styleDisabled}
                      onChange={(util) => onUpdateStyle('backgroundColor', util)}
                    />

                    {caps.inspector.controls.textColor.visible && (
                      <div className="pt-2.5 border-t border-[#E8EEEA]">
                        <ColorPicker
                          label="Text Color"
                          prefix="text"
                          value={currentTextColor}
                          disabled={disabled || !caps.inspector.controls.textColor.enabled}
                          onChange={(util) => onUpdateStyle('textColor', util)}
                        />
                      </div>
                    )}
                  </div>
                )}

                {activeTool === 'borders' && (
                  <AppearanceStudio
                    classes={activeElement.classes}
                    scope={scope}
                    disabled={styleDisabled}
                    disabledReason={styleDisabledReason}
                    onChange={onUpdateStyle}
                  />
                )}

                {activeTool === 'effects' && (
                  <AppearanceControls
                    key={`${selectedLayer || activeElement.id || activeElement.filePath}:${scope}`}
                    defaultOpen
                    classes={activeElement.classes}
                    computed={computed}
                    scope={scope}
                    disabled={styleDisabled || !caps.inspector.tools.effects.enabled}
                    disabledReason={!caps.inspector.tools.effects.enabled ? (caps.inspector.tools.effects.reason || styleDisabledReason) : styleDisabledReason}
                    onChange={onUpdateStyle}
                    onApplyPreset={onApplyStylePreset}
                  />
                )}

                {activeTool === 'states' && (
                  <div className="space-y-2">
                    <p className="text-[11px] text-[#627168] font-medium tracking-[-0.01em] mb-1">
                      Preview &amp; style interaction states:
                    </p>
                    <div className="grid grid-cols-2 gap-1.5">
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
                          onClick={() => onSetActiveVariant(variant.id)}
                          aria-pressed={activeVariant === variant.id}
                          className={`h-[30px] rounded-[8px] text-[11.5px] font-medium tracking-[-0.015em] transition cursor-pointer flex items-center justify-center ${activeVariant === variant.id
                            ? 'bg-[#16845B] text-white font-semibold shadow-[0_2px_8px_rgba(22,132,91,0.24)]'
                            : 'bg-[#F5F7F6] text-[#35443C] hover:bg-[#EAEFEB] hover:text-[#14221B] border border-[#E2E7E4]'
                            }`}
                        >
                          {variant.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {activeTool === 'code' && (
                  <div className="space-y-2.5 text-[11px]">
                    <div className="flex justify-between py-1 border-b border-[#EFF3F0]">
                      <span className="text-[#627168]">Element Tag</span>
                      <span className="font-mono font-medium text-[#16845B]">&lt;{activeElement.tag}&gt;</span>
                    </div>
                    {activeElement.filePath && (
                      <div className="flex justify-between py-1 border-b border-[#EFF3F0]">
                        <span className="text-[#627168]">Source</span>
                        <span className="font-mono text-[#35443C] truncate max-w-[165px]" title={`${activeElement.filePath}:${activeElement.line || ''}`}>
                          {activeElement.filePath.split(/[\\/]/).pop()}{activeElement.line ? `:${activeElement.line}` : ''}
                        </span>
                      </div>
                    )}
                    <div className="py-1 space-y-2">
                      <span className="text-[#627168] block">Tailwind Classes</span>
                      <div className="p-2.5 rounded-lg bg-[#F5F7F6] border border-[#E2E7E5] font-mono text-[10px] text-[#176849] leading-relaxed max-h-[220px] overflow-y-auto flex flex-wrap gap-1">
                        {activeElement.classes.trim()
                          ? activeElement.classes.trim().split(/\s+/).map((cls, i) => (
                            <span
                              key={`${cls}-${i}`}
                              className="inline-flex items-center gap-1 pl-1.5 pr-1 py-0.5 rounded bg-white border border-[#DCE3DF] text-[#156948] group"
                            >
                              <span>{cls}</span>
                              {onRemoveClassToken && caps.inspector.tools.code.enabled && (
                                <button
                                  type="button"
                                  disabled={disabled}
                                  aria-label={`Remove class ${cls}`}
                                  title={`Remove ${cls}`}
                                  onClick={() => onRemoveClassToken(cls)}
                                  className="text-[#8A978F] hover:text-rose-600 rounded p-0.2 transition cursor-pointer disabled:opacity-40"
                                >
                                  <X size={10} />
                                </button>
                              )}
                            </span>
                          ))
                          : <span className="text-[#8A978F]">No utility classes</span>}
                      </div>
                      {onAddClassToken && caps.inspector.tools.code.enabled && (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            const tok = newClassDraft.trim();
                            if (!tok || disabled) return;
                            onAddClassToken(tok);
                            setNewClassDraft('');
                          }}
                          className="flex items-center gap-1.5"
                        >
                          <input
                            type="text"
                            aria-label="Add Tailwind class"
                            value={newClassDraft}
                            onChange={(e) => setNewClassDraft(e.target.value)}
                            disabled={disabled}
                            placeholder="Add class (e.g. truncate)…"
                            className="flex-1 min-w-0 h-[30px] px-2.5 rounded-[8px] bg-[#F7F9F8] border border-[#DCE3DF] focus:border-[#16845B] focus:outline-none font-mono text-[11px] text-[#1D2B24] placeholder:text-[#94A199] disabled:opacity-50"
                          />
                          <button
                            type="submit"
                            disabled={disabled || !newClassDraft.trim()}
                            className="h-[30px] px-2.5 rounded-[8px] bg-[#16845B] hover:bg-[#11714D] text-white text-[11px] font-medium transition cursor-pointer disabled:opacity-40 disabled:cursor-default shrink-0"
                          >
                            Add
                          </button>
                        </form>
                      )}
                    </div>
                  </div>
                )}

                {activeTool === 'drafts' && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[#1D2B24]">
                        {draftCount} staged change{draftCount === 1 ? '' : 's'}
                      </span>
                      <button
                        type="button"
                        onClick={onDiscardDraft}
                        disabled={disabled || draftCount === 0 || isApplying}
                        className="text-[#627168] hover:text-rose-600 transition cursor-pointer text-[11px] disabled:opacity-40 disabled:cursor-default disabled:hover:text-[#627168]"
                      >
                        Discard all
                      </button>
                    </div>

                    {draft?.frames && draft.frames.length > 1 && (
                      <ol className="max-h-48 overflow-y-auto space-y-1 py-1 pl-4 list-decimal text-[11px] text-[#46554C] leading-snug border-y border-[#E7ECE9]">
                        {draft.frames.slice(1, draftCount + 1).map((frame, index) => (
                          <li key={index} className="py-0.5">
                            {frame.edit?.summary || 'Restored original value'}
                          </li>
                        ))}
                      </ol>
                    )}

                    <button
                      type="button"
                      onClick={onRequestSave}
                      disabled={disabled || draftCount === 0 || isApplying}
                      className="w-full py-2 rounded-xl bg-[#16845B] hover:bg-[#11714D] text-white font-semibold text-xs transition shadow-sm flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
                    >
                      <Save size={13} />
                      <span>{isApplying ? 'Saving…' : 'Save all changes'}</span>
                    </button>
                  </div>
                )}

                {activeTool === 'settings' && (
                  <div className="space-y-3 dockSettingsPanel w-full overflow-hidden">
                    <div className="p-3 bg-[#F8FAF9] rounded-[14px] border border-[#E2E8E4] space-y-3 w-full overflow-hidden">
                      <div className="flex items-center space-x-1.5 pb-2 border-b border-[#E8EEEA]">
                        <Sliders size={13} className="text-[#1B835A]" />
                        <span className="text-[12px] font-semibold text-[#1F2E25]">Viewport & Responsive</span>
                      </div>
                      <div className="w-full overflow-hidden">
                        {canvasControls}
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
