export interface TranslationValue {
  x: number;
  y: number;
}

export interface DraftEntry {
  id: string;
  layerKey: string;
  layerName: string;
  tagName: string;
  filePath: string;
  line: number;
  column?: number;
  propertyGroup: string;
  propertyName: string;
  beforeValue: string | number | TranslationValue;
  afterValue: string | number | TranslationValue;
  beforeClasses?: string;
  afterClasses?: string;
}

export interface ImplausibleFlag {
  type: 'move' | 'width' | 'custom';
  message: string;
}

export interface NetDraftGroup {
  key: string;
  layerKey: string;
  layerName: string;
  tagName: string;
  filePath: string;
  line: number;
  column?: number;
  propertyGroup: string;
  propertyName: string;
  beforeValue: string | number | TranslationValue;
  afterValue: string | number | TranslationValue;
  description: string;
  flag: ImplausibleFlag | null;
  entries: DraftEntry[];
}

function cleanUtility(value: string | number | TranslationValue): string {
  if (typeof value !== 'string') return String(value);
  return value
    .replace(/^(?:text-|font-|leading-|tracking-|p-|m-|w-|h-|max-w-|max-h-|min-w-|min-h-|bg-|border-)/, '')
    .replace(/^\[|\]$/g, '');
}

export function formatDraftDescription(entry: {
  propertyName: string;
  beforeValue: string | number | TranslationValue;
  afterValue: string | number | TranslationValue;
}): string {
  const { propertyName, beforeValue, afterValue } = entry;

  if (propertyName === 'move') {
    const before = (typeof beforeValue === 'object' && beforeValue !== null ? beforeValue : { x: 0, y: 0 }) as TranslationValue;
    const after = (typeof afterValue === 'object' && afterValue !== null ? afterValue : { x: 0, y: 0 }) as TranslationValue;
    const dx = after.x - before.x;
    const dy = after.y - before.y;

    const parts: string[] = [];
    if (dx !== 0) {
      parts.push(`${Math.abs(dx)}px ${dx > 0 ? 'right' : 'left'}`);
    }
    if (dy !== 0) {
      parts.push(`${Math.abs(dy)}px ${dy > 0 ? 'down' : 'up'}`);
    }
    if (parts.length === 0) return 'Position unchanged';
    return `Moved ${parts.join(', ')}`;
  }

  const cleanBefore = cleanUtility(beforeValue);
  const cleanAfter = cleanUtility(afterValue);

  switch (propertyName) {
    case 'maxWidth':
      return `Max width: ${cleanBefore} → ${cleanAfter}`;
    case 'width':
      return `Width: ${cleanBefore} → ${cleanAfter}`;
    case 'height':
      return `Height: ${cleanBefore} → ${cleanAfter}`;
    case 'maxHeight':
      return `Max height: ${cleanBefore} → ${cleanAfter}`;
    case 'minWidth':
      return `Min width: ${cleanBefore} → ${cleanAfter}`;
    case 'minHeight':
      return `Min height: ${cleanBefore} → ${cleanAfter}`;
    case 'fontSize':
      return `Font size: ${cleanBefore} → ${cleanAfter}`;
    case 'fontWeight':
      return `Font weight: ${cleanBefore} → ${cleanAfter}`;
    case 'lineHeight':
      return `Line height: ${cleanBefore} → ${cleanAfter}`;
    case 'letterSpacing':
      return `Letter spacing: ${cleanBefore} → ${cleanAfter}`;
    case 'textColor':
      return `Text color: ${cleanBefore} → ${cleanAfter}`;
    case 'backgroundColor':
      return `Fill: ${cleanBefore} → ${cleanAfter}`;
    case 'padding':
      return `Padding: ${cleanBefore} → ${cleanAfter}`;
    case 'margin':
      return `Margin: ${cleanBefore} → ${cleanAfter}`;
    case 'borderRadius':
      return `Border radius: ${cleanBefore} → ${cleanAfter}`;
    case 'display':
      return `Display: ${cleanBefore} → ${cleanAfter}`;
    default:
      return `${propertyName}: ${cleanBefore} → ${cleanAfter}`;
  }
}

export function detectImplausibleValue(entry: {
  propertyName: string;
  propertyGroup?: string;
  afterValue: string | number | TranslationValue;
}): ImplausibleFlag | null {
  const { propertyName, propertyGroup, afterValue } = entry;

  // Move over 500px
  if (propertyName === 'move' || propertyGroup === 'move') {
    if (typeof afterValue === 'object' && afterValue !== null) {
      const pos = afterValue as TranslationValue;
      if (Math.abs(pos.x) > 500 || Math.abs(pos.y) > 500) {
        return {
          type: 'move',
          message: 'Move over 500px flagged for review',
        };
      }
    }
  }

  // Widths over 4000px
  if (['width', 'maxWidth', 'minWidth'].includes(propertyName) || propertyGroup === 'size') {
    let pxVal: number | null = null;
    if (typeof afterValue === 'number') {
      pxVal = afterValue;
    } else if (typeof afterValue === 'string') {
      const match = /(\d+)(?:px)?/.exec(afterValue);
      if (match) pxVal = Number(match[1]);
    }
    if (pxVal !== null && pxVal > 4000) {
      return {
        type: 'width',
        message: 'Width over 4000px flagged for review',
      };
    }
  }

  return null;
}

export function groupDraftEntries(entries: DraftEntry[]): NetDraftGroup[] {
  const groupMap = new Map<string, DraftEntry[]>();

  for (const entry of entries) {
    const key = `${entry.filePath}:${entry.line}:${entry.tagName}:${entry.propertyGroup}:${entry.propertyName}`;
    const list = groupMap.get(key) || [];
    list.push(entry);
    groupMap.set(key, list);
  }

  const result: NetDraftGroup[] = [];

  for (const [key, list] of groupMap.entries()) {
    if (list.length === 0) continue;
    const first = list[0];
    const last = list[list.length - 1];

    const isNetZero = JSON.stringify(first.beforeValue) === JSON.stringify(last.afterValue);
    if (isNetZero) {
      // Returned to original value: disappears from the count!
      continue;
    }

    const description = formatDraftDescription({
      propertyName: first.propertyName,
      beforeValue: first.beforeValue,
      afterValue: last.afterValue,
    });

    const flag = detectImplausibleValue({
      propertyName: last.propertyName,
      propertyGroup: last.propertyGroup,
      afterValue: last.afterValue,
    });

    result.push({
      key,
      layerKey: first.layerKey,
      layerName: first.layerName,
      tagName: first.tagName,
      filePath: first.filePath,
      line: first.line,
      column: first.column,
      propertyGroup: first.propertyGroup,
      propertyName: first.propertyName,
      beforeValue: first.beforeValue,
      afterValue: last.afterValue,
      description,
      flag,
      entries: list,
    });
  }

  return result;
}
