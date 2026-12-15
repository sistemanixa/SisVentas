'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),{createDocument,Element}=require('./exterior-tabs-dom.cjs');
const {start}=require(process.env.SV_CC_DEV_MODULE||'../../scripts/dev-client-accounts.cjs');
if(!Element.prototype.replaceChildren)Element.prototype.replaceChildren=function(...children){this.textContent='';for(const child of children)this.appendChild(child);};
if(!Object.getOwnPropertyDescriptor(Element.prototype,'lastChild'))Object.defineProperty(Element.prototype,'lastChild',{get(){return this.children.at(-1)||null;},configurable:true});
async function open(options={}){
 const local=await start(options),document=createDocument(),requests=[],errors=[],pending=new Set();let context,closed=false;
 const transport=async(input,init)=>{const url=new URL(input,local.url);assert.equal(url.origin,local.url,'isolated loopback only');requests.push({path:url.pathname,method:init?.method||'GET'});const p=fetch(url,init);pending.add(p);try{return await p;}finally{pending.delete(p);}};
 async function close(){if(closed)return;closed=true;context?.SVClientAccountHost?.reset();for(const handle of timers)clearTimeout(handle);timers.clear();for(const frame of frames)clearImmediate(frame);frames.clear();await Promise.allSettled([...pending]);local.server.closeAllConnections();await new Promise(resolve=>local.server.close(resolve));}
 const timers=new Set(),frames=new Set();
 try{
  const html=await(await transport('/')).text(),scripts=[...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)].map(match=>({src:/\bsrc="([^"]+)"/.exec(match[1])?.[1],text:match[2]}));
  const helper=scripts.findIndex(s=>s.src==='/js/core/purchase-projection-availability.v1.js'),host=scripts.findIndex(s=>s.src==='/js/modules/client-account-host.v1.js');assert(helper>=0&&helper<host,'real review must load Availability before the account host');
  document.body.innerHTML=html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g,'');document.readyState='complete';
  context={document,location:new URL(local.url),URL,URLSearchParams,console,TextEncoder,Uint8Array,Intl,Date,structuredClone,AbortController,AbortSignal,CustomEvent,Event,Response,Promise,queueMicrotask,fetch:transport,navigator:{onLine:true},setTimeout(fn,ms,...args){if(closed)return 0;const timer=setTimeout(()=>{timers.delete(timer);fn(...args);},ms);timers.add(timer);return timer;},clearTimeout(handle){timers.delete(handle);clearTimeout(handle);},requestAnimationFrame:fn=>{if(closed)return 0;const frame=setImmediate(()=>{frames.delete(frame);if(!closed)fn();});frames.add(frame);return frame;},cancelAnimationFrame:frame=>{frames.delete(frame);clearImmediate(frame);},addEventListener(){},removeEventListener(){},dispatchEvent(){}};context.window=context;vm.createContext(context);
  for(const script of scripts){const code=script.src?await(await transport(script.src)).text():script.text;vm.runInContext(code,context,{filename:script.src||'review-inline.js'});}
  function rows(){return document.getElementById('cc-tbody');}
  async function waitFor(check){if(check())return;await new Promise((resolve,reject)=>{const deadline=setTimeout(()=>reject(Error('Expected real account DOM transition: '+document.getElementById('cc-contador')?.textContent)),3000);const body=rows(),append=body.appendChild.bind(body),replace=body.replaceChildren.bind(body),counter=document.getElementById('cc-contador'),prototype=Object.getOwnPropertyDescriptor(Element.prototype,'textContent');const done=()=>{if(!check())return;clearTimeout(deadline);body.appendChild=append;body.replaceChildren=replace;delete counter.textContent;resolve();};body.appendChild=child=>{const result=append(child);done();return result;};body.replaceChildren=(...children)=>{const result=replace(...children);done();return result;};Object.defineProperty(counter,'textContent',{get(){return prototype.get.call(this);},set(value){prototype.set.call(this,value);done();},configurable:true});done();});}
  if(options.rollout!==false)await waitFor(()=>rows().children.length===50);
  return{local,root:context,document,requests,errors,rows,waitFor,close};
 }catch(error){await close();throw error;}
}
module.exports={open};
