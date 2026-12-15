import type { CanvasLocator, CanvasRenderPatch } from './source-canvas-contract';
import type { WidthResizeProperty } from '../editor/geometry/resize-plan';

export type HostedLayoutEdit = { kind: 'move'; x: number; y: number }
  | { kind: 'resize'; property: WidthResizeProperty; width: number };

export type HostedEditorState = {
  actorId: string;
  name: string;
  previewUrl: string;
  previewText: string;
  text: string;
  revision: string;
  draft: { id: string; baseRevision: string; text: string } | null;
  canUndo: boolean;
  layoutEnabled?: boolean;
  layoutPatch?: CanvasRenderPatch;
} & (
  { target: CanvasLocator; imported?: never }
  | { target?: never; imported: { paths: string[]; revisions: Record<string, string>; patches: CanvasRenderPatch[] } }
);

export type HostedEditorCommand = {
  operationId: string;
  baseRevision: string;
} & (
  { action: 'stage'; draftId: string | null; value: string; layout?: HostedLayoutEdit;
    selection?: { path: string; line: number; column: number; beforeText: string };
    layoutTarget?: { path: string; line: number; column: number; revision: string } }
  | { action: 'save'; draftId: string }
  | { action: 'undo' }
);
