export const SOURCE_CANVAS_PROTOCOL = 23;
export const SOURCE_CANVAS_BRIDGE_REVISION = 98;

export const TEXT_LEAF_TAGS = [
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'span', 'label',
  'strong', 'em', 'b', 'i', 'small', 'blockquote', 'code', 'figcaption', 'dt', 'dd',
] as const;

export interface CanvasTextRange {
  start: number;
  end: number;
  text: string;
  spanClassName?: string | null;
}

export interface CanvasTextEdit {
  before: string[];
  after: string[];
}

export type DirectLayoutGesture = (documentId: string, command: Record<string, unknown>) => boolean;

export const INLINE_LAYOUT_PROPERTIES = {
  width: 'width', maxWidth: 'max-width', flexBasis: 'flex-basis',
  height: 'height', minHeight: 'min-height', marginInline: 'margin-inline',
  alignSelf: 'align-self', translate: 'translate',
} as const;

export const INLINE_DRAFT_PROPERTIES = {
  ...INLINE_LAYOUT_PROPERTIES,
  fontFamily: 'font-family', fontSize: 'font-size', fontStyle: 'font-style', fontWeight: 'font-weight',
  lineHeight: 'line-height', letterSpacing: 'letter-spacing', textAlign: 'text-align', color: 'color',
  textDecoration: 'text-decoration', textTransform: 'text-transform', overflowWrap: 'overflow-wrap',
} as const;

export type CanvasInlineLayout = Partial<Record<(typeof INLINE_DRAFT_PROPERTIES)[keyof typeof INLINE_DRAFT_PROPERTIES], { before: string; after: string }>>;

export interface CanvasTextSegment {
  text: string;
  /** Non-null indicates an inline <span> with these utility classes. */
  className: string | null;
  /** An authored <br> has no text offset and stays in place when wording changes. */
  lineBreak?: true;
}

export const INLINE_SPAN_STYLE_PROPERTIES = new Set([
  'fontSize',
  'fontWeight',
  'fontFamily',
  'fontStyle',
  'textDecoration',
  'textColor',
  'backgroundColor',
  'borderRadius',
  'letterSpacing',
  'lineHeight',
  'textTransform',
  'opacity',
  'paddingInline',
  'paddingBlock',
] as const);

// AOS owns these exact state tokens. Do not generalize this exception to an
// arbitrary extra class: unknown class changes must still fail source checks.
export function sourceClassesMatch(actual: string | null, expected: string | null) {
  const clean = (value: string | null) => (value || '').split(/\s+/).filter(c => c && c !== 'aos-init' && c !== 'aos-animate').join(' ');
  return clean(actual) === clean(expected);
}

export function withRuntimeClasses(authored: string, current: string | null) {
  const classes = authored.split(/\s+/).filter(c => c && c !== 'aos-init' && c !== 'aos-animate');
  const runtime = (current || '').split(/\s+/).filter(c => c === 'aos-init' || c === 'aos-animate');
  return [...classes, ...new Set(runtime)].join(' ');
}
export function resolveResponsiveScopes(scopes: { name: string; media: string; minWidth: number }[], initialFontSize: number) {
  return scopes.map(scope => {
    const value = scope.media.match(/(?:min-width\s*:\s*|width\s*>=\s*)(\d+(?:\.\d+)?)(rem|em|px)/i);
    return { ...scope, minWidth: value ? Number(value[1]) * (value[2].toLowerCase() === 'px' ? 1 : initialFontSize) : scope.minWidth };
  }).filter(scope => scope.minWidth > 0 && scope.minWidth <= 3840).sort((a, b) => a.minWidth - b.minWidth || a.name.localeCompare(b.name));
}
export interface CanvasLocator { path: string; line: number; column: number; elementId?: string; instance?: string; revision?: string; itemIndex?: number }
export interface CanvasItemText { prefix: string; suffix: string; before: string[]; after: string[]; labelLocations?: [CanvasLocator, CanvasLocator]; decorated?: true }
export interface CanvasRenderPatch { icon?: { before: import('./icon-shape-values').IconShape; after: import('./icon-shape-values').IconShape; beforeClassName: string; afterClassName: string }; nextImage?: boolean; before: CanvasLocator; after: CanvasLocator; className?: string; classArgument?: boolean; text?: string; textSegments?: CanvasTextSegment[]; beforeTextSegments?: CanvasTextSegment[]; preserveTextSpans?: boolean; itemText?: CanvasItemText; attributes?: Record<string, string | null>; beforeAttributes?: Record<string, string | null>; inlineLayout?: CanvasInlineLayout; beforeClassName?: string; beforeText?: string; css?: string; sliderThumb?: string[]; computed?: Record<string, string>; viewportWidth?: number; order?: CanvasLocator[]; orderAfter?: CanvasLocator[]; beforeOrder?: CanvasLocator[] }
export interface SerializedTransformFrame {
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
  scrollLeft: number;
  scrollTop: number;
  translate?: string;
  rotate?: string;
  scale?: string;
  transform?: string;
  transformOriginX?: number;
  transformOriginY?: number;
}

export interface CanvasLayer {
  key: string; parentKey?: string; name: string; tagName: string; instances?: number;
  hasInspectableButtonPart?: boolean;
  textColorEditable?: boolean;
  sourceSizeEditable?: boolean;
  sourceNative?: boolean;
  sourceMappedLink?: boolean;
  directChildCount?: number;
  itemIndex?: number; itemVariant?: number; itemLabel?: boolean;
  path: string; line: number; column: number; elementId?: string; instance?: string; revision?: string;
  className: string; textContent: string; attributes?: Record<string, string | null>; computed: Record<string, string>;
  rect: { top: number; left: number; width: number; height: number };
  transformChain?: SerializedTransformFrame[];
}
