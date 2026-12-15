/** Serialized into an imported preview. No project source is modified. */
export function importedCanvasRuntime(send: (type: string, extra?: Record<string, unknown>) => void) {
  let viewportHeight = 720;
  document.documentElement.setAttribute('data-editor-canvas-page', '');
  const chrome = document.createElement('style');
  chrome.dataset.slightnudgeCanvasChrome = '';
  const updateChrome = () => {
    chrome.textContent = `html[data-editor-canvas-page]{height:${viewportHeight}px!important}html[data-editor-canvas-page],html[data-editor-canvas-page] body{overflow:hidden!important;scrollbar-width:none!important;scrollbar-gutter:auto!important}html[data-editor-canvas-page]::-webkit-scrollbar,html[data-editor-canvas-page] body::-webkit-scrollbar{display:none!important;width:0!important;height:0!important}`;
  };
  updateChrome();
  document.head.append(chrome);
  // Growing the iframe must not repeatedly grow a 100vh hero. Pin vertical
  // viewport units to the design viewport, keeping width breakpoints native.
  const originals = new WeakMap<CSSStyleDeclaration, Map<string, { authored: string; pinned: string }>>();
  const pin = (style: CSSStyleDeclaration) => {
    let values = originals.get(style);
    if (!values) { values = new Map(); originals.set(style, values); }
    for (const property of Array.from(style)) {
      const current = style.getPropertyValue(property), previous = values.get(property);
      const authored = previous?.pinned === current ? previous.authored : current;
      if (!/(?:\d|\.)\s*(?:[sdl]?vh|vb|vmin|vmax)\b/i.test(authored)) continue;
      const pinned = authored.replace(/("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|url\([^)]*\))|(?<![\w-])(-?\d*\.?\d+)([sdl]?vh|vb|vmin|vmax)\b/gi, (whole, quoted, amount, unit) => {
        if (quoted) return whole;
        const size = unit.toLowerCase() === 'vmin' ? Math.min(innerWidth, viewportHeight) : unit.toLowerCase() === 'vmax' ? Math.max(innerWidth, viewportHeight) : viewportHeight;
        return `${Number(amount) * size / 100}px`;
      });
      if (pinned !== current) style.setProperty(property, pinned, style.getPropertyPriority(property));
      values.set(property, { authored, pinned });
    }
  };
  type RuleListSize = { list: CSSRuleList; length: number };
  const scannedSheets = new WeakMap<CSSStyleSheet, RuleListSize[]>();
  const rules = (list: CSSRuleList, sizes: RuleListSize[]) => {
    sizes.push({ list, length: list.length });
    for (const rule of Array.from(list)) {
      const candidate = rule as CSSStyleRule & CSSGroupingRule;
      if (candidate.style) pin(candidate.style);
      if (candidate.cssRules) rules(candidate.cssRules, sizes);
    }
  };
  const inlineSelector = '[style]';
  const stylesheetSelector = 'style, link[rel~="stylesheet"]';
  const inlineChanges = new Set<Element>();
  const pinnedInline = new WeakMap<Element, string | null>();
  let scheduled = false, lastHeight = 0, lastWidth = 0, lastViewportHeight = 0, refreshSheets = true;
  const measure = () => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      const viewportChanged = innerWidth !== lastWidth || viewportHeight !== lastViewportHeight;
      lastWidth = innerWidth;
      lastViewportHeight = viewportHeight;
      // Inline animations and drag styles can change every frame. Only walk
      // a stylesheet when its rules, embedding node, or viewport width change.
      for (const sheet of Array.from(document.styleSheets)) {
        if (sheet.ownerNode === chrome) continue;
        const prior = scannedSheets.get(sheet);
        if (!refreshSheets && !viewportChanged && prior && prior.every(({ list, length }) => list.length === length)) continue;
        try {
          const sizes: RuleListSize[] = [];
          rules(sheet.cssRules, sizes);
          scannedSheets.set(sheet, sizes);
        } catch { scannedSheets.set(sheet, []); /* Cross-origin stylesheets remain browser-owned. */ }
      }
      refreshSheets = false;
      const inline = viewportChanged ? document.querySelectorAll(inlineSelector) : inlineChanges;
      for (const node of inline) {
        if (!node.isConnected || !(node instanceof HTMLElement || node instanceof SVGElement)) continue;
        pin(node.style);
        pinnedInline.set(node, node.getAttribute('style'));
      }
      inlineChanges.clear();
      const body = document.body;
      let height = Math.max(240, viewportHeight, body.getBoundingClientRect().height, body.scrollHeight);
      for (const node of Array.from(body.children)) {
        if (/^(SCRIPT|STYLE|LINK|NEXTJS-PORTAL)$/.test(node.tagName) || getComputedStyle(node).position === 'fixed') continue;
        height = Math.max(height, node.getBoundingClientRect().bottom + scrollY);
      }
      height = Math.min(60000, Math.ceil(height));
      if (height !== lastHeight) { lastHeight = height; send('source-canvas-size', { height, viewportHeight }); }
    });
  };
  const observer = new ResizeObserver(measure); observer.observe(document.body);
  new MutationObserver(records => {
    let needsMeasure = false;
    for (const record of records) {
      const node = record.target instanceof Element ? record.target : record.target.parentElement;
      if (record.attributeName === 'style' && node) {
        if (pinnedInline.get(node) === node.getAttribute('style')) continue;
        inlineChanges.add(node);
      }
      if (node?.matches(stylesheetSelector)) refreshSheets = true;
      for (const added of record.addedNodes) {
        if (!(added instanceof Element)) continue;
        if (added.matches(inlineSelector)) inlineChanges.add(added);
        for (const child of added.querySelectorAll(inlineSelector)) inlineChanges.add(child);
        if (added.matches(stylesheetSelector) || added.querySelector(stylesheetSelector)) refreshSheets = true;
      }
      needsMeasure = true;
    }
    if (needsMeasure) measure();
  }).observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'style', 'href', 'media', 'rel'] });
  window.addEventListener('resize', measure);
  document.addEventListener('load', event => {
    if (event.target instanceof HTMLLinkElement && event.target.relList.contains('stylesheet')) refreshSheets = true;
    measure();
  }, true);
  void document.fonts.ready.then(measure);
  document.addEventListener('wheel', event => {
    // Keep intentionally scrollable widgets usable; root scrolling belongs to
    // the canvas. Pinch zoom always belongs to the surrounding canvas.
    if (!event.ctrlKey && !event.metaKey) {
      let target = event.target instanceof Element ? event.target : null;
      while (target && target !== document.body && target !== document.documentElement) {
        const style = getComputedStyle(target);
        if (/(auto|scroll)/.test(style.overflowY) && target.scrollHeight > target.clientHeight + 1 || /(auto|scroll)/.test(style.overflowX) && target.scrollWidth > target.clientWidth + 1) return;
        target = target.parentElement;
      }
    }
    event.preventDefault();
    send('source-canvas-wheel', { deltaX: event.deltaX, deltaY: event.deltaY, deltaMode: event.deltaMode, ctrlKey: event.ctrlKey, metaKey: event.metaKey, clientX: event.clientX, clientY: event.clientY });
  }, { passive: false });
  measure();
  return (height: unknown) => {
    if (typeof height !== 'number' || !Number.isInteger(height) || height <= 0 || height > 16384 || height === viewportHeight) return;
    viewportHeight = height;
    updateChrome();
    measure();
  };
}
