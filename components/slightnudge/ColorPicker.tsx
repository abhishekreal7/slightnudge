'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  CURATED_COLOR_SWATCHES,
  extractHexFromColorToken,
  isValidColorUtility,
  normalizeColorHexInput,
} from '@/lib/slightnudge/surface-presets';

export interface ColorPickerProps {
  label: string;
  prefix: 'bg' | 'text' | 'border' | 'ring';
  value?: string;
  onChange: (utility: string) => void;
  disabled?: boolean;
  compact?: boolean;
}

const COMPACT_SWATCHES = CURATED_COLOR_SWATCHES.filter((s) =>
  ['transparent', 'white', 'slate-900', 'slate-500', 'slate-200', 'emerald-600', 'blue-600', 'rose-500', 'amber-500'].includes(s.tokenSuffix),
);

function parseColorTokenState(prefix: ColorPickerProps['prefix'], value?: string) {
  const token = (value || '').trim();
  if (!token || token === `${prefix}-transparent`) {
    const isTransparent = token === `${prefix}-transparent` || (!token && prefix === 'bg');
    return { hex: '#18181b', alpha: isTransparent ? 0 : 100, isTransparent };
  }
  const alphaMatch = token.match(/\/(\d{1,3})$/);
  const alpha = alphaMatch ? Math.min(100, Math.max(0, Number(alphaMatch[1]))) : 100;
  const hex = extractHexFromColorToken(token);
  return { hex, alpha, isTransparent: false };
}

function formatColorUtility(prefix: ColorPickerProps['prefix'], hex: string, alpha: number): string {
  if (alpha <= 0) return `${prefix}-transparent`;
  const cleanHex = hex.toLowerCase();
  return alpha < 100 ? `${prefix}-[${cleanHex}]/${alpha}` : `${prefix}-[${cleanHex}]`;
}

export function ColorPicker({
  label,
  prefix,
  value,
  onChange,
  disabled = false,
  compact = false,
}: ColorPickerProps) {
  const parsed = parseColorTokenState(prefix, value);
  const [hexDraft, setHexDraft] = useState(parsed.isTransparent ? 'transparent' : parsed.hex);
  const [alphaDraft, setAlphaDraft] = useState(parsed.alpha);
  const colorTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => { if (colorTimerRef.current) clearTimeout(colorTimerRef.current); }, []);

  useEffect(() => {
    const next = parseColorTokenState(prefix, value);
    setHexDraft(next.isTransparent ? 'transparent' : next.hex);
    setAlphaDraft(next.alpha);
  }, [prefix, value]);

  const commitHexAndAlpha = (rawHex: string, nextAlpha: number) => {
    if (disabled) return;
    if (rawHex.trim().toLowerCase() === 'transparent' || nextAlpha <= 0) {
      if (!parsed.isTransparent) onChange(`${prefix}-transparent`);
      return;
    }
    const normalized = normalizeColorHexInput(rawHex);
    if (!normalized) return;
    const baseHex = normalized.slice(0, 7);
    const clampedAlpha = Math.min(100, Math.max(0, Math.round(nextAlpha)));
    const util = formatColorUtility(prefix, baseHex, clampedAlpha);
    if (isValidColorUtility(prefix, util)) {
      onChange(util);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-medium text-zinc-600">{label}</span>
        {value && value !== `${prefix}-transparent` && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              setHexDraft('transparent');
              setAlphaDraft(0);
              onChange(`${prefix}-transparent`);
            }}
            className="text-[10px] text-zinc-400 hover:text-zinc-700 transition-colors cursor-pointer disabled:opacity-40"
          >
            Clear
          </button>
        )}
      </div>

      {/* Unified Fill Control: Color Well + Hex + Alpha % */}
      <div className="flex h-[30px] items-center rounded-[7px] border border-zinc-200/90 bg-white px-1.5 transition-colors focus-within:border-zinc-400">
        <label
          className={`relative h-[18px] w-[18px] shrink-0 overflow-hidden rounded-[4px] border border-black/10 ${disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}`}
          title="Choose custom color"
        >
          <span
            className="block h-full w-full"
            style={
              parsed.isTransparent
                ? {
                    backgroundImage:
                      'linear-gradient(45deg, #e4e4e7 25%, transparent 25%), linear-gradient(-45deg, #e4e4e7 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e4e4e7 75%), linear-gradient(-45deg, transparent 75%, #e4e4e7 75%)',
                    backgroundSize: '6px 6px',
                    backgroundPosition: '0 0, 0 3px, 3px -3px, -3px 0px',
                  }
                : { backgroundColor: parsed.hex, opacity: alphaDraft / 100 }
            }
          />
          <input
            type="color"
            disabled={disabled}
            value={parsed.hex}
            onChange={(e) => {
              const nextHex = e.target.value;
              const nextAlpha = alphaDraft <= 0 ? 100 : alphaDraft;
              setHexDraft(nextHex);
              setAlphaDraft(nextAlpha);
              if (colorTimerRef.current) clearTimeout(colorTimerRef.current);
              colorTimerRef.current = setTimeout(() => commitHexAndAlpha(nextHex, nextAlpha), 150);
            }}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </label>

        <input
          type="text"
          disabled={disabled}
          value={hexDraft}
          onChange={(e) => setHexDraft(e.target.value)}
          onBlur={() => {
            commitHexAndAlpha(hexDraft, parsed.isTransparent && alphaDraft === 0 ? 100 : alphaDraft);
            setHexDraft(parsed.isTransparent ? 'transparent' : parsed.hex);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.currentTarget.blur();
            }
          }}
          placeholder="#18181b"
          aria-label={`${label} Hex`}
          style={{ outline: 'none' }}
          className="min-w-0 flex-1 bg-transparent px-2 font-mono text-[11px] text-zinc-800 placeholder:text-zinc-400 disabled:opacity-50"
        />

        <span className="h-3.5 w-px bg-zinc-200/80 shrink-0" aria-hidden="true" />

        <div className="flex w-11 items-center justify-end pr-0.5 font-mono text-[10.5px] text-zinc-500">
          <input
            type="number"
            min={0}
            max={100}
            disabled={disabled}
            aria-label={`${label} Opacity`}
            value={alphaDraft}
            onChange={(e) => setAlphaDraft(Math.min(100, Math.max(0, Number(e.target.value) || 0)))}
            onBlur={() => commitHexAndAlpha(parsed.isTransparent ? '#18181b' : parsed.hex, alphaDraft)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
            }}
            style={{ outline: 'none' }}
            className="w-7 bg-transparent text-right text-zinc-700 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
          />
          <span className="ml-0.5 text-[9.5px] text-zinc-400">%</span>
        </div>
      </div>

      {/* Slim Alpha Track when expanded */}
      {!compact && (
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          disabled={disabled}
          aria-label={`${label} alpha slider`}
          value={alphaDraft}
          onChange={(e) => setAlphaDraft(Number(e.target.value))}
          onMouseUp={() => commitHexAndAlpha(parsed.isTransparent ? '#18181b' : parsed.hex, alphaDraft)}
          onTouchEnd={() => commitHexAndAlpha(parsed.isTransparent ? '#18181b' : parsed.hex, alphaDraft)}
          onKeyUp={() => commitHexAndAlpha(parsed.isTransparent ? '#18181b' : parsed.hex, alphaDraft)}
          className="block h-1 w-full cursor-pointer accent-zinc-900"
        />
      )}

      {/* Minimal 9-Dot Swatch Row */}
      <div className="flex items-center justify-between gap-1">
        {COMPACT_SWATCHES.map((swatch) => {
          const isTransparent = swatch.hex === 'transparent';
          const targetUtil = isTransparent
            ? `${prefix}-transparent`
            : `${prefix}-[${swatch.hex.toLowerCase()}]`;
          const active =
            value === targetUtil ||
            value === `${prefix}-${swatch.tokenSuffix}` ||
            (!isTransparent && parsed.hex.toLowerCase() === swatch.hex.toLowerCase() && !parsed.isTransparent);
          return (
            <button
              key={`${prefix}-${swatch.name}`}
              type="button"
              disabled={disabled}
              title={swatch.name}
              onClick={() => {
                if (isTransparent) {
                  setHexDraft('transparent');
                  setAlphaDraft(0);
                  onChange(`${prefix}-transparent`);
                } else {
                  setHexDraft(swatch.hex);
                  setAlphaDraft(100);
                  onChange(`${prefix}-[${swatch.hex.toLowerCase()}]`);
                }
              }}
              className={`h-[18px] w-[18px] shrink-0 rounded-full border transition-transform hover:scale-110 disabled:opacity-40 cursor-pointer ${
                active ? 'border-zinc-900 ring-1 ring-zinc-900 ring-offset-1' : 'border-black/10'
              }`}
              style={
                isTransparent
                  ? {
                      backgroundImage:
                        'linear-gradient(45deg, #e4e4e7 25%, transparent 25%), linear-gradient(-45deg, #e4e4e7 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e4e4e7 75%), linear-gradient(-45deg, transparent 75%, #e4e4e7 75%)',
                      backgroundSize: '6px 6px',
                      backgroundPosition: '0 0, 0 3px, 3px -3px, -3px 0px',
                    }
                  : { backgroundColor: swatch.hex }
              }
            />
          );
        })}
      </div>
    </div>
  );
}
