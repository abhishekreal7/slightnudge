import { Node, Project, SyntaxKind, type ArrowFunction, type Expression, type JsxOpeningElement, type JsxText, type NumericLiteral, type StringLiteral } from 'ts-morph';
import { renderJsxText } from './jsx-text';

type Literal = StringLiteral | NumericLiteral | JsxText;
type ListValue = { literal: Literal; label?: JsxOpeningElement };
type Binding = { rows: ListValue[][]; prefix: string; suffix: string; callback: ArrowFunction; decorated: boolean; keyVariant: number };
const textTag = /^(h[1-6]|span|p|div|label|a|button|li)$/;
const overlaps = (a: string[], b: string[]) => a.slice(0, Math.min(a.length, b.length)).every((part, i) => part === b[i]);

export function listDataText({ literal }: ListValue) {
  return Node.isJsxText(literal) ? renderJsxText(literal.getFullText()) : String(literal.getLiteralValue());
}

function memberPath(expression: Expression) {
  const path: string[] = [];
  let root = expression;
  while (Node.isPropertyAccessExpression(root) && !root.compilerNode.questionDotToken) {
    path.unshift(root.getName());
    root = root.getExpression();
  }
  return Node.isIdentifier(root) && path.length ? { root, path } : undefined;
}

function propertyValue(item: Expression, path: string[]): ListValue | undefined {
  let current = item;
  for (const name of path) {
    if (!Node.isObjectLiteralExpression(current)) return;
    const properties = current.getProperties();
    if (!properties.every(p => Node.isPropertyAssignment(p) && (Node.isIdentifier(p.getNameNode()) || Node.isStringLiteral(p.getNameNode())))) return;
    const matches = properties.filter(p => Node.isPropertyAssignment(p) && p.getName() === name);
    if (matches.length !== 1 || !Node.isPropertyAssignment(matches[0])) return;
    const value = matches[0].getInitializer();
    if (!value) return;
    current = value;
  }
  while (Node.isParenthesizedExpression(current)) current = current.getExpression();
  if (Node.isStringLiteral(current) || Node.isNumericLiteral(current)) return { literal: current };
  if (!Node.isJsxElement(current)) return;
  const label = current.getOpeningElement();
  if (label.getTagNameNode().getText() !== 'span' || label.getAttributes().some(attr =>
    Node.isJsxSpreadAttribute(attr) || /^(?:dangerouslySetInnerHTML|contentEditable|data-source-|data-slightnudge-)/.test(attr.getNameNode().getText()))) return;
  const children = current.getJsxChildren().filter(child => !Node.isJsxText(child) || !child.containsOnlyTriviaWhiteSpaces());
  const text = children.filter(child => !Node.isJsxElement(child) && !Node.isJsxSelfClosingElement(child));
  if (text.length !== 1) return;
  const [child] = text;
  const literal = Node.isJsxExpression(child) ? child.getExpression() : child;
  if (Node.isJsxText(literal) || Node.isStringLiteral(literal)) return { literal, label };
}

function readsOtherJsxField(reference: Node, targetPaths: string[][]) {
  const row = reference.getParent();
  if (!Node.isElementAccessExpression(row) || row.getExpression() !== reference || row.compilerNode.questionDotToken) return false;
  const index = row.getArgumentExpression();
  if (!Node.isIdentifier(index) && !Node.isNumericLiteral(index)) return false;
  const path: string[] = [];
  let field: Expression = row;
  for (let parent = field.getParent(); Node.isPropertyAccessExpression(parent) && parent.getExpression() === field; parent = field.getParent()) {
    if (parent.compilerNode.questionDotToken) return false;
    path.push(parent.getName());
    field = parent;
  }
  const child = field.getParent();
  return path.length > 0 && Node.isJsxExpression(child) && child.getExpression() === field &&
    !Node.isJsxAttribute(child.getParent()) && !targetPaths.some(target => overlaps(target, path));
}

function withoutParens(node: Node) {
  let value: Node = node;
  while (Node.isParenthesizedExpression(value) || Node.isAsExpression(value) || Node.isTypeAssertion(value) || Node.isSatisfiesExpression(value)) {
    value = value.getExpression();
  }
  return value;
}

function itemKey(callback: ArrowFunction) {
  const root = withoutParens(callback.getBody());
  const tag = Node.isJsxElement(root) ? root.getOpeningElement() : Node.isJsxSelfClosingElement(root) ? root : undefined;
  if (!tag || tag.getAttributes().some(Node.isJsxSpreadAttribute)) return;
  const keys = tag.getAttributes().filter(attr => Node.isJsxAttribute(attr) && attr.getNameNode().getText() === 'key');
  const attribute = keys.length === 1 ? keys[0] : undefined;
  const initial = Node.isJsxAttribute(attribute) ? attribute.getInitializer() : undefined;
  return Node.isJsxExpression(initial) ? initial.getExpression() : undefined;
}

function hasStaticItemKeys(expression: Expression | undefined, entries: Expression[], item: Node, index: Node) {
  if (!expression) return false;
  if (Node.isIdentifier(expression) && expression.getSymbol() === index.getSymbol()) return true;
  const field = memberPath(expression);
  if (!field || field.root.getSymbol() !== item.getSymbol()) return false;
  const values = entries.map(entry => propertyValue(entry, field.path)?.literal);
  return values.every(value => Node.isStringLiteral(value) || Node.isNumericLiteral(value)) &&
    new Set(values.map(value => String(value!.getLiteralValue()))).size === entries.length;
}

function staticIcon(child: Node) {
  if (!Node.isJsxElement(child)) return false;
  const tag = child.getOpeningElement();
  const attributes = tag.getAttributes();
  if (tag.getTagNameNode().getText() !== 'span' || attributes.length !== 1) return false;
  const [attribute] = attributes;
  const literal = Node.isJsxAttribute(attribute) && attribute.getNameNode().getText() === 'className' ? attribute.getInitializer() : undefined;
  return Node.isStringLiteral(literal) && literal.getLiteralValue().split(/\s+/).some(token => /^material-(?:icons|symbols)(?:-[a-z-]+)?$/.test(token)) &&
    child.getJsxChildren().every(Node.isJsxText);
}

/** Resolve a rendered field of a literal array with one map consumer. */
export function listDataBinding(node: Node): Binding | undefined {
  if (!Node.isJsxOpeningElement(node) || !textTag.test(node.getTagNameNode().getText()) || node.getAttributes().some(Node.isJsxSpreadAttribute)) return;
  const element = node.getParent();
  if (!Node.isJsxElement(element)) return;
  const children = element.getJsxChildren();
  const expressions = children.filter(Node.isJsxExpression);
  const decorations = children.filter(child => !Node.isJsxText(child) && child !== expressions[0]);
  const decorated = decorations.length === 1 && staticIcon(decorations[0]);
  if (expressions.length !== 1 || decorations.length && (!decorated ||
      children.some(child => Node.isJsxText(child) && child.getFullText().trim()))) return;
  const expression = expressions[0].getExpression();
  if (!expression) return;
  const values = Node.isConditionalExpression(expression)
    ? Node.isIdentifier(expression.getCondition()) ? [expression.getWhenFalse(), expression.getWhenTrue()] : []
    : [expression];
  if (!values.length) return;
  const callback = node.getFirstAncestor(n => Node.isArrowFunction(n) || Node.isFunctionExpression(n) || Node.isFunctionDeclaration(n));
  if (!callback || !Node.isArrowFunction(callback) || Node.isBlock(callback.getBody())) return;
  const parameters = callback.getParameters();
  if (parameters.length !== 2) return;
  const [item, index] = parameters;
  if (!Node.isIdentifier(item.getNameNode()) || !Node.isIdentifier(index.getNameNode()) || parameters.some(parameter => parameter.hasInitializer() || parameter.isRestParameter())) return;
  const itemSymbol = item.getNameNode().getSymbol();
  const indexSymbol = index.getNameNode().getSymbol();
  const fields = values.map(memberPath);
  if (!itemSymbol || !indexSymbol || !fields.every(field => field && field.root.getSymbol() === itemSymbol)) return;
  const paths = fields.map(field => field!.path);
  if (new Set(paths.map(path => path.join('.'))).size !== paths.length) return;

  const call = callback.getParent();
  if (!Node.isCallExpression(call) || call.getArguments().length !== 1 || call.getArguments()[0] !== callback || call.compilerNode.questionDotToken) return;
  const method = call.getExpression();
  if (!Node.isPropertyAccessExpression(method) || method.compilerNode.questionDotToken || method.getName() !== 'map') return;
  const receiver = withoutParens(method.getExpression());
  let initializer;
  if (Node.isArrayLiteralExpression(receiver)) {
    initializer = receiver;
  } else if (Node.isIdentifier(receiver)) {
    const symbol = receiver.getSymbol();
    const [declaration, ...otherDeclarations] = symbol?.getDeclarations() || [];
    if (!Node.isVariableDeclaration(declaration) || otherDeclarations.length) return;
    const statement = declaration.getVariableStatement();
    const rawValue = declaration.getInitializer();
    const value = rawValue ? withoutParens(rawValue) : undefined;
    const file = node.getSourceFile();
    if (statement?.getDeclarationKind() !== 'const' || statement.isExported() || statement.getParent() !== file || !Node.isArrayLiteralExpression(value)) return;
    if (file.getExportDeclarations().some(entry => !entry.getModuleSpecifier() && entry.getNamedExports().some(field => field.getName() === receiver.getText()))) return;
    const references = file.getDescendantsOfKind(SyntaxKind.Identifier).filter(identifier => identifier.getText() === receiver.getText() && identifier.getSymbol() === symbol);
    if (references.some(reference => reference !== receiver && reference !== declaration.getNameNode() && !readsOtherJsxField(reference, paths))) return;
    initializer = value;
  } else return;

  const entries = initializer.getElements();
  if (!entries.length || entries.length > 100) return;
  const key = itemKey(callback);
  const keyField = key && memberPath(key);
  const keyVariant = keyField && keyField.root.getSymbol() === itemSymbol
    ? paths.findIndex(path => path.length === keyField.path.length && overlaps(path, keyField.path)) : -1;
  if ((keyVariant >= 0 || Node.isArrayLiteralExpression(receiver)) && !hasStaticItemKeys(key, entries, item.getNameNode(), index.getNameNode())) return;

  // The label may also be the row key when the key is a unique literal. Other
  // consumers can give the value an application meaning we cannot verify.
  const approved = new Set(fields.map(field => field!.root));
  if (keyField && keyVariant >= 0) approved.add(keyField.root);
  for (const reference of callback.getDescendantsOfKind(SyntaxKind.Identifier)) {
    if (reference.getText() === index.getName() && reference.getSymbol() === indexSymbol && reference.getAncestors().some(parent => {
      if (parent === callback) return false;
      if (Node.isBinaryExpression(parent)) {
        const operator = parent.getOperatorToken().getKind();
        return operator >= SyntaxKind.FirstAssignment && operator <= SyntaxKind.LastAssignment && reference.getEnd() <= parent.getLeft().getEnd();
      }
      return (Node.isPrefixUnaryExpression(parent) || Node.isPostfixUnaryExpression(parent)) && [SyntaxKind.PlusPlusToken, SyntaxKind.MinusMinusToken].includes(parent.getOperatorToken());
    })) return;
    if (reference.getText() !== item.getName() || reference.getSymbol() !== itemSymbol || reference === item.getNameNode() || approved.has(reference)) continue;
    let access: Expression = reference;
    for (let parent = access.getParent(); Node.isPropertyAccessExpression(parent) && parent.getExpression() === access; parent = access.getParent()) access = parent;
    const path = memberPath(access)?.path;
    if (!path || paths.some(field => overlaps(field, path))) return;
  }
  const rows = entries.map(entry => paths.map(path => propertyValue(entry, path)));
  const expressionIndex = children.indexOf(expressions[0]);
  const text = (slice: typeof children) => slice.map(child => renderJsxText(child.getFullText())).join('');
  const prefix = decorated ? '' : text(children.slice(0, expressionIndex));
  const suffix = decorated ? '' : text(children.slice(expressionIndex + 1));
  if (!rows.every(row => row.every(value => {
    if (!value || value.label && (decorated || prefix || suffix || paths.length !== 1)) return false;
    const label = listDataText(value);
    return label.length > 0 && label.length <= 2000 && (!decorated || label === label.trim());
  }))) return;
  return { rows: rows as ListValue[][], prefix, suffix, callback, decorated, keyVariant };
}

function sourceBinding(filePath: string, source: string, line: number, column: number, tagName?: string) {
  const file = new Project({ useInMemoryFileSystem: true, compilerOptions: { noLib: true, noResolve: true, types: [] } })
    .createSourceFile(filePath.endsWith('.jsx') ? '/data.jsx' : '/data.tsx', source.replace(/^\uFEFF/, ''));
  const target = file.getDescendantsOfKind(SyntaxKind.JsxOpeningElement).find(node => {
    const position = file.getLineAndColumnAtPos(node.getStart());
    return position.line === line && position.column === column && (!tagName || node.getTagNameNode().getText() === tagName);
  });
  return target ? listDataBinding(target) : undefined;
}

export type ListDataTarget = { itemIndex: number; itemVariant: number };
export type ListDataInfo = { prefix: string; suffix: string; value: string; numeric: boolean; field: string; jsxLabel?: true };
type Location = { filePath: string; source: string; line: number; column: number; tagName?: string } & ListDataTarget;

export function inspectListData(options: Location): ListDataInfo | undefined {
  const binding = sourceBinding(options.filePath, options.source, options.line, options.column, options.tagName);
  const entry = binding?.rows[options.itemIndex]?.[options.itemVariant];
  if (!binding || !entry) return;
  return { prefix: binding.prefix, suffix: binding.suffix, value: listDataText(entry), numeric: Node.isNumericLiteral(entry.literal),
    field: entry.literal.getParentIfKind(SyntaxKind.PropertyAssignment)?.getName() || '', ...(entry.label ? { jsxLabel: true } : {}) };
}

export function updateListData(options: Location & { expectedText: string; value: string }) {
  const binding = sourceBinding(options.filePath, options.source, options.line, options.column, options.tagName);
  const entry = binding?.rows[options.itemIndex]?.[options.itemVariant];
  if (!binding || !entry) throw new Error('This repeated value does not map to an editable item in a static list.');
  const { literal } = entry;
  const oldValue = listDataText(entry);
  if (binding.prefix + oldValue + binding.suffix !== options.expectedText) throw new Error('The rendered item or its data changed. Select it again.');
  const value = options.value.trim();
  if (!value || value.length > 2000 || /[\u0000-\u001f]/.test(value)) throw new Error('Enter one line of text under 2,000 characters.');
  const numeric = Node.isNumericLiteral(literal);
  if (numeric && !/^(?:0|[1-9]\d{0,8})(?:\.\d{1,6})?$/.test(value)) throw new Error('Enter a nonnegative number without a currency symbol.');
  const newValue = numeric ? String(Number(value)) : value;
  if (newValue === oldValue) return { before: options.source, after: options.source, oldValue, newValue: oldValue };
  if (options.itemVariant === binding.keyVariant && binding.rows.some((row, index) => index !== options.itemIndex && listDataText(row[binding.keyVariant]) === newValue)) {
    throw new Error('Another item already uses this value as its key. Choose a different value.');
  }
  const bom = options.source.startsWith('\uFEFF') ? '\uFEFF' : '';
  if (Node.isJsxText(literal)) {
    const raw = literal.getFullText();
    const leading = raw.match(/^\s*/)?.[0] || '', trailing = raw.match(/\s*$/)?.[0] || '';
    const margin = (spacing: string) => /[\r\n]/.test(spacing) ? spacing : '';
    const start = literal.getPos() + bom.length, end = literal.getEnd() + bom.length;
    const replacement = `${margin(leading)}{${JSON.stringify(value)}}${margin(trailing)}`;
    return { before: options.source, after: options.source.slice(0, start) + replacement + options.source.slice(end), oldValue, newValue: value };
  }
  if (numeric) {
    literal.setLiteralValue(Number(value));
  } else {
    literal.setLiteralValue(value);
  }
  return { before: options.source, after: bom + literal.getSourceFile().getFullText(), oldValue, newValue: listDataText(entry) };
}
