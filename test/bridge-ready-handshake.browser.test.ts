import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {getSourceCanvasBridge} from '../lib/slightnudge/source-canvas-bridge';
const origin='http://127.0.0.1:46139',browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage();
 await page.route(origin+'/**',route=>route.fulfill({contentType:'text/html',body:new URL(route.request().url()).pathname==='/frame'?`<h1 data-source-file="page.tsx" data-source-line="1" data-source-column="1">Ready</h1><script>${getSourceCanvasBridge(true)}</script>`:`<script>window.messages=[];window.navigationCount=0;addEventListener('message',event=>{if(event.data?.type==='source-navigating')navigationCount++});addEventListener('message',function initialize(event){if(event.data?.type!=='bridge-ready')return;removeEventListener('message',initialize);addEventListener('message',event=>{if(event.data?.type==='bridge-ready')messages.push(event.data)})})</script><iframe src="/frame?__slightnudge_session=handshake&__slightnudge_parent=${origin}"></iframe>`}));
 await page.goto(origin);
 await page.waitForFunction(()=>(window as any).messages.length>0,undefined,{timeout:2000});
 const beforeMode = await page.evaluate(() => (window as Window & { messages?: unknown[] }).messages?.length || 0);
 await page.evaluate(() => document.querySelector('iframe')!.contentWindow!.postMessage({
   channel: 'slightnudge', session: 'handshake', type: 'source-edit', requestId: 'first-mode', operation: 'set-mode', edit: true,
 }, location.origin));
 await page.waitForFunction(count => ((window as Window & { messages?: unknown[] }).messages?.length || 0) > count, beforeMode, { timeout: 2000 });
 await page.evaluate(()=>{const frame=document.querySelector('iframe')!;frame.contentWindow!.postMessage({channel:'slightnudge',session:'handshake',type:'bridge-ack'},location.origin);});
 const count=await page.evaluate(()=>(window as any).messages.length);
 await page.waitForTimeout(700);
 assert.equal(await page.evaluate(()=>(window as any).messages.length),count,'Acknowledgment stops ready retries');
 const frame = page.frames()[1];
 await frame.evaluate(() => window.dispatchEvent(new Event('beforeunload')));
 await frame.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })));
 await page.waitForFunction(() => (window as any).navigationCount > 0);
 assert.equal(await page.evaluate(() => (window as any).navigationCount), 1, 'Only a completed navigation disconnects the preview');
 await frame.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
 await page.waitForFunction(previous => (window as any).messages.length > previous, count);
 assert.equal(await page.frameLocator('iframe').locator('h1').textContent(),'Ready');
 console.log('PASS bridge handshake retries until acknowledgment, survives canceled unload, and reconnects after history restoration');
}finally{await browser.close();}
