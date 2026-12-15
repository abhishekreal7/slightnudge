import { scopedUtilities } from '../../slightnudge/appearance-values';
import { TAILWIND_SPACING_SCALE } from '../../slightnudge/nudge-calculator';
import { widthSteps } from '../../slightnudge/direct-manipulation';

export const sizePrefixes = {
  width: 'w', maxWidth: 'max-w', minWidth: 'min-w', height: 'h', minHeight: 'min-h', maxHeight: 'max-h', flexBasis: 'basis',
} as const;
export type SizeProperty = keyof typeof sizePrefixes;
export type SizeUnit = 'rem' | 'px' | '%' | 'vw' | 'vh';
export type ResizeEdge = 'e' | 'w' | 's' | 'se' | 'sw';
export type ResizePlans = Partial<Record<ResizeEdge, ResizePlan>>;
export type WidthResizeProperty = 'width' | 'maxWidth' | 'flexBasis';
export type HeightResizeProperty = 'height' | 'minHeight';
export type ResizeProbe = { width?: WidthResizeProperty; height?: HeightResizeProperty };
export interface MeasuredResize extends ResizeProbe {
  centered: boolean;
  anchorRight: boolean;
  aspectFromWidth: boolean;
  sharedLayout?: boolean;
}
export interface ResizePlan {
  property: SizeProperty;
  axis: 'width' | 'height';
  scope: string;
  centered: boolean;
  ratioLocked: boolean;
  authored: string;
  secondary?: ResizePlan;
}

export function isSizeUtility(property: string, token: string) {
  if (!Object.hasOwn(sizePrefixes, property)) return false;
  const prefix = sizePrefixes[property as SizeProperty] + '-';
  if (!token.startsWith(prefix)) return false;
  return /^(?:\[(?:\d+(?:\.\d+)?)(?:px|rem|em|%|vw|vh|dvh|svh|lvh|ch)\]|\d+(?:\.\d+)?|\d+\/[1-9]\d*|auto|full|fit|min|max|screen)$/.test(token.slice(prefix.length));
}

export function planResize(classes: string, tag: string, display: string, scope: string, parentDisplay = '', flexDirection = 'row', inherited: readonly string[] = [], direction = 'ltr', options: { measured?: MeasuredResize; textOnly?: boolean; aspectLocked?: boolean } = {}): ResizePlans {
  const plans: ResizePlans = {};
  const measured = options.measured;
  const media = /^(img|video|svg|canvas|picture)$/i.test(tag);
  if (['none', 'contents'].includes(display) || display.startsWith('table') || display === 'inline' && !media) return plans;
  const local = scopedUtilities(classes, scope);
  const base = scopedUtilities(classes, '');
  function owner(property: SizeProperty) {
    const prefix = sizePrefixes[property] + '-';
    for (const tokens of [local, ...inherited.map(name => scopedUtilities(classes, name)), base]) {
      const owned = tokens.find(t => t.startsWith(prefix));
      if (owned) return owned;
    }
    return '';
  }
  const centered = measured?.centered ?? [...base, ...local].some(t => t === 'mx-auto' || t === 'm-auto');
  const right = centered || [...base, ...local].includes('ml-auto');
  const anchorRight = measured?.anchorRight ?? (!centered && (right || direction === 'rtl' && ![...base, ...local].includes('mr-auto')));
  const text = options.textOnly ?? /^(h[1-6]|p|span|a|label|strong|em|b|i|small)$/i.test(tag);
  const basis = parentDisplay.includes('flex') && (!!owner('flexBasis') || !owner('width') && !owner('maxWidth'));
  const column = flexDirection.startsWith('column');
  const property = measured ? measured.width : basis && !column ? 'flexBasis' : owner('maxWidth') ? 'maxWidth' : 'width';
  const aspectFromWidth = media && (measured ? measured.aspectFromWidth : !owner('height') || owner('height') === 'h-auto');
  const aspectLocked = media && options.aspectLocked !== false;
  const vertical = measured ? measured.height : text || aspectFromWidth ? undefined
    : basis && column ? 'flexBasis' : owner('height') && owner('height') !== 'h-auto' ? 'height' : 'minHeight';
  const ratioFromWidth = aspectFromWidth && (aspectLocked || !vertical);
  if (property) {
    const horizontal: ResizePlan = { property, axis: 'width', scope, centered, ratioLocked: ratioFromWidth, authored: owner(property) };
    if (!anchorRight) plans.e = horizontal;
    if (centered || anchorRight) plans.w = horizontal;
    if (ratioFromWidth) {
      if (plans.e) plans.se = horizontal;
      if (plans.w) plans.sw = horizontal;
    }
  }
  if (vertical && !ratioFromWidth) {
    plans.s = { property: vertical, axis: 'height', scope, centered: false, ratioLocked: false, authored: owner(vertical) };
    if (vertical !== 'flexBasis') {
      if (plans.e) plans.se = { ...plans.e, ratioLocked: aspectLocked, secondary: plans.s };
      if (plans.w) plans.sw = { ...plans.w, ratioLocked: aspectLocked, secondary: plans.s };
    }
  }
  return plans;
}

export interface UnitBasis { rem: number; percent?: number; vw: number; vh: number; spacing?: number }
export function fromPixels(px: number, unit: SizeUnit, env: UnitBasis) {
  const basis = unit === 'px' ? 1 : unit === 'rem' ? env.rem : unit === '%' ? (env.percent ?? 0) / 100 : env[unit] / 100;
  return Number.isFinite(px) && Number.isFinite(basis) && basis > 0 ? Number((px / basis).toFixed(5)) : undefined;
}

export function resolveSize(plan: ResizePlan, px: number, env: UnitBasis, bypass = false, override?: SizeUnit) {
  const prefix = sizePrefixes[plan.property];
  const token = (value: string, css: string) => ({ value: prefix + '-' + value, css });
  if (!override && !bypass && plan.property === 'maxWidth') {
    const preset = widthSteps.find(([rem]) => Math.abs(rem * env.rem - px) <= 2);
    if (preset) return { value: preset[1], css: preset[0] + 'rem' };
  }
  const existing = plan.authored.match(/(px|rem|%|vw|vh)\]$/)?.[1] as SizeUnit | undefined;
  const unit = override ?? existing ?? (/\d\/\d/.test(plan.authored) ? '%' : plan.authored ? 'rem' : 'px');
  const value = fromPixels(px, unit, env);
  if (value === undefined) return;
  if (unit === '%' && !bypass) {
    for (const denominator of [1, 2, 3, 4]) {
      const numerator = Math.round(value * denominator / 100);
      if (numerator > 0 && numerator <= denominator && Math.abs(px - (env.percent ?? 0) * numerator / denominator) <= 0.5) {
        return token(numerator === denominator ? 'full' : numerator + '/' + denominator, (100 * numerator / denominator) + '%');
      }
    }
  }
  if (!bypass && !override && env.spacing && env.spacing > 0 && !existing && (unit === 'rem' || !plan.authored)) {
    const spacing = env.spacing;
    const step = plan.authored ? String(Math.round(px / spacing)) :
      TAILWIND_SPACING_SCALE.find(value => Math.abs(Number(value) * spacing - px) <= 0.5);
    if (step && Number(step) > 0 && Math.abs(Number(step) * spacing - px) <= 0.5) {
      return token(step, Number(step) * spacing + 'px');
    }
  }
  const css = value + unit;
  return token('[' + css + ']', css);
}

type Breakpoint = { name: string; minWidth: number; media: string };
export function resizeRangeScopes(scopes: readonly Breakpoint[]) {
  const sorted = [...scopes].sort((a, b) => a.minWidth - b.minWidth);
  return sorted.flatMap((next, i) => {
    const bound = next.media.match(/(?:min-width\s*:\s*|width\s*>=\s*)([\d.]+(?:px|rem|em))/i)?.[1];
    if (!bound) return [];
    const current = sorted[i - 1];
    return [{ base: current?.name ?? '', name: (current ? current.name + ':' : '') + 'max-' + next.name,
      media: (current ? current.media + ' and ' : '') + '(width < ' + bound + ')' }];
  });
}
