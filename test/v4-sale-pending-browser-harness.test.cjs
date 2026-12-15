'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),crypto=require('node:crypto');
const {start}=require('./helpers/v4-sale-pending-browser.fixture.cjs'),{createDocument}=require('./helpers/exterior-tabs-dom.cjs');
test('actual browser harness HTML and eight real UMD modules reach lost-ACK pending through loopback transport in VM',async()=>{
 const local=await start();
 try{
  const html=await(await fetch(local.url)).text(),document=createDocument();document.hidden=false;document.visibilityState='visible';
  for(const id of ['create','check','status']){const el=document.createElement(id==='status'?'output':'button');el.id=id;document.body.appendChild(el);}
  const events=new EventTarget(),storage=new Map(),root={console,URL,URLSearchParams,AbortSignal,AbortController,TextEncoder,Uint8Array,crypto:crypto.webcrypto,structuredClone,CustomEvent,Event,EventTarget,document,location:new URL(local.url+'/?base=A&uid=u'),navigator:{onLine:true},sessionStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},addEventListener:events.addEventListener.bind(events),removeEventListener:events.removeEventListener.bind(events),setTimeout,clearTimeout,queueMicrotask,fetch:(url,options)=>fetch(new URL(url,local.url),options)};
  root.window=root;vm.createContext(root);
  for(const script of html.matchAll(/<script(?: src="([^"]+)")?>([\s\S]*?)<\/script>/g)){const text=script[1]?await(await fetch(local.url+script[1])).text():script[2];vm.runInContext(text,root,{filename:script[1]||'actual-harness-inline'});}
  assert.equal(root.qaReady,true);document.getElementById('create').onclick();
  for(let i=0;i<100&&!root.qaError&&!root.SVLaborWriteRecovery.state();i++)await new Promise(r=>setTimeout(r,10));
  assert.equal(root.qaError,null);assert.equal(root.SVLaborWriteRecovery.state()?.status,'unknown');assert.equal(local.f.backend.commits.length,1);assert.equal(local.requests.filter(r=>r.path==='/laboral/escritura').length,1);assert.equal(storage.size,2);
  assert.equal(root.SVSaleWriter.hasPendingCreate(),true);
 }finally{await local.close();}
});
