import { classifyLayoutIntent } from './intent';
import type { ChildLayoutDescriptor, FlowSiblingDescriptor, ParentLayoutDescriptor } from './types';

type GestureLayout = Omit<Parameters<typeof classifyLayoutIntent>[0], 'gesture'> & { transformed?: boolean };
export type CommitGesture =
  | { kind: 'move'; x: number; y: number }
  | { kind: 'resize'; width: number; startWidth?: number }
  | { kind: 'reorder'; index: number }
  | { kind: 'reparent'; destination?: Element };
type Admission = { ok: true } | { ok: false; reason: string };

export function describeGesture(
  operation: CommitGesture,
  element: { filePath: string; line: number; name: string; tag: string },
  container: ParentLayoutDescriptor | undefined,
  fallbackDisplay: string | undefined,
  destination: string,
): string {
  const display = container?.display || fallbackDisplay || 'unverified';
  const layout = display.includes('flex')
    ? [display, container?.flexDirection, container?.flexWrap, container?.direction].filter(Boolean).join(' ')
    : [display, container?.direction === 'rtl' ? 'RTL' : ''].filter(Boolean).join(' ');
  const intent = operation.kind === 'move' ? `move by ${operation.x} pixels horizontally and ${operation.y} pixels vertically`
    : operation.kind === 'resize' ? `resize to ${operation.width} pixels wide`
    : operation.kind === 'reorder' ? `reorder to sibling position ${operation.index + 1}`
    : `move into the container at ${destination || 'the selected destination'}`;
  return `In ${element.filePath}:${element.line}, ${intent} for ${element.name || element.tag} (${element.tag}) in the ${layout} container. Preserve unrelated elements and states.`;
}

export function admitGesture(layout: GestureLayout, operation: CommitGesture): Admission {
  const { parent, child, siblings } = layout;
  const refuse = (reason: string): Admission => ({ ok: false, reason });
  const flow = ['static', 'relative'].includes(child.position);
  const table = [parent.display, child.display].some(display => display.startsWith('table'));
  const grid = parent.display.includes('grid');
  const flex = parent.display.includes('flex');
  if (layout.transformed || table || ['none', 'contents', 'inline'].includes(child.display) || child.position === 'sticky') {
    return refuse('This layout cannot be edited directly with a predictable source change.');
  }
  if (operation.kind === 'reparent') {
    return operation.destination && flow ? { ok: true } : refuse('Choose a mapped container for a normal-flow element.');
  }
  if (operation.kind === 'reorder') {
    if (flow && !grid && siblings.some(sibling => sibling.index === operation.index && ['static', 'relative'].includes(sibling.position))) return { ok: true };
    return refuse('The intended sibling order could not be mapped to static child nodes.');
  }
  const rect = child.rect;
  const intent = classifyLayoutIntent({
    ...layout,
    gesture: operation.kind === 'move'
      ? { kind: 'move', from: { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }, to: { x: rect.left + rect.width / 2 + operation.x, y: rect.top + rect.height / 2 + operation.y } }
      : { kind: 'resize', handle: 'e', fromRect: rect, toRect: { ...rect, width: operation.width } },
  });
  if (operation.kind === 'resize' && !flex && !grid && intent.kind === 'size-fixed' && intent.axis === 'width') return { ok: true };
  if (operation.kind === 'move' && !flex && !grid && intent.kind === 'relative-offset') return { ok: true };
  return refuse('reason' in intent ? intent.reason + '.' : 'This gesture requires a different layout adjustment than the editor can author.');
}

export function readGestureLayout(element: HTMLElement, operation: CommitGesture): GestureLayout | undefined {
  const parent = element.parentElement;
  const view = element.ownerDocument.defaultView;
  if (!parent || !view) return;
  const describe = (node: Element, index: number): FlowSiblingDescriptor => {
    const { display, position } = view.getComputedStyle(node);
    return { index, display: display as FlowSiblingDescriptor['display'], position: position as FlowSiblingDescriptor['position'], rect: node.getBoundingClientRect() };
  };
  const children = Array.from(parent.children);
  const child: ChildLayoutDescriptor = describe(element, children.indexOf(element));
  const layout = view.getComputedStyle(parent);
  let transformed = false;
  for (let node: Element | null = element; node; node = node.parentElement) {
    const style = view.getComputedStyle(node);
    if (style.rotate !== 'none' || style.scale !== 'none' || style.transform !== 'none') {
      // Pure translations do not distort the local drag axes.
      const matrix = style.transform === 'none' ? null : new DOMMatrixReadOnly(style.transform);
      if (style.rotate !== 'none' || style.scale !== 'none' || matrix && (!matrix.is2D || matrix.a !== 1 || matrix.d !== 1 || matrix.b !== 0 || matrix.c !== 0)) {
        transformed = true;
        break;
      }
    }
  }
  const parentLayout: ParentLayoutDescriptor = {
    ...describe(parent, 0),
    direction: layout.direction === 'rtl' ? 'rtl' : 'ltr',
    flexWrap: layout.flexWrap as ParentLayoutDescriptor['flexWrap'],
    flexDirection: layout.flexDirection as ParentLayoutDescriptor['flexDirection'],
  };
  if (!['block', 'flex', 'grid', 'inline-flex', 'inline-grid', 'flow-root', 'table'].includes(parentLayout.display)) return;
  return {
    parent: parentLayout,
    child: operation.kind === 'resize' && operation.startWidth !== undefined
      ? { ...child, rect: { left: child.rect.left, top: child.rect.top, width: operation.startWidth, height: child.rect.height } }
      : child,
    siblings: children.map(describe),
    transformed,
  };
}
