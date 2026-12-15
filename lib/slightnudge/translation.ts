export interface Translation { x: number; y: number }
export function validTranslation(value: Translation) {
  return [value.x, value.y].every(axis => Number.isInteger(axis) && Math.abs(axis) <= 2048);
}
/** Only explicit pixel translations authored by this control are merged.
 * Other transforms may compose differently between Tailwind versions. */
export function readInlineTranslation(value: string): Translation | undefined {
  const match = /^(-?\d+)px(?:\s+(-?\d+)px)?$/.exec(value.trim());
  if (!match) return;
  const x = Number(match[1]), y = Number(match[2] ?? 0);
  if (Math.abs(x) <= 2048 && Math.abs(y) <= 2048) return { x, y };
}

type TranslationInspection = { position: Translation; reason?: never } | { position?: never; reason: string };
const unsafeTransform = 'This element already has a transform that Move cannot merge safely. Nothing was changed.';

export function inspectTranslation(classes: string, inline = ''): TranslationInspection {
  const result = { x: 0, y: 0 };
  const seen = new Set<string>();
  for (const token of classes.split(/\s+/).filter(Boolean)) {
    if (/\[(?:transform|translate|rotate|scale):/.test(token)) return { reason: unsafeTransform };
    if (!/(?:^|:)(?:!?-?(?:translate|rotate|scale|skew|transform|perspective)(?:-|!|$))/.test(token)) continue;
    // Interactive state scale utilities (e.g. active:scale-95, hover:scale-105) have no rest transform and compose cleanly with CSS translate.
    if (/^(?:hover|focus|focus-visible|focus-within|active|group-hover):!?-?scale(?:-|!|$)/.test(token)) continue;
    const match = token.match(/^(-)?translate-([xy])-\[(-?\d+)px\]$/);
    if (!match) return { reason: unsafeTransform };
    const sign = match[1] === '-' ? -1 : 1;
    const axis = match[2] as 'x' | 'y';
    if (seen.has(axis)) return { reason: unsafeTransform };
    seen.add(axis);
    result[axis] = Number(match[3]) * sign;
  }
  if (inline && inline !== 'none') {
    const position = readInlineTranslation(inline);
    if (!position || seen.size) return { reason: unsafeTransform };
    return { position };
  }
  if (!validTranslation(result)) return { reason: 'This element is outside the supported movement range. Nothing was changed.' };
  return { position: result };
}

export function readTranslation(classes: string, inline = ''): Translation {
  const { position, reason } = inspectTranslation(classes, inline);
  if (!position) throw new Error(reason);
  return position;
}

export function translatedClasses(classes: string, position: Translation) {
  if (!validTranslation(position)) throw new Error('Choose a position within the supported canvas range.');
  readTranslation(classes);
  let result = classes;
  for (const axis of ['x', 'y'] as const) {
    const replacement = `translate-${axis}-[${position[axis]}px]`;
    const existing = [...result.matchAll(/\S+/g)].find(([token]) => token.startsWith(`translate-${axis}-[`) || token.startsWith(`-translate-${axis}-[`));
    if (!existing) {
      if (position[axis] === 0) continue;
      const end = result.trimEnd().length;
      result = result.slice(0, end) + (end ? ' ' : '') + replacement + result.slice(end);
      continue;
    }
    const end = existing.index + existing[0].length;
    if (position[axis] === 0) {
      const before = result.slice(0, existing.index);
      const after = result.slice(end);
      // Remove a separator on the same line while preserving line breaks.
      result = before && /[ \t]$/.test(before)
        ? before.replace(/[ \t]+$/, '') + after
        : before + after.replace(/^[ \t]+/, '');
    } else {
      result = result.slice(0, existing.index) + replacement + result.slice(end);
    }
  }
  return result;
}

export function snappedMove(deltaX: number, deltaY: number, scale: number, bounds: { minX: number; maxX: number; minY: number; maxY: number }, lockAxis = false): Translation {
  if (![deltaX, deltaY, scale, ...Object.values(bounds)].every(Number.isFinite) || scale <= 0) throw new Error('The canvas could not be measured.');
  let x = deltaX / scale; let y = deltaY / scale;
  if (lockAxis) { if (Math.abs(x) >= Math.abs(y)) y = 0; else x = 0; }
  const snap = (value: number, min: number, max: number) => Math.max(Math.ceil(min / 4) * 4, Math.min(Math.floor(max / 4) * 4, Math.round(value / 4) * 4));
  if (bounds.minX > bounds.maxX || bounds.minY > bounds.maxY) throw new Error('This element is larger than the visible canvas. Reduce its width before moving it.');
  return { x: snap(x, bounds.minX, bounds.maxX), y: snap(y, bounds.minY, bounds.maxY) };
}
