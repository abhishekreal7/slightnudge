'use client';

import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Eye,
  SlidersHorizontal,
  Type,
  Maximize2,
  LayoutGrid,
  Box,
  Palette,
  Square,
  Sparkles,
  Zap,
  Code2,
  Copy,
  ExternalLink,
  RotateCcw,
  Check,
  AlertTriangle,
  Laptop2,
  Tablet,
  Smartphone,
  X,
  Link as LinkIcon,
  Unlink,
} from 'lucide-react';

import { resolveEffectiveValue, type EffectiveResolution } from '@/lib/slightnudge/effective-value';
import { checkWcagContrast, type WcagContrastResult } from '@/lib/slightnudge/color-contrast';
import {
  groupDraftEntries,
  type DraftEntry,
  type NetDraftGroup,
} from '@/lib/slightnudge/draft-view-model';
import styles from './docked-inspector.module.css';

export interface ActiveElementState {
  layerKey: string;
  name: string;
  tag: string;
  filePath: string;
  line: number;
  column?: number;
  classes: string;
  text?: string;
  id?: string;
  instance?: string;
  parentDisplay?: string;
  previewStyle?: Record<string, any>;
}

export interface DockedInspectorProps {
  activeElement: ActiveElementState | null;
  selectedLayer: string | null;
  setSelectedLayer: (layer: string | null) => void;
  ancestors?: { key: string; name: string; tag: string }[];
  updateStyle: (property: string, value: string) => void;
  updateText?: (text: string) => void;
  draftEntries: DraftEntry[];
  onSave: () => void;
  onDiscardGroup: (group: NetDraftGroup) => void;
  isSaving: boolean;
  saveFeedback?: 'saved' | 'error' | null;
  activeBreakpoint: string;
  setActiveBreakpoint: (bp: string) => void;
  activeVariant: string;
  setActiveVariant: (v: string) => void;
  previewTheme: 'light' | 'dark';
  setPreviewTheme: (t: 'light' | 'dark') => void;
  viewportWidth: number | null;
  setViewportWidth: (w: number) => void;
  breakpoint: 'desktop' | 'tablet' | 'mobile';
  setBreakpoint: (bp: 'desktop' | 'tablet' | 'mobile') => void;
  disabled: boolean;
  inspectorWidth: number;
  setInspectorWidth: (w: number | ((prev: number) => number)) => void;
  collapsed: boolean;
  setCollapsed: (c: boolean | ((prev: boolean) => boolean)) => void;
  onHoverElement?: (layerKey: string | null) => void;
  onOpenInEditor?: (filePath: string, line: number) => void;
  statusText?: string;
  extraControls?: React.ReactNode;
}

const PROJECT_THEME_COLORS = [
  { name: 'slate-900', label: 'Slate 900', hex: '#0f172a' },
  { name: 'slate-800', label: 'Slate 800', hex: '#1e293b' },
  { name: 'slate-700', label: 'Slate 700', hex: '#334155' },
  { name: 'slate-600', label: 'Slate 600', hex: '#475569' },
  { name: 'slate-500', label: 'Slate 500', hex: '#64748b' },
  { name: 'slate-200', label: 'Slate 200', hex: '#e2e8f0' },
  { name: 'slate-100', label: 'Slate 100', hex: '#f1f5f9' },
  { name: 'slate-50', label: 'Slate 50', hex: '#f8fafc' },
  { name: 'white', label: 'White', hex: '#ffffff' },
  { name: 'black', label: 'Black', hex: '#000000' },
  { name: 'emerald-600', label: 'Emerald 600', hex: '#059669' },
  { name: 'emerald-500', label: 'Emerald 500', hex: '#10b981' },
  { name: 'blue-600', label: 'Blue 600', hex: '#2563eb' },
  { name: 'blue-500', label: 'Blue 500', hex: '#3b82f6' },
  { name: 'rose-600', label: 'Rose 600', hex: '#e11d48' },
  { name: 'rose-500', label: 'Rose 500', hex: '#f43f5e' },
  { name: 'transparent', label: 'Transparent', hex: 'transparent' },
];

export function DockedInspector(props: DockedInspectorProps) {
  const {
    activeElement,
    selectedLayer,
    setSelectedLayer,
    ancestors = [],
    updateStyle,
    updateText,
    draftEntries,
    onSave,
    onDiscardGroup,
    isSaving,
    saveFeedback,
    activeBreakpoint,
    setActiveBreakpoint,
    activeVariant,
    setActiveVariant,
    previewTheme,
    setPreviewTheme,
    viewportWidth,
    setViewportWidth,
    breakpoint,
    setBreakpoint,
    disabled,
    inspectorWidth,
    setInspectorWidth,
    collapsed,
    setCollapsed,
    onHoverElement,
    onOpenInEditor,
    statusText = 'AST Synced',
    extraControls,
  } = props;

  // Persisted open sections per element type
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    size: true,
    layout: true,
    spacing: true,
    typography: true,
    fill: true,
    border: false,
    effects: false,
    states: false,
    source: false,
    advancedSize: false,
  });

  const toggleSection = (id: string) => {
    setOpenSections((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  // Keyboard shortcut Alt+I or Mod+I to toggle inspector
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.altKey || e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'i') {
        e.preventDefault();
        setCollapsed((c) => !c);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [setCollapsed]);

  // Width input state (avoid overlapping 4 digits)
  const currentWidthVal = viewportWidth ?? (breakpoint === 'mobile' ? 375 : breakpoint === 'tablet' ? 768 : 1200);
  const [widthInput, setWidthInput] = useState(String(currentWidthVal));
  useEffect(() => {
    setWidthInput(String(currentWidthVal));
  }, [currentWidthVal]);

  const isTextElement = Boolean(
    activeElement && ['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'span', 'a', 'button', 'label'].includes(activeElement.tag.toLowerCase())
  );

  const isFlexOrGridChild = Boolean(
    activeElement && activeElement.parentDisplay && /flex|grid/.test(activeElement.parentDisplay)
  );

  // Grouped net changes
  const netDraftGroups = useMemo(() => groupDraftEntries(draftEntries), [draftEntries]);

  // Effective values resolution at current preview condition
  const resolutionContext = useMemo(
    () => ({
      width: currentWidthVal,
      state: activeVariant || 'default',
      theme: previewTheme,
    }),
    [currentWidthVal, activeVariant, previewTheme]
  );

  const classes = activeElement?.classes || '';

  const effectiveFontSize = useMemo(() => resolveEffectiveValue(classes, 'fontSize', resolutionContext), [classes, resolutionContext]);
  const effectiveFontWeight = useMemo(() => resolveEffectiveValue(classes, 'fontWeight', resolutionContext), [classes, resolutionContext]);
  const effectiveTextColor = useMemo(() => resolveEffectiveValue(classes, 'textColor', resolutionContext), [classes, resolutionContext]);
  const effectiveBgColor = useMemo(() => resolveEffectiveValue(classes, 'backgroundColor', resolutionContext), [classes, resolutionContext]);
  const effectiveLineHeight = useMemo(() => resolveEffectiveValue(classes, 'lineHeight', resolutionContext), [classes, resolutionContext]);
  const effectiveLetterSpacing = useMemo(() => resolveEffectiveValue(classes, 'letterSpacing', resolutionContext), [classes, resolutionContext]);
  const effectiveWidth = useMemo(() => resolveEffectiveValue(classes, 'width', resolutionContext), [classes, resolutionContext]);
  const effectiveHeight = useMemo(() => resolveEffectiveValue(classes, 'height', resolutionContext), [classes, resolutionContext]);
  const effectiveDisplay = useMemo(() => resolveEffectiveValue(classes, 'display', resolutionContext), [classes, resolutionContext]);

  // C3: Contrast warning calculation
  const contrastResult: WcagContrastResult | null = useMemo(() => {
    if (!effectiveTextColor?.utility) return null;
    const fg = effectiveTextColor.value;
    const bg = effectiveBgColor?.value || 'white';
    const isLarge = effectiveFontSize?.value ? ['lg', 'xl', '2xl', '3xl', '4xl', '5xl', '6xl', '7xl', '8xl', '9xl'].includes(effectiveFontSize.value) : false;
    return checkWcagContrast(fg, bg, isLarge);
  }, [effectiveTextColor, effectiveBgColor, effectiveFontSize]);

  // Resizing logic (280 to 480 px, default 320 px)
  const isResizingRef = useRef(false);
  const startXRef = useRef(0);
  const startWidthRef = useRef(inspectorWidth);

  const handlePointerDownResizer = (e: React.PointerEvent) => {
    e.preventDefault();
    isResizingRef.current = true;
    startXRef.current = e.clientX;
    startWidthRef.current = inspectorWidth;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handlePointerMoveResizer = (e: React.PointerEvent) => {
    if (!isResizingRef.current) return;
    const delta = startXRef.current - e.clientX;
    const newWidth = Math.max(280, Math.min(480, startWidthRef.current + delta));
    setInspectorWidth(newWidth);
    try {
      localStorage.setItem('slightnudge:inspector-width', String(newWidth));
    } catch {}
  };

  const handlePointerUpResizer = (e: React.PointerEvent) => {
    if (isResizingRef.current) {
      isResizingRef.current = false;
      try {
        (e.target as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {}
    }
  };

  const handleDoubleClickResizer = () => {
    setInspectorWidth(320);
    try {
      localStorage.setItem('slightnudge:inspector-width', '320');
    } catch {}
  };

  if (collapsed) return null;

  return (
    <aside
      data-editor-panel="inspector"
      aria-label="Inspector"
      className={styles.inspector}
      style={{ width: `${inspectorWidth}px` }}
    >
      {/* Resizer Handle */}
      <div
        role="separator"
        aria-label="Resize inspector"
        aria-orientation="vertical"
        aria-valuemin={280}
        aria-valuemax={480}
        aria-valuenow={inspectorWidth}
        tabIndex={0}
        className={styles.divider}
        onPointerDown={handlePointerDownResizer}
        onPointerMove={handlePointerMoveResizer}
        onPointerUp={handlePointerUpResizer}
        onDoubleClick={handleDoubleClickResizer}
      />

      {/* ---------------------------------------------------- */}
      {/* B3: STICKY CONTEXT BAR                               */}
      {/* ---------------------------------------------------- */}
      <div className={styles.contextBar}>
        {/* One-line summary */}
        <div className={styles.contextSummary}>
          <span>
            Editing: {activeVariant ? activeVariant.charAt(0).toUpperCase() + activeVariant.slice(1) : 'Default'} ·{' '}
            {activeBreakpoint ? `${activeBreakpoint} and up` : 'All sizes'} ·{' '}
            {previewTheme === 'dark' ? 'Dark' : 'Light'}
          </span>
          <span style={{ fontSize: '10px', color: '#10b981', fontWeight: 600 }} title="Live engine connection">
            ● {statusText}
          </span>
        </div>

        {/* Viewport Toggles & Numeric Width */}
        <div className={styles.contextRow}>
          <span className={styles.contextLabel}>Viewport</span>
          <div className="flex items-center gap-2">
            <div className={styles.segmented} role="group" aria-label="Viewport size">
              <button
                type="button"
                aria-pressed={breakpoint === 'desktop'}
                onClick={() => {
                  setBreakpoint('desktop');
                  setViewportWidth(1200);
                }}
                title="Desktop (1200px)"
              >
                <Laptop2 size={12} />
              </button>
              <button
                type="button"
                aria-pressed={breakpoint === 'tablet'}
                onClick={() => {
                  setBreakpoint('tablet');
                  setViewportWidth(768);
                }}
                title="Tablet (768px)"
              >
                <Tablet size={12} />
              </button>
              <button
                type="button"
                aria-pressed={breakpoint === 'mobile'}
                onClick={() => {
                  setBreakpoint('mobile');
                  setViewportWidth(375);
                }}
                title="Mobile (375px)"
              >
                <Smartphone size={12} />
              </button>
            </div>

            {/* Inner unit suffix (px) without overlapping 4 digits */}
            <div className="flex items-center bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5 text-xs">
              <input
                aria-label="Preview width"
                type="number"
                min="240"
                max="3840"
                step="1"
                value={widthInput}
                onChange={(e) => setWidthInput(e.target.value)}
                onBlur={() => {
                  const val = Number(widthInput);
                  if (val >= 240 && val <= 3840) setViewportWidth(val);
                  else setWidthInput(String(currentWidthVal));
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur();
                }}
                className="w-11 bg-transparent border-0 outline-none text-right font-medium text-slate-800"
              />
              <span className="text-[10px] text-slate-400 ml-0.5">px</span>
            </div>
          </div>
        </div>

        {/* Edit Scope (replaces "Apply to") */}
        <div className={styles.contextRow}>
          <span className={styles.contextLabel}>Edit scope</span>
          <select
            aria-label="Edit scope"
            value={activeBreakpoint}
            onChange={(e) => setActiveBreakpoint(e.target.value)}
            className="text-xs bg-slate-50 border border-slate-200 rounded px-2 py-1 min-w-0"
          >
            <option value="">All sizes</option>
            <option value="up">This breakpoint and up</option>
            <option value="only">Only this breakpoint</option>
            {activeBreakpoint && activeBreakpoint !== 'up' && activeBreakpoint !== 'only' && (
              <option value={activeBreakpoint}>{activeBreakpoint} and up</option>
            )}
          </select>
        </div>

        {/* State (Pressed becomes Active) & Theme */}
        <div className={styles.contextRow}>
          <div className="flex items-center gap-1.5">
            <span className={styles.contextLabel}>State</span>
            <div className={styles.segmented} role="group" aria-label="Interaction state">
              {[
                { id: '', label: 'Default' },
                { id: 'hover', label: 'Hover' },
                { id: 'focus-visible', label: 'Focus' },
                { id: 'active', label: 'Active' },
              ].map((st) => (
                <button
                  key={st.id}
                  type="button"
                  aria-pressed={activeVariant === st.id}
                  onClick={() => setActiveVariant(st.id)}
                >
                  {st.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <span className={styles.contextLabel}>Theme</span>
            <div className={styles.segmented} role="group" aria-label="Theme">
              <button
                type="button"
                aria-pressed={previewTheme === 'light'}
                onClick={() => setPreviewTheme('light')}
                title="Light mode"
              >
                Light
              </button>
              <button
                type="button"
                aria-pressed={previewTheme === 'dark'}
                onClick={() => setPreviewTheme('dark')}
                title="Dark mode"
              >
                Dark
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* ---------------------------------------------------- */}
      {/* SECTIONS COLUMN                                      */}
      {/* ---------------------------------------------------- */}
      <div className={styles.scrollColumn}>
        {!activeElement ? (
          <div className="flex flex-col items-center justify-center p-8 text-center text-slate-400">
            <Box size={24} strokeWidth={1.5} className="mb-2 text-slate-300" />
            <strong className="text-slate-600 text-xs">No element selected</strong>
            <p className="text-[11px] mt-1">Select an element on the canvas to inspect its styles.</p>
          </div>
        ) : (
          <>
            {/* 1. SELECTION HEADER (B2 #1) */}
            <div aria-label="Selection header" className="bg-slate-50 border border-slate-200 rounded-lg p-2.5 flex flex-col gap-1 text-[11px]">
              <div className="flex items-center gap-1 text-slate-400 flex-wrap">
                {ancestors.map((anc) => (
                  <React.Fragment key={anc.key}>
                    <button
                      type="button"
                      onClick={() => setSelectedLayer(anc.key)}
                      className="hover:text-emerald-700 underline cursor-pointer"
                    >
                      {anc.name || anc.tag}
                    </button>
                    <span>›</span>
                  </React.Fragment>
                ))}
                <span className="font-semibold text-slate-800">{activeElement.name}</span>
                <span className="font-mono text-[10px] bg-slate-200 text-slate-700 px-1 rounded">
                  &lt;{activeElement.tag}&gt;
                </span>
              </div>
              <div className="flex items-center justify-between text-[10px] text-slate-500 font-mono mt-0.5">
                <span className="truncate max-w-[180px]">{activeElement.filePath}:{activeElement.line}</span>
                {onOpenInEditor && (
                  <button
                    type="button"
                    onClick={() => onOpenInEditor(activeElement.filePath, activeElement.line)}
                    className="flex items-center gap-1 text-emerald-600 hover:text-emerald-700 font-sans"
                    title="Open file in IDE"
                  >
                    <span>Open</span>
                    <ExternalLink size={10} />
                  </button>
                )}
              </div>
            </div>

            {/* 2. SIZE (B2 #2) */}
            <div aria-label="Size section">
              <button
                type="button"
                className={styles.sectionHeader}
                aria-expanded={openSections.size}
                onClick={() => toggleSection('size')}
              >
                <span className={styles.sectionTitle}>
                  {openSections.size ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                  <span>Size</span>
                </span>
                {effectiveWidth && (
                  <span className="text-[10px] font-mono text-slate-400">
                    {effectiveWidth.value}
                  </span>
                )}
              </button>

              {openSections.size && (
                <div className={styles.sectionBody}>
                  {/* Width Row with Hug / Fill / Fixed */}
                  <div className={styles.propertyRow}>
                    <span className={styles.propertyLabel}>
                      {effectiveWidth && <span className={styles.provenanceDot} title={`From ${effectiveWidth.provenance}`} />}
                      <span>Width</span>
                    </span>
                    <div className="flex items-center gap-1 min-w-0">
                      {effectiveWidth?.isCustom && (
                        <span className={styles.customPill}>Custom · {effectiveWidth.value}</span>
                      )}
                      <select
                        aria-label="Width preset"
                        value={effectiveWidth?.utility || ''}
                        onChange={(e) => updateStyle('width', e.target.value)}
                        className="text-xs bg-slate-50 border border-slate-200 rounded px-2 py-1 min-w-0"
                      >
                        <option value="" disabled>Auto</option>
                        <option value="w-auto">Hug (auto)</option>
                        <option value="w-full">Fill (full)</option>
                        <option value="w-fit">Fit</option>
                        <option value="w-1/2">50%</option>
                      </select>
                    </div>
                  </div>

                  {/* Height Row */}
                  <div className={styles.propertyRow}>
                    <span className={styles.propertyLabel}>
                      {effectiveHeight && <span className={styles.provenanceDot} title={`From ${effectiveHeight.provenance}`} />}
                      <span>Height</span>
                    </span>
                    <div className="flex items-center gap-1 min-w-0">
                      {effectiveHeight?.isCustom && (
                        <span className={styles.customPill}>Custom · {effectiveHeight.value}</span>
                      )}
                      <select
                        aria-label="Height preset"
                        value={effectiveHeight?.utility || ''}
                        onChange={(e) => updateStyle('height', e.target.value)}
                        className="text-xs bg-slate-50 border border-slate-200 rounded px-2 py-1 min-w-0"
                      >
                        <option value="" disabled>Auto</option>
                        <option value="h-auto">Hug (auto)</option>
                        <option value="h-full">Fill (full)</option>
                        <option value="h-screen">Screen</option>
                      </select>
                    </div>
                  </div>

                  {/* Advanced Disclosure: Min & Max Width/Height */}
                  <div className="pt-1">
                    <button
                      type="button"
                      className="text-[11px] font-medium text-slate-500 hover:text-slate-800 flex items-center gap-1"
                      onClick={() => toggleSection('advancedSize')}
                      aria-expanded={openSections.advancedSize}
                    >
                      {openSections.advancedSize ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
                      <span>Min / Max limits</span>
                    </button>
                    {openSections.advancedSize && (
                      <div className="pl-3 pt-2 flex flex-col gap-2 border-l border-slate-200 ml-1 mt-1">
                        <div className={styles.propertyRow}>
                          <span className={styles.propertyLabel}>Max width</span>
                          <select
                            aria-label="Maximum width"
                            value={resolveEffectiveValue(classes, 'maxWidth', resolutionContext)?.utility || ''}
                            onChange={(e) => updateStyle('maxWidth', e.target.value)}
                            className="text-xs bg-slate-50 border border-slate-200 rounded px-2 py-1 min-w-0"
                          >
                            <option value="">No limit</option>
                            <option value="max-w-xs">XS (20rem)</option>
                            <option value="max-w-sm">SM (24rem)</option>
                            <option value="max-w-md">MD (28rem)</option>
                            <option value="max-w-lg">LG (32rem)</option>
                            <option value="max-w-xl">XL (36rem)</option>
                            <option value="max-w-2xl">2XL (42rem)</option>
                            <option value="max-w-3xl">3XL (48rem)</option>
                            <option value="max-w-4xl">4XL (56rem)</option>
                            <option value="max-w-5xl">5XL (64rem)</option>
                            <option value="max-w-6xl">6XL (72rem)</option>
                            <option value="max-w-7xl">7XL (80rem)</option>
                          </select>
                        </div>
                        <div className={styles.propertyRow}>
                          <span className={styles.propertyLabel}>Max height</span>
                          <select
                            aria-label="Maximum height"
                            value={resolveEffectiveValue(classes, 'maxHeight', resolutionContext)?.utility || ''}
                            onChange={(e) => updateStyle('maxHeight', e.target.value)}
                            className="text-xs bg-slate-50 border border-slate-200 rounded px-2 py-1 min-w-0"
                          >
                            <option value="">No limit</option>
                            <option value="max-h-full">Full</option>
                            <option value="max-h-screen">Screen</option>
                          </select>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* 3. LAYOUT (B2 #3) */}
            <div aria-label="Layout section">
              <button
                type="button"
                className={styles.sectionHeader}
                aria-expanded={openSections.layout}
                onClick={() => toggleSection('layout')}
              >
                <span className={styles.sectionTitle}>
                  {openSections.layout ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                  <span>Layout</span>
                </span>
                {effectiveDisplay && (
                  <span className="text-[10px] font-mono text-slate-400">
                    {effectiveDisplay.value}
                  </span>
                )}
              </button>

              {openSections.layout && (
                <div className={styles.sectionBody}>
                  {/* Display */}
                  <div className={styles.propertyRow}>
                    <span className={styles.propertyLabel}>Display</span>
                    <select
                      aria-label="Display"
                      value={effectiveDisplay?.utility || 'block'}
                      onChange={(e) => updateStyle('display', e.target.value)}
                      className="text-xs bg-slate-50 border border-slate-200 rounded px-2 py-1 min-w-0"
                    >
                      <option value="block">Block</option>
                      <option value="flex">Flex</option>
                      <option value="grid">Grid</option>
                      <option value="inline-block">Inline block</option>
                      <option value="inline-flex">Inline flex</option>
                      <option value="hidden">Hidden</option>
                    </select>
                  </div>

                  {/* Direction & Wrap (Flex) */}
                  {effectiveDisplay?.utility?.includes('flex') && (
                    <>
                      <div className={styles.propertyRow}>
                        <span className={styles.propertyLabel}>Direction</span>
                        <div className={styles.segmented} role="group" aria-label="Flex direction">
                          <button
                            type="button"
                            aria-pressed={classes.includes('flex-row') || !classes.includes('flex-col')}
                            onClick={() => updateStyle('flexDirection', 'flex-row')}
                          >
                            Row
                          </button>
                          <button
                            type="button"
                            aria-pressed={classes.includes('flex-col')}
                            onClick={() => updateStyle('flexDirection', 'flex-col')}
                          >
                            Column
                          </button>
                        </div>
                      </div>
                      <div className={styles.propertyRow}>
                        <span className={styles.propertyLabel}>Wrap</span>
                        <div className={styles.segmented} role="group" aria-label="Flex wrap">
                          <button
                            type="button"
                            aria-pressed={!classes.includes('flex-wrap')}
                            onClick={() => updateStyle('flexWrap', 'flex-nowrap')}
                          >
                            No wrap
                          </button>
                          <button
                            type="button"
                            aria-pressed={classes.includes('flex-wrap')}
                            onClick={() => updateStyle('flexWrap', 'flex-wrap')}
                          >
                            Wrap
                          </button>
                        </div>
                      </div>
                    </>
                  )}

                  {/* Alignment & Justify (Flex & Grid) */}
                  {effectiveDisplay?.utility && /flex|grid/.test(effectiveDisplay.utility) && (
                    <>
                      <div className={styles.propertyRow}>
                        <span className={styles.propertyLabel}>Align items</span>
                        <select
                          aria-label="Align items"
                          value={resolveEffectiveValue(classes, 'alignItems', resolutionContext)?.utility || ''}
                          onChange={(e) => updateStyle('alignItems', e.target.value)}
                          className="text-xs bg-slate-50 border border-slate-200 rounded px-2 py-1 min-w-0"
                        >
                          <option value="items-start">Start</option>
                          <option value="items-center">Center</option>
                          <option value="items-end">End</option>
                          <option value="items-stretch">Stretch</option>
                        </select>
                      </div>
                      <div className={styles.propertyRow}>
                        <span className={styles.propertyLabel}>Justify</span>
                        <select
                          aria-label="Justify content"
                          value={resolveEffectiveValue(classes, 'justifyContent', resolutionContext)?.utility || ''}
                          onChange={(e) => updateStyle('justifyContent', e.target.value)}
                          className="text-xs bg-slate-50 border border-slate-200 rounded px-2 py-1 min-w-0"
                        >
                          <option value="justify-start">Start</option>
                          <option value="justify-center">Center</option>
                          <option value="justify-end">End</option>
                          <option value="justify-between">Space between</option>
                          <option value="justify-around">Space around</option>
                          <option value="justify-evenly">Space evenly</option>
                        </select>
                      </div>
                      <div className={styles.propertyRow}>
                        <span className={styles.propertyLabel}>Gap</span>
                        <select
                          aria-label="Gap"
                          value={resolveEffectiveValue(classes, 'gap', resolutionContext)?.utility || ''}
                          onChange={(e) => updateStyle('gap', e.target.value)}
                          className="text-xs bg-slate-50 border border-slate-200 rounded px-2 py-1 min-w-0"
                        >
                          <option value="gap-0">0</option>
                          <option value="gap-1">1 (4px)</option>
                          <option value="gap-2">2 (8px)</option>
                          <option value="gap-3">3 (12px)</option>
                          <option value="gap-4">4 (16px)</option>
                          <option value="gap-6">6 (24px)</option>
                          <option value="gap-8">8 (32px)</option>
                          <option value="gap-12">12 (48px)</option>
                        </select>
                      </div>
                    </>
                  )}

                  {/* Grid Columns */}
                  {effectiveDisplay?.utility?.includes('grid') && (
                    <div className={styles.propertyRow}>
                      <span className={styles.propertyLabel}>Columns</span>
                      <select
                        aria-label="Grid columns"
                        value={resolveEffectiveValue(classes, 'gridTemplateColumns', resolutionContext)?.utility || ''}
                        onChange={(e) => updateStyle('gridTemplateColumns', e.target.value)}
                        className="text-xs bg-slate-50 border border-slate-200 rounded px-2 py-1 min-w-0"
                      >
                        {Array.from({ length: 12 }, (_, i) => (
                          <option key={i + 1} value={`grid-cols-${i + 1}`}>
                            {i + 1} {i === 0 ? 'col' : 'cols'}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {/* Align Self, Grow, Shrink ONLY when parent is Flex/Grid (B2) */}
                  {isFlexOrGridChild && (
                    <div className="pt-1 flex flex-col gap-2 border-t border-slate-100">
                      <div className={styles.propertyRow}>
                        <span className={styles.propertyLabel}>Align self</span>
                        <select
                          aria-label="Align self"
                          value={resolveEffectiveValue(classes, 'alignSelf', resolutionContext)?.utility || ''}
                          onChange={(e) => updateStyle('alignSelf', e.target.value)}
                          className="text-xs bg-slate-50 border border-slate-200 rounded px-2 py-1 min-w-0"
                        >
                          <option value="self-auto">Auto</option>
                          <option value="self-start">Start</option>
                          <option value="self-center">Center</option>
                          <option value="self-end">End</option>
                          <option value="self-stretch">Stretch</option>
                        </select>
                      </div>
                      <div className={styles.propertyRow}>
                        <span className={styles.propertyLabel}>Grow & Shrink</span>
                        <div className={styles.segmented} role="group" aria-label="Flex grow and shrink">
                          <button
                            type="button"
                            aria-pressed={classes.includes('grow')}
                            onClick={() => updateStyle('flexGrow', classes.includes('grow') ? 'grow-0' : 'grow')}
                          >
                            Grow
                          </button>
                          <button
                            type="button"
                            aria-pressed={!classes.includes('shrink-0')}
                            onClick={() => updateStyle('flexShrink', classes.includes('shrink-0') ? 'shrink' : 'shrink-0')}
                          >
                            Shrink
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Overflow (renamed from Crop / Overflow per B5) */}
                  <div className={styles.propertyRow}>
                    <span className={styles.propertyLabel}>Overflow</span>
                    <select
                      aria-label="Overflow"
                      value={classes.match(/\boverflow-(visible|hidden|scroll|auto)\b/)?.[0] || 'overflow-visible'}
                      onChange={(e) => updateStyle('display' as any, e.target.value)}
                      className="text-xs bg-slate-50 border border-slate-200 rounded px-2 py-1 min-w-0"
                    >
                      <option value="overflow-visible">Visible</option>
                      <option value="overflow-hidden">Hidden</option>
                      <option value="overflow-scroll">Scroll</option>
                      <option value="overflow-auto">Auto</option>
                    </select>
                  </div>
                </div>
              )}
            </div>

            {/* 4. SPACING (B2 #4: Box-model diagram) */}
            <div aria-label="Spacing section">
              <button
                type="button"
                className={styles.sectionHeader}
                aria-expanded={openSections.spacing}
                onClick={() => toggleSection('spacing')}
              >
                <span className={styles.sectionTitle}>
                  {openSections.spacing ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                  <span>Spacing</span>
                </span>
              </button>

              {openSections.spacing && (
                <div className={styles.sectionBody}>
                  {/* Visual Box-Model Diagram */}
                  <div className={styles.boxModel} aria-label="Box model diagram">
                    <span className="text-[10px] text-amber-700 font-semibold">MARGIN</span>
                    <div className={styles.boxModelMargin}>
                      <div className="flex justify-center mb-1">
                        <select
                          aria-label="Margin top"
                          value={resolveEffectiveValue(classes, 'marginTop', resolutionContext)?.utility || ''}
                          onChange={(e) => updateStyle('marginTop', e.target.value)}
                          className={styles.boxInput}
                        >
                          <option value="">0</option>
                          {[1, 2, 3, 4, 6, 8, 12, 16].map((n) => (
                            <option key={n} value={`mt-${n}`}>{n}</option>
                          ))}
                        </select>
                      </div>
                      <div className={styles.boxModelRow}>
                        <select
                          aria-label="Margin left"
                          value={resolveEffectiveValue(classes, 'marginLeft', resolutionContext)?.utility || ''}
                          onChange={(e) => updateStyle('marginLeft', e.target.value)}
                          className={styles.boxInput}
                        >
                          <option value="">0</option>
                          {[1, 2, 3, 4, 6, 8, 12, 16].map((n) => (
                            <option key={n} value={`ml-${n}`}>{n}</option>
                          ))}
                        </select>

                        {/* PADDING INNER BOX */}
                        <div className={styles.boxModelPadding}>
                          <span className="text-[9px] text-emerald-800 font-semibold block text-center mb-1">PADDING</span>
                          <div className="flex justify-center mb-1">
                            <select
                              aria-label="Padding top"
                              value={resolveEffectiveValue(classes, 'paddingTop', resolutionContext)?.utility || ''}
                              onChange={(e) => updateStyle('paddingTop', e.target.value)}
                              className={styles.boxInput}
                            >
                              <option value="">0</option>
                              {[1, 2, 3, 4, 6, 8, 12, 16].map((n) => (
                                <option key={n} value={`pt-${n}`}>{n}</option>
                              ))}
                            </select>
                          </div>
                          <div className={styles.boxModelRow}>
                            <select
                              aria-label="Padding left"
                              value={resolveEffectiveValue(classes, 'paddingLeft', resolutionContext)?.utility || ''}
                              onChange={(e) => updateStyle('paddingLeft', e.target.value)}
                              className={styles.boxInput}
                            >
                              <option value="">0</option>
                              {[1, 2, 3, 4, 6, 8, 12, 16].map((n) => (
                                <option key={n} value={`pl-${n}`}>{n}</option>
                              ))}
                            </select>

                            <div className={styles.boxModelContent}>
                              <span>Element</span>
                            </div>

                            <select
                              aria-label="Padding right"
                              value={resolveEffectiveValue(classes, 'paddingRight', resolutionContext)?.utility || ''}
                              onChange={(e) => updateStyle('paddingRight', e.target.value)}
                              className={styles.boxInput}
                            >
                              <option value="">0</option>
                              {[1, 2, 3, 4, 6, 8, 12, 16].map((n) => (
                                <option key={n} value={`pr-${n}`}>{n}</option>
                              ))}
                            </select>
                          </div>
                          <div className="flex justify-center mt-1">
                            <select
                              aria-label="Padding bottom"
                              value={resolveEffectiveValue(classes, 'paddingBottom', resolutionContext)?.utility || ''}
                              onChange={(e) => updateStyle('paddingBottom', e.target.value)}
                              className={styles.boxInput}
                            >
                              <option value="">0</option>
                              {[1, 2, 3, 4, 6, 8, 12, 16].map((n) => (
                                <option key={n} value={`pb-${n}`}>{n}</option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <select
                          aria-label="Margin right"
                          value={resolveEffectiveValue(classes, 'marginRight', resolutionContext)?.utility || ''}
                          onChange={(e) => updateStyle('marginRight', e.target.value)}
                          className={styles.boxInput}
                        >
                          <option value="">0</option>
                          {[1, 2, 3, 4, 6, 8, 12, 16].map((n) => (
                            <option key={n} value={`mr-${n}`}>{n}</option>
                          ))}
                        </select>
                      </div>
                      <div className="flex justify-center mt-1">
                        <select
                          aria-label="Margin bottom"
                          value={resolveEffectiveValue(classes, 'marginBottom', resolutionContext)?.utility || ''}
                          onChange={(e) => updateStyle('marginBottom', e.target.value)}
                          className={styles.boxInput}
                        >
                          <option value="">0</option>
                          {[1, 2, 3, 4, 6, 8, 12, 16].map((n) => (
                            <option key={n} value={`mb-${n}`}>{n}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* 5. TYPOGRAPHY (B2 #5: Text elements only) */}
            {isTextElement && (
              <div aria-label="Typography section">
                <button
                  type="button"
                  className={styles.sectionHeader}
                  aria-expanded={openSections.typography}
                  onClick={() => toggleSection('typography')}
                >
                  <span className={styles.sectionTitle}>
                    {openSections.typography ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                    <span>Typography</span>
                  </span>
                  {effectiveFontSize && (
                    <span className="text-[10px] font-mono text-slate-400">
                      {effectiveFontSize.value}
                    </span>
                  )}
                </button>

                {openSections.typography && (
                  <div className={styles.sectionBody}>
                    {/* Size with Provenance Dot & Custom Pill */}
                    <div className={styles.propertyRow}>
                      <span className={styles.propertyLabel}>
                        {effectiveFontSize && <span className={styles.provenanceDot} title={`From ${effectiveFontSize.provenance}`} />}
                        <span>Size</span>
                      </span>
                      <div className="flex items-center gap-1 min-w-0">
                        {effectiveFontSize?.isCustom && (
                          <span className={styles.customPill}>Custom · {effectiveFontSize.value}</span>
                        )}
                        <select
                          aria-label="Font size"
                          value={effectiveFontSize?.utility || ''}
                          onChange={(e) => updateStyle('fontSize', e.target.value)}
                          className="text-xs bg-slate-50 border border-slate-200 rounded px-2 py-1 min-w-0"
                        >
                          {['text-xs', 'text-sm', 'text-base', 'text-lg', 'text-xl', 'text-2xl', 'text-3xl', 'text-4xl', 'text-5xl', 'text-6xl', 'text-7xl', 'text-8xl', 'text-9xl'].map((sz) => (
                            <option key={sz} value={sz}>{sz.replace('text-', '')}</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Weight (thin to black, font-extrabold highlights) */}
                    <div className={styles.propertyRow}>
                      <span className={styles.propertyLabel}>
                        {effectiveFontWeight && <span className={styles.provenanceDot} title={`From ${effectiveFontWeight.provenance}`} />}
                        <span>Weight</span>
                      </span>
                      <select
                        aria-label="Font weight"
                        value={effectiveFontWeight?.utility || 'font-normal'}
                        onChange={(e) => updateStyle('fontWeight', e.target.value)}
                        className="text-xs bg-slate-50 border border-slate-200 rounded px-2 py-1 min-w-0"
                      >
                        <option value="font-thin">Thin (100)</option>
                        <option value="font-extralight">Extra light (200)</option>
                        <option value="font-light">Light (300)</option>
                        <option value="font-normal">Regular (400)</option>
                        <option value="font-medium">Medium (500)</option>
                        <option value="font-semibold">Semibold (600)</option>
                        <option value="font-bold">Bold (700)</option>
                        <option value="font-extrabold">Extra bold (800)</option>
                        <option value="font-black">Black (900)</option>
                      </select>
                    </div>

                    {/* Line height & Letter spacing */}
                    <div className={styles.propertyRow}>
                      <span className={styles.propertyLabel}>Line height</span>
                      <div className="flex items-center gap-1 min-w-0">
                        {effectiveLineHeight?.isCustom && (
                          <span className={styles.customPill}>Custom · {effectiveLineHeight.value}</span>
                        )}
                        <select
                          aria-label="Line height"
                          value={effectiveLineHeight?.utility || ''}
                          onChange={(e) => updateStyle('lineHeight', e.target.value)}
                          className="text-xs bg-slate-50 border border-slate-200 rounded px-2 py-1 min-w-0"
                        >
                          <option value="leading-none">None (1)</option>
                          <option value="leading-tight">Tight (1.25)</option>
                          <option value="leading-snug">Snug (1.375)</option>
                          <option value="leading-normal">Normal (1.5)</option>
                          <option value="leading-relaxed">Relaxed (1.625)</option>
                          <option value="leading-loose">Loose (2)</option>
                        </select>
                      </div>
                    </div>

                    {/* Text Alignment */}
                    <div className={styles.propertyRow}>
                      <span className={styles.propertyLabel}>Alignment</span>
                      <div className={styles.segmented} role="group" aria-label="Text alignment">
                        {[
                          { id: 'text-left', label: 'Left' },
                          { id: 'text-center', label: 'Center' },
                          { id: 'text-right', label: 'Right' },
                          { id: 'text-justify', label: 'Justify' },
                        ].map((al) => (
                          <button
                            key={al.id}
                            type="button"
                            aria-pressed={classes.includes(al.id) || (al.id === 'text-left' && !classes.includes('text-center') && !classes.includes('text-right'))}
                            onClick={() => updateStyle('alignment', al.id)}
                          >
                            {al.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Single Text Color with Project Tokens & WCAG Badge (B4 & C3) */}
                    <div className="flex flex-col gap-1.5 pt-1 border-t border-slate-100">
                      <div className="flex items-center justify-between">
                        <span className={styles.propertyLabel}>
                          {effectiveTextColor && <span className={styles.provenanceDot} title={`From ${effectiveTextColor.provenance}`} />}
                          <span>Color</span>
                        </span>
                        {contrastResult && (
                          <span
                            className={`${styles.wcagBadge} ${contrastResult.warning ? styles.wcagWarning : styles.wcagPass}`}
                            title={`Contrast ratio ${contrastResult.ratioString}`}
                          >
                            {contrastResult.warning ? <AlertTriangle size={10} /> : <Check size={10} />}
                            <span>WCAG {contrastResult.ratioString}</span>
                          </span>
                        )}
                      </div>
                      <div className={styles.swatchGrid} role="group" aria-label="Text colors">
                        {PROJECT_THEME_COLORS.filter((c) => c.hex !== 'transparent').map((color) => (
                          <button
                            key={color.name}
                            type="button"
                            aria-label={`Text color: ${color.label}`}
                            title={color.name}
                            aria-pressed={effectiveTextColor?.utility === `text-${color.name}`}
                            onClick={() => updateStyle('textColor', `text-${color.name}`)}
                            className={styles.colorSwatch}
                            style={{ backgroundColor: color.hex }}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 6. FILL (B2 #6 & B4 De-duplication: gradient under fill) */}
            <div aria-label="Fill section">
              <button
                type="button"
                className={styles.sectionHeader}
                aria-expanded={openSections.fill}
                onClick={() => toggleSection('fill')}
              >
                <span className={styles.sectionTitle}>
                  {openSections.fill ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                  <span>Fill</span>
                </span>
                {effectiveBgColor && (
                  <span className="text-[10px] font-mono text-slate-400">
                    {effectiveBgColor.value}
                  </span>
                )}
              </button>

              {openSections.fill && (
                <div className={styles.sectionBody}>
                  <div className="flex flex-col gap-1.5">
                    <span className={styles.propertyLabel}>Color</span>
                    <div className={styles.swatchGrid} role="group" aria-label="Fill colors">
                      {PROJECT_THEME_COLORS.map((color) => (
                        <button
                          key={color.name}
                          type="button"
                          aria-label={`Fill: ${color.label}`}
                          title={color.name}
                          aria-pressed={effectiveBgColor?.utility === `bg-${color.name}`}
                          onClick={() => updateStyle('backgroundColor', `bg-${color.name}`)}
                          className={styles.colorSwatch}
                          style={{
                            backgroundColor: color.hex === 'transparent' ? '#ffffff' : color.hex,
                            backgroundImage: color.hex === 'transparent' ? 'linear-gradient(45deg, #ccc 25%, transparent 25%), linear-gradient(-45deg, #ccc 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #ccc 75%), linear-gradient(-45deg, transparent 75%, #ccc 75%)' : undefined,
                            backgroundSize: color.hex === 'transparent' ? '6px 6px' : undefined,
                          }}
                        />
                      ))}
                    </div>
                  </div>

                  {/* Gradient Editor Under Fill (B4) */}
                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                    <span className={styles.propertyLabel}>Gradient</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => updateStyle('backgroundImage', 'bg-[linear-gradient(135deg,#059669_0%,#2563eb_100%)]')}
                        className="text-[10px] px-2 py-0.5 rounded border border-slate-200 hover:bg-slate-50"
                      >
                        Emerald-Blue
                      </button>
                      <button
                        type="button"
                        onClick={() => updateStyle('backgroundImage', 'bg-none')}
                        className="text-[10px] px-2 py-0.5 rounded border border-slate-200 hover:bg-slate-50 text-slate-500"
                      >
                        Clear
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* 7. BORDER (B2 #7) */}
            <div aria-label="Border section">
              <button
                type="button"
                className={styles.sectionHeader}
                aria-expanded={openSections.border}
                onClick={() => toggleSection('border')}
              >
                <span className={styles.sectionTitle}>
                  {openSections.border ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                  <span>Border</span>
                </span>
              </button>

              {openSections.border && (
                <div className={styles.sectionBody}>
                  {/* Width */}
                  <div className={styles.propertyRow}>
                    <span className={styles.propertyLabel}>Width</span>
                    <select
                      aria-label="Border width"
                      value={classes.match(/\bborder(-[0248])?\b/)?.[0] || 'border-0'}
                      onChange={(e) => updateStyle('borderWidth', e.target.value)}
                      className="text-xs bg-slate-50 border border-slate-200 rounded px-2 py-1 min-w-0"
                    >
                      <option value="border-0">0px</option>
                      <option value="border">1px</option>
                      <option value="border-2">2px</option>
                      <option value="border-4">4px</option>
                      <option value="border-8">8px</option>
                    </select>
                  </div>

                  {/* Radius */}
                  <div className={styles.propertyRow}>
                    <span className={styles.propertyLabel}>Radius</span>
                    <select
                      aria-label="Border radius"
                      value={resolveEffectiveValue(classes, 'borderRadius', resolutionContext)?.utility || 'rounded-none'}
                      onChange={(e) => updateStyle('borderRadius', e.target.value)}
                      className="text-xs bg-slate-50 border border-slate-200 rounded px-2 py-1 min-w-0"
                    >
                      <option value="rounded-none">Square (0)</option>
                      <option value="rounded-sm">SM (2px)</option>
                      <option value="rounded">MD (4px)</option>
                      <option value="rounded-md">LG (6px)</option>
                      <option value="rounded-lg">XL (8px)</option>
                      <option value="rounded-xl">2XL (12px)</option>
                      <option value="rounded-full">Pill (full)</option>
                    </select>
                  </div>
                </div>
              )}
            </div>

            {/* 8. EFFECTS (B2 #8: Shadow, Opacity, Blur; effects icon instead of sparkle per B5) */}
            <div aria-label="Effects section">
              <button
                type="button"
                className={styles.sectionHeader}
                aria-expanded={openSections.effects}
                onClick={() => toggleSection('effects')}
              >
                <span className={styles.sectionTitle}>
                  {openSections.effects ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                  <SlidersHorizontal size={13} />
                  <span>Effects</span>
                </span>
              </button>

              {openSections.effects && (
                <div className={styles.sectionBody}>
                  {/* Shadow Presets */}
                  <div className={styles.propertyRow}>
                    <span className={styles.propertyLabel}>Shadow</span>
                    <select
                      aria-label="Shadow preset"
                      value={classes.match(/\bshadow(?:-(sm|md|lg|xl|2xl|none))?\b/)?.[0] || 'shadow-none'}
                      onChange={(e) => updateStyle('boxShadow', e.target.value)}
                      className="text-xs bg-slate-50 border border-slate-200 rounded px-2 py-1 min-w-0"
                    >
                      <option value="shadow-none">None</option>
                      <option value="shadow-sm">Soft (sm)</option>
                      <option value="shadow-md">Medium (md)</option>
                      <option value="shadow-lg">Strong (lg)</option>
                      <option value="shadow-2xl">Elevated (2xl)</option>
                    </select>
                  </div>

                  {/* Opacity */}
                  <div className={styles.propertyRow}>
                    <span className={styles.propertyLabel}>Opacity</span>
                    <select
                      aria-label="Opacity"
                      value={classes.match(/\bopacity-\d+\b/)?.[0] || 'opacity-100'}
                      onChange={(e) => updateStyle('opacity', e.target.value)}
                      className="text-xs bg-slate-50 border border-slate-200 rounded px-2 py-1 min-w-0"
                    >
                      <option value="opacity-100">100%</option>
                      <option value="opacity-90">90%</option>
                      <option value="opacity-75">75%</option>
                      <option value="opacity-50">50%</option>
                      <option value="opacity-25">25%</option>
                      <option value="opacity-0">0%</option>
                    </select>
                  </div>

                  {/* Blur */}
                  <div className={styles.propertyRow}>
                    <span className={styles.propertyLabel}>Blur</span>
                    <select
                      aria-label="Blur"
                      value={classes.match(/\bblur(?:-(sm|md|lg|xl|none))?\b/)?.[0] || 'blur-none'}
                      onChange={(e) => updateStyle('blur', e.target.value)}
                      className="text-xs bg-slate-50 border border-slate-200 rounded px-2 py-1 min-w-0"
                    >
                      <option value="blur-none">None</option>
                      <option value="blur-sm">Small</option>
                      <option value="blur-md">Medium</option>
                      <option value="blur-lg">Large</option>
                    </select>
                  </div>
                </div>
              )}
            </div>

            {/* 9. STATES & TRANSITIONS (B2 #9) */}
            <div aria-label="States and transitions section">
              <button
                type="button"
                className={styles.sectionHeader}
                aria-expanded={openSections.states}
                onClick={() => toggleSection('states')}
              >
                <span className={styles.sectionTitle}>
                  {openSections.states ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                  <span>Transitions</span>
                </span>
              </button>

              {openSections.states && (
                <div className={styles.sectionBody}>
                  <div className={styles.propertyRow}>
                    <span className={styles.propertyLabel}>Duration</span>
                    <select
                      aria-label="Transition duration"
                      value={classes.match(/\bduration-\d+\b/)?.[0] || 'duration-150'}
                      onChange={(e) => updateStyle('transitionDuration', e.target.value)}
                      className="text-xs bg-slate-50 border border-slate-200 rounded px-2 py-1 min-w-0"
                    >
                      <option value="duration-75">75ms</option>
                      <option value="duration-150">150ms</option>
                      <option value="duration-200">200ms</option>
                      <option value="duration-300">300ms</option>
                      <option value="duration-500">500ms</option>
                    </select>
                  </div>
                  <div className={styles.propertyRow}>
                    <span className={styles.propertyLabel}>Timing</span>
                    <select
                      aria-label="Transition easing"
                      value={classes.match(/\bease-(linear|in|out|in-out)\b/)?.[0] || 'ease-in-out'}
                      onChange={(e) => updateStyle('transitionTimingFunction', e.target.value)}
                      className="text-xs bg-slate-50 border border-slate-200 rounded px-2 py-1 min-w-0"
                    >
                      <option value="ease-linear">Linear</option>
                      <option value="ease-in">Ease in</option>
                      <option value="ease-out">Ease out</option>
                      <option value="ease-in-out">Ease in out</option>
                    </select>
                  </div>
                </div>
              )}
            </div>

            {/* 10. SOURCE (B2 #10) */}
            <div aria-label="Source section">
              <button
                type="button"
                className={styles.sectionHeader}
                aria-expanded={openSections.source}
                onClick={() => toggleSection('source')}
              >
                <span className={styles.sectionTitle}>
                  {openSections.source ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                  <Code2 size={13} />
                  <span>Source tokens</span>
                </span>
              </button>

              {openSections.source && (
                <div className={styles.sectionBody}>
                  <div className="bg-slate-50 border border-slate-200 rounded p-2 font-mono text-[10.5px] break-all leading-relaxed max-h-36 overflow-y-auto">
                    {classes.split(/\s+/).map((t, idx) => (
                      <span
                        key={idx}
                        className={`inline-block mr-1 mb-1 px-1 py-0.5 rounded ${
                          t.includes(':') ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-white text-slate-700 border border-slate-200'
                        }`}
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      try {
                        void navigator.clipboard.writeText(classes);
                      } catch {}
                    }}
                    className="w-full flex items-center justify-center gap-1.5 py-1 px-2 border border-slate-200 rounded bg-white hover:bg-slate-50 text-xs font-medium text-slate-700"
                  >
                    <Copy size={11} />
                    <span>Copy all classes</span>
                  </button>
                </div>
              )}
            </div>
            {extraControls && (
              <div className="p-3 border-t border-slate-100 bg-slate-50/50">
                {extraControls}
              </div>
            )}
          </>
        )}
      </div>

      {/* ---------------------------------------------------- */}
      {/* B6: REVIEW AND SAVE PANEL                            */}
      {/* ---------------------------------------------------- */}
      {netDraftGroups.length > 0 && (
        <div className={styles.reviewPanel} aria-label="Review and save panel">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-800">
              {netDraftGroups.length} unsaved {netDraftGroups.length === 1 ? 'change' : 'changes'}
            </span>
            <span className="text-[10px] text-slate-500" title="Kept in this browser tab until you save">
              In-memory draft
            </span>
          </div>

          <div className="flex flex-col gap-1.5 max-h-40 overflow-y-auto pr-1">
            {netDraftGroups.map((group) => (
              <div
                key={group.key}
                onMouseEnter={() => onHoverElement && onHoverElement(group.layerKey)}
                onMouseLeave={() => onHoverElement && onHoverElement(null)}
                className="flex items-center justify-between bg-slate-50 border border-slate-200/80 rounded p-1.5 text-[11px]"
              >
                <div className="flex flex-col min-w-0 pr-1">
                  <span className="font-medium text-slate-800 truncate">{group.layerName || group.tagName}</span>
                  <span className="text-[10px] text-slate-500">{group.description}</span>
                  {group.flag && (
                    <span className="text-[9.5px] text-amber-700 flex items-center gap-1 mt-0.5">
                      <AlertTriangle size={10} />
                      <span>{group.flag.message}</span>
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  aria-label={`Discard changes on ${group.layerName || group.tagName}`}
                  onClick={() => onDiscardGroup(group)}
                  className="text-slate-400 hover:text-rose-600 p-1"
                  title="Discard this group"
                >
                  <X size={12} />
                </button>
              </div>
            ))}
          </div>

          <button
            type="button"
            disabled={disabled || isSaving}
            onClick={onSave}
            className={styles.saveButton}
          >
            {isSaving ? (
              <span>Saving changes…</span>
            ) : saveFeedback === 'saved' ? (
              <>
                <Check size={13} />
                <span>Saved to source</span>
              </>
            ) : (
              <span>Save {netDraftGroups.length} {netDraftGroups.length === 1 ? 'change' : 'changes'}</span>
            )}
          </button>
        </div>
      )}
    </aside>
  );
}
