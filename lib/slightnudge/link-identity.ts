import type { JsxOpeningElement, JsxSelfClosingElement } from 'ts-morph';
export type ActionElement = JsxOpeningElement | JsxSelfClosingElement;
export function isNextLink(element: ActionElement) {
  const symbol = element.getTagNameNode().getSymbol()?.compilerSymbol;
  return !!symbol && element.getSourceFile().getImportDeclarations().some(declaration => declaration.getModuleSpecifierValue() === 'next/link' && declaration.getDefaultImport()?.getSymbol()?.compilerSymbol === symbol);
}

const routerModules = ['react-router', 'react-router-dom', '@remix-run/react', '@tanstack/react-router', '@tanstack/react-start'];

export function isRouterLink(element: ActionElement) {
  const symbol = element.getTagNameNode().getSymbol()?.compilerSymbol;
  if (!symbol) return false;
  return element.getSourceFile().getImportDeclarations().some(declaration =>
    routerModules.includes(declaration.getModuleSpecifierValue()) &&
    !declaration.isTypeOnly() && declaration.getNamedImports().some(specifier =>
      !specifier.isTypeOnly() && ['Link', 'NavLink'].includes(specifier.getName()) &&
      (specifier.getAliasNode() || specifier.getNameNode()).getSymbol()?.compilerSymbol === symbol));
}

export function isMappedLink(element: ActionElement) {
  return isNextLink(element) || isRouterLink(element);
}

export function isActionElement(element: ActionElement) {
  return ['a', 'button'].includes(element.getTagNameNode().getText()) || isMappedLink(element);
}
