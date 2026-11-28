'use client';

import React, { useEffect, useState } from 'react';

export interface BoxModelValues {
  padding?: string;
  paddingTop?: string;
  paddingRight?: string;
  paddingBottom?: string;
  paddingLeft?: string;
  margin?: string;
  marginTop?: string;
  marginRight?: string;
  marginBottom?: string;
  marginLeft?: string;
  gap?: string;
  columnGap?: string;
  rowGap?: string;
}

export interface BoxModelWidgetProps {
  values: BoxModelValues;
  onChange: (property: keyof BoxModelValues, utility: string) => void;
  onBatchChange?: (changes: Array<{ property: keyof BoxModelValues; value: string }>, label?: string) => void;
  disabled?: boolean;
  showGap?: boolean;
}

const TAILWIND_SCALE_TO_PX: Record<string, number> = {
  '0': 0,
  px: 1,
  '0.5': 2,
  '1': 4,
  '1.5': 6,
  '2': 8,
  '2.5': 10,
  '3': 12,
  '3.5': 14,
  '4': 16,
  '5': 20,
  '6': 24,
  '7': 28,
  '8': 32,
  '9': 36,
  '10': 40,
  '11': 44,
  '12': 48,
  '14': 56,
  '16': 64,
  '20': 80,
  '24': 96,
};

const PX_TO_TAILWIND_SCALE: Record<number, string> = Object.fromEntries(
  Object.entries(TAILWIND_SCALE_TO_PX).map(([scale, px]) => [px, scale]),
);

function parseSpacingLabel(token?: string, fallback?: string): string {
  const source = token || fallback || '';
  if (!source) return '0';
  const clean = source.trim();
  const autoMatch = clean.match(/^-?(?:p|pt|pr|pb|pl|px|py|m|mt|mr|mb|ml|mx|my|gap|gap-x|gap-y)-(auto)$/);
  if (autoMatch) return 'auto';
  const arbMatch = clean.match(/^(-)?(?:p|pt|pr|pb|pl|px|py|m|mt|mr|mb|ml|mx|my|gap|gap-x|gap-y)-\[(-?\d+(?:\.\d+)?)px\]$/);
  if (arbMatch) {
    const sign = arbMatch[1] ? '-' : '';
    return `${sign}${arbMatch[2]}`;
  }
  const scaleMatch = clean.match(/^(-)?(?:p|pt|pr|pb|pl|px|py|m|mt|mr|mb|ml|mx|my|gap|gap-x|gap-y)-(.+)$/);
  if (scaleMatch) {
    const px = TAILWIND_SCALE_TO_PX[scaleMatch[2]];
    if (px !== undefined) return `${scaleMatch[1] ? '-' : ''}${px}`;
    return `${scaleMatch[1] ? '-' : ''}${scaleMatch[2]}`;
  }
  return '0';
}

function buildSpacingUtility(prefix: string, rawInput: string, allowNegative: boolean, allowAuto: boolean): string | null {
  const trimmed = rawInput.trim().toLowerCase();
  if (!trimmed) return null;
  if (allowAuto && trimmed === 'auto') return `${prefix}-auto`;

  const stripped = trimmed.replace(/px$/, '');
  const numeric = Number(stripped);
  if (!Number.isFinite(numeric)) return null;
  const rounded = Math.round(numeric);
  if (!allowNegative && rounded < 0) return null;

  if (rounded === 0) return `${prefix}-0`;
  const abs = Math.abs(rounded);
  const scale = PX_TO_TAILWIND_SCALE[abs];
  const negativePrefix = rounded < 0 ? '-' : '';
  if (scale !== undefined) {
    return `${negativePrefix}${prefix}-${scale}`;
  }
  return `${negativePrefix}${prefix}-[${abs}px]`;
}

function SideInput({
  value,
  placeholder,
  ariaLabel,
  onCommit,
  disabled,
  tone,
}: {
  value: string;
  placeholder: string;
  ariaLabel: string;
  onCommit: (next: string) => void;
  disabled?: boolean;
  tone: 'margin' | 'padding';
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => {
    setDraft(value);
  }, [value]);

  const commit = () => {
    if (draft !== value) onCommit(draft);
  };

  return (
    <input
      type="text"
      disabled={disabled}
      value={draft}
      placeholder={placeholder}
      aria-label={ariaLabel}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.currentTarget.blur();
        }
      }}
      className={`h-5 w-11 rounded px-1 text-center font-mono text-[10px] font-medium outline-none transition-colors disabled:opacity-50 ${
        tone === 'margin'
          ? 'bg-amber-50/80 text-amber-900 placeholder:text-amber-400 focus:bg-white focus:ring-1 focus:ring-amber-400'
          : 'bg-emerald-50/90 text-emerald-900 placeholder:text-emerald-400 focus:bg-white focus:ring-1 focus:ring-emerald-500'
      }`}
    />
  );
}

const UNIFORM_PADDING_PRESETS = [
  { label: '0', util: 'p-0' },
  { label: '4', util: 'p-1' },
  { label: '8', util: 'p-2' },
  { label: '16', util: 'p-4' },
  { label: '24', util: 'p-6' },
  { label: '32', util: 'p-8' },
];

export function BoxModelWidget({
  values,
  onChange,
  onBatchChange,
  disabled = false,
  showGap = true,
}: BoxModelWidgetProps) {
  const pt = parseSpacingLabel(values.paddingTop, values.padding);
  const pr = parseSpacingLabel(values.paddingRight, values.padding);
  const pb = parseSpacingLabel(values.paddingBottom, values.padding);
  const pl = parseSpacingLabel(values.paddingLeft, values.padding);

  const mt = parseSpacingLabel(values.marginTop, values.margin);
  const mr = parseSpacingLabel(values.marginRight, values.margin);
  const mb = parseSpacingLabel(values.marginBottom, values.margin);
  const ml = parseSpacingLabel(values.marginLeft, values.margin);

  const commitSide = (
    property: keyof BoxModelValues,
    prefix: string,
    raw: string,
    allowNegative: boolean,
    allowAuto: boolean,
  ) => {
    const util = buildSpacingUtility(prefix, raw, allowNegative, allowAuto);
    if (util) onChange(property, util);
  };

  return (
    <div className="space-y-2.5">
      {/* Interactive Nested Box Model (Margin outer frame + Padding inner frame) */}
      <div className="rounded-lg border border-dashed border-amber-300/90 bg-amber-50/40 p-2">
        <div className="mb-1 flex items-center justify-between text-[9px] font-semibold tracking-wider text-amber-700/80 uppercase">
          <span>Margin</span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                if (onBatchChange) {
                  onBatchChange(
                    [
                      { property: 'marginLeft', value: 'ml-auto' },
                      { property: 'marginRight', value: 'mr-auto' },
                    ],
                    'Center horizontally',
                  );
                } else {
                  onChange('marginLeft', 'ml-auto');
                }
              }}
              className="rounded border border-amber-200 bg-white px-1.5 py-0.5 text-[9px] font-medium text-amber-800 normal-case hover:bg-amber-100/70"
              title="Center horizontally with auto left/right margin"
            >
              Center X
            </button>
          </div>
        </div>

        {/* Margin Top */}
        <div className="flex justify-center pb-1.5">
          <SideInput
            value={mt}
            placeholder="0"
            ariaLabel="Margin Top (px or auto)"
            tone="margin"
            disabled={disabled}
            onCommit={(raw) => commitSide('marginTop', 'mt', raw, true, true)}
          />
        </div>

        <div className="flex items-center gap-1.5">
          {/* Margin Left */}
          <SideInput
            value={ml}
            placeholder="0"
            ariaLabel="Margin Left (px or auto)"
            tone="margin"
            disabled={disabled}
            onCommit={(raw) => commitSide('marginLeft', 'ml', raw, true, true)}
          />

          {/* Inner Padding Box */}
          <div className="flex-1 rounded-md border border-emerald-300/90 bg-emerald-50/60 p-1.5">
            <div className="mb-1 text-center text-[9px] font-semibold tracking-wider text-emerald-700/80 uppercase">
              Padding
            </div>
            <div className="flex justify-center pb-1">
              <SideInput
                value={pt}
                placeholder="0"
                ariaLabel="Padding Top (px)"
                tone="padding"
                disabled={disabled}
                onCommit={(raw) => commitSide('paddingTop', 'pt', raw, false, false)}
              />
            </div>
            <div className="flex items-center justify-between gap-1">
              <SideInput
                value={pl}
                placeholder="0"
                ariaLabel="Padding Left (px)"
                tone="padding"
                disabled={disabled}
                onCommit={(raw) => commitSide('paddingLeft', 'pl', raw, false, false)}
              />
              <div className="flex h-6 flex-1 items-center justify-center rounded border border-emerald-200/80 bg-white/90 text-[9px] font-medium text-zinc-400">
                Box
              </div>
              <SideInput
                value={pr}
                placeholder="0"
                ariaLabel="Padding Right (px)"
                tone="padding"
                disabled={disabled}
                onCommit={(raw) => commitSide('paddingRight', 'pr', raw, false, false)}
              />
            </div>
            <div className="flex justify-center pt-1">
              <SideInput
                value={pb}
                placeholder="0"
                ariaLabel="Padding Bottom (px)"
                tone="padding"
                disabled={disabled}
                onCommit={(raw) => commitSide('paddingBottom', 'pb', raw, false, false)}
              />
            </div>
          </div>

          {/* Margin Right */}
          <SideInput
            value={mr}
            placeholder="0"
            ariaLabel="Margin Right (px or auto)"
            tone="margin"
            disabled={disabled}
            onCommit={(raw) => commitSide('marginRight', 'mr', raw, true, true)}
          />
        </div>

        {/* Margin Bottom */}
        <div className="flex justify-center pt-1.5">
          <SideInput
            value={mb}
            placeholder="0"
            ariaLabel="Margin Bottom (px or auto)"
            tone="margin"
            disabled={disabled}
            onCommit={(raw) => commitSide('marginBottom', 'mb', raw, true, true)}
          />
        </div>
      </div>

      {/* Quick Uniform Padding strip */}
      <div>
        <div className="mb-1 flex items-center justify-between text-[10px] font-medium text-zinc-500">
          <span>All Padding (px)</span>
          <span className="font-mono text-zinc-400">{values.padding || 'mixed'}</span>
        </div>
        <div className="grid grid-cols-6 gap-1">
          {UNIFORM_PADDING_PRESETS.map((preset) => (
            <button
              key={preset.util}
              type="button"
              disabled={disabled}
              onClick={() => onChange('padding', preset.util)}
              className={`h-6 rounded border text-[10px] font-medium transition-colors ${
                values.padding === preset.util
                  ? 'border-emerald-600 bg-emerald-600 text-white'
                  : 'border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50'
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      {/* Gap X / Gap Y */}
      {showGap && (
        <div className="grid grid-cols-2 gap-1.5 border-t border-zinc-100 pt-2">
          <div>
            <label className="mb-1 block text-[10px] font-medium text-zinc-500">Gap X (px)</label>
            <input
              type="text"
              disabled={disabled}
              defaultValue={parseSpacingLabel(values.columnGap, values.gap)}
              key={`cx-${values.columnGap || values.gap || '0'}`}
              onBlur={(e) => commitSide('columnGap', 'gap-x', e.target.value, false, false)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur();
              }}
              placeholder="16"
              className="h-7 w-full rounded-md border border-zinc-200 bg-white px-2 font-mono text-[11px] text-zinc-800 outline-none focus:border-emerald-600"
            />
          </div>
          <div>
            <label className="mb-1 block text-[10px] font-medium text-zinc-500">Gap Y (px)</label>
            <input
              type="text"
              disabled={disabled}
              defaultValue={parseSpacingLabel(values.rowGap, values.gap)}
              key={`ry-${values.rowGap || values.gap || '0'}`}
              onBlur={(e) => commitSide('rowGap', 'gap-y', e.target.value, false, false)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur();
              }}
              placeholder="16"
              className="h-7 w-full rounded-md border border-zinc-200 bg-white px-2 font-mono text-[11px] text-zinc-800 outline-none focus:border-emerald-600"
            />
          </div>
        </div>
      )}
    </div>
  );
}
