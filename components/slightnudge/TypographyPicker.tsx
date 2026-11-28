'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Check, Search } from 'lucide-react';
import {
  TYPOGRAPHY_FONT_OPTIONS,
  customFontFamilyUtility,
  googleFontsStylesheetUrlForUtility,
  type TextStylePreset,
} from '@/lib/slightnudge/typography-presets';

const injectedUiFontUrls = new Set<string>();

function ensurePreviewFontLoaded(url: string | null | undefined) {
  if (!url || typeof document === 'undefined' || injectedUiFontUrls.has(url)) return;
  injectedUiFontUrls.add(url);
  if (document.head.querySelector(`link[data-slightnudge-ui-font="${CSS.escape(url)}"]`)) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = url;
  link.dataset.slightnudgeUiFont = url;
  document.head.appendChild(link);
}

type PickerTab = 'all' | 'sans' | 'serif' | 'mono';

const TABS: Array<{ id: PickerTab; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'sans', label: 'Sans' },
  { id: 'serif', label: 'Serif' },
  { id: 'mono', label: 'Mono' },
];

export function TypographyPicker({
  currentFontUtility,
  disabled = false,
  onSelectFont,
  onClose,
}: {
  currentFontUtility: string;
  disabled?: boolean;
  onSelectFont: (fontUtility: string) => void;
  onSelectPreset?: (preset: TextStylePreset) => void;
  onClose?: () => void;
}) {
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<PickerTab>('all');

  const filteredFonts = useMemo(() => {
    const q = query.trim().toLowerCase();
    return TYPOGRAPHY_FONT_OPTIONS.filter(opt => {
      if (tab === 'sans' && opt.category !== 'sans' && opt.category !== 'system' && opt.category !== 'display') return false;
      if (tab === 'serif' && opt.category !== 'serif') return false;
      if (tab === 'mono' && opt.category !== 'mono') return false;
      if (!q) return true;
      return (
        opt.label.toLowerCase().includes(q) ||
        opt.category.includes(q)
      );
    });
  }, [query, tab]);

  useEffect(() => {
    for (const font of filteredFonts.slice(0, 12)) {
      ensurePreviewFontLoaded(googleFontsStylesheetUrlForUtility(font.utility));
    }
  }, [filteredFonts]);

  const customCandidateUtility = useMemo(() => {
    const trimmed = query.trim();
    if (!trimmed) return null;
    const exactMatch = TYPOGRAPHY_FONT_OPTIONS.some(
      o => o.label.toLowerCase() === trimmed.toLowerCase() || (o.googleFamily || '').toLowerCase() === trimmed.toLowerCase(),
    );
    if (exactMatch) return null;
    const fallback: 'serif' | 'monospace' | 'sans-serif' =
      tab === 'serif' ? 'serif' : tab === 'mono' ? 'monospace' : 'sans-serif';
    return customFontFamilyUtility(trimmed, fallback);
  }, [query, tab]);

  return (
    <div
      role="dialog"
      aria-label="Font Picker"
      data-typography-picker="true"
      className="w-[232px] max-w-full flex flex-col rounded-[10px] bg-white border border-black/10 shadow-[0_10px_28px_-6px_rgba(0,0,0,0.14),0_2px_6px_rgba(0,0,0,0.04)] overflow-hidden text-zinc-900 antialiased"
      onClick={e => e.stopPropagation()}
      onKeyDown={e => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          onClose?.();
        }
      }}
    >
      {/* Search + 4 Clean Filter Tabs */}
      <div className="shrink-0 px-2 pt-2 pb-1.5 border-b border-zinc-100 space-y-1.5">
        <div className="relative flex items-center">
          <Search size={12} className="absolute left-2 text-zinc-400 pointer-events-none" />
          <input
            type="text"
            autoFocus
            value={query}
            disabled={disabled}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={e => {
              e.stopPropagation();
              if (e.key === 'Enter' && customCandidateUtility && !disabled) {
                e.preventDefault();
                ensurePreviewFontLoaded(googleFontsStylesheetUrlForUtility(customCandidateUtility));
                onSelectFont(customCandidateUtility);
                onClose?.();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                onClose?.();
              }
            }}
            placeholder="Search font…"
            aria-label="Search fonts or enter custom Google Font"
            style={{ outline: 'none' }}
            className="w-full h-[27px] pl-6.5 pr-2 rounded-[6px] bg-zinc-50 border border-zinc-200/80 text-[11px] text-zinc-900 placeholder:text-zinc-400 focus:bg-white focus:border-zinc-400 transition-colors"
          />
        </div>

        <div className="grid grid-cols-4 gap-1">
          {TABS.map(c => {
            const active = tab === c.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setTab(c.id)}
                className={`py-[3px] rounded-[5px] text-[10.5px] font-medium whitespace-nowrap text-center transition-colors cursor-pointer ${active
                  ? 'bg-zinc-900 text-white'
                  : 'text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900'
                  }`}
              >
                {c.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable Font List */}
      <div className="min-h-0 max-h-[210px] overflow-y-auto p-1 bg-white">
        {customCandidateUtility && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              ensurePreviewFontLoaded(googleFontsStylesheetUrlForUtility(customCandidateUtility));
              onSelectFont(customCandidateUtility);
              onClose?.();
            }}
            className="w-full h-[28px] px-2 mb-0.5 rounded-[6px] flex items-center justify-between text-left text-[11px] font-medium text-zinc-800 bg-zinc-100 hover:bg-zinc-200/70 transition-colors cursor-pointer"
          >
            <span className="truncate">Use &ldquo;{query.trim()}&rdquo;</span>
            <span className="text-[10px] text-zinc-500 shrink-0">↵</span>
          </button>
        )}

        {filteredFonts.map(opt => {
          const active = currentFontUtility === opt.utility;
          return (
            <button
              key={opt.id}
              type="button"
              disabled={disabled}
              onClick={() => {
                onSelectFont(opt.utility);
                onClose?.();
              }}
              className={`w-full h-[28px] px-2 rounded-[6px] flex items-center justify-between gap-2 text-left transition-colors cursor-pointer disabled:opacity-45 ${active
                ? 'bg-zinc-100 text-zinc-950 font-medium'
                : 'text-zinc-700 hover:bg-zinc-50 hover:text-zinc-950'
                }`}
            >
              <span
                className="min-w-0 flex-1 text-[12px] leading-none truncate"
                style={{ fontFamily: opt.previewCssFamily }}
              >
                {opt.label}
              </span>
              {active && <Check size={12} className="text-zinc-900 shrink-0" />}
            </button>
          );
        })}

        {filteredFonts.length === 0 && !customCandidateUtility && (
          <div className="py-3 text-center text-[10.5px] text-zinc-400">
            No matching fonts
          </div>
        )}
      </div>
    </div>
  );
}
