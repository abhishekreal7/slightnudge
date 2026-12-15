const thumbUtility = /^\[&(::-(?:webkit-slider-thumb|moz-range-thumb))\]:(.+)$/;
const thumbPseudo = /::-(?:webkit-slider-thumb|moz-range-thumb)/;
const colorPrefix = '!?(?:bg|background)-';
const sizePrefix = '!?(?:size|w|h|min-w|max-w|min-h|max-h)-';

type ThumbField = 'color' | 'size';
type ThumbStyle = { tokens: string[]; value?: string };
export type SliderThumbValues = Partial<Record<ThumbField, string>>;

export const minThumbSize = 8;
export const maxThumbSize = 64;

export function sliderThumbStyles(className: string): Partial<Record<ThumbField, ThumbStyle>> {
  const classes = className.split(/\s+/);
  const variants = new Map<string, string[]>();
  for (const token of classes) {
    const match = thumbUtility.exec(token);
    if (match) variants.set(match[1], [...(variants.get(match[1]) || []), token]);
  }
  if (!variants.size) return {};

  const styles: Partial<Record<ThumbField, ThumbStyle>> = {};
  for (const field of ['color', 'size'] as const) {
    const prefix = field === 'color' ? colorPrefix : sizePrefix;
    const baseFamily = new RegExp('^' + prefix);
    const scopedFamily = new RegExp(':' + prefix);
    // A variant of the same field needs its own editing scope.
    if (classes.some(token => thumbPseudo.test(token) && scopedFamily.test(token)
      && !baseFamily.test(thumbUtility.exec(token)?.[2] ?? ''))) continue;
    const tokens = [...variants.values()].flatMap(group => {
      const utility = (token: string) => thumbUtility.exec(token)![2];
      const matches = group.filter(token => baseFamily.test(utility(token)));
      if (field === 'color') {
        return matches.length === 1 && /^bg-(?:\[#[0-9a-f]{6}\]|black|white|transparent|[a-z][a-z-]*-\d+)$/i.test(utility(matches[0])) ? matches : [];
      }
      if (matches.some(token => !/^(?:size|w|h)-(?:\d+(?:\.\d+)?|\[\d+(?:\.\d+)?(?:px|rem)\])$/.test(utility(token)))) return [];
      if (matches.length === 1 && utility(matches[0]).startsWith('size-')) return matches;
      return matches.length === 2 && matches.some(token => utility(token).startsWith('w-')) && matches.some(token => utility(token).startsWith('h-')) ? matches : [];
    });
    if ([...variants.values()].some(group => !tokens.some(token => group.includes(token)))) continue;
    const values = tokens.map(token => field === 'color'
      ? token.match(/\[(#[0-9a-f]{6})\]$/i)?.[1].toLowerCase() : token.match(/\[(\d+)px\]$/)?.[1]);
    styles[field] = { tokens, value: values.every(value => value === values[0]) ? values[0] : undefined };
  }
  return styles;
}

export function planSliderThumb(className: string, values: SliderThumbValues) {
  const styles = sliderThumbStyles(className);
  const replacements = new Map<string, string>();
  for (const field of ['color', 'size'] as const) {
    const value = values[field];
    if (value === undefined) continue;
    const supported = styles[field];
    if (!supported) throw new Error(`The slider thumb's ${field} does not have one editable value in each browser style.`);
    if (field === 'color' && !/^#[0-9a-f]{6}$/i.test(value)) throw new Error('Enter a six-digit hex color for the slider thumb.');
    if (field === 'size' && (!/^\d{1,2}$/.test(value) || Number(value) < minThumbSize || Number(value) > maxThumbSize)) {
      throw new Error(`Enter a thumb size from ${minThumbSize} to ${maxThumbSize} pixels.`);
    }
    for (const token of supported.tokens) {
      const separator = token.lastIndexOf(']:') + 2;
      const family = token.slice(separator).split('-')[0];
      const next = token.slice(0, separator) + (field === 'color' ? `bg-[${value.toLowerCase()}]` : `${family}-[${Number(value)}px]`);
      if (token !== next) replacements.set(token, next);
    }
  }
  return replacements;
}

/** Recover the exact generated utilities when rebuilding a source draft. */
export function changedSliderThumbUtilities(before: string, after: string) {
  const current = sliderThumbStyles(after);
  const previous = sliderThumbStyles(before);
  return (['color', 'size'] as const).flatMap(field => {
    const prior = previous[field];
    const next = current[field];
    if (!prior || !next?.value || !next.tokens.some(token => !prior.tokens.includes(token))) return [];
    return next.tokens;
  });
}

export function sliderThumbRule(token: string) {
  const match = token.match(/^\[&(::-(?:webkit-slider-thumb|moz-range-thumb))\]:(bg|size|w|h)-\[(#[0-9a-f]{6}|\d{1,2}px)\]$/i);
  if (!match) return;
  const [, pseudo, family, value] = match;
  if ((family === 'bg') !== value.startsWith('#')) return;
  const properties = family === 'bg' ? ['background-color'] : family === 'size' ? ['width', 'height'] : [family === 'w' ? 'width' : 'height'];
  return { pseudo, properties, value };
}
