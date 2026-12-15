import { layoutUtility, type LayoutProperty } from '../editor/geometry/layout-resize';
import { isSizeUtility, sizePrefixes, type SizeProperty } from '../editor/geometry/resize-plan';
import path from 'node:path';
import { readFileSync, writeFileSync } from 'node:fs';
import { perfSync } from './perf-stages';
import { appearanceValue, gradientPattern, shadowPattern, parseGradient, parseShadow } from './appearance-values';
import { isActionElement, isMappedLink } from './link-identity';
import { isLucideIcon } from './icon-identity';
import { motionHtmlTag } from './motion-identity';
import { isNextImage } from './image-identity';
import { renderJsxText } from './jsx-text';
import { planSliderThumb, type SliderThumbValues } from './slider-thumb';
import { INSERTABLE_ELEMENT_PRESETS, type InsertableElementPreset } from './insert-presets';
import { INLINE_SPAN_STYLE_PROPERTIES, type CanvasTextSegment } from './source-canvas-contract';
export { INSERTABLE_ELEMENT_PRESETS, type InsertableElementPreset };
import { Project, SyntaxKind, Node, JsxOpeningElement, JsxSelfClosingElement, StringLiteral } from 'ts-morph';
import { applyStaticInlineStyle, inspectCssModuleUsage, inspectInlineStyle } from './inline-style';
import { inspectTemplateElement, isTemplateSourceFile, updateTemplateInlineStyle, updateTemplateTailwindClass, updateTemplateText } from './template-source';
import { translatedClasses, type Translation } from './translation';
import {
  TAILWIND_SPACING_SCALE,
  getNextSpacingValue,
  computeNudgedClass,
} from './nudge-calculator';

export { TAILWIND_SPACING_SCALE, getNextSpacingValue, computeNudgedClass };

let sharedInMemoryAstProject: Project | null = null;
let sharedInMemoryAstSeq = 0;

function getSharedInMemoryAstProject(): Project {
  if (!sharedInMemoryAstProject) {
    sharedInMemoryAstProject = new Project({
      useInMemoryFileSystem: true,
      skipAddingFilesFromTsConfig: true,
      compilerOptions: { noLib: true, noResolve: true, types: [] },
    });
  }
  return sharedInMemoryAstProject;
}

function openAstSourceFile(
  filePath: string,
  sourceText: string | undefined,
  dryRun: boolean
) {
  const inMemory = sourceText !== undefined || dryRun;
  if (inMemory) {
    const project = perfSync('ast-project', () => getSharedInMemoryAstProject());
    const text = sourceText ?? readFileSync(filePath, 'utf8');
    const ext = filePath.endsWith('.jsx') ? '.jsx' : filePath.endsWith('.js') ? '.js' : '.tsx';
    const virtualPath = `/__sn_ast_${++sharedInMemoryAstSeq}${ext}`;
    const sourceFile = perfSync('ast-parse', () => project.createSourceFile(virtualPath, text));
    return {
      project,
      sourceFile,
      dispose() {
        try { project.removeSourceFile(sourceFile); } catch {}
      },
    };
  }
  const project = perfSync('ast-project', () => new Project({
    skipAddingFilesFromTsConfig: true,
    compilerOptions: { noLib: true, noResolve: true, types: [] },
  }));
  const sourceFile = perfSync('ast-parse', () => project.addSourceFileAtPath(filePath));
  return { project, sourceFile, dispose() {} };
}

export function renderedSourceTag(element: JsxOpeningElement | JsxSelfClosingElement) {
  return isNextImage(element) ? 'img' : isMappedLink(element) ? 'a' : isLucideIcon(element) ? 'svg'
    : motionHtmlTag(element) || element.getTagNameNode().getText();
}

function hasParseDiagnostics(sourceText: string): boolean {
  const project = getSharedInMemoryAstProject();
  const virtualPath = `/__sn_parse_${++sharedInMemoryAstSeq}.tsx`;
  const testFile = project.createSourceFile(virtualPath, sourceText);
  try {
    const diagnostics = (testFile.compilerNode as unknown as { parseDiagnostics?: unknown[] }).parseDiagnostics;
    return Boolean(diagnostics && diagnostics.length > 0);
  } finally {
    try { project.removeSourceFile(testFile); } catch {}
  }
}

export interface NudgeOptions {
  sourceText?: string;
  filePath: string;
  line?: number;
  column?: number;
  elementId?: string;
  direction: 'right' | 'left' | 'up' | 'down';
  stepSize?: 'normal' | 'big';
  breakpoint?: string; // e.g. '' (base), 'sm', 'md', 'lg', 'xl', '2xl'
  dryRun?: boolean;
  translation?: Translation;
}

export interface NudgeResult {
  success: boolean;
  refusedSafely: boolean;
  reason?: string;
  oldClass?: string;
  newClass?: string;
  oldClassNameValue?: string;
  newClassNameValue?: string;
  filePath: string;
  line?: number;
  updatedSource?: string;
  originalSource?: string;
}

/**
 * Checks whether an AST node is located within a component that is used in multiple places.
 */
export function isComponentUsedMultipleTimes(targetNode: JsxOpeningElement | JsxSelfClosingElement, project: Project): boolean {
  const sourceFile = targetNode.getSourceFile();
  const jsxElements = [
    ...sourceFile.getDescendantsOfKind(SyntaxKind.JsxOpeningElement),
    ...sourceFile.getDescendantsOfKind(SyntaxKind.JsxSelfClosingElement),
  ];

  // 1. Check if target element itself is a custom component (starts with capital letter)
  const tagName = targetNode.getTagNameNode().getText();
  if (/^[A-Z]/.test(tagName) && !isNextImage(targetNode) && !isMappedLink(targetNode) && !isLucideIcon(targetNode) && !motionHtmlTag(targetNode)) {
    let usageCount = 0;
    for (const el of jsxElements) {
      if (el.getTagNameNode().getText() === tagName) {
        usageCount++;
      }
    }
    if (usageCount > 1) {
      return true;
    }
  }

  // 2. Check enclosing function / component declaration
  let current: Node | undefined = targetNode.getParent();
  let enclosingComponentName: string | undefined;

  while (current) {
    if (Node.isFunctionDeclaration(current)) {
      enclosingComponentName = current.getName();
      break;
    } else if (Node.isVariableDeclaration(current)) {
      enclosingComponentName = current.getName();
      break;
    }
    current = current.getParent();
  }

  if (enclosingComponentName && /^[A-Z]/.test(enclosingComponentName)) {
    let usageCount = 0;
    for (const el of jsxElements) {
      if (el.getTagNameNode().getText() === enclosingComponentName) {
        usageCount++;
      }
    }
    if (usageCount > 1) {
      return true;
    }
  }

  return false;
}

/**
 * Detects whether an AST node is located inside a .map() or other loops.
 */
export function isElementInsideLoop(node: Node): boolean {
  let current: Node | undefined = node.getParent();
  while (current) {
    if (Node.isCallExpression(current)) {
      const expr = current.getExpression();
      if (Node.isPropertyAccessExpression(expr)) {
        const name = expr.getName();
        if (['map', 'flatMap', 'forEach', 'filter', 'reduce'].includes(name)) {
          return true;
        }
      }
    }
    if (
      Node.isForStatement(current) ||
      Node.isForOfStatement(current) ||
      Node.isForInStatement(current) ||
      Node.isWhileStatement(current) ||
      Node.isDoStatement(current)
    ) {
      return true;
    }
    current = current.getParent();
  }
  return false;
}

export interface TextSourceAnalysis {
  textEditable: boolean;
  isProp: boolean;
  propName?: string;
  reason?: string;
}

/** Find a single direct label without replacing any JSX siblings. */
export function editableTextChild(target: JsxOpeningElement) {
  const parent = target.getParent();
  if (!Node.isJsxElement(parent)) return undefined;
  const children = parent.getJsxChildren().filter(child => !Node.isJsxText(child) || !child.containsOnlyTriviaWhiteSpaces());
  if (children.length === 1) return children[0];
  const inlineTag = (child: Node) => Node.isJsxElement(child) ? child.getOpeningElement().getTagNameNode().getText()
    : Node.isJsxSelfClosingElement(child) ? child.getTagNameNode().getText() : '';
  const isInline = (child: Node) => /^(br|span|strong|em|b|i|small|wbr)$/.test(inlineTag(child));
  if (motionHtmlTag(target) === 'div') {
    const [label, ...siblings] = children;
    const staticLabel = label && (Node.isJsxText(label) || Node.isJsxExpression(label) && Node.isStringLiteral(label.getExpression()));
    if (staticLabel && inlineTag(siblings[0]) === 'br' && siblings.every(isInline)) return label;
  }
  const labels = children.filter(child => Node.isJsxText(child) || Node.isJsxExpression(child));
  if (labels.length !== 1) return undefined;
  const tagName = target.getTagNameNode().getText();
  if (isActionElement(target)) return labels[0];
  if (/^(h[1-6]|p|span|label|div)$/.test(tagName) && children.every(child => child === labels[0] || isInline(child))) return labels[0];
}

export function analyzeElementText(targetNode: JsxOpeningElement | JsxSelfClosingElement): TextSourceAnalysis {
  if (Node.isJsxSelfClosingElement(targetNode)) {
    return {
      textEditable: false,
      isProp: false,
      reason: 'This self-closing element has no editable text.',
    };
  }

  const jsxElement = targetNode.getParent();
  if (!Node.isJsxElement(jsxElement)) {
    return {
      textEditable: false,
      isProp: false,
      reason: 'Select a text element with a stable source mapping.',
    };
  }

  const children = jsxElement.getJsxChildren();
  const meaningful = children.filter((child) => !Node.isJsxText(child) || !child.containsOnlyTriviaWhiteSpaces());

  if (meaningful.length === 0) {
    return {
      textEditable: false,
      isProp: false,
      reason: 'This element has no text content.',
    };
  }

  // Find enclosing function/component parameter names
  let current: Node | undefined = targetNode.getParent();
  const propNames = new Set<string>();

  while (current) {
    if (Node.isFunctionDeclaration(current) || Node.isArrowFunction(current) || Node.isFunctionExpression(current)) {
      const params = current.getParameters();
      if (params.length > 0) {
        const firstParam = params[0];
        const nameNode = firstParam.getNameNode();
        if (Node.isObjectBindingPattern(nameNode)) {
          for (const el of nameNode.getElements()) {
            const name = el.getName();
            if (name) propNames.add(name);
          }
        } else if (Node.isIdentifier(nameNode)) {
          propNames.add(nameNode.getText());
        }
      }
      break;
    }
    current = current.getParent();
  }

  // Check if any child expression references a prop
  for (const child of meaningful) {
    if (Node.isJsxExpression(child)) {
      const expr = child.getExpression();
      if (expr) {
        if (Node.isIdentifier(expr)) {
          const id = expr.getText();
          if (propNames.has(id)) {
            return {
              textEditable: false,
              isProp: true,
              propName: id,
              reason: `This text comes from prop '${id}' and cannot be edited directly. Nothing was changed.`,
            };
          }
        }
        if (Node.isPropertyAccessExpression(expr)) {
          const propName = expr.getName();
          return {
            textEditable: false,
            isProp: true,
            propName,
            reason: `This text comes from prop '${propName}' and cannot be edited directly. Nothing was changed.`,
          };
        }
      }
    }
  }

  const singleChild = editableTextChild(targetNode);
  if (!singleChild) {
    return {
      textEditable: false,
      isProp: false,
      reason: 'Select a single static text label to edit.',
    };
  }

  if (Node.isJsxText(singleChild)) {
    return {
      textEditable: true,
      isProp: false,
    };
  }

  if (Node.isJsxExpression(singleChild)) {
    const expr = singleChild.getExpression();
    if (expr && Node.isStringLiteral(expr)) {
      return {
        textEditable: true,
        isProp: false,
      };
    }
    if (expr && Node.isIdentifier(expr)) {
      const id = expr.getText();
      return {
        textEditable: false,
        isProp: true,
        propName: id,
        reason: `This text comes from prop '${id}' and cannot be edited directly. Nothing was changed.`,
      };
    }
    return {
      textEditable: false,
      isProp: false,
      reason: 'This text is generated dynamically and cannot be edited safely.',
    };
  }

  return {
    textEditable: false,
    isProp: false,
    reason: 'This text is generated dynamically and cannot be edited safely.',
  };
}

/**
 * Nudge an element's Tailwind class safely using ts-morph.
 * Never rewrites the whole file. Modifies only the single className string literal.
 */
export function nudgeElement(options: NudgeOptions): NudgeResult {
  const { filePath, line, column, elementId, direction, stepSize = 'normal', breakpoint = '', dryRun = false } = options;

  if (options.sourceText !== undefined && !dryRun) throw new Error('Draft source is read-only until Save.');
  if (options.translation && isTemplateSourceFile(filePath)) {
    const translation = options.translation;
    const inspected = inspectTemplateElement(options);
    if (!inspected.inlineStyleEditable || ['translate', 'transform', 'rotate', 'scale'].some(name => inspected.inlineStyles?.[name])) {
      return { success: false, refusedSafely: true, reason: 'Resolve the existing template transform before moving this element.', filePath };
    }
    const changed = updateTemplateTailwindClass({ ...options, dryRun: true }, current => {
      try { return { success: true, updated: translatedClasses(current, translation), oldToken: '', newToken: '' }; }
      catch (error) { return { success: false, reason: error instanceof Error ? error.message : 'This movement cannot be prepared safely.' }; }
    });
    if (!changed.success) return { ...changed, refusedSafely: true, filePath };
    if (!dryRun && changed.updatedSource !== undefined && changed.updatedSource !== changed.originalSource) writeFileSync(filePath, changed.updatedSource);
    return { success: true, refusedSafely: false, filePath, line: changed.line,
      oldClass: changed.oldClassName, newClass: changed.newClassName,
      oldClassNameValue: changed.oldClassName, newClassNameValue: changed.newClassName,
      originalSource: dryRun ? changed.originalSource : undefined, updatedSource: dryRun ? changed.updatedSource : undefined };
  }
  const input = options.sourceText ?? readFileSync(filePath, 'utf8');
  const bom = input.startsWith('\uFEFF') ? '\uFEFF' : '';
  const ast = openAstSourceFile(filePath, dryRun ? input.slice(bom.length) : undefined, dryRun);
  try {
  const { project, sourceFile } = ast;

  // 1. Locate the JSX element by line number or element ID
  const jsxElements = [
    ...sourceFile.getDescendantsOfKind(SyntaxKind.JsxOpeningElement),
    ...sourceFile.getDescendantsOfKind(SyntaxKind.JsxSelfClosingElement),
  ];

  let targetElement: JsxOpeningElement | JsxSelfClosingElement | undefined;

  if (elementId) {
    for (const el of jsxElements) {
      const idAttr = el.getAttribute('id');
      if (idAttr && Node.isJsxAttribute(idAttr)) {
        const init = idAttr.getInitializer();
        if (init && Node.isStringLiteral(init) && init.getLiteralValue() === elementId) {
          targetElement = el;
          break;
        }
      }
    }
  }

  if (!targetElement && column !== undefined) {
    targetElement = jsxElements.find((el) => {
      const pos = sourceFile.getLineAndColumnAtPos(el.getStart());
      return pos.line === line && pos.column === column;
    });
  }

  if (!targetElement && column === undefined && line !== undefined) {
    for (const el of jsxElements) {
      const startLine = el.getStartLineNumber();
      if (startLine === line) {
        targetElement = el;
        break;
      }
    }
  }

  if (!targetElement) {
    return {
      success: false,
      refusedSafely: true,
      reason: `can't edit this safely: element not found at ${line ? `line ${line}` : `id ${elementId}`}`,
      filePath,
    };
  }

  // 2. Safety Check: Loop and Component used in several places
  if (isElementInsideLoop(targetElement)) {
    return {
      success: false,
      refusedSafely: true,
      reason: "This element repeats from a list, so one edit would change every copy. Nothing was changed.",
      filePath,
      line: targetElement.getStartLineNumber(),
    };
  }

  if (isComponentUsedMultipleTimes(targetElement, project)) {
    return {
      success: false,
      refusedSafely: true,
      reason: "can't edit this safely: component used in several places",
      filePath,
      line: targetElement.getStartLineNumber(),
    };
  }

  // 3. Inspect className attribute
  const classAttr = targetElement.getAttribute('className');
  if (!classAttr || !Node.isJsxAttribute(classAttr)) {
    return {
      success: false,
      refusedSafely: true,
      reason: "can't edit this safely: no className attribute found",
      filePath,
      line: targetElement.getStartLineNumber(),
    };
  }

  const initializer = classAttr.getInitializer();
  if (!initializer) {
    return {
      success: false,
      refusedSafely: true,
      reason: "can't edit this safely: empty className attribute",
      filePath,
      line: targetElement.getStartLineNumber(),
    };
  }

  // Safety Check: Variable or Expression/Condition
  const stringLiteralNode = editableClassLiteral(initializer);
  if (!stringLiteralNode && Node.isJsxExpression(initializer)) {
    const expr = initializer.getExpression();
    if (!expr) {
      return {
        success: false,
        refusedSafely: true,
        reason: "can't edit this safely: empty JSX expression in className",
        filePath,
        line: targetElement.getStartLineNumber(),
      };
    }

    // Call expressions (cn, clsx), conditionals, logical binary expressions
    if (Node.isCallExpression(expr)) {
      return {
        success: false,
        refusedSafely: true,
        reason: "can't edit this safely: class built from a condition (call expression)",
        filePath,
        line: targetElement.getStartLineNumber(),
      };
    }

    if (Node.isConditionalExpression(expr) || Node.isBinaryExpression(expr)) {
      return {
        success: false,
        refusedSafely: true,
        reason: "can't edit this safely: class built from a condition",
        filePath,
        line: targetElement.getStartLineNumber(),
      };
    }

    if (Node.isIdentifier(expr) || Node.isTemplateExpression(expr)) {
      return {
        success: false,
        refusedSafely: true,
        reason: "can't edit this safely: class built from a variable",
        filePath,
        line: targetElement.getStartLineNumber(),
      };
    }

    // If it's a string literal inside JSX expression `{ "ml-2" }`
    if (!Node.isStringLiteral(expr)) {
      return {
        success: false,
        refusedSafely: true,
        reason: "can't edit this safely: non-static className expression",
        filePath,
        line: targetElement.getStartLineNumber(),
      };
    }
  }

  if (!stringLiteralNode) {
    return {
      success: false,
      refusedSafely: true,
      reason: "can't edit this safely: dynamic className",
      filePath,
      line: targetElement.getStartLineNumber(),
    };
  }

  const rawValue = stringLiteralNode.getLiteralValue();
  const originalSource = sourceFile.getFullText();

  // 4. Compute updated class safely
  const marginAxis = direction === 'left' || direction === 'right' ? 'ml' : 'mt';
  const scope = breakpoint ? `${breakpoint}:` : '';
  const scopedTokens = rawValue.split(/\s+/).filter(Boolean).filter(token => scope ? token.startsWith(scope) && !token.slice(scope.length).includes(':') : !token.includes(':')).map(token => token.slice(scope.length));
  const relevantMargins = scopedTokens.filter(token => new RegExp(marginAxis === 'ml' ? '^!?-?(?:m|mx|ml|ms|me)-' : '^!?-?(?:m|my|mt)-').test(token));
  if (!options.translation && (relevantMargins.length > 1 || relevantMargins.some(token => !new RegExp(`^-?${marginAxis}-[0-9.]+$`).test(token)))) {
    return { success: false, refusedSafely: true, reason: 'This spacing uses automatic, custom, or overlapping margins. Adjust it in source before using Move. Nothing was changed.', filePath, line: targetElement.getStartLineNumber() };
  }
  if (options.translation && targetElement.getAttribute('style')) return { success: false, refusedSafely: true, reason: 'Inline styles need to be resolved before this element can be moved. Nothing was changed.', filePath };
  let computed: { oldClass?: string; newClass: string; newClassName: string };
  try {
    if (options.translation) {
      const classes = translatedClasses(rawValue, options.translation);
      computed = { oldClass: rawValue, newClass: classes, newClassName: classes };
    } else {
      computed = computeNudgedClass({ currentClassName: rawValue, direction, stepSize, breakpoint });
    }
  } catch (error) { return { success: false, refusedSafely: true, reason: error instanceof Error ? error.message : 'This movement cannot be prepared safely.', filePath }; }

  // 5. Apply the edit strictly to the string literal node ONLY
  const literalStart = stringLiteralNode.getStart();
  const literalEnd = stringLiteralNode.getEnd();
  const replacement = serializeClassLiteral(stringLiteralNode, computed.newClassName);
  if (!replacement) return { success: false, refusedSafely: true, reason: 'The updated className cannot be represented safely.', filePath };
  const updatedSource = bom + originalSource.slice(0, literalStart) + replacement + originalSource.slice(literalEnd);
  if (!dryRun && updatedSource !== input) project.getFileSystem().writeFileSync(sourceFile.getFilePath(), updatedSource);

  return {
    success: true,
    refusedSafely: false,
    oldClass: computed.oldClass,
    newClass: computed.newClass,
    oldClassNameValue: rawValue,
    newClassNameValue: computed.newClassName,
    filePath,
    line: targetElement.getStartLineNumber(),
    updatedSource: options.dryRun ? updatedSource : undefined,
    originalSource: options.dryRun ? input : undefined,
  };
  } finally {
    ast.dispose();
  }
}

export interface InspectOptions {
  sourceText?: string;
  filePath: string;
  line?: number;
  column?: number;
  elementId?: string;
  tagName?: string;
  className?: string;
  rect?: { top: number; left: number; width: number; height: number };
  clickedRect?: { top: number; left: number; width: number; height: number };
}

export interface InspectResult {
  found: boolean;
  safeToEdit: boolean;
  repeated?: boolean;
  refusedSafely?: boolean;
  reason?: string;
  filePath: string;
  line?: number;
  column?: number;
  tagName?: string;
  className?: string;
  partialClassName?: boolean;
  textEditable?: boolean;
  textSegments?: CanvasTextSegment[];
  textReason?: string;
  propSource?: string;
  inlineStyleEditable?: boolean;
  inlineStyles?: Record<string, string>;
  cssModuleClass?: string;
  cssModuleFile?: string;
  cssModuleDeclarations?: Record<string, string>;
}

function resolveCvaVariantCall(expression: Node) {
  if (!Node.isCallExpression(expression)) return undefined;
  const callee = expression.getExpression();
  if (!Node.isIdentifier(callee)) return undefined;
  const decls = callee.getSymbol()?.getDeclarations();
  const variable = decls?.length === 1 && Node.isVariableDeclaration(decls[0]) ? decls[0] : undefined;
  if (!variable || variable.getVariableStatement()?.getDeclarationKind() !== 'const') return undefined;
  const init = variable.getInitializer();
  if (!init || !Node.isCallExpression(init)) return undefined;
  const initCallee = init.getExpression();
  if (!Node.isIdentifier(initCallee)) return undefined;
  const helperName = initCallee.getText();
  if (!['cva', 'tv'].includes(helperName)) return undefined;
  const sourceFile = expression.getSourceFile();
  const isImported = sourceFile.getImportDeclarations().some(d =>
    !d.isTypeOnly() &&
    ['class-variance-authority', 'tailwind-variants'].includes(d.getModuleSpecifierValue()) &&
    d.getNamedImports().some(n => !n.isTypeOnly() && (n.getAliasNode() || n.getNameNode()).getText() === helperName)
  );
  if (!isImported) return undefined;

  // 1) Prefer per-call `className: "..."` or `class: "..."` override in the variant options object.
  const firstArg = expression.getArguments()[0];
  if (firstArg && Node.isObjectLiteralExpression(firstArg)) {
    const classProp = firstArg.getProperties().find(
      p => Node.isPropertyAssignment(p) && ['className', 'class'].includes(p.getName())
    );
    const val = classProp && Node.isPropertyAssignment(classProp) ? classProp.getInitializer() : undefined;
    if (val && Node.isStringLiteral(val)) return { literal: val, mode: 'override' as const, helperName };
  }

  // 2) Otherwise allow editing the base literal inside `cva("base ...", ...)` or `tv({ base: "..." })`
  // strictly when the variant variable is non-exported and invoked only at this element.
  if (variable.getVariableStatement()?.isExported()) return undefined;
  const symbol = callee.getSymbol()?.compilerSymbol;
  const refs = sourceFile.getDescendantsOfKind(SyntaxKind.Identifier).filter(id =>
    id !== variable.getNameNode() && id.getSymbol()?.compilerSymbol === symbol && !id.getFirstAncestorByKind(SyntaxKind.ImportSpecifier)
  );
  if (refs.length !== 1 || refs[0] !== callee) return undefined;

  if (helperName === 'cva') {
    const base = init.getArguments()[0];
    if (base && Node.isStringLiteral(base)) return { literal: base, mode: 'cva-base' as const, helperName };
  } else {
    const cfg = init.getArguments()[0];
    if (cfg && Node.isObjectLiteralExpression(cfg)) {
      const baseProp = cfg.getProperty('base');
      const val = baseProp && Node.isPropertyAssignment(baseProp) ? baseProp.getInitializer() : undefined;
      if (val && Node.isStringLiteral(val)) return { literal: val, mode: 'tv-base' as const, helperName };
    }
  }
  return undefined;
}

export function editableClassLiteral(initializer: Node | undefined): StringLiteral | undefined {
  if (Node.isStringLiteral(initializer)) return initializer;
  if (!Node.isJsxExpression(initializer)) return;
  const expression = initializer.getExpression();
  if (Node.isStringLiteral(expression)) return expression;
  if (!Node.isCallExpression(expression)) return;
  const callee = expression.getExpression();
  if (Node.isIdentifier(callee) && ['cn', 'clsx', 'twMerge'].includes(callee.getText())) {
    return expression.getArguments().find(Node.isStringLiteral);
  }
  return resolveCvaVariantCall(expression)?.literal;
}

/** Prove that replacing this argument cannot reorder or merge the other classes. */
export function isConcatenatedClassLiteral(literal: StringLiteral | undefined) {
  const parent = literal?.getParent();
  if (Node.isPropertyAssignment(parent)) {
    const propName = parent.getName();
    if (['className', 'class'].includes(propName)) {
      const call = parent.getFirstAncestorByKind(SyntaxKind.CallExpression);
      const cvaMatch = call ? resolveCvaVariantCall(call) : undefined;
      return Boolean(cvaMatch && cvaMatch.literal === literal && cvaMatch.helperName === 'cva');
    }
    return false;
  }
  const call = parent;
  if (!Node.isCallExpression(call)) return false;
  const callee = call.getExpression();
  if (Node.isIdentifier(callee) && callee.getText() === 'cva') {
    const isCvaImport = callee.getSourceFile().getImportDeclarations().some(declaration =>
      declaration.getModuleSpecifierValue() === 'class-variance-authority' && !declaration.isTypeOnly() &&
      declaration.getNamedImports().some(binding => !binding.isTypeOnly() && binding.getName() === 'cva' &&
        (binding.getAliasNode() || binding.getNameNode()).getSymbol()?.compilerSymbol === callee.getSymbol()?.compilerSymbol));
    if (isCvaImport) return true;
  }
  const isClsxImport = (callee: Node) => {
    if (!Node.isIdentifier(callee)) return false;
    const symbol = callee.getSymbol()?.compilerSymbol;
    return Boolean(symbol && callee.getSourceFile().getImportDeclarations().some(declaration =>
      declaration.getModuleSpecifierValue() === 'clsx' && !declaration.isTypeOnly()
      && (declaration.getDefaultImport()?.getSymbol()?.compilerSymbol === symbol
        || declaration.getNamedImports().some(binding => !binding.isTypeOnly() && binding.getName() === 'clsx'
          && (binding.getAliasNode() || binding.getNameNode()).getSymbol()?.compilerSymbol === symbol))));
  };
  if (isClsxImport(callee)) return true;
  if (!Node.isIdentifier(callee) || callee.getText() !== 'cn') return false;
  const definitions = callee.getSymbol()?.getDeclarations();
  const wrapper = definitions?.length === 1 ? definitions[0] : undefined;
  if (!Node.isFunctionDeclaration(wrapper) || wrapper.isAsync() || wrapper.isGenerator()) return false;
  const wrapperSymbol = callee.getSymbol()?.compilerSymbol;
  const usesWrapperAsValue = call.getSourceFile().getDescendantsOfKind(SyntaxKind.Identifier).some(identifier => {
    if (identifier.getText() !== 'cn' || identifier === wrapper.getNameNode() || identifier.getSymbol()?.compilerSymbol !== wrapperSymbol) return false;
    const use = identifier.getParent();
    return !Node.isCallExpression(use) || use.getExpression() !== identifier;
  });
  if (usesWrapperAsValue) return false;
  const params = wrapper.getParameters();
  const rest = params.length === 1 && params[0].isRestParameter() ? params[0].getNameNode() : undefined;
  const body = wrapper.getBody();
  const statements = Node.isBlock(body) ? body.getStatements() : [];
  const returned = statements.length === 1 && Node.isReturnStatement(statements[0]) ? statements[0].getExpression() : undefined;
  if (!Node.isIdentifier(rest) || !Node.isCallExpression(returned) || !isClsxImport(returned.getExpression())) return false;
  const args = returned.getArguments();
  if (args.length !== 1) return false;
  const forwarded = Node.isSpreadElement(args[0]) ? args[0].getExpression() : args[0];
  const symbol = rest.getSymbol()?.compilerSymbol;
  return Boolean(symbol && Node.isIdentifier(forwarded) && forwarded.getSymbol()?.compilerSymbol === symbol);
}

function serializeClassLiteral(literal: StringLiteral, value: string): string | undefined {
  const raw = literal.getText();
  if (value === literal.getLiteralValue()) return raw;
  const jsxAttribute = Node.isJsxAttribute(literal.getParent());
  if (jsxAttribute && value.includes(raw[0])) return undefined;
  literal.setLiteralValue(value);
  // The TypeScript string serializer can escape JSX line breaks. JSX attribute
  // strings use raw newlines, so preserve the verified token spans exactly.
  return jsxAttribute ? raw[0] + value + raw.at(-1) : literal.getText();
}

/**
 * Inspects a JSX element in source code without modifying it.
 * Verifies safety constraints (variables, conditions, loops, shared component usages, and runtime DOM matches).
 */
function inspectElementUnmeasured(options: InspectOptions): InspectResult {
  const { filePath, line, column, elementId, tagName: expectedTagName, className: domClassName } = options;
  if (isTemplateSourceFile(filePath)) return inspectTemplateElement(options);

  const ast = openAstSourceFile(filePath, options.sourceText, true);
  try {
  const { project, sourceFile } = ast;

  const jsxElements = [
    ...sourceFile.getDescendantsOfKind(SyntaxKind.JsxOpeningElement),
    ...sourceFile.getDescendantsOfKind(SyntaxKind.JsxSelfClosingElement),
  ];

  let targetElement: JsxOpeningElement | JsxSelfClosingElement | undefined;

  if (elementId) {
    for (const el of jsxElements) {
      const idAttr = el.getAttribute('id');
      if (idAttr && Node.isJsxAttribute(idAttr)) {
        const init = idAttr.getInitializer();
        if (init && Node.isStringLiteral(init) && init.getLiteralValue() === elementId) {
          targetElement = el;
          break;
        }
      }
    }
  }

  if (!targetElement && column !== undefined && line !== undefined) {
    targetElement = jsxElements.find((el) => {
      const pos = sourceFile.getLineAndColumnAtPos(el.getStart());
      const tagMatch = !expectedTagName || el.getTagNameNode().getText().toLowerCase() === expectedTagName.toLowerCase();
      return pos.line === line && pos.column === column && tagMatch;
    });
    if (!targetElement) {
      targetElement = jsxElements.find((el) => {
        const pos = sourceFile.getLineAndColumnAtPos(el.getStart());
        return pos.line === line && pos.column === column;
      });
    }
  }

  if (!targetElement && line !== undefined && expectedTagName) {
    targetElement = jsxElements.find((el) => {
      return el.getStartLineNumber() === line && el.getTagNameNode().getText().toLowerCase() === expectedTagName.toLowerCase();
    });
  }

  if (!targetElement && line !== undefined) {
    for (const el of jsxElements) {
      const startLine = el.getStartLineNumber();
      if (startLine === line) {
        targetElement = el;
        break;
      }
    }
  }

  if (!targetElement) {
    return {
      found: false,
      safeToEdit: false,
      refusedSafely: true,
      reason: "I can't confirm which element this is. Nothing was changed.",
      filePath,
    };
  }

  const tagName = renderedSourceTag(targetElement);
  const actualLine = targetElement.getStartLineNumber();
  const actualPos = sourceFile.getLineAndColumnAtPos(targetElement.getStart());

  // Task 2: Runtime tag verification
  if (expectedTagName && expectedTagName.toLowerCase() !== tagName.toLowerCase()) {
    return {
      found: true,
      safeToEdit: false,
      refusedSafely: true,
      reason: "I can't confirm which element this is. Nothing was changed.",
      filePath,
      line: actualLine,
      column: actualPos.column,
      tagName,
    };
  }

  // Task 2: Box verification (overlay box vs clicked element box)
  if (options.rect && options.clickedRect) {
    const deltaTop = Math.abs(options.rect.top - options.clickedRect.top);
    const deltaLeft = Math.abs(options.rect.left - options.clickedRect.left);
    const deltaWidth = Math.abs(options.rect.width - options.clickedRect.width);
    const deltaHeight = Math.abs(options.rect.height - options.clickedRect.height);
    if (deltaTop > 2 || deltaLeft > 2 || deltaWidth > 2 || deltaHeight > 2) {
      return {
        found: true,
        safeToEdit: false,
        refusedSafely: true,
        reason: "I can't confirm which element this is. Nothing was changed.",
        filePath,
        line: actualLine,
        column: actualPos.column,
        tagName,
      };
    }
  }

  // Task 3: Components rendered more than once / used in several places
  if (isComponentUsedMultipleTimes(targetElement, project)) {
    return {
      found: true,
      safeToEdit: false,
      repeated: true,
      refusedSafely: true,
      reason: "can't edit this safely: component used in several places",
      filePath,
      line: actualLine,
      column: actualPos.column,
      tagName,
    };
  }

  if (isElementInsideLoop(targetElement)) {
    return {
      found: true,
      safeToEdit: false,
      repeated: true,
      refusedSafely: true,
      reason: 'This element repeats from a list. Edit the item or its data in source.',
      filePath,
      line: actualLine,
      column: actualPos.column,
      tagName,
    };
  }

  // Task 4: Prop-fed text analysis & inline-style / CSS module metadata
  const textAnalysis = analyzeElementText(targetElement);
  const textSegments = !textAnalysis.isProp ? readEditableTextSegments(targetElement) : undefined;
  const inlineStyleInfo = inspectInlineStyle(targetElement);
  const cssModuleInfo = inspectCssModuleUsage(sourceFile, targetElement, path.dirname(filePath), filePath);
  const styleMeta = {
    ...(textSegments ? { textSegments } : {}),
    inlineStyleEditable: inlineStyleInfo.editable,
    ...(Object.keys(inlineStyleInfo.styles).length ? { inlineStyles: inlineStyleInfo.styles } : {}),
    ...(cssModuleInfo || {}),
  };

  const classAttr = targetElement.getAttribute('className');
  if (!classAttr || !Node.isJsxAttribute(classAttr)) {
    // Task 2: If clicked DOM element had classes, but source node has no className -> mismatch!
    if (domClassName && domClassName.trim().length > 0) {
      return {
        found: true,
        safeToEdit: false,
        refusedSafely: true,
        reason: "I can't confirm which element this is. Nothing was changed.",
        filePath,
        line: actualLine,
        column: actualPos.column,
        tagName,
        textEditable: textAnalysis.textEditable,
        textReason: textAnalysis.reason,
        propSource: textAnalysis.propName,
        ...styleMeta,
      };
    }
    return {
      found: true,
      safeToEdit: false,
      refusedSafely: true,
      reason: "can't edit this safely: no className attribute found",
      filePath,
      line: actualLine,
      column: actualPos.column,
      tagName,
      textEditable: textAnalysis.textEditable,
      textReason: textAnalysis.reason,
      propSource: textAnalysis.propName,
      ...styleMeta,
    };
  }

  const initializer = classAttr.getInitializer();
  if (!initializer) {
    return {
      found: true,
      safeToEdit: false,
      refusedSafely: true,
      reason: "can't edit this safely: empty className attribute",
      filePath,
      line: actualLine,
      column: actualPos.column,
      tagName,
      textEditable: textAnalysis.textEditable,
      textReason: textAnalysis.reason,
      propSource: textAnalysis.propName,
    };
  }

  const literal = editableClassLiteral(initializer);
  if (!literal && Node.isJsxExpression(initializer)) {
    const expr = initializer.getExpression();
    if (!expr) {
      return {
        found: true,
        safeToEdit: false,
        refusedSafely: true,
        reason: "can't edit this safely: empty JSX expression",
        filePath,
        line: actualLine,
        column: actualPos.column,
        tagName,
        textEditable: textAnalysis.textEditable,
        textReason: textAnalysis.reason,
        propSource: textAnalysis.propName,
      };
    }

    if (Node.isCallExpression(expr)) {
      return {
        found: true,
        safeToEdit: false,
        refusedSafely: true,
        reason: "can't edit this safely: class built from a condition (call expression)",
        filePath,
        line: actualLine,
        column: actualPos.column,
        tagName,
        textEditable: textAnalysis.textEditable,
        textReason: textAnalysis.reason,
        propSource: textAnalysis.propName,
      };
    }

    if (Node.isConditionalExpression(expr) || Node.isBinaryExpression(expr)) {
      return {
        found: true,
        safeToEdit: false,
        refusedSafely: true,
        reason: "can't edit this safely: class built from a condition",
        filePath,
        line: actualLine,
        column: actualPos.column,
        tagName,
        textEditable: textAnalysis.textEditable,
        textReason: textAnalysis.reason,
        propSource: textAnalysis.propName,
      };
    }

    if (Node.isIdentifier(expr) || Node.isTemplateExpression(expr)) {
      return {
        found: true,
        safeToEdit: false,
        refusedSafely: true,
        reason: "can't edit this safely: class built from a variable",
        filePath,
        line: actualLine,
        column: actualPos.column,
        tagName,
        textEditable: textAnalysis.textEditable,
        textReason: textAnalysis.reason,
        propSource: textAnalysis.propName,
      };
    }
  }

  if (!literal) {
    return {
      found: true,
      safeToEdit: false,
      refusedSafely: true,
      reason: "can't edit this safely: dynamic className",
      filePath,
      line: actualLine,
      column: actualPos.column,
      tagName,
      textEditable: textAnalysis.textEditable,
      textReason: textAnalysis.reason,
      propSource: textAnalysis.propName,
      ...styleMeta,
    };
  }

  const classNameValue = literal.getLiteralValue();

  // Task 2: Class list runtime verification
  if (domClassName !== undefined && domClassName !== null) {
    const staticTokens = classNameValue.split(/\s+/).filter(Boolean);
    const domTokens = new Set(domClassName.split(/\s+/).filter(Boolean));
    const allStaticMatch = staticTokens.every((token) => domTokens.has(token));
    if (!allStaticMatch) {
      return {
        found: true,
        safeToEdit: false,
        refusedSafely: true,
        reason: "I can't confirm which element this is. Nothing was changed.",
        filePath,
        line: actualLine,
        column: actualPos.column,
        tagName,
        textEditable: textAnalysis.textEditable,
        textReason: textAnalysis.reason,
        propSource: textAnalysis.propName,
        ...styleMeta,
      };
    }
  }

  return {
    found: true,
    safeToEdit: true,
    filePath,
    line: actualLine,
    column: actualPos.column,
    tagName,
    className: classNameValue,
    partialClassName: Node.isCallExpression(literal.getParent()) || Node.isPropertyAssignment(literal.getParent()),
    textEditable: textAnalysis.textEditable,
    textReason: textAnalysis.reason,
    propSource: textAnalysis.propName,
    ...styleMeta,
  };
  } finally {
    ast.dispose();
  }
}

export function updateStaticInlineStyle(options: {
  filePath: string;
  sourceText?: string;
  line?: number;
  column?: number;
  elementId?: string;
  property: string;
  value: string;
  dryRun?: boolean;
  nativeOnly?: boolean;
}) {
  if (isTemplateSourceFile(options.filePath)) {
    return updateTemplateInlineStyle(options);
  }
  return applyStaticInlineStyle({
    ...options,
    guardElement: (el, project) => {
      if (options.nativeOnly && !/^[a-z][a-z0-9]*$/.test(el.getTagNameNode().getText())) return 'Choose an element that owns its rendered styles.';
      if (isElementInsideLoop(el)) return 'This element repeats from a list. Edit the item or its data in source.';
      if (isComponentUsedMultipleTimes(el, project)) return "can't edit this safely: component used in several places";
    },
  });
}

export type EditableStyleProperty = LayoutProperty | 'flexBasis' | 'backgroundImage' | 'boxShadow' | 'minWidth' | 'minHeight' | 'maxHeight' | 'height' | 'overflow' | 'flexGrow' | 'flexShrink' | 'alignSelf' | 'fontSize' | 'fontWeight' | 'fontFamily' | 'lineHeight' | 'letterSpacing' | 'textTransform' | 'textColor' | 'alignment' | 'backgroundColor' | 'padding' | 'display' | 'width' | 'maxWidth' | 'gap' | 'borderRadius' | 'justifyContent' | 'alignItems' | 'flexDirection' | 'flexWrap' | 'gridTemplateColumns' | 'borderWidth' | 'borderTopWidth' | 'borderRightWidth' | 'borderBottomWidth' | 'borderLeftWidth' | 'borderStyle' | 'borderColor' | 'roundedTl' | 'roundedTr' | 'roundedBr' | 'roundedBl' | 'ringWidth' | 'ringColor' | 'opacity' | 'blur' | 'backdropBlur' | 'position' | 'zIndex' | 'top' | 'right' | 'bottom' | 'left' | 'inset' | 'cursor' | 'whitespace' | 'overflowWrap' | 'lineClamp' | 'scale' | 'rotate' | 'fontStyle' | 'textDecoration' | 'transitionProperty' | 'transitionDuration' | 'transitionDelay' | 'transitionTimingFunction' | 'objectFit' | 'objectPosition';

export interface ReorderOptions {
  filePath: string;
  sourceText?: string;
  line?: number;
  column?: number;
  elementId?: string;
  tagName?: string;
  className?: string;
  direction?: 'earlier' | 'later' | 'top' | 'bottom';
  targetIndex?: number;
  dryRun?: boolean;
}

export interface ReorderResult {
  success: boolean;
  refusedSafely: boolean;
  reason?: string;
  filePath: string;
  line?: number;
  updatedSource?: string;
  originalSource?: string;
  sourceOrder?: number[];
}

/** React can retain DOM or component state in the old slot of an unkeyed subtree. */
export function carriesJsxState(node: Node) {
  const openings = [node, ...node.getDescendants()].filter(candidate => Node.isJsxOpeningElement(candidate) || Node.isJsxSelfClosingElement(candidate));
  return openings.some(element => {
    const tag = element.getTagNameNode().getText();
    return /^(?:input|select|textarea|details|audio|video|iframe|dialog|canvas)$/.test(tag)
      || !/^[a-z][a-z0-9-]*$/.test(tag) && !isLucideIcon(element)
      || Boolean(element.getAttribute('ref') || element.getAttribute('contentEditable'))
      || element.getAttributes().some(Node.isJsxSpreadAttribute);
  });
}

export function canShiftJsxState(siblings: Node[], shifted: Node[]) {
  const keys = siblings.map(node => {
    const opening = Node.isJsxElement(node) ? node.getOpeningElement() : node;
    const key = (Node.isJsxOpeningElement(opening) || Node.isJsxSelfClosingElement(opening)) && opening.getAttribute('key');
    if (!key || !Node.isJsxAttribute(key)) return undefined;
    const initializer = key.getInitializer();
    const value = Node.isJsxExpression(initializer) ? initializer.getExpression() : initializer;
    if (Node.isStringLiteral(value)) return value.getLiteralValue();
    if (Node.isNumericLiteral(value)) return String(value.getLiteralValue());
    return undefined;
  });
  return shifted.every(node => {
    if (!carriesJsxState(node)) return true;
    const key = keys[siblings.indexOf(node)];
    return key !== undefined && keys.indexOf(key) === keys.lastIndexOf(key);
  });
}

export function reorderElement(options: ReorderOptions): ReorderResult {
  const { filePath, line, column, elementId, direction, dryRun = false } = options;
  if (options.sourceText !== undefined && !dryRun) throw new Error('Draft source is read-only until Save.');
  const project = perfSync('ast-project', () => new Project({ skipAddingFilesFromTsConfig: true, compilerOptions: { noLib: true, noResolve: true, types: [] } }));
  const sourceFile = options.sourceText !== undefined
    ? perfSync('ast-parse', () => project.createSourceFile(filePath, options.sourceText, { overwrite: true }))
    : perfSync('ast-parse', () => project.addSourceFileAtPath(filePath));
  const elements = [
    ...sourceFile.getDescendantsOfKind(SyntaxKind.JsxOpeningElement),
    ...sourceFile.getDescendantsOfKind(SyntaxKind.JsxSelfClosingElement),
  ];

  let targetElement: JsxOpeningElement | JsxSelfClosingElement | undefined;
  if (elementId) {
    targetElement = elements.find((el) => {
      const idAttr = el.getAttribute('id');
      return idAttr && Node.isJsxAttribute(idAttr) && idAttr.getInitializer() && Node.isStringLiteral(idAttr.getInitializer()!) && (idAttr.getInitializer() as StringLiteral).getLiteralValue() === elementId;
    });
  }
  if (!targetElement && line !== undefined) {
    const matchingLine = elements.filter((el) => el.getStartLineNumber() === line);
    if (matchingLine.length === 1) {
      if (!options.tagName || matchingLine[0].getTagNameNode().getText().toLowerCase() === options.tagName.toLowerCase()) {
        targetElement = matchingLine[0];
      }
    } else if (matchingLine.length > 1) {
      if (column !== undefined && options.tagName) {
        targetElement = matchingLine.find((el) => {
          const pos = sourceFile.getLineAndColumnAtPos(el.getStart());
          return pos.column === column && el.getTagNameNode().getText().toLowerCase() === options.tagName!.toLowerCase();
        });
      }
      if (!targetElement) {
        return {
          success: false,
          refusedSafely: true,
          reason: "I can't tell which element on this line you mean. Nothing was changed.",
          filePath,
          line,
        };
      }
    }
  }

  if (!targetElement) {
    return { success: false, refusedSafely: true, reason: 'Select an element to reorder.', filePath };
  }
  const targetLine = targetElement.getStartLineNumber();

  if (isElementInsideLoop(targetElement)) {
    return { success: false, refusedSafely: true, reason: "This element repeats from a list, so one edit would change every copy. Nothing was changed.", filePath, line: targetLine };
  }
  if (isComponentUsedMultipleTimes(targetElement, project)) {
    return { success: false, refusedSafely: true, reason: "can't edit this safely: component used in several places", filePath, line: targetLine };
  }

  const fullTargetNode = Node.isJsxOpeningElement(targetElement) ? targetElement.getParent() : targetElement;
  if (!fullTargetNode) {
    return { success: false, refusedSafely: true, reason: 'Could not resolve parent container for this element.', filePath };
  }

  const parentContainer = fullTargetNode.getParent();
  if (!parentContainer || (!Node.isJsxElement(parentContainer) && !Node.isJsxFragment(parentContainer))) {
    return { success: false, refusedSafely: true, reason: 'This element is at the root of a component and cannot be reordered within a parent.', filePath };
  }

  const allChildren = parentContainer.getJsxChildren();
  const elementChildren = allChildren.filter((c) => Node.isJsxElement(c) || Node.isJsxSelfClosingElement(c));

  const targetIdx = elementChildren.findIndex((c) => c === fullTargetNode);
  if (targetIdx === -1) {
    return { success: false, refusedSafely: true, reason: 'Could not find element in parent child list.', filePath };
  }

  let destIdx = targetIdx;
  if (options.targetIndex !== undefined) {
    destIdx = Math.max(0, Math.min(elementChildren.length - 1, options.targetIndex));
  } else if (direction === 'top') {
    destIdx = 0;
  } else if (direction === 'bottom') {
    destIdx = elementChildren.length - 1;
  } else if (direction === 'earlier') {
    destIdx = targetIdx - 1;
  } else if (direction === 'later') {
    destIdx = targetIdx + 1;
  }

  if (destIdx === targetIdx) {
    const reason =
      destIdx === 0
        ? 'This element is already the first child in its container.'
        : destIdx === elementChildren.length - 1
        ? 'This element is already the last child in its container.'
        : 'This element is already at that position.';
    return { success: false, refusedSafely: true, reason, filePath, line: targetLine };
  }

  if (destIdx < 0 || destIdx >= elementChildren.length) {
    return { success: false, refusedSafely: true, reason: 'Target position is out of range.', filePath, line: targetLine };
  }

  const destNode = elementChildren[destIdx];
  const hostTag = (node: Node) => Node.isJsxElement(node) ? node.getOpeningElement().getTagNameNode().getText() : Node.isJsxSelfClosingElement(node) ? node.getTagNameNode().getText() : '';
  if (elementChildren.some(node => !/^[a-z][a-z0-9-]*$/.test(hostTag(node)))) return { success: false, refusedSafely: true, reason: 'Reorder direct page elements within one container. Component boundaries need editing in source.', filePath, line: targetLine };

  // Multi-slot reorder safety: inspect moved element and all siblings/children between source and destination
  const rawTargetIdx = allChildren.indexOf(fullTargetNode);
  const rawDestIdx = allChildren.indexOf(destNode);
  const minRaw = Math.min(rawTargetIdx, rawDestIdx);
  const maxRaw = Math.max(rawTargetIdx, rawDestIdx);

  const isDynamicOrUnsafe = (node: Node): { unsafe: boolean; reason?: string } => {
    if (Node.isJsxExpression(node)) {
      const expr = node.getExpression();
      if (expr) {
        return { unsafe: true, reason: 'Adjacent element repeats from a list and cannot be swapped.' };
      }
    }
    if (Node.isJsxText(node) && !node.containsOnlyTriviaWhiteSpaces()) {
      return { unsafe: true, reason: 'Cannot reorder across text content.' };
    }
    const opening = Node.isJsxElement(node) ? node.getOpeningElement() : node;
    if (isElementInsideLoop(opening)) {
      return { unsafe: true, reason: 'Adjacent element repeats from a list and cannot be swapped.' };
    }
    const descendants = node.getDescendants();
    const hasLoop = descendants.some((d) => {
      if (Node.isCallExpression(d)) {
        const callExpr = d.getExpression();
        if (Node.isPropertyAccessExpression(callExpr)) {
          return ['map', 'flatMap', 'forEach', 'filter', 'reduce'].includes(callExpr.getName());
        }
      }
      return Node.isForStatement(d) || Node.isForOfStatement(d) || Node.isForInStatement(d) || Node.isWhileStatement(d);
    });
    if (hasLoop) {
      return { unsafe: true, reason: 'Adjacent element repeats from a list and cannot be swapped.' };
    }
    const hasConditional = descendants.some((d) => {
      return (
        Node.isConditionalExpression(d) ||
        (Node.isBinaryExpression(d) && ['&&', '||', '??'].includes(d.getOperatorToken().getText())) ||
        Node.isIfStatement(d)
      );
    });
    if (hasConditional) {
      return { unsafe: true, reason: 'Cannot reorder across conditional elements.' };
    }
    return { unsafe: false };
  };

  for (let r = minRaw; r <= maxRaw; r++) {
    const child = allChildren[r];
    const check = isDynamicOrUnsafe(child);
    if (check.unsafe) {
      return { success: false, refusedSafely: true, reason: check.reason || 'Cannot reorder across dynamic or conditional content.', filePath, line: targetLine };
    }
  }
  const shifted = elementChildren.slice(Math.min(targetIdx, destIdx), Math.max(targetIdx, destIdx) + 1);
  if (!canShiftJsxState(elementChildren, shifted)) {
    return { success: false, refusedSafely: true, reason: 'This reorder could move input or component state to the wrong element. Give the affected siblings unique React keys in source first.', filePath, line: targetLine };
  }

  const originalSource = sourceFile.getFullText();

  const texts = elementChildren.map((c) => c.getText());
  const [movedItem] = texts.splice(targetIdx, 1);
  texts.splice(destIdx, 0, movedItem);

  const openings = elements.sort((a, b) => a.getStart() - b.getStart());
  const chunks = elementChildren.map(child => openings.map((node, index) => ({ node, index })).filter(({ node }) => node.getStart() >= child.getStart() && node.getEnd() <= child.getEnd()).map(({ index }) => index));
  const chunkOrder = chunks.map((_, index) => index); const [movedChunk] = chunkOrder.splice(targetIdx, 1); chunkOrder.splice(destIdx, 0, movedChunk);
  const slots = new Map(chunks.map((chunk, index) => [chunk[0], { end: chunk.at(-1)!, replacement: chunks[chunkOrder[index]] }]));
  const sequence: number[] = [];
  for (let index = 0; index < openings.length; index++) { const slot = slots.get(index); if (slot) { sequence.push(...slot.replacement); index = slot.end; } else sequence.push(index); }
  const sourceOrder = openings.map((_, index) => sequence.indexOf(index));
  let updatedSource = originalSource;
  for (let i = elementChildren.length - 1; i >= 0; i--) updatedSource = updatedSource.slice(0, elementChildren[i].getStart()) + texts[i] + updatedSource.slice(elementChildren[i].getEnd());
  if (!dryRun) { sourceFile.replaceWithText(updatedSource); sourceFile.saveSync(); }

  return {
    success: true,
    refusedSafely: false,
    filePath,
    line: targetLine,
    updatedSource: dryRun ? updatedSource : undefined,
    originalSource: dryRun ? originalSource : undefined,
    sourceOrder,
  };
}

export interface DuplicateOptions {
  filePath: string;
  sourceText?: string;
  line?: number;
  column?: number;
  elementId?: string;
  tagName?: string;
  className?: string;
  dryRun?: boolean;
}

export interface DuplicateResult {
  success: boolean;
  refusedSafely: boolean;
  reason?: string;
  filePath: string;
  line?: number;
  updatedSource?: string;
  originalSource?: string;
}

export function duplicateElement(options: DuplicateOptions): DuplicateResult {
  const { filePath, line, column, elementId, dryRun = false } = options;
  if (options.sourceText !== undefined && !dryRun) throw new Error('Draft source is read-only until Save.');
  const project = perfSync('ast-project', () => new Project({ skipAddingFilesFromTsConfig: true, compilerOptions: { noLib: true, noResolve: true, types: [] } }));
  const sourceFile = options.sourceText !== undefined
    ? perfSync('ast-parse', () => project.createSourceFile(filePath, options.sourceText, { overwrite: true }))
    : perfSync('ast-parse', () => project.addSourceFileAtPath(filePath));

  const elements = [
    ...sourceFile.getDescendantsOfKind(SyntaxKind.JsxOpeningElement),
    ...sourceFile.getDescendantsOfKind(SyntaxKind.JsxSelfClosingElement),
  ];

  let targetElement: JsxOpeningElement | JsxSelfClosingElement | undefined;
  if (elementId) {
    targetElement = elements.find((el) => {
      const idAttr = el.getAttribute('id');
      return idAttr && Node.isJsxAttribute(idAttr) && idAttr.getInitializer() && Node.isStringLiteral(idAttr.getInitializer()!) && (idAttr.getInitializer() as StringLiteral).getLiteralValue() === elementId;
    });
  }
  if (!targetElement && line !== undefined) {
    const matchingLine = elements.filter((el) => el.getStartLineNumber() === line);
    if (matchingLine.length === 1) {
      if (!options.tagName || matchingLine[0].getTagNameNode().getText().toLowerCase() === options.tagName.toLowerCase()) {
        targetElement = matchingLine[0];
      }
    } else if (matchingLine.length > 1) {
      if (column !== undefined && options.tagName) {
        targetElement = matchingLine.find((el) => {
          const pos = sourceFile.getLineAndColumnAtPos(el.getStart());
          return pos.column === column && el.getTagNameNode().getText().toLowerCase() === options.tagName!.toLowerCase();
        });
      }
    }
  }

  if (!targetElement) {
    return { success: false, refusedSafely: true, reason: 'Target element could not be found.', filePath };
  }

  const targetLine = targetElement.getStartLineNumber();
  if (isElementInsideLoop(targetElement)) {
    return { success: false, refusedSafely: true, reason: 'This element repeats from a list, so one edit would change every copy. Nothing was changed.', filePath, line: targetLine };
  }
  if (isComponentUsedMultipleTimes(targetElement, project)) {
    return { success: false, refusedSafely: true, reason: "can't edit this safely: component used in several places", filePath, line: targetLine };
  }

  const fullTargetNode = Node.isJsxOpeningElement(targetElement) ? targetElement.getParent() : targetElement;
  if (!fullTargetNode) {
    return { success: false, refusedSafely: true, reason: 'Could not resolve parent container for this element.', filePath };
  }

  const parentContainer = fullTargetNode.getParent();
  if (!parentContainer || (!Node.isJsxElement(parentContainer) && !Node.isJsxFragment(parentContainer))) {
    return { success: false, refusedSafely: true, reason: 'This element is at the root of a component and cannot be duplicated.', filePath };
  }

  const originalSource = sourceFile.getFullText();
  let cloneText = fullTargetNode.getText();

  // If clone has id attribute, rename it to avoid duplicate DOM id
  const idAttr = targetElement.getAttribute('id');
  if (idAttr && Node.isJsxAttribute(idAttr) && idAttr.getInitializer() && Node.isStringLiteral(idAttr.getInitializer()!)) {
    const rawId = (idAttr.getInitializer() as StringLiteral).getLiteralValue();
    const newId = `${rawId}-copy`;
    cloneText = cloneText.replace(new RegExp(`id=(["'])${rawId}\\1`), `id=$1${newId}$1`);
  }

  const nodeStart = fullTargetNode.getStart();
  const nodeEnd = fullTargetNode.getEnd();
  const beforeStart = originalSource.slice(0, nodeStart);
  const lastNewlinePos = Math.max(beforeStart.lastIndexOf('\n'), beforeStart.lastIndexOf('\r'));
  const indent = lastNewlinePos !== -1 ? beforeStart.slice(lastNewlinePos + 1).match(/^[ \t]*/)?.[0] || '' : '';

  const isCRLF = originalSource.includes('\r\n');
  const newline = isCRLF ? '\r\n' : '\n';
  const insertion = newline + indent + cloneText;
  const updatedSource = originalSource.slice(0, nodeEnd) + insertion + originalSource.slice(nodeEnd);

  if (hasParseDiagnostics(updatedSource)) {
    return { success: false, refusedSafely: true, reason: 'Duplicating this element would produce invalid JSX syntax.', filePath };
  }

  if (!dryRun) {
    sourceFile.replaceWithText(updatedSource);
    sourceFile.saveSync();
  }

  return {
    success: true,
    refusedSafely: false,
    filePath,
    line: targetLine,
    updatedSource: dryRun ? updatedSource : undefined,
    originalSource: dryRun ? originalSource : undefined,
  };
}

export interface DeleteOptions {
  filePath: string;
  sourceText?: string;
  line?: number;
  column?: number;
  elementId?: string;
  tagName?: string;
  className?: string;
  dryRun?: boolean;
}

export interface DeleteResult {
  success: boolean;
  refusedSafely: boolean;
  reason?: string;
  filePath: string;
  line?: number;
  updatedSource?: string;
  originalSource?: string;
}

export function deleteElement(options: DeleteOptions): DeleteResult {
  const { filePath, line, column, elementId, dryRun = false } = options;
  if (options.sourceText !== undefined && !dryRun) throw new Error('Draft source is read-only until Save.');
  const project = perfSync('ast-project', () => new Project({ skipAddingFilesFromTsConfig: true, compilerOptions: { noLib: true, noResolve: true, types: [] } }));
  const sourceFile = options.sourceText !== undefined
    ? perfSync('ast-parse', () => project.createSourceFile(filePath, options.sourceText, { overwrite: true }))
    : perfSync('ast-parse', () => project.addSourceFileAtPath(filePath));

  const elements = [
    ...sourceFile.getDescendantsOfKind(SyntaxKind.JsxOpeningElement),
    ...sourceFile.getDescendantsOfKind(SyntaxKind.JsxSelfClosingElement),
  ];

  let targetElement: JsxOpeningElement | JsxSelfClosingElement | undefined;
  if (elementId) {
    targetElement = elements.find((el) => {
      const idAttr = el.getAttribute('id');
      return idAttr && Node.isJsxAttribute(idAttr) && idAttr.getInitializer() && Node.isStringLiteral(idAttr.getInitializer()!) && (idAttr.getInitializer() as StringLiteral).getLiteralValue() === elementId;
    });
  }
  if (!targetElement && line !== undefined) {
    const matchingLine = elements.filter((el) => el.getStartLineNumber() === line);
    if (matchingLine.length === 1) {
      if (!options.tagName || matchingLine[0].getTagNameNode().getText().toLowerCase() === options.tagName.toLowerCase()) {
        targetElement = matchingLine[0];
      }
    } else if (matchingLine.length > 1) {
      if (column !== undefined && options.tagName) {
        targetElement = matchingLine.find((el) => {
          const pos = sourceFile.getLineAndColumnAtPos(el.getStart());
          return pos.column === column && el.getTagNameNode().getText().toLowerCase() === options.tagName!.toLowerCase();
        });
      }
    }
  }

  if (!targetElement) {
    return { success: false, refusedSafely: true, reason: 'Target element could not be found.', filePath };
  }

  const targetLine = targetElement.getStartLineNumber();
  if (isElementInsideLoop(targetElement)) {
    return { success: false, refusedSafely: true, reason: 'This element repeats from a list, so one edit would change every copy. Nothing was changed.', filePath, line: targetLine };
  }
  if (isComponentUsedMultipleTimes(targetElement, project)) {
    return { success: false, refusedSafely: true, reason: "can't edit this safely: component used in several places", filePath, line: targetLine };
  }

  const fullTargetNode = Node.isJsxOpeningElement(targetElement) ? targetElement.getParent() : targetElement;
  if (!fullTargetNode) {
    return { success: false, refusedSafely: true, reason: 'Could not resolve parent container for this element.', filePath };
  }

  const parentContainer = fullTargetNode.getParent();
  if (!parentContainer || (!Node.isJsxElement(parentContainer) && !Node.isJsxFragment(parentContainer))) {
    return { success: false, refusedSafely: true, reason: 'This element is at the root of a component and cannot be deleted.', filePath };
  }

  const originalSource = sourceFile.getFullText();
  let deleteStart = fullTargetNode.getStart();
  let deleteEnd = fullTargetNode.getEnd();

  const before = originalSource.slice(0, deleteStart);
  const lastNewline = Math.max(before.lastIndexOf('\n'), before.lastIndexOf('\r'));
  const linePrefix = lastNewline === -1 ? before : before.slice(lastNewline + 1);
  const isLeadingWhitespaceOnly = /^[ \t]*$/.test(linePrefix);

  const after = originalSource.slice(deleteEnd);
  const matchTrailingNewline = after.match(/^[ \t]*\r?\n/);

  if (isLeadingWhitespaceOnly && matchTrailingNewline) {
    deleteStart = lastNewline === -1 ? 0 : (before[lastNewline] === '\n' && before[lastNewline - 1] === '\r' ? lastNewline - 1 : lastNewline);
    deleteEnd = deleteEnd + matchTrailingNewline[0].length;
  }

  const updatedSource = originalSource.slice(0, deleteStart) + originalSource.slice(deleteEnd);

  if (hasParseDiagnostics(updatedSource)) {
    return { success: false, refusedSafely: true, reason: 'Deleting this element would produce invalid JSX syntax.', filePath };
  }

  if (!dryRun) {
    sourceFile.replaceWithText(updatedSource);
    sourceFile.saveSync();
  }

  return {
    success: true,
    refusedSafely: false,
    filePath,
    line: targetLine,
    updatedSource: dryRun ? updatedSource : undefined,
    originalSource: dryRun ? originalSource : undefined,
  };
}

export interface WrapOptions {
  filePath: string;
  sourceText?: string;
  line?: number;
  column?: number;
  elementId?: string;
  tagName?: string;
  containerTag?: string;
  containerClassName?: string;
  dryRun?: boolean;
}

export interface WrapResult {
  success: boolean;
  refusedSafely: boolean;
  reason?: string;
  filePath: string;
  line?: number;
  updatedSource?: string;
  originalSource?: string;
}

export function wrapElement(options: WrapOptions): WrapResult {
  const { filePath, line, column, elementId, containerTag = 'div', containerClassName = 'flex flex-col', dryRun = false } = options;
  if (options.sourceText !== undefined && !dryRun) throw new Error('Draft source is read-only until Save.');
  const project = perfSync('ast-project', () => new Project({ skipAddingFilesFromTsConfig: true, compilerOptions: { noLib: true, noResolve: true, types: [] } }));
  const sourceFile = options.sourceText !== undefined
    ? perfSync('ast-parse', () => project.createSourceFile(filePath, options.sourceText, { overwrite: true }))
    : perfSync('ast-parse', () => project.addSourceFileAtPath(filePath));

  const elements = [
    ...sourceFile.getDescendantsOfKind(SyntaxKind.JsxOpeningElement),
    ...sourceFile.getDescendantsOfKind(SyntaxKind.JsxSelfClosingElement),
  ];

  let targetElement: JsxOpeningElement | JsxSelfClosingElement | undefined;
  if (elementId) {
    targetElement = elements.find((el) => {
      const idAttr = el.getAttribute('id');
      return idAttr && Node.isJsxAttribute(idAttr) && idAttr.getInitializer() && Node.isStringLiteral(idAttr.getInitializer()!) && (idAttr.getInitializer() as StringLiteral).getLiteralValue() === elementId;
    });
  }
  if (!targetElement && line !== undefined) {
    const matchingLine = elements.filter((el) => el.getStartLineNumber() === line);
    if (matchingLine.length === 1) {
      if (!options.tagName || matchingLine[0].getTagNameNode().getText().toLowerCase() === options.tagName.toLowerCase()) {
        targetElement = matchingLine[0];
      }
    } else if (matchingLine.length > 1) {
      if (column !== undefined && options.tagName) {
        targetElement = matchingLine.find((el) => {
          const pos = sourceFile.getLineAndColumnAtPos(el.getStart());
          return pos.column === column && el.getTagNameNode().getText().toLowerCase() === options.tagName!.toLowerCase();
        });
      }
    }
  }

  if (!targetElement) {
    return { success: false, refusedSafely: true, reason: 'Target element could not be found.', filePath };
  }

  const targetLine = targetElement.getStartLineNumber();
  if (isElementInsideLoop(targetElement)) {
    return { success: false, refusedSafely: true, reason: 'This element repeats from a list, so one edit would change every copy. Nothing was changed.', filePath, line: targetLine };
  }
  if (isComponentUsedMultipleTimes(targetElement, project)) {
    return { success: false, refusedSafely: true, reason: "can't edit this safely: component used in several places", filePath, line: targetLine };
  }

  const fullTargetNode = Node.isJsxOpeningElement(targetElement) ? targetElement.getParent() : targetElement;
  if (!fullTargetNode) {
    return { success: false, refusedSafely: true, reason: 'Could not resolve parent container for this element.', filePath };
  }

  const parentContainer = fullTargetNode.getParent();
  if (!parentContainer || (!Node.isJsxElement(parentContainer) && !Node.isJsxFragment(parentContainer))) {
    return { success: false, refusedSafely: true, reason: 'This element is at the root of a component and cannot be wrapped.', filePath };
  }

  const originalSource = sourceFile.getFullText();
  const start = fullTargetNode.getStart();
  const end = fullTargetNode.getEnd();

  const isCRLF = originalSource.includes('\r\n');
  const newline = isCRLF ? '\r\n' : '\n';
  const beforeStart = originalSource.slice(0, start);
  const lastNewlinePos = Math.max(beforeStart.lastIndexOf('\n'), beforeStart.lastIndexOf('\r'));
  const indent = lastNewlinePos !== -1 ? beforeStart.slice(lastNewlinePos + 1).match(/^[ \t]*/)?.[0] || '' : '';
  const childIndent = indent + '  ';

  const innerText = fullTargetNode.getText();
  const classAttr = containerClassName ? ` className="${containerClassName}"` : '';
  const wrapped = `<${containerTag}${classAttr}>${newline}${childIndent}${innerText}${newline}${indent}</${containerTag}>`;

  const updatedSource = originalSource.slice(0, start) + wrapped + originalSource.slice(end);

  if (hasParseDiagnostics(updatedSource)) {
    return { success: false, refusedSafely: true, reason: 'Wrapping this element would produce invalid JSX syntax.', filePath };
  }

  if (!dryRun) {
    sourceFile.replaceWithText(updatedSource);
    sourceFile.saveSync();
  }

  return {
    success: true,
    refusedSafely: false,
    filePath,
    line: targetLine,
    updatedSource: dryRun ? updatedSource : undefined,
    originalSource: dryRun ? originalSource : undefined,
  };
}

export function updateStaticImageSource(options: { filePath: string; line?: number; column?: number; elementId?: string; value: string; dryRun?: boolean }) {
  const { filePath, line, column, elementId, value, dryRun = false } = options;
  if (!/^\/slightnudge-assets\/[a-f0-9-]{36}\.(?:png|jpe?g|webp|gif)$/i.test(value)) throw new Error('Choose an image from the imported asset library.');
  const project = perfSync('ast-project', () => new Project({ skipAddingFilesFromTsConfig: true, compilerOptions: { noLib: true, noResolve: true, types: [] } }));
  const sourceFile = perfSync('ast-parse', () => project.addSourceFileAtPath(filePath));
  const elements = [...sourceFile.getDescendantsOfKind(SyntaxKind.JsxOpeningElement), ...sourceFile.getDescendantsOfKind(SyntaxKind.JsxSelfClosingElement)];
  const target = elements.find((element) => {
    if (element.getTagNameNode().getText().toLowerCase() !== 'img') return false;
    const idAttr = element.getAttribute('id');
    if (elementId && idAttr && Node.isJsxAttribute(idAttr) && idAttr.getInitializer() && Node.isStringLiteral(idAttr.getInitializer()!) && (idAttr.getInitializer() as StringLiteral).getLiteralValue() === elementId) return true;
    if (elementId) return false;
    if (column !== undefined) {
      const position = sourceFile.getLineAndColumnAtPos(element.getStart());
      return position.line === line && position.column === column;
    }
    return line !== undefined && element.getStartLineNumber() === line;
  });
  if (!target) return { success: false as const, reason: 'Select an image element with a stable source mapping.' };
  const src = target.getAttribute('src');
  if (!src || !Node.isJsxAttribute(src)) return { success: false as const, reason: 'This image has no static source to replace.' };
  const initializer = src?.getInitializer();
  if (!initializer || !Node.isStringLiteral(initializer)) return { success: false as const, reason: 'This image uses a dynamic source. It cannot be replaced safely by a visual edit yet.' };
  const oldValue = initializer.getLiteralValue();
  const originalSource = sourceFile.getFullText();
  initializer.setLiteralValue(value);
  const updatedSource = sourceFile.getFullText();
  if (!dryRun) sourceFile.saveSync();
  return { success: true as const, oldValue, newValue: value, filePath, line: target.getStartLineNumber(), updatedSource: dryRun ? updatedSource : undefined, originalSource: dryRun ? originalSource : undefined };
}

/** Change one static label; buttons/links preserve adjacent icon JSX. Dynamic labels are refused. */
export function updateStaticJsxText(options: { sourceText?: string; filePath: string; line?: number; column?: number; elementId?: string; value: string; segments?: { before: string[]; after: string[] }; dryRun?: boolean }) {
  const { filePath, line, column, elementId, value, dryRun = false } = options;
  if (value.length > 2000 || /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(value)) throw new Error('Text must be under 2,000 characters and cannot contain control characters.');
  if (isTemplateSourceFile(filePath)) {
    if (options.sourceText !== undefined && !dryRun) throw new Error('Draft source is read-only until Save.');
    const res = updateTemplateText({ ...options, dryRun: true });
    if (!res.success) return { success: false as const, reason: res.reason };
    if (!dryRun && res.updatedSource && res.newValue !== res.oldValue) {
      writeFileSync(filePath, res.updatedSource);
    }
    return {
      success: true as const,
      oldValue: res.oldValue,
      newValue: res.newValue,
      filePath,
      line: res.line,
      updatedSource: dryRun ? res.updatedSource : undefined,
      originalSource: dryRun ? res.originalSource : undefined,
    };
  }
  const project = perfSync('ast-project', () => new Project({ skipAddingFilesFromTsConfig: true, compilerOptions: { noLib: true, noResolve: true, types: [] } }));
  if (options.sourceText !== undefined && !dryRun) throw new Error('Draft source is read-only until Save.');
  const sourceFile = options.sourceText === undefined ? perfSync('ast-parse', () => project.addSourceFileAtPath(filePath)) : perfSync('ast-parse', () => project.createSourceFile(filePath, options.sourceText, { overwrite: true }));
  const elements = [...sourceFile.getDescendantsOfKind(SyntaxKind.JsxOpeningElement), ...sourceFile.getDescendantsOfKind(SyntaxKind.JsxSelfClosingElement)];
  const target = elements.find((element) => {
    const idAttr = element.getAttribute('id');
    if (elementId && idAttr && Node.isJsxAttribute(idAttr) && idAttr.getInitializer() && Node.isStringLiteral(idAttr.getInitializer()!) && (idAttr.getInitializer() as StringLiteral).getLiteralValue() === elementId) return true;
    if (elementId) return false;
    if (column !== undefined) {
      const position = sourceFile.getLineAndColumnAtPos(element.getStart());
      return position.line === line && position.column === column;
    }
    return line !== undefined && element.getStartLineNumber() === line;
  });
  if (!target || !Node.isJsxOpeningElement(target)) return { success: false as const, reason: 'Select a text element with a stable source mapping.' };
  if (options.segments) {
    const originalSource = sourceFile.getFullText();
    const result = replaceStaticTextSegments(target, originalSource, options.segments);
    if (!result.success) return result;
    if (!dryRun && result.updatedSource !== originalSource) project.getFileSystem().writeFileSync(sourceFile.getFilePath(), result.updatedSource);
    return { ...result, filePath, line: target.getStartLineNumber(), updatedSource: dryRun ? result.updatedSource : undefined, originalSource: dryRun ? originalSource : undefined };
  }
  const textAnalysis = analyzeElementText(target);
  if (textAnalysis.isProp) {
    return { success: false as const, reason: textAnalysis.reason || `This text comes from prop '${textAnalysis.propName}' and cannot be edited directly. Nothing was changed.` };
  }
  if (!textAnalysis.textEditable) {
    return { success: false as const, reason: textAnalysis.reason || 'This text cannot be edited safely.' };
  }
  const jsxElement = target.getParent();
  if (!Node.isJsxElement(jsxElement)) return { success: false as const, reason: 'This self-closing element has no editable text.' };
  const child = editableTextChild(target);
  if (!child) return { success: false as const, reason: 'Select one static text label to edit.' };
  const originalSource = sourceFile.getFullText();
  const nested = jsxElement.getJsxChildren().some(sibling => Node.isJsxElement(sibling) || Node.isJsxSelfClosingElement(sibling));
  const nextValue = nested ? value.trim() : value;
  const withLabelSpacing = (previous: string) => nested
    ? (previous.match(/^\s*/)?.[0] || '') + nextValue + (previous.match(/\s*$/)?.[0] || '')
    : nextValue;
  let oldValue: string;
  let updatedSource: string;
  if (Node.isJsxText(child)) {
    const raw = child.getFullText();
    const previous = renderJsxText(raw);
    oldValue = previous.trim();
    const leading = raw.match(/^\s*/)?.[0] || '';
    const trailing = raw.match(/\s*$/)?.[0] || '';
    const beforeLabel = /[\r\n]/.test(leading) ? leading : '';
    const afterLabel = /[\r\n]/.test(trailing) ? trailing : '';
    const replacement = `${beforeLabel}{${JSON.stringify(withLabelSpacing(previous))}}${afterLabel}`;
    updatedSource = originalSource.slice(0, child.getPos()) + replacement + originalSource.slice(child.getEnd());
  } else if (Node.isJsxExpression(child) && child.getExpression() && Node.isStringLiteral(child.getExpression()!)) {
    const literal = child.getExpression() as StringLiteral;
    const previous = literal.getLiteralValue();
    oldValue = nested ? previous.trim() : previous;
    literal.setLiteralValue(withLabelSpacing(previous));
    updatedSource = sourceFile.getFullText();
  } else {
    return { success: false as const, reason: 'This text is generated dynamically and cannot be edited safely.' };
  }
  if (!dryRun && updatedSource !== originalSource) project.getFileSystem().writeFileSync(sourceFile.getFilePath(), updatedSource);
  return { success: true as const, oldValue, newValue: nextValue, filePath, line: target.getStartLineNumber(), updatedSource: dryRun ? updatedSource : undefined, originalSource: dryRun ? originalSource : undefined };
}

// Background and text prefixes each cover several independent CSS properties.
// Match colors only: bg-[length:...]/bg-[bottom]/gradients and text-[14px]
// must survive a color edit. Custom/ambiguous color values still match here so
// the existing custom-value guard can refuse replacing them without guessing.
function colorUtilityPattern(prefix: 'bg' | 'text' | 'border' | 'ring') {
  return new RegExp(`^${prefix}-(?:(?:[a-z][a-z0-9-]*-\\d{2,3}|white|black|transparent|current|inherit)(?:/(?:\\d+(?:\\.\\d+)?|\\[[^\\]]+\\]))?|\\[(?:color:|#|(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|light-dark|var)\\()[^\\]]*\\](?:/(?:\\d+(?:\\.\\d+)?|\\[[^\\]]+\\]))?)$`);
}

const editableUtilities: Record<EditableStyleProperty, { pattern: RegExp; values: Set<string> }> = {
  backgroundImage: { pattern: gradientPattern, values: new Set(['bg-none']) },
  boxShadow: { pattern: shadowPattern, values: new Set(['shadow-none']) },
  minWidth: { pattern: /^min-w-.+$/, values: new Set(['min-w-0','min-w-full','min-w-min','min-w-max','min-w-fit']) },
  minHeight: { pattern: /^min-h-.+$/, values: new Set(['min-h-0','min-h-full','min-h-screen']) },
  maxHeight: { pattern: /^max-h-.+$/, values: new Set(['max-h-none','max-h-full','max-h-screen','max-h-fit']) },
  height: { pattern: /^h-(?:auto|full|fit|min|max|screen|\d+(?:\.\d+)?|\[.+\])$/, values: new Set(['h-auto', 'h-full', 'h-fit', 'h-min', 'h-max', 'h-screen', 'h-16', 'h-20', 'h-24', 'h-28', 'h-32', 'h-36', 'h-40', 'h-48', 'h-56', 'h-64', 'h-72', 'h-80', 'h-96']) },
  overflow: { pattern: /^overflow-(?:visible|hidden|clip|scroll|auto)$/, values: new Set(['overflow-visible', 'overflow-hidden', 'overflow-clip', 'overflow-scroll', 'overflow-auto']) },
  flexGrow: { pattern: /^(?:grow|flex-grow)(?:-.+)?$/, values: new Set(['grow-0','grow']) },
  flexShrink: { pattern: /^(?:shrink|flex-shrink)(?:-.+)?$/, values: new Set(['shrink-0','shrink']) },
  alignSelf: { pattern: /^self-.+$/, values: new Set(['self-auto','self-start','self-center','self-end','self-stretch']) },
  objectFit: { pattern: /^object-(?:contain|cover|fill|none|scale-down)$/, values: new Set(['object-contain', 'object-cover', 'object-fill', 'object-none', 'object-scale-down']) },
  objectPosition: { pattern: /^object-(?:\[[^\]]+\]|center|top|bottom|left|right|left-top|right-top|left-bottom|right-bottom|top-left|top-right|bottom-left|bottom-right)$/, values: new Set(['object-center', 'object-top', 'object-bottom', 'object-left', 'object-right', 'object-top-left', 'object-top-right', 'object-bottom-left', 'object-bottom-right']) },
  transitionProperty: { pattern: /^transition(?:-.+)?$/, values: new Set(['transition', 'transition-none', 'transition-colors', 'transition-opacity', 'transition-transform', 'transition-all']) },
  transitionDuration: { pattern: /^duration-.+$/, values: new Set(['duration-75', 'duration-100', 'duration-150', 'duration-200', 'duration-300', 'duration-500', 'duration-700', 'duration-1000']) },
  transitionDelay: { pattern: /^delay-.+$/, values: new Set(['delay-0', 'delay-75', 'delay-100', 'delay-150', 'delay-200', 'delay-300', 'delay-500', 'delay-700', 'delay-1000']) },
  transitionTimingFunction: { pattern: /^ease-.+$/, values: new Set(['ease-linear', 'ease-in', 'ease-out', 'ease-in-out']) },
  fontSize: { pattern: /^text-(?:xs|sm|base|lg|xl|[2-9]xl|\[(?:\d+(?:\.\d+)?(?:px|rem|em)|length:[^\]]+)\])/, values: new Set(['text-xs', 'text-sm', 'text-base', 'text-lg', 'text-xl', 'text-2xl', 'text-3xl', 'text-4xl', 'text-5xl', 'text-6xl', 'text-7xl', 'text-8xl', 'text-9xl']) },
  fontWeight: { pattern: /^font-(?:thin|extralight|light|normal|medium|semibold|bold|extrabold|black)$/, values: new Set(['font-thin', 'font-extralight', 'font-light', 'font-normal', 'font-medium', 'font-semibold', 'font-bold', 'font-extrabold', 'font-black']) },
  fontFamily: { pattern: /^font-(?:sans|serif|mono|\[(?!\d+\])(?=[a-zA-Z_'"])[a-zA-Z0-9_,'"\-.]+\])$/, values: new Set(['font-sans', 'font-serif', 'font-mono']) },
  lineHeight: { pattern: /^leading-(?:none|tight|snug|normal|relaxed|loose|\[[^\]]+\])$/, values: new Set(['leading-none', 'leading-tight', 'leading-snug', 'leading-normal', 'leading-relaxed', 'leading-loose']) },
  letterSpacing: { pattern: /^tracking-(?:tighter|tight|normal|wide|wider|widest|\[-?\d+(?:\.\d+)?(?:em|rem|px)\])$/, values: new Set(['tracking-tighter', 'tracking-tight', 'tracking-normal', 'tracking-wide', 'tracking-wider', 'tracking-widest']) },
  textTransform: { pattern: /^(?:uppercase|lowercase|capitalize|normal-case)$/, values: new Set(['uppercase', 'lowercase', 'capitalize', 'normal-case']) },
  textColor: { pattern: colorUtilityPattern('text'), values: new Set(['text-[#17211f]', 'text-[#697571]', 'text-[#176b55]', 'text-[#b43e35]', 'text-[#ffffff]', 'text-slate-900', 'text-slate-800', 'text-slate-700', 'text-slate-600', 'text-slate-500', 'text-slate-400', 'text-white', 'text-black', 'text-transparent', 'text-emerald-600', 'text-emerald-700', 'text-blue-600', 'text-purple-600', 'text-rose-500', 'text-rose-600', 'text-amber-500', 'text-amber-600']) },
  alignment: { pattern: /^text-(?:left|center|right|justify)$/, values: new Set(['text-left', 'text-center', 'text-right', 'text-justify']) },
  backgroundColor: { pattern: colorUtilityPattern('bg'), values: new Set(['bg-[#ffffff]', 'bg-[#f1f3f1]', 'bg-[#176b55]', 'bg-[#17211f]', 'bg-transparent', 'bg-white', 'bg-black', 'bg-slate-50', 'bg-slate-100', 'bg-slate-200', 'bg-slate-800', 'bg-slate-900', 'bg-emerald-500', 'bg-emerald-600', 'bg-emerald-700', 'bg-blue-500', 'bg-blue-600', 'bg-purple-600', 'bg-pink-500', 'bg-rose-500', 'bg-amber-500']) },
  padding: { pattern: /^p-(?:\d+(?:\.\d+)?|\[)/, values: new Set(['p-0', 'p-1', 'p-2', 'p-3', 'p-4', 'p-6', 'p-8', 'p-10', 'p-12']) },
  display: { pattern: /^(?:block|inline-block|flex|inline-flex|grid|hidden)$/, values: new Set(['block', 'inline-block', 'flex', 'inline-flex', 'grid', 'hidden']) },
  width: { pattern: /^w-(?:auto|full|fit|min|max|screen|1\/2|1\/3|2\/3|1\/4|3\/4|\d+(?:\.\d+)?|\[.+\])$/, values: new Set(['w-auto', 'w-full', 'w-fit', 'w-min', 'w-max', 'w-1/2', 'w-1/3', 'w-2/3', 'w-1/4', 'w-3/4']) },
  paddingTop: { pattern: /^pt-[^:]+$/, values: new Set<string>() },
  paddingRight: { pattern: /^pr-[^:]+$/, values: new Set<string>() },
  paddingBottom: { pattern: /^pb-[^:]+$/, values: new Set<string>() },
  paddingLeft: { pattern: /^pl-[^:]+$/, values: new Set<string>() },
  marginTop: { pattern: /^-?mt-[^:]+$/, values: new Set<string>() },
  marginRight: { pattern: /^-?mr-[^:]+$/, values: new Set<string>() },
  marginBottom: { pattern: /^-?mb-[^:]+$/, values: new Set<string>() },
  marginLeft: { pattern: /^-?ml-[^:]+$/, values: new Set<string>() },
  columnGap: { pattern: /^gap-x-[^:]+$/, values: new Set<string>() },
  rowGap: { pattern: /^gap-y-[^:]+$/, values: new Set<string>() },
  gridTemplateRows: { pattern: /^grid-rows-[^:]+$/, values: new Set<string>() },
  gridRow: { pattern: /^row-span-[^:]+$/, values: new Set<string>() },
  gridColumn: { pattern: /^col-span-[^:]+$/, values: new Set<string>() },
  aspectRatio: { pattern: /^aspect-[^:]+$/, values: new Set<string>() },
  paddingInline: { pattern: /^px-[^:]+$/, values: new Set<string>() },
  paddingBlock: { pattern: /^py-[^:]+$/, values: new Set<string>() },
  marginInline: { pattern: /^-?mx-[^:]+$/, values: new Set<string>() },
  marginBlock: { pattern: /^-?my-[^:]+$/, values: new Set<string>() },
  margin: { pattern: /^-?m-[^:]+$/, values: new Set<string>() },
  flexBasis: { pattern: /^basis-[^:]+$/, values: new Set<string>() },
  maxWidth: { pattern: /^max-w-(?:none|xs|sm|md|lg|xl|2xl|3xl|4xl|5xl|6xl|7xl|\[.+\])$/, values: new Set(['max-w-none', 'max-w-xs', 'max-w-sm', 'max-w-md', 'max-w-lg', 'max-w-xl', 'max-w-2xl', 'max-w-3xl', 'max-w-4xl', 'max-w-5xl', 'max-w-6xl', 'max-w-7xl']) },
  gap: { pattern: /^gap-(?:\d+(?:\.\d+)?|\[.+\])$/, values: new Set(['gap-0', 'gap-1', 'gap-2', 'gap-3', 'gap-4', 'gap-6', 'gap-8', 'gap-10', 'gap-12', 'gap-16']) },
  borderRadius: { pattern: /^rounded(?:-(?:none|sm|md|lg|xl|2xl|3xl|full|\[\d+(?:\.\d+)?(?:px|rem|%)\]))?$/, values: new Set(['rounded-none', 'rounded-sm', 'rounded', 'rounded-md', 'rounded-lg', 'rounded-xl', 'rounded-2xl', 'rounded-3xl', 'rounded-full']) },
  roundedTl: { pattern: /^rounded-tl(?:-(?:none|sm|md|lg|xl|2xl|3xl|full|\[\d+(?:\.\d+)?(?:px|rem|%)\]))?$/, values: new Set<string>() },
  roundedTr: { pattern: /^rounded-tr(?:-(?:none|sm|md|lg|xl|2xl|3xl|full|\[\d+(?:\.\d+)?(?:px|rem|%)\]))?$/, values: new Set<string>() },
  roundedBr: { pattern: /^rounded-br(?:-(?:none|sm|md|lg|xl|2xl|3xl|full|\[\d+(?:\.\d+)?(?:px|rem|%)\]))?$/, values: new Set<string>() },
  roundedBl: { pattern: /^rounded-bl(?:-(?:none|sm|md|lg|xl|2xl|3xl|full|\[\d+(?:\.\d+)?(?:px|rem|%)\]))?$/, values: new Set<string>() },
  justifyContent: { pattern: /^justify-(?:start|end|center|between|around|evenly)$/, values: new Set(['justify-start', 'justify-center', 'justify-between', 'justify-end', 'justify-around', 'justify-evenly']) },
  alignItems: { pattern: /^items-(?:start|end|center|baseline|stretch)$/, values: new Set(['items-start', 'items-center', 'items-end', 'items-baseline', 'items-stretch']) },
  flexDirection: { pattern: /^flex-(?:row|col)(?:-reverse)?$/, values: new Set(['flex-row', 'flex-col', 'flex-row-reverse', 'flex-col-reverse']) },
  flexWrap: { pattern: /^flex-(?:wrap|nowrap|wrap-reverse)$/, values: new Set(['flex-wrap', 'flex-nowrap', 'flex-wrap-reverse']) },
  gridTemplateColumns: { pattern: /^grid-cols-.+$/, values: new Set(Array.from({ length: 12 }, (_, index) => `grid-cols-${index + 1}`)) },
  borderWidth: { pattern: /^border(?:-(?:0|2|4|8|\[\d+(?:\.\d+)?px\]))?$/, values: new Set(['border-0', 'border', 'border-2', 'border-4', 'border-8']) },
  borderTopWidth: { pattern: /^border-t(?:-(?:0|2|4|8|\[\d+(?:\.\d+)?px\]))?$/, values: new Set<string>() },
  borderRightWidth: { pattern: /^border-r(?:-(?:0|2|4|8|\[\d+(?:\.\d+)?px\]))?$/, values: new Set<string>() },
  borderBottomWidth: { pattern: /^border-b(?:-(?:0|2|4|8|\[\d+(?:\.\d+)?px\]))?$/, values: new Set<string>() },
  borderLeftWidth: { pattern: /^border-l(?:-(?:0|2|4|8|\[\d+(?:\.\d+)?px\]))?$/, values: new Set<string>() },
  borderStyle: { pattern: /^border-(?:solid|dashed|dotted|double|none|hidden)$/, values: new Set(['border-solid', 'border-dashed', 'border-dotted', 'border-double', 'border-none']) },
  borderColor: { pattern: colorUtilityPattern('border'), values: new Set(['border-transparent', 'border-slate-200', 'border-slate-300', 'border-slate-400', 'border-slate-700', 'border-slate-900', 'border-emerald-500', 'border-emerald-600', 'border-blue-500', 'border-blue-600', 'border-rose-500', 'border-white', 'border-black']) },
  ringWidth: { pattern: /^ring(?:-(?:0|1|2|4|8|inset|\[\d+(?:\.\d+)?px\]))?$/, values: new Set(['ring-0', 'ring-1', 'ring-2', 'ring-4', 'ring-8', 'ring']) },
  ringColor: { pattern: colorUtilityPattern('ring'), values: new Set<string>() },
  opacity: { pattern: /^opacity-(?:\d{1,3}|\[.+\])$/, values: new Set<string>() },
  blur: { pattern: /^blur(?:-(?:none|xs|sm|md|lg|xl|2xl|3xl|\[\d+(?:\.\d+)?px\]))?$/, values: new Set(['blur-none']) },
  backdropBlur: { pattern: /^backdrop-blur(?:-(?:none|xs|sm|md|lg|xl|2xl|3xl|\[\d+(?:\.\d+)?px\]))?$/, values: new Set(['backdrop-blur-none']) },
  position: { pattern: /^(?:static|relative|sticky|absolute|fixed)$/, values: new Set(['static', 'relative', 'sticky', 'absolute', 'fixed']) },
  zIndex: { pattern: /^z-(?:auto|\d+|\[-?\d+\])$/, values: new Set(['z-auto', 'z-0', 'z-10', 'z-20', 'z-30', 'z-40', 'z-50']) },
  top: { pattern: /^-?top-[^:]+$/, values: new Set<string>() },
  right: { pattern: /^-?right-[^:]+$/, values: new Set<string>() },
  bottom: { pattern: /^-?bottom-[^:]+$/, values: new Set<string>() },
  left: { pattern: /^-?left-[^:]+$/, values: new Set<string>() },
  inset: { pattern: /^-?inset-[^:]+$/, values: new Set<string>() },
  cursor: { pattern: /^cursor-[a-z-]+$/, values: new Set<string>() },
  whitespace: { pattern: /^whitespace-[a-z-]+$/, values: new Set<string>() },
  overflowWrap: { pattern: /^(?:break-(?:normal|words|all|keep)|wrap-(?:normal|break-word|anywhere))$/, values: new Set(['break-normal', 'break-words', 'break-all', 'break-keep', 'wrap-normal', 'wrap-break-word', 'wrap-anywhere']) },
  lineClamp: { pattern: /^line-clamp-(?:none|[1-6])$/, values: new Set<string>() },
  scale: { pattern: /^scale-(?:\d+|\[\d+(?:\.\d+)?\])$/, values: new Set<string>() },
  rotate: { pattern: /^-?rotate-(?:\d+|\[\d+(?:\.\d+)?deg\])$/, values: new Set<string>() },
  fontStyle: { pattern: /^(?:italic|not-italic)$/, values: new Set(['italic', 'not-italic']) },
  textDecoration: { pattern: /^(?:underline|line-through|no-underline)$/, values: new Set(['underline', 'line-through', 'no-underline']) },
};

/** Allowed variant and responsive prefixes */
export const ALLOWED_UTILITY_VARIANTS = new Set(['', 'sm', 'md', 'lg', 'xl', '2xl', 'hover', 'focus', 'focus-visible', 'active', 'dark']);

function validateTailwindUtilityChange(
  property: EditableStyleProperty,
  value: string,
  breakpoint = '',
  verifiedResponsiveScope = false,
) {
  const rule = editableUtilities[property];
  if (!rule || !(rule.values.has(value) || (isSizeUtility(property, value) || layoutUtility(property, value)) || appearanceValue(property, value)) || !ALLOWED_UTILITY_VARIANTS.has(breakpoint) && !(verifiedResponsiveScope && /^(?:[a-z0-9][a-z0-9-]{0,31}:max-)?[a-z0-9][a-z0-9-]{0,31}$/i.test(breakpoint))) {
    throw new Error('That style value or breakpoint is not supported.');
  }
  return rule;
}

function replaceStaticClassToken(
  original: string,
  options: {
    property: EditableStyleProperty;
    value: string;
    breakpoint?: string;
    verifiedResponsiveScope?: boolean;
    important?: boolean;
  },
) {
  const { property, value, breakpoint = '', verifiedResponsiveScope = false, important = false } = options;
  const rule = validateTailwindUtilityChange(property, value, breakpoint, verifiedResponsiveScope);
  const prefix = breakpoint ? `${breakpoint}:` : '';
  const spans = [...original.matchAll(/\S+/g)].map(match => ({ token: match[0], start: match.index }));
  const tokens = spans.map(span => span.token);
  const baseUtility = (token: string) => token.slice(prefix.length).replace(/^!|!$/g, '');
  const effects = property === 'backgroundImage' || property === 'boxShadow';
  const matches = tokens.map((token, index) => ({ token, index })).filter(({ token }) => token.startsWith(prefix) && (rule.pattern.test(baseUtility(token)) || (isSizeUtility(property, baseUtility(token)) || layoutUtility(property, baseUtility(token)))));
  if (Object.hasOwn(sizePrefixes, property)) {
    const family = sizePrefixes[property as SizeProperty] + '-';
    const unsupported = tokens.find(token => token.startsWith(prefix) && baseUtility(token).startsWith(family)
      && !matches.some(match => match.token === token));
    if (unsupported) return { success: false as const, reason: 'This size is controlled by a custom source declaration.' };
  }
  if (!effects && matches.length > 1) return { success: false as const, reason: 'This element has conflicting styles in this state. Resolve the conflict in code before editing.' };
  if (matches.some(({ token }) => token.includes('[') && !(rule.values.has(baseUtility(token)) || (isSizeUtility(property, baseUtility(token)) || layoutUtility(property, baseUtility(token))) || appearanceValue(property, baseUtility(token)) || property === 'backgroundImage' && /^(?:from|via|to)-\[(?:#[a-f0-9]{3,8}|\d{1,3}%)\]$/i.test(baseUtility(token)) || property === 'boxShadow' && /^shadow-\[#[a-f0-9]{3,8}\](?:\/\d{1,3})?$/i.test(baseUtility(token))) || (property.startsWith('transition') && !(rule.values.has(baseUtility(token)) || appearanceValue(property, baseUtility(token)))))) {
    return { success: false as const, reason: 'This style uses a custom value that cannot be replaced safely. Nothing was changed.' };
  }
  if (effects) {
    const local = tokens.filter(token => token.startsWith(prefix) && !baseUtility(token).split('[')[0].includes(':')).map(baseUtility);
    if (property === 'backgroundImage' && local.some(token => /^bg-(?:radial|conic|\()/.test(token))) return { success: false as const, reason: 'This background uses a radial, conic or variable fill. Edit it in source.' };
    if (property === 'backgroundImage' && local.some(token => /^bg-\[/.test(token) && !/^bg-\[#[a-f0-9]+\]$/i.test(token) && !parseGradient(token))) return { success: false as const, reason: 'This background uses a custom image or layered fill. Edit it in source.' };
    if (property === 'boxShadow' && local.some(token => /^(?:inset-shadow|shadow-inset)/.test(token))) return { success: false as const, reason: 'This element uses an inset shadow. Edit it in source.' };
    const geometry = matches.filter(({ token }) => !(property === 'boxShadow' && /^shadow-\[#[a-f0-9]{3,8}\](?:\/\d{1,3})?$/i.test(baseUtility(token)))).filter(({ token }) => property === 'backgroundImage' ? /^bg-/.test(baseUtility(token)) : /^shadow(?:$|-(?:none|sm|md|lg|xl|2xl|xs|2xs|\[))/.test(baseUtility(token)));
    if (geometry.length > 1) return { success: false as const, reason: 'Resolve conflicting effects in source before editing.' };
  }
  const index = matches[0]?.index ?? -1;
  const oldToken = effects ? matches.map(item => item.token).join(' ') : index >= 0 ? tokens[index] : '';
  const nextToken = `${prefix}${important || matches.some(({ token }) => token.slice(prefix.length).startsWith('!') || token.endsWith('!')) ? '!' : ''}${value}`;
  let updated = original;
  if (oldToken !== nextToken) {
    if (index < 0) {
      const last = spans.at(-1);
      const end = last ? last.start + last.token.length : 0;
      updated = original.slice(0, end) + (last ? ' ' : '') + nextToken + original.slice(end);
    } else {
      for (const { index: removed } of matches.slice(1).reverse()) {
        const span = spans[removed];
        const previous = spans[removed - 1];
        updated = updated.slice(0, previous.start + previous.token.length) + updated.slice(span.start + span.token.length);
      }
      const span = spans[index];
      updated = updated.slice(0, span.start) + nextToken + updated.slice(span.start + span.token.length);
    }
  }
  return { success: true as const, updated, oldToken, newToken: nextToken };
}

/** Update one statically-defined Tailwind utility while preserving every other source token. */
export function updateStaticTailwindClass(options: { sourceText?: string; filePath: string; line?: number; column?: number; elementId?: string; property: EditableStyleProperty; value: string; breakpoint?: string; verifiedResponsiveScope?: boolean; dryRun?: boolean; important?: boolean; skipInspect?: boolean }) {
  const { filePath, line, column, elementId, property, value, breakpoint = '', dryRun = false, skipInspect = false } = options;
  validateTailwindUtilityChange(property, value, breakpoint, options.verifiedResponsiveScope);

  const originalSource = options.sourceText ?? readFileSync(filePath, 'utf8');
  // Parse without the BOM so source coordinates match the file-backed AST.
  const bom = originalSource.startsWith('\uFEFF') ? '\uFEFF' : '';
  const parseSource = originalSource.slice(bom.length);
  if (isTemplateSourceFile(filePath)) {
    if (options.sourceText !== undefined && !dryRun) throw new Error('Draft source is read-only until Save.');
    const replacedTemplate = updateTemplateTailwindClass({ ...options, sourceText: parseSource, dryRun: true }, (original) => replaceStaticClassToken(original, {
      property,
      value,
      breakpoint,
      verifiedResponsiveScope: options.verifiedResponsiveScope,
      important: options.important,
    }));
    if (!replacedTemplate.success) return replacedTemplate;
    if (!dryRun && replacedTemplate.updatedSource && replacedTemplate.newClassName !== replacedTemplate.oldClassName) {
      writeFileSync(filePath, bom + replacedTemplate.updatedSource);
    }
    return {
      ...replacedTemplate,
      updatedSource: dryRun && replacedTemplate.updatedSource ? bom + replacedTemplate.updatedSource : undefined,
      originalSource: dryRun ? originalSource : undefined,
    };
  }
  if (!skipInspect) {
    const inspected = inspectElement({ filePath, line, column, elementId, sourceText: parseSource });
    if (!inspected.found || !inspected.safeToEdit || typeof inspected.className !== 'string') {
      return { success: false as const, reason: inspected.reason || 'This element cannot be edited safely.' };
    }
  }

  if (options.sourceText !== undefined && !dryRun) throw new Error('Draft source is read-only until Save.');
  const ast = openAstSourceFile(filePath, dryRun || options.sourceText !== undefined ? parseSource : undefined, dryRun);
  try {
  const { project, sourceFile } = ast;
  const elements = [
    ...sourceFile.getDescendantsOfKind(SyntaxKind.JsxOpeningElement),
    ...sourceFile.getDescendantsOfKind(SyntaxKind.JsxSelfClosingElement),
  ];
  const target = elements.find((element) => {
    const idAttr = element.getAttribute('id');
    if (elementId && idAttr && Node.isJsxAttribute(idAttr) && idAttr.getInitializer() && Node.isStringLiteral(idAttr.getInitializer()!) && (idAttr.getInitializer() as StringLiteral).getLiteralValue() === elementId) return true;
    if (elementId) return false;
    if (column !== undefined) {
      const pos = sourceFile.getLineAndColumnAtPos(element.getStart());
      return pos.line === line && pos.column === column;
    }
    return line !== undefined && element.getStartLineNumber() === line;
  });
  if (!target) return { success: false as const, reason: 'The selected source element could not be found.' };
  if ((property === 'objectFit' || property === 'objectPosition') && !['img', 'video'].includes(target.getTagNameNode().getText()) && !isNextImage(target)) return { success: false as const, reason: 'Choose a source-mapped image to adjust its framing.' };
  if (options.important && !isActionElement(target)) return { success: false as const, reason: 'Button style priority is only available on links and buttons.' };

  const classAttr = target.getAttribute('className');
  if (!classAttr || !Node.isJsxAttribute(classAttr)) return { success: false as const, reason: 'This element has no editable className.' };
  const initializer = classAttr.getInitializer();
  const literal = editableClassLiteral(initializer);
  if (!literal) return { success: false as const, reason: 'This element uses dynamic styles and cannot be edited safely.' };

  const original = literal.getLiteralValue();
  const rawLiteral = literal.getText();
  const rawContent = rawLiteral.slice(1, -1);
  if (rawContent !== original) return { success: false as const, reason: 'This className contains JavaScript escapes. Edit the literal in source to preserve its spelling.' };
  const replaced = replaceStaticClassToken(original, {
    property,
    value,
    breakpoint,
    verifiedResponsiveScope: options.verifiedResponsiveScope,
    important: options.important,
  });
  if (!replaced.success) return { success: false as const, reason: replaced.reason };
  const { updated, oldToken, newToken } = replaced;
  const targetLine = target.getStartLineNumber();
  const start = literal.getStart();
  const replacement = serializeClassLiteral(literal, updated);
  if (!replacement) return { success: false as const, reason: 'The updated className cannot be represented safely.' };
  const updatedSource = parseSource.slice(0, start) + replacement + parseSource.slice(start + rawLiteral.length);
  if (!dryRun && updated !== original) {
    project.getFileSystem().writeFileSync(sourceFile.getFilePath(), bom + updatedSource);
  }
  return { success: true as const, oldClassName: original, newClassName: updated, oldToken, newToken, filePath, line: targetLine, updatedSource: dryRun ? bom + updatedSource : undefined, originalSource: dryRun ? originalSource : undefined };
  } finally {
    ast.dispose();
  }
}

interface ExtractedTextSegment {
  start: number;
  end: number;
  text: string;
  className: string | null;
  nodePos: number;
  nodeEnd: number;
  leadingIndent: string;
  trailingIndent: string;
  lineBreak?: true;
  spanElement?: JsxOpeningElement;
  spanLiteral?: StringLiteral;
}

function readStaticSpanChildrenText(spanElement: import('ts-morph').JsxElement): string | null {
  let text = '';
  for (const child of spanElement.getJsxChildren()) {
    if (Node.isJsxText(child)) {
      text += renderJsxText(child.getFullText());
      continue;
    }
    if (Node.isJsxExpression(child)) {
      const expr = child.getExpression();
      if (expr && Node.isStringLiteral(expr)) {
        text += expr.getLiteralValue();
        continue;
      }
      if (!expr) continue;
    }
    return null;
  }
  return text;
}

function extractStaticTextSegments(element: JsxOpeningElement, includeEmptySpans = false) {
  const parent = element.getParent();
  if (!Node.isJsxElement(parent)) return null;
  const segments: ExtractedTextSegment[] = [];
  let offset = 0;
  let fullText = '';
  const emptyLine = (position: number) => ({ start: offset, end: offset, text: '', className: null,
    nodePos: position, nodeEnd: position, leadingIndent: '', trailingIndent: '' });
  for (const child of parent.getJsxChildren()) {
    if (Node.isJsxSelfClosingElement(child) && child.getTagNameNode().getText() === 'br') {
      if (includeEmptySpans && (!segments.length || segments.at(-1)?.lineBreak)) segments.push(emptyLine(child.getStart()));
      segments.push({ ...emptyLine(child.getStart()), nodeEnd: child.getEnd(), lineBreak: true });
      continue;
    }
    if (Node.isJsxText(child)) {
      const raw = child.getFullText();
      const text = renderJsxText(raw);
      if (!text) continue;
      const leadingRaw = raw.match(/^\s*/)?.[0] || '';
      const trailingRaw = raw.match(/\s*$/)?.[0] || '';
      segments.push({
        start: offset,
        end: offset + text.length,
        text,
        className: null,
        nodePos: child.getPos(),
        nodeEnd: child.getEnd(),
        leadingIndent: /[\r\n]/.test(leadingRaw) ? leadingRaw : '',
        trailingIndent: /[\r\n]/.test(trailingRaw) ? trailingRaw : '',
      });
      fullText += text;
      offset += text.length;
      continue;
    }
    if (Node.isJsxExpression(child)) {
      const expr = child.getExpression();
      if (!expr) continue;
      if (!Node.isStringLiteral(expr)) return null;
      const text = expr.getLiteralValue();
      if (!text) continue;
      segments.push({
        start: offset,
        end: offset + text.length,
        text,
        className: null,
        nodePos: child.getPos(),
        nodeEnd: child.getEnd(),
        leadingIndent: '',
        trailingIndent: '',
      });
      fullText += text;
      offset += text.length;
      continue;
    }
    if (Node.isJsxElement(child) && child.getOpeningElement().getTagNameNode().getText() === 'span') {
      const open = child.getOpeningElement();
      const attrs = open.getAttributes();
      if (attrs.some(attr => !Node.isJsxAttribute(attr) || attr.getNameNode().getText() !== 'className')) return null;
      const classAttr = open.getAttribute('className');
      let className = '';
      let spanLiteral: StringLiteral | undefined;
      if (classAttr && Node.isJsxAttribute(classAttr)) {
        const literal = editableClassLiteral(classAttr.getInitializer());
        if (!literal) return null;
        className = literal.getLiteralValue();
        const rawLiteral = literal.getText();
        if (rawLiteral.slice(1, -1) !== className) return null;
        spanLiteral = literal;
      }
      const text = readStaticSpanChildrenText(child);
      if (text === null) return null;
      if (!text && !includeEmptySpans) continue;
      segments.push({
        start: offset,
        end: offset + text.length,
        text,
        className,
        nodePos: child.getPos(),
        nodeEnd: child.getEnd(),
        leadingIndent: '',
        trailingIndent: '',
        spanElement: open,
        spanLiteral,
      });
      fullText += text;
      offset += text.length;
      continue;
    }
    return null;
  }
  const last = segments.at(-1);
  if (includeEmptySpans && last?.lineBreak) segments.push(emptyLine(last.nodeEnd));
  if (!segments.length) return null;
  return { segments, fullText };
}

/** Read coalesced static text, inline spans, and authored breaks for canvas draft rendering. */
export function readElementTextSegments(element: JsxOpeningElement | JsxSelfClosingElement, includeEmptySpans = false): CanvasTextSegment[] | undefined {
  if (!Node.isJsxOpeningElement(element)) return undefined;
  const extracted = extractStaticTextSegments(element, includeEmptySpans);
  if (!extracted) return undefined;
  const out: CanvasTextSegment[] = [];
  for (const segment of extracted.segments) {
    const previous = out.at(-1);
    if (!segment.lineBreak && segment.className === null && previous && !previous.lineBreak && previous.className === null) {
      previous.text += segment.text;
    } else {
      out.push(segment.lineBreak ? { text: '', className: null, lineBreak: true } : { text: segment.text, className: segment.className });
    }
  }
  return out;
}

export function readEditableTextSegments(element: JsxOpeningElement | JsxSelfClosingElement) {
  if (!/^(h[1-6]|p|span|label)$/.test(element.getTagNameNode().getText())) return undefined;
  const segments = readElementTextSegments(element, true);
  return segments?.some(segment => segment.className !== null) ||
    (segments?.some(segment => segment.lineBreak) && segments.some(segment => segment.text.trim())) ? segments : undefined;
}

function replaceStaticTextSegments(element: JsxOpeningElement, source: string, { before, after }: { before: string[]; after: string[] }) {
  const originals = readEditableTextSegments(element);
  const extracted = extractStaticTextSegments(element, true);
  if (!originals || !extracted || before.length !== originals.length || after.length !== originals.length ||
      originals.some((segment, index) => segment.text !== before[index] || segment.lineBreak && after[index] !== '')) {
    return { success: false as const, reason: 'The text changed. Select the element again to edit its current wording.' };
  }
  const oldValue = before.join('');
  const newValue = after.join('');
  if (!newValue.trim() || newValue.length > 2000 || /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(newValue)) {
    return { success: false as const, reason: 'Enter between 1 and 2,000 characters of text.' };
  }
  const edits: Array<{ start: number; end: number; value: string }> = [];
  let index = -1;
  let previousPlain = false;
  for (const segment of extracted.segments) {
    if (segment.lineBreak) {
      index++;
      previousPlain = false;
      continue;
    }
    const plain = !segment.spanElement;
    const continuation = plain && previousPlain;
    if (!continuation) index++;
    previousPlain = plain;
    if (after[index] === before[index]) continue;
    if (segment.spanElement) {
      const span = segment.spanElement.getParent();
      if (!Node.isJsxElement(span)) return { success: false as const, reason: 'The inline text could not be verified.' };
      const pieces = span.getJsxChildren().filter(child => Node.isJsxText(child) || Node.isJsxExpression(child) && child.getExpression());
      const value = `{${JSON.stringify(after[index])}}`;
      if (!pieces.length) {
        const position = segment.spanElement.getEnd();
        edits.push({ start: position, end: position, value });
      }
      pieces.forEach((child, pieceIndex) => edits.push({ start: child.getPos(), end: child.getEnd(), value: pieceIndex === 0 ? value : '' }));
    } else {
      const text = continuation ? '' : after[index];
      edits.push({ start: segment.nodePos, end: segment.nodeEnd, value: `${segment.leadingIndent}{${JSON.stringify(text)}}${segment.trailingIndent}` });
    }
  }
  const updatedSource = edits.reverse().reduce((result, edit) => result.slice(0, edit.start) + edit.value + result.slice(edit.end), source);
  return { success: true as const, oldValue, newValue, updatedSource };
}

function serializeInlineJsxPiece(text: string, afterNewline: boolean, beforeNewline: boolean): string {
  if (!text) return '';
  const needsExpression = /[<>{}&\r\n]| {2}/.test(text)
    || ((afterNewline || /^\s+$/.test(text)) && /^\s/.test(text))
    || ((beforeNewline || /^\s+$/.test(text)) && /\s$/.test(text));
  return needsExpression ? `{${JSON.stringify(text)}}` : text;
}

/** Style a highlighted range inside static JSX text by creating or updating an inline <span> without nesting. */
export function updateStaticJsxTextSpan(options: {
  sourceText?: string;
  filePath: string;
  line?: number;
  column?: number;
  elementId?: string;
  start: number;
  end: number;
  selectedText?: string;
  property: EditableStyleProperty;
  value: string;
  breakpoint?: string;
  verifiedResponsiveScope?: boolean;
  important?: boolean;
  dryRun?: boolean;
}) {
  const { filePath, line, column, elementId, start, end, selectedText, property, value, breakpoint = '', verifiedResponsiveScope = false, important = false, dryRun = false } = options;
  if (!(INLINE_SPAN_STYLE_PROPERTIES as ReadonlySet<string>).has(property)) {
    return { success: false as const, reason: 'This property cannot be applied to a partial text selection.' };
  }
  validateTailwindUtilityChange(property, value, breakpoint, verifiedResponsiveScope);
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end <= start) {
    return { success: false as const, reason: 'Highlight a range of text first.' };
  }

  const originalSource = options.sourceText ?? readFileSync(filePath, 'utf8');
  const bom = originalSource.startsWith('\uFEFF') ? '\uFEFF' : '';
  const parseSource = originalSource.slice(bom.length);
  if (options.sourceText !== undefined && !dryRun) throw new Error('Draft source is read-only until Save.');

  const ast = openAstSourceFile(filePath, dryRun || options.sourceText !== undefined ? parseSource : undefined, dryRun);
  try {
    const { project, sourceFile } = ast;
    const elements = [
      ...sourceFile.getDescendantsOfKind(SyntaxKind.JsxOpeningElement),
      ...sourceFile.getDescendantsOfKind(SyntaxKind.JsxSelfClosingElement),
    ].sort((a, b) => a.getStart() - b.getStart());
    const target = elements.find((element) => {
      const idAttr = element.getAttribute('id');
      if (elementId && idAttr && Node.isJsxAttribute(idAttr) && idAttr.getInitializer() && Node.isStringLiteral(idAttr.getInitializer()!) && (idAttr.getInitializer() as StringLiteral).getLiteralValue() === elementId) return true;
      if (elementId) return false;
      if (column !== undefined) {
        const position = sourceFile.getLineAndColumnAtPos(element.getStart());
        return position.line === line && position.column === column;
      }
      return line !== undefined && element.getStartLineNumber() === line;
    });
    if (!target || !Node.isJsxOpeningElement(target)) {
      return { success: false as const, reason: 'Select a text element with a stable source mapping.' };
    }
    if (isElementInsideLoop(target)) {
      return { success: false as const, reason: 'Partial text styling inside repeated items is not supported yet.' };
    }
    const extracted = extractStaticTextSegments(target);
    if (!extracted) {
      return { success: false as const, reason: 'Highlight inside a static text block to style part of it.' };
    }
    if (end > extracted.fullText.length) {
      return { success: false as const, reason: 'Selection bounds are out of range for the current text.' };
    }
    if (selectedText !== undefined && extracted.fullText.slice(start, end) !== selectedText) {
      return { success: false as const, reason: 'The selected text changed in source. Reselect the phrase cleanly.' };
    }

    const chosen = extracted.fullText.slice(start, end);
    if (!chosen.trim()) {
      return { success: false as const, reason: 'Highlight visible text to style it.' };
    }

    const edits: { start: number; end: number; value: string }[] = [];
    const spanInsertions: { index: number; count: number }[] = [];
    const selectedSegments = extracted.segments.filter(segment => !segment.lineBreak && segment.start < end && segment.end > start);
    const makeClass = (classes: string) => classes ? ` className="${classes}"` : '';
    const makeSpan = (classes: string, text: string) =>
      `<span${makeClass(classes)}>${serializeInlineJsxPiece(text, false, false)}</span>`;
    let styleChange: Extract<ReturnType<typeof replaceStaticClassToken>, { success: true }> | undefined;
    let sharedClasses: string[] | undefined;
    for (const segment of selectedSegments) {
      const originalClasses = segment.className ?? '';
      const replaced = replaceStaticClassToken(originalClasses, { property, value, breakpoint, verifiedResponsiveScope, important });
      if (!replaced.success) return { success: false as const, reason: replaced.reason };
      styleChange ??= replaced;
      const tokens = replaced.updated.split(/\s+/).filter(Boolean);
      sharedClasses = sharedClasses?.filter(token => tokens.includes(token)) ?? tokens;
      if (segment.spanElement && replaced.updated === segment.className) continue;

      const pieceStart = Math.max(start - segment.start, 0);
      const pieceEnd = Math.min(end - segment.start, segment.text.length);
      const prefix = segment.text.slice(0, pieceStart);
      const selected = segment.text.slice(pieceStart, pieceEnd);
      const suffix = segment.text.slice(pieceEnd);
      if (replaced.updated.includes('"') || originalClasses.includes('"')) {
        return { success: false as const, reason: 'The updated className cannot be represented safely.' };
      }
      if (segment.spanElement && !prefix && !suffix) {
        const literal = segment.spanLiteral;
        const tagEnd = segment.spanElement.getTagNameNode().getEnd();
        const quote = literal?.getText()[0];
        const jsxAttribute = literal && Node.isJsxAttribute(literal.getParent());
        if (jsxAttribute && quote && replaced.updated.includes(quote)) {
          return { success: false as const, reason: 'The updated className cannot be represented safely.' };
        }
        edits.push(literal ? {
          start: literal.getStart(), end: literal.getEnd(),
          value: jsxAttribute ? `${quote}${replaced.updated}${quote}` : JSON.stringify(replaced.updated),
        } : { start: tagEnd, end: tagEnd, value: makeClass(replaced.updated) });
      } else if (segment.spanElement) {
        const parts = [prefix && makeSpan(originalClasses, prefix), makeSpan(replaced.updated, selected), suffix && makeSpan(originalClasses, suffix)].filter(Boolean);
        edits.push({ start: segment.nodePos, end: segment.nodeEnd, value: parts.join('') });
        spanInsertions.push({ index: elements.indexOf(segment.spanElement) + 1, count: parts.length - 1 });
      } else {
        const before = serializeInlineJsxPiece(prefix, Boolean(segment.leadingIndent), false);
        const after = serializeInlineJsxPiece(suffix, false, Boolean(segment.trailingIndent));
        edits.push({ start: segment.nodePos, end: segment.nodeEnd, value: `${segment.leadingIndent}${before}${makeSpan(replaced.updated, selected)}${after}${segment.trailingIndent}` });
        spanInsertions.push({ index: elements.filter(node => node.getStart() < segment.nodePos).length, count: 1 });
      }
    }
    if (!styleChange) return { success: false as const, reason: 'Highlight visible text to style it.' };
    const updatedSource = edits.reverse().reduce((source, edit) => source.slice(0, edit.start) + edit.value + source.slice(edit.end), parseSource);

    if (hasParseDiagnostics(updatedSource)) {
      return { success: false as const, reason: 'Could not update the selected text phrase safely.' };
    }
    if (!dryRun && updatedSource !== parseSource) {
      project.getFileSystem().writeFileSync(sourceFile.getFilePath(), bom + updatedSource);
    }
    return {
      success: true as const,
      filePath,
      line: target.getStartLineNumber(),
      selectedText: chosen,
      oldSpanClassName: selectedSegments[0].className ?? '',
      newSpanClassName: selectedSegments.length === 1 ? styleChange.updated : sharedClasses?.join(' ') ?? '',
      oldToken: styleChange.oldToken,
      newToken: styleChange.newToken,
      spanInsertions,
      updatedSource: dryRun ? bom + updatedSource : undefined,
      originalSource: dryRun ? originalSource : undefined,
    };
  } finally {
    ast.dispose();
  }
}

export type ClassTokenOptions = {
  sourceText?: string;
  filePath: string;
  line?: number;
  column?: number;
  elementId?: string;
  dryRun?: boolean;
} & ({ operation: 'add' | 'remove'; token: string } | { operation: 'slider-thumb'; values: SliderThumbValues });

const SAFE_RAW_TOKEN_RE = /^(?:!|-)?(?:[a-z0-9-]+:)*(?:!|-)?[a-z0-9/_.\[\](),%#-]+$/i;

export function isStaticRangeInput(element: JsxOpeningElement | JsxSelfClosingElement) {
  if (element.getTagNameNode().getText() !== 'input') return false;
  const attributes = element.getAttributes();
  const type = element.getAttribute('type');
  const classes = element.getAttribute('className');
  if (!Node.isJsxAttribute(type) || !Node.isJsxAttribute(classes)) return false;
  const overrideFrom = Math.min(attributes.indexOf(type), attributes.indexOf(classes)) + 1;
  if (attributes.slice(overrideFrom).some(attr => attr !== type && attr !== classes
    && (Node.isJsxSpreadAttribute(attr) || ['type', 'className'].includes(attr.getNameNode().getText())))) return false;
  const value = type.getInitializer();
  const literal = Node.isJsxExpression(value) ? value.getExpression() : value;
  return Node.isStringLiteral(literal) && literal.getLiteralValue().toLowerCase() === 'range';
}

/** Updates verified Tailwind utility tokens on a static JSX className literal. */
export function updateStaticClassToken(options: ClassTokenOptions) {
  const { filePath, line, column, elementId, operation, dryRun = false } = options;
  const trimmed = options.operation === 'slider-thumb' ? '' : (options.token || '').trim();
  if (operation !== 'slider-thumb' && (!trimmed || trimmed.length > 128 || /\s/.test(trimmed) || !SAFE_RAW_TOKEN_RE.test(trimmed))) {
    return { success: false as const, reason: 'Enter a valid single Tailwind utility class without spaces.' };
  }
  const originalSource = options.sourceText ?? readFileSync(filePath, 'utf8');
  const bom = originalSource.startsWith('\uFEFF') ? '\uFEFF' : '';
  const parseSource = originalSource.slice(bom.length);
  const inspected = inspectElement({ filePath, line, column, elementId, sourceText: parseSource });
  if (!inspected.found || !inspected.safeToEdit) {
    return { success: false as const, reason: inspected.reason || 'This element cannot be edited safely.' };
  }
  if (options.sourceText !== undefined && !dryRun) throw new Error('Draft source is read-only until Save.');
  const ast = openAstSourceFile(filePath, dryRun || options.sourceText !== undefined ? parseSource : undefined, dryRun);
  try {
    const { project, sourceFile } = ast;
    const elements = [
      ...sourceFile.getDescendantsOfKind(SyntaxKind.JsxOpeningElement),
      ...sourceFile.getDescendantsOfKind(SyntaxKind.JsxSelfClosingElement),
    ];
    const target = elements.find((element) => {
      const idAttr = element.getAttribute('id');
      if (elementId && idAttr && Node.isJsxAttribute(idAttr) && idAttr.getInitializer() && Node.isStringLiteral(idAttr.getInitializer()!) && (idAttr.getInitializer() as StringLiteral).getLiteralValue() === elementId) return true;
      if (elementId) return false;
      if (column !== undefined) {
        const position = sourceFile.getLineAndColumnAtPos(element.getStart());
        return position.line === line && position.column === column;
      }
      return line !== undefined && element.getStartLineNumber() === line;
    });
    if (!target) return { success: false as const, reason: 'The selected source element could not be found.' };
    if (operation === 'slider-thumb' && !isStaticRangeInput(target)) {
      return { success: false as const, reason: 'Select a native range input with a literal type and className.' };
    }
    const classAttr = target.getAttribute('className');
    if (!classAttr || !Node.isJsxAttribute(classAttr)) {
      if (operation === 'remove') return { success: true as const, oldClassName: '', newClassName: '', oldToken: '', newToken: '', filePath, line: target.getStartLineNumber() };
      const tagEnd = target.getTagNameNode().getEnd();
      const updatedSource = parseSource.slice(0, tagEnd) + ` className="${trimmed}"` + parseSource.slice(tagEnd);
      if (hasParseDiagnostics(updatedSource)) return { success: false as const, reason: 'Could not add class safely.' };
      if (!dryRun) project.getFileSystem().writeFileSync(sourceFile.getFilePath(), bom + updatedSource);
      return { success: true as const, oldClassName: '', newClassName: trimmed, oldToken: '', newToken: trimmed, filePath, line: target.getStartLineNumber(), updatedSource: dryRun ? bom + updatedSource : undefined, originalSource: dryRun ? originalSource : undefined };
    }
    const initializer = classAttr.getInitializer();
    const literal = editableClassLiteral(initializer);
    if (!literal) return { success: false as const, reason: 'This element uses dynamic styles and cannot be edited safely.' };
    const original = literal.getLiteralValue();
    const rawLiteral = literal.getText();
    if (rawLiteral.slice(1, -1) !== original) return { success: false as const, reason: 'This className contains JavaScript escapes.' };
    if (options.operation === 'slider-thumb') {
      if (Node.isCallExpression(literal.getParent())) return { success: false as const, reason: 'The slider thumb needs an unmerged className literal.' };
      let replacements: Map<string, string>;
      try { replacements = planSliderThumb(original, options.values); }
      catch (error) { return { success: false as const, reason: error instanceof Error ? error.message : 'This slider thumb cannot be edited safely.' }; }
      const updated = original.replace(/\S+/g, token => replacements.get(token) ?? token);
      const start = literal.getStart();
      const replacement = serializeClassLiteral(literal, updated);
      if (!replacement) return { success: false as const, reason: 'The updated className cannot be represented safely.' };
      const updatedSource = bom + parseSource.slice(0, start) + replacement + parseSource.slice(start + rawLiteral.length);
      if (!dryRun && updated !== original) project.getFileSystem().writeFileSync(sourceFile.getFilePath(), updatedSource);
      return { success: true as const, oldClassName: original, newClassName: updated, filePath, line: target.getStartLineNumber(),
        oldToken: [...replacements.keys()].join(' '), newToken: [...replacements.values()].join(' '),
        updatedSource: dryRun ? updatedSource : undefined, originalSource: dryRun ? originalSource : undefined };
    }
    const tokens = original.split(/\s+/).filter(Boolean);
    let nextTokens = tokens;
    if (operation === 'add') {
      if (tokens.includes(trimmed)) {
        return { success: true as const, oldClassName: original, newClassName: original, oldToken: trimmed, newToken: trimmed, filePath, line: target.getStartLineNumber(), updatedSource: dryRun ? bom + parseSource : undefined, originalSource: dryRun ? originalSource : undefined };
      }
      nextTokens = [...tokens, trimmed];
    } else {
      if (!tokens.includes(trimmed)) {
        return { success: true as const, oldClassName: original, newClassName: original, oldToken: '', newToken: '', filePath, line: target.getStartLineNumber(), updatedSource: dryRun ? bom + parseSource : undefined, originalSource: dryRun ? originalSource : undefined };
      }
      nextTokens = tokens.filter((t) => t !== trimmed);
    }
    const updated = nextTokens.join(' ');
    const start = literal.getStart();
    const updatedSource = parseSource.slice(0, start + 1) + updated + parseSource.slice(start + rawLiteral.length - 1);
    if (hasParseDiagnostics(updatedSource)) return { success: false as const, reason: 'Updating this class would produce invalid JSX syntax.' };
    if (!dryRun && updated !== original) project.getFileSystem().writeFileSync(sourceFile.getFilePath(), bom + updatedSource);
    return {
      success: true as const,
      oldClassName: original,
      newClassName: updated,
      oldToken: operation === 'remove' ? trimmed : '',
      newToken: operation === 'add' ? trimmed : '',
      filePath,
      line: target.getStartLineNumber(),
      updatedSource: dryRun ? bom + updatedSource : undefined,
      originalSource: dryRun ? originalSource : undefined,
    };
  } finally {
    ast.dispose();
  }
}

const CONTAINER_INSERT_TAGS = new Set([
  'section', 'div', 'main', 'header', 'footer', 'nav', 'article', 'aside', 'ul', 'ol', 'form',
]);

export function insertElement(options: {
  filePath: string;
  sourceText?: string;
  line?: number;
  column?: number;
  elementId?: string;
  tagName?: string;
  presetId: string;
  position?: 'inside-end' | 'after';
  dryRun?: boolean;
}) {
  const { filePath, line, column, elementId, presetId, dryRun = false } = options;
  const preset = INSERTABLE_ELEMENT_PRESETS.find((p) => p.id === presetId);
  if (!preset) {
    return { success: false as const, refusedSafely: true, reason: 'Choose a valid asset block to insert.', filePath };
  }
  if (options.sourceText !== undefined && !dryRun) throw new Error('Draft source is read-only until Save.');
  const ast = openAstSourceFile(filePath, options.sourceText, dryRun);
  try {
    const { project, sourceFile } = ast;
    const elements = [
      ...sourceFile.getDescendantsOfKind(SyntaxKind.JsxOpeningElement),
      ...sourceFile.getDescendantsOfKind(SyntaxKind.JsxSelfClosingElement),
    ];
    let targetElement: JsxOpeningElement | JsxSelfClosingElement | undefined;
    if (elementId) {
      targetElement = elements.find((el) => {
        const idAttr = el.getAttribute('id');
        return idAttr && Node.isJsxAttribute(idAttr) && idAttr.getInitializer() && Node.isStringLiteral(idAttr.getInitializer()!) && (idAttr.getInitializer() as StringLiteral).getLiteralValue() === elementId;
      });
    }
    if (!targetElement && line !== undefined) {
      const matchingLine = elements.filter((el) => el.getStartLineNumber() === line);
      if (matchingLine.length === 1) {
        if (!options.tagName || matchingLine[0].getTagNameNode().getText().toLowerCase() === options.tagName.toLowerCase()) {
          targetElement = matchingLine[0];
        }
      } else if (matchingLine.length > 1 && column !== undefined && options.tagName) {
        targetElement = matchingLine.find((el) => {
          const pos = sourceFile.getLineAndColumnAtPos(el.getStart());
          return pos.column === column && el.getTagNameNode().getText().toLowerCase() === options.tagName!.toLowerCase();
        });
      }
    }
    if (!targetElement) {
      targetElement = elements.find((el) => CONTAINER_INSERT_TAGS.has(el.getTagNameNode().getText().toLowerCase())) || elements[0];
    }
    if (!targetElement) {
      return { success: false as const, refusedSafely: true, reason: 'Select a container or element to insert into.', filePath };
    }
    const targetLine = targetElement.getStartLineNumber();
    if (isElementInsideLoop(targetElement)) {
      return { success: false as const, refusedSafely: true, reason: 'Cannot insert relative to a generated list item.', filePath, line: targetLine };
    }
    if (isComponentUsedMultipleTimes(targetElement, project)) {
      return { success: false as const, refusedSafely: true, reason: "can't edit this safely: component used in several places", filePath, line: targetLine };
    }

    const fullTargetNode = Node.isJsxOpeningElement(targetElement) ? targetElement.getParent() : targetElement;
    if (!fullTargetNode) {
      return { success: false as const, refusedSafely: true, reason: 'Could not resolve JSX node for insertion.', filePath };
    }
    const originalSource = sourceFile.getFullText();
    const isCRLF = originalSource.includes('\r\n');
    const newline = isCRLF ? '\r\n' : '\n';

    const targetTagLower = targetElement.getTagNameNode().getText().toLowerCase();
    const canInsertInside =
      options.position !== 'after' &&
      Node.isJsxElement(fullTargetNode) &&
      CONTAINER_INSERT_TAGS.has(targetTagLower);

    const buildJsxSnippet = (indent: string): string => {
      if (preset.selfClosing) {
        return `<${preset.tag} className="${preset.classes}" />`;
      }
      const buttonType = preset.tag === 'button' ? ' type="button"' : '';
      if (preset.children?.length) {
        const innerLines = preset.children.map((ch) => `${indent}  <${ch.tag} className="${ch.classes}">${ch.text}</${ch.tag}>`);
        return `<${preset.tag}${buttonType} className="${preset.classes}">${newline}${innerLines.join(newline)}${newline}${indent}</${preset.tag}>`;
      }
      return `<${preset.tag}${buttonType} className="${preset.classes}">${preset.text || ''}</${preset.tag}>`;
    };

    let updatedSource = '';
    let insertStartOffset = 0;

    if (canInsertInside && Node.isJsxElement(fullTargetNode)) {
      const closing = fullTargetNode.getClosingElement();
      const beforeClose = originalSource.slice(0, closing.getStart());
      const lastNl = Math.max(beforeClose.lastIndexOf('\n'), beforeClose.lastIndexOf('\r'));
      const parentIndent = lastNl !== -1 ? (beforeClose.slice(lastNl + 1).match(/^[ \t]*/)?.[0] ?? '') : '';
      const childIndent = parentIndent + '  ';
      const snippet = buildJsxSnippet(childIndent);
      const needsLeadingNewline = beforeClose.slice(lastNl + 1).trim().length > 0;
      const insertedBlock = (needsLeadingNewline ? newline : '') + childIndent + snippet + newline + parentIndent;
      const replaceStart = needsLeadingNewline ? closing.getStart() : lastNl + 1;
      insertStartOffset = replaceStart + (needsLeadingNewline ? newline.length : 0) + childIndent.length;
      updatedSource = originalSource.slice(0, replaceStart) + insertedBlock + originalSource.slice(closing.getStart());
    } else {
      const parentContainer = fullTargetNode.getParent();
      if (!parentContainer || (!Node.isJsxElement(parentContainer) && !Node.isJsxFragment(parentContainer))) {
        return { success: false as const, refusedSafely: true, reason: 'This element is at the component root; select a container inside it to insert.', filePath };
      }
      const beforeStart = originalSource.slice(0, fullTargetNode.getStart());
      const lastNl = Math.max(beforeStart.lastIndexOf('\n'), beforeStart.lastIndexOf('\r'));
      const indent = lastNl !== -1 ? (beforeStart.slice(lastNl + 1).match(/^[ \t]*/)?.[0] ?? '') : '';
      const snippet = buildJsxSnippet(indent);
      const nodeEnd = fullTargetNode.getEnd();
      insertStartOffset = nodeEnd + newline.length + indent.length;
      updatedSource = originalSource.slice(0, nodeEnd) + newline + indent + snippet + originalSource.slice(nodeEnd);
    }

    if (hasParseDiagnostics(updatedSource)) {
      return { success: false as const, refusedSafely: true, reason: 'Inserting this block would produce invalid JSX syntax.', filePath };
    }

    const checkFile = project.createSourceFile(`/__sn_ins_check_${++sharedInMemoryAstSeq}.tsx`, updatedSource);
    let insertedLine = targetLine;
    let insertedColumn = 1;
    try {
      const pos = checkFile.getLineAndColumnAtPos(insertStartOffset);
      insertedLine = pos.line;
      insertedColumn = pos.column;
    } finally {
      try { project.removeSourceFile(checkFile); } catch {}
    }

    if (!dryRun) {
      const fsFile = sourceFile;
      fsFile.replaceWithText(updatedSource);
      fsFile.saveSync();
    }

    return {
      success: true as const,
      refusedSafely: false,
      filePath,
      line: targetLine,
      insertedLine,
      insertedColumn,
      insertedTag: preset.tag,
      presetName: preset.name,
      updatedSource: dryRun ? updatedSource : undefined,
      originalSource: dryRun ? originalSource : undefined,
    };
  } finally {
    ast.dispose();
  }
}

export function inspectElement(options: InspectOptions): InspectResult { return perfSync('inspect', () => inspectElementUnmeasured(options)); }
