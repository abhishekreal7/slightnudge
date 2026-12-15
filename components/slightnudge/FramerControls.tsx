'use client';

import React, { useState } from 'react';
import { capabilitiesFor, type ElementCapabilities } from '@/lib/editor/capabilities';
import { TypographyPicker } from './TypographyPicker';
import { ColorPicker } from './ColorPicker';
import { BoxModelWidget, type BoxModelValues } from './BoxModelWidget';
import {
  TEXT_STYLE_PRESETS,
  isValidFontFamilyUtility,
  formatFontFamilyLabel,
  type TextStylePreset,
} from '@/lib/slightnudge/typography-presets';
import {
  AlignLeft,
  AlignCenter,
  AlignRight,
  ArrowRight,
  ArrowDown,
  Box,
  Rows3,
  Grid2X2,
  Italic,
  Underline,
} from 'lucide-react';

export const appleFontFamily =
  '-apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", "SF Pro", "Inter", var(--font-inter), var(--font-geist-sans), system-ui, sans-serif';

export const appleTypographyStyle: React.CSSProperties = {
  fontFamily: appleFontFamily,
  fontFeatureSettings: '"cv02", "cv03", "cv04", "cv11", "tnum"',
  fontOpticalSizing: 'auto',
  WebkitFontSmoothing: 'antialiased',
  MozOsxFontSmoothing: 'grayscale',
  textRendering: 'optimizeLegibility',
};

function unscopedTokens(classes: string, scope = ''): string[] {
  return classes
    .split(/\s+/)
    .filter((token) =>
      scope ? token.startsWith(`${scope}:`) && !token.slice(scope.length + 1).includes(':') : !token.includes(':')
    )
    .map((token) => (scope ? token.slice(scope.length + 1) : token));
}

/* =========================================================================
   1. SEGMENTED CONTROL (Light Ceramic Frosted Studio Pill)
   ========================================================================= */
export interface SegmentOption<T extends string = string> {
  id: T;
  label: string;
  icon?: React.ReactNode;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  disabled = false,
  disabledReason = 'Control is currently unavailable.',
  fullWidth = true,
}: {
  options: SegmentOption<T>[];
  value: T;
  onChange: (val: T) => void;
  disabled?: boolean;
  disabledReason?: string;
  fullWidth?: boolean;
}) {
  return (
    <div
      role="group"
      style={appleTypographyStyle}
      className={`inline-flex items-center h-[30px] p-[2px] bg-[#F1F4F2] border border-[#E2E7E4] rounded-[9px] select-none antialiased ${
        fullWidth ? 'w-full' : ''
      }`}
    >
      {options.map((opt, idx) => {
        const active = opt.id === value;
        const nextActive = options[idx + 1]?.id === value;
        const showDivider = !active && !nextActive && idx < options.length - 1;

        return (
          <React.Fragment key={opt.id}>
            <button
              type="button"
              disabled={disabled}
              aria-pressed={active}
              onClick={() => onChange(opt.id)}
              className={`flex items-center justify-center gap-1.5 h-[24px] rounded-[7px] text-[11.5px] tracking-[-0.015em] transition-all cursor-pointer ${
                fullWidth ? 'flex-1' : 'px-3'
              } ${
                active
                  ? 'bg-white text-[#14221B] font-semibold shadow-[0_1px_3px_rgba(15,23,42,0.1),0_1px_2px_rgba(15,23,42,0.05)]'
                  : 'text-[#64746C] hover:text-[#1D2B24] font-medium'
              } ${disabled ? 'opacity-40 cursor-not-allowed' : ''}`}
              title={disabled ? disabledReason : opt.label}
            >
              {opt.icon && <span className="shrink-0">{opt.icon}</span>}
              <span className="truncate leading-none pt-[0.5px] tabular-nums">{opt.label}</span>
            </button>
            {showDivider && (
              <span className="w-[1px] h-3 bg-[#DCE2DE] shrink-0 my-auto" aria-hidden="true" />
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}

/* =========================================================================
   2. SPACING CONTROL (Clean Light Mode Preset Chips)
   ========================================================================= */
export function BoxModelControl({
  classes,
  disabled = false,
  disabledReason = 'Spacing controls are currently unavailable.',
  scope = '',
  onChange,
  onBatchChange,
}: {
  classes: string;
  disabled?: boolean;
  disabledReason?: string;
  scope?: string;
  onChange: (property: string, value: string) => void;
  onBatchChange?: (changes: Array<{ property: string; value: string }>, label?: string) => void;
}) {
  const tokens = unscopedTokens(classes, scope);
  const findLast = (regex: RegExp) => [...tokens].reverse().find((t) => regex.test(t));
  const values: BoxModelValues = {
    padding: findLast(/^p-(?:\d+(?:\.\d+)?|px|\[[^\]]+\])$/),
    paddingTop: findLast(/^pt-(?:\d+(?:\.\d+)?|px|\[[^\]]+\])$/),
    paddingRight: findLast(/^pr-(?:\d+(?:\.\d+)?|px|\[[^\]]+\])$/),
    paddingBottom: findLast(/^pb-(?:\d+(?:\.\d+)?|px|\[[^\]]+\])$/),
    paddingLeft: findLast(/^pl-(?:\d+(?:\.\d+)?|px|\[[^\]]+\])$/),
    margin: findLast(/^-?m-(?:\d+(?:\.\d+)?|px|auto|\[[^\]]+\])$/),
    marginTop: findLast(/^-?mt-(?:\d+(?:\.\d+)?|px|auto|\[[^\]]+\])$/),
    marginRight: findLast(/^-?mr-(?:\d+(?:\.\d+)?|px|auto|\[[^\]]+\])$/),
    marginBottom: findLast(/^-?mb-(?:\d+(?:\.\d+)?|px|auto|\[[^\]]+\])$/),
    marginLeft: findLast(/^-?ml-(?:\d+(?:\.\d+)?|px|auto|\[[^\]]+\])$/),
    gap: findLast(/^gap-(?:\d+(?:\.\d+)?|px|\[[^\]]+\])$/),
    columnGap: findLast(/^gap-x-(?:\d+(?:\.\d+)?|px|\[[^\]]+\])$/),
    rowGap: findLast(/^gap-y-(?:\d+(?:\.\d+)?|px|\[[^\]]+\])$/),
  };

  return (
    <div className="space-y-2 text-xs antialiased" style={appleTypographyStyle} title={disabled ? disabledReason : undefined}>
      <BoxModelWidget
        values={values}
        disabled={disabled}
        onChange={(prop, util) => onChange(prop, util)}
        onBatchChange={onBatchChange ? (changes, label) => onBatchChange(changes, label) : undefined}
      />
    </div>
  );
}

/* =========================================================================
   3. TYPOGRAPHY CONTROL (Light Ceramic Studio)
   ========================================================================= */
export function TypographyStudio({
  classes,
  disabled = false,
  disabledReason = 'Typography controls are currently unavailable.',
  scope = '',
  showTextColor,
  onChange,
  onApplyPreset,
}: {
  classes: string;
  disabled?: boolean;
  disabledReason?: string;
  scope?: string;
  showTextColor: boolean;
  onChange: (property: string, value: string) => void;
  onApplyPreset?: (preset: TextStylePreset) => void;
}) {
  const [fontPickerOpen, setFontPickerOpen] = React.useState(false);
  const tokens = unscopedTokens(classes, scope);
  const currentFont = tokens.find((t) => isValidFontFamilyUtility(t)) || '';
  const currentWeight = tokens.find((t) => /^font-(normal|medium|semibold|bold|extrabold)$/.test(t)) || 'font-normal';
  const currentSize = tokens.find((t) => /^text-(?:xs|sm|base|lg|xl|[2-9]xl|\[\d+(?:\.\d+)?(?:px|rem|em)\])$/.test(t)) || 'text-base';
  const currentAlign = tokens.find((t) => /^text-(left|center|right|justify)$/.test(t)) || 'text-left';
  const currentTracking = tokens.find((t) => /^tracking-(?:tighter|tight|normal|wide|wider|widest|\[[^\]]+\])$/.test(t)) || '';
  const currentLeading = tokens.find((t) => /^leading-(?:none|tight|snug|normal|relaxed|loose|\[[^\]]+\])$/.test(t)) || '';

  const isItalic = tokens.includes('italic');
  const isUnderline = tokens.includes('underline');
  const wrapsLongWords = tokens.some((t) => /^(?:break-words|wrap-break-word|wrap-anywhere|break-all)$/.test(t));

  const sizes = [
    { id: 'text-xs', label: 'XS' },
    { id: 'text-sm', label: 'SM' },
    { id: 'text-base', label: 'Base' },
    { id: 'text-lg', label: 'LG' },
    { id: 'text-xl', label: 'XL' },
    { id: 'text-2xl', label: '2XL' },
    { id: 'text-3xl', label: '3XL' },
    { id: 'text-4xl', label: '4XL' },
  ];

  const weights = [
    { id: 'font-normal', label: 'Regular' },
    { id: 'font-medium', label: 'Medium' },
    { id: 'font-semibold', label: 'Semibold' },
    { id: 'font-bold', label: 'Bold' },
  ];

  const textColors = [
    { label: 'Dark Slate', class: 'text-slate-900', bg: 'bg-slate-900' },
    { label: 'Medium Slate', class: 'text-slate-600', bg: 'bg-slate-600' },
    { label: 'Pure White', class: 'text-white', bg: 'bg-white' },
    { label: 'Emerald 600', class: 'text-emerald-600', bg: 'bg-emerald-600' },
    { label: 'Royal Blue', class: 'text-blue-600', bg: 'bg-blue-600' },
    { label: 'Purple 600', class: 'text-purple-600', bg: 'bg-purple-600' },
    { label: 'Rose 500', class: 'text-rose-500', bg: 'bg-rose-500' },
  ];

  return (
    <div className="space-y-2.5 text-xs antialiased" style={appleTypographyStyle}>
      {/* Typeface + Searchable Picker */}
      <div>
        <div className="flex justify-between items-center mb-1">
          <label className="text-[11px] text-[#627168] font-medium tracking-[-0.01em]">Typeface</label>
          <span className="font-mono text-[10px] text-[#495850] bg-[#F3F6F4] px-1.5 py-0.5 rounded-[4px] border border-[#E1E7E3] tracking-tight truncate max-w-[140px]">
            {formatFontFamilyLabel(currentFont)}
          </span>
        </div>
        <button
          type="button"
          disabled={disabled}
          aria-expanded={fontPickerOpen}
          title={disabled ? disabledReason : 'Choose from Apple, Notion, Google Fonts, or any custom typeface'}
          onClick={() => setFontPickerOpen(v => !v)}
          className="w-full h-[32px] px-2.5 rounded-[8px] bg-[#F5F7F6] hover:bg-[#EAEFEB] border border-[#DCE3DF] text-[11.5px] font-medium text-[#1D2B24] flex items-center justify-between cursor-pointer transition disabled:opacity-45"
        >
          <span className="truncate">{formatFontFamilyLabel(currentFont) || 'Inherited typeface'}</span>
          <span className="text-[10px] text-[#16845B] font-semibold">{fontPickerOpen ? 'Close' : 'Browse fonts'}</span>
        </button>
        {fontPickerOpen && (
          <div className="mt-2">
            <TypographyPicker
              currentFontUtility={currentFont}
              disabled={disabled}
              onSelectFont={value => onChange('fontFamily', value)}
              onSelectPreset={onApplyPreset}
              onClose={() => setFontPickerOpen(false)}
            />
          </div>
        )}
      </div>

      {/* Quick Studio Presets */}
      {onApplyPreset && !fontPickerOpen && (
        <div>
          <label className="text-[11px] text-[#627168] font-medium tracking-[-0.01em] mb-1 block">Presets</label>
          <div className="grid grid-cols-2 gap-1">
            {TEXT_STYLE_PRESETS.slice(0, 4).map(preset => (
              <button
                key={preset.id}
                type="button"
                disabled={disabled}
                title={disabled ? disabledReason : preset.description}
                onClick={() => onApplyPreset(preset)}
                className="h-[30px] px-2.5 rounded-[8px] bg-[#F7F9F8] hover:bg-[#EFF3F0] border border-[#DCE3DF] text-[11px] font-medium text-[#1D2B24] text-left truncate cursor-pointer transition disabled:opacity-45"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Font Size */}
      <div>
        <div className="flex justify-between items-center mb-1">
          <label className="text-[11px] text-[#627168] font-medium tracking-[-0.01em]">Size</label>
          <span className="font-mono text-[10px] text-[#495850] bg-[#F3F6F4] px-1.5 py-0.5 rounded-[4px] border border-[#E1E7E3] tracking-tight">{currentSize}</span>
        </div>
        <div className="grid grid-cols-4 gap-1.5">
          {sizes.map((s) => (
            <button
              key={s.id}
              type="button"
              disabled={disabled}
              title={disabled ? disabledReason : `Font size ${s.label}`}
              onClick={() => onChange('fontSize', s.id)}
              className={`h-[30px] rounded-[8px] text-[11.5px] tracking-[-0.015em] transition-all cursor-pointer flex items-center justify-center disabled:opacity-40 disabled:cursor-default ${
                currentSize === s.id
                  ? 'bg-[#16845B] text-white border border-[#16845B] font-semibold shadow-[0_2px_8px_rgba(22,132,91,0.24)]'
                  : 'bg-[#F5F7F6] hover:bg-[#EAEFEB] text-[#35443C] hover:text-[#14221B] border border-[#E2E7E4] font-medium'
              }`}
            >
              <span className="leading-none pt-[0.5px] tabular-nums">{s.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Font Weight */}
      <div>
        <label className="text-[11px] text-[#627168] font-medium tracking-[-0.01em] mb-1 block">Weight</label>
        <div className="grid grid-cols-4 gap-1.5">
          {weights.map((w) => (
            <button
              key={w.id}
              type="button"
              disabled={disabled}
              title={disabled ? disabledReason : `Font weight ${w.label}`}
              onClick={() => onChange('fontWeight', w.id)}
              className={`h-[30px] rounded-[8px] text-[11px] tracking-[-0.015em] transition-all cursor-pointer flex items-center justify-center disabled:opacity-40 disabled:cursor-default ${
                currentWeight === w.id
                  ? 'bg-[#16845B] text-white border border-[#16845B] font-semibold shadow-[0_2px_8px_rgba(22,132,91,0.24)]'
                  : 'bg-[#F5F7F6] hover:bg-[#EAEFEB] text-[#35443C] hover:text-[#14221B] border border-[#E2E7E4] font-medium'
              }`}
            >
              <span className="leading-none pt-[0.5px]">{w.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Alignment & Style */}
      <div className="flex items-center gap-2 pt-0.5">
        <div className="flex-1">
          <label className="text-[11px] text-[#627168] font-medium tracking-[-0.01em] mb-1 block">Align</label>
          <div className="flex items-center h-[30px] p-[2px] bg-[#F1F4F2] border border-[#E2E7E4] rounded-[9px]">
            {[
              { id: 'text-left', icon: <AlignLeft size={13} />, label: 'Left' },
              { id: 'text-center', icon: <AlignCenter size={13} />, label: 'Center' },
              { id: 'text-right', icon: <AlignRight size={13} />, label: 'Right' },
            ].map((al, idx, arr) => {
              const active = currentAlign === al.id;
              const nextActive = arr[idx + 1]?.id === currentAlign;
              const showDivider = !active && !nextActive && idx < arr.length - 1;

              return (
                <React.Fragment key={al.id}>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => onChange('alignment', al.id)}
                    className={`flex-1 h-[24px] flex items-center justify-center rounded-[7px] text-xs transition-all cursor-pointer disabled:opacity-40 disabled:cursor-default ${
                      active
                        ? 'bg-white text-[#14221B] font-semibold shadow-[0_1px_3px_rgba(15,23,42,0.1),0_1px_2px_rgba(15,23,42,0.05)]'
                        : 'text-[#64746C] hover:text-[#1D2B24]'
                    }`}
                    title={disabled ? disabledReason : al.label}
                  >
                    {al.icon}
                  </button>
                  {showDivider && (
                    <span className="w-[1px] h-3 bg-[#DCE2DE] shrink-0 my-auto" aria-hidden="true" />
                  )}
                </React.Fragment>
              );
            })}
          </div>
        </div>

        <div>
          <label className="text-[11px] text-[#627168] font-medium tracking-[-0.01em] mb-1 block">Style</label>
          <div className="flex items-center gap-0.5 h-[30px] p-[2px] bg-[#F1F4F2] border border-[#E2E7E4] rounded-[9px]">
            <button
              type="button"
              disabled={disabled}
              onClick={() => onChange('fontStyle', isItalic ? 'not-italic' : 'italic')}
              className={`w-7 h-[24px] flex items-center justify-center rounded-[7px] text-xs transition-all cursor-pointer disabled:opacity-40 disabled:cursor-default ${
                isItalic
                  ? 'bg-white text-[#14221B] font-semibold shadow-[0_1px_3px_rgba(15,23,42,0.1),0_1px_2px_rgba(15,23,42,0.05)]'
                  : 'text-[#64746C] hover:text-[#1D2B24]'
              }`}
              title={disabled ? disabledReason : 'Italic'}
            >
              <Italic size={13} />
            </button>
            <span className="w-[1px] h-3 bg-[#DCE2DE] shrink-0 my-auto" aria-hidden="true" />
            <button
              type="button"
              disabled={disabled}
              onClick={() => onChange('textDecoration', isUnderline ? 'no-underline' : 'underline')}
              className={`w-7 h-[24px] flex items-center justify-center rounded-[7px] text-xs transition-all cursor-pointer disabled:opacity-40 disabled:cursor-default ${
                isUnderline
                  ? 'bg-white text-[#14221B] font-semibold shadow-[0_1px_3px_rgba(15,23,42,0.1),0_1px_2px_rgba(15,23,42,0.05)]'
                  : 'text-[#64746C] hover:text-[#1D2B24]'
              }`}
              title={disabled ? disabledReason : 'Underline'}
            >
              <Underline size={13} />
            </button>
          </div>
        </div>
      </div>

      {/* Letter Spacing & Line Height */}
      <div className="grid grid-cols-2 gap-1.5 pt-0.5">
        <div>
          <label className="text-[11px] text-[#627168] font-medium tracking-[-0.01em] mb-1 block">Tracking</label>
          <select
            aria-label="Letter spacing"
            disabled={disabled}
            title={disabled ? disabledReason : 'Adjust letter spacing'}
            value={currentTracking}
            onChange={(e) => onChange('letterSpacing', e.target.value)}
            className="w-full h-[30px] bg-[#F7F9F8] hover:bg-[#EFF3F0] border border-[#DCE3DF] rounded-[8px] px-2 text-[11px] font-medium text-[#1D2B24] focus:outline-none focus:border-[#16845B] cursor-pointer disabled:opacity-45"
          >
            <option value="" disabled>Auto</option>
            {currentTracking && !['tracking-tighter', 'tracking-tight', 'tracking-normal', 'tracking-wide', 'tracking-wider', 'tracking-widest'].includes(currentTracking) && (
              <option value={currentTracking} disabled>{currentTracking.replace(/^tracking-\[|\]$/g, '')}</option>
            )}
            <option value="tracking-tighter">Tighter</option>
            <option value="tracking-tight">Tight</option>
            <option value="tracking-normal">Normal</option>
            <option value="tracking-wide">Wide</option>
            <option value="tracking-wider">Wider</option>
            <option value="tracking-widest">Widest</option>
          </select>
        </div>
        <div>
          <label className="text-[11px] text-[#627168] font-medium tracking-[-0.01em] mb-1 block">Line height</label>
          <select
            aria-label="Line height"
            disabled={disabled}
            title={disabled ? disabledReason : 'Adjust line height'}
            value={currentLeading}
            onChange={(e) => onChange('lineHeight', e.target.value)}
            className="w-full h-[30px] bg-[#F7F9F8] hover:bg-[#EFF3F0] border border-[#DCE3DF] rounded-[8px] px-2 text-[11px] font-medium text-[#1D2B24] focus:outline-none focus:border-[#16845B] cursor-pointer disabled:opacity-45"
          >
            <option value="" disabled>Auto</option>
            {currentLeading && !['leading-none', 'leading-tight', 'leading-snug', 'leading-normal', 'leading-relaxed', 'leading-loose'].includes(currentLeading) && (
              <option value={currentLeading} disabled>{currentLeading.replace(/^leading-\[|\]$/g, '')}</option>
            )}
            <option value="leading-none">None (1.0)</option>
            <option value="leading-tight">Tight (1.25)</option>
            <option value="leading-snug">Snug (1.375)</option>
            <option value="leading-normal">Normal (1.5)</option>
            <option value="leading-relaxed">Relaxed (1.625)</option>
            <option value="leading-loose">Loose (2.0)</option>
          </select>
        </div>
      </div>

      {/* Text Wrap & Line Clamp */}
      <div className="grid grid-cols-2 gap-1.5 pt-0.5">
        <div>
          <label className="text-[11px] text-[#627168] font-medium tracking-[-0.01em] mb-1 block">Wrap</label>
          <select
            aria-label="Whitespace wrap"
            disabled={disabled}
            value={tokens.find((t) => /^whitespace-(?:normal|nowrap|pre|pre-line|pre-wrap)$/.test(t)) || ''}
            onChange={(e) => onChange('whitespace', e.target.value)}
            className="w-full h-[30px] bg-[#F7F9F8] hover:bg-[#EFF3F0] border border-[#DCE3DF] rounded-[8px] px-2 text-[11px] font-medium text-[#1D2B24] focus:outline-none focus:border-[#16845B] cursor-pointer disabled:opacity-45"
          >
            <option value="" disabled>Auto</option>
            <option value="whitespace-normal">Normal</option>
            <option value="whitespace-nowrap">No wrap</option>
            <option value="whitespace-pre-line">Pre-line</option>
          </select>
        </div>
        <div>
          <label className="text-[11px] text-[#627168] font-medium tracking-[-0.01em] mb-1 block">Line clamp</label>
          <select
            aria-label="Line clamp"
            disabled={disabled}
            value={tokens.find((t) => /^line-clamp-(?:none|[1-6])$/.test(t)) || ''}
            onChange={(e) => onChange('lineClamp', e.target.value)}
            className="w-full h-[30px] bg-[#F7F9F8] hover:bg-[#EFF3F0] border border-[#DCE3DF] rounded-[8px] px-2 text-[11px] font-medium text-[#1D2B24] focus:outline-none focus:border-[#16845B] cursor-pointer disabled:opacity-45"
          >
            <option value="" disabled>None</option>
            <option value="line-clamp-none">None</option>
            <option value="line-clamp-1">1 line</option>
            <option value="line-clamp-2">2 lines</option>
            <option value="line-clamp-3">3 lines</option>
            <option value="line-clamp-4">4 lines</option>
          </select>
        </div>
      </div>

      {/* Wrap Long Words Toggle */}
      <button
        type="button"
        aria-label="Wrap long words"
        aria-pressed={wrapsLongWords}
        disabled={disabled}
        title={disabled ? disabledReason : 'Split long unspaced words or URLs onto the next line instead of overflowing the box'}
        onClick={() => onChange('overflowWrap', wrapsLongWords ? 'break-normal' : 'break-words')}
        className={`w-full h-[30px] px-2.5 rounded-[8px] border text-[11px] font-medium flex items-center justify-between transition cursor-pointer disabled:opacity-45 ${
          wrapsLongWords
            ? 'bg-[#EAF5F0] border-[#16845B] text-[#14533B]'
            : 'bg-[#F7F9F8] hover:bg-[#EFF3F0] border-[#DCE3DF] text-[#1D2B24]'
        }`}
      >
        <span>Wrap long words</span>
        <span className={`font-mono text-[10px] px-1.5 py-0.5 rounded-[4px] ${wrapsLongWords ? 'bg-[#16845B] text-white' : 'bg-[#E5ECE8] text-[#55645C]'}`}>
          {wrapsLongWords ? 'On' : 'Off'}
        </span>
      </button>

      {/* Text Color Picker */}
      {showTextColor && <div className="pt-1 border-t border-[#E8EEEA]">
        <ColorPicker
          label="Text Color"
          prefix="text"
          compact
          disabled={disabled}
          value={[...tokens].reverse().find((t) => /^text-(?:#|slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|white|black|transparent|\[#)/.test(t))}
          onChange={(util) => onChange('textColor', util)}
        />
      </div>}
    </div>
  );
}

/* =========================================================================
   4. LAYOUT MATRIX (Light Ceramic Segmented Controls & Select Chips)
   ========================================================================= */
export function LayoutMatrix({
  classes,
  computed,
  disabled = false,
  disabledReason = 'Layout controls are currently unavailable.',
  scope = '',
  capabilities,
  onChange,
}: {
  classes: string;
  computed?: Record<string, string>;
  disabled?: boolean;
  disabledReason?: string;
  scope?: string;
  capabilities?: ElementCapabilities;
  onChange: (property: string, value: string) => void;
}) {
  const caps = capabilities ?? capabilitiesFor({ tag: 'div', classes, computed }, { activeBreakpoint: scope, activeVariant: scope, locked: disabled });
  const tokens = unscopedTokens(classes, scope);
  const displayVal = caps.isFlexContainer ? 'flex' : caps.isGridContainer ? 'grid' : 'block';
  const showFlexDir = caps.inspector.controls.flexDirection.visible;
  const showGroupControls = caps.inspector.controls.gap.visible;
  const showAlignSelf = caps.inspector.controls.alignSelf.visible;
  const showOverflow = caps.inspector.controls.overflow.visible;

  const flexDir = tokens.find((t) => t === 'flex-row' || t === 'flex-col' || t === 'flex-row-reverse' || t === 'flex-col-reverse') || 'flex-row';
  const computedAlignMap: Record<string, string> = {
    normal: 'items-stretch',
    stretch: 'items-stretch',
    start: 'items-start',
    'flex-start': 'items-start',
    center: 'items-center',
    end: 'items-end',
    'flex-end': 'items-end',
    baseline: 'items-baseline',
  };
  const alignVal =
    tokens.find((t) => /^items-(start|center|end|baseline|stretch)$/.test(t)) ||
    (computed?.alignItems ? computedAlignMap[computed.alignItems] : '') ||
    '';
  const selfAlignVal = tokens.find((t) => /^self-(auto|start|center|end|stretch)$/.test(t)) || 'self-auto';
  const overflowVal = tokens.find((t) => /^overflow-(visible|hidden|clip|scroll|auto)$/.test(t)) || 'overflow-visible';
  const justifyVal = tokens.find((t) => /^justify-(start|center|end|between|around|evenly)$/.test(t)) || 'justify-start';
  const rowsVal = tokens.find((t) => /^grid-rows-(?:none|\d+|\[[^\]]+\])$/.test(t)) || '';
  const gapTok = tokens.find((t) => /^gap-(?:\d+(?:\.\d+)?|px|\[[^\]]+\])$/.test(t));
  const gapVal = gapTok ? gapTok.slice(4) : '0';
  const gapPxDisplay = gapVal.startsWith('[') ? gapVal.slice(1, -1) : (/^\d+$/.test(gapVal) ? `${Number(gapVal) * 4}px` : gapVal);

  const gapOptions = ['0', '1', '2', '3', '4', '6', '8', '12'];

  return (
    <div className="space-y-2.5 text-xs antialiased" style={appleTypographyStyle}>
      <div>
        <label className="text-[11px] text-[#627168] font-medium tracking-[-0.01em] mb-1 block">Display</label>
        <SegmentedControl
          value={displayVal}
          disabled={disabled}
          disabledReason={disabledReason}
          onChange={(v) => onChange('display', v)}
          options={[
            { id: 'block', label: 'Block', icon: <Box size={12} /> },
            { id: 'flex', label: 'Flex', icon: <Rows3 size={12} /> },
            { id: 'grid', label: 'Grid', icon: <Grid2X2 size={12} /> },
          ]}
        />
      </div>

      {showGroupControls && (
        <>
          {showFlexDir && (
            <div>
              <label className="text-[11px] text-[#627168] font-medium tracking-[-0.01em] mb-1 block">
                Direction
              </label>
              <SegmentedControl
                value={flexDir}
                disabled={disabled}
                disabledReason={disabledReason}
                onChange={(v) => onChange('flexDirection', v)}
                options={[
                  { id: 'flex-row', label: 'Row', icon: <ArrowRight size={12} /> },
                  { id: 'flex-col', label: 'Col', icon: <ArrowDown size={12} /> },
                  { id: 'flex-row-reverse', label: 'Row Rev' },
                  { id: 'flex-col-reverse', label: 'Col Rev' },
                ]}
              />
            </div>
          )}

          {caps.isGridContainer && (
            <div>
              <label className="text-[11px] text-[#627168] font-medium tracking-[-0.01em] mb-1 block">Grid Rows</label>
              <select
                aria-label="Grid rows"
                disabled={disabled}
                value={rowsVal}
                onChange={(e) => onChange('gridTemplateRows', e.target.value)}
                className="w-full h-[30px] bg-[#F7F9F8] hover:bg-[#EFF3F0] border border-[#DCE3DF] rounded-[8px] px-2 text-[11.5px] font-medium text-[#1D2B24] focus:outline-none focus:border-[#16845B] cursor-pointer disabled:opacity-40"
              >
                <option value="" disabled>Auto rows</option>
                <option value="grid-rows-none">None (auto)</option>
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <option key={n} value={`grid-rows-${n}`}>{n} {n === 1 ? 'Row' : 'Rows'}</option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] text-[#627168] font-medium tracking-[-0.01em] mb-1 block">Align</label>
              <select
                aria-label="Align"
                disabled={disabled}
                title={disabled ? disabledReason : undefined}
                value={alignVal}
                onChange={(e) => onChange('alignItems', e.target.value)}
                className="w-full h-[30px] bg-[#F7F9F8] hover:bg-[#EFF3F0] border border-[#DCE3DF] rounded-[8px] px-2 text-[11.5px] font-medium tracking-[-0.015em] text-[#1D2B24] focus:outline-none focus:border-[#16845B] transition cursor-pointer disabled:opacity-40"
              >
                {!alignVal && <option value="" disabled className="bg-white text-slate-900">Default</option>}
                <option value="items-start" className="bg-white text-slate-900">Own height (Start)</option>
                <option value="items-center" className="bg-white text-slate-900">Center</option>
                <option value="items-end" className="bg-white text-slate-900">End</option>
                <option value="items-baseline" className="bg-white text-slate-900">Baseline</option>
                <option value="items-stretch" className="bg-white text-slate-900">Equal row height (Stretch)</option>
              </select>
            </div>

            <div>
              <label className="text-[11px] text-[#627168] font-medium tracking-[-0.01em] mb-1 block">Justify</label>
              <select
                aria-label="Justify"
                disabled={disabled}
                title={disabled ? disabledReason : undefined}
                value={justifyVal}
                onChange={(e) => onChange('justifyContent', e.target.value)}
                className="w-full h-[30px] bg-[#F7F9F8] hover:bg-[#EFF3F0] border border-[#DCE3DF] rounded-[8px] px-2 text-[11.5px] font-medium tracking-[-0.015em] text-[#1D2B24] focus:outline-none focus:border-[#16845B] transition cursor-pointer disabled:opacity-40"
              >
                <option value="justify-start" className="bg-white text-slate-900">Start</option>
                <option value="justify-center" className="bg-white text-slate-900">Center</option>
                <option value="justify-end" className="bg-white text-slate-900">End</option>
                <option value="justify-between" className="bg-white text-slate-900">Space Between</option>
                <option value="justify-around" className="bg-white text-slate-900">Space Around</option>
                <option value="justify-evenly" className="bg-white text-slate-900">Space Evenly</option>
              </select>
            </div>
          </div>

          <div>
            <div className="flex justify-between items-center mb-1 gap-1.5">
              <label className="text-[11px] text-[#627168] font-medium tracking-[-0.01em]">Gap (px)</label>
              <input
                type="text"
                aria-label="Custom gap px"
                disabled={disabled}
                defaultValue={gapPxDisplay}
                key={`gap:${gapTok || '0'}`}
                onBlur={(e) => {
                  const num = Number(e.target.value.trim().replace(/px$/, ''));
                  if (!Number.isFinite(num) || num < 0) return;
                  const rounded = Math.round(num);
                  onChange('gap', rounded % 4 === 0 && rounded <= 96 ? `gap-${rounded / 4}` : `gap-[${rounded}px]`);
                }}
                onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                className="h-5 w-14 rounded border border-[#DCE3DF] bg-white px-1.5 text-right font-mono text-[10px] text-[#1D2B24] outline-none focus:border-[#16845B]"
                title="Enter custom gap in px"
              />
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {gapOptions.map((g) => (
                <button
                  key={g}
                  type="button"
                  disabled={disabled}
                  title={disabled ? disabledReason : `Gap ${Number(g) * 4}px`}
                  onClick={() => onChange('gap', `gap-${g}`)}
                  className={`h-[30px] rounded-[8px] text-[11.5px] tracking-[-0.015em] transition-all cursor-pointer flex items-center justify-center disabled:opacity-40 disabled:cursor-default ${
                    gapVal === g
                      ? 'bg-[#16845B] text-white border border-[#16845B] font-semibold shadow-[0_2px_8px_rgba(22,132,91,0.24)]'
                      : 'bg-[#F5F7F6] hover:bg-[#EAEFEB] text-[#35443C] hover:text-[#14221B] border border-[#E2E7E4] font-medium'
                  }`}
                >
                  <span className="leading-none pt-[0.5px] tabular-nums">{Number(g) * 4}</span>
                </button>
              ))}
            </div>
          </div>
        </>
      )}

      {(showAlignSelf || showOverflow) && (
        <div className="grid grid-cols-2 gap-2 pt-1 border-t border-[#E8EEEA]">
          {showAlignSelf && (
            <div>
              <label className="text-[11px] text-[#627168] font-medium tracking-[-0.01em] mb-1 block" title={caps.inspector.controls.alignSelf.reason || 'Control whether this element aligns independently or stretches with neighbours'}>
                Align Self
              </label>
              <select
                aria-label="Align Self"
                disabled={disabled || !caps.inspector.controls.alignSelf.enabled}
                title={!caps.inspector.controls.alignSelf.enabled ? caps.inspector.controls.alignSelf.reason : undefined}
                value={selfAlignVal}
                onChange={(e) => onChange('alignSelf', e.target.value)}
                className="w-full h-[30px] bg-[#F7F9F8] hover:bg-[#EFF3F0] border border-[#DCE3DF] rounded-[8px] px-2 text-[11.5px] font-medium tracking-[-0.015em] text-[#1D2B24] focus:outline-none focus:border-[#16845B] transition cursor-pointer disabled:opacity-40"
              >
                <option value="self-auto" className="bg-white text-slate-900">Auto</option>
                <option value="self-start" className="bg-white text-slate-900">Own height (Start)</option>
                <option value="self-center" className="bg-white text-slate-900">Center</option>
                <option value="self-end" className="bg-white text-slate-900">End</option>
                <option value="self-stretch" className="bg-white text-slate-900">Equal row height (Stretch)</option>
              </select>
            </div>
          )}

          {showOverflow && (
            <div>
              <label className="text-[11px] text-[#627168] font-medium tracking-[-0.01em] mb-1 block" title={caps.inspector.controls.overflow.reason || 'Control whether overflow is cropped or visible'}>
                Crop / Overflow
              </label>
              <select
                aria-label="Crop and Overflow"
                disabled={disabled || !caps.inspector.controls.overflow.enabled}
                title={!caps.inspector.controls.overflow.enabled ? caps.inspector.controls.overflow.reason : undefined}
                value={overflowVal}
                onChange={(e) => onChange('overflow', e.target.value)}
                className="w-full h-[30px] bg-[#F7F9F8] hover:bg-[#EFF3F0] border border-[#DCE3DF] rounded-[8px] px-2 text-[11.5px] font-medium tracking-[-0.015em] text-[#1D2B24] focus:outline-none focus:border-[#16845B] transition cursor-pointer disabled:opacity-40"
              >
                <option value="overflow-visible" className="bg-white text-slate-900">Visible</option>
                <option value="overflow-hidden" className="bg-white text-slate-900">Crop (Hidden)</option>
                <option value="overflow-clip" className="bg-white text-slate-900">Clip</option>
                <option value="overflow-scroll" className="bg-white text-slate-900">Scroll</option>
                <option value="overflow-auto" className="bg-white text-slate-900">Auto</option>
              </select>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* =========================================================================
   5. APPEARANCE STUDIO (Corner Radius & Border Stroke & Fill Swatches)
   ========================================================================= */
export function AppearanceStudio({
  classes,
  disabled = false,
  disabledReason = 'Border and radius controls are currently unavailable.',
  scope = '',
  onChange,
}: {
  classes: string;
  disabled?: boolean;
  disabledReason?: string;
  scope?: string;
  onChange: (property: string, value: string) => void;
}) {
  const [showCorners, setShowCorners] = useState(false);
  const [showSideBorders, setShowSideBorders] = useState(false);
  const tokens = unscopedTokens(classes, scope);
  const currentRadius = [...tokens].reverse().find((t) => /^rounded(?:-none|-sm|-md|-lg|-xl|-2xl|-3xl|-full|-\[[^\]]+\])?$/.test(t)) || 'rounded-none';
  const currentBorderWidth = [...tokens].reverse().find((t) => /^border(?:-(?:0|2|4|8|\[(?:\d|[^\]]*px|[^\]]*rem)\]))?$/.test(t)) || 'border-0';
  const currentBorderStyle = [...tokens].reverse().find((t) => /^border-(?:solid|dashed|dotted|double|none)$/.test(t)) || '';
  const currentBorderColor = [...tokens].reverse().find((t) => /^border-(?:transparent|slate-\d+|emerald-\d+|blue-\d+|rose-\d+|zinc-\d+|white|black|\[[^\]]+\])(?:\/\d+)?$/.test(t)) || 'border-transparent';
  const currentRingWidth = [...tokens].reverse().find((t) => /^ring(?:-(?:0|1|2|4|8|\[[^\]]+\]))?$/.test(t)) || '';
  const currentRingColor = [...tokens].reverse().find((t) => /^ring-(?:transparent|slate-\d+|emerald-\d+|blue-\d+|white|black|\[[^\]]+\])(?:\/\d+)?$/.test(t)) || '';

  const radiusPresets = [
    { id: 'rounded-none', label: '0' },
    { id: 'rounded-sm', label: '2' },
    { id: 'rounded-md', label: '6' },
    { id: 'rounded-lg', label: '8' },
    { id: 'rounded-xl', label: '12' },
    { id: 'rounded-2xl', label: '16' },
    { id: 'rounded-full', label: 'Pill' },
  ];

  const borderPresets = [
    { id: 'border-0', label: 'None' },
    { id: 'border', label: '1px' },
    { id: 'border-2', label: '2px' },
    { id: 'border-4', label: '4px' },
  ];

  const commitPx = (prefix: string, property: string, raw: string) => {
    const clean = raw.trim().replace(/px$/, '');
    const num = Number(clean);
    if (!Number.isFinite(num) || num < 0) return;
    const rounded = Math.round(num);
    if (prefix === 'rounded' || prefix.startsWith('rounded-')) {
      onChange(property, rounded === 0 ? `${prefix}-none` : `${prefix}-[${rounded}px]`);
    } else {
      onChange(property, rounded === 0 ? `${prefix}-0` : rounded === 1 ? prefix : `${prefix}-[${rounded}px]`);
    }
  };

  return (
    <div className="space-y-3 text-xs antialiased" style={appleTypographyStyle}>
      {/* Corner Radius + Custom px + Per-Corner */}
      <div>
        <div className="flex justify-between items-center mb-1 gap-1.5">
          <label className="text-[11px] text-[#627168] font-medium tracking-[-0.01em]">Corner Radius (px)</label>
          <div className="flex items-center gap-1">
            <input
              type="text"
              aria-label="Custom radius px"
              disabled={disabled}
              placeholder="px"
              defaultValue={currentRadius.startsWith('rounded-[') ? currentRadius.slice(9, -1) : ''}
              key={`rad:${currentRadius}`}
              onBlur={(e) => commitPx('rounded', 'borderRadius', e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
              className="h-5 w-12 rounded border border-[#DCE3DF] bg-white px-1 text-right font-mono text-[10px] text-[#1D2B24] outline-none focus:border-[#16845B]"
            />
            <button
              type="button"
              onClick={() => setShowCorners(v => !v)}
              className="h-5 rounded border border-[#DCE3DF] bg-[#F5F7F6] px-1.5 text-[9.5px] font-medium text-[#495850] hover:bg-[#EAEFEB]"
              title="Toggle independent corners"
            >
              {showCorners ? 'Uniform' : 'Corners'}
            </button>
          </div>
        </div>
        <div className="grid grid-cols-4 gap-1.5">
          {radiusPresets.map((r) => (
            <button
              key={r.id}
              type="button"
              disabled={disabled}
              title={disabled ? disabledReason : `Corner radius ${r.label}`}
              onClick={() => onChange('borderRadius', r.id)}
              className={`h-[30px] text-center rounded-[8px] text-[11.5px] tracking-[-0.015em] transition-all cursor-pointer flex items-center justify-center disabled:opacity-40 disabled:cursor-default ${
                currentRadius === r.id
                  ? 'bg-[#16845B] text-white border border-[#16845B] font-semibold shadow-[0_2px_8px_rgba(22,132,91,0.24)]'
                  : 'bg-[#F5F7F6] hover:bg-[#EAEFEB] text-[#35443C] hover:text-[#14221B] border border-[#E2E7E4] font-medium'
              }`}
            >
              <span className="leading-none pt-[0.5px]">{r.label}</span>
            </button>
          ))}
        </div>

        {showCorners && (
          <div className="grid grid-cols-4 gap-1 pt-1.5">
            {[
              { prop: 'roundedTl', prefix: 'rounded-tl', label: 'TL' },
              { prop: 'roundedTr', prefix: 'rounded-tr', label: 'TR' },
              { prop: 'roundedBr', prefix: 'rounded-br', label: 'BR' },
              { prop: 'roundedBl', prefix: 'rounded-bl', label: 'BL' },
            ].map((c) => {
              const cur = [...tokens].reverse().find((t) => t.startsWith(`${c.prefix}-`) || t === c.prefix) || '';
              return (
                <label key={c.prop} className="space-y-0.5 text-[9.5px] text-zinc-500">
                  <span>{c.label}</span>
                  <input
                    type="text"
                    disabled={disabled}
                    placeholder="px"
                    defaultValue={cur.startsWith(`${c.prefix}-[`) ? cur.slice(c.prefix.length + 2, -1) : ''}
                    key={`${c.prop}:${cur}`}
                    onBlur={(e) => commitPx(c.prefix, c.prop, e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                    className="h-6 w-full rounded border border-zinc-200 bg-white px-1 text-center font-mono text-[10px]"
                  />
                </label>
              );
            })}
          </div>
        )}
      </div>

      {/* Border Stroke + Style + Per-Side */}
      <div>
        <div className="flex justify-between items-center mb-1">
          <label className="text-[11px] text-[#627168] font-medium tracking-[-0.01em]">Border Stroke</label>
          <button
            type="button"
            onClick={() => setShowSideBorders(v => !v)}
            className="h-5 rounded border border-[#DCE3DF] bg-[#F5F7F6] px-1.5 text-[9.5px] font-medium text-[#495850] hover:bg-[#EAEFEB]"
          >
            {showSideBorders ? 'All sides' : 'Per side'}
          </button>
        </div>
        <SegmentedControl
          value={currentBorderWidth}
          disabled={disabled}
          disabledReason={disabledReason}
          onChange={(v) => onChange('borderWidth', v)}
          options={borderPresets}
        />

        {showSideBorders && (
          <div className="grid grid-cols-4 gap-1 pt-1.5">
            {[
              { prop: 'borderTopWidth', prefix: 'border-t', label: 'Top' },
              { prop: 'borderRightWidth', prefix: 'border-r', label: 'Right' },
              { prop: 'borderBottomWidth', prefix: 'border-b', label: 'Bottom' },
              { prop: 'borderLeftWidth', prefix: 'border-l', label: 'Left' },
            ].map((s) => {
              const cur = [...tokens].reverse().find((t) => t === s.prefix || t.startsWith(`${s.prefix}-`)) || '';
              return (
                <label key={s.prop} className="space-y-0.5 text-[9.5px] text-zinc-500">
                  <span>{s.label}</span>
                  <input
                    type="text"
                    disabled={disabled}
                    placeholder="0"
                    defaultValue={cur === s.prefix ? '1' : cur.startsWith(`${s.prefix}-[`) ? cur.slice(s.prefix.length + 2, -1) : cur.startsWith(`${s.prefix}-`) ? cur.slice(s.prefix.length + 1) : ''}
                    key={`${s.prop}:${cur}`}
                    onBlur={(e) => commitPx(s.prefix, s.prop, e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                    className="h-6 w-full rounded border border-zinc-200 bg-white px-1 text-center font-mono text-[10px]"
                  />
                </label>
              );
            })}
          </div>
        )}

        <div className="grid grid-cols-2 gap-1.5 pt-1.5">
          <select
            aria-label="Border style"
            disabled={disabled}
            value={currentBorderStyle}
            onChange={(e) => onChange('borderStyle', e.target.value)}
            className="h-[30px] rounded-[8px] border border-[#DCE3DF] bg-[#F7F9F8] px-2 text-[11px] font-medium text-[#1D2B24] focus:outline-none focus:border-[#16845B]"
          >
            <option value="" disabled>Border Style</option>
            <option value="border-solid">Solid</option>
            <option value="border-dashed">Dashed</option>
            <option value="border-dotted">Dotted</option>
            <option value="border-none">None</option>
          </select>
          <select
            aria-label="Outline ring width"
            disabled={disabled}
            value={currentRingWidth}
            onChange={(e) => onChange('ringWidth', e.target.value)}
            className="h-[30px] rounded-[8px] border border-[#DCE3DF] bg-[#F7F9F8] px-2 text-[11px] font-medium text-[#1D2B24] focus:outline-none focus:border-[#16845B]"
          >
            <option value="" disabled>Outline Ring</option>
            <option value="ring-0">Ring 0</option>
            <option value="ring-1">Ring 1px</option>
            <option value="ring-2">Ring 2px</option>
            <option value="ring-4">Ring 4px</option>
          </select>
        </div>
      </div>

      {/* Border Color Picker */}
      <ColorPicker
        label="Border Color"
        prefix="border"
        value={currentBorderColor}
        onChange={(v) => onChange('borderColor', v)}
        disabled={disabled}
      />

      {/* Ring Color Picker */}
      <ColorPicker
        label="Ring Color"
        prefix="ring"
        compact
        value={currentRingColor}
        onChange={(v) => onChange('ringColor', v)}
        disabled={disabled}
      />
    </div>
  );
}

/**
 * Displays a one-click prompt to decouple an element sitting inside a
 * stretched grid or flex row (`self-start`) so it keeps only its own height.
 */
export function StretchedRowHeightNotice({
  visible,
  disabled = false,
  disabledReason,
  onDecouple,
}: {
  visible: boolean;
  disabled?: boolean;
  disabledReason?: string;
  onDecouple: () => void;
}) {
  if (!visible) return null;
  return (
    <div className="rounded-[10px] border border-[#DCE8E2] bg-[#F4FAF7] px-2.5 py-2 space-y-1.5">
      <p className="text-[11px] leading-snug text-[#35443C]">
        All cards in this row stretch to the same height.
      </p>
      <button
        type="button"
        disabled={disabled}
        title={disabled ? disabledReason : "Switch only this card to its own height (self-start)"}
        onClick={onDecouple}
        className="w-full h-[28px] rounded-[7px] bg-white hover:bg-[#ECFDF5] border border-[#C6DFD3] hover:border-[#16845B] text-[11px] font-medium text-[#156948] transition cursor-pointer disabled:opacity-45 disabled:cursor-default"
      >
        Keep only this card&apos;s height
      </button>
    </div>
  );
}
