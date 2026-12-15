export interface StyleChangeItem {
  property: string;
  value: string;
}

export interface SurfaceStylePreset {
  id: string;
  label: string;
  tag: string;
  description: string;
  changes: StyleChangeItem[];
}

export const TAILWIND_HUES = [
  'slate', 'gray', 'zinc', 'neutral', 'red', 'orange', 'amber', 'yellow',
  'lime', 'green', 'emerald', 'teal', 'cyan', 'sky', 'blue', 'indigo',
  'violet', 'purple', 'fuchsia', 'pink', 'rose',
] as const;

export const TAILWIND_SHADES = ['50', '100', '200', '300', '400', '500', '600', '700', '800', '900', '950'] as const;

export const CURATED_COLOR_SWATCHES: Array<{ name: string; hex: string; tokenSuffix: string }> = [
  { name: 'Transparent', hex: 'transparent', tokenSuffix: 'transparent' },
  { name: 'Pure White', hex: '#ffffff', tokenSuffix: 'white' },
  { name: 'Pure Black', hex: '#000000', tokenSuffix: 'black' },
  { name: 'Slate 50', hex: '#f8fafc', tokenSuffix: 'slate-50' },
  { name: 'Slate 200', hex: '#e2e8f0', tokenSuffix: 'slate-200' },
  { name: 'Slate 500', hex: '#64748b', tokenSuffix: 'slate-500' },
  { name: 'Slate 700', hex: '#334155', tokenSuffix: 'slate-700' },
  { name: 'Slate 900', hex: '#0f172a', tokenSuffix: 'slate-900' },
  { name: 'Slate 950', hex: '#020617', tokenSuffix: 'slate-950' },
  { name: 'Emerald 500', hex: '#10b981', tokenSuffix: 'emerald-500' },
  { name: 'Emerald 600', hex: '#059669', tokenSuffix: 'emerald-600' },
  { name: 'Blue 500', hex: '#3b82f6', tokenSuffix: 'blue-500' },
  { name: 'Blue 600', hex: '#2563eb', tokenSuffix: 'blue-600' },
  { name: 'Indigo 600', hex: '#4f46e5', tokenSuffix: 'indigo-600' },
  { name: 'Purple 600', hex: '#9333ea', tokenSuffix: 'purple-600' },
  { name: 'Rose 500', hex: '#f43f5e', tokenSuffix: 'rose-500' },
  { name: 'Amber 500', hex: '#f59e0b', tokenSuffix: 'amber-500' },
  { name: 'Cyan 500', hex: '#06b6d4', tokenSuffix: 'cyan-500' },
];

const HUE_GROUP = TAILWIND_HUES.join('|');
const SHADE_GROUP = TAILWIND_SHADES.join('|');

export function isValidColorUtility(prefix: 'bg' | 'text' | 'border' | 'ring', value: string): boolean {
  if (typeof value !== 'string' || !value.startsWith(`${prefix}-`) || value.length > 64) return false;
  const suffix = value.slice(prefix.length + 1);
  if (/^(?:transparent|current|inherit|white|black)(?:\/(?:100|[1-9]?\d))?$/.test(suffix)) return true;
  if (new RegExp(`^(?:${HUE_GROUP})-(?:${SHADE_GROUP})(?:\\/(?:100|[1-9]?\\d))?$`).test(suffix)) return true;
  if (/^\[#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})\](?:\/(?:100|[1-9]?\d))?$/i.test(suffix)) return true;
  return false;
}

export function normalizeColorHexInput(raw: string): string | null {
  const cleaned = raw.trim();
  if (/^#[0-9a-f]{3}$/i.test(cleaned)) {
    const [, a, b, c] = cleaned.match(/^#(.)(.)(.)$/)!;
    return `#${a}${a}${b}${b}${c}${c}`.toLowerCase();
  }
  if (/^#[0-9a-f]{6}$/i.test(cleaned) || /^#[0-9a-f]{8}$/i.test(cleaned)) {
    return cleaned.toLowerCase();
  }
  return null;
}

export function extractHexFromColorToken(token: string): string {
  const arb = token.match(/\[(#(?:[0-9a-f]{3,8}))\]/i);
  if (arb?.[1]) {
    const norm = normalizeColorHexInput(arb[1]);
    if (norm) return norm.slice(0, 7);
  }
  const preset = CURATED_COLOR_SWATCHES.find(s => token.endsWith(`-${s.tokenSuffix}`) || token.endsWith(`-${s.tokenSuffix}/`));
  if (preset && preset.hex !== 'transparent') return preset.hex;
  return '#0f172a';
}

export function isValidOpacityUtility(v: string): boolean {
  return /^opacity-(?:0|5|10|15|20|25|30|35|40|45|50|55|60|65|70|75|80|85|90|95|100|\[\d{1,3}%\]|\[0(?:\.\d+)?\]|\[1(?:\.0+)?\])$/.test(v);
}

export function isValidBlurUtility(v: string): boolean {
  return /^blur-(?:none|xs|sm|md|lg|xl|2xl|3xl|\[\d+(?:\.\d+)?px\])$/.test(v);
}

export function isValidBackdropBlurUtility(v: string): boolean {
  return /^backdrop-blur-(?:none|xs|sm|md|lg|xl|2xl|3xl|\[\d+(?:\.\d+)?px\])$/.test(v);
}

export function isValidBorderWidthUtility(v: string): boolean {
  return /^border(?:-(?:0|2|4|8|\[\d+(?:\.\d+)?px\]))?$/.test(v);
}

export function isValidSideBorderWidthUtility(side: 't' | 'r' | 'b' | 'l', v: string): boolean {
  return new RegExp(`^border-${side}(?:-(?:0|2|4|8|\\[\\d+(?:\\.\\d+)?px\\]))?$`).test(v);
}

export function isValidBorderStyleUtility(v: string): boolean {
  return /^border-(?:solid|dashed|dotted|double|none|hidden)$/.test(v);
}

export function isValidCornerRadiusUtility(corner: 'tl' | 'tr' | 'br' | 'bl', v: string): boolean {
  return new RegExp(`^rounded-${corner}(?:-(?:none|sm|md|lg|xl|2xl|3xl|full|\\[\\d+(?:\\.\\d+)?(?:px|rem|%)\\]))?$`).test(v);
}

export function isValidRingWidthUtility(v: string): boolean {
  return /^ring(?:-(?:0|1|2|4|8|inset|\[\d+(?:\.\d+)?px\]))?$/.test(v);
}

export function isValidPositionUtility(v: string): boolean {
  return /^(?:static|relative|sticky|absolute|fixed)$/.test(v);
}

export function isValidZIndexUtility(v: string): boolean {
  return /^z-(?:auto|0|10|20|30|40|50|\[-?\d{1,5}\])$/.test(v);
}

export function isValidOffsetUtility(side: 'inset' | 'top' | 'right' | 'bottom' | 'left', v: string): boolean {
  return new RegExp(`^-?${side}-(?:auto|full|1\\/2|1\\/3|2\\/3|1\\/4|3\\/4|px|\\d+(?:\\.5)?|\\[-?\\d+(?:\\.\\d+)?(?:px|rem|%)\\])$`).test(v);
}

export function isValidCursorUtility(v: string): boolean {
  return /^cursor-(?:auto|default|pointer|wait|text|move|help|not-allowed|none|progress|crosshair|grab|grabbing|zoom-in|zoom-out)$/.test(v);
}

export function isValidWhitespaceUtility(v: string): boolean {
  return /^whitespace-(?:normal|nowrap|pre|pre-line|pre-wrap|break-spaces)$/.test(v);
}

export function isValidOverflowWrapUtility(v: string): boolean {
  return /^(?:break-(?:normal|words|all|keep)|wrap-(?:normal|break-word|anywhere))$/.test(v);
}

export function isValidLineClampUtility(v: string): boolean {
  return /^line-clamp-(?:none|[1-6])$/.test(v);
}

export function isValidScaleUtility(v: string): boolean {
  return /^scale-(?:0|50|75|90|95|100|102|105|110|125|150|\[\d+(?:\.\d+)?\])$/.test(v);
}

export function isValidRotateUtility(v: string): boolean {
  return /^-?rotate-(?:0|1|2|3|6|12|45|90|180|\[\d+(?:\.\d+)?deg\])$/.test(v);
}

export function isValidTransitionUtility(property: string, v: string): boolean {
  if (property === 'transitionDuration') return /^duration-\[\d{1,5}ms\]$/.test(v);
  if (property === 'transitionDelay') return /^delay-\[\d{1,5}ms\]$/.test(v);
  if (property === 'transitionTimingFunction') return /^ease-\[cubic-bezier\([^;{}]+\)\]$/.test(v);
  return false;
}

export const SURFACE_STYLE_PRESETS: SurfaceStylePreset[] = [
  {
    id: 'apple-glass',
    label: 'Frosted Glass',
    tag: 'Glass',
    description: 'Frosted translucent surface + hairline border',
    changes: [
      { property: 'backgroundColor', value: 'bg-white/75' },
      { property: 'backdropBlur', value: 'backdrop-blur-xl' },
      { property: 'borderWidth', value: 'border' },
      { property: 'borderColor', value: 'border-white/40' },
      { property: 'borderRadius', value: 'rounded-2xl' },
      { property: 'boxShadow', value: 'shadow-[0px_12px_36px_-8px_#0f172a1f]' },
    ],
  },
  {
    id: 'notion-callout',
    label: 'Subtle Card',
    tag: 'Card',
    description: 'Warm neutral fill + subtle border',
    changes: [
      { property: 'backgroundColor', value: 'bg-[#f7f7f5]' },
      { property: 'borderWidth', value: 'border' },
      { property: 'borderColor', value: 'border-[#e6e5e1]' },
      { property: 'borderRadius', value: 'rounded-xl' },
      { property: 'boxShadow', value: 'shadow-none' },
    ],
  },
  {
    id: 'elevated-dark',
    label: 'Dark Card',
    tag: 'Dark',
    description: 'Deep charcoal + crisp rim light',
    changes: [
      { property: 'backgroundColor', value: 'bg-[#111318]' },
      { property: 'borderWidth', value: 'border' },
      { property: 'borderColor', value: 'border-slate-800' },
      { property: 'borderRadius', value: 'rounded-2xl' },
      { property: 'boxShadow', value: 'shadow-[0px_20px_48px_-12px_#00000066]' },
    ],
  },
  {
    id: 'pill-primary',
    label: 'Solid Pill',
    tag: 'Button',
    description: 'Rounded pill with drop shadow',
    changes: [
      { property: 'backgroundColor', value: 'bg-[#16845b]' },
      { property: 'borderWidth', value: 'border-0' },
      { property: 'borderRadius', value: 'rounded-full' },
      { property: 'boxShadow', value: 'shadow-[0px_8px_20px_-4px_#16845b4d]' },
    ],
  },
  {
    id: 'linear-card',
    label: 'Hairline Card',
    tag: 'Clean',
    description: 'White card + subtle border',
    changes: [
      { property: 'backgroundColor', value: 'bg-white' },
      { property: 'borderWidth', value: 'border' },
      { property: 'borderColor', value: 'border-slate-200/80' },
      { property: 'borderRadius', value: 'rounded-xl' },
      { property: 'boxShadow', value: 'shadow-[0px_2px_10px_0px_#0f172a0d]' },
    ],
  },
  {
    id: 'outline-badge',
    label: 'Glass Badge',
    tag: 'Pill',
    description: 'Subtle translucent pill + border',
    changes: [
      { property: 'backgroundColor', value: 'bg-slate-900/5' },
      { property: 'borderWidth', value: 'border' },
      { property: 'borderColor', value: 'border-slate-900/15' },
      { property: 'borderRadius', value: 'rounded-full' },
      { property: 'boxShadow', value: 'shadow-none' },
    ],
  },
];

export const HOVER_MOTION_PRESETS: Array<{ id: string; label: string; description: string; changes: StyleChangeItem[] }> = [
  {
    id: 'lift',
    label: 'Hover Lift',
    description: 'Elevate smoothly + soft shadow on hover',
    changes: [
      { property: 'marginTop', value: '-mt-[2px]' },
      { property: 'boxShadow', value: 'shadow-[0px_14px_32px_-8px_#0f172a26]' },
    ],
  },
  {
    id: 'scale-up',
    label: 'Hover Pop',
    description: 'Subtle 1.03x zoom on hover',
    changes: [
      { property: 'scale', value: 'scale-[1.03]' },
    ],
  },
  {
    id: 'fade-dim',
    label: 'Hover Dim',
    description: '85% opacity feedback',
    changes: [
      { property: 'opacity', value: 'opacity-85' },
    ],
  },
  {
    id: 'focus-ring',
    label: 'Glow Ring',
    description: 'Crisp emerald ring outline',
    changes: [
      { property: 'ringWidth', value: 'ring-2' },
      { property: 'ringColor', value: 'ring-[#16845b]/60' },
    ],
  },
];

const COLOR_CORE_REGEX =
  '(?:(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-(?:50|100|200|300|400|500|600|700|800|900|950)(?:\\/\\d{1,3})?|white(?:\\/\\d{1,3})?|black(?:\\/\\d{1,3})?|transparent|current|inherit|\\[(?:#|rgb|hsl|oklch|color:|var\\()[^\\]]+\\](?:\\/\\d{1,3})?)';

const TOKEN_MATCHERS: Record<string, (token: string) => boolean> = {
  padding: (t) => /^p-(?:\d+(?:\.\d+)?|px|\[[^\]]+\])$/.test(t),
  paddingTop: (t) => /^pt-(?:\d+(?:\.\d+)?|px|\[[^\]]+\])$/.test(t),
  paddingRight: (t) => /^pr-(?:\d+(?:\.\d+)?|px|\[[^\]]+\])$/.test(t),
  paddingBottom: (t) => /^pb-(?:\d+(?:\.\d+)?|px|\[[^\]]+\])$/.test(t),
  paddingLeft: (t) => /^pl-(?:\d+(?:\.\d+)?|px|\[[^\]]+\])$/.test(t),
  margin: (t) => /^-?m-(?:\d+(?:\.\d+)?|px|auto|\[[^\]]+\])$/.test(t),
  marginTop: (t) => /^-?mt-(?:\d+(?:\.\d+)?|px|auto|\[[^\]]+\])$/.test(t),
  marginRight: (t) => /^-?mr-(?:\d+(?:\.\d+)?|px|auto|\[[^\]]+\])$/.test(t),
  marginBottom: (t) => /^-?mb-(?:\d+(?:\.\d+)?|px|auto|\[[^\]]+\])$/.test(t),
  marginLeft: (t) => /^-?ml-(?:\d+(?:\.\d+)?|px|auto|\[[^\]]+\])$/.test(t),
  gap: (t) => /^gap-(?:\d+(?:\.\d+)?|px|\[[^\]]+\])$/.test(t),
  columnGap: (t) => /^gap-x-(?:\d+(?:\.\d+)?|px|\[[^\]]+\])$/.test(t),
  rowGap: (t) => /^gap-y-(?:\d+(?:\.\d+)?|px|\[[^\]]+\])$/.test(t),
  width: (t) => /^w-(?:auto|full|screen|svw|dvw|lvw|min|max|fit|px|\d+(?:\.\d+)?|1\/2|1\/3|2\/3|1\/4|3\/4|\[[^\]]+\])$/.test(t),
  height: (t) => /^h-(?:auto|full|screen|svh|dvh|lvh|min|max|fit|px|\d+(?:\.\d+)?|\[[^\]]+\])$/.test(t),
  minWidth: (t) => /^min-w-(?:0|full|min|max|fit|px|\d+(?:\.\d+)?|\[[^\]]+\])$/.test(t),
  maxWidth: (t) => /^max-w-(?:none|xs|sm|md|lg|xl|[2-7]xl|full|min|max|fit|prose|screen-(?:sm|md|lg|xl|2xl)|\[[^\]]+\])$/.test(t),
  minHeight: (t) => /^min-h-(?:0|full|screen|svh|dvh|lvh|min|max|fit|px|\d+(?:\.\d+)?|\[[^\]]+\])$/.test(t),
  maxHeight: (t) => /^max-h-(?:none|full|screen|svh|dvh|lvh|min|max|fit|px|\d+(?:\.\d+)?|\[[^\]]+\])$/.test(t),
  display: (t) => /^(?:block|inline-block|inline|flex|inline-flex|grid|inline-grid|hidden)$/.test(t),
  flexDirection: (t) => /^flex-(?:row|col|row-reverse|col-reverse)$/.test(t),
  flexWrap: (t) => /^flex-(?:wrap|nowrap|wrap-reverse)$/.test(t),
  justifyContent: (t) => /^justify-(?:start|end|center|between|around|evenly)$/.test(t),
  alignItems: (t) => /^items-(?:start|end|center|baseline|stretch)$/.test(t),
  alignSelf: (t) => /^self-(?:auto|start|center|end|stretch)$/.test(t),
  flexGrow: (t) => /^grow(?:-0)?$/.test(t),
  flexShrink: (t) => /^shrink(?:-0)?$/.test(t),
  gridTemplateColumns: (t) => /^grid-cols-(?:none|subgrid|\d+|\[[^\]]+\])$/.test(t),
  gridTemplateRows: (t) => /^grid-rows-(?:none|subgrid|\d+|\[[^\]]+\])$/.test(t),
  aspectRatio: (t) => /^aspect-(?:auto|square|video|\[[^\]]+\])$/.test(t),
  overflow: (t) => /^overflow-(?:visible|hidden|clip|scroll|auto)$/.test(t),
  fontSize: (t) => /^text-(?:xs|sm|base|lg|xl|[2-9]xl|\[\d+(?:\.\d+)?(?:px|rem|em)\]|\[length:[^\]]+\])$/.test(t),
  fontWeight: (t) => /^font-(?:thin|extralight|light|normal|medium|semibold|bold|extrabold|black|\[\d+\])$/.test(t),
  fontFamily: (t) => /^font-(?:sans|serif|mono|\[[^\]]+\])$/.test(t),
  alignment: (t) => /^text-(?:left|center|right|justify)$/.test(t),
  letterSpacing: (t) => /^tracking-(?:tighter|tight|normal|wide|wider|widest|\[[^\]]+\])$/.test(t),
  lineHeight: (t) => /^leading-(?:none|tight|snug|normal|relaxed|loose|\d+|\[[^\]]+\])$/.test(t),
  textTransform: (t) => /^(?:uppercase|lowercase|capitalize|normal-case)$/.test(t),
  fontStyle: (t) => /^(?:italic|not-italic)$/.test(t),
  textDecoration: (t) => /^(?:underline|no-underline|line-through|overline)$/.test(t),
  whitespace: (t) => /^whitespace-(?:normal|nowrap|pre|pre-line|pre-wrap|break-spaces)$/.test(t),
  overflowWrap: (t) => isValidOverflowWrapUtility(t),
  lineClamp: (t) => /^line-clamp-(?:none|\d+)$/.test(t),
  textColor: (t) => new RegExp(`^text-${COLOR_CORE_REGEX}$`, 'i').test(t),
  backgroundColor: (t) => new RegExp(`^bg-${COLOR_CORE_REGEX}$`, 'i').test(t),
  backgroundImage: (t) => /^bg-(?:none|linear-to-[a-z]+|radial|conic|gradient-to-[a-z]+|\[(?:linear|radial|conic)-gradient\([^\]]+\)\])$/.test(t),
  boxShadow: (t) => /^shadow(?:-(?:none|2xs|xs|sm|md|lg|xl|2xl|inner|\[[^\]]+\]))?$/.test(t),
  opacity: (t) => isValidOpacityUtility(t),
  blur: (t) => isValidBlurUtility(t),
  backdropBlur: (t) => isValidBackdropBlurUtility(t),
  borderRadius: (t) => /^rounded(?:-none|-sm|-md|-lg|-xl|-2xl|-3xl|-full|-\[[^\]]+\])?$/.test(t),
  roundedTl: (t) => isValidCornerRadiusUtility('tl', t),
  roundedTr: (t) => isValidCornerRadiusUtility('tr', t),
  roundedBr: (t) => isValidCornerRadiusUtility('br', t),
  roundedBl: (t) => isValidCornerRadiusUtility('bl', t),
  borderWidth: (t) => isValidBorderWidthUtility(t),
  borderTopWidth: (t) => isValidSideBorderWidthUtility('t', t),
  borderRightWidth: (t) => isValidSideBorderWidthUtility('r', t),
  borderBottomWidth: (t) => isValidSideBorderWidthUtility('b', t),
  borderLeftWidth: (t) => isValidSideBorderWidthUtility('l', t),
  borderStyle: (t) => isValidBorderStyleUtility(t),
  borderColor: (t) => new RegExp(`^border-${COLOR_CORE_REGEX}$`, 'i').test(t),
  ringWidth: (t) => isValidRingWidthUtility(t),
  ringColor: (t) => new RegExp(`^ring-${COLOR_CORE_REGEX}$`, 'i').test(t),
  position: (t) => isValidPositionUtility(t),
  zIndex: (t) => isValidZIndexUtility(t),
  top: (t) => isValidOffsetUtility('top', t),
  right: (t) => isValidOffsetUtility('right', t),
  bottom: (t) => isValidOffsetUtility('bottom', t),
  left: (t) => isValidOffsetUtility('left', t),
  inset: (t) => isValidOffsetUtility('inset', t),
  cursor: (t) => isValidCursorUtility(t),
  scale: (t) => isValidScaleUtility(t),
  rotate: (t) => isValidRotateUtility(t),
  transitionProperty: (t) => isValidTransitionUtility('transitionProperty', t),
  transitionDuration: (t) => isValidTransitionUtility('transitionDuration', t),
  transitionDelay: (t) => isValidTransitionUtility('transitionDelay', t),
  transitionTimingFunction: (t) => isValidTransitionUtility('transitionTimingFunction', t),
};

export function matchPropertyToken(property: string, token: string): boolean {
  const key = property === 'textAlign' ? 'alignment' : property;
  const matcher = TOKEN_MATCHERS[key];
  return matcher ? matcher(token) : false;
}

