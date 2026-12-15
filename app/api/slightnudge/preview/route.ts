import { resizeRangeScopes, sizePrefixes } from '@/lib/editor/geometry/resize-plan';
import { withPerfRequest } from '@/lib/slightnudge/perf-stages';
import { inspectActionSource, updateActionSource } from '@/lib/slightnudge/link-source';
import { inspectComponentProps, inspectVariantProps, updateComponentProp, updateVariantProp } from '@/lib/slightnudge/component-props';
import { inspectCrossFileComponent, updateCrossFileComponent, crossFilePropValue } from '@/lib/slightnudge/component-ownership';
import { inspectInstanceComponent, instanceDraftValues, updateInstanceComponent } from '@/lib/slightnudge/instance-ownership';
import { verifySingleUseDefinition } from '@/lib/slightnudge/component-ownership';
import { inspectIconSource, updateIconSource, replaceLucideSource, updateMaterialSymbolSource } from '@/lib/slightnudge/icon-source';
import { openIconLibrary, replacementIcons } from '@/lib/slightnudge/icon-library';
import { updateAdvancedImage } from '@/lib/slightnudge/image-source-advanced';
import { readFileSync } from 'node:fs';
import { NextResponse } from 'next/server';
import { lstat } from 'node:fs/promises';
import path from 'node:path';
import { nudgeElement, reorderElement, duplicateElement, deleteElement, wrapElement, insertElement, INSERTABLE_ELEMENT_PRESETS, updateStaticImageSource, updateStaticJsxText, updateStaticJsxTextSpan, updateStaticTailwindClass, updateStaticClassToken, updateStaticInlineStyle, inspectElement, type EditableStyleProperty } from '@/lib/slightnudge/ast-nudger';
import { resolveCandidateStylesheets, updateStylesheetDeclaration } from '@/lib/slightnudge/css-stylesheet-edit';
import { INLINE_LAYOUT_PROPERTIES, INLINE_SPAN_STYLE_PROPERTIES } from '@/lib/slightnudge/source-canvas-contract';
import { createPendingSourceEdit, discardPendingSourceEdit, PendingSourceEditMissingError, readDraftSource } from '@/lib/slightnudge/edit-history';
import { resolveCloneRoot, resolveRepositoryRoot, resolveRepositorySourcePath, resolveWorkspaceSourcePath } from '@/lib/slightnudge/repository-store';
import { corsHeaders, handleCorsPreflight } from '@/lib/slightnudge/cors';
import { validateMutatingRequest } from '@/lib/slightnudge/auth';
import { validTranslation } from '@/lib/slightnudge/translation';
import { moveIntoContainer } from '@/lib/slightnudge/container-move';
import { assertSourceRevision, prepareDraftTarget } from '@/lib/slightnudge/source-draft';
import { findInstalledPackage, findProjectRoot, verifyTailwindClass, getProjectResponsiveScopes, withTailwindVerification } from '@/lib/slightnudge/tailwind-verifier';
import { updateListData } from '@/lib/slightnudge/list-data';
import { inspectTemplateComponentProps, isTemplateSourceFile, updateTemplateComponentProp } from '@/lib/slightnudge/template-source';

const allowedProperties = new Set<EditableStyleProperty>([
  'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'marginTop', 'marginRight', 'marginBottom', 'marginLeft', 'columnGap', 'rowGap', 'gridTemplateRows', 'gridRow', 'gridColumn', 'aspectRatio',
  'paddingInline', 'paddingBlock', 'marginInline', 'marginBlock', 'margin',
  'flexBasis', 'backgroundImage', 'boxShadow', 'minWidth', 'minHeight', 'maxHeight', 'height', 'overflow', 'flexGrow', 'flexShrink', 'alignSelf', 'fontSize', 'fontWeight', 'fontFamily', 'lineHeight', 'letterSpacing', 'textTransform',
  'textColor', 'alignment', 'backgroundColor', 'padding', 'display', 'width', 'maxWidth',
  'gap', 'borderRadius', 'roundedTl', 'roundedTr', 'roundedBr', 'roundedBl', 'justifyContent', 'alignItems', 'flexDirection',
  'borderWidth', 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth', 'borderStyle', 'borderColor', 'ringWidth', 'ringColor',
  'opacity', 'blur', 'backdropBlur', 'position', 'zIndex', 'top', 'right', 'bottom', 'left', 'inset', 'cursor', 'whitespace', 'overflowWrap', 'lineClamp', 'scale', 'rotate',
  'fontStyle', 'textDecoration',
  'gridTemplateColumns', 'flexWrap', 'objectFit', 'objectPosition',
  'transitionProperty', 'transitionDuration', 'transitionDelay', 'transitionTimingFunction'
]);
const allowedDirections = new Set(['right', 'left', 'up', 'down']);

type LayoutProperty = keyof typeof INLINE_LAYOUT_PROPERTIES;

function inlineResizeChanges(body: { resizeAxis: 'width' | 'height'; property: unknown; value: unknown; changes?: unknown; resizePair?: unknown }) {
  const widthProperties = ['width', 'maxWidth', 'flexBasis'];
  const heightProperties = ['height', 'minHeight'];
  const edits: Array<{ property: LayoutProperty; value: string }> = [];
  const source = [...(Array.isArray(body.changes) ? body.changes : [{ property: body.property, value: body.value }]), ...(body.resizePair ? [body.resizePair] : [])];
  if (source.length > 4 || !source.some(change => change?.property === body.property && change?.value === body.value) ||
    !(body.resizeAxis === 'width' ? widthProperties : heightProperties).includes(String(body.property))) return;
  const seen = new Set<string>();
  for (const change of source) {
    const { property, value } = change ?? {};
    if (typeof property !== 'string' || typeof value !== 'string' || seen.has(property)) return;
    seen.add(property);
    if (property === 'marginInline' && value === 'mx-auto' && widthProperties.includes(String(body.property))) edits.push({ property, value: 'auto' });
    else if (property === 'alignSelf' && value === 'self-start' && source.some(edit => heightProperties.includes(edit?.property))) edits.push({ property, value: 'flex-start' });
    else if (widthProperties.includes(property) || heightProperties.includes(property)) {
      const prefix = sizePrefixes[property as keyof typeof sizePrefixes];
      const size = new RegExp(`^${prefix}-\\[([0-9]{1,4})px\\]$`).exec(value)?.[1];
      if (!size || Number(size) > (widthProperties.includes(property) ? 2048 : 4096) || (Number(size) === 0 && property !== 'minHeight')) return;
      edits.push({ property: property as LayoutProperty, value: `${Number(size)}px` });
    } else return;
  }
  return edits;
}

export async function OPTIONS(request: Request) {
  return handleCorsPreflight(request) || new NextResponse(null, { status: 204 });
}

async function measuredPost(request: Request) {
  const auth = validateMutatingRequest(request);
  if (!auth.valid) return auth.response;

  try {
    const body = await request.json();
    if (typeof body.kind !== 'string') {
      return NextResponse.json({ error: 'A source file and edit type are required.' }, { status: 400, headers: corsHeaders(request) });
    }
    const repositoryId = typeof body.repositoryId === 'string' ? body.repositoryId : undefined;
    const sourcePath = typeof body.sourcePath === 'string' ? body.sourcePath : undefined;
    if (repositoryId && !sourcePath) return NextResponse.json({ error: 'Choose a source file from the imported repository.' }, { status: 400 });
    if (!repositoryId && typeof body.filePath !== 'string') return NextResponse.json({ error: 'A source file is required.' }, { status: 400 });
    const filePath = repositoryId ? (await resolveRepositorySourcePath(repositoryId, sourcePath!)).filePath : resolveWorkspaceSourcePath(body.filePath);
    let target: Parameters<typeof prepareDraftTarget>[0] & { dryRun: boolean } = {
      filePath,
      line: body.line ? Number(body.line) : undefined,
      column: body.column ? Number(body.column) : undefined,
      elementId: typeof body.elementId === 'string' ? body.elementId : undefined,
      tagName: typeof body.tagName === 'string' ? body.tagName : undefined,
      className: typeof body.className === 'string' ? body.className : undefined,
      sourceRevision: typeof body.sourceRevision === 'string' ? body.sourceRevision : undefined,
      dryRun: true,
    };
    const drafting = body.draft === true;
    const textSegments = body.kind === 'text' ? body.textSegments : undefined;
    if (textSegments !== undefined && (!drafting || !textSegments ||
      !Array.isArray(textSegments.before) || !Array.isArray(textSegments.after) ||
      !textSegments.before.every((text: unknown) => typeof text === 'string') ||
      !textSegments.after.every((text: unknown) => typeof text === 'string'))) {
      return NextResponse.json({ error: 'Enter the text for each part of the selection.' }, { status: 422 });
    }
    const listData = body.kind === 'list-data';
    const directDefinition = drafting && repositoryId && sourcePath && body.directDefinition === true && typeof body.instance === 'string'
      && Number.isSafeInteger(target.line) && Number.isSafeInteger(target.column) && body.kind !== 'component';
    if (listData && (!directDefinition || !Number.isSafeInteger(body.itemIndex) || body.itemIndex < 0 || ![0, 1].includes(body.itemVariant)
      || typeof body.value !== 'string' || typeof body.expectedText !== 'string' || typeof target.tagName !== 'string')) {
      return NextResponse.json({ error: 'Select an exact, editable item value in the current preview.' }, { status: 422 });
    }
    if (body.instance && body.kind !== 'component' && !directDefinition) throw Error('Use This instance props for this component. Shared definition styles affect every use.');
    if (drafting && !['component', 'variant-prop', 'style', 'inline-style', 'stylesheet-style', 'class-token', 'text', 'text-span', 'list-data', 'image', 'action', 'icon', 'move', 'nudge', 'reorder', 'reparent'].includes(body.kind)) return NextResponse.json({ error: 'This operation is not available in continuous drafts yet.' }, { status: 422 });
    const root = repositoryId ? await resolveRepositoryRoot(repositoryId) : process.cwd();
    const moving = body.kind === 'move';
    const resizing = body.kind === 'style' && (body.resizeAxis === 'width' || body.resizeAxis === 'height');
    const inlineLayout = drafting && repositoryId && (moving || resizing) &&
      !findInstalledPackage('tailwindcss', root, await resolveCloneRoot(repositoryId));
    const scope = { repositoryId, root, component: body.kind === 'component' || body.kind === 'variant-prop', image: body.kind === 'image', action: body.kind === 'action', icon: body.kind === 'icon', structural: ['reorder', 'reparent'].includes(body.kind), text: body.kind === 'text', textSpan: body.kind === 'text-span' || textSegments !== undefined, inlineStyle: body.kind === 'inline-style' || Boolean(inlineLayout), listData };
    const parentId = typeof body.parentPreviewId === 'string' ? body.parentPreviewId : undefined;
    let directGuard: ReturnType<typeof verifySingleUseDefinition> | undefined;
    if (directDefinition) {
      target.elementId = undefined;
      try {
        directGuard = verifySingleUseDefinition({
          root: scope.root, filePath: sourcePath!, line: target.line!, column: target.column!,
          trace: body.instance, revision: target.sourceRevision, listData
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'The component owner could not be verified.';
        const stale = /source changed|component caller has changed/i.test(message);
        return NextResponse.json({ error: message, code: stale ? 'SOURCE_CHANGED' : 'COMPONENT_OWNERSHIP_UNVERIFIED' },
          { status: stale ? 409 : 422, headers: corsHeaders(request) });
      }
    }
    const draft = drafting && body.kind !== 'stylesheet-style' ? prepareDraftTarget(target, parentId, { ...scope, directGuard }) : undefined;
    if (draft) target = draft.target;
    if ((!drafting || body.kind === 'stylesheet-style') && target.sourceRevision !== undefined) {
      target.sourceText = readFileSync(filePath, 'utf8');
      assertSourceRevision(target.sourceText, target.sourceRevision);
    }
    const createPreview = draft ? draft.create : createPendingSourceEdit;

    if (inlineLayout) {
      if (body.breakpoint || moving && !validTranslation({ x: body.x, y: body.y })) {
        return NextResponse.json({ error: 'Choose a supported position or size in All sizes.' }, { status: 400 });
      }
      const edits = moving
        ? [{ property: 'translate' as const, value: body.x || body.y ? `${body.x}px ${body.y}px` : '' }]
        : inlineResizeChanges(body);
      if (!edits?.length) return NextResponse.json({ error: 'Choose a verified resize value.' }, { status: 400 });
      const before = target.sourceText ?? readFileSync(filePath, 'utf8');
      let after = before;
      const layoutDeclarations: Record<string, string> = {};
      for (const edit of edits) {
        const result = updateStaticInlineStyle({ ...target, sourceText: after, ...edit });
        if (!result.success || result.updatedSource === undefined) {
          return NextResponse.json({ error: result.reason || 'This layout change cannot be written safely.' }, { status: 422 });
        }
        after = result.updatedSource;
        layoutDeclarations[INLINE_LAYOUT_PROPERTIES[edit.property]] = result.newValue;
      }
      const summary = moving ? `Move to X ${body.x}px, Y ${body.y}px` : `Resize ${target.tagName || 'element'}`;
      const preview = await createPreview({ filePath, before, after, summary, oldValue: '', newValue: edits[0].value,
        line: target.line!, column: target.column, elementId: target.elementId, tagName: target.tagName,
        previewType: 'reorder', repositoryId, sourcePath });
      return NextResponse.json({ ...preview, layoutDeclarations, success: true });
    }

    if (listData && draft) {
      const result = updateListData({
        filePath, source: target.sourceText!, line: target.line!, column: target.column!, tagName: target.tagName,
        itemIndex: body.itemIndex, itemVariant: body.itemVariant, value: body.value, expectedText: body.expectedText
      });
      const preview = await draft.create({ ...result, filePath, summary: 'Edit list item data', previewType: 'textContent', repositoryId, sourcePath });
      return NextResponse.json({ ...preview, success: true });
    }

    if (body.kind === 'reparent') {
      if (!draft) return NextResponse.json({ error: 'Open the editing window to move elements between containers.' }, { status: 422 });
      const destination = body.destination;
      if (!destination || destination.path !== (sourcePath || body.filePath) || !Number.isInteger(destination.line) || !Number.isInteger(destination.column) || destination.line < 1 || destination.column < 1) return NextResponse.json({ error: 'Choose a destination in the same source file.' }, { status: 422 });
      const destinationPlan = prepareDraftTarget({ filePath, line: destination.line, column: destination.column, tagName: destination.tagName, elementId: destination.elementId, sourceRevision: destination.revision }, parentId, scope);
      const result = moveIntoContainer({ ...draft.target, sourceText: draft.target.sourceText!, destination: destinationPlan.target, targetIndex: body.targetIndex });
      const preview = await draft.create({ filePath, before: result.before, after: result.after, summary: 'Move into container', oldValue: '', newValue: '', previewType: 'reorder', repositoryId, sourcePath }, false, result.sourceOrder);
      return NextResponse.json({ ...preview, success: true });
    }

    if (body.kind === 'reorder') {
      const validDirections = new Set(['earlier', 'later', 'top', 'bottom']);
      if (body.targetIndex !== undefined) {
        if (typeof body.targetIndex !== 'number' || !Number.isInteger(body.targetIndex) || body.targetIndex < 0 || body.targetIndex > 10000) {
          return NextResponse.json({ error: 'targetIndex must be a valid non-negative integer.' }, { status: 400 });
        }
      } else if (!body.direction || !validDirections.has(body.direction)) {
        return NextResponse.json({ error: 'Choose a valid direction: top, bottom, earlier, or later.' }, { status: 400 });
      }
      const result = reorderElement({
        ...target,
        direction: body.direction,
        targetIndex: body.targetIndex,
        tagName: target.tagName,
        className: target.className,
      });
      if (!result.success || !result.updatedSource || !result.originalSource) {
        return NextResponse.json({ error: result.reason || 'This element cannot be reordered safely.' }, { status: 422 });
      }
      const reorderPreview = {
        filePath,
        before: result.originalSource,
        after: result.updatedSource,
        summary: body.targetIndex !== undefined ? `reorder element to slot ${body.targetIndex}` : `reorder element ${body.direction || 'swap'}`,
        oldValue: '',
        newValue: '',
        line: result.line,
        previewType: 'reorder' as const,
        repositoryId,
        sourcePath,
      };
      const preview = draft ? await draft.create(reorderPreview, false, result.sourceOrder) : createPendingSourceEdit(reorderPreview);
      return NextResponse.json(preview.changed ? { ...preview, success: true, targetIndex: body.targetIndex } : { success: true, changed: false, message: 'Element position is already unchanged.' });
    }

    if (body.kind === 'duplicate') {
      const result = duplicateElement({
        ...target,
        tagName: target.tagName,
        className: target.className,
      });
      if (!result.success || !result.updatedSource || !result.originalSource) {
        return NextResponse.json({ error: result.reason || 'This element cannot be duplicated safely.' }, { status: 422 });
      }
      const duplicatePreview = {
        filePath,
        before: result.originalSource,
        after: result.updatedSource,
        summary: `duplicate element <${target.tagName || 'element'}>`,
        oldValue: '',
        newValue: '',
        line: result.line,
        previewType: 'reorder' as const,
        repositoryId,
        sourcePath,
      };
      const preview = draft ? await draft.create(duplicatePreview, false) : createPendingSourceEdit(duplicatePreview);
      return NextResponse.json(preview.changed ? { ...preview, success: true } : { success: true, changed: false, message: 'Element duplicated.' });
    }

    if (body.kind === 'delete') {
      const result = deleteElement({
        ...target,
        tagName: target.tagName,
        className: target.className,
      });
      if (!result.success || !result.updatedSource || !result.originalSource) {
        return NextResponse.json({ error: result.reason || 'This element cannot be deleted safely.' }, { status: 422 });
      }
      const deletePreview = {
        filePath,
        before: result.originalSource,
        after: result.updatedSource,
        summary: `delete element <${target.tagName || 'element'}>`,
        oldValue: '',
        newValue: '',
        line: result.line,
        previewType: 'reorder' as const,
        repositoryId,
        sourcePath,
      };
      const preview = draft ? await draft.create(deletePreview, false) : createPendingSourceEdit(deletePreview);
      return NextResponse.json(preview.changed ? { ...preview, success: true } : { success: true, changed: false, message: 'Element deleted.' });
    }

    if (body.kind === 'wrap') {
      const result = wrapElement({
        ...target,
        tagName: target.tagName,
        containerTag: typeof body.containerTag === 'string' ? body.containerTag : 'div',
        containerClassName: typeof body.containerClassName === 'string' ? body.containerClassName : 'flex flex-col',
      });
      if (!result.success || !result.updatedSource || !result.originalSource) {
        return NextResponse.json({ error: result.reason || 'This element cannot be wrapped safely.' }, { status: 422 });
      }
      const wrapPreview = {
        filePath,
        before: result.originalSource,
        after: result.updatedSource,
        summary: `wrap element in <${body.containerTag || 'div'}>`,
        oldValue: '',
        newValue: '',
        line: result.line,
        previewType: 'reorder' as const,
        repositoryId,
        sourcePath,
      };
      const preview = draft ? await draft.create(wrapPreview, false) : createPendingSourceEdit(wrapPreview);
      return NextResponse.json(preview.changed ? { ...preview, success: true } : { success: true, changed: false, message: 'Element wrapped in container.' });
    }

    if (body.kind === 'insert') {
      const presetId = typeof body.presetId === 'string' ? body.presetId : '';
      const preset = INSERTABLE_ELEMENT_PRESETS.find((item) => item.id === presetId);
      if (!preset) {
        return NextResponse.json({ error: 'Choose a valid block from Assets to insert.' }, { status: 400 });
      }
      const tokensToVerify = [
        ...preset.classes.split(/\s+/),
        ...(preset.children || []).flatMap((ch) => ch.classes.split(/\s+/)),
      ].filter(Boolean);
      const projectRoot = findProjectRoot(filePath);
      for (const tok of new Set(tokensToVerify)) {
        const compiled = await verifyTailwindClass(tok, projectRoot);
        if (!compiled.verified) {
          return NextResponse.json({ error: compiled.error || `Cannot render class '${tok}' in this project.` }, { status: 422 });
        }
      }
      const result = insertElement({
        ...target,
        tagName: target.tagName,
        presetId,
        position: body.position === 'after' ? 'after' : 'inside-end',
      });
      if (!result.success || !result.updatedSource || !result.originalSource) {
        return NextResponse.json({ error: result.reason || 'This block cannot be inserted here safely.' }, { status: 422 });
      }
      const insertPreview = {
        filePath,
        before: result.originalSource,
        after: result.updatedSource,
        summary: `insert ${preset.name.toLowerCase()} <${preset.tag}>`,
        oldValue: '',
        newValue: `<${preset.tag}>`,
        line: result.insertedLine,
        previewType: 'reorder' as const,
        repositoryId,
        sourcePath,
      };
      const preview = draft ? await draft.create(insertPreview, false) : createPendingSourceEdit(insertPreview);
      return NextResponse.json(
        preview.changed
          ? {
            ...preview,
            insertedLine: result.insertedLine,
            insertedColumn: result.insertedColumn,
            insertedTag: result.insertedTag,
            presetName: result.presetName,
            success: true,
          }
          : { success: true, changed: false, message: 'Nothing changed.' }
      );
    }

    if (body.kind === 'nudge' || body.kind === 'move') {
      const moving = body.kind === 'move';
      if (moving && (!validTranslation({ x: body.x, y: body.y }) || Boolean(body.breakpoint))) return NextResponse.json({ error: 'Choose a supported position and the Default scope.' }, { status: 400 });
      if (!moving && !allowedDirections.has(body.direction)) return NextResponse.json({ error: 'Choose a valid direction.' }, { status: 400 });
      const result = nudgeElement({ ...target, direction: moving ? 'right' : body.direction, translation: moving ? { x: body.x, y: body.y } : undefined, stepSize: body.stepSize === 'big' ? 'big' : 'normal', breakpoint: typeof body.breakpoint === 'string' ? body.breakpoint : '' });
      if (!result.success || !result.updatedSource || !result.originalSource) return NextResponse.json({ error: result.reason || 'This change cannot be previewed safely.' }, { status: 422 });
      const summary = moving ? `Move to X ${body.x}px, Y ${body.y}px` : result.oldClass && result.newClass ? `${result.oldClass} → ${result.newClass}` : (result.newClass ? `none → ${result.newClass}` : `move ${body.direction}`);
      const addedTokens = (result.newClass || '').split(/\s+/).filter(Boolean).filter(token => !(result.oldClass || '').split(/\s+/).includes(token));
      let css = '';
      for (const token of addedTokens) {
        const compiled = await verifyTailwindClass(token, findProjectRoot(filePath));
        if (compiled.verified && compiled.css) {
          css += (compiled.layer ? `@layer ${compiled.layer} {\n${compiled.css}\n}` : compiled.css) + '\n';
        }
      }
      const preview = await createPreview({
        filePath,
        before: result.originalSource,
        after: result.updatedSource,
        summary,
        oldValue: result.oldClass || result.oldClassNameValue || '',
        newValue: result.newClass || result.newClassNameValue || '',
        line: result.line,
        column: target.column,
        elementId: target.elementId,
        tagName: target.tagName,
        oldClassName: result.oldClassNameValue,
        newClassName: result.newClassNameValue,
        removedTokens: (result.oldClass || '').split(/\s+/).filter(Boolean).filter(token => !(result.newClass || '').split(/\s+/).includes(token)),
        addedTokens,
        previewType: 'className',
        repositoryId,
        sourcePath,
      });
      return NextResponse.json(preview.changed ? { ...preview, css, success: true } : { success: true, changed: false, message: 'That spacing value is already applied.' });
    }

    if (body.kind === 'component') {
      if (!draft) return NextResponse.json({ error: 'Open the shared editor to edit component properties.' }, { status: 422 });
      const source = { sourceText: target.sourceText || readFileSync(filePath, 'utf8'), line: target.line!, column: target.column! };
      if (body.operation === 'inspect') {
        if (body.instance) {
          try {
            const info = inspectInstanceComponent({ root: scope.root, filePath: sourcePath || body.filePath, line: body.line, column: body.column, instance: body.instance });
            const id = body.drafts?.[info.owner.filePath];
            if (typeof id === 'string') {
              const callerPath = repositoryId ? (await resolveRepositorySourcePath(repositoryId, info.owner.filePath)).filePath : resolveWorkspaceSourcePath(info.owner.filePath);
              const pending = readDraftSource(id, callerPath, repositoryId);
              if (pending.sourceOrder?.some((value, index) => value !== index)) throw Error('Save structural changes before editing instance props.');
              info.fields = instanceDraftValues(scope.root, info.dependency, pending.after);
            }
            const { dependency, ...publicInfo } = info; return NextResponse.json({ success: true, component: publicInfo });
          } catch (error) { return NextResponse.json({ success: true, component: { component: 'Shared component', fields: [], ownership: 'unsupported', reason: error instanceof Error ? error.message : 'Cannot prove this instance owner.' } }); }
        }
        const info = inspectComponentProps(source);
        if (!info.reason.includes('exported')) return NextResponse.json({ success: true, component: info });
        try {
          const definitionPath = repositoryId ? sourcePath! : body.filePath;
          if (parentId) throw new Error('Save or undo changes to this component definition before editing its caller.');
          const cross = inspectCrossFileComponent({ root: scope.root, filePath: definitionPath, line: target.line!, column: target.column! });
          const ids = body.drafts;
          if (ids && typeof ids === 'object' && !Array.isArray(ids) && Object.keys(ids).length <= 16 && typeof ids[cross.owner.filePath] === 'string') {
            const callerPath = repositoryId ? (await resolveRepositorySourcePath(repositoryId, cross.owner.filePath)).filePath : resolveWorkspaceSourcePath(cross.owner.filePath);
            const pending = readDraftSource(ids[cross.owner.filePath], callerPath, repositoryId);
            if (pending.sourceOrder?.some((value, index) => value !== index)) throw new Error('Save structural changes to the caller before editing this prop.');
            const prepared = prepareDraftTarget({ ...cross.owner, filePath: callerPath }, pending.id, { ...scope, structural: true });
            cross.fields[0].value = crossFilePropValue(prepared.target.sourceText!, { ...cross.owner, line: prepared.target.line!, column: prepared.target.column! }, cross.fields[0].name);
          }
          return NextResponse.json({ success: true, component: { component: cross.component, fields: cross.fields, reason: cross.reason, ownership: cross.ownership, owner: cross.owner } });
        } catch (error) { return NextResponse.json({ success: true, component: { ...info, reason: error instanceof Error ? error.message : info.reason } }); }
      }
      if (typeof body.property !== 'string' || typeof body.value !== 'string' || body.breakpoint !== undefined && body.breakpoint !== '') return NextResponse.json({ error: 'Edit component props in All sizes and Default state.' }, { status: 422 });
      if (body.definition) {
        const definition = body.definition;
        if (typeof definition.filePath !== 'string' || !Number.isSafeInteger(definition.line) || !Number.isSafeInteger(definition.column)) throw new Error('Choose an exact component definition.');
        const validated = repositoryId ? (await resolveRepositorySourcePath(repositoryId, definition.filePath)).filePath : resolveWorkspaceSourcePath(definition.filePath);
        if (definition.instance) {
          const info = inspectInstanceComponent({ root: scope.root, filePath: definition.filePath, line: definition.line, column: definition.column, instance: definition.instance });
          if (path.resolve(scope.root, info.owner.filePath) !== filePath || body.line !== info.owner.line || body.column !== info.owner.column || body.tagName !== info.owner.tagName) throw Error('The instance write owner changed. Select it again.');
          if (parentId && readDraftSource(parentId, filePath, repositoryId).sourceOrder?.some((value, index) => value !== index)) throw Error('Save structural changes before editing instance props.');
          if (path.resolve(validated) !== path.resolve(scope.root, info.dependency.definition)) throw Error('The definition is outside its project.');
          const baseline = parentId ? readDraftSource(parentId, filePath, repositoryId).before : readFileSync(filePath, 'utf8');
          const result = updateInstanceComponent(scope.root, info.dependency, source.sourceText, baseline, body.property, body.value);
          return NextResponse.json({ ...await createPreview({ filePath, ...result, componentDependencies: [info.dependency], summary: `Change ${body.property} · this instance`, previewType: 'reorder', repositoryId, sourcePath }), ownerPath: info.owner.filePath, success: true });
        }
        const cross = inspectCrossFileComponent({ root: scope.root, filePath: definition.filePath, line: definition.line, column: definition.column });
        if (path.resolve(scope.root, cross.owner.filePath) !== filePath || body.line !== cross.owner.line || body.column !== cross.owner.column || body.tagName !== cross.owner.tagName || body.property !== cross.fields[0].name) throw new Error('The component write owner changed. Select it again.');
        if (parentId && readDraftSource(parentId, filePath, repositoryId).sourceOrder?.some((value, index) => value !== index)) throw new Error('Save structural changes to the caller before editing this prop.');
        if (path.resolve(validated) !== path.resolve(scope.root, cross.dependency.definition)) throw new Error('The component definition is outside its project.');
        const result = updateCrossFileComponent(source.sourceText, { ...cross.owner, line: target.line!, column: target.column! }, body.property, body.value);
        return NextResponse.json({ ...await createPreview({ filePath, ...result, componentDependencies: [cross.dependency], summary: `Change ${body.property} prop`, previewType: 'reorder', repositoryId, sourcePath }), ownerPath: cross.owner.filePath, success: true });
      }
      const result = updateComponentProp({ ...source, property: body.property, value: body.value });
      return NextResponse.json({ ...await createPreview({ filePath, ...result, summary: `Change ${body.property} prop`, previewType: 'reorder', repositoryId, sourcePath }), success: true });
    }

    if (body.kind === 'variant-prop') {
      if (!draft) return NextResponse.json({ error: 'Open the shared editor to edit component variants.' }, { status: 422 });
      const sourceText = target.sourceText || readFileSync(filePath, 'utf8');
      if (isTemplateSourceFile(filePath)) {
        if (body.operation === 'inspect') {
          return NextResponse.json({ success: true, ...inspectTemplateComponentProps({ sourceText, filePath, line: target.line!, column: target.column! }) });
        }
        if (typeof body.property !== 'string' || typeof body.value !== 'string') {
          return NextResponse.json({ error: 'Choose a variant property and value.' }, { status: 400 });
        }
        const tplResult = updateTemplateComponentProp({ filePath, sourceText, line: target.line!, column: target.column!, property: body.property, value: body.value });
        if (!tplResult.success || !tplResult.updatedSource || !tplResult.originalSource) {
          return NextResponse.json({ error: tplResult.reason || 'This template prop cannot be updated safely.' }, { status: 422 });
        }
        const preview = await createPreview({
          filePath,
          before: tplResult.originalSource,
          after: tplResult.updatedSource,
          oldValue: tplResult.oldValue,
          newValue: tplResult.newValue,
          line: tplResult.line,
          summary: `Set ${body.property}="${body.value}"`,
          previewType: 'reorder',
          repositoryId,
          sourcePath,
        });
        return NextResponse.json(preview.changed ? { ...preview, success: true } : { success: true, changed: false, message: 'That prop value is already applied.' });
      }
      const source = { sourceText, line: target.line!, column: target.column! };
      if (body.operation === 'inspect') {
        return NextResponse.json({ success: true, ...inspectVariantProps(source) });
      }
      if (typeof body.property !== 'string' || typeof body.value !== 'string') {
        return NextResponse.json({ error: 'Choose a variant property and value.' }, { status: 400 });
      }
      const result = updateVariantProp({ ...source, property: body.property, value: body.value });
      return NextResponse.json({ ...await createPreview({ filePath, ...result, summary: `Set ${body.property}="${body.value}"`, previewType: 'reorder', repositoryId, sourcePath }), success: true });
    }

    if (body.kind === 'icon') {
      if (!draft) return NextResponse.json({ error: 'Open the shared editor to edit icons.' }, { status: 422 });
      const source = { sourceText: target.sourceText || readFileSync(filePath, 'utf8'), line: target.line!, column: target.column! };
      if (body.operation === 'inspect') {
        const icon = inspectIconSource(source);
        let choices: ReturnType<ReturnType<typeof openIconLibrary>['choices']> = [];
        if (icon.provider === 'lucide' && icon.replacement.editable) try { const library = openIconLibrary(scope.root); library.shape(icon.replacement.name); choices = library.choices(); } catch { icon.replacement.editable = false; icon.replacement.reason = 'This project’s Lucide version has no supported static shape catalogue.'; }
        return NextResponse.json({ success: true, icon: { ...icon, choices } });
      }
      if (!['size', 'strokeWidth', 'color', 'icon'].includes(body.property) || typeof body.value !== 'string' || body.breakpoint !== undefined && body.breakpoint !== '') return NextResponse.json({ error: 'Edit icon properties in All sizes and Default state.' }, { status: 422 });
      const iconInfo = inspectIconSource(source);
      if (body.property === 'icon' && iconInfo.provider === 'lucide') {
        if (!(replacementIcons as readonly string[]).includes(body.value)) throw new Error('Choose an icon from this project’s supported catalogue.');
        const library = openIconLibrary(scope.root); library.shape(body.value); library.shape(iconInfo.replacement.name);
      }
      const result = body.property === 'icon'
        ? (iconInfo.provider === 'material-symbols' ? updateMaterialSymbolSource({ ...source, name: body.value }) : replaceLucideSource({ ...source, name: body.value }))
        : updateIconSource({ ...source, property: body.property, value: body.value });
      return NextResponse.json({ ...await createPreview({ filePath, ...result, summary: `Change icon ${body.property}`, previewType: 'reorder', repositoryId, sourcePath }), success: true });
    }

    if (body.kind === 'action') {
      if (!draft) return NextResponse.json({ error: 'Open the shared editor to edit component properties.' }, { status: 422 });
      const source = { sourceText: target.sourceText || readFileSync(filePath, 'utf8'), line: target.line!, column: target.column! };
      if (body.operation === 'inspect') return NextResponse.json({ success: true, action: inspectActionSource(source) });
      if (!['href', 'target', 'type', 'disabled'].includes(body.property) || typeof body.value !== 'string' || body.breakpoint !== undefined && body.breakpoint !== '') return NextResponse.json({ error: 'Edit component behavior in All sizes and Default state.' }, { status: 422 });
      const result = updateActionSource({ ...source, property: body.property, value: body.value });
      const preview = await createPreview({ filePath, ...result, summary: body.property === 'href' ? 'Change link destination' : body.property === 'target' ? 'Change link opening behavior' : body.property === 'type' ? 'Change button type' : 'Change button availability', previewType: 'reorder', repositoryId, sourcePath });
      return NextResponse.json({ ...preview, success: true });
    }

    if (body.kind === 'image') {
      if (!draft || !['src', 'alt'].includes(body.property) || typeof body.value !== 'string' || body.breakpoint !== undefined && body.breakpoint !== '') return NextResponse.json({ error: 'Edit image content in All sizes and Default state.' }, { status: 422 });
      if (body.property === 'src') {
        if (!/^\/slightnudge-assets\/[a-f0-9-]{36}\.(?:png|jpe?g|webp|gif)$/i.test(body.value)) throw new Error('Choose an imported image.');
        const root = scope.root;
        for (const directory of [path.join(root, 'public'), path.join(root, 'public/slightnudge-assets')]) if ((await lstat(directory)).isSymbolicLink()) throw new Error('Use an image stored inside this project.');
        const info = await lstat(path.join(root, 'public', body.value));
        if (!info.isFile() || info.isSymbolicLink()) throw new Error('The imported image is unavailable.');
      }
      const result = await updateAdvancedImage({ root: scope.root, filePath, sourceText: target.sourceText || readFileSync(filePath, 'utf8'), line: target.line!, column: target.column!, property: body.property, value: body.value });
      const preview = await createPreview({ filePath, ...result, summary: body.property === 'src' ? 'Replace image' : 'Edit image description', previewType: 'reorder', repositoryId, sourcePath });
      return NextResponse.json({ ...preview, success: true });
    }

    if (body.kind === 'stylesheet-style') {
      if (typeof body.property !== 'string' || typeof body.value !== 'string') {
        return NextResponse.json({ error: 'Choose a valid CSS property and value.' }, { status: 400 });
      }
      const sourceText = target.sourceText ?? readFileSync(filePath, 'utf8');
      const inspected = inspectElement({ ...target, sourceText });
      const candidates = typeof body.stylesheetPath === 'string' && body.stylesheetPath.trim()
        ? [path.resolve(scope.root, body.stylesheetPath.trim()), path.resolve(path.dirname(filePath), body.stylesheetPath.trim())]
        : inspected.cssModuleFile
          ? [path.resolve(path.dirname(filePath), inspected.cssModuleFile), path.resolve(scope.root, inspected.cssModuleFile)]
          : resolveCandidateStylesheets(scope.root, filePath, sourceText);
      const uniqueCandidates = [...new Set(candidates)];
      if (!uniqueCandidates.length) {
        return NextResponse.json({ error: 'No local CSS or CSS Module stylesheet was found for this component.' }, { status: 422 });
      }
      const selector = typeof body.selector === 'string' && body.selector.trim()
        ? body.selector.trim()
        : inspected.cssModuleClass
          ? `.${inspected.cssModuleClass.replace(/^[^.]+\./, '')}`
          : inspected.className?.trim().split(/\s+/).length === 1
            ? `.${inspected.className.trim()}`
            : target.elementId
              ? `#${target.elementId}`
              : '';
      if (!selector) {
        return NextResponse.json({ error: 'This element needs a single CSS class or ID selector for direct stylesheet editing.' }, { status: 422 });
      }
      let lastError = 'No matching stylesheet rule could be updated safely.';
      for (const stylesheetPath of uniqueCandidates) {
        let parentCss: { before: string; after: string } | undefined;
        if (drafting && parentId) {
          try {
            parentCss = readDraftSource(parentId, stylesheetPath, repositoryId);
          } catch (error) {
            if (error instanceof PendingSourceEditMissingError) throw error;
            /* Fresh stylesheet or parent belongs to another file. */
          }
        }
        const res = updateStylesheetDeclaration({
          projectRoot: scope.root,
          stylesheetPath,
          selector,
          property: body.property,
          value: body.value,
          sourceText: parentCss?.after,
        });
        if (!res.success) {
          lastError = res.reason;
          continue;
        }
        if (res.changed === false && !parentCss) {
          return NextResponse.json({ success: true, changed: false, message: 'That CSS declaration is already applied.' });
        }
        const targetLocatorPath = sourcePath || res.relativePath;
        const safeCssVal = res.newValue.replace(/[{}]/g, '');
        const elementPreviewCss = target.line && target.column && targetLocatorPath && safeCssVal
          ? `[data-source-file="${targetLocatorPath.replace(/"/g, '\\"')}"][data-source-line="${target.line}"][data-source-column="${target.column}"] { ${res.cssProperty}: ${safeCssVal}; }`
          : res.previewCss;
        if (drafting && parentCss && parentCss.before === res.after) {
          return NextResponse.json({
            success: true,
            draftClean: true,
            changed: true,
            filePath: res.filePath,
            ownerPath: res.relativePath,
            targetSourcePath: res.relativePath,
            selector: res.selector,
            cssProperty: res.cssProperty,
            cssValue: res.newValue,
            previewCss: elementPreviewCss,
            renderPatches: [],
          });
        }
        const cssPreview = await createPendingSourceEdit({
          filePath: res.filePath,
          draft: drafting,
          before: parentCss?.before ?? res.before,
          after: res.after,
          summary: `${res.relativePath} ${res.selector} ${res.cssProperty}: ${res.newValue || 'removed'}`,
          oldValue: res.oldValue,
          newValue: res.newValue,
          line: target.line,
          column: target.column,
          elementId: target.elementId,
          tagName: target.tagName,
          previewType: 'reorder',
          repositoryId,
          sourcePath: repositoryId ? res.relativePath : undefined,
        });
        const renderPatches = drafting && target.line && target.column ? [{
          before: { path: targetLocatorPath, line: target.line, column: target.column, elementId: target.elementId },
          after: { path: targetLocatorPath, line: target.line, column: target.column, elementId: target.elementId },
          css: elementPreviewCss,
        }] : undefined;
        return NextResponse.json(cssPreview.changed
          ? {
            ...cssPreview,
            ownerPath: res.relativePath,
            selector: res.selector,
            cssProperty: res.cssProperty,
            cssValue: res.newValue,
            previewCss: elementPreviewCss,
            targetSourcePath: res.relativePath,
            ...(renderPatches ? { renderPatches } : {}),
            success: true,
          }
          : { success: true, changed: false, message: 'That CSS declaration is already applied.' });
      }
      return NextResponse.json({ error: lastError }, { status: 422 });
    }

    if (body.kind === 'inline-style') {
      if (typeof body.property !== 'string' || !allowedProperties.has(body.property as EditableStyleProperty)) {
        return NextResponse.json({ error: 'That inline style property is not supported.' }, { status: 400 });
      }
      if (typeof body.value !== 'string') return NextResponse.json({ error: 'Choose a valid CSS value.' }, { status: 400 });
      const result = updateStaticInlineStyle({
        ...target,
        sourceText: target.sourceText ?? readFileSync(filePath, 'utf8'),
        property: body.property,
        value: body.value,
      });
      if (!result.success || !result.updatedSource || !result.originalSource) {
        return NextResponse.json({ error: result.reason || 'This inline style cannot be edited safely.' }, { status: 422 });
      }
      const preview = await createPreview({
        filePath,
        before: result.originalSource,
        after: result.updatedSource,
        summary: `Inline style ${result.cssProperty}: ${result.newValue || 'removed'}`,
        oldValue: result.oldValue,
        newValue: result.newValue,
        line: result.line,
        column: target.column,
        elementId: target.elementId,
        tagName: target.tagName,
        previewType: 'reorder',
        repositoryId,
        sourcePath,
      });
      return NextResponse.json(preview.changed ? { ...preview, cssProperty: result.cssProperty, cssValue: result.newValue, success: true } : { success: true, changed: false, message: 'That inline style is already applied.' });
    }

    if (body.kind === 'style') {
      if (typeof body.property !== 'string' || !allowedProperties.has(body.property)) return NextResponse.json({ error: 'That style property is not supported.' }, { status: 400 });
      if (typeof body.value !== 'string') return NextResponse.json({ error: 'Choose a valid style value.' }, { status: 400 });
      const breakpoint = typeof body.breakpoint === 'string' ? body.breakpoint : '';
      if (['hover', 'focus', 'focus-visible', 'active', 'dark'].includes(breakpoint)) {
        return NextResponse.json({ error: 'This state cannot be verified on the live canvas. Edit the state utility in source.' }, { status: 422 });
      }
      const projectDir = findProjectRoot(filePath);
      const responsiveScopes = breakpoint ? await getProjectResponsiveScopes(projectDir) : undefined;
      const responsiveScope = [...(responsiveScopes || []), ...resizeRangeScopes(responsiveScopes || [])].find(scope => scope.name === breakpoint);
      if (body.breakpoint !== undefined && typeof body.breakpoint !== 'string' || breakpoint && !responsiveScope) return NextResponse.json({ error: 'Choose a breakpoint supported by this project.', responsiveScopes }, { status: 400 });
      const styleTarget = { ...target, sourceText: target.sourceText ?? readFileSync(filePath, 'utf8'), property: body.property as EditableStyleProperty, value: body.value, breakpoint, verifiedResponsiveScope: Boolean(responsiveScope), important: body.important === true, skipInspect: Boolean(draft) };
      const preferDarkFill = draft && body.preferDarkFill === true && !breakpoint && body.property === 'backgroundColor'
        && (!body.changes || Array.isArray(body.changes) && body.changes.length <= 1) && body.resizePair === undefined;
      const darkFill = preferDarkFill ? updateStaticTailwindClass({ ...styleTarget, breakpoint: 'dark' }) : undefined;
      const darkCss = darkFill?.success && darkFill.oldToken ? await verifyTailwindClass(darkFill.newToken, projectDir) : undefined;
      const darkMedia = darkCss?.verified && /@media\s*\(\s*prefers-color-scheme\s*:\s*dark\s*\)/.test(darkCss.css || '')
        ? '(prefers-color-scheme: dark)' : undefined;
      const result = darkMedia && darkFill?.success ? darkFill : updateStaticTailwindClass(styleTarget);
      if (!result.success || !result.updatedSource || !result.originalSource) return NextResponse.json({ error: result.reason || 'This change cannot be previewed safely.' }, { status: 422 });
      const pair = body.resizePair;
      let updatedSource = result.updatedSource;
      let newClassName = result.newClassName;
      const utilities = [{ property: body.property, utility: result.newToken }];
      const removedTokens = result.oldToken ? result.oldToken.split(/\s+/) : [];
      const extraChanges: Array<{ property: string; value: string }> = Array.isArray(body.changes)
        ? body.changes.slice(1, 24)
        : [];
      for (const extra of extraChanges) {
        if (!extra || typeof extra.property !== 'string' || !allowedProperties.has(extra.property as EditableStyleProperty) || typeof extra.value !== 'string') {
          return NextResponse.json({ error: 'Unsupported style change in batch.' }, { status: 422 });
        }
        const chained = updateStaticTailwindClass({
          ...target, sourceText: updatedSource, property: extra.property as EditableStyleProperty,
          value: extra.value, breakpoint, verifiedResponsiveScope: Boolean(responsiveScope), important: body.important === true
        });
        if (!chained.success || !chained.updatedSource) {
          return NextResponse.json({ error: chained.reason || 'A paired style in this preset is unavailable.' }, { status: 422 });
        }
        updatedSource = chained.updatedSource;
        newClassName = chained.newClassName;
        if (chained.oldToken) removedTokens.push(...chained.oldToken.split(/\s+/));
        if (chained.newToken) utilities.push({ property: extra.property, utility: chained.newToken });
      }
      if (pair !== undefined) {
        const sizePair = ['width', 'maxWidth', 'flexBasis'].includes(body.property) && ['height', 'minHeight'].includes(pair?.property);
        const cropPair = body.property === 'aspectRatio' && pair?.property === 'objectFit' && pair.value === 'object-cover';
        if ((!sizePair && !cropPair) || typeof pair.value !== 'string') return NextResponse.json({ error: 'Unsupported paired resize.' }, { status: 422 });
        const second = updateStaticTailwindClass({
          ...target, sourceText: updatedSource, property: pair.property,
          value: pair.value, breakpoint, verifiedResponsiveScope: Boolean(responsiveScope), important: body.important === true
        });
        if (!second.success || !second.updatedSource) return NextResponse.json({ error: second.reason || 'The paired edit is unavailable.' }, { status: 422 });
        updatedSource = second.updatedSource;
        newClassName = second.newClassName;
        if (second.oldToken) removedTokens.push(second.oldToken);
        utilities.push({ property: pair.property, utility: second.newToken });
      }
      const addedTokens = utilities.map(item => item.utility);
      const labels: Record<string, string> = { backgroundImage: 'gradient', boxShadow: 'shadow', minWidth: 'minimum width', minHeight: 'minimum height', flexGrow: 'flex growth', flexShrink: 'flex shrinking', alignSelf: 'self alignment' };
      const primarySummary = typeof body.summaryLabel === 'string' && body.summaryLabel.trim()
        ? body.summaryLabel.trim().slice(0, 60)
        : labels[body.property]
          ? `${['bg-none', 'shadow-none'].includes(body.value) ? 'Remove' : 'Change'} ${labels[body.property]}${breakpoint ? ` · ${breakpoint}` : ''}`
          : `${result.oldToken || 'none'} → ${result.newToken}`;
      const summary = pair ? `${primarySummary} & ${addedTokens[1] || pair.value}` : primarySummary;
      let css = '';
      for (const candidate of addedTokens) {
        const compiled = await verifyTailwindClass(candidate, projectDir);
        if (!compiled.verified) return NextResponse.json({ error: compiled.error || 'The project cannot render this utility.' }, { status: 422 });
        css += (compiled.layer ? '@layer ' + compiled.layer + ' {\n' + compiled.css + '\n}' : compiled.css || '') + '\n';
      }
      const preview = await createPreview({
        filePath,
        before: result.originalSource,
        after: updatedSource,
        summary,
        oldValue: result.oldToken || result.oldClassName,
        newValue: addedTokens.join(' '),
        line: result.line,
        column: target.column,
        elementId: target.elementId,
        tagName: target.tagName,
        oldClassName: result.oldClassName,
        newClassName,
        removedTokens,
        addedTokens,
        previewType: 'className',
        repositoryId,
        sourcePath,
      });
      const verification = { css, utilities, responsiveMedia: darkMedia || responsiveScope?.media, responsiveScopes };
      return NextResponse.json(preview.changed
        ? { ...preview, ...verification, oldClassName: result.oldClassName, newClassName, success: true }
        : { success: true, changed: false, ...verification });
    }

    if (body.kind === 'class-token') {
      const thumb = body.operation === 'slider-thumb';
      const op = body.operation === 'remove' ? 'remove' : body.operation === 'add' ? 'add' : null;
      const token = typeof body.token === 'string' ? body.token.trim() : '';
      if (thumb && (!draft || body.breakpoint || (body.thumbColor === undefined && body.thumbSize === undefined)
        || (body.thumbColor !== undefined && typeof body.thumbColor !== 'string') || (body.thumbSize !== undefined && typeof body.thumbSize !== 'string'))) {
        return NextResponse.json({ error: 'Choose a slider thumb color or size in the default canvas.' }, { status: 400 });
      }
      if (!thumb && (!op || !token)) {
        return NextResponse.json({ error: 'Provide a valid class operation and Tailwind utility class.' }, { status: 400 });
      }
      const result = updateStaticClassToken({
        ...target,
        sourceText: target.sourceText ?? readFileSync(filePath, 'utf8'),
        ...(thumb ? { operation: 'slider-thumb', values: { color: body.thumbColor, size: body.thumbSize } } as const : { operation: op!, token }),
      });
      if (!result.success || !result.updatedSource || !result.originalSource) {
        return NextResponse.json({ error: result.reason || 'This class could not be updated safely.' }, { status: 422 });
      }
      if (result.oldClassName === result.newClassName) {
        return NextResponse.json({ success: true, changed: false, message: op === 'add' ? `'${token}' is already applied.` : `'${token}' was not found.` });
      }
      const addedTokens = (result.newToken || '').split(/\s+/).filter(Boolean);
      const removedTokens = (result.oldToken || '').split(/\s+/).filter(Boolean);
      let css = '';
      const projectRoot = findProjectRoot(filePath);
      for (const utility of addedTokens) {
        const compiled = await verifyTailwindClass(utility, projectRoot);
        if (!compiled.verified) return NextResponse.json({ error: compiled.error || `'${utility}' is not a valid Tailwind utility in this project.` }, { status: 422 });
        css += (compiled.layer ? `@layer ${compiled.layer} {\n${compiled.css || ''}\n}` : compiled.css || '') + '\n';
      }
      const summary = thumb ? 'Edit slider thumb' : op === 'add' ? `+ class ${token}` : `− class ${token}`;
      const preview = await createPreview({
        filePath,
        before: result.originalSource,
        after: result.updatedSource,
        summary,
        oldValue: result.oldToken || '',
        newValue: result.newToken || '',
        line: result.line,
        column: target.column,
        elementId: target.elementId,
        tagName: target.tagName,
        oldClassName: result.oldClassName,
        newClassName: result.newClassName,
        removedTokens,
        addedTokens,
        previewType: 'className',
        repositoryId,
        sourcePath,
      });
      return NextResponse.json(preview.changed ? { ...preview, css, oldClassName: result.oldClassName, newClassName: result.newClassName, success: true } : { success: true, changed: false, message: 'No changes needed.' });
    }

    if (body.kind === 'text') {
      if (typeof body.value !== 'string') return NextResponse.json({ error: 'Enter the text you want to preview.' }, { status: 400 });
      const result = updateStaticJsxText({ ...target, value: body.value, segments: textSegments });
      if (!result.success || !result.updatedSource || !result.originalSource) return NextResponse.json({ error: result.reason || 'This text cannot be edited safely.' }, { status: 422 });
      const oldSnippet = result.oldValue.length > 18 ? `${result.oldValue.slice(0, 16)}…` : result.oldValue;
      const newSnippet = result.newValue.length > 18 ? `${result.newValue.slice(0, 16)}…` : result.newValue;
      const summary = `"${oldSnippet}" → "${newSnippet}"`;
      const preview = await createPreview({
        filePath,
        before: result.originalSource,
        after: result.updatedSource,
        summary,
        oldValue: result.oldValue,
        newValue: result.newValue,
        line: result.line,
        column: target.column,
        elementId: target.elementId,
        tagName: target.tagName,
        previewType: 'textContent',
        repositoryId,
        sourcePath,
      });
      return NextResponse.json(preview.changed ? { ...preview, success: true } : { success: true, changed: false, message: 'That text is already applied.' });
    }

    if (body.kind === 'text-span') {
      if (typeof body.property !== 'string' || !allowedProperties.has(body.property as EditableStyleProperty) || !(INLINE_SPAN_STYLE_PROPERTIES as ReadonlySet<string>).has(body.property)) {
        return NextResponse.json({ error: 'This property cannot be applied to a partial text selection.' }, { status: 422 });
      }
      if (typeof body.value !== 'string') return NextResponse.json({ error: 'Choose a valid style value.' }, { status: 400 });
      if (!Number.isInteger(body.start) || !Number.isInteger(body.end) || body.start < 0 || body.end <= body.start) {
        return NextResponse.json({ error: 'Highlight a range of text first.' }, { status: 400 });
      }
      if (body.selectedText !== undefined && typeof body.selectedText !== 'string') {
        return NextResponse.json({ error: 'Invalid highlighted text payload.' }, { status: 400 });
      }
      const breakpoint = typeof body.breakpoint === 'string' ? body.breakpoint : '';
      if (['hover', 'focus', 'focus-visible', 'active', 'dark'].includes(breakpoint)) {
        return NextResponse.json({ error: 'This state cannot be verified on the live canvas. Edit the state utility in source.' }, { status: 422 });
      }
      const responsiveScopes = breakpoint ? await getProjectResponsiveScopes(findProjectRoot(filePath)) : undefined;
      const responsiveScope = [...(responsiveScopes || []), ...resizeRangeScopes(responsiveScopes || [])].find(item => item.name === breakpoint);
      if (body.breakpoint !== undefined && typeof body.breakpoint !== 'string' || breakpoint && !responsiveScope) {
        return NextResponse.json({ error: 'Choose a breakpoint supported by this project.', responsiveScopes }, { status: 400 });
      }
      const result = updateStaticJsxTextSpan({
        ...target,
        sourceText: target.sourceText ?? readFileSync(filePath, 'utf8'),
        start: body.start,
        end: body.end,
        selectedText: body.selectedText,
        property: body.property as EditableStyleProperty,
        value: body.value,
        breakpoint,
        verifiedResponsiveScope: Boolean(responsiveScope),
        important: body.important === true,
      });
      if (!result.success || !result.updatedSource || !result.originalSource) {
        return NextResponse.json({ error: result.reason || 'This text selection cannot be styled safely.' }, { status: 422 });
      }
      const compiled = await verifyTailwindClass(result.newToken, findProjectRoot(filePath));
      if (!compiled.verified) {
        return NextResponse.json({ error: compiled.error || 'The project cannot render this utility.' }, { status: 422 });
      }
      const css = (compiled.layer ? `@layer ${compiled.layer} {\n${compiled.css || ''}\n}` : compiled.css || '') + '\n';
      const snippet = result.selectedText.length > 18 ? `${result.selectedText.slice(0, 16)}…` : result.selectedText;
      const summary = `Style "${snippet}" (${result.newToken})`;
      const previewPayload = {
        filePath,
        before: result.originalSource,
        after: result.updatedSource,
        summary,
        oldValue: result.oldToken || result.oldSpanClassName || '',
        newValue: result.newToken,
        line: result.line,
        column: target.column,
        elementId: target.elementId,
        tagName: target.tagName,
        addedTokens: [result.newToken],
        previewType: 'textContent' as const,
        repositoryId,
        sourcePath,
      };
      const preview = draft
        ? await draft.create(previewPayload, false, undefined, { spanInsertions: result.spanInsertions })
        : await createPendingSourceEdit(previewPayload);
      const verification = {
        css,
        utilities: [{ property: body.property, utility: result.newToken }],
        responsiveMedia: responsiveScope?.media,
        responsiveScopes,
      };
      return NextResponse.json(preview.changed
        ? {
          ...preview,
          ...verification,
          spanClassName: result.newSpanClassName,
          oldSpanClassName: result.oldSpanClassName,
          selectedText: result.selectedText,
          success: true,
        }
        : { success: true, changed: false, ...verification });
    }

    if (body.kind === 'image-source') {
      if (typeof body.value !== 'string' || !/^\/slightnudge-assets\/[a-f0-9-]{36}\.(?:png|jpe?g|webp|gif)$/i.test(body.value)) {
        return NextResponse.json({ error: 'Choose an image from the imported library.' }, { status: 400 });
      }
      const root = repositoryId ? await resolveRepositoryRoot(repositoryId) : process.cwd();
      const imageName = body.value.split('/').at(-1) || '';
      const assetDirectory = path.join(root, 'public', 'slightnudge-assets');
      const assetPath = path.join(assetDirectory, imageName);
      const directoryInfo = await lstat(assetDirectory);
      const assetInfo = await lstat(assetPath);
      if (directoryInfo.isSymbolicLink() || !directoryInfo.isDirectory() || assetInfo.isSymbolicLink() || !assetInfo.isFile()) {
        return NextResponse.json({ error: 'That imported image is no longer available.' }, { status: 404 });
      }
      const result = updateStaticImageSource({ ...target, value: body.value });
      if (!result.success || !result.updatedSource || !result.originalSource) return NextResponse.json({ error: result.reason || 'This image cannot be replaced safely.' }, { status: 422 });
      const preview = await createPreview({
        filePath,
        before: result.originalSource,
        after: result.updatedSource,
        summary: 'replace image',
        oldValue: result.oldValue,
        newValue: result.newValue,
        line: result.line,
        column: target.column,
        elementId: target.elementId,
        tagName: target.tagName,
        previewType: 'imageSource',
        repositoryId,
        sourcePath,
      });
      return NextResponse.json(preview.changed ? { ...preview, success: true } : { success: true, changed: false, message: 'That image is already applied.' }, { headers: corsHeaders(request) });
    }

    return NextResponse.json({ error: 'Choose a supported edit type.' }, { status: 400, headers: corsHeaders(request) });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not prepare this preview.';
    const isSourceChanged = message.includes('source changed outside') || message.includes('source changed while');
    const missingPreview = error instanceof PendingSourceEditMissingError;
    return NextResponse.json({
      error: message,
      code: missingPreview ? 'PREVIEW_EXPIRED' : isSourceChanged ? 'SOURCE_CHANGED' : undefined,
    }, { status: missingPreview ? 409 : 400, headers: corsHeaders(request) });
  }
}

export async function DELETE(request: Request) {
  const auth = validateMutatingRequest(request);
  if (!auth.valid) return auth.response;

  try {
    const id = new URL(request.url).searchParams.get('id');
    if (!id) return NextResponse.json({ error: 'A preview id is required.' }, { status: 400, headers: corsHeaders(request) });
    discardPendingSourceEdit(id);
    return NextResponse.json({ success: true }, { headers: corsHeaders(request) });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Could not discard this preview.' }, { status: 400, headers: corsHeaders(request) });
  }
}


export const POST = withPerfRequest(async (request: Request) => {
  const response = await withTailwindVerification(() => measuredPost(request));
  for (const [key, value] of Object.entries(corsHeaders(request))) {
    if (!response.headers.has(key)) response.headers.set(key, value);
  }
  return response;
});
