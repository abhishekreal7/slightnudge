import type { Page } from 'playwright';

export async function tracePreview(page: Page) {
  const entries: string[] = [];
  const record = (entry: string) => {
    entries.push(entry);
    if (entries.length > 100) entries.shift();
  };
  page.on('framenavigated', frame => record(`navigation ${frame === page.mainFrame() ? 'editor' : 'preview'} ${frame.url()}`));
  page.on('framedetached', frame => record(`detached ${frame.url()}`));
  await page.exposeFunction('__recordSlightNudgeTestPreview', record);
  await page.addInitScript(() => {
    const context = window === window.top ? 'editor' : 'preview';
    const send = (window as unknown as { __recordSlightNudgeTestPreview: (value: string) => Promise<void> }).__recordSlightNudgeTestPreview;
    if (context === 'preview') {
      document.addEventListener('DOMContentLoaded', () => {
        void send(JSON.stringify({ context, event: 'document-ready', url: location.href,
          headline: document.querySelector('#headline')?.textContent, hasTouchCard: Boolean(document.getElementById('card')) }));
      }, { once: true });
    }
    if (context === 'editor') {
      document.addEventListener('DOMContentLoaded', () => {
        const observer = new MutationObserver(records => {
          for (const target of new Set(records.map(record => record.target))) {
            if (!(target instanceof HTMLElement) || !target.matches('[data-sn-toolbar], [data-source-ready]')) continue;
            const rect = target.getBoundingClientRect();
            void send(JSON.stringify({ context, event: 'surface', toolbar: target.hasAttribute('data-sn-toolbar'),
              ready: target.getAttribute('data-source-ready'), positioned: target.hasAttribute('data-sn-positioned'),
              inert: target.inert, rect: [rect.x, rect.y, rect.width, rect.height] }));
          }
        });
        observer.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['style', 'data-sn-positioned', 'inert', 'data-source-ready'] });
      }, { once: true });
    }
    window.addEventListener('message', ({ data }) => {
      if (data?.channel !== 'slightnudge') return;
      const event = data.operation || data.type;
      if (['bridge-ready', 'source-navigating', 'source-selection', 'selection-cleared', 'begin-text', 'restore',
        'verify-batch', 'set-mode'].includes(event)) {
        void send(JSON.stringify({ context, event, document: data.documentId, selection: data.selection?.elementId, session: data.session }));
      }
    }, true);
    for (const event of ['pointerdown', 'pointerup', 'pointercancel', 'click']) {
      document.addEventListener(event, input => {
        const point = input as PointerEvent;
        const target = point.composedPath()[0];
        if (!(target instanceof Element)) return;
        void send(JSON.stringify({ context, event, target: target.closest('button, [data-source-file]')?.getAttribute('aria-label') ||
          target.closest('button')?.textContent?.trim() || target.id || target.tagName, x: point.clientX, y: point.clientY }));
      }, true);
    }
  });
  return entries;
}
