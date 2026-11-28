export const spacingPrefixes = {
  paddingTop: 'pt', paddingRight: 'pr', paddingBottom: 'pb', paddingLeft: 'pl',
  marginTop: 'mt', marginRight: 'mr', marginBottom: 'mb', marginLeft: 'ml',
  paddingInline: 'px', paddingBlock: 'py', marginInline: 'mx', marginBlock: 'my', padding: 'p', margin: 'm',
  gap: 'gap', columnGap: 'gap-x', rowGap: 'gap-y',
} as const;
export type SpacingProperty = keyof typeof spacingPrefixes;
export type LayoutProperty = SpacingProperty | 'gridTemplateColumns' | 'gridTemplateRows' | 'gridColumn' | 'gridRow' | 'aspectRatio';
export const layoutPrefixes = { ...spacingPrefixes, gridTemplateColumns: 'grid-cols', gridTemplateRows: 'grid-rows',
  gridColumn: 'col', gridRow: 'row', aspectRatio: 'aspect' } as const;
export function layoutUtility(property: string, utility: string) {
  if (!Object.hasOwn(layoutPrefixes, property)) return false;
  const isMargin = property.startsWith('margin');
  const rawUtility = isMargin && utility.startsWith('-') ? utility.slice(1) : utility;
  const prefix = layoutPrefixes[property as LayoutProperty] + '-';
  if (!rawUtility.startsWith(prefix)) return false;
  const value = rawUtility.slice(prefix.length);
  if (property === 'aspectRatio') return /^(?:auto|square|video|\[[1-9]\d{0,5}\/[1-9]\d{0,5}\])$/.test(value);
  if (property === 'gridColumn' || property === 'gridRow') return /^span-(?:[1-9]|[1-9]\d)$/.test(value);
  if (property.startsWith('gridTemplate')) return /^(?:[1-9]|1[0-2]|\[(?:\d+(?:\.\d+)?fr_){1,31}\d+(?:\.\d+)?fr\])$/.test(value);
  if (isMargin && value === 'auto') return true;
  if (isMargin && utility.startsWith('-')) {
    return /^(?:\d{1,4}(?:\.5)?|\[\d{1,5}(?:\.\d{1,5})?(?:rem|px)\])$/.test(value);
  }
  return /^(?:\d{1,4}(?:\.5)?|\[\d{1,5}(?:\.\d{1,5})?(?:rem|px)\])$/.test(value);
}

export interface LayoutGrip {
  key: string;
  label: string;
  x: number;
  y: number;
  axis: 'x' | 'y';
  property: LayoutProperty;
  resolve(delta: number, bypass: boolean, all?: boolean, pair?: boolean): { css: string; utility: string; property?: LayoutProperty };
}

export function layoutGrips(el: HTMLElement, mode: 'padding' | 'margin' | 'grid' | 'gap' | 'crop', scope = ''): LayoutGrip[] {
  const view = el.ownerDocument.defaultView!;
  const css = view.getComputedStyle(el);
  const tokens = Array.from(el.classList);
  const findUtility = (prefix: string, classes: readonly string[] = tokens) => {
    const scoped = scope && classes.find(t => t.startsWith(scope + ':' + prefix + '-'));
    return scoped ? scoped.slice(scope.length + 1) : classes.find(t => t.startsWith(prefix + '-'));
  };
  const w = el.offsetWidth, h = el.offsetHeight;
  const grips: LayoutGrip[] = [];
  if (mode === 'padding' || mode === 'margin' || mode === 'gap') {
    const spacing = parseFloat(css.getPropertyValue('--spacing'));
    const rem = parseFloat(view.getComputedStyle(el.ownerDocument.documentElement).fontSize);
    const rawStep = css.getPropertyValue('--spacing').trim();
    const step = /^\d*\.?\d+rem$/.test(rawStep) ? spacing * rem : /^\d*\.?\d+px$/.test(rawStep) ? spacing : undefined;
    const sides = mode === 'gap' ? ['Right', 'Bottom'] as const : ['Top', 'Right', 'Bottom', 'Left'] as const;
    for (const side of sides) {
      const horizontal = side === 'Left' || side === 'Right';
      const property = (mode === 'gap' ? horizontal ? 'columnGap' : 'rowGap' : mode + side) as SpacingProperty;
      if (mode === 'gap' && (!['grid', 'flex', 'inline-flex', 'inline-grid'].includes(css.display) || el.children.length < 2)) continue;
      if (mode === 'margin' && (css[property] === 'auto' || /(?:^|\s)(?:m|mx|my|ml|mr|mt|mb)-auto(?:\s|$)/.test(el.className))) continue;
      const start = parseFloat(css[property]) || 0;
      const sign = (side === 'Left' || side === 'Top' ? 1 : -1) * (mode === 'padding' ? 1 : -1);
      const offset = mode === 'margin' ? -8 : 8;
      let x = horizontal ? side === 'Left' ? offset : w - offset : w / 2;
      let y = horizontal ? h / 2 : side === 'Top' ? offset : h - offset;
      if (mode === 'gap') {
        const children = Array.from(el.children).map(child => child.getBoundingClientRect());
        const first = children[0], next = children.find(r => horizontal ? r.left >= first.right : r.top >= first.bottom);
        if (!next) continue;
        const box = el.getBoundingClientRect();
        x = (horizontal ? (first.right + next.left) / 2 : first.left + first.width / 2) - box.left;
        y = (horizontal ? first.top + first.height / 2 : (first.bottom + next.top) / 2) - box.top;
      }
      grips.push({ key: property, label: 'Adjust ' + property, x, y, axis: horizontal ? 'x' : 'y', property, resolve(delta, bypass, all, pair) {
        const output: SpacingProperty = mode === 'gap' ? property : all ? mode : pair ? (mode + (horizontal ? 'Inline' : 'Block')) as SpacingProperty : property;
        const px = Math.max(0, start + sign * delta);
        const index = step && Math.round(px / step * 2) / 2;
        if (!bypass && index !== undefined && step && Math.abs(px - index * step) <= 2) {
          return { property: output, css: index * step + 'px', utility: spacingPrefixes[output] + '-' + index };
        }
        const value = Number((px / rem).toFixed(5)) + 'rem';
        return { property: output, css: value, utility: spacingPrefixes[output] + '-[' + value + ']' };
      } });
    }
  }
  if (mode === 'crop' && !el.style.height && (!findUtility('h') || findUtility('h') === 'h-auto') && /^(img|video)$/i.test(el.tagName) && w > 0 && h > 0) {
    grips.push({ key: 'aspectRatio', label: 'Crop media frame', x: w / 2, y: h, axis: 'y', property: 'aspectRatio',
      resolve(delta) {
        const height = Math.max(1, Math.round(h + delta));
        return { css: w + ' / ' + height, utility: 'aspect-[' + w + '/' + height + ']' };
      } });
  }
  if (mode === 'grid' && ['grid', 'inline-grid'].includes(css.display)) {
    for (const axis of ['x', 'y'] as const) {
      const horizontal = axis === 'x';
      const property = horizontal ? 'gridTemplateColumns' : 'gridTemplateRows';
      const prefix = layoutPrefixes[property];
      const owner = findUtility(prefix);
      if (!owner) continue;
      const measured = css[property].split(' ');
      if (!measured.every(track => /^\d+(?:\.\d+)?px$/.test(track))) continue;
      const lengths = measured.map(parseFloat);
      const authored = owner.slice(prefix.length + 1);
      const fractions = /^\d+$/.test(authored) && Number(authored) === lengths.length ? lengths.map(() => 1)
        : layoutUtility(property, owner) ? authored.slice(1, -1).split('_').map(parseFloat) : [];
      if (fractions.length !== lengths.length || lengths.length > 32 || fractions.some(v => v <= 0)) continue;
      const gap = parseFloat(horizontal ? css.columnGap : css.rowGap) || 0;
      let pos = parseFloat(horizontal ? css.paddingLeft : css.paddingTop) || 0;
      lengths.slice(0, -1).forEach((length, i) => {
        pos += length + gap / 2;
        grips.push({ key: property + i, property, label: 'Resize grid ' + (horizontal ? 'column ' : 'row ') + (i + 1), axis, x: horizontal ? pos : w / 2, y: horizontal ? h / 2 : pos,
          resolve(delta) {
            const total = fractions[i] + fractions[i + 1], pixels = length + lengths[i + 1];
            const left = Math.max(0.001, Math.min(total - 0.001, (length + delta) * total / Math.max(1, pixels)));
            const next = [...fractions];
            next[i] = left; next[i + 1] = total - left;
            const tracks = next.map(v => Number(v.toFixed(3)) + 'fr');
            return { css: tracks.join(' '), utility: prefix + '-[' + tracks.join('_') + ']' };
          } });
        pos += gap / 2;
      });
    }
  }
  const parent = el.parentElement;
  if (mode === 'grid' && parent && view.getComputedStyle(parent).display.includes('grid')) {
    const parentCss = view.getComputedStyle(parent);
    for (const axis of ['x','y'] as const) {
      const horizontal = axis === 'x', property = horizontal ? 'gridColumn' : 'gridRow';
      const prefix = layoutPrefixes[property] + '-span';
      const span = Number(findUtility(prefix)?.slice(prefix.length + 1) ?? 1);
      const tracks = (horizontal ? parentCss.gridTemplateColumns : parentCss.gridTemplateRows).split(' ');
      const gap = parseFloat(horizontal ? parentCss.columnGap : parentCss.rowGap) || 0;
      const lengths = tracks.map(parseFloat);
      if (!Number.isInteger(span) || !tracks.every(t => /^\d+(?:\.\d+)?px$/.test(t)) || lengths.length < 2) continue;
      const target = el.getBoundingClientRect(), bounds = parent.getBoundingClientRect();
      const start = horizontal ? target.left - bounds.left : target.top - bounds.top;
      let edge = parseFloat(horizontal ? parentCss.paddingLeft : parentCss.paddingTop) + parseFloat(horizontal ? parentCss.borderLeftWidth : parentCss.borderTopWidth);
      const lines = lengths.map(length => { const pos = edge; edge += length + gap; return pos; });
      const index = lines.findIndex(pos => Math.abs(pos - start) < 1);
      if (index < 0 || index + span > lengths.length) continue;
      const initial = horizontal ? w : h;
      grips.push({ key: property, label: 'Resize grid ' + (horizontal ? 'column span' : 'row span'), property, axis, x: horizontal ? w : w / 2, y: horizontal ? h / 2 : h,
        resolve(delta) {
          let winner = 1, distance = Infinity, size = 0;
          for (let i = index; i < lengths.length; i++) {
            size += lengths[i] + (i > index ? gap : 0);
            const error = Math.abs(size - initial - delta);
            if (error < distance) { winner = i - index + 1; distance = error; }
          }
          return { css: 'span ' + winner + ' / span ' + winner, utility: prefix + '-' + winner };
        } });
    }
  }
  return grips;
}
