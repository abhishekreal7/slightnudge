'use strict';
const { createHash } = require('node:crypto');
const path = require('node:path');

const EDITABLE_HTML_TAGS = new Set([
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'span', 'a', 'button', 'label', 'li',
  'div', 'section', 'header', 'footer', 'main', 'aside', 'nav', 'article', 'blockquote',
  'img', 'svg', 'ul', 'ol', 'form', 'input', 'textarea',
]);

const VOID_HTML_TAGS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr',
]);

function computeLineStarts(source) {
  const starts = [0];
  for (let i = 0; i < source.length; i++) {
    if (source.charCodeAt(i) === 10) starts.push(i + 1);
  }
  return starts;
}

function lineColAt(starts, pos) {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= pos) lo = mid;
    else hi = mid - 1;
  }
  return { line: lo + 1, column: pos - starts[lo] + 1 };
}

function findMatchingQuote(source, start, quote) {
  for (let i = start; i < source.length; i++) {
    if (source[i] === '\\') { i++; continue; }
    if (source[i] === quote) return i;
  }
  return -1;
}

function findMatchingBrace(source, openIndex) {
  let depth = 1;
  for (let i = openIndex + 1; i < source.length; i++) {
    const ch = source[i];
    if (ch === "'" || ch === '"' || ch === '`') {
      const end = findMatchingQuote(source, i + 1, ch);
      if (end < 0) return source.length;
      i = end;
      continue;
    }
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return i + 1;
    }
  }
  return source.length;
}

function computeTemplateRegions(source, ext) {
  const cleanExt = ext.toLowerCase();
  if (cleanExt === '.astro') {
    if (source.startsWith('---')) {
      const nl = source.indexOf('\n');
      if (nl >= 0) {
        const endFence = source.search(/\r?\n---(?:\r?\n|$)/);
        if (endFence >= nl) {
          const after = source.indexOf('\n', endFence + 4);
          return [{ start: after >= 0 ? after + 1 : source.length, end: source.length }];
        }
      }
    }
    return [{ start: 0, end: source.length }];
  }
  if (cleanExt === '.vue') {
    const regions = [];
    const openMatch = source.match(/<template(?:\s+[^>]*)?>/i);
    if (!openMatch || openMatch.index === undefined) return [];
    const regionStart = openMatch.index + openMatch[0].length;
    const closeIndex = source.lastIndexOf('</template>');
    if (closeIndex > regionStart) regions.push({ start: regionStart, end: closeIndex });
    return regions;
  }
  return [{ start: 0, end: source.length }];
}

function parseAttributes(source, start, end) {
  const attrs = [];
  let i = start;
  while (i < end) {
    while (i < end && /\s/.test(source[i])) i++;
    if (i >= end) break;
    if (source[i] === '{' && source.slice(i, i + 4) === '{...') {
      const braceEnd = findMatchingBrace(source, i);
      attrs.push({ spread: true, name: '', start: i, end: braceEnd });
      i = braceEnd;
      continue;
    }
    const nameStart = i;
    while (i < end && /[^\s=/>]/.test(source[i])) i++;
    const name = source.slice(nameStart, i);
    if (!name) { i++; continue; }
    while (i < end && /\s/.test(source[i])) i++;
    if (source[i] !== '=') {
      attrs.push({ name, spread: false, hasValue: false, dynamic: false, start: nameStart, end: i });
      continue;
    }
    i++; // '='
    while (i < end && /\s/.test(source[i])) i++;
    if (i >= end) break;
    const ch = source[i];
    if (ch === '"' || ch === "'") {
      const close = findMatchingQuote(source, i + 1, ch);
      const valEnd = close >= 0 ? close + 1 : end;
      const valContent = source.slice(i + 1, valEnd - 1);
      attrs.push({
        name,
        spread: false,
        hasValue: true,
        dynamic: name.startsWith(':') || name.startsWith('v-bind:') || name.startsWith('class:'),
        quote: ch,
        value: valContent,
        valueStart: i + 1,
        valueEnd: valEnd - 1,
        start: nameStart,
        end: valEnd,
      });
      i = valEnd;
    } else if (ch === '{') {
      const close = findMatchingBrace(source, i);
      attrs.push({ name, spread: false, hasValue: true, dynamic: true, start: nameStart, end: close });
      i = close;
    } else {
      const uStart = i;
      while (i < end && !/[\s>]/.test(source[i])) i++;
      attrs.push({ name, spread: false, hasValue: true, dynamic: true, start: nameStart, end: i });
    }
  }
  return attrs;
}

/** Deterministic tag scanner for .astro, .vue, and .svelte templates. */
function scanTemplateElements(source, filePath, includeComponents = false) {
  const ext = path.extname(filePath).toLowerCase();
  const starts = computeLineStarts(source);
  const regions = computeTemplateRegions(source, ext);
  const elements = [];
  const stack = [];

  for (const region of regions) {
    let i = region.start;
    let svelteLoopDepth = 0;
    let svelteIfDepth = 0;

    while (i < region.end) {
      if (source.startsWith('<!--', i)) {
        const endComment = source.indexOf('-->', i + 4);
        i = endComment >= 0 && endComment + 3 <= region.end ? endComment + 3 : region.end;
        continue;
      }

      // Server-rendered template delimiters (EJS, Blade/PHP, Django/Jinja2/Nunjucks, Handlebars).
      if (['.ejs', '.php', '.hbs', '.njk', '.html', '.htm'].includes(ext)) {
        if (source.startsWith('<%', i)) {
          const endEjs = source.indexOf('%>', i + 2);
          const block = endEjs >= 0 ? source.slice(i, endEjs + 2) : '';
          if (/\b(?:for|foreach|while|each|map)\b/i.test(block)) svelteLoopDepth++;
          if (/(?:^\s*<%\s*\}\s*\)?|\}\s*%>)/.test(block) && svelteLoopDepth > 0) svelteLoopDepth--;
          if (stack.length > 0) stack[stack.length - 1].hasExpressionChild = true;
          i = endEjs >= 0 ? endEjs + 2 : region.end;
          continue;
        }
        if (source.startsWith('<?', i)) {
          const endPhp = source.indexOf('?>', i + 2);
          const block = endPhp >= 0 ? source.slice(i, endPhp + 2) : '';
          if (/\b(?:foreach|for|while|have_posts)\b/.test(block)) svelteLoopDepth++;
          if (/\b(?:endforeach|endfor|endwhile)\b/.test(block) && svelteLoopDepth > 0) svelteLoopDepth--;
          if (stack.length > 0) stack[stack.length - 1].hasExpressionChild = true;
          i = endPhp >= 0 ? endPhp + 2 : region.end;
          continue;
        }
        if (source.startsWith('{{--', i)) {
          const endBladeComment = source.indexOf('--}}', i + 4);
          i = endBladeComment >= 0 ? endBladeComment + 4 : region.end;
          continue;
        }
        if (source.startsWith('{{', i) || source.startsWith('{%', i)) {
          const closeToken = source.startsWith('{%', i) ? '%}' : source.startsWith('{{{', i) ? '}}}' : '}}';
          const endToken = source.indexOf(closeToken, i + 2);
          const block = endToken >= 0 ? source.slice(i, endToken + closeToken.length) : '';
          if (/^(?:\{%\s*for\b|\{\{#each\b)/.test(block)) svelteLoopDepth++;
          else if (/^(?:\{%\s*endfor\b|\{\{\/each\b)/.test(block) && svelteLoopDepth > 0) svelteLoopDepth--;
          else if (/^(?:\{%\s*if\b|\{\{#if\b)/.test(block)) svelteIfDepth++;
          else if (/^(?:\{%\s*endif\b|\{\{\/if\b)/.test(block) && svelteIfDepth > 0) svelteIfDepth--;
          if (stack.length > 0) stack[stack.length - 1].hasExpressionChild = true;
          i = endToken >= 0 ? endToken + closeToken.length : region.end;
          continue;
        }
        if (ext === '.php' && source[i] === '@' && /^@(?:foreach|forelse|for|if|unless)\b/.test(source.slice(i, i + 24))) {
          svelteLoopDepth++;
          while (i < region.end && source[i] !== '\n') i++;
          continue;
        }
        if (ext === '.php' && source[i] === '@' && /^@(?:endforeach|endforelse|endfor|endif|endunless)\b/.test(source.slice(i, i + 24))) {
          if (svelteLoopDepth > 0) svelteLoopDepth--;
          while (i < region.end && source[i] !== '\n') i++;
          continue;
        }
      }

      if (ext === '.svelte' && source[i] === '{') {
        const endBrace = findMatchingBrace(source, i);
        const block = source.slice(i, endBrace).trim();
        if (/^\{#each\b/.test(block)) svelteLoopDepth++;
        else if (/^\{\/each\b/.test(block) && svelteLoopDepth > 0) svelteLoopDepth--;
        else if (/^\{#if\b/.test(block)) svelteIfDepth++;
        else if (/^\{\/if\b/.test(block) && svelteIfDepth > 0) svelteIfDepth--;
        else if (stack.length > 0) {
          stack[stack.length - 1].hasExpressionChild = true;
        }
        i = endBrace;
        continue;
      }

      if (ext === '.astro' && source[i] === '{') {
        const endBrace = findMatchingBrace(source, i);
        const block = source.slice(i, endBrace);
        if (stack.length > 0) stack[stack.length - 1].hasExpressionChild = true;
        if (/\.map\s*\(/.test(block)) {
          // Track Astro map expressions cautiously as expressions rather than simple static text.
        }
        i = endBrace;
        continue;
      }

      if (ext === '.vue' && source.startsWith('{{', i)) {
        const endMustache = source.indexOf('}}', i + 2);
        if (endMustache >= 0 && endMustache + 2 <= region.end) {
          if (stack.length > 0) stack[stack.length - 1].hasExpressionChild = true;
          i = endMustache + 2;
          continue;
        }
      }

      if (source[i] === '<') {
        // Closing tag
        const closeMatch = source.slice(i, Math.min(region.end, i + 96)).match(/^<\/([A-Za-z][A-Za-z0-9:_-]*)\s*>/);
        if (closeMatch) {
          const closeTag = closeMatch[1].toLowerCase();
          for (let s = stack.length - 1; s >= 0; s--) {
            if (stack[s].tagName === closeTag) {
              const entry = stack.splice(s)[0];
              entry.closeStart = i;
              entry.closeEnd = i + closeMatch[0].length;
              break;
            }
          }
          i += closeMatch[0].length;
          continue;
        }

        // Opening tag
        const nameMatch = source.slice(i, Math.min(region.end, i + 96)).match(/^<([A-Za-z][A-Za-z0-9:_-]*)(?=[\s/>])/);
        if (nameMatch) {
          const tagName = nameMatch[1];
          const lowerTag = tagName.toLowerCase();
          const tagNameEnd = i + 1 + tagName.length;

          // Scan to end of opening tag, skipping quotes and balanced braces.
          let j = tagNameEnd;
          let selfClosing = false;
          while (j < region.end) {
            const c = source[j];
            if (c === '"' || c === "'") {
              const qEnd = findMatchingQuote(source, j + 1, c);
              j = qEnd >= 0 ? qEnd + 1 : region.end;
              continue;
            }
            if (c === '{') {
              j = findMatchingBrace(source, j);
              continue;
            }
            if (c === '/' && source[j + 1] === '>') {
              selfClosing = true;
              j += 2;
              break;
            }
            if (c === '>') {
              j += 1;
              break;
            }
            j++;
          }

          // Skip raw <script> and <style> blocks inside .svelte/.astro so JS/CSS never parses as HTML tags.
          if ((lowerTag === 'script' || lowerTag === 'style') && !selfClosing) {
            const endRaw = source.toLowerCase().indexOf(`</${lowerTag}>`, j);
            i = endRaw >= 0 && endRaw < region.end ? endRaw + lowerTag.length + 3 : j;
            continue;
          }

          if (stack.length > 0) {
            stack[stack.length - 1].hasElementChild = true;
          }

          const attrEnd = selfClosing ? j - 2 : j - 1;
          const attrs = parseAttributes(source, tagNameEnd, attrEnd);
          const pos = lineColAt(starts, i);
          const classAttrs = attrs.filter(a => !a.spread && (a.name === 'class' || a.name === 'className'));
          const dynamicClass =
            attrs.some(a => a.spread || a.name === ':class' || a.name === 'v-bind:class' || a.name === 'class:list' || /^class:/.test(a.name)) ||
            classAttrs.length > 1 ||
            (classAttrs.length === 1 && classAttrs[0].dynamic);
          const staticClassAttr = !dynamicClass && classAttrs.length === 1 && !classAttrs[0].dynamic && classAttrs[0].hasValue
            ? classAttrs[0]
            : undefined;
          const hasLoopAttr = attrs.some(a => a.name === 'v-for' || a.name === 'v-if' || a.name === 'v-else-if' || a.name === 'v-else');
          const hasTextBindingAttr = attrs.some(a => a.name === 'v-text' || a.name === 'v-html' || a.name === 'set:html' || a.name === 'set:text');
          const idAttr = attrs.find(a => a.name === 'id' && !a.dynamic && a.hasValue);

          const isVoid = selfClosing || VOID_HTML_TAGS.has(lowerTag);
          const node = {
            tagName: lowerTag,
            rawTagName: tagName,
            line: pos.line,
            column: pos.column,
            openStart: i,
            tagNameEnd,
            openEnd: j,
            selfClosing: isVoid,
            id: idAttr ? idAttr.value : undefined,
            classAttr: staticClassAttr,
            dynamicClass,
            attrs,
            repeated: svelteLoopDepth > 0 || svelteIfDepth > 0 || hasLoopAttr || stack.some(p => p.repeated),
            hasTextBindingAttr,
            hasElementChild: false,
            hasExpressionChild: false,
            closeStart: -1,
            closeEnd: -1,
          };

          if (EDITABLE_HTML_TAGS.has(lowerTag) || (includeComponents && /^[A-Z]/.test(tagName))) {
            elements.push(node);
          }
          if (!isVoid) {
            stack.push(node);
          }
          i = j;
          continue;
        }
      }
      i++;
    }
  }
  return elements;
}

/** Development-only template source marker injector for .astro, .vue, and .svelte. */
function injectTemplateSourceMarkers(source, root, resourcePath) {
  const relativeFile = path.relative(root, resourcePath).split(path.sep).join('/');
  if (!relativeFile || relativeFile.startsWith('../') || path.isAbsolute(relativeFile)) return source;
  const elements = scanTemplateElements(source, resourcePath);
  if (!elements.length) return source;
  const hash = createHash('sha256').update(source.startsWith('\uFEFF') ? source.slice(1) : source).digest('hex');
  const escaped = relativeFile.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  const edits = [];
  for (const el of elements) {
    if (el.attrs.some(a => a.name === 'data-source-file')) continue;
    const sizeSource = el.classAttr && !el.repeated && !el.dynamicClass ? 'static' : 'blocked';
    edits.push({
      start: el.tagNameEnd,
      value: ` data-source-file="${escaped}" data-source-line="${el.line}" data-source-column="${el.column}" data-slightnudge-revision="${hash}" data-slightnudge-size-source="${sizeSource}" data-slightnudge-source-tag="native"`,
    });
  }
  let output = source;
  for (const edit of edits.sort((a, b) => b.start - a.start)) {
    output = output.slice(0, edit.start) + edit.value + output.slice(edit.start);
  }
  return output;
}

module.exports = {
  scanTemplateElements,
  injectTemplateSourceMarkers,
};
