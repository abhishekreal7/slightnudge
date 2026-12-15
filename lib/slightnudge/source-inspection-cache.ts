import type { InspectResult } from './client';
import { isNextPageSource, parseInstanceTrace } from './instance-trace';
import type { CanvasLocator } from './source-canvas-contract';

export type InspectionTarget = CanvasLocator & { tagName: string; itemVariant?: number };
export type DirectLayoutTarget = Pick<InspectionTarget, 'line' | 'column' | 'tagName'>;

export function sourceInspectionKey(repositoryId?: string, target?: InspectionTarget) {
  if (!repositoryId || !target?.revision || !/^[a-f0-9]{64}$/.test(target.revision)) return;
  return JSON.stringify([repositoryId, target.path, target.line, target.column, target.tagName, target.instance, target.revision, target.itemIndex, target.itemVariant]);
}

// A bridge marker can open tentative controls. Preview still has to prove
// single use with the actual source coordinates, revision and instance trace.
export function canPreviewDirectDefinition(target?: InspectionTarget, inspection?: InspectResult, layoutVerified = false) {
  if (!target?.instance || inspection?.repeated || inspection?.code === 'SOURCE_CHANGED') return false;
  const canStyle = Boolean(inspection?.safeToEdit || inspection?.cssModuleClass || inspection?.inlineStyleEditable);
  if (inspection?.found && (!canStyle || inspection.directEdit !== undefined)) return inspection.directEdit === true;
  if (layoutVerified) return true;
  const trace = parseInstanceTrace(target.instance);
  return Boolean(trace?.length === 1 && isNextPageSource(trace[0].path));
}

function layoutScope(repositoryId?: string, target?: InspectionTarget) {
  if (target?.instance && sourceInspectionKey(repositoryId, target) && target.itemIndex === undefined) {
    return JSON.stringify([repositoryId, target.path, target.instance, target.revision]);
  }
}

function layoutLocation(target: DirectLayoutTarget) {
  return `${target.line}:${target.column}:${target.tagName}`;
}

// A cache for the editor's controls. Preview and Save still check source
// revision and ownership on the server before accepting a write.
export class SourceInspectionCache {
  private readonly results = new Map<string, { value: InspectResult; expiresAt: number }>();
  private readonly pending = new Map<string, Promise<InspectResult>>();
  private readonly layouts = new Map<string, { locations: Set<string>; expiresAt: number }>();

  constructor(private readonly maxEntries = 128, private readonly ttlMs = 60_000) {}

  peek(key: string) {
    const entry = this.results.get(key);
    return entry && entry.expiresAt > Date.now() ? entry.value : undefined;
  }

  hasDirectLayout(repositoryId?: string, target?: InspectionTarget) {
    if (!target) return false;
    const scope = layoutScope(repositoryId, target);
    const entry = scope ? this.layouts.get(scope) : undefined;
    return Boolean(entry && entry.expiresAt > Date.now() && entry.locations.has(layoutLocation(target)));
  }

  load(key: string, request: () => Promise<InspectResult>, owner?: { repositoryId?: string; target: InspectionTarget }): Promise<InspectResult> {
    const value = this.peek(key);
    if (value) return Promise.resolve(value);
    const inFlight = this.pending.get(key);
    if (inFlight) return inFlight;
    const promise = Promise.resolve().then(request).then(result => {
      if (this.pending.get(key) === promise && result.found) {
        const expiresAt = Date.now() + this.ttlMs;
        this.results.delete(key);
        this.results.set(key, { value: result, expiresAt });
        if (this.results.size > this.maxEntries) this.results.delete(this.results.keys().next().value!);
        const scope = result.directEdit === true && layoutScope(owner?.repositoryId, owner?.target);
        if (scope && result.directLayoutTargets?.length) {
          this.layouts.delete(scope);
          this.layouts.set(scope, { locations: new Set(result.directLayoutTargets.map(layoutLocation)), expiresAt });
          if (this.layouts.size > this.maxEntries) this.layouts.delete(this.layouts.keys().next().value!);
        }
      }
      return result;
    }).finally(() => {
      if (this.pending.get(key) === promise) this.pending.delete(key);
    });
    this.pending.set(key, promise);
    return promise;
  }

  clear() {
    this.results.clear();
    this.pending.clear();
    this.layouts.clear();
  }
}
