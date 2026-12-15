import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { Node, Project, SyntaxKind, ts, type JsxOpeningElement, type JsxSelfClosingElement, type ObjectLiteralExpression, type SourceFile } from 'ts-morph';

type Element = JsxOpeningElement | JsxSelfClosingElement;

export const INLINE_STYLE_PROPERTY_MAP: Record<string, string> = {
  width: 'width',
  maxWidth: 'maxWidth',
  minWidth: 'minWidth',
  height: 'height',
  maxHeight: 'maxHeight',
  minHeight: 'minHeight',
  translate: 'translate',
  padding: 'padding',
  paddingTop: 'paddingTop',
  paddingRight: 'paddingRight',
  paddingBottom: 'paddingBottom',
  paddingLeft: 'paddingLeft',
  paddingInline: 'paddingInline',
  paddingBlock: 'paddingBlock',
  margin: 'margin',
  marginTop: 'marginTop',
  marginRight: 'marginRight',
  marginBottom: 'marginBottom',
  marginLeft: 'marginLeft',
  marginInline: 'marginInline',
  marginBlock: 'marginBlock',
  display: 'display',
  flexDirection: 'flexDirection',
  flexWrap: 'flexWrap',
  justifyContent: 'justifyContent',
  alignItems: 'alignItems',
  alignSelf: 'alignSelf',
  flexGrow: 'flexGrow',
  flexShrink: 'flexShrink',
  flexBasis: 'flexBasis',
  gap: 'gap',
  rowGap: 'rowGap',
  columnGap: 'columnGap',
  gridTemplateColumns: 'gridTemplateColumns',
  gridTemplateRows: 'gridTemplateRows',
  aspectRatio: 'aspectRatio',
  fontSize: 'fontSize',
  fontWeight: 'fontWeight',
  fontFamily: 'fontFamily',
  fontStyle: 'fontStyle',
  lineHeight: 'lineHeight',
  letterSpacing: 'letterSpacing',
  textTransform: 'textTransform',
  textDecoration: 'textDecoration',
  overflowWrap: 'overflowWrap',
  alignment: 'textAlign',
  textColor: 'color',
  backgroundColor: 'backgroundColor',
  backgroundImage: 'backgroundImage',
  borderRadius: 'borderRadius',
  roundedTl: 'borderTopLeftRadius',
  roundedTr: 'borderTopRightRadius',
  roundedBr: 'borderBottomRightRadius',
  roundedBl: 'borderBottomLeftRadius',
  borderWidth: 'borderWidth',
  borderTopWidth: 'borderTopWidth',
  borderRightWidth: 'borderRightWidth',
  borderBottomWidth: 'borderBottomWidth',
  borderLeftWidth: 'borderLeftWidth',
  borderStyle: 'borderStyle',
  borderColor: 'borderColor',
  boxShadow: 'boxShadow',
  opacity: 'opacity',
  overflow: 'overflow',
  position: 'position',
  zIndex: 'zIndex',
  top: 'top',
  right: 'right',
  bottom: 'bottom',
  left: 'left',
  inset: 'inset',
  cursor: 'cursor',
  objectFit: 'objectFit',
  objectPosition: 'objectPosition',
};

const DANGEROUS_CSS_PATTERN = /(?:;|[{}]|\/\*|\*\/|\\|expression\s*\(|@import|-moz-binding|javascript\s*:|url\s*\()/i;

export function validInlineStyleValue(value: string): boolean {
  if (typeof value !== 'string' || value.length > 160) return false;
  if (value === '') return true;
  if (/[\u0000-\u001f\u007f"']/.test(value)) return false;
  return !DANGEROUS_CSS_PATTERN.test(value);
}

export function inspectInlineStyle(element: Element): {
  editable: boolean;
  reason: string;
  styles: Record<string, string>;
  objectLiteral?: ObjectLiteralExpression;
} {
  if (element.getAttributes().some(Node.isJsxSpreadAttribute)) {
    return { editable: false, reason: 'This element receives spread properties. Edit styles in source.', styles: {} };
  }
  const styleAttrs = element.getAttributes().filter(
    attr => Node.isJsxAttribute(attr) && attr.getNameNode().getText() === 'style'
  );
  if (styleAttrs.length > 1) {
    return { editable: false, reason: 'Duplicate style attributes cannot be edited safely.', styles: {} };
  }
  const attr = styleAttrs[0];
  if (!attr || !Node.isJsxAttribute(attr)) {
    return { editable: true, reason: '', styles: {} };
  }
  const init = attr.getInitializer();
  const expr = init && Node.isJsxExpression(init) ? init.getExpression() : undefined;
  if (!expr || !Node.isObjectLiteralExpression(expr)) {
    return { editable: false, reason: 'Inline style comes from a variable or helper expression.', styles: {} };
  }
  const styles: Record<string, string> = {};
  for (const prop of expr.getProperties()) {
    if (!Node.isPropertyAssignment(prop)) {
      return { editable: false, reason: 'Spread or shorthand properties inside style={{...}} cannot be edited safely.', styles: {} };
    }
    const nameNode = prop.getNameNode();
    const key = Node.isIdentifier(nameNode) ? nameNode.getText() : Node.isStringLiteral(nameNode) ? nameNode.getLiteralValue() : '';
    const val = prop.getInitializer();
    if (!key || !val) {
      return { editable: false, reason: 'Computed keys in style={{...}} are protected.', styles: {} };
    }
    if (Node.isStringLiteral(val)) {
      styles[key] = val.getLiteralValue();
    } else if (Node.isNumericLiteral(val)) {
      styles[key] = val.getText();
    } else {
      return { editable: false, reason: `Style property "${key}" uses a dynamic expression.`, styles: {} };
    }
  }
  return { editable: true, reason: '', styles, objectLiteral: expr };
}

function findTargetElement(sourceFile: SourceFile, line?: number, column?: number, elementId?: string) {
  const elements = [
    ...sourceFile.getDescendantsOfKind(SyntaxKind.JsxOpeningElement),
    ...sourceFile.getDescendantsOfKind(SyntaxKind.JsxSelfClosingElement),
  ];
  return elements.find(element => {
    const idAttr = element.getAttribute('id');
    if (elementId && idAttr && Node.isJsxAttribute(idAttr)) {
      const init = idAttr.getInitializer();
      if (init && Node.isStringLiteral(init) && init.getLiteralValue() === elementId) return true;
    }
    if (elementId) return false;
    if (column !== undefined && line !== undefined) {
      const pos = sourceFile.getLineAndColumnAtPos(element.getStart());
      return pos.line === line && pos.column === column;
    }
    return line !== undefined && element.getStartLineNumber() === line;
  });
}

export function applyStaticInlineStyle(options: {
  filePath: string;
  sourceText?: string;
  line?: number;
  column?: number;
  elementId?: string;
  property: string;
  value: string;
  dryRun?: boolean;
  guardElement?: (element: Element, project: Project) => string | undefined;
}) {
  const cssProperty = INLINE_STYLE_PROPERTY_MAP[options.property];
  if (!cssProperty) {
    return { success: false as const, reason: `Property "${options.property}" is not supported for inline CSS edits.` };
  }
  const trimmed = options.value.trim();
  if (!validInlineStyleValue(trimmed)) {
    return { success: false as const, reason: 'Choose a valid CSS value without semicolons, braces, or quotes.' };
  }

  const originalSource = options.sourceText ?? readFileSync(options.filePath, 'utf8');
  const bom = originalSource.startsWith('\uFEFF') ? '\uFEFF' : '';
  const parseSource = originalSource.slice(bom.length);

  const project = new Project({
    useInMemoryFileSystem: true,
    skipAddingFilesFromTsConfig: true,
    compilerOptions: { noLib: true, noResolve: true, jsx: ts.JsxEmit.ReactJSX, types: [] },
  });
  const ext = path.extname(options.filePath).toLowerCase() === '.jsx' ? '.jsx' : '.tsx';
  const sourceFile = project.createSourceFile(`/inline${ext}`, parseSource, { overwrite: true });
  const target = findTargetElement(sourceFile, options.line, options.column, options.elementId);
  if (!target) {
    return { success: false as const, reason: 'The selected source element could not be found.' };
  }
  const guardReason = options.guardElement?.(target, project);
  if (guardReason) {
    return { success: false as const, reason: guardReason };
  }

  const inspected = inspectInlineStyle(target);
  if (!inspected.editable) {
    return { success: false as const, reason: inspected.reason };
  }

  const oldValue = inspected.styles[cssProperty] ?? '';
  if (oldValue === trimmed) {
    return {
      success: true as const,
      changed: false,
      filePath: options.filePath,
      line: target.getStartLineNumber(),
      cssProperty,
      oldValue,
      newValue: trimmed,
      originalSource,
      updatedSource: originalSource,
    };
  }

  if (inspected.objectLiteral) {
    const existingProp = inspected.objectLiteral.getProperties().find(
      prop => Node.isPropertyAssignment(prop) && (
        (Node.isIdentifier(prop.getNameNode()) ? prop.getNameNode().getText() : prop.getName().replace(/^['"]|['"]$/g, '')) === cssProperty
      )
    );
    if (trimmed === '') {
      existingProp?.remove();
      if (!inspected.objectLiteral.getProperties().length) {
        const attr = inspected.objectLiteral.getFirstAncestorByKind(SyntaxKind.JsxAttribute);
        attr?.remove();
      }
    } else {
      const literalText = JSON.stringify(trimmed);
      if (existingProp && Node.isPropertyAssignment(existingProp)) {
        existingProp.setInitializer(literalText);
      } else {
        inspected.objectLiteral.addPropertyAssignment({ name: cssProperty, initializer: literalText });
      }
    }
  } else if (trimmed !== '') {
    target.addAttribute({ name: 'style', initializer: `{{ ${cssProperty}: ${JSON.stringify(trimmed)} }}` });
  }

  const updatedParse = sourceFile.getFullText();
  const diags = project.getProgram().compilerObject.getSyntacticDiagnostics(sourceFile.compilerNode);
  if (diags.length > 0) {
    return { success: false as const, reason: 'The updated inline style did not produce valid JSX.' };
  }
  return {
    success: true as const,
    changed: true,
    filePath: options.filePath,
    line: target.getStartLineNumber(),
    cssProperty,
    oldValue,
    newValue: trimmed,
    originalSource,
    updatedSource: bom + updatedParse,
  };
}

/** Resolve read-only CSS Module rules referenced by `className={styles.foo}` inside projectRoot. */
export function inspectCssModuleUsage(
  sourceFile: SourceFile,
  element: Element,
  projectRoot?: string,
  actualFilePath?: string
): { cssModuleClass?: string; cssModuleFile?: string; cssModuleDeclarations?: Record<string, string> } | undefined {
  const classAttr = element.getAttribute('className');
  if (!classAttr || !Node.isJsxAttribute(classAttr)) return;
  const init = classAttr.getInitializer();
  const expr = init && Node.isJsxExpression(init) ? init.getExpression() : undefined;
  if (!expr) return;

  let bindingName = '';
  let memberName = '';
  if (Node.isPropertyAccessExpression(expr) && Node.isIdentifier(expr.getExpression())) {
    bindingName = expr.getExpression().getText();
    memberName = expr.getName();
  } else if (Node.isElementAccessExpression(expr) && Node.isIdentifier(expr.getExpression())) {
    const arg = expr.getArgumentExpression();
    if (arg && Node.isStringLiteral(arg)) {
      bindingName = expr.getExpression().getText();
      memberName = arg.getLiteralValue();
    }
  }
  if (!bindingName || !memberName) return;

  const decl = sourceFile.getImportDeclarations().find(item => {
    const mod = item.getModuleSpecifierValue();
    return /\.module\.(?:css|scss)$/i.test(mod) && item.getDefaultImport()?.getText() === bindingName;
  });
  if (!decl) return;

  const specifier = decl.getModuleSpecifierValue();
  if (!projectRoot || !specifier.startsWith('.')) {
    return { cssModuleClass: `${bindingName}.${memberName}`, cssModuleFile: specifier };
  }

  try {
    const rootReal = realpathSync(projectRoot);
    const sourceDir = path.dirname(actualFilePath || sourceFile.getFilePath());
    const candidate = path.resolve(sourceDir, specifier);
    const info = lstatSync(candidate);
    if (!info.isFile() || info.isSymbolicLink() || info.size > 512 * 1024) {
      return { cssModuleClass: `${bindingName}.${memberName}`, cssModuleFile: specifier };
    }
    const resolvedCss = realpathSync(candidate);
    const rel = path.relative(rootReal, resolvedCss);
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return;
    const css = readFileSync(resolvedCss, 'utf8');
    const escaped = memberName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const ruleMatch = css.match(new RegExp(`\\.${escaped}\\s*\\{([^}]*)\\}`));
    const declarations: Record<string, string> = {};
    if (ruleMatch) {
      for (const pair of ruleMatch[1].split(';')) {
        const colon = pair.indexOf(':');
        if (colon <= 0) continue;
        const prop = pair.slice(0, colon).trim();
        const val = pair.slice(colon + 1).trim();
        if (prop && val) declarations[prop] = val;
      }
    }
    return {
      cssModuleClass: memberName,
      cssModuleFile: rel.replace(/\\/g, '/'),
      ...(Object.keys(declarations).length ? { cssModuleDeclarations: declarations } : {}),
    };
  } catch {
    return { cssModuleClass: `${bindingName}.${memberName}`, cssModuleFile: specifier };
  }
}
