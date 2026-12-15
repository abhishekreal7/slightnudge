import { readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { Node, SyntaxKind, type JsxOpeningElement, type JsxSelfClosingElement } from 'ts-morph';

type JsxTag = JsxOpeningElement | JsxSelfClosingElement;

function importedAs(node: Node, modules: string[], names: string[]) {
  const symbol = node.getSymbol()?.compilerSymbol;
  return !!symbol && node.getSourceFile().getImportDeclarations().some(declaration =>
    modules.includes(declaration.getModuleSpecifierValue()) && !declaration.isTypeOnly() &&
    declaration.getNamedImports().some(specifier => !specifier.isTypeOnly() && names.includes(specifier.getName()) &&
      (specifier.getAliasNode() || specifier.getNameNode()).getSymbol()?.compilerSymbol === symbol));
}

const routers = ['react-router', 'react-router-dom', '@remix-run/react', '@tanstack/react-router', '@tanstack/react-start'];
function staticWrapper(tag: JsxTag) {
  if (tag.getAttributes().some(Node.isJsxSpreadAttribute)) return false;
  const name = tag.getTagNameNode();
  return /^[a-z][a-z0-9]*$/.test(name.getText()) || importedAs(name, ['react'], ['StrictMode']) ||
    importedAs(name, routers, ['BrowserRouter', 'Routes']);
}

/** Follow literal JSX children and the element prop of a statically declared route. */
function renderBoundary(tag: Node) {
  let node: Node = Node.isJsxOpeningElement(tag) ? tag.getParent() : tag;
  let parent = node.getParent();
  while (parent) {
    if (Node.isParenthesizedExpression(parent) || Node.isJsxFragment(parent) ||
        Node.isJsxElement(parent) && parent.getJsxChildren().some(child => child === node) && staticWrapper(parent.getOpeningElement())) {
      node = parent;
    } else if (Node.isJsxExpression(parent)) {
      const prop = parent.getParent();
      if (!Node.isJsxAttribute(prop) || prop.getNameNode().getText() !== 'element') return;
      const route = prop.getParent().getParent();
      if (!(Node.isJsxOpeningElement(route) || Node.isJsxSelfClosingElement(route)) ||
          !importedAs(route.getTagNameNode(), routers, ['Route']) ||
          route.getAttributes().some(Node.isJsxSpreadAttribute) ||
          route.getAttributes().filter(attribute => Node.isJsxAttribute(attribute) && attribute.getNameNode().getText() === 'element').length !== 1) return;
      const routePath = route.getAttribute('path');
      if (!Node.isJsxAttribute(routePath) || !Node.isStringLiteral(routePath.getInitializer())) return;
      node = Node.isJsxOpeningElement(route) ? route.getParent() : route;
    } else {
      return { node, parent };
    }
    parent = node.getParent();
  }
}

export function isViteStaticComponentRender(tag: Node) {
  const boundary = renderBoundary(tag);
  if (!boundary) return false;
  const { parent } = boundary;
  if (Node.isArrowFunction(parent)) return parent.getBody() === boundary.node;
  if (!Node.isReturnStatement(parent)) return false;
  const block = parent.getParent();
  return Node.isBlock(block) && block.getStatements().length === 1 &&
    (Node.isArrowFunction(block.getParent()) || Node.isFunctionDeclaration(block.getParent()));
}

export function isViteStaticListRender(call: Node) {
  let node = call;
  while (Node.isParenthesizedExpression(node.getParent())) node = node.getParentOrThrow();
  const slot = node.getParent();
  if (!Node.isJsxExpression(slot)) return isViteStaticComponentRender(call);
  const host = slot.getParent();
  if (Node.isJsxFragment(host)) return isViteStaticComponentRender(host);
  if (!Node.isJsxElement(host) || !staticWrapper(host.getOpeningElement())) return false;
  return isViteStaticComponentRender(host.getOpeningElement());
}

/** Admit only the direct render in a single local HTML module entry or file-based framework route. */
export function isViteRootRender(root: string, tag: JsxTag) {
  const boundary = renderBoundary(tag);
  if (!boundary) return false;
  const file = tag.getSourceFile();
  const safeRealpath = (target: string) => { try { return realpathSync(target); } catch { return path.resolve(target); } };
  const rel = path.relative(safeRealpath(root), safeRealpath(file.getFilePath())).replaceAll('\\', '/');
  // Remix / React Router v7 / TanStack Start route components export default or Route = createFileRoute(...)({ component }).
  if (/^(?:src|app)\/(?:root\.[jt]sx|routes\/(?:__root|[^/]+)\.[jt]sx|routes\/.+\/route\.[jt]sx)$/.test(rel)) {
    const parent = boundary.parent;
    if (Node.isReturnStatement(parent)) {
      const fn = parent.getFirstAncestor(n => Node.isFunctionDeclaration(n) || Node.isArrowFunction(n) || Node.isFunctionExpression(n));
      if (fn && (Node.isFunctionDeclaration(fn) && fn.isDefaultExport() ||
          Node.isPropertyAssignment(fn.getParent()) && fn.getParent()?.getText().startsWith('component'))) {
        return true;
      }
    }
    if (Node.isArrowFunction(parent) && parent.getBody() === boundary.node) {
      if (Node.isPropertyAssignment(parent.getParent()) && parent.getParent()?.getText().startsWith('component')) return true;
      if (Node.isExportAssignment(parent.getParent())) return true;
    }
  }
  if (!Node.isCallExpression(boundary.parent) || boundary.parent.getArguments().length !== 1 ||
      boundary.parent.getArguments()[0] !== boundary.node || !Node.isExpressionStatement(boundary.parent.getParent()) ||
      !Node.isSourceFile(boundary.parent.getParent()?.getParent())) return false;
  const render = boundary.parent.getExpression();
  if (!Node.isPropertyAccessExpression(render) || render.getName() !== 'render') return false;
  const mount = render.getExpression();
  if (!Node.isCallExpression(mount) || !importedAs(mount.getExpression(), ['react-dom/client'], ['createRoot'])) return false;
  if (file.getDescendantsOfKind(SyntaxKind.CallExpression).filter(call =>
    importedAs(call.getExpression(), ['react-dom/client'], ['createRoot'])).length !== 1) return false;
  try {
    const html = readFileSync(path.join(root, 'index.html'), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
    const scripts = [...html.matchAll(/<script\b([^>]*)>/gi)];
    if (scripts.length !== 1 || !/\stype\s*=\s*(['"])module\1(?:\s|$)/i.test(scripts[0][1])) return false;
    const entry = scripts[0][1].match(/\ssrc\s*=\s*(['"])(\/(?!\/)[^"'\\?#]+|\.\/[^"'\\?#]+)\1(?:\s|$)/i)?.[2];
    return !!entry && realpathSync(path.resolve(root, entry.replace(/^\//, ''))) === realpathSync(file.getFilePath());
  } catch {
    return false;
  }
}
