'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{createRequire}=require('node:module');
async function fixture(){
 const file=require.resolve('./client-history-host.test.cjs'),s=fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n'),end=s.indexOf("\ntest('rollout apagado");assert(end>0);
 const f=vm.runInNewContext(s.slice(0,end)+';fixture();',{require:createRequire(file),structuredClone,Event,EventTarget,console});
 await f.host.open('c');const doc=f.root.document,page=doc.getElementById('page-historialcliente');doc.body=doc.createElement('body');doc.body.appendChild(page);
 for(const node of f.elements.values())if(node!==page&&!node.parentElement)page.appendChild(node);page.appendChild(f.controls);
 const control=f.controls.children.find(n=>n.attrs['data-sv-history-controls']==='ventas').children[2];
 const ancestors=node=>{const out=[];for(let n=node;n;n=n.parentElement){out.push(n);if(n.parentElement&&!n.parentElement.children.includes(n))break;}return out;};
 for(const node of new Set([...f.elements.values(),f.controls,...f.controls.children,control,page,doc.body])){
  node.contains=target=>ancestors(target).includes(node);
  Object.defineProperty(node,'isConnected',{get:()=>ancestors(node).includes(doc.body)});
  let inert=false;Object.defineProperty(node,'inert',{get:()=>inert,set:value=>{inert=!!value;if(inert&&node.contains(doc.activeElement))doc.activeElement=doc.body;}});
 }
 f.controls.scrollTop=50;const focuses=[];control.focus=options=>{focuses.push(options);doc.activeElement=control;if(!options?.preventScroll)f.controls.scrollTop=0;};doc.activeElement=control;
 const original=f.root.fbOnValue;let blocked=false;f.root.fbOnValue=(ref,next,error)=>original(ref,snapshot=>queueMicrotask(()=>next({val:()=>({...snapshot.val(),...(blocked?{ready:false}:{})})})),error);
 async function settle(){for(let i=0;i<30;i++)await new Promise(setImmediate);}
 async function returnVisible(){doc.hidden=true;await f.listeners.visibilitychange();doc.hidden=false;await f.listeners.visibilitychange();}
 return{...f,doc,page,control,focuses,settle,returnVisible,block:()=>{blocked=true;}};
}
test('unchanged authorized Historial restores exact control focus after inert checking without scrolling',async t=>{
 const f=await fixture();t.after(()=>f.host.dispose());const rows=f.doc.getElementById('hc-ventas-body').children.slice(),holder=f.controls.children[0];
 await f.returnVisible();await f.settle();assert.equal(f.doc.activeElement,f.control);assert.equal(f.controls.scrollTop,50);assert.equal(f.focuses.length,1);assert.equal(f.focuses[0].preventScroll,true);assert.equal(f.controls.children[0],holder);assert.deepEqual(f.doc.getElementById('hc-ventas-body').children,rows);
});
test('pending projection withdraws previous focus and cannot restore a retained control',async t=>{
 const f=await fixture();t.after(()=>f.host.dispose());f.block();await f.returnVisible();await f.settle();assert.notEqual(f.doc.activeElement,f.control);assert.equal(f.focuses.length,0);assert.match(f.doc.getElementById('hc-ventas-body').textContent,/Actualizando/);
});
test('a newly focused outside input during fresh history query keeps focus',async t=>{
 const f=await fixture();t.after(()=>f.host.dispose());const release=f.hold();t.after(release);const outside=f.doc.createElement('input');f.doc.body.appendChild(outside);
 await f.returnVisible();await f.settle();f.doc.activeElement=outside;release();await f.settle();assert.equal(f.doc.activeElement,outside);assert.equal(f.focuses.length,0);
});
test('actor change while fresh query is pending never restores old history focus',async t=>{
 const f=await fixture();t.after(()=>f.host.dispose());const release=f.hold();t.after(release);await f.returnVisible();await f.settle();f.root.currentUserUid='foreign';f.root.fbAuth.currentUser={uid:'foreign'};release();await f.settle();assert.notEqual(f.doc.activeElement,f.control);assert.equal(f.focuses.length,0);
});
