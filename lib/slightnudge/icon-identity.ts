import { Node, type JsxText } from 'ts-morph';
import type { ActionElement } from './link-identity';
import { renderJsxText } from './jsx-text';

export type IconElement = ActionElement;
export type IconProvider = 'lucide' | 'heroicons' | 'radix' | 'material-symbols' | 'svg';

const ICON_PACKAGE_PATTERNS: Array<{ provider: Exclude<IconProvider, 'material-symbols' | 'svg'>; match: (specifier: string) => boolean }> = [
  { provider: 'lucide', match: spec => spec === 'lucide-react' },
  { provider: 'heroicons', match: spec => /^@heroicons\/react(?:\/(?:16|20|24)\/(?:outline|solid)|\/(?:outline|solid))?$/.test(spec) },
  { provider: 'radix', match: spec => spec === '@radix-ui/react-icons' },
];

export function importedIconInfo(element: IconElement): { provider: Exclude<IconProvider, 'material-symbols' | 'svg'>; moduleSpecifier: string; name: string } | undefined {
  const symbol = element.getTagNameNode().getSymbol()?.compilerSymbol;
  if (!symbol) return undefined;
  for (const declaration of element.getSourceFile().getImportDeclarations()) {
    if (declaration.isTypeOnly()) continue;
    const specifier = declaration.getModuleSpecifierValue();
    const matched = ICON_PACKAGE_PATTERNS.find(entry => entry.match(specifier));
    if (!matched) continue;
    const binding = declaration.getNamedImports().find(item => !item.isTypeOnly() && (item.getAliasNode() || item.getNameNode()).getSymbol()?.compilerSymbol === symbol);
    if (binding && /^[A-Z]/.test(binding.getName())) {
      return { provider: matched.provider, moduleSpecifier: specifier, name: binding.getName() };
    }
  }
}

export function isMaterialSymbolIcon(element: IconElement): boolean {
  if (element.getTagNameNode().getText() !== 'span' || !Node.isJsxOpeningElement(element)) return false;
  const classAttr = element.getAttribute('className');
  const init = classAttr && Node.isJsxAttribute(classAttr) ? classAttr.getInitializer() : undefined;
  const expr = init && Node.isJsxExpression(init) ? init.getExpression() : undefined;
  const literal = init && Node.isStringLiteral(init) ? init.getLiteralValue() : expr && Node.isStringLiteral(expr) ? expr.getLiteralValue() : '';
  if (!literal.split(/\s+/).some(token => /^material-(?:icons|symbols)(?:-[a-z-]+)?$/.test(token))) return false;
  const jsxElement = element.getParent();
  if (!Node.isJsxElement(jsxElement)) return false;
  const children = jsxElement.getJsxChildren();
  return children.length === 1 && Node.isJsxText(children[0]) && /^[a-z][a-z0-9_]{0,63}$/.test(renderJsxText((children[0] as JsxText).getFullText()).trim());
}

export function iconProviderInfo(element: IconElement): IconProvider | undefined {
  const imported = importedIconInfo(element);
  if (imported) return imported.provider;
  if (isMaterialSymbolIcon(element)) return 'material-symbols';
  if (element.getTagNameNode().getText() === 'svg') return 'svg';
}

export function lucideIconName(element: IconElement) {
  const info = importedIconInfo(element);
  return info?.provider === 'lucide' ? info.name : undefined;
}
export function isLucideIcon(element: IconElement) {
  return importedIconInfo(element)?.provider === 'lucide';
}
export function isIconElement(element: IconElement) {
  return Boolean(iconProviderInfo(element));
}
