'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {source}=require('./helpers/active-app').readActiveApp();
const {load}=require('./helpers/app-functions.cjs');
const {createDocument}=require('./helpers/exterior-tabs-dom.cjs');
const text=fs.readFileSync(require.resolve('./v4-budget-levels.test.cjs'),'utf8');
const fixture=Function('a','vm','fs','source','load','createDocument',text.slice(text.indexOf('function fixture()'),text.indexOf("test('botón interno"))+';return fixture')(a,vm,fs,source,load,createDocument);
for(const mode of ['outgoing','otherBack','outgoingEpoch','outgoingPointer','outgoingField','frame','ready','epoch','role','db','ref','revision','focus','detached','second','notification','pointerdown','keydown']){
 test('PP detalle oculto temporalmente · '+mode,()=>{
  const f=fixture(),{c,doc}=f,frames=[];
  c.requestAnimationFrame=fn=>frames.push(fn);
  const show=c.verPpto;
  let visible=false,live=true,focused=0,button;
  const back=doc.createElement('button'),other=doc.createElement('button');
  const retained=mode.startsWith('outgoing')||mode==='otherBack';
  back.setAttribute('onclick','volverListaPpto()');other.setAttribute('onclick','volverListaPpto()');
  f.form.appendChild(back);f.form.appendChild(other);
  const query=f.form.querySelector.bind(f.form);
  f.form.querySelector=s=>s==='button[onclick="volverListaPpto()"]'?back:query(s);
  if(retained)(mode==='outgoingField'?f.title:back).focus();
  c.verPpto=key=>{
   show(key);button=f.edit();if(!retained)doc.activeElement=doc.body;
   button.getClientRects=()=>visible?[{}]:[];
   button._svEdicionVigente=ref=>live&&ref===key;
   button.focus=opts=>{a.equal(opts.preventScroll,true);focused++;doc.activeElement=button};
  };
  const filter=doc.createElement('select');filter.id='notif-filtro';doc.body.appendChild(filter);
  if(mode==='notification'){
   c.SV_BUDGET_NOTICES_LOCAL=true;
   c._svBudgetNoticeDetailHost={resolve:()=>f.records[1],ownsPointView:()=>true,back:()=>{f.page.classList.remove('active');f.list.hidden=true;c.location.hash='#/notificaciones';filter.focus();return true}};
  }
  const watched=['pointerdown','focusin','keydown','sisventas:data-state-changed'];
  const counts=()=>watched.map(key=>doc.listeners.get(key)?.length||0);
  const initial=counts();
  c.volverListaPpto();
  if(mode==='pointerdown'||mode==='keydown')doc.dispatchEvent({type:mode});
  a.equal(focused,0);a.equal(c._pptoEditandoFbKey,null);
  if(mode==='second')c.volverListaPpto();
  if(mode==='otherBack')other.focus();
  if(mode==='outgoingPointer')doc.dispatchEvent({type:'pointerdown'});
  if(mode==='outgoingEpoch')c._svDataEpoch=5;
  if(mode==='epoch')c._svDataEpoch=3;
  if(mode==='role')c.currentRole='vendedor';
  if(mode==='db')c.fbDB={};
  if(mode==='ref')c.pptoActualId='other';
  if(mode==='revision')live=false;
  if(mode==='focus')f.search.focus();
  if(mode==='detached')button.remove();
  if(mode!=='ready')visible=true;
  for(const fn of frames.splice(0))fn();
  visible=true;doc.dispatchEvent({type:'sisventas:data-state-changed'});
  doc.dispatchEvent({type:'sisventas:data-state-changed'});
  a.equal(focused,Number(['frame','ready','notification','outgoing'].includes(mode)));
  if(focused){a.ok(doc.activeElement===button);a.deepEqual([f.page.scrollTop,f.detail.scrollTop],[60,219]);c.volverListaPpto()}
  if(mode==='focus')a.ok(doc.activeElement===f.search);
  if(mode==='notification'){a.equal(c.location.hash,'#/notificaciones');a.ok(doc.activeElement===filter)}
  else if(mode==='second'||focused)a.ok(doc.activeElement===f.row());
  a.deepEqual(counts(),initial);
 });
}
test('PP · el desplazamiento móvil corresponde al documento, no al panel con overflow visible',()=>{
 const {c,doc,edit,page,detail}=fixture();
 const show=c.verPpto;
 const root=doc.scrollingElement=doc.body;
 Object.assign(root,{scrollHeight:2200,clientHeight:900,scrollTop:301,scrollLeft:0});
 for(const n of [page,detail]){
   n.style.overflowY='visible';
   Object.defineProperty(n,'scrollTop',{get:()=>0,set:()=>{}});
 }
 c.verPpto=key=>{
   show(key);
   edit().getBoundingClientRect=()=>({top:1208-root.scrollTop});
 };
 c.volverListaPpto();
 a.equal(doc.activeElement,edit());
 a.equal(edit().getBoundingClientRect().top,221);
});
