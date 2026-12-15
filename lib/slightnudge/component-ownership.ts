import { perfSync } from './perf-stages';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { builtinModules } from 'node:module';
import { Node, Project, SyntaxKind, ts, type SourceFile, type JsxOpeningElement, type JsxSelfClosingElement } from 'ts-morph';
import { componentTextProvider } from './component-props';
import { editableClassLiteral, isComponentUsedMultipleTimes, isElementInsideLoop, renderedSourceTag } from './ast-nudger';
import { renderJsxAttribute } from './jsx-text';
import { listDataBinding } from './list-data';
import type { CanvasRenderPatch } from './source-canvas-contract';
import { instancePatches, validateInstanceDependency } from './instance-ownership';
import { isNextPageSource, parseInstanceTrace, type InstanceCall } from './instance-trace';
import { isViteReactTailwindRoot } from './vite-source-project';
import { isViteRootRender, isViteStaticComponentRender, isViteStaticListRender } from './vite-source-ownership';
import type { DirectLayoutTarget } from './source-inspection-cache';

import {
  type ComponentOwner,
  type ComponentDependency,
  componentSourceHash,
  componentOverlayKey,
  openings,
  symbols,
  inside,
  graph,
  instanceGraph,
  instanceSymbols,
  instanceOpenings,
  key,
} from './ownership-graph';

export type { ComponentOwner, ComponentDependency };
export { componentSourceHash, componentOverlayKey, instanceGraph, instanceSymbols, instanceOpenings };

type Element = JsxOpeningElement | JsxSelfClosingElement;
function textAttribute(node: Element, property: string) {
  if (node.getAttributes().some(Node.isJsxSpreadAttribute) || node.getAttributes().filter(attr=>Node.isJsxAttribute(attr)&&attr.getNameNode().getText()===property).length!==1) throw new Error('The caller uses missing, duplicate or spread props. Edit its provider in source.');
  const attr=node.getAttribute(property); if(!attr || !Node.isJsxAttribute(attr)) throw new Error('The caller does not provide this prop.');
  const initial=attr.getInitializer(), value=initial&&Node.isJsxExpression(initial)?initial.getExpression():initial;
  if(!value || !Node.isStringLiteral(value)) throw new Error('The caller supplies computed data. Edit its provider in source.');
  return {attribute:attr,value:initial&&Node.isStringLiteral(initial)?renderJsxAttribute(initial.getText()):value.getLiteralValue()};
}

function locate(file:SourceFile,line:number,column:number){return openings(file).find(node=>{const pos=file.getLineAndColumnAtPos(node.getStart());return pos.line===line&&pos.column===column;});}

// The graph rereads source on every verification. Reuse syntax facts for the
// same parsed file, and resolve module paths against the current project.
const moduleLoadCache = new WeakMap<ts.SourceFile, (string | undefined)[]>();
function moduleLoads(file: SourceFile) {
  const cached = moduleLoadCache.get(file.compilerNode);
  if (cached) return cached;
  const loads: (string | undefined)[] = [];
  for (const call of file.getDescendantsOfKind(SyntaxKind.CallExpression)) {
    const expression = call.getExpression();
    if (expression.getKind() !== SyntaxKind.ImportKeyword && (!Node.isIdentifier(expression) || expression.getText() !== 'require')) continue;
    const argument = call.getArguments()[0];
    loads.push(Node.isStringLiteral(argument) ? argument.getLiteralValue() : undefined);
  }
  moduleLoadCache.set(file.compilerNode, loads);
  return loads;
}

function componentCallers(g: ReturnType<typeof graph>, file: SourceFile, declaration: Node, ownName: Node | undefined) {
  const names=[...file.getExportedDeclarations()].filter(([,declarations])=>declarations.some(value => value === declaration)).map(([name])=>name);
  if(names.length>1) throw new Error('The component export is ambiguous.');
  const callers:{file:SourceFile;node:Element}[]=[];
  // Same-file calls also count; an exported component cannot hide a local usage.
  if(!ownName||!Node.isIdentifier(ownName)) throw new Error('The component binding is unsupported.');
  for(const reference of ownName.findReferencesAsNodes()){
    if(reference.getSourceFile()!==file) continue;
    const parent=reference.getParent();
    if(Node.isJsxOpeningElement(parent)||Node.isJsxSelfClosingElement(parent)) callers.push({file,node:parent});
    else if(!Node.isJsxClosingElement(parent)&&!Node.isExportAssignment(parent)&&!Node.isExportSpecifier(parent)) throw new Error('The component is passed to another provider. Edit its source.');
  }
  for(const source of g.files.values()){
    let other=source;
    for(const declaration of other.getExportDeclarations()) if(declaration.getModuleSpecifierValue()&&g.resolve(declaration.getModuleSpecifierValue()!,other.getFilePath())===key(file.getFilePath())) throw new Error('This component module is re-exported. Its callers are not yet supported.');
    for (const specifier of moduleLoads(source)) {
      if (specifier === undefined) throw new Error('This project has dynamic module paths. Cross-file callers cannot be proved.');
      if (g.resolve(specifier, source.getFilePath()) === key(file.getFilePath())) throw new Error('This component module is loaded dynamically. Edit its provider in source.');
    }
    for(const originalImport of source.getImportDeclarations()){
      const importedModule=g.resolve(originalImport.getModuleSpecifierValue(),source.getFilePath());
      if(importedModule!==key(file.getFilePath()))continue;
      other=symbols(source);
      const imported=other.getImportDeclarations().find(declaration=>declaration.getStart()===originalImport.getStart())!;
      if(g.resolve(imported.getModuleSpecifierValue(),other.getFilePath())!==key(file.getFilePath())) continue;
      if(imported.getNamespaceImport()) throw new Error('A namespace import can have indirect callers. Edit this component in source.');
      const bindings=names[0]==='default'?[imported.getDefaultImport()].filter((value):value is NonNullable<typeof value>=>!!value):imported.getNamedImports().filter(value=>value.getName()===names[0]&&!value.isTypeOnly()).map(value=>value.getAliasNode()||value.getNameNode());
      for(const binding of bindings){
        if(!Node.isIdentifier(binding)) throw new Error('This import binding is unsupported.');
        for(const reference of binding.findReferencesAsNodes()){
          if(reference.getSourceFile()!==other)continue;
          if(reference===binding)continue;
          const parent=reference.getParent(); if(Node.isJsxOpeningElement(parent)||Node.isJsxSelfClosingElement(parent)) callers.push({file:other,node:parent});
          else if(!Node.isJsxClosingElement(parent)) throw new Error('This component is passed to another provider. Edit its source.');
        }
      }
    }
  }
  return [...new Map(callers.map(call=>[call.file.getFilePath()+':'+call.node.getStart(),call])).values()];
}

function trace(g:ReturnType<typeof graph>,definition:string,line:number,column:number) {
  const source=g.files.get(key(path.resolve(g.root,definition))); if(!source) throw new Error('The component definition is not a project source file.');
  const file=symbols(source);
  const node=locate(file,line,column), provider=node&&componentTextProvider(node); if(!node||!provider) throw new Error('This component has no directly owned text prop.');
  const unique=componentCallers(g,file,provider.declaration,provider.declaration.getNameNode());
  if(unique.length!==1||unique[0].file===file) throw new Error('This component has multiple callers or no unique cross-file caller. Edit its provider in source.');
  const caller=unique[0]; if(isElementInsideLoop(caller.node)||isComponentUsedMultipleTimes(caller.node,g.project)) throw new Error('The caller is shared or repeated. Edit its data provider in source.');
  const value=textAttribute(caller.node,provider.property);
  return {definition:file,node,provider,caller,...value};
}

function directComponent(node: Node) {
  const fn = node.getFirstAncestor(parent => Node.isFunctionDeclaration(parent) || Node.isArrowFunction(parent) || Node.isFunctionExpression(parent));
  const declaration = Node.isFunctionDeclaration(fn) ? fn
    : Node.isArrowFunction(fn) && Node.isVariableDeclaration(fn.getParent()) ? fn.getParent().asKindOrThrow(SyntaxKind.VariableDeclaration) : undefined;
  const name = declaration?.getNameNode();
  const statement = Node.isVariableDeclaration(declaration) ? declaration.getVariableStatement() : declaration;
  if (!declaration || !name || !Node.isIdentifier(name) || !Node.isSourceFile(statement?.getParent()) ||
      Node.isVariableDeclaration(declaration) && statement && Node.isVariableStatement(statement) && statement.getDeclarationKind() !== 'const') return;
  return { declaration, name };
}

function verifyNextRenderChain(g: ReturnType<typeof graph>, file: SourceFile, component: NonNullable<ReturnType<typeof directComponent>>, trace: readonly (InstanceCall | string)[]) {
  const chain: string[] = [];
  for (const [index, marker] of trace.entries()) {
    const callers = componentCallers(g, file, component.declaration, component.name);
    if (callers.length !== 1) throw new Error('This component has more than one use or its caller could not be verified.');
    const caller = callers[0];
    const callerPath = path.relative(g.root, caller.file.getFilePath()).replaceAll('\\', '/');
    if (typeof marker === 'string' ? marker !== callerPath : marker.path !== callerPath ||
        marker.index !== openings(caller.file).indexOf(caller.node) || marker.hash !== componentSourceHash(caller.file.getFullText())) {
      throw new Error('The component caller has changed. Refresh the preview.');
    }
    if (isElementInsideLoop(caller.node)) break;
    const owner = directComponent(caller.node);
    if (!owner) break;
    chain.push(callerPath);
    if (index === trace.length - 1) {
      if (isNextPageSource(callerPath) && caller.file.getExportedDeclarations().get('default')?.includes(owner.declaration) &&
          !componentCallers(g, caller.file, owner.declaration, owner.name).length) return chain;
      break;
    }
    if (isNextPageSource(callerPath) || !isViteStaticComponentRender(caller.node)) break;
    file = caller.file;
    component = owner;
  }
  throw new Error('This component may render through a shared or repeated caller.');
}

function verifyViteRenderChain(g: ReturnType<typeof graph>, file: SourceFile, component: NonNullable<ReturnType<typeof directComponent>>, markers: InstanceCall[]) {
  if (!isViteReactTailwindRoot(g.root)) throw new Error('The Vite project could not be verified.');
  for (const [index, marker] of markers.entries()) {
    const callers = componentCallers(g, file, component.declaration, component.name);
    const caller = callers[0];
    if (callers.length !== 1 || !caller || isElementInsideLoop(caller.node) ||
        marker.path !== path.relative(g.root, caller.file.getFilePath()).replaceAll('\\', '/') ||
        marker.index !== openings(caller.file).indexOf(caller.node) ||
        marker.hash !== componentSourceHash(caller.file.getFullText())) {
      throw new Error('This component has a shared or changed caller.');
    }
    if (index === markers.length - 1) {
      if (isViteRootRender(g.root, caller.node)) return marker.path;
      break;
    }
    const owner = directComponent(caller.node);
    if (!owner || !isViteStaticComponentRender(caller.node)) break;
    component = owner;
    file = caller.file;
  }
  throw new Error('This component does not have a verified Vite render chain.');
}

export function verifyNestedInstanceCaller(g: ReturnType<typeof graph>, file: SourceFile, call: Node, markers: InstanceCall[]) {
  const owner = directComponent(call);
  if (!owner || !isViteStaticComponentRender(call)) throw new Error('This component call is outside a static render. Edit the prop where it is passed in source.');
  if (isViteReactTailwindRoot(g.root)) verifyViteRenderChain(g, file, owner, markers);
  else verifyNextRenderChain(g, file, owner, markers);
}

// Reuse successful caller checks for controls in the same source snapshot.
// Preview, Save and Undo always walk the current callers independently.
const inspectedViteChains = new Map<string, { page: string; targets?: DirectLayoutTarget[] }>();
function inspectViteRenderChain(g: ReturnType<typeof graph>, file: SourceFile, component: NonNullable<ReturnType<typeof directComponent>>, markers: InstanceCall[], includeLayoutTargets: boolean) {
  const html = fs.readFileSync(path.join(g.root, 'index.html'), 'utf8');
  const evidence = JSON.stringify([g.inspectionRevision, componentSourceHash(html), file.getFilePath(), component.declaration.getStart(), markers]);
  const entry = inspectedViteChains.get(evidence) ?? { page: verifyViteRenderChain(g, file, component, markers) };
  if (includeLayoutTargets && !entry.targets) {
    const targets: DirectLayoutTarget[] = [];
    for (const node of openings(file)) {
      if (directComponent(node)?.declaration !== component.declaration || !isViteStaticComponentRender(node) || isElementInsideLoop(node)) continue;
      const attrs = node.getAttributes();
      const classAttrs = attrs.filter(attr => Node.isJsxAttribute(attr) && attr.getNameNode().getText() === 'className');
      const attr = classAttrs[0];
      if (classAttrs.length !== 1 || !Node.isJsxAttribute(attr) || attrs.some(Node.isJsxSpreadAttribute)) continue;
      const literal = editableClassLiteral(attr.getInitializer());
      if (!literal || Node.isCallExpression(literal.getParent()) || isComponentUsedMultipleTimes(node, g.project)) continue;
      const tagName = renderedSourceTag(node);
      if (!/^[a-z][a-z0-9-]*$/.test(tagName)) continue;
      targets.push({ ...file.getLineAndColumnAtPos(node.getStart()), tagName });
      if (targets.length === 128) break;
    }
    entry.targets = targets;
  }
  inspectedViteChains.set(evidence, entry);
  if (inspectedViteChains.size > 64) inspectedViteChains.delete(inspectedViteChains.keys().next().value!);
  return entry;
}

/** Prove that each caller leads to a unique page render. */
export function verifySingleUseDefinition(options: { root: string; filePath: string; line: number; column: number; trace: string; revision?: string; listData?: boolean; forInspection?: boolean }): ComponentDependency & { directLayoutTargets?: DirectLayoutTarget[] } {
  const markers = parseInstanceTrace(options.trace);
  const g = graph(options.root);
  const source = g.files.get(key(path.resolve(g.root, options.filePath)));
  if (!source || !markers) throw new Error('This instance does not have a unique page caller.');
  const file = symbols(source);
  const text = file.getFullText().replace(/^\uFEFF/, '');
  if (componentSourceHash(text) !== options.revision) throw new Error('The source changed. Refresh the preview and select the element again.');
  const node = locate(file, options.line, options.column);
  const list = options.listData && node ? listDataBinding(node) : undefined;
  const component = options.listData
    ? list && !isElementInsideLoop(list.callback.getParentOrThrow()) && directComponent(list.callback)
    : node && !isElementInsideLoop(node) && directComponent(node);
  if (!component) throw new Error('This element does not belong to a directly editable component.');
  if (node && isViteReactTailwindRoot(g.root)) {
    const staticRender = list ? isViteStaticListRender(list.callback.getParentOrThrow()) : isViteStaticComponentRender(node);
    if (!staticRender) throw new Error('This element is outside the component’s static JSX tree.');
    const inspected = options.forInspection ? inspectViteRenderChain(g, file, component, markers, !list) : undefined;
    const page = inspected?.page ?? verifyViteRenderChain(g, file, component, markers);
    return { root: g.root, definition: options.filePath, caller: options.filePath, line: options.line, column: options.column,
      property: '*', hash: options.revision, singleUse: { name: component.name.getText(), page, viteTrace: options.trace },
      ...(inspected?.targets && !list ? { directLayoutTargets: inspected.targets } : {}) };
  }
  const chain = verifyNextRenderChain(g, file, component, markers);
  return { root: g.root, definition: options.filePath, caller: options.filePath, line: options.line, column: options.column,
    property: '*', hash: options.revision, singleUse: { name: component.name.getText(), page: chain.at(-1)!, ...(chain.length > 1 ? { nextCallers: chain } : {}) } };
}

export function inspectCrossFileComponent(options:{root:string;filePath:string;line:number;column:number;overlays?:Record<string,string>}) {
  const g=graph(options.root,options.overlays), resolved=trace(g,options.filePath,options.line,options.column);
  const caller=path.relative(g.root,resolved.caller.file.getFilePath()).replaceAll('\\','/');
  return {component:resolved.provider.component,fields:[{name:resolved.provider.property,value:resolved.value,type:'text' as const}],reason:'',ownership:'cross-file-call' as const,
    owner:{filePath:caller,...resolved.caller.file.getLineAndColumnAtPos(resolved.caller.node.getStart()),tagName:resolved.caller.node.getTagNameNode().getText()},
    dependency:{root:g.root,definition:options.filePath,line:options.line,column:options.column,hash:componentSourceHash(resolved.definition.getFullText()),caller,property:resolved.provider.property} satisfies ComponentDependency};
}

export function updateCrossFileComponent(source:string,owner:ComponentOwner,property:string,value:string){
  if(typeof value!=='string'||value.length>10000||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) throw new Error('Use text without control characters, up to 10,000 characters.');
  const file=perfSync('ast-parse', () => perfSync('ast-project', () => new Project({useInMemoryFileSystem:true})).createSourceFile('/caller.tsx',source)),node=locate(file,owner.line,owner.column);
  if(!node||node.getTagNameNode().getText()!==owner.tagName) throw new Error('The component caller changed. Select it again.');
  const field=textAttribute(node,property); if(field.value!==value) field.attribute.setInitializer(`{${JSON.stringify(value)}}`);
  return {before:source,after:file.getFullText(),oldValue:field.value,newValue:value};
}
export function crossFilePropValue(source:string,owner:ComponentOwner,property:string){const file=perfSync('ast-parse', () => perfSync('ast-project', () => new Project({useInMemoryFileSystem:true})).createSourceFile('/caller.tsx',source)),node=locate(file,owner.line,owner.column);if(!node||node.getTagNameNode().getText()!==owner.tagName)throw new Error('The caller changed.');return textAttribute(node,property).value;}

/** Recompute cross-file projection from actual caller source, also used on replay. */
export function crossFileTextPatches(root:string,callerFile:string,before:string,after:string,records:ComponentDependency[]=[]) {
  // Resolve instance projections against the baseline first. The graph cache is
  // mutable; restore the after overlay before tracing any legacy callers below.
  const explicit=instancePatches(root,callerFile,before,after,records);
  const g=graph(root,{[key(callerFile)]:after}), source=g.files.get(key(callerFile)); if(!source) throw new Error('The caller is outside its project.');
  const caller=symbols(source);
  const original=perfSync('ast-parse', () => perfSync('ast-project', () => new Project({useInMemoryFileSystem:true})).createSourceFile('/__slightnudge_caller_before.tsx',before)),oldNodes=openings(original),newNodes=openings(caller);
  const patches:CanvasRenderPatch[]=[],dependencies:ComponentDependency[]=[];
  patches.push(...explicit.patches);dependencies.push(...explicit.dependencies);
  for(let index=0;index<newNodes.length;index++){
    const node=newNodes[index],old=oldNodes[index]; if(!old||node.getTagNameNode().getText()!==old.getTagNameNode().getText()||! /^[A-Z]/.test(node.getTagNameNode().getText()))continue;
    if(records.some(record=>record.instance&&record.callerIndex===index))continue;
    const changed=node.getAttributes().filter(Node.isJsxAttribute).map(attr=>attr.getNameNode().getText()).filter(name=>{try{return textAttribute(node,name).value!==textAttribute(old,name).value}catch{return false}});
    if(!changed.length)continue;
    for(const imported of caller.getImportDeclarations()){
      const specifier=imported.getNamedImports().find(item=>(item.getAliasNode()||item.getNameNode()).getText()===node.getTagNameNode().getText());
      const binding=specifier?(specifier.getAliasNode()||specifier.getNameNode()):imported.getDefaultImport()?.getText()===node.getTagNameNode().getText()?imported.getDefaultImport():undefined;
      if(!binding||binding.getSymbol()!==node.getTagNameNode().getSymbol())continue;
      const module=g.resolve(imported.getModuleSpecifierValue(),callerFile),definitionSource=module&&g.files.get(module); if(!definitionSource)continue;
      const definition=symbols(definitionSource);
      const exported=definition.getExportedDeclarations().get(specifier?specifier.getName():'default');
      for(const native of openings(definition)){
        const provider=componentTextProvider(native); if(!provider||!exported?.includes(provider.declaration)||!changed.includes(provider.property))continue;
        const pos=definition.getLineAndColumnAtPos(native.getStart()),definitionPath=path.relative(g.root,definition.getFilePath()).replaceAll('\\','/');
        const resolved=trace(g,definitionPath,pos.line,pos.column);
        if(resolved.caller.node!==node)throw new Error('The caller cannot be matched to this component.');
        const location={path:definitionPath,...pos}; const id=native.getAttribute('id'),init=id&&Node.isJsxAttribute(id)?id.getInitializer():undefined;
        const target={...location,...(init&&Node.isStringLiteral(init)?{elementId:init.getLiteralValue()}:{})};
        patches.push({before:target,after:target,beforeText:textAttribute(old,provider.property).value,text:resolved.value,css:''});
        dependencies.push({root:g.root,definition:definitionPath,...pos,hash:componentSourceHash(definition.getFullText()),caller:path.relative(g.root,callerFile).replaceAll('\\','/'),property:provider.property});
      }
    }
  }
  return {patches,dependencies};
}

export function validateComponentDependencies(dependencies:ComponentDependency[]|undefined,overlays:Record<string,string>={},expected?:{root:string;caller:string}){
  if(dependencies&&(!Array.isArray(dependencies)||dependencies.length>32))throw new Error('The component ownership record is invalid.');
  for(const dependency of dependencies||[]){
    if(expected&&(key(fs.realpathSync(dependency.root))!==key(fs.realpathSync(expected.root))||key(path.resolve(dependency.root,dependency.caller))!==key(fs.realpathSync(expected.caller))))throw new Error('The component ownership record belongs to another project or caller.');
    const g=graph(dependency.root,overlays),file=path.resolve(g.root,dependency.definition);
    if (dependency.singleUse) {
      const source = g.files.get(key(file));
      const definition = source && symbols(source);
      const component = definition && openings(definition).map(directComponent).find(value => value && value.name.getText() === dependency.singleUse!.name);
      if (!definition || !component) throw new Error('Component usage changed after this draft. Select the element again.');
      const markers = parseInstanceTrace(dependency.singleUse.viteTrace);
      const page = markers ? verifyViteRenderChain(g, definition, component, markers)
        : verifyNextRenderChain(g, definition, component, dependency.singleUse.nextCallers ?? [dependency.singleUse.page]).at(-1);
      if (page !== dependency.singleUse.page) throw new Error('Component usage changed after this draft. Select the element again.');
      continue;
    }
    if(dependency.instance){validateInstanceDependency(g,dependency);continue;}
    if(!inside(g.root,file)||componentSourceHash(g.files.get(key(file))?.getFullText()||'')!==dependency.hash) throw new Error('The component definition changed after this draft. Refresh its ownership before saving.');
    const resolved=trace(g,dependency.definition,dependency.line,dependency.column);
    if(path.relative(g.root,resolved.caller.file.getFilePath()).replaceAll('\\','/')!==dependency.caller||resolved.provider.property!==dependency.property)throw new Error('Component ownership changed after this draft. Nothing was overwritten.');
  }
}
