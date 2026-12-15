import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { Node, Project, SyntaxKind, type TypeNode } from 'ts-morph';
import postcss, { type Declaration } from 'postcss';
import type { InspectResult } from './ast-nudger';
import { STYLE_PROPERTY_TO_CSS } from './css-stylesheet-edit';
import { validInlineStyleValue } from './inline-style';
import { renderJsxAttribute } from './jsx-text';
import type { CanvasTextEdit } from './source-canvas-contract';

const require = createRequire(import.meta.url);
const markers = require('./template-markers.cjs') as {
  scanTemplateElements: (source: string, filePath: string, includeComponents?: boolean) => TemplateElementNode[];
  injectTemplateSourceMarkers: (source: string, root: string, resourcePath: string) => string;
};

export interface TemplateClassAttr {
  name: 'class' | 'className';
  value: string;
  valueStart: number;
  valueEnd: number;
  quote: '"' | "'";
}

export interface TemplateAttr {
  name: string;
  spread: boolean;
  hasValue?: boolean;
  dynamic?: boolean;
  quote?: '"' | "'";
  value?: string;
  valueStart?: number;
  valueEnd?: number;
  start: number;
  end: number;
}

export interface TemplateElementNode {
  tagName: string;
  rawTagName: string;
  line: number;
  column: number;
  openStart: number;
  tagNameEnd: number;
  openEnd: number;
  selfClosing: boolean;
  id?: string;
  classAttr?: TemplateClassAttr;
  attrs: TemplateAttr[];
  dynamicClass: boolean;
  repeated: boolean;
  hasTextBindingAttr: boolean;
  hasElementChild: boolean;
  hasExpressionChild: boolean;
  closeStart: number;
  closeEnd: number;
}

export function isTemplateSourceFile(filePath: string) {
  return /\.(?:astro|vue|svelte|html?|ejs|hbs|njk|php)$/i.test(filePath);
}

export function templateClassLiterals(source: string, filePath: string): string[] {
  return markers.scanTemplateElements(source, filePath)
    .flatMap(el => (el.classAttr?.value || '').split(/\s+/).filter(Boolean));
}

function locateTemplateElement(elements: TemplateElementNode[], options: { line?: number; column?: number; elementId?: string; tagName?: string }) {
  if (options.elementId) {
    const byId = elements.find(el => el.id === options.elementId);
    if (byId) return byId;
  }
  if (options.line !== undefined && options.column !== undefined) {
    const exact = elements.find(el =>
      el.line === options.line && el.column === options.column && (!options.tagName || el.tagName === options.tagName.toLowerCase())
    );
    if (exact) return exact;
    const byCoord = elements.find(el => el.line === options.line && el.column === options.column);
    if (byCoord) return byCoord;
  }
  if (options.line !== undefined && options.tagName) {
    return elements.find(el => el.line === options.line && el.tagName === options.tagName!.toLowerCase());
  }
  if (options.line !== undefined) {
    return elements.find(el => el.line === options.line);
  }
}

export function renderTemplateText(raw: string) {
  const text = raw.replace(/\r\n?/g, '\n');
  return text.includes('&') ? renderJsxAttribute(`"${text.replaceAll('"', '&quot;')}"`) : text;
}

/** Match only literal text and direct, leaf spans whose markup can stay intact. */
export function readTemplateTextRuns(source: string, elements: TemplateElementNode[], index: number) {
  const target = elements[index];
  if (!target || !/^(h[1-6]|p|span|label)$/.test(target.tagName) || !target.hasElementChild || target.repeated || target.hasExpressionChild ||
      target.hasTextBindingAttr || target.attrs.some(attr => attr.spread) || target.closeStart < target.openEnd) return;
  const runs: { text: string; className: string | null; start: number; end: number }[] = [];
  const append = (start: number, end: number, className: string | null) => {
    const raw = source.slice(start, end);
    if (/[<>]/.test(raw)) return false;
    if (raw || className !== null) runs.push({ start, end, className, text: renderTemplateText(raw) });
    return true;
  };
  let offset = target.openEnd;
  for (let childIndex = index + 1; elements[childIndex] && elements[childIndex].openStart < target.closeStart; childIndex++) {
    const child = elements[childIndex];
    if (child.tagName !== 'span' || child.selfClosing || child.repeated || child.hasElementChild || child.hasExpressionChild || child.hasTextBindingAttr ||
        child.closeStart < child.openEnd || child.closeEnd > target.closeStart || child.openStart < offset || child.attrs.some(attr =>
          attr.spread || attr.dynamic || !['class', 'className', 'style'].includes(attr.name))) return;
    if (!append(offset, child.openStart, null) || !append(child.openEnd, child.closeStart, renderTemplateText(child.classAttr?.value || ''))) return;
    offset = child.closeEnd;
  }
  if (runs.some(run => run.className !== null) && append(offset, target.closeStart, null)) return runs;
}

function parseInlineDeclarations(value: string) {
  try {
    const root = postcss.parse(`x{${value}}`);
    const rule = root.first;
    if (root.nodes.length === 1 && rule?.type === 'rule' && rule.nodes.every(node => node.type === 'decl' || node.type === 'comment')) return rule;
  } catch { /* Let callers refuse styles whose boundaries cannot be determined. */ }
}

export function templateInlineDeclarations(value = ''): Record<string, string> {
  const rule = parseInlineDeclarations(value);
  const declarations: Record<string, string> = {};
  rule?.walkDecls(decl => { declarations[decl.prop.toLowerCase()] = decl.value + (decl.important ? ' !important' : ''); });
  return declarations;
}

export function inspectTemplateElement(options: {
  filePath: string;
  sourceText?: string;
  line?: number;
  column?: number;
  elementId?: string;
  tagName?: string;
  className?: string;
}): InspectResult {
  const source = options.sourceText ?? readFileSync(options.filePath, 'utf8');
  const bom = source.startsWith('\uFEFF') ? '\uFEFF' : '';
  const parseSource = source.slice(bom.length);
  const elements = markers.scanTemplateElements(parseSource, options.filePath);
  const target = locateTemplateElement(elements, options);
  if (!target) {
    return {
      found: false,
      safeToEdit: false,
      refusedSafely: true,
      reason: "I can't confirm which element this is. Nothing was changed.",
      filePath: options.filePath,
    };
  }
  if (options.tagName && options.tagName.toLowerCase() !== target.tagName) {
    return {
      found: true,
      safeToEdit: false,
      refusedSafely: true,
      reason: "I can't confirm which element this is. Nothing was changed.",
      filePath: options.filePath,
      line: target.line,
      column: target.column,
      tagName: target.tagName,
    };
  }
  if (target.repeated) {
    return {
      found: true,
      safeToEdit: false,
      repeated: true,
      refusedSafely: true,
      reason: 'This element repeats from a loop or condition. Edit its template block or data in source.',
      filePath: options.filePath,
      line: target.line,
      column: target.column,
      tagName: target.tagName,
    };
  }
  const textEditable = !target.selfClosing && target.closeStart >= target.openEnd
    && !target.hasElementChild && !target.hasExpressionChild && !target.hasTextBindingAttr;
  const textSegments = readTemplateTextRuns(parseSource, elements, elements.indexOf(target))?.map(({ text, className }) => ({ text, className }));
  const textReason = textEditable ? '' : 'Nested tags or template expressions cannot be edited as plain text.';
  const styleAttr = target.attrs.find(a => a.name === 'style');
  const inlineStyleEditable = !target.repeated && !target.attrs.some(a => a.spread || /^:style$|^v-bind:style$|^style:/.test(a.name))
    && (!styleAttr || (!styleAttr.dynamic && styleAttr.hasValue && Boolean(parseInlineDeclarations(styleAttr.value ?? ''))));
  const inlineStyles = inlineStyleEditable ? templateInlineDeclarations(styleAttr?.value) : {};
  const styleMeta = {
    inlineStyleEditable,
    ...(textSegments ? { textSegments } : {}),
    ...(Object.keys(inlineStyles).length ? { inlineStyles } : {}),
  };
  if (target.dynamicClass || !target.classAttr) {
    return {
      found: true,
      safeToEdit: false,
      refusedSafely: true,
      reason: target.dynamicClass ? "can't edit this safely: dynamic class attribute" : "can't edit this safely: no class attribute found",
      filePath: options.filePath,
      line: target.line,
      column: target.column,
      tagName: target.tagName,
      textEditable,
      textReason,
      ...styleMeta,
    };
  }
  const classNameValue = target.classAttr.value;
  if (options.className !== undefined && options.className !== null) {
    const domTokens = new Set(options.className.split(/\s+/).filter(Boolean));
    if (!classNameValue.split(/\s+/).filter(Boolean).every(token => domTokens.has(token))) {
      return {
        found: true,
        safeToEdit: false,
        refusedSafely: true,
        reason: "I can't confirm which element this is. Nothing was changed.",
        filePath: options.filePath,
        line: target.line,
        column: target.column,
        tagName: target.tagName,
        textEditable,
        textReason,
        ...styleMeta,
      };
    }
  }
  return {
    found: true,
    safeToEdit: true,
    filePath: options.filePath,
    line: target.line,
    column: target.column,
    tagName: target.tagName,
    className: classNameValue,
    textEditable,
    textReason,
    ...styleMeta,
  };
}

export function updateTemplateTailwindClass(
  options: { filePath: string; sourceText?: string; line?: number; column?: number; elementId?: string; dryRun?: boolean },
  replaceClassFn: (current: string) => { success: true; updated: string; oldToken: string; newToken: string } | { success: false; reason: string }
) {
  const originalSource = options.sourceText ?? readFileSync(options.filePath, 'utf8');
  const bom = originalSource.startsWith('\uFEFF') ? '\uFEFF' : '';
  const parseSource = originalSource.slice(bom.length);
  const target = locateTemplateElement(markers.scanTemplateElements(parseSource, options.filePath), options);
  if (!target) return { success: false as const, reason: 'The selected template element could not be found.' };
  if (target.repeated) return { success: false as const, reason: 'This element repeats from a loop. Edit its template block in source.' };
  if (target.dynamicClass || !target.classAttr) return { success: false as const, reason: 'This element has no editable static class attribute.' };
  const original = target.classAttr.value;
  const replaced = replaceClassFn(original);
  if (!replaced.success) return { success: false as const, reason: replaced.reason };
  if (replaced.updated.includes(target.classAttr.quote)) {
    return { success: false as const, reason: 'The updated class list cannot contain quotes matching its attribute delimiter.' };
  }
  const updatedParse = parseSource.slice(0, target.classAttr.valueStart) + replaced.updated + parseSource.slice(target.classAttr.valueEnd);
  return {
    success: true as const,
    oldClassName: original,
    newClassName: replaced.updated,
    oldToken: replaced.oldToken,
    newToken: replaced.newToken,
    filePath: options.filePath,
    line: target.line,
    updatedSource: options.dryRun ? bom + updatedParse : undefined,
    originalSource: options.dryRun ? originalSource : undefined,
  };
}

export function updateTemplateText(options: { filePath: string; sourceText?: string; line?: number; column?: number; elementId?: string; value: string; segments?: CanvasTextEdit; dryRun?: boolean }) {
  if (options.value.length > 2000 || /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(options.value)) {
    throw new Error('Text must be under 2,000 characters and cannot contain control characters.');
  }
  if (!options.segments && /[<{]/.test(options.value)) {
    return { success: false as const, reason: 'Template text cannot insert raw HTML tags or template expressions.' };
  }
  const originalSource = options.sourceText ?? readFileSync(options.filePath, 'utf8');
  const bom = originalSource.startsWith('\uFEFF') ? '\uFEFF' : '';
  const parseSource = originalSource.slice(bom.length);
  const elements = markers.scanTemplateElements(parseSource, options.filePath);
  const target = locateTemplateElement(elements, options);
  if (!target || target.selfClosing || target.closeStart < target.openEnd) {
    return { success: false as const, reason: 'Select a template element with plain inner text.' };
  }
  const encode = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('{', '&#123;').replaceAll('}', '&#125;');
  if (options.segments) {
    const { before, after } = options.segments;
    const runs = readTemplateTextRuns(parseSource, elements, elements.indexOf(target));
    if (!runs || runs.length !== before.length || runs.length !== after.length || after.join('') !== options.value ||
        !options.value.trim() || runs.some((run, index) => run.text !== before[index])) {
      return { success: false as const, reason: 'The formatted text changed. Select the element again.' };
    }
    let updatedParse = parseSource;
    for (let index = runs.length - 1; index >= 0; index--) {
      const run = runs[index];
      if (run.text !== after[index]) updatedParse = updatedParse.slice(0, run.start) + encode(after[index]) + updatedParse.slice(run.end);
    }
    return { success: true as const, oldValue: before.join(''), newValue: options.value, filePath: options.filePath, line: target.line,
      updatedSource: options.dryRun ? bom + updatedParse : undefined, originalSource: options.dryRun ? originalSource : undefined };
  }
  if (target.repeated || target.hasElementChild || target.hasExpressionChild || target.hasTextBindingAttr) {
    return { success: false as const, reason: 'Nested markup or template expressions stay protected.' };
  }
  const oldValue = renderTemplateText(parseSource.slice(target.openEnd, target.closeStart));
  const updatedParse = oldValue === options.value ? parseSource : parseSource.slice(0, target.openEnd) + encode(options.value) + parseSource.slice(target.closeStart);
  return {
    success: true as const,
    oldValue,
    newValue: options.value,
    filePath: options.filePath,
    line: target.line,
    updatedSource: options.dryRun ? bom + updatedParse : undefined,
    originalSource: options.dryRun ? originalSource : undefined,
  };
}

/** Safely update or add an inline CSS `style="..."` declaration inside .html, .astro, .vue, .svelte, or SSR templates. */
export function updateTemplateInlineStyle(options: {
  filePath: string;
  sourceText?: string;
  line?: number;
  column?: number;
  elementId?: string;
  property: string;
  value: string;
}) {
  const cssProperty = STYLE_PROPERTY_TO_CSS[options.property];
  if (!cssProperty) return { success: false as const, reason: `Property "${options.property}" is not supported for template inline styles.` };
  const trimmed = options.value.trim();
  if (!validInlineStyleValue(trimmed)) return { success: false as const, reason: 'Choose a valid CSS value without semicolons, braces, or quotes.' };

  const originalSource = options.sourceText ?? readFileSync(options.filePath, 'utf8');
  const bom = originalSource.startsWith('\uFEFF') ? '\uFEFF' : '';
  const parseSource = originalSource.slice(bom.length);
  const target = locateTemplateElement(markers.scanTemplateElements(parseSource, options.filePath), options);
  if (!target) return { success: false as const, reason: 'The selected template element could not be found.' };
  if (target.repeated) return { success: false as const, reason: 'This element repeats from a loop. Edit its container or data source.' };
  if (target.attrs.some(a => a.spread || /^:style$|^v-bind:style$|^style:/.test(a.name))) {
    return { success: false as const, reason: 'Dynamic style bindings stay protected. Edit styles in source.' };
  }
  const styleAttr = target.attrs.find(a => a.name === 'style');
  if (styleAttr && (styleAttr.dynamic || !styleAttr.hasValue)) {
    return { success: false as const, reason: 'This element uses a dynamic style expression.' };
  }

  const rule = parseInlineDeclarations(styleAttr?.value ?? '');
  if (!rule) return { success: false as const, reason: 'The existing inline style could not be read safely.' };
  const declarations = rule.nodes.filter((node): node is Declaration => node.type === 'decl' && node.prop.toLowerCase() === cssProperty);
  const declaration = declarations[0];
  if (declarations.length > 1 || declaration?.important) {
    return { success: false as const, reason: `The inline ${cssProperty} declarations must be resolved in source before editing.` };
  }
  const oldValue = declaration?.value ?? '';
  if (oldValue === trimmed) {
    return {
      success: true as const, changed: false, filePath: options.filePath, line: target.line,
      cssProperty, oldValue, newValue: trimmed, originalSource, updatedSource: originalSource,
    };
  }
  if (!trimmed) declaration?.remove();
  else if (declaration) declaration.value = trimmed;
  else rule.append(postcss.decl({ prop: cssProperty, value: trimmed, raws: { before: rule.nodes.length ? ' ' : '', between: ': ' } }));

  const nextStyle = rule.toString().slice(2, -1);
  let updatedParse: string;
  if (styleAttr && styleAttr.valueStart !== undefined && styleAttr.valueEnd !== undefined) {
    if (nextStyle) {
      updatedParse = parseSource.slice(0, styleAttr.valueStart) + nextStyle + parseSource.slice(styleAttr.valueEnd);
    } else {
      const trimLeading = parseSource[styleAttr.start - 1] === ' ' ? styleAttr.start - 1 : styleAttr.start;
      updatedParse = parseSource.slice(0, trimLeading) + parseSource.slice(styleAttr.end);
    }
  } else if (trimmed !== '') {
    updatedParse = parseSource.slice(0, target.tagNameEnd) + ` style="${nextStyle}"` + parseSource.slice(target.tagNameEnd);
  } else {
    updatedParse = parseSource;
  }

  return {
    success: true as const,
    changed: true,
    filePath: options.filePath,
    line: target.line,
    cssProperty,
    oldValue,
    newValue: trimmed,
    originalSource,
    updatedSource: bom + updatedParse,
  };
}

function extractTemplateScriptCode(source: string, ext: string): string {
  if (ext === '.astro') {
    const match = source.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
    return match ? match[1] : '';
  }
  const blocks: string[] = [];
  for (const match of source.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) {
    if (match[1].trim()) blocks.push(match[1]);
  }
  return blocks.join('\n');
}

function collectStringUnionOptions(typeNode: TypeNode | undefined): string[] {
  if (!typeNode || !Node.isUnionTypeNode(typeNode)) return [];
  const options: string[] = [];
  for (const member of typeNode.getTypeNodes()) {
    if (Node.isLiteralTypeNode(member)) {
      const lit = member.getLiteral();
      if (Node.isStringLiteral(lit) || Node.isNoSubstitutionTemplateLiteral(lit)) {
        options.push(lit.getLiteralText());
      }
    }
  }
  return options;
}

/** Inspect discrete Vue/Svelte/Astro component props (via TypeScript AST) and Astro interactive island directives. */
export function inspectTemplateComponentProps(options: { sourceText: string; filePath: string; line: number; column: number }) {
  const elements = markers.scanTemplateElements(options.sourceText, options.filePath, true);
  const node = elements.find(el => el.line === options.line && el.column === options.column)
    || locateTemplateElement(elements, { line: options.line, column: options.column });
  const ext = path.extname(options.filePath).toLowerCase();
  const islandDirective = ext === '.astro'
    ? node?.attrs.find(a => a.name.startsWith('client:'))?.name
    : undefined;
  const variants: Array<{ name: string; options: string[]; currentValue?: string }> = [];
  const seen = new Set<string>();
  const recordVariant = (name: string, opts: string[]) => {
    if (!name || opts.length < 2 || seen.has(name)) return;
    seen.add(name);
    const currentAttr = node?.attrs.find(a => a.name === name && !a.dynamic && a.hasValue);
    variants.push({ name, options: opts, ...(currentAttr ? { currentValue: currentAttr.value } : {}) });
  };

  if (ext === '.vue' || ext === '.svelte' || ext === '.astro') {
    const scriptCode = extractTemplateScriptCode(options.sourceText, ext);
    if (scriptCode.trim()) {
      const tsProject = new Project({
        useInMemoryFileSystem: true,
        skipAddingFilesFromTsConfig: true,
        compilerOptions: { noLib: true, noResolve: true, types: [] },
      });
      const sf = tsProject.createSourceFile('/template-script.ts', scriptCode, { overwrite: true });
      for (const propSig of sf.getDescendantsOfKind(SyntaxKind.PropertySignature)) {
        const opts = collectStringUnionOptions(propSig.getTypeNode());
        recordVariant(propSig.getName(), opts);
      }
      for (const varDecl of sf.getDescendantsOfKind(SyntaxKind.VariableDeclaration)) {
        const opts = collectStringUnionOptions(varDecl.getTypeNode());
        if (opts.length >= 2) recordVariant(varDecl.getName(), opts);
      }
    }
  }

  return {
    islandDirective,
    variants,
  };
}

/** Safely update a static string attribute / discrete component prop in .vue, .svelte, .astro, or HTML templates. */
export function updateTemplateComponentProp(options: {
  filePath: string;
  sourceText?: string;
  line: number;
  column: number;
  property: string;
  value: string;
}) {
  if (!/^[a-zA-Z][a-zA-Z0-9_-]{0,60}$/.test(options.property)) {
    return { success: false as const, reason: 'Unsupported prop name.' };
  }
  if (options.value.length > 200 || /[\u0000-\u001f"'`<>{}]/.test(options.value)) {
    return { success: false as const, reason: 'Choose a valid static string prop value.' };
  }

  const originalSource = options.sourceText ?? readFileSync(options.filePath, 'utf8');
  const bom = originalSource.startsWith('\uFEFF') ? '\uFEFF' : '';
  const parseSource = originalSource.slice(bom.length);
  const elements = markers.scanTemplateElements(parseSource, options.filePath, true);
  const target = locateTemplateElement(elements, { line: options.line, column: options.column });
  if (!target) {
    return { success: false as const, reason: 'The selected template component or element could not be found.' };
  }
  if (target.repeated) {
    return { success: false as const, reason: 'This element repeats from a loop. Edit its source directly.' };
  }
  if (target.attrs.some(a => a.spread || a.name === `:${options.property}` || a.name === `v-bind:${options.property}` || a.name === `bind:${options.property}`)) {
    return { success: false as const, reason: `Prop "${options.property}" is dynamically bound.` };
  }

  const existing = target.attrs.find(a => a.name === options.property);
  if (existing && (existing.dynamic || !existing.hasValue)) {
    return { success: false as const, reason: `Prop "${options.property}" is a dynamic or boolean shorthand attribute.` };
  }

  const oldValue = existing?.value ?? '';
  if (oldValue === options.value && existing) {
    return {
      success: true as const,
      changed: false,
      filePath: options.filePath,
      line: target.line,
      oldValue,
      newValue: options.value,
      originalSource,
      updatedSource: originalSource,
    };
  }

  let updatedParse: string;
  if (existing && existing.valueStart !== undefined && existing.valueEnd !== undefined) {
    updatedParse = parseSource.slice(0, existing.valueStart) + options.value + parseSource.slice(existing.valueEnd);
  } else {
    updatedParse = parseSource.slice(0, target.tagNameEnd) + ` ${options.property}="${options.value}"` + parseSource.slice(target.tagNameEnd);
  }

  return {
    success: true as const,
    changed: true,
    filePath: options.filePath,
    line: target.line,
    oldValue,
    newValue: options.value,
    originalSource,
    updatedSource: bom + updatedParse,
  };
}

export function scanTemplateForDraft(source: string, filePath: string) {
  return markers.scanTemplateElements(source, filePath);
}

export { path as templatePathHelper };
