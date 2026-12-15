export interface StudioDraft<Element extends object, Edit> {
  version: 1;
  pageId?: string;
  frames: { elements: Record<string, Element>; order: string[]; edit: Edit | null }[];
  cursor: number;
  viewport?: { width: number | null; scope: string; preset: 'desktop' | 'tablet' | 'mobile' };
}

const serializedElements = new WeakMap<object, string>();

/** Keep the complete Undo snapshots without storing the same canvas catalog for every edit. */
export function serializeStudioDraft<Element extends object, Edit>(draft: StudioDraft<Element, Edit>): string {
  const keys = new Map<string, number>();
  const byValue = new Map<string, number>();
  const elements: Element[] = [];
  const frames = draft.frames.map(frame => ({ ...frame, elements: Object.entries(frame.elements).map(([key, element]) => {
    if (!keys.has(key)) keys.set(key, keys.size);
    let serialized = serializedElements.get(element);
    if (serialized === undefined) {
      serialized = JSON.stringify(element);
      serializedElements.set(element, serialized);
    }
    let index = byValue.get(serialized);
    if (index === undefined) {
      index = elements.length;
      elements.push(element);
      byValue.set(serialized, index);
    }
    return [keys.get(key), index];
  }) }));
  return JSON.stringify({ ...draft, version: 2, keys: [...keys.keys()], elements, frames });
}

export function parseStudioDraft(raw: string): unknown {
  const stored = JSON.parse(raw);
  if (stored?.version !== 2) return stored;
  const { keys, elements, frames, ...draft } = stored;
  const corruptDraft = () => new Error('The saved draft could not be restored.');
  if (!Array.isArray(frames) || !frames.length || frames.length > 51 || !Array.isArray(keys) || !Array.isArray(elements) ||
      keys.length > 500 * frames.length || elements.length > 500 * frames.length || keys.some(key => typeof key !== 'string')) {
    throw corruptDraft();
  }
  const at = (values: unknown[], index: number) => Number.isInteger(index) && index >= 0 ? values[index] : undefined;
  return { ...draft, version: 1, frames: frames.map(frame => {
    if (!Array.isArray(frame?.elements) || frame.elements.length > 500) throw corruptDraft();
    return { ...frame, elements: Object.fromEntries(frame.elements.map((entry: unknown) => {
      if (!Array.isArray(entry) || entry.length !== 2) throw corruptDraft();
      const key = at(keys, entry[0]), value = at(elements, entry[1]);
      if (typeof key !== 'string' || value === undefined) throw corruptDraft();
      return [key, value];
    })) };
  }) };
}
