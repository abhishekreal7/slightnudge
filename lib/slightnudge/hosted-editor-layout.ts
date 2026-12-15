import { ts } from 'ts-morph';
import { sizePrefixes, type WidthResizeProperty } from '../editor/geometry/resize-plan';
import { nudgeElement, updateStaticTailwindClass } from './ast-nudger';
import type { HostedLayoutEdit } from './hosted-editor-contract';
import { INLINE_LAYOUT_PROPERTIES, type CanvasLocator, type CanvasRenderPatch } from './source-canvas-contract';
import { inspectTranslation } from './translation';

const widthProperties = ['width', 'maxWidth', 'flexBasis'] as const;

export function readHostedClassName(source: string, target: CanvasLocator): string | undefined {
  const file = ts.createSourceFile(target.path, source.replace(/^\uFEFF/, ''), ts.ScriptTarget.Latest, false, ts.ScriptKind.TSX);
  const start = file.getPositionOfLineAndCharacter(target.line - 1, target.column - 1);
  const find = (node: ts.Node): string | undefined => {
    if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && node.getStart(file) === start) {
      const attribute = node.attributes.properties.find(attr => ts.isJsxAttribute(attr) && attr.name.getText(file) === 'className');
      if (!attribute || !ts.isJsxAttribute(attribute) || !attribute.initializer) return undefined;
      const value = ts.isJsxExpression(attribute.initializer) ? attribute.initializer.expression : attribute.initializer;
      return value && ts.isStringLiteral(value) ? value.text : undefined;
    }
    return ts.forEachChild(node, find);
  };
  return find(file);
}

function widthTokens(classes: string, property: WidthResizeProperty) {
  const prefix = sizePrefixes[property] + '-';
  return classes.split(/\s+/).filter(token => token.split(':').at(-1)?.replace(/^!/, '').startsWith(prefix));
}

export function supportedHostedWidth(classes: string, property: WidthResizeProperty) {
  const tokens = widthTokens(classes, property);
  return tokens.length <= 1 && tokens.every(token => !token.includes(':') && !token.includes('!'));
}

export function hostedLayoutPatch(target: CanvasLocator, beforeClassName: string, className: string): CanvasRenderPatch | undefined {
  if (beforeClassName === className) return;
  const inlineLayout: NonNullable<CanvasRenderPatch['inlineLayout']> = {};
  for (const property of widthProperties) {
    const [before] = widthTokens(beforeClassName, property);
    const [after] = widthTokens(className, property);
    if (before === after) continue;
    const value = after?.match(/\[(\d+(?:\.\d+)?px)\]$/)?.[1];
    if (!value || !supportedHostedWidth(beforeClassName, property) || !supportedHostedWidth(className, property)) throw new Error('The saved width is incompatible with this staging preview.');
    inlineLayout[INLINE_LAYOUT_PROPERTIES[property]] = { before: '', after: value };
  }
  const before = inspectTranslation(beforeClassName).position;
  const after = inspectTranslation(className).position;
  let css: string | undefined;
  if (before && after && (before.x !== after.x || before.y !== after.y)) {
    inlineLayout.translate = { before: '', after: `${after.x}px ${after.y}px` };
    // The draft's pixel translation is applied directly in the preview while
    // the compiled project may still supply its old Tailwind transform.
    const file = JSON.stringify(target.path);
    css = `[data-source-file=${file}][data-source-line="${target.line}"][data-source-column="${target.column}"]{transform:none!important}`;
  }
  if (!Object.keys(inlineLayout).length) return;
  return { before: target, after: target, beforeClassName, className, inlineLayout, css };
}

export function stageHostedLayout(source: string, target: CanvasLocator, baselineClasses: string, layout: HostedLayoutEdit) {
  const options = { filePath: target.path, line: target.line, column: target.column, elementId: target.elementId, sourceText: source, dryRun: true };
  if (layout.kind === 'resize') {
    const classes = readHostedClassName(source, target);
    if (classes === undefined || !supportedHostedWidth(classes, layout.property)) {
      return { success: false as const, reason: 'This width uses responsive or overlapping rules.' };
    }
  }
  const result = layout.kind === 'move'
    ? nudgeElement({ ...options, direction: 'right', translation: { x: layout.x, y: layout.y } })
    : updateStaticTailwindClass({ ...options, property: layout.property, value: `${sizePrefixes[layout.property]}-[${layout.width}px]` });
  if (!result.success || result.updatedSource === undefined) return { success: false as const, reason: result.success ? 'Could not verify the moved or resized source.' : result.reason };
  const classes = readHostedClassName(result.updatedSource, target);
  if (classes === undefined) return { success: false as const, reason: 'The edited layout lost its static source mapping.' };
  hostedLayoutPatch(target, baselineClasses, classes);
  return { success: true as const, source: result.updatedSource };
}
