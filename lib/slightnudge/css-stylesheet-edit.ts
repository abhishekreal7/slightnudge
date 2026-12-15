import { existsSync, lstatSync, readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import postcss from 'postcss';
import { validInlineStyleValue } from './inline-style';

export const STYLE_PROPERTY_TO_CSS: Record<string, string> = {
  width: 'width',
  maxWidth: 'max-width',
  minWidth: 'min-width',
  height: 'height',
  maxHeight: 'max-height',
  minHeight: 'min-height',
  translate: 'translate',
  padding: 'padding',
  paddingTop: 'padding-top',
  paddingRight: 'padding-right',
  paddingBottom: 'padding-bottom',
  paddingLeft: 'padding-left',
  paddingInline: 'padding-inline',
  paddingBlock: 'padding-block',
  margin: 'margin',
  marginTop: 'margin-top',
  marginRight: 'margin-right',
  marginBottom: 'margin-bottom',
  marginLeft: 'margin-left',
  marginInline: 'margin-inline',
  marginBlock: 'margin-block',
  display: 'display',
  flexDirection: 'flex-direction',
  flexWrap: 'flex-wrap',
  justifyContent: 'justify-content',
  alignItems: 'align-items',
  alignSelf: 'align-self',
  flexGrow: 'flex-grow',
  flexShrink: 'flex-shrink',
  flexBasis: 'flex-basis',
  gap: 'gap',
  rowGap: 'row-gap',
  columnGap: 'column-gap',
  gridTemplateColumns: 'grid-template-columns',
  gridTemplateRows: 'grid-template-rows',
  aspectRatio: 'aspect-ratio',
  fontSize: 'font-size',
  fontWeight: 'font-weight',
  fontFamily: 'font-family',
  fontStyle: 'font-style',
  lineHeight: 'line-height',
  letterSpacing: 'letter-spacing',
  textTransform: 'text-transform',
  textDecoration: 'text-decoration',
  overflowWrap: 'overflow-wrap',
  alignment: 'text-align',
  textColor: 'color',
  backgroundColor: 'background-color',
  backgroundImage: 'background-image',
  borderRadius: 'border-radius',
  roundedTl: 'border-top-left-radius',
  roundedTr: 'border-top-right-radius',
  roundedBr: 'border-bottom-right-radius',
  roundedBl: 'border-bottom-left-radius',
  borderWidth: 'border-width',
  borderTopWidth: 'border-top-width',
  borderRightWidth: 'border-right-width',
  borderBottomWidth: 'border-bottom-width',
  borderLeftWidth: 'border-left-width',
  borderStyle: 'border-style',
  borderColor: 'border-color',
  boxShadow: 'box-shadow',
  opacity: 'opacity',
  overflow: 'overflow',
  position: 'position',
  zIndex: 'z-index',
  top: 'top',
  right: 'right',
  bottom: 'bottom',
  left: 'left',
  inset: 'inset',
  cursor: 'cursor',
  objectFit: 'object-fit',
  objectPosition: 'object-position',
};

function insideRoot(rootReal: string, target: string) {
  const rel = path.relative(rootReal, target);
  return Boolean(rel) && rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel);
}

function safeRegularStylesheet(projectRoot: string, candidatePath: string) {
  const rootReal = realpathSync(projectRoot);
  const info = lstatSync(candidatePath);
  if (!info.isFile() || info.isSymbolicLink() || info.size > 512 * 1024) {
    throw new Error('Stylesheet must be a regular CSS file under 512 KB.');
  }
  const actual = realpathSync(candidatePath);
  if (!insideRoot(rootReal, actual)) {
    throw new Error('The target stylesheet is outside this project.');
  }
  if (!/\.(?:module\.)?css$/i.test(actual)) {
    throw new Error('Direct stylesheet write-back supports .css and .module.css files.');
  }
  return { filePath: actual, relativePath: path.relative(rootReal, actual).split(path.sep).join('/') };
}

/** Collect candidate CSS files imported by a component, HTML document, or root entry. */
export function resolveCandidateStylesheets(projectRoot: string, sourceFilePath: string, sourceText: string): string[] {
  const rootReal = realpathSync(projectRoot);
  const sourceDir = path.dirname(path.resolve(sourceFilePath));
  const candidates = new Set<string>();

  const tryAdd = (baseDir: string, specifier: string) => {
    if (!specifier || !specifier.endsWith('.css')) return;
    const candidate = specifier.startsWith('/')
      ? path.join(rootReal, specifier.slice(1))
      : specifier.startsWith('.')
        ? path.resolve(baseDir, specifier)
        : '';
    if (!candidate || !existsSync(candidate)) return;
    try {
      const safe = safeRegularStylesheet(rootReal, candidate);
      candidates.add(safe.filePath);
    } catch {
      // Ignore symlinks or out-of-root paths cleanly.
    }
  };

  for (const [, spec] of sourceText.matchAll(/import\s+(?:[^'"]+\s+from\s+)?['"]([^'"]+\.css)['"]/g)) {
    tryAdd(sourceDir, spec);
  }
  for (const [, href] of sourceText.matchAll(/<link\b[^>]*\bhref\s*=\s*['"]([^'"]+\.css)['"][^>]*>/gi)) {
    tryAdd(sourceDir, href);
  }
  return [...candidates];
}

/** Safely update or add a CSS declaration inside one unambiguous selector rule in a .css or .module.css file. */
export function updateStylesheetDeclaration(options: {
  projectRoot: string;
  stylesheetPath: string;
  selector: string;
  property: string;
  value: string;
  sourceText?: string;
}) {
  const cssProp = STYLE_PROPERTY_TO_CSS[options.property] || (/^[a-z][a-z0-9-]*$/.test(options.property) ? options.property : '');
  if (!cssProp || !Object.values(STYLE_PROPERTY_TO_CSS).includes(cssProp)) {
    return { success: false as const, reason: `CSS property "${options.property}" is not supported.` };
  }
  const selector = options.selector.trim();
  if (!/^(?:\.[A-Za-z_-][A-Za-z0-9_-]*|#[A-Za-z_-][A-Za-z0-9_-]*)$/.test(selector)) {
    return { success: false as const, reason: 'Choose a single class (.name) or id (#name) CSS selector.' };
  }
  const trimmed = options.value.trim();
  if (!validInlineStyleValue(trimmed)) {
    return { success: false as const, reason: 'Choose a valid CSS value without semicolons, braces, or quotes.' };
  }

  let safe: { filePath: string; relativePath: string };
  try {
    safe = safeRegularStylesheet(options.projectRoot, options.stylesheetPath);
  } catch (error) {
    return { success: false as const, reason: error instanceof Error ? error.message : 'Invalid stylesheet target.' };
  }

  const original = options.sourceText ?? readFileSync(safe.filePath, 'utf8');
  const bom = original.startsWith('\uFEFF') ? '\uFEFF' : '';
  const parseSource = original.slice(bom.length);

  let rootNode: postcss.Root;
  try {
    rootNode = postcss.parse(parseSource);
  } catch {
    return { success: false as const, reason: 'This CSS stylesheet has syntax that cannot be parsed safely.' };
  }

  const matchingRules: postcss.Rule[] = [];
  rootNode.walkRules(rule => {
    if (rule.parent?.type !== 'root') return;
    if (rule.selector.trim() === selector) matchingRules.push(rule);
  });
  if (matchingRules.length === 0) {
    return { success: false as const, reason: `Selector "${selector}" was not found as a standalone top-level rule in ${safe.relativePath}.` };
  }
  if (matchingRules.length > 1) {
    return { success: false as const, reason: `Multiple rules match "${selector}" in ${safe.relativePath}. Edit it in source to avoid unintended overrides.` };
  }

  const targetRule = matchingRules[0];
  const existingDecls: postcss.Declaration[] = [];
  targetRule.walkDecls(cssProp, decl => {
    if (decl.parent === targetRule) existingDecls.push(decl);
  });
  if (existingDecls.some(d => d.important || /var\s*\(/i.test(d.value))) {
    return { success: false as const, reason: `CSS property "${cssProp}" uses !important or custom CSS variables and stays protected.` };
  }

  const oldValue = existingDecls.length ? existingDecls.at(-1)!.value : '';
  if (oldValue === trimmed) {
    return {
      success: true as const,
      changed: false,
      filePath: safe.filePath,
      relativePath: safe.relativePath,
      selector,
      cssProperty: cssProp,
      oldValue,
      newValue: trimmed,
      before: original,
      after: original,
      previewCss: `${selector} { ${cssProp}: ${trimmed}; }`,
    };
  }

  if (trimmed === '') {
    for (const decl of existingDecls) decl.remove();
  } else if (existingDecls.length > 0) {
    for (const decl of existingDecls.slice(0, -1)) decl.remove();
    existingDecls.at(-1)!.value = trimmed;
  } else {
    targetRule.append({ prop: cssProp, value: trimmed });
  }

  const afterParse = rootNode.toString();
  return {
    success: true as const,
    changed: true,
    filePath: safe.filePath,
    relativePath: safe.relativePath,
    selector,
    cssProperty: cssProp,
    oldValue,
    newValue: trimmed,
    before: original,
    after: bom + afterParse,
    previewCss: trimmed ? `${selector} { ${cssProp}: ${trimmed}; }` : '',
  };
}
