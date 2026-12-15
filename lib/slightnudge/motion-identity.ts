import { Node, type JsxOpeningElement, type JsxSelfClosingElement } from 'ts-morph';

/** Motion's built-in HTML components render the named tag and forward className. */
export function motionHtmlTag(element: JsxOpeningElement | JsxSelfClosingElement): string | undefined {
  const tag = element.getTagNameNode();
  if (!Node.isPropertyAccessExpression(tag)) return;
  const binding = tag.getExpression();
  const name = tag.getName();
  if (!Node.isIdentifier(binding) || !/^(div|section|article|header|footer|main|aside|nav|ul|ol|li|p|span|h[1-6])$/.test(name)) return;
  const symbol = binding.getSymbol()?.compilerSymbol;
  if (!symbol) return;
  const imported = element.getSourceFile().getImportDeclarations().some(declaration =>
    !declaration.isTypeOnly() &&
    ['framer-motion', 'motion/react', 'motion/react-client'].includes(declaration.getModuleSpecifierValue()) &&
    declaration.getNamedImports().some(specifier => !specifier.isTypeOnly() && specifier.getName() === 'motion' &&
      (specifier.getAliasNode() || specifier.getNameNode()).getSymbol()?.compilerSymbol === symbol)
  );
  if (imported) return name;
}
