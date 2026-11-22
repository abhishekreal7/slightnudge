export interface ResolutionContext {
  width?: number;
  state?: string;
  theme?: 'light' | 'dark';
  breakpoints?: Record<string, number>;
}

export type Provenance =
  | 'base'
  | 'sm'
  | 'md'
  | 'lg'
  | 'xl'
  | '2xl'
  | 'dark'
  | 'hover'
  | 'focus'
  | 'focus-visible'
  | 'active'
  | string;

export interface EffectiveResolution {
  token: string;
  utility: string;
  provenance: Provenance;
  provenanceLabel: string;
  value: string;
  isCustom: boolean;
}

const DEFAULT_BREAKPOINTS: Record<string, number> = {
  sm: 640,
  md: 768,
  lg: 1024,
  xl: 1280,
  '2xl': 1536,
};

const STANDARD_PRESETS: Record<string, Set<string>> = {
  fontSize: new Set([
    'text-xs', 'text-sm', 'text-base', 'text-lg', 'text-xl',
    'text-2xl', 'text-3xl', 'text-4xl', 'text-5xl', 'text-6xl',
    'text-7xl', 'text-8xl', 'text-9xl',
  ]),
  fontWeight: new Set([
    'font-thin', 'font-extralight', 'font-light', 'font-normal',
    'font-medium', 'font-semibold', 'font-bold', 'font-extrabold', 'font-black',
  ]),
  fontFamily: new Set(['font-sans', 'font-serif', 'font-mono']),
  lineHeight: new Set([
    'leading-none', 'leading-tight', 'leading-snug',
    'leading-normal', 'leading-relaxed', 'leading-loose',
  ]),
  letterSpacing: new Set([
    'tracking-tighter', 'tracking-tight', 'tracking-normal',
    'tracking-wide', 'tracking-wider', 'tracking-widest',
  ]),
  textTransform: new Set(['uppercase', 'lowercase', 'capitalize', 'normal-case']),
  borderRadius: new Set([
    'rounded-none', 'rounded-sm', 'rounded', 'rounded-md',
    'rounded-lg', 'rounded-xl', 'rounded-2xl', 'rounded-3xl', 'rounded-full',
  ]),
  display: new Set(['block', 'inline-block', 'flex', 'inline-flex', 'grid', 'hidden']),
  width: new Set(['w-auto', 'w-full', 'w-fit', 'w-min', 'w-max', 'w-1/2', 'w-1/3', 'w-2/3', 'w-1/4', 'w-3/4']),
  maxWidth: new Set([
    'max-w-none', 'max-w-xs', 'max-w-sm', 'max-w-md', 'max-w-lg',
    'max-w-xl', 'max-w-2xl', 'max-w-3xl', 'max-w-4xl', 'max-w-5xl',
    'max-w-6xl', 'max-w-7xl', 'max-w-full', 'max-w-min', 'max-w-max', 'max-w-fit', 'max-w-prose',
  ]),
  height: new Set(['h-auto', 'h-full', 'h-fit', 'h-screen', 'h-min', 'h-max']),
  maxHeight: new Set(['max-h-none', 'max-h-full', 'max-h-screen', 'max-h-min', 'max-h-max', 'max-h-fit']),
};

const PROPERTY_PATTERNS: Record<string, RegExp> = {
  fontSize: /^text-(?:xs|sm|base|lg|xl|[2-9]xl|\[.+\])$/,
  fontWeight: /^font-(?:thin|extralight|light|normal|medium|semibold|bold|extrabold|black)$/,
  fontFamily: /^font-(?:sans|serif|mono)$/,
  lineHeight: /^leading-(?:none|tight|snug|normal|relaxed|loose|\[.+\])$/,
  letterSpacing: /^tracking-(?:tighter|tight|normal|wide|wider|widest|\[.+\])$/,
  textTransform: /^(?:uppercase|lowercase|capitalize|normal-case)$/,
  textColor: /^text-(?:(?:[a-z][a-z0-9-]*-\d{2,3}|white|black|transparent|current|inherit)(?:\/.+)?|\[.+\])$/,
  backgroundColor: /^bg-(?:(?:[a-z][a-z0-9-]*-\d{2,3}|white|black|transparent|current|inherit)(?:\/.+)?|\[.+\])$/,
  padding: /^p[trblxy]?-(?:\d+(?:\.\d+)?|\[.+\])$/,
  margin: /^m[trblxy]?-(?:\d+(?:\.\d+)?|\[.+\])$/,
  display: /^(?:block|inline-block|flex|inline-flex|grid|hidden)$/,
  width: /^w-(?:.+|\[.+\])$/,
  maxWidth: /^max-w-(?:.+|\[.+\])$/,
  minWidth: /^min-w-(?:.+|\[.+\])$/,
  height: /^h-(?:.+|\[.+\])$/,
  maxHeight: /^max-h-(?:.+|\[.+\])$/,
  minHeight: /^min-h-(?:.+|\[.+\])$/,
  borderRadius: /^rounded(?:-(?:none|sm|md|lg|xl|2xl|3xl|full|\[.+\]))?$/,
  borderWidth: /^border(?:-[0248]|\[.+\])?$/,
  borderColor: /^border-(?:(?:[a-z][a-z0-9-]*-\d{2,3}|white|black|transparent|current|inherit)(?:\/.+)?|\[.+\])$/,
  gap: /^gap-(?:\d+(?:\.\d+)?|\[.+\])$/,
  opacity: /^opacity-(?:\d+|\[.+\])$/,
  blur: /^blur(?:-(?:none|sm|md|lg|xl|2xl|3xl|\[.+\]))?$/,
};

function extractCleanValue(property: string, utility: string): string {
  if (utility.includes('[') && utility.endsWith(']')) {
    const inner = utility.slice(utility.indexOf('[') + 1, -1);
    return inner.replace(/^(?:color:|length:|deg:)/, '');
  }
  switch (property) {
    case 'fontSize':
      return utility.replace(/^text-/, '');
    case 'fontWeight':
      return utility.replace(/^font-/, '');
    case 'fontFamily':
      return utility.replace(/^font-/, '');
    case 'lineHeight':
      return utility.replace(/^leading-/, '');
    case 'letterSpacing':
      return utility.replace(/^tracking-/, '');
    case 'textColor':
      return utility.replace(/^text-/, '');
    case 'backgroundColor':
      return utility.replace(/^bg-/, '');
    case 'maxWidth':
      return utility.replace(/^max-w-/, '');
    case 'width':
      return utility.replace(/^w-/, '');
    case 'maxHeight':
      return utility.replace(/^max-h-/, '');
    case 'height':
      return utility.replace(/^h-/, '');
    case 'borderRadius':
      return utility === 'rounded' ? 'md' : utility.replace(/^rounded-/, '');
    default:
      return utility;
  }
}

export function resolveEffectiveValue(
  classes: string,
  property: string,
  context: ResolutionContext = {}
): EffectiveResolution | null {
  const pattern = PROPERTY_PATTERNS[property];
  if (!pattern) return null;

  const breakpoints = context.breakpoints || DEFAULT_BREAKPOINTS;
  const width = context.width ?? 1200;
  const state = context.state || 'default';
  const theme = context.theme || 'light';

  const tokens = classes.split(/\s+/).filter(Boolean);

  // Group matched tokens by provenance
  interface Candidate {
    token: string;
    utility: string;
    provenance: Provenance;
    rank: number; // Higher rank wins
  }

  const candidates: Candidate[] = [];

  for (const token of tokens) {
    const parts = token.split(':');
    const utility = parts[parts.length - 1];
    if (!pattern.test(utility)) continue;

    const variants = parts.slice(0, -1);

    if (variants.length === 0) {
      // Base token
      candidates.push({
        token,
        utility,
        provenance: 'base',
        rank: 0,
      });
      continue;
    }

    // Check interaction states
    if (variants.includes(state) && state !== 'default') {
      candidates.push({
        token,
        utility,
        provenance: state as Provenance,
        rank: 1000,
      });
      continue;
    }

    // Check theme
    if (theme === 'dark' && variants.includes('dark')) {
      candidates.push({
        token,
        utility,
        provenance: 'dark',
        rank: 500,
      });
      continue;
    }

    // Check breakpoints
    for (const [bpName, bpMin] of Object.entries(breakpoints)) {
      if (variants.includes(bpName) && width >= bpMin) {
        candidates.push({
          token,
          utility,
          provenance: bpName as Provenance,
          rank: bpMin, // Higher min-width wins
        });
      }
    }
  }

  if (candidates.length === 0) return null;

  // Sort by rank descending
  candidates.sort((a, b) => b.rank - a.rank);
  const best = candidates[0];

  const value = extractCleanValue(property, best.utility);
  const presets = STANDARD_PRESETS[property];
  const isCustom = presets ? !presets.has(best.utility) : best.utility.includes('[');

  return {
    token: best.token,
    utility: best.utility,
    provenance: best.provenance,
    provenanceLabel: best.provenance,
    value,
    isCustom,
  };
}
