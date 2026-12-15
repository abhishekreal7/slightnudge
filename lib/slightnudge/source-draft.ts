import { perfSync } from './perf-stages';
import { lucideIconName } from './icon-identity';
import { componentTextBinding } from './component-props';
import { crossFileTextPatches, validateComponentDependencies, type ComponentDependency } from './component-ownership';
import { openIconLibrary } from './icon-library';
import { isActionElement, isMappedLink } from './link-identity';
import { isIconElement, isLucideIcon, iconAttributes } from './icon-source';
import { actionAttribute } from './link-source';
import { isImageElement, isNextImage } from './image-identity';
import { motionHtmlTag } from './motion-identity';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { Project, SyntaxKind, Node } from 'ts-morph';
import { readDraftSource, createPendingSourceEdit } from './edit-history';
import { editableClassLiteral, isConcatenatedClassLiteral, inspectElement, editableTextChild, readEditableTextSegments, readElementTextSegments, isElementInsideLoop, isComponentUsedMultipleTimes, isStaticRangeInput, type InspectOptions } from './ast-nudger';
import { inspectTemplateElement, isTemplateSourceFile, readTemplateTextRuns, renderTemplateText, scanTemplateForDraft, templateClassLiterals, templateInlineDeclarations } from './template-source';
import { inspectInlineStyle } from './inline-style';
import { findProjectRoot, verifyTailwindClass, compileScopedProjectClasses } from './tailwind-verifier';
import { changedSliderThumbUtilities } from './slider-thumb';
import { INLINE_DRAFT_PROPERTIES, type CanvasInlineLayout, type CanvasItemText, type CanvasRenderPatch } from './source-canvas-contract';
import { renderJsxText, renderJsxAttribute } from './jsx-text';
import { listDataBinding, listDataText } from './list-data';

function createDraftProject(): Project {
  return new Project({
    useInMemoryFileSystem: true,
    skipAddingFilesFromTsConfig: true,
    compilerOptions: { noLib: true, noResolve: true, types: [] },
  });
}

function stripBom(text: string): string {
  return text.startsWith('\uFEFF') ? text.slice(1) : text;
}

function changedInlineLayout(before: Record<string, string>, after: Record<string, string>, jsx = false): CanvasInlineLayout | undefined {
  const changed: CanvasInlineLayout = {};
  for (const [key, property] of Object.entries(INLINE_DRAFT_PROPERTIES)) {
    const name = jsx ? key : property;
    const previous = before[name] ?? '', next = after[name] ?? '';
    if (previous === next) continue;
    const normalize = (value: string) => jsx && key !== 'fontWeight' && key !== 'lineHeight' && /^-?\d+(?:\.\d+)?$/.test(value) ? `${value}px` : value;
    changed[property] = { before: normalize(previous), after: normalize(next) };
  }
  return Object.keys(changed).length ? changed : undefined;
}

export function assertSourceRevision(source: string, expected?: string) {
  if (expected !== undefined && createHash('sha256').update(stripBom(source)).digest('hex') !== expected) {
    throw new Error('The source changed outside this preview. Reselect the element in the current source.');
  }
}

function buildLineStarts(text: string): number[] {
  const starts = [0];
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 10) starts.push(i + 1);
  }
  return starts;
}

function lineColAtPos(starts: number[], pos: number): { line: number; column: number } {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= pos) lo = mid;
    else hi = mid - 1;
  }
  return { line: lo + 1, column: pos - starts[lo] + 1 };
}

async function renderTemplateDraft(filePath: string, before: string, after: string, root = process.cwd()) {
  const beforeParse = stripBom(before), afterResultParse = stripBom(after);
  const beforeEls = scanTemplateForDraft(beforeParse, filePath);
  const afterEls = scanTemplateForDraft(afterResultParse, filePath);
  if (beforeEls.length !== afterEls.length || beforeEls.some((element, index) =>
    element.tagName !== afterEls[index].tagName || element.id !== afterEls[index].id)) {
    throw new Error('The template draft no longer matches its source elements.');
  }
  const beforeRev = createHash('sha256').update(beforeParse).digest('hex');
  const afterRev = createHash('sha256').update(afterResultParse).digest('hex');
  const sourcePath = path.relative(root, filePath).split(path.sep).join('/');
  if (sourcePath.startsWith('../') || path.isAbsolute(sourcePath)) throw new Error('The draft target is outside its project.');
  const projectRoot = findProjectRoot(filePath);
  const renderPatches: CanvasRenderPatch[] = [];
  const spanTextOwnedByParent = new Set<number>();
  const literalText = (source: string, element: typeof beforeEls[number]) => !element.selfClosing && element.closeStart >= element.openEnd &&
    !element.hasElementChild && !element.hasExpressionChild ? renderTemplateText(source.slice(element.openEnd, element.closeStart)) : undefined;
  for (let i = 0; i < beforeEls.length; i++) {
    const oldEl = beforeEls[i], newEl = afterEls[i];
    const oldClass = oldEl.classAttr?.value, newClass = newEl.classAttr?.value;
    const oldStyle = oldEl.attrs.find(a => a.name === 'style')?.value;
    const newStyle = newEl.attrs.find(a => a.name === 'style')?.value;
    const ownsOwnText = !spanTextOwnedByParent.has(oldEl.openEnd);
    const oldText = ownsOwnText ? literalText(beforeParse, oldEl) : undefined;
    const newText = ownsOwnText ? literalText(afterResultParse, newEl) : undefined;
    const oldRuns = readTemplateTextRuns(beforeParse, beforeEls, i);
    const beforeTextSegments = oldRuns?.map(({ text, className }) => ({ text, className }));
    const textSegments = readTemplateTextRuns(afterResultParse, afterEls, i)?.map(({ text, className }) => ({ text, className }));
    const segmentsChanged = beforeTextSegments && textSegments && (beforeTextSegments.length !== textSegments.length ||
      beforeTextSegments.some((part, index) => part.text !== textSegments[index].text));
    if (segmentsChanged) oldRuns?.forEach(run => { if (run.className !== null) spanTextOwnedByParent.add(run.start); });
    if (oldClass === newClass && oldText === newText && oldStyle === newStyle && !segmentsChanged) continue;
    let css = '';
    if (oldClass !== newClass && newClass) css = await compileScopedProjectClasses(newClass, projectRoot, { path: sourcePath, line: oldEl.line, column: oldEl.column, elementId: oldEl.id });
    renderPatches.push({
      before: { path: sourcePath, line: oldEl.line, column: oldEl.column, revision: beforeRev, elementId: oldEl.id },
      after: { path: sourcePath, line: newEl.line, column: newEl.column, revision: afterRev, elementId: newEl.id },
      ...(oldClass !== newClass ? { className: newClass, beforeClassName: oldClass } : {}),
      ...(oldText !== newText ? { text: newText, beforeText: oldText } : {}),
      ...(segmentsChanged ? { textSegments, beforeTextSegments, preserveTextSpans: true } : {}),
      inlineLayout: oldStyle !== newStyle ? changedInlineLayout(templateInlineDeclarations(oldStyle), templateInlineDeclarations(newStyle)) : undefined,
      css,
    });
  }
  const sourceTargets = beforeEls.map((el, i) => ({
    before: { line: el.line, column: el.column },
    after: { line: afterEls[i].line, column: afterEls[i].column },
    tag: el.tagName,
  }));
  return { changed: true as const, renderPatches, sourceTargets };
}

/** Keep baseline source identities stable across text, style and sibling moves. */
export function prepareDraftTarget(options: InspectOptions & { sourceRevision?: string }, parentId?: string, scope: { repositoryId?: string; root?: string; structural?: boolean; text?: boolean; textSpan?: boolean; inlineStyle?: boolean; image?: boolean; action?: boolean; icon?: boolean; component?: boolean; listData?: boolean; directGuard?: ComponentDependency } = {}) {
  const parent = parentId ? readDraftSource(parentId, options.filePath, scope.repositoryId) : undefined;
  const before = parent?.before ?? readFileSync(options.filePath, 'utf8');
  const after = parent?.after ?? before;
  assertSourceRevision(before, options.sourceRevision);
  if (isTemplateSourceFile(options.filePath)) {
    const originalNodes = scanTemplateForDraft(stripBom(before), options.filePath);
    const draftNodes = after === before ? originalNodes : scanTemplateForDraft(stripBom(after), options.filePath);
    const index = originalNodes.findIndex(node => options.elementId ? node.id === options.elementId
      : node.line === options.line && (options.column === undefined || node.column === options.column) && (!options.tagName || node.tagName === options.tagName));
    const draftNode = draftNodes[index];
    if (!draftNode || originalNodes.length !== draftNodes.length || originalNodes[index].tagName !== draftNode.tagName ||
        originalNodes[index].id !== draftNode.id) throw new Error('The selected template element changed. Select it again.');
    const inspected = inspectTemplateElement({ ...options, line: draftNode.line, column: draftNode.column, sourceText: after, className: undefined });
    if (!inspected.found || (scope.text ? !inspected.textEditable && !(scope.textSpan && inspected.textSegments) : !inspected.safeToEdit && !(scope.inlineStyle && inspected.inlineStyleEditable))) {
      throw new Error((scope.text ? inspected.textReason : inspected.reason) || 'This template target cannot be edited safely.');
    }
    const target = { ...options, line: inspected.line, column: inspected.column, sourceText: after, className: undefined, dryRun: true };
    return {
      target,
      async create(createOptions: Parameters<typeof createPendingSourceEdit>[0], renderOnly = false) {
        if (createOptions.before === createOptions.after && !renderOnly) return { changed: false as const };
        const { renderPatches, sourceTargets } = await renderTemplateDraft(createOptions.filePath, before, createOptions.after, scope.root);
        if (renderOnly) return { changed: true as const, renderPatches, sourceTargets };
        const clean = before === createOptions.after;
        if (clean) return { changed: true as const, draftClean: true, renderPatches: [], id: undefined, filePath: createOptions.filePath, summary: createOptions.summary, oldValue: createOptions.oldValue, newValue: createOptions.newValue, newClassName: createOptions.newClassName, oldClassName: createOptions.oldClassName, line: createOptions.line };
        const oldClasses = new Set(templateClassLiterals(stripBom(before), createOptions.filePath));
        const newClasses = new Set(templateClassLiterals(stripBom(createOptions.after), createOptions.filePath));
        return {
          ...createPendingSourceEdit({ ...createOptions, draft: true, before, previewType: 'reorder', summary: 'Save visual draft', addedTokens: [...newClasses].filter(t => !oldClasses.has(t)), removedTokens: undefined, elementId: undefined, tagName: undefined, column: undefined }),
          sourceTargets, renderPatches, summary: createOptions.summary, oldValue: createOptions.oldValue, newValue: createOptions.newValue, newClassName: createOptions.newClassName, oldClassName: createOptions.oldClassName,
        };
      },
    };
  }
  const beforeParse = stripBom(before);
  const afterParse = stripBom(after);
  const beforeStarts = buildLineStarts(beforeParse);
  const draftStarts = buildLineStarts(afterParse);
  const project = perfSync('ast-project', createDraftProject);
  const original = perfSync('ast-parse', () => project.createSourceFile('/original.tsx', beforeParse, { overwrite: true }));
  const draft = perfSync('ast-parse', () => project.createSourceFile('/draft.tsx', afterParse, { overwrite: true }));
  const openings = (file: typeof original) => [...file.getDescendantsOfKind(SyntaxKind.JsxOpeningElement), ...file.getDescendantsOfKind(SyntaxKind.JsxSelfClosingElement)].sort((a, b) => a.getStart() - b.getStart());
  const baseNodes = openings(original), currentNodes = openings(draft);
  const sameTarget = (a: typeof baseNodes[number], b: typeof baseNodes[number] | undefined) => Boolean(b && (a.getTagNameNode().getText() === b.getTagNameNode().getText() || isLucideIcon(a) && isLucideIcon(b)));
  const identity = baseNodes.map((_, index) => index);
  const draftOrder = parent?.sourceOrder || identity;
  const validPermutation = (order: number[]) => order.length === baseNodes.length && new Set(order).size === baseNodes.length && order.every(index => Number.isInteger(index) && index >= 0 && index < baseNodes.length);
  const validPhysicalOrder = (order: number[], nodes: typeof baseNodes) => {
    if (order.length !== baseNodes.length || new Set(order).size !== baseNodes.length || !order.every(index => Number.isInteger(index) && index >= 0 && index < nodes.length)) return false;
    const mapped = new Set(order);
    return nodes.every((node, index) => mapped.has(index) || node.getTagNameNode().getText() === 'span');
  };
  if (!validPhysicalOrder(draftOrder, currentNodes)) throw new Error('The saved draft identities cannot be matched safely.');
  const draftNodes = draftOrder.map(index => currentNodes[index]);
  if (currentNodes.length < baseNodes.length || baseNodes.some((node, index) => !sameTarget(node, draftNodes[index]))) throw new Error('The draft structure cannot be matched safely.');
  const index = baseNodes.findIndex(node => {
    if (options.elementId) {
      const attr = node.getAttribute('id');
      const value = attr && Node.isJsxAttribute(attr) ? attr.getInitializer() : undefined;
      return !!value && Node.isStringLiteral(value) && value.getLiteralValue() === options.elementId;
    }
    const pos = lineColAtPos(beforeStarts, node.getStart());
    return pos.line === options.line && pos.column === options.column && (!options.tagName || node.getTagNameNode().getText() === options.tagName || options.tagName === 'img' && isNextImage(node) || options.tagName === 'a' && isMappedLink(node) || options.tagName === 'svg' && isLucideIcon(node) || motionHtmlTag(node) === options.tagName);
  });
  if (index < 0) throw new Error('Select an element with an exact source mapping.');
  const node = draftNodes[index];
  const position = lineColAtPos(draftStarts, node.getStart());
  const target = { ...options, line: position.line, column: position.column, sourceText: after, className: undefined, dryRun: true };
  const inspected = inspectElement(target);
  if ((scope.action || scope.text || scope.textSpan) && (isElementInsideLoop(node) || isComponentUsedMultipleTimes(node, project))) throw new Error('This source element is shared or generated. Edit its provider in source.');
  const ownedAction = scope.action && isActionElement(node) || scope.icon && isIconElement(node);
  const ownedComponent = scope.component;
  const classlessImage = scope.image && isImageElement(node) && !isElementInsideLoop(node) && !isComponentUsedMultipleTimes(node, project);
  const ownedListData = scope.listData && scope.directGuard && listDataBinding(node);
  const ownedTextSpan = Boolean(scope.textSpan && inspected.found && readElementTextSegments(node));
  const ownedInlineStyle = Boolean(scope.inlineStyle && inspected.found && !inspected.repeated && inspected.inlineStyleEditable);
  if (!scope.structural && !classlessImage && !ownedAction && !ownedComponent && !ownedListData && !ownedTextSpan && !ownedInlineStyle && (!inspected.found || (scope.text ? !inspected.textEditable : !inspected.safeToEdit))) throw new Error((scope.text ? inspected.textReason : inspected.reason) || 'This draft target cannot be edited safely.');
  // Validate the complete resulting class delta at Save, including earlier edits.
  const classes = (file: typeof original) => new Set(openings(file).flatMap(element => {
    const attr = element.getAttribute('className');
    const value = attr && Node.isJsxAttribute(attr) ? attr.getInitializer() : undefined;
    return editableClassLiteral(value)?.getLiteralValue().split(/\s+/).filter(Boolean) ?? [];
  }));
  return {
    target,
    async create(options: Parameters<typeof createPendingSourceEdit>[0], renderOnly = false, permutation?: number[], extra?: { spanInsertions: { index: number; count: number }[] }) {
      if (options.before === options.after && !renderOnly) return { changed: false as const };
      const afterResultParse = stripBom(options.after);
      const resultFile = perfSync('ast-parse', () => project.createSourceFile('/result.tsx', afterResultParse, { overwrite: true }));
      if (permutation && !validPermutation(permutation)) throw new Error('The new source order cannot be matched safely.');
      const physicalNodes = openings(resultFile);
      const addedNodes = physicalNodes.length - currentNodes.length;
      const insertions = extra?.spanInsertions ?? [];
      if (addedNodes !== insertions.reduce((total, { count }) => total + count, 0) ||
          addedNodes > 0 && permutation || insertions.some(({ index, count }) =>
            !Number.isInteger(index) || index < 0 || index > currentNodes.length || !Number.isInteger(count) || count < 1)) {
        throw new Error('The reordered draft structure cannot be matched safely.');
      }
      // Insertion indexes refer to the source before any of the spans were added.
      const shiftedOrder = addedNodes > 0
        ? draftOrder.map(idx => insertions.reduce((shifted, { index, count }) => idx >= index ? shifted + count : shifted, idx))
        : draftOrder;
      const resultOrder = permutation ? shiftedOrder.map(idx => permutation[idx]) : shiftedOrder;
      const dependencies = [...(parent?.componentDependencies || []), ...(options.componentDependencies || []), ...(scope.directGuard ? [scope.directGuard] : [])];
      const guards = [...new Map(dependencies.filter(record => record.singleUse).map(record => [record.singleUse!.name, record])).values()];
      const componentDependencies = dependencies.filter(record => !record.singleUse);
      if (componentDependencies.length) {
        if (resultOrder.some((value, index) => value !== index)) throw new Error('Save component prop changes before rearranging their caller.');
        validateComponentDependencies(componentDependencies, {}, { root: scope.root || process.cwd(), caller: options.filePath });
      }
      if (!validPhysicalOrder(resultOrder, physicalNodes)) throw new Error('The reordered draft structure cannot be matched safely.');
      const resultNodes = resultOrder.map(idx => physicalNodes[idx]);
      if (baseNodes.some((node, index) => !sameTarget(node, resultNodes[index]))) throw new Error('The reordered draft structure cannot be matched safely.');
      const resultStarts = buildLineStarts(afterResultParse);
      const sourceTargets = baseNodes.map((node, index) => ({
        before: lineColAtPos(beforeStarts, node.getStart()),
        after: lineColAtPos(resultStarts, resultNodes[index].getStart()),
        tag: isNextImage(node) ? 'img' : isMappedLink(node) ? 'a' : isLucideIcon(node) ? 'svg' : motionHtmlTag(node) || node.getTagNameNode().getText(),
      }));
      const renderPatches: CanvasRenderPatch[] = [];
      const sourcePath = path.relative(scope.root || process.cwd(), options.filePath).split(path.sep).join('/');
      if (sourcePath.startsWith('../') || path.isAbsolute(sourcePath)) throw new Error('The draft target is outside its project.');
      const beforeRevision = createHash('sha256').update(beforeParse).digest('hex');
      const afterRevision = createHash('sha256').update(afterResultParse).digest('hex');
      const location = (index: number, saved = false) => ({
        path: sourcePath,
        ...(saved ? sourceTargets[index].after : sourceTargets[index].before),
        revision: saved ? afterRevision : beforeRevision,
      });
      const children = (element: typeof node) => {
        if (Node.isJsxSelfClosingElement(element)) return [];
        const parent = element.getParent();
        return Node.isJsxElement(parent) ? parent.getJsxChildren().flatMap<typeof node>(child => Node.isJsxElement(child) ? [child.getOpeningElement()] : Node.isJsxSelfClosingElement(child) ? [child] : []) : [];
      };
      const literalClass = (element: typeof node) => {
        const attribute = element.getAttribute('className');
        return editableClassLiteral(attribute && Node.isJsxAttribute(attribute) ? attribute.getInitializer() : undefined);
      };
      const literalAttributes = (element: typeof node): Record<string, string | null> => {
        if (isIconElement(element)) return iconAttributes(element);
        if (isActionElement(element)) return Object.fromEntries((element.getTagNameNode().getText() === 'button' ? ['type', 'disabled'] : ['href', 'target', 'rel']).map(name => [name, actionAttribute(element, name)]));
        if (!['img', 'source'].includes(element.getTagNameNode().getText()) && !isNextImage(element)) return {};
        return Object.fromEntries(['src', 'alt', 'srcSet'].map(name => { const attr = element.getAttribute(name) || (name === 'srcSet' ? element.getAttribute('srcset') : undefined); const initial = attr && Node.isJsxAttribute(attr) ? attr.getInitializer() : undefined; const expression = initial && Node.isJsxExpression(initial) ? initial.getExpression() : initial; return [name, expression && Node.isStringLiteral(expression) ? initial && Node.isStringLiteral(initial) ? renderJsxAttribute(initial.getText()) : expression.getLiteralValue() : null]; }));
      };
      const componentTargets = new Set(componentDependencies.filter(record => record.instance && record.definition === sourcePath).map(record => record.nativeIndex));
      const listLabels = new Set<Node>();
      if (scope.repositoryId) for (const [index, element] of baseNodes.entries()) {
        if (componentTargets.has(index)) continue;
        const oldList = listDataBinding(element), newList = oldList && listDataBinding(resultNodes[index]);
        if (!oldList || !newList || oldList.rows.length !== newList.rows.length || oldList.prefix !== newList.prefix ||
            oldList.suffix !== newList.suffix || oldList.decorated !== newList.decorated) continue;
        for (const [itemIndex, row] of oldList.rows.entries()) {
          const next = newList.rows[itemIndex], before = row.map(listDataText), after = next.map(listDataText);
          if (before.length !== after.length || before.every((value, i) => value === after[i])) continue;
          const oldLabel = row[0].label, newLabel = next[0].label;
          let labelLocations: CanvasItemText['labelLocations'];
          if (oldLabel || newLabel) {
            const labelIndex = oldLabel ? baseNodes.indexOf(oldLabel) : -1;
            if (!oldLabel || !newLabel || resultNodes[labelIndex] !== newLabel) throw new Error('The item label moved to a different source element.');
            labelLocations = [location(labelIndex), location(labelIndex, true)];
            listLabels.add(oldLabel);
            listLabels.add(newLabel);
          }
          renderPatches.push({ before: { ...location(index), itemIndex }, after: { ...location(index, true), itemIndex },
            itemText: { before, after, prefix: oldList.prefix, suffix: oldList.suffix, labelLocations, ...(oldList.decorated ? { decorated: true } : {}) } });
        }
      }
      const literalText = (element: typeof node) => {
        if (listLabels.has(element)) return undefined;
        const binding = componentTextBinding(element); if (binding) return binding.value;
        const parent = element.getParent(); if (!Node.isJsxElement(parent)) return undefined;
        if (!Node.isJsxOpeningElement(element)) return undefined;
        const child = editableTextChild(element); if (!child) return undefined;
        const mixed = children(element).length > 0;
        if (Node.isJsxText(child)) {
          const rendered = renderJsxText(child.getFullText());
          return mixed || isActionElement(element) ? rendered.trim() : rendered;
        }
        const value = Node.isJsxExpression(child) ? child.getExpression() : undefined;
        if (value && Node.isStringLiteral(value)) return mixed ? value.getLiteralValue().trim() : value.getLiteralValue();
      };
      const projectRoot = findProjectRoot(options.filePath);
      const spanTextOwnedByParent = new Set<number>();
      const spansRebuiltByParent = new Set<number>();
      for (let index = 0; index < baseNodes.length; index++) {
        if (componentTargets.has(index) || spansRebuiltByParent.has(index)) continue;
        const oldLiteral = literalClass(baseNodes[index]), newLiteral = literalClass(resultNodes[index]);
        const oldClass = oldLiteral?.getLiteralValue(), newClass = newLiteral?.getLiteralValue();
        const classChanged = oldClass !== newClass;
        const classArgument = classChanged && (Node.isCallExpression(oldLiteral?.getParent()) || Node.isPropertyAssignment(oldLiteral?.getParent()) || Node.isCallExpression(newLiteral?.getParent()) || Node.isPropertyAssignment(newLiteral?.getParent()));
        // Even an exact runtime match can hide classes removed by a merge.
        if (classArgument && (!isConcatenatedClassLiteral(oldLiteral) || !isConcatenatedClassLiteral(newLiteral))) {
          throw new Error('This class helper may merge or reorder classes. Its result cannot be verified on the canvas. Edit it in source.');
        }
        const oldIcon = lucideIconName(baseNodes[index]), newIcon = lucideIconName(resultNodes[index]);
        const library = oldIcon && newIcon && oldIcon !== newIcon ? openIconLibrary(scope.root || process.cwd()) : undefined;
        const iconClasses = (element: typeof node, classes: string[]) => {
          const attr = element.getAttribute('className'); const init = attr && Node.isJsxAttribute(attr) ? attr.getInitializer() : undefined;
          const expression = init && Node.isJsxExpression(init) ? init.getExpression() : init;
          if (attr && (!expression || !Node.isStringLiteral(expression))) throw new Error('This icon’s classes come from code.');
          const authored = expression && Node.isStringLiteral(expression) ? expression.getLiteralValue() : '';
          return [...new Set([...classes, ...authored.split(/\s+/).filter(Boolean)])].join(' ');
        };
        const oldShape = library?.shape(oldIcon!), newShape = library?.shape(newIcon!);
        const icon = oldShape && newShape ? { before: oldShape, after: newShape, beforeClassName: iconClasses(baseNodes[index], oldShape.classes), afterClassName: iconClasses(resultNodes[index], newShape.classes) } : undefined;
        const beforeValues = literalAttributes(baseNodes[index]), afterValues = literalAttributes(resultNodes[index]);
        const attributes = Object.fromEntries(Object.entries(afterValues).filter(([name, value]) => value !== beforeValues[name]));
        const beforeAttributes = Object.fromEntries(Object.keys(attributes).map(name => [name, beforeValues[name]]));
        const ownsOwnText = !spanTextOwnedByParent.has(index);
        const oldText = ownsOwnText ? literalText(baseNodes[index]) : undefined;
        const newText = ownsOwnText ? literalText(resultNodes[index]) : undefined;
        const beforeChildren = children(baseNodes[index]).map(child => baseNodes.indexOf(child)).filter(idx => idx >= 0);
        const afterChildren = children(resultNodes[index]).map(child => resultNodes.indexOf(child)).filter(idx => idx >= 0);
        const previousChildren = children(draftNodes[index]).map(child => draftNodes.indexOf(child)).filter(idx => idx >= 0);
        const reordered = beforeChildren.join(',') !== afterChildren.join(',') || beforeChildren.join(',') !== previousChildren.join(',');
        const hasSyntheticSpanChild = children(baseNodes[index]).some(child => !baseNodes.includes(child))
          || children(resultNodes[index]).some(child => !resultNodes.includes(child));
        const authoredSegments = !hasSyntheticSpanChild && !reordered && beforeChildren.length > 0
          ? readEditableTextSegments(baseNodes[index]) : undefined;
        const preserveTextSpans = Boolean(authoredSegments);
        const oldSegments = hasSyntheticSpanChild ? readElementTextSegments(baseNodes[index]) : authoredSegments;
        const newSegments = hasSyntheticSpanChild ? readElementTextSegments(resultNodes[index])
          : preserveTextSpans ? readEditableTextSegments(resultNodes[index]) : undefined;
        const textSegmentsChanged = Boolean(
          oldSegments && newSegments
          && (oldSegments.length !== newSegments.length || oldSegments.some((seg, segIndex) =>
            seg.text !== newSegments[segIndex].text || seg.lineBreak !== newSegments[segIndex].lineBreak ||
              !preserveTextSpans && seg.className !== newSegments[segIndex].className))
        );
        if (textSegmentsChanged) beforeChildren.forEach(child => {
          if (preserveTextSpans) spanTextOwnedByParent.add(child);
          // The parent patch now carries both the text and classes of these spans.
          else spansRebuiltByParent.add(child);
        });
        const styleChanged = baseNodes[index].getAttribute('style')?.getText() !== resultNodes[index].getAttribute('style')?.getText();
        if (!icon && oldClass === newClass && oldText === newText && !reordered && !Object.keys(attributes).length && !textSegmentsChanged && !styleChanged) continue;
        const inlineLayout = styleChanged ? changedInlineLayout(inspectInlineStyle(baseNodes[index]).styles, inspectInlineStyle(resultNodes[index]).styles, true) : undefined;
        const idAttribute = baseNodes[index].getAttribute('id'); const idValue = idAttribute && Node.isJsxAttribute(idAttribute) ? idAttribute.getInitializer() : undefined;
        const elementId = idValue && Node.isStringLiteral(idValue) ? idValue.getLiteralValue() : undefined;
        let css = '';
        for (const utility of (newClass || '').split(/\s+/).filter(token => token && !(oldClass || '').split(/\s+/).includes(token))) {
          const compiled = await verifyTailwindClass(utility, projectRoot);
          if (!compiled.verified) throw new Error(compiled.error || `Cannot render ${utility} in the project.`);
          if (oldClass === newClass || !newClass) {
            css += (compiled.layer ? `@layer ${compiled.layer} {\n${compiled.css || ''}\n}` : compiled.css || '') + '\n';
          }
        }
        const sliderThumb = oldClass && newClass && classChanged && !classArgument && isStaticRangeInput(baseNodes[index]) && isStaticRangeInput(resultNodes[index])
          ? changedSliderThumbUtilities(oldClass, newClass) : [];
        if (oldClass !== newClass && newClass) css = await compileScopedProjectClasses(newClass, projectRoot, { ...location(index), elementId }, sliderThumb);
        if (textSegmentsChanged && newSegments) {
          const oldSegmentTokens = new Set((oldSegments || []).flatMap(seg => (seg.className || '').split(/\s+/).filter(Boolean)));
          const addedSegmentTokens = new Set(newSegments.flatMap(seg => (seg.className || '').split(/\s+/).filter(token => token && !oldSegmentTokens.has(token))));
          for (const utility of addedSegmentTokens) {
            const compiled = await verifyTailwindClass(utility, projectRoot);
            if (!compiled.verified) throw new Error(compiled.error || `Cannot render ${utility} in the project.`);
            css += (compiled.layer ? `@layer ${compiled.layer} {\n${compiled.css || ''}\n}` : compiled.css || '') + '\n';
          }
        }
        // A text-only draft does not own the class attribute. Animation and
        // widget runtimes may add classes after hydration; replay/verification
        // must preserve those unless this draft actually changes the classes.
        renderPatches.push({
          icon, nextImage: isNextImage(baseNodes[index]) || undefined, attributes, beforeAttributes, inlineLayout, css, sliderThumb: sliderThumb.length ? sliderThumb : undefined,
          before: { ...location(index), elementId }, after: { ...location(index, true), elementId },
          className: classChanged ? newClass : undefined,
          beforeClassName: classChanged ? oldClass : undefined,
          classArgument: classArgument || undefined,
          text: !textSegmentsChanged && oldText !== newText ? newText : undefined,
          beforeText: !textSegmentsChanged && oldText !== newText ? oldText : undefined,
          ...(textSegmentsChanged ? { textSegments: newSegments, beforeTextSegments: oldSegments, preserveTextSpans: preserveTextSpans || undefined } : {}),
          ...(reordered ? { order: afterChildren.map(index => location(index)), orderAfter: afterChildren.map(index => location(index, true)), beforeOrder: beforeChildren.map(index => location(index)) } : {}),
        });
      }
      const oldClasses = classes(original), newClasses = classes(resultFile);
      const cross = componentDependencies.length ? crossFileTextPatches(scope.root || process.cwd(), options.filePath, before, options.after,componentDependencies) : { patches: [], dependencies: [] };
      renderPatches.push(...cross.patches);
      const savedDependencies = [...cross.dependencies, ...guards];
      if(savedDependencies.length>32)throw new Error('Save this set of changes before editing more.');
      if (renderOnly) return { changed: true as const, renderPatches, sourceTargets };
      const clean = before === options.after;
      if (clean) return { changed: true as const, draftClean: true, renderPatches: [], id: undefined, filePath: options.filePath, summary: options.summary, oldValue: options.oldValue, newValue: options.newValue, newClassName: options.newClassName, oldClassName: options.oldClassName, line: options.line };
      return { ...createPendingSourceEdit({ ...options, componentDependencies: savedDependencies, draft: true, sourceOrder: resultOrder, before, previewType: 'reorder',
        summary: 'Save visual draft', addedTokens: [...newClasses].filter(token => !oldClasses.has(token)), removedTokens: undefined,
        // Batch Undo uses an exact full-file snapshot rather than one target's tokens.
        elementId: undefined, tagName: undefined, column: undefined,
      }), sourceTargets, renderPatches, summary: options.summary, oldValue: options.oldValue, newValue: options.newValue, newClassName: options.newClassName, oldClassName: options.oldClassName };
    },
  };
}

export async function readRenderableDraft(id: string, filePath: string, scope: { repositoryId?: string; root?: string } = {}) {
  const pending = readDraftSource(id, filePath, scope.repositoryId);
  if (isTemplateSourceFile(filePath)) return renderTemplateDraft(filePath, pending.before, pending.after, scope.root);
  const beforeParse = stripBom(pending.before);
  const project = perfSync('ast-project', createDraftProject);
  const source = perfSync('ast-parse', () => project.createSourceFile('/source.tsx', beforeParse, { overwrite: true }));
  const node = [...source.getDescendantsOfKind(SyntaxKind.JsxOpeningElement), ...source.getDescendantsOfKind(SyntaxKind.JsxSelfClosingElement)].sort((a, b) => a.getStart() - b.getStart())[0];
  if (!node) throw new Error('The draft has no source elements.');
  const position = lineColAtPos(buildLineStarts(beforeParse), node.getStart());
  const prepared = prepareDraftTarget({ filePath, ...position, tagName: node.getTagNameNode().getText() }, id, { ...scope, structural: true });
  return prepared.create({ ...pending, filePath }, true);
}
