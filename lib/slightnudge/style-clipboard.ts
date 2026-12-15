import { appearanceValue } from './appearance-values';
import { googleFontsStylesheetUrlForUtility } from './typography-presets';
import { layoutUtility } from '../editor/geometry/layout-resize';

export interface StyleChangeItem {
  property: string;
  value: string;
}

const COLOR_RE = /^(bg|text|border|ring)-(?:(?:[a-z][a-z0-9-]*-\d{2,3}|white|black|transparent|current|inherit)(?:\/(?:\d+(?:\.\d+)?|\[[^\]]+\]))?|\[(?:color:|#|(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|light-dark|var)\()[^\]]*\](?:\/(?:\d+(?:\.\d+)?|\[[^\]]+\]))?)$/;
const FONT_SIZE_RE = /^text-(?:xs|sm|base|lg|xl|[2-9]xl|\[(?:\d+(?:\.\d+)?(?:px|rem|em)|length:[^\]]+)\])$/;
const FONT_WEIGHT_RE = /^font-(?:thin|extralight|light|normal|medium|semibold|bold|extrabold|black)$/;
const FONT_FAMILY_RE = /^font-(?:sans|serif|mono|\[(?!\d+\])(?=[a-zA-Z_'"])[a-zA-Z0-9_,'"\-.]+\])$/;
const LINE_HEIGHT_RE = /^leading-(?:none|tight|snug|normal|relaxed|loose|\[[^\]]+\])$/;
const TRACKING_RE = /^tracking-(?:tighter|tight|normal|wide|wider|widest|-?\d+(?:\.\d+)?(?:em|rem|px)|\[-?\d+(?:\.\d+)?(?:em|rem|px)\])$/;
const ALIGN_RE = /^text-(?:left|center|right|justify)$/;
const TEXT_TRANSFORM_RE = /^(?:uppercase|lowercase|capitalize|normal-case)$/;
const FONT_STYLE_RE = /^(?:italic|not-italic)$/;
const TEXT_DECO_RE = /^(?:underline|line-through|no-underline)$/;
const BORDER_STYLE_RE = /^border-(?:solid|dashed|dotted|double|none|hidden)$/;
const RADIUS_RE = /^rounded(?:-(?:none|sm|md|lg|xl|2xl|3xl|full|\[\d+(?:\.\d+)?(?:px|rem|%)\]))?$/;

const TYPOGRAPHY_PROPS = new Set([
  'fontFamily',
  'fontSize',
  'fontWeight',
  'fontStyle',
  'textDecoration',
  'alignment',
  'lineHeight',
  'letterSpacing',
  'textTransform',
  'textColor',
]);

function classifyVisualToken(token: string): StyleChangeItem | null {
  const clean = token.trim().replace(/^!|!$/g, '');
  if (!clean || clean.includes(':')) return null;

  if (clean === 'bg-none' || appearanceValue('backgroundImage', clean)) {
    return { property: 'backgroundImage', value: clean };
  }
  if (clean === 'shadow-none' || /^shadow-/.test(clean)) {
    if (appearanceValue('boxShadow', clean)) return { property: 'boxShadow', value: clean };
  }
  if (FONT_SIZE_RE.test(clean)) return { property: 'fontSize', value: clean };
  if (FONT_WEIGHT_RE.test(clean)) return { property: 'fontWeight', value: clean };
  if (FONT_FAMILY_RE.test(clean)) return { property: 'fontFamily', value: clean };
  if (LINE_HEIGHT_RE.test(clean)) return { property: 'lineHeight', value: clean };
  if (TRACKING_RE.test(clean) && /^tracking-/.test(clean)) return { property: 'letterSpacing', value: clean };
  if (ALIGN_RE.test(clean)) return { property: 'alignment', value: clean };
  if (TEXT_TRANSFORM_RE.test(clean)) return { property: 'textTransform', value: clean };
  if (FONT_STYLE_RE.test(clean)) return { property: 'fontStyle', value: clean };
  if (TEXT_DECO_RE.test(clean)) return { property: 'textDecoration', value: clean };
  if (BORDER_STYLE_RE.test(clean)) return { property: 'borderStyle', value: clean };

  const colorMatch = clean.match(COLOR_RE);
  if (colorMatch) {
    const pfx = colorMatch[1];
    if (pfx === 'bg') return { property: 'backgroundColor', value: clean };
    if (pfx === 'text') return { property: 'textColor', value: clean };
    if (pfx === 'border') return { property: 'borderColor', value: clean };
    if (pfx === 'ring') return { property: 'ringColor', value: clean };
  }

  if (RADIUS_RE.test(clean)) return { property: 'borderRadius', value: clean };
  for (const [prefix, prop] of [
    ['rounded-tl', 'roundedTl'],
    ['rounded-tr', 'roundedTr'],
    ['rounded-br', 'roundedBr'],
    ['rounded-bl', 'roundedBl'],
  ] as const) {
    if (clean === prefix || clean.startsWith(`${prefix}-`)) {
      if (appearanceValue(prop, clean)) return { property: prop, value: clean };
    }
  }

  if (/^border(?:-(?:0|2|4|8|\[\d+(?:\.\d+)?px\]))?$/.test(clean)) {
    return { property: 'borderWidth', value: clean };
  }
  for (const [prefix, prop] of [
    ['border-t', 'borderTopWidth'],
    ['border-r', 'borderRightWidth'],
    ['border-b', 'borderBottomWidth'],
    ['border-l', 'borderLeftWidth'],
  ] as const) {
    if ((clean === prefix || clean.startsWith(`${prefix}-`)) && appearanceValue(prop, clean)) {
      return { property: prop, value: clean };
    }
  }

  if (/^ring(?:-(?:0|1|2|4|8|inset|\[\d+(?:\.\d+)?px\]))?$/.test(clean) && appearanceValue('ringWidth', clean)) {
    return { property: 'ringWidth', value: clean };
  }
  if (/^opacity-/.test(clean) && appearanceValue('opacity', clean)) {
    return { property: 'opacity', value: clean };
  }
  if (/^blur(?:$|-)/.test(clean) && appearanceValue('blur', clean)) {
    return { property: 'blur', value: clean };
  }
  if (/^backdrop-blur(?:$|-)/.test(clean) && appearanceValue('backdropBlur', clean)) {
    return { property: 'backdropBlur', value: clean };
  }

  for (const prop of ['padding', 'paddingInline', 'paddingBlock', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft'] as const) {
    if (layoutUtility(prop, clean)) return { property: prop, value: clean };
  }

  return null;
}

/**
 * Extracts repeatable visual styles (fills, colors, typography, padding, borders,
 * corners, shadows, effects) from a Tailwind class list for Paste Styles.
 */
export function extractStyleChangesFromClasses(
  classes: string,
  options: { includeTypography?: boolean } = {}
): { changes: StyleChangeItem[]; fontUrl?: string } {
  const { includeTypography = true } = options;
  const byProp = new Map<string, string>();
  let fontUrl: string | undefined;

  for (const token of (classes || '').trim().split(/\s+/).filter(Boolean)) {
    const parsed = classifyVisualToken(token);
    if (!parsed) continue;
    if (!includeTypography && TYPOGRAPHY_PROPS.has(parsed.property)) continue;
    byProp.set(parsed.property, parsed.value);
    if (parsed.property === 'fontFamily') {
      const url = googleFontsStylesheetUrlForUtility(parsed.value);
      if (url) fontUrl = url;
    }
  }

  return {
    changes: [...byProp.entries()].map(([property, value]) => ({ property, value })),
    fontUrl,
  };
}
