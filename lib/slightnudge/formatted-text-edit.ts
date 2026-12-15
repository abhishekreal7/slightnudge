import type { CanvasTextSegment } from './source-canvas-contract';

/** Track each browser edit against the styled runs that were present at entry. */
export function trackFormattedText(initial: CanvasTextSegment[]) {
  const initialText = initial.map(part => part.text).join('');
  const states = [{ segments: initial, text: initialText, domText: initialText }];
  const lastTextPart = initial.findLastIndex(part => !part.lineBreak);
  let cursor = 0;

  return {
    get text() { return states[cursor].text; },
    get segments() { return states[cursor].segments; },
    update(domText: string, inputType: string, selection?: { start: number; end: number; beforeBreak?: boolean }) {
      const previous = states[cursor];
      if (domText === previous.domText) return;
      if (inputType === 'historyUndo' || inputType === 'historyRedo') {
        const index = inputType === 'historyUndo'
          ? states.findLastIndex((state, index) => index < cursor && state.domText === domText)
          : states.findIndex((state, index) => index > cursor && state.domText === domText);
        if (index >= 0) { cursor = index; return; }
      }

      const before = previous.domText;
      let start = selection?.start ?? 0, end = selection?.end ?? 0;
      const removed = before.length - domText.length;
      if (start === end && removed > 0 && inputType.startsWith('delete')) {
        if (inputType.endsWith('Backward')) start = Math.max(0, start - removed);
        if (inputType.endsWith('Forward')) end = Math.min(before.length, end + removed);
      }
      const prefix = before.slice(0, start), suffix = before.slice(end);
      let beforeBreak = selection?.beforeBreak;
      // WebKit can rewrite a separating space just outside the input range.
      // Compare that unchanged context without moving the space into the styled run.
      const compare = (value: string) => selection ? value.replace(/\u00a0/g, ' ') : value;
      if (prefix.length + suffix.length > domText.length ||
          compare(prefix) !== compare(domText.slice(0, prefix.length)) ||
          compare(suffix) !== compare(domText.slice(domText.length - suffix.length))) {
        // Some browser operations omit a target, including autocorrections.
        start = 0;
        while (start < Math.min(before.length, domText.length) && before[start] === domText[start]) start++;
        end = before.length;
        let textEnd = domText.length;
        while (end > start && textEnd > start && before[end - 1] === domText[textEnd - 1]) { end--; textEnd--; }
        beforeBreak = false;
      }

      const replacement = domText.slice(start, domText.length - (before.length - end));
      let offset = 0;
      let inserted = false;
      const segments = previous.segments.map((part, index) => {
        if (part.lineBreak) return part;
        const partStart = offset;
        offset += part.text.length;
        const from = Math.max(0, Math.min(part.text.length, start - partStart));
        const to = Math.max(0, Math.min(part.text.length, end - partStart));
        const insert = !inserted && (start < offset || index === lastTextPart ||
          (beforeBreak && start === offset && previous.segments[index + 1]?.lineBreak));
        if (insert) inserted = true;
        return { ...part, text: part.text.slice(0, from) + (insert ? replacement : '') + part.text.slice(to) };
      });
      cursor++;
      states.splice(cursor, states.length - cursor, { text: segments.map(part => part.text).join(''), domText, segments });
    },
  };
}
