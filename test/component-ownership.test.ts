import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Project, SyntaxKind } from 'ts-morph';
import { POST } from '../app/api/slightnudge/preview/route';
import { getSessionToken } from '../lib/slightnudge/auth';
import { applyPendingSourceEdit, undoReviewedSourceEdit, setPreWriteTestHook, createPendingSourceEdit } from '../lib/slightnudge/edit-history';
import { readRenderableDraft } from '../lib/slightnudge/source-draft';
import { inspectCrossFileComponent, validateComponentDependencies, verifySingleUseDefinition } from '../lib/slightnudge/component-ownership';
import { componentSourceHash, openings } from '../lib/slightnudge/ownership-graph';
import { updateStaticJsxText } from '../lib/slightnudge/ast-nudger';
import { saveSourceGroup, undoSourceGroup } from '../lib/slightnudge/source-group';
import { randomUUID } from 'node:crypto';
const previous=process.cwd(),root=fs.mkdtempSync(path.join(os.tmpdir(),'sn-component-owner-'));
process.env.SLIGHTNUDGE_TEST='1';process.env.SLIGHTNUDGE_WORKSPACE_ROOT=root;process.env.SLIGHTNUDGE_DATA_DIR=path.join(root,'.slightnudge');process.env.PORT='3000';
const definition='export function Callout({label:copy}:{label:string}){return <button id="message" onClick={run}>{copy}</button>}';
const caller='import {Callout as CTA} from "../components/Callout"; export default function Page(){return <main><CTA label="Start &amp; go"/></main>}';
try{
  process.chdir(root);fs.mkdirSync('components');fs.mkdirSync('app');fs.writeFileSync('package.json','{"name":"ownership-proof","private":true}');fs.writeFileSync('components/Callout.tsx',definition);fs.writeFileSync('app/page.tsx',caller);
  const file=new Project({useInMemoryFileSystem:true}).createSourceFile('/def.tsx',definition),node=file.getDescendantsOfKind(SyntaxKind.JsxOpeningElement)[0],pos=file.getLineAndColumnAtPos(node.getStart());
  const selected={filePath:'components/Callout.tsx',...pos,elementId:'message',tagName:'button'};
  const request=async(data:Record<string,unknown>)=>{const response=await POST(new Request('http://127.0.0.1:3000/api/slightnudge/preview',{method:'POST',headers:{host:'127.0.0.1:3000',origin:'http://127.0.0.1:3000','content-type':'application/json','x-slightnudge-token':getSessionToken()},body:JSON.stringify({...selected,kind:'component',draft:true,...data})}));return {status:response.status,...await response.json()}};
  const info=await request({operation:'inspect'});assert.equal(info.component.ownership,'cross-file-call',JSON.stringify(info));assert.equal(info.component.fields[0].value,'Start & go');assert.equal(info.component.owner.filePath,'app/page.tsx');
  const write={...info.component.owner,elementId:undefined,definition:{filePath:selected.filePath,...pos}};
  let edit=await request({...write,property:'label',value:'Continue <now> ✓'});assert.equal(edit.success,true,edit.error);assert.equal(edit.ownerPath,'app/page.tsx');assert.equal(edit.renderPatches.length,1);assert.equal(edit.renderPatches[0].before.path,selected.filePath);assert.equal(edit.renderPatches[0].beforeText,'Start & go');assert.equal(edit.renderPatches[0].text,'Continue <now> ✓');
  let inspected=await request({operation:'inspect',drafts:{'app/page.tsx':edit.id}});assert.equal(inspected.component.fields[0].value,'Continue <now> ✓',JSON.stringify(inspected));
  edit=await request({...write,property:'label',value:'Saved',parentPreviewId:edit.id});assert.equal(edit.success,true,edit.error);
  assert.equal(fs.readFileSync('app/page.tsx','utf8'),caller);assert.equal(fs.readFileSync('components/Callout.tsx','utf8'),definition);
  const replay=await readRenderableDraft(edit.id,path.join(root,'app/page.tsx'),{root});assert.ok(replay.renderPatches,'Draft replay must contain render patches');assert.equal(replay.renderPatches[0].text,'Saved');
  assert.equal((await applyPendingSourceEdit(edit.id)).success,true);assert.ok(fs.readFileSync('app/page.tsx','utf8').includes('label={"Saved"}'));assert.equal(fs.readFileSync('components/Callout.tsx','utf8'),definition);
  assert.equal(undoReviewedSourceEdit(edit.id).success,true);assert.equal(fs.readFileSync('app/page.tsx','utf8'),caller);
  const mixed=caller.replace('export default function Page','function Note({text}:{text:string}){return <p id="note">{text}</p>} export default function Page').replace('</main>','<Note text="Note"/></main>');fs.writeFileSync('app/page.tsx',mixed);
  const mixedInfo=await request({operation:'inspect'}),mixedWrite={...mixedInfo.component.owner,elementId:undefined,definition:{filePath:selected.filePath,...pos}};
  let mixedEdit=await request({...mixedWrite,property:'label',value:'Cross saved'});assert.equal(mixedEdit.success,true,mixedEdit.error);
  mixedEdit=await request({filePath:'app/page.tsx',elementId:'note',tagName:'p',property:'text',value:'Local saved',parentPreviewId:mixedEdit.id});assert.equal(mixedEdit.success,true,mixedEdit.error);assert.equal(mixedEdit.renderPatches.length,2);
  const mixedReplay=await readRenderableDraft(mixedEdit.id,path.join(root,'app/page.tsx'),{root});assert.ok(mixedReplay.renderPatches,'Draft replay must contain render patches');assert.equal(mixedReplay.renderPatches.length,2);
  const extra='export default function Extra(){return <p id="extra" className="text-sm">Extra</p>}';fs.writeFileSync('app/extra.tsx',extra);const extraEdit=await request({filePath:'app/extra.tsx',elementId:'extra',tagName:'p',kind:'text',value:'Extra saved'});assert.equal(extraEdit.success,true,extraEdit.error);
  const transaction=randomUUID(),group=await saveSourceGroup(transaction,[{previewId:mixedEdit.id,filePath:path.join(root,'app/page.tsx')},{previewId:extraEdit.id,filePath:path.join(root,'app/extra.tsx')}],{root});assert.equal(group.success,true, group.error ?? 'Expected the operation to succeed');assert.equal(fs.readFileSync('components/Callout.tsx','utf8'),definition);assert.ok(fs.readFileSync('app/extra.tsx','utf8').includes('Extra saved'));assert.equal(undoSourceGroup(transaction,{root}).success,true);assert.equal(fs.readFileSync('app/page.tsx','utf8'),mixed);assert.equal(fs.readFileSync('app/extra.tsx','utf8'),extra);
  const conflict=await request({...mixedWrite,property:'label',value:'Conflict'});assert.equal(conflict.success,true,conflict.error);const addedCaller=createPendingSourceEdit({filePath:path.join(root,'app/extra.tsx'),before:extra,after:'import {Callout} from "../components/Callout";export default function Extra(){return <Callout label="Another"/>}',draft:true,summary:'Conflicting caller',oldValue:'',newValue:'',previewType:'reorder'});assert.equal(addedCaller.changed,true);
  const refused=await saveSourceGroup(randomUUID(),[{previewId:conflict.id,filePath:path.join(root,'app/page.tsx')},{previewId:addedCaller.id!,filePath:path.join(root,'app/extra.tsx')}],{root});assert.equal(refused.success,false);assert.equal(fs.readFileSync('app/page.tsx','utf8'),mixed);assert.equal(fs.readFileSync('app/extra.tsx','utf8'),extra);fs.writeFileSync('app/page.tsx',caller);
  edit=await request({...write,property:'label',value:'No overwrite'});assert.equal(edit.success,true,edit.error);
  const times=fs.statSync('components/Callout.tsx');fs.writeFileSync('components/Callout.tsx',definition.replace('onClick={run}','onClick={fun}'));fs.utimesSync('components/Callout.tsx',times.atime,times.mtime);assert.equal(fs.statSync('components/Callout.tsx').size,times.size);assert.equal((await applyPendingSourceEdit(edit.id)).success,false);assert.equal(fs.readFileSync('app/page.tsx','utf8'),caller);fs.writeFileSync('components/Callout.tsx',definition);
  setPreWriteTestHook(()=>{fs.writeFileSync('components/Callout.tsx',definition+'\n// racing edit')});try{assert.equal((await applyPendingSourceEdit(edit.id)).success,false)}finally{setPreWriteTestHook(null)}assert.equal(fs.readFileSync('app/page.tsx','utf8'),caller);fs.writeFileSync('components/Callout.tsx',definition);
  for(const mutation of [caller.replace('<CTA label="Start &amp; go"/>','<CTA label="one"/><CTA label="two"/>'),caller.replace('label="Start &amp; go"','label={data}'),caller.replace('label="Start &amp; go"','label="Start" {...data}'),caller.replace('<CTA label="Start &amp; go"/>','{items.map(()=> <CTA label="Start"/>)}')]){fs.writeFileSync('app/page.tsx',mutation);assert.throws(()=>inspectCrossFileComponent({root,...selected}));}fs.writeFileSync('app/page.tsx',caller);
  fs.writeFileSync('app/other.tsx','import {Callout} from "../components/Callout";export const Other=()=> <Callout label="Other"/>');assert.throws(()=>inspectCrossFileComponent({root,...selected}));fs.unlinkSync('app/other.tsx');
  fs.writeFileSync('components/barrel.ts','export {Callout} from "./Callout"');assert.throws(()=>inspectCrossFileComponent({root,...selected}));fs.unlinkSync('components/barrel.ts');
  fs.mkdirSync('tests');fs.writeFileSync('tests/consumer.tsx','import {Callout} from "../components/Callout";export const Other=()=> <Callout label="Other"/>');fs.writeFileSync('app/indirect.tsx','export {Other} from "../tests/consumer"');assert.throws(()=>inspectCrossFileComponent({root,...selected}));fs.unlinkSync('app/indirect.tsx');fs.writeFileSync('app/page.mdx','import {Callout} from "../components/Callout"\n<Callout label="Other"/>');assert.throws(()=>inspectCrossFileComponent({root,...selected}));fs.unlinkSync('app/page.mdx');
  for(const indirect of ['import * as UI from "../components/Callout";export const Other=()=> <UI.Callout label="Other"/>','export const later=()=>import("../components/Callout")','export const later=(target:string)=>import(target)']){fs.writeFileSync('app/indirect.tsx',indirect);assert.throws(()=>inspectCrossFileComponent({root,...selected}));fs.unlinkSync('app/indirect.tsx');}
  fs.writeFileSync('tsconfig.json','{"compilerOptions":{"paths":{"@/*":["./*"]}}}');fs.writeFileSync('app/page.tsx',caller.replace('../components/Callout','@/components/Callout'));
  const aliasInfo=await request({operation:'inspect'});assert.equal(aliasInfo.component.ownership,'cross-file-call',JSON.stringify(aliasInfo));const aliasEdit=await request({...aliasInfo.component.owner,elementId:undefined,definition:{filePath:selected.filePath,...pos},property:'label',value:'Alias saved'});assert.equal(aliasEdit.success,true,aliasEdit.error);assert.equal((await applyPendingSourceEdit(aliasEdit.id)).success,true);assert.equal(undoReviewedSourceEdit(aliasEdit.id).success,true);fs.writeFileSync('app/page.tsx',caller);fs.unlinkSync('tsconfig.json');
  const defaultDefinition=definition.replace('export function Callout','export default function Callout'),defaultCaller=caller.replace('{Callout as CTA}','CTA');fs.writeFileSync('components/Callout.tsx',defaultDefinition);fs.writeFileSync('app/page.tsx',defaultCaller);const defaultFile=new Project({useInMemoryFileSystem:true}).createSourceFile('/d.tsx',defaultDefinition),defaultNode=defaultFile.getDescendantsOfKind(SyntaxKind.JsxOpeningElement)[0];assert.equal(inspectCrossFileComponent({root,filePath:selected.filePath,...defaultFile.getLineAndColumnAtPos(defaultNode.getStart())}).fields[0].value,'Start & go');

  const heroPath = 'components/Hero.tsx';
  // Model an installed package for the ownership walk without executing it.
  fs.mkdirSync('node_modules/framer-motion', { recursive: true });
  fs.writeFileSync('node_modules/framer-motion/package.json', '{"name":"framer-motion"}');
  const hero = 'import { motion } from "framer-motion";\nexport default function Hero() { return <motion.div className="text-2xl">First line<br/><span>Second line</span></motion.div> }';
  const page = 'import Hero from "../components/Hero"; export default function Page(){return <main><Hero/></main>}';
  fs.writeFileSync(heroPath, hero);
  fs.writeFileSync('app/page.tsx', page);
  const ast = new Project({ useInMemoryFileSystem: true });
  const heroFile = ast.createSourceFile('/hero.tsx', hero);
  const heroPosition = heroFile.getLineAndColumnAtPos(openings(heroFile)[0].getStart());
  const verify = (pageSource: string) => {
    const calls = openings(ast.createSourceFile('/page.tsx', pageSource, { overwrite: true }));
    const trace = JSON.stringify(['app/page.tsx', calls.findIndex(node => node.getTagNameNode().getText() === 'Hero'), componentSourceHash(pageSource)]);
    return verifySingleUseDefinition({ root, filePath: heroPath, ...heroPosition, trace, revision: componentSourceHash(hero) });
  };
  const singleUse = verify(page);
  fs.mkdirSync('public', { recursive: true });
  fs.writeFileSync('public/illustration.svg', '<svg xmlns="http://www.w3.org/2000/svg"/>');
  fs.writeFileSync('tsconfig.json', '{"compilerOptions":{"paths":{"@/*":["./*"]}}}');
  const assetPage = 'import illustration from "@/public/illustration.svg"; ' + page;
  fs.writeFileSync('app/page.tsx', assetPage);
  assert.deepEqual(verify(assetPage), singleUse, 'An existing static image alias does not affect component ownership');
  fs.unlinkSync('public/illustration.svg');
  assert.throws(() => verify(assetPage), /internal alias has no source target/i, 'A missing asset alias still fails closed');
  const outsideAsset = assetPage.replace('@/public/illustration.svg', '@/../illustration.svg');
  fs.writeFileSync('app/page.tsx', outsideAsset);
  assert.throws(() => verify(outsideAsset), /resolves outside this project/i);
  fs.unlinkSync('tsconfig.json');
  fs.writeFileSync('app/page.tsx', page);
  const textEdit = updateStaticJsxText({ filePath: path.resolve(heroPath), ...heroPosition, sourceText: hero, value: 'New first line', dryRun: true });
  assert.ok(textEdit.success);
  assert.equal(textEdit.updatedSource, hero.replace('First line', '{"New first line"}'));
  const directDraft = createPendingSourceEdit({ filePath: path.resolve(heroPath), before: hero, after: textEdit.updatedSource!,
    componentDependencies: [singleUse], draft: true, summary: 'Update headline', oldValue: 'First line', newValue: 'New first line', previewType: 'reorder' });
  assert.ok(directDraft.changed);
  const shared = page.replace('<Hero/>', '<Hero/><Hero/>');
  fs.writeFileSync('app/page.tsx', shared);
  assert.throws(() => verify(shared), /more than one/);
  assert.equal((await applyPendingSourceEdit(directDraft.id!)).success, false);
  assert.equal(fs.readFileSync(heroPath, 'utf8'), hero);
  fs.writeFileSync('app/page.tsx', page);
  assert.equal((await applyPendingSourceEdit(directDraft.id!)).success, true);
  assert.equal(fs.readFileSync(heroPath, 'utf8'), textEdit.updatedSource);
  assert.equal(undoReviewedSourceEdit(directDraft.id!).success, true);
  assert.equal(fs.readFileSync(heroPath, 'utf8'), hero);
  console.log('PASS cross-file ownership: named/default aliases, caller-only previews and source writes, refreshed metadata, replay, exact Undo, definition/race protection, shared/computed/spread/loop/barrel refusal');

  const wrapperPath = 'components/Landing.tsx';
  const wrapper = 'import Hero from "./Hero"; export default function Landing(){return <section><Hero/></section>}';
  const nestedPage = 'import Landing from "../components/Landing"; export default function Page(){return <main><Landing/></main>}';
  fs.writeFileSync(wrapperPath, wrapper);
  fs.writeFileSync('app/page.tsx', nestedPage);
  const nextTrace = [[wrapperPath, wrapper, 'Hero'], ['app/page.tsx', nestedPage, 'Landing']].map(([rel, source, tag]) => {
    const nodes = openings(ast.createSourceFile('/nested-' + path.basename(rel), source));
    return JSON.stringify([rel, nodes.findIndex(node => node.getTagNameNode().getText() === tag), componentSourceHash(source)]);
  }).join('\n');
  const nestedTarget = { root, filePath: heroPath, ...heroPosition, trace: nextTrace, revision: componentSourceHash(hero) };
  const nestedGuard = verifySingleUseDefinition(nestedTarget);
  assert.equal(nestedGuard.singleUse?.page, 'app/page.tsx');
  validateComponentDependencies([nestedGuard]);
  fs.writeFileSync(wrapperPath, wrapper.replace('<section>', '<section className="p-2">'));
  validateComponentDependencies([nestedGuard]);
  assert.throws(() => verifySingleUseDefinition(nestedTarget), /caller has changed/);
  fs.writeFileSync(wrapperPath, wrapper.replace('<Hero/>', '<Hero/><Hero/>'));
  assert.throws(() => validateComponentDependencies([nestedGuard]), /more than one/);
  fs.writeFileSync(wrapperPath, wrapper.replace('<Hero/>', '{items.map(() => <Hero/>)}'));
  assert.throws(() => validateComponentDependencies([nestedGuard]), /shared or repeated/);
  fs.unlinkSync(wrapperPath);
  fs.writeFileSync('app/page.tsx', page);
  console.log('PASS editing a unique nested Next.js component checks every caller again at save time');

  const vite = path.join(root, 'vite-render-chain');
  fs.mkdirSync(path.join(vite, 'src'), { recursive: true });
  fs.writeFileSync(path.join(vite, 'package.json'), JSON.stringify({ dependencies: { vite: '7', react: '19', 'react-dom': '19', tailwindcss: '4' } }));
  for (const pkg of ['react', 'react-dom', 'react-router-dom']) {
    fs.mkdirSync(path.join(vite, 'node_modules', pkg), { recursive: true });
    fs.writeFileSync(path.join(vite, 'node_modules', pkg, 'package.json'), '{}');
  }
  const html = '<div id="root"></div><script type="module" src="/src/main.tsx"></script>';
  fs.writeFileSync(path.join(vite, 'index.html'), html);
  const nav = 'export function Nav(){return <nav><a className="p-2" href="/auth">Login</a><p className="p-1">Account</p><div className={document.title}/>{[1,2].map(i => <span key={i} className="p-2">{i}</span>)}</nav>}';
  fs.writeFileSync(path.join(vite, 'src/Nav.tsx'), nav);
  const callers = [
    ['src/Landing.tsx', 'import {Nav} from "./Nav"; export const Landing=()=> <main><Nav/></main>;', 'Nav'],
    ['src/App.tsx', 'import {Landing} from "./Landing"; import {BrowserRouter, Routes, Route} from "react-router-dom"; export default function App(){return <BrowserRouter><Routes><Route path="/" element={<Landing/>}/></Routes></BrowserRouter>}', 'Landing'],
    ['src/main.tsx', 'import App from "./App"; import {StrictMode} from "react"; import {createRoot} from "react-dom/client"; createRoot(document.getElementById("root")).render(<StrictMode><App/></StrictMode>);', 'App'],
  ];
  const viteTrace = callers.map(([rel, source, tag]) => {
    fs.writeFileSync(path.join(vite, rel), source);
    const nodes = openings(ast.createSourceFile('/v-' + path.basename(rel), source));
    return JSON.stringify([rel, nodes.findIndex(node => node.getTagNameNode().getText() === tag), componentSourceHash(source)]);
  }).join('\n');
  const navTarget = { root: vite, filePath: 'src/Nav.tsx', line: 1, column: nav.indexOf('<a') + 1, revision: componentSourceHash(nav), trace: viteTrace };
  const viteGuard = verifySingleUseDefinition(navTarget);
  assert.equal(viteGuard.singleUse?.page, 'src/main.tsx');
  validateComponentDependencies([viteGuard]);
  const { directLayoutTargets, ...inspectedGuard } = verifySingleUseDefinition({ ...navTarget, forInspection: true });
  assert.deepEqual(inspectedGuard, viteGuard);
  assert.deepEqual(directLayoutTargets, [
    { line: 1, column: navTarget.column, tagName: 'a' },
    { line: 1, column: nav.indexOf('<p ') + 1, tagName: 'p' },
  ], 'Reuse the ownership proof only for exact static class targets outside repeated JSX');
  const moduleLoader = path.join(vite, 'src/loader.ts');
  fs.writeFileSync(moduleLoader, 'export const load = (name: string) => name;');
  verifySingleUseDefinition(navTarget);
  fs.writeFileSync(moduleLoader, 'export const load = (name: string) => import(name);');
  assert.throws(() => verifySingleUseDefinition(navTarget), /dynamic module paths/);
  fs.unlinkSync(moduleLoader);
  const navFile = path.join(vite, navTarget.filePath);
  const label = updateStaticJsxText({ ...navTarget, filePath: navFile, sourceText: nav, value: 'Account Login', dryRun: true });
  assert.ok(label.success && label.updatedSource);
  const navDraft = createPendingSourceEdit({ filePath: navFile, before: nav, after: label.updatedSource,
    componentDependencies: [viteGuard], draft: true, summary: 'Edit navbar label', oldValue: 'Login', newValue: 'Account Login', previewType: 'textContent' });
  assert.ok(navDraft.changed);
  assert.throws(() => verifySingleUseDefinition({ ...navTarget, trace: viteTrace.split('\n').slice(0, -1).join('\n') }));
  fs.writeFileSync(path.join(vite, 'index.html'), html + '<script type="module" src="/src/other.tsx"></script>');
  assert.throws(() => validateComponentDependencies([viteGuard]), /verified Vite render chain/);
  assert.throws(() => verifySingleUseDefinition({ ...navTarget, forInspection: true }), /verified Vite render chain/);
  fs.writeFileSync(path.join(vite, 'index.html'), html);
  const secondCaller = path.join(vite, 'src/other.tsx');
  fs.writeFileSync(secondCaller, 'import {Landing} from "./Landing"; export const Other=()=> <Landing/>;');
  assert.throws(() => validateComponentDependencies([viteGuard]), /shared or changed caller/);
  assert.throws(() => verifySingleUseDefinition({ ...navTarget, forInspection: true }), /shared or changed caller/);
  assert.equal((await applyPendingSourceEdit(navDraft.id!)).success, false);
  assert.deepEqual(fs.readFileSync(navFile), Buffer.from(nav));
  fs.unlinkSync(secondCaller);
  assert.equal((await applyPendingSourceEdit(navDraft.id!)).success, true);
  assert.deepEqual(fs.readFileSync(navFile), Buffer.from(label.updatedSource));
  assert.equal(undoReviewedSourceEdit(navDraft.id!).success, true);
  assert.deepEqual(fs.readFileSync(navFile), Buffer.from(nav));
  console.log('PASS Vite ownership traces a static route to its mount, blocks Save for shared callers, and preserves exact Undo');
}finally{setPreWriteTestHook(null);process.chdir(previous)}
