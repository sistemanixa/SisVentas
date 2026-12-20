'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {source}=require('./helpers/active-app').readActiveApp();
const {load}=require('./helpers/app-functions.cjs');
const {createDocument}=require('./helpers/exterior-tabs-dom.cjs');
const text=fs.readFileSync(require.resolve('./v4-budget-levels.test.cjs'),'utf8');
const fixture=Function('a','vm','fs','source','load','createDocument',text.slice(text.indexOf('function fixture()'),text.indexOf("test('botón interno"))+';return fixture')(a,vm,fs,source,load,createDocument);
const runtime=require('../js/core/dashboard-budget-notice-detail-proposal');
const hostSource=fs.readFileSync(require.resolve('./dashboard-budget-notice-detail-runtime.test.cjs'),'utf8');
const hostFixture=Function('Runtime',hostSource.slice(hostSource.indexOf('function fixture()'),hostSource.indexOf("test('functional helper"))+';return fixture')(runtime);
function layout(f){
 const {doc,c,page,detail}=f;
 let fire,stopped=false;
 c.ResizeObserver=class{constructor(fn){fire=fn}observe(){}disconnect(){stopped=true}};
 const root=doc.scrollingElement=doc.body;
 Object.assign(root,{scrollTop:0,scrollLeft:0,scrollHeight:1889,clientHeight:900});
 for(const n of [page,detail])n.style.overflowY='visible';
 return {root,fire:()=>fire(),stopped:()=>stopped};
}
for(const route of ['detalle','notificaciones'])for(const mode of ['resize','scroll','focus','wheel','session','dataEpoch','selection','route']){
 test(route+' · ancla al cambiar altura · '+mode,async()=>{
  const f=fixture(),{doc,c}=f,box=layout(f),{root}=box;
  let target,original,shift=0,change,notice;
  if(route==='detalle'){
   original=221;
   const show=c.verPpto;
   c.verPpto=key=>{
    show(key);target=f.edit();
    target.getBoundingClientRect=()=>({top:902-root.scrollTop});
   };
   c.volverListaPpto();
   change=()=>{c.pptoActualId='other'};
  }else{
   const h=notice=hostFixture();
   h.root.SVBudgetLevels=c.SVBudgetLevels;
   target=doc.createElement('select');target.id='notif-filtro';root.appendChild(target);
   h.nodes.set(target.id,target);h.root.document.activeElement=target;
   original=475.72;
   target.getBoundingClientRect=()=>({top:original+681+shift-root.scrollTop});
   root.scrollTop=681;target.focus();
   a.ok(await h.host.open('key'));
   root.scrollTop=0;doc.activeElement=doc.body;
   a.ok(h.host.back());
   change=()=>h.setRoute('dashboard');
  }
  a.equal(doc.activeElement,target);a.equal(root.scrollTop,681);
  box.fire();
  if(mode==='scroll'){root.scrollTop=620;doc.dispatchEvent({type:'scroll'})}
  if(mode==='focus')f.search.focus();
  if(mode==='wheel')doc.dispatchEvent({type:'wheel'});
  if(mode==='session')c.fbDB={};
  if(mode==='session'&&notice)notice.ctx.db={};
  if(mode==='selection')change();
  if(mode==='dataEpoch')c._svDataEpoch=9;
  if(mode==='route')doc.dispatchEvent({type:'sisventas:page-changed'});
  root.scrollHeight=1581;root.scrollTop-=308;
  if(route==='notificaciones')shift=-234;
  doc.dispatchEvent({type:'scroll'});
  const before=root.scrollTop;
  box.fire();
  if(mode==='resize')a.ok(Math.abs(target.getBoundingClientRect().top-original)<1);
  else a.equal(root.scrollTop,before);
  a.equal(doc.activeElement,mode==='focus'?f.search:target);
  a.equal(box.stopped(),true);
  root.scrollTop=23;box.fire();a.equal(root.scrollTop,23);
 });
}
test('La apertura diferida conserva la altura de la acción original',()=>{
 const f=fixture(),{c}=f;
 c.volverListaPpto();
 const button=f.edit();
 let y=527.8,enter;
 button.getBoundingClientRect=()=>({top:y});
 button._svEdicionVigente=()=>true;
 c.SV_BUDGET_NOTICES_LOCAL=true;
 c._svBudgetNoticeDetailHost={needsFormData:()=>!enter,enterForm:(_,fn)=>{enter=fn},ownsPointView:()=>false,resolve:()=>f.records[1]};
 c.abrirEditorPpto('key11',button);
 y=835.125;
 enter();
 const {root}=layout(f),show=c.verPpto;
 c.verPpto=key=>{show(key);f.edit().getBoundingClientRect=()=>({top:1516.125-root.scrollTop})};
 c.volverListaPpto();
 a.ok(Math.abs(f.edit().getBoundingClientRect().top-527.8)<1);
});
for(const newer of [false,true])test('Misma ficha repintada al cargar · aviso posterior '+newer,()=>{
 const f=fixture(),{c,doc}=f;
 c.volverListaPpto();
 const button=f.edit(),notice=doc.createElement('div');
 notice.id='notif';doc.body.appendChild(notice);
 let y=527.27,enter,removed=0;
 button.getBoundingClientRect=()=>({top:y});
 button._svEdicionVigente=()=>true;
 c.notify=()=>{const hide=()=>{if(notice._svHideNotice===hide)removed++};notice._svHideNotice=hide};
 c.SV_BUDGET_NOTICES_LOCAL=true;
 c._svBudgetNoticeDetailHost={needsFormData:()=>!enter,enterForm:(_,fn)=>{enter=fn},ownsPointView:()=>false,resolve:()=>f.records[1]};
 c.abrirEditorPpto('key11',button);
 const show=c.verPpto;
 c.verPpto=key=>c.SVBudgetLevels.showDetail(key);
 f.detail.style.display='block';
 load(c,['_pptoDatosActualizados']);
 c._pptoDatosActualizados(true);
 y=835.125;
 enter();
 if(newer)notice._svHideNotice=()=>a.fail('aviso ajeno');
 const {root}=layout(f);
 c.verPpto=key=>{show(key);f.edit().getBoundingClientRect=()=>({top:1208.125-root.scrollTop})};
 c.volverListaPpto();
 a.ok(Math.abs(f.edit().getBoundingClientRect().top-527.27)<1);
 a.equal(removed,newer?0:1);
});
for(const event of ['salir','role-changed','session-ended','permissions-changed','database-changed','session-changed']){
 for(const newer of [false,true])test('Aviso de edición · '+event+' · posterior '+newer,()=>{
  const f=fixture(),{c,doc}=f;
  c.volverListaPpto();
  const n=doc.createElement('div');
  n.id='notif';doc.body.appendChild(n);
  n.replaceChildren=(...nodes)=>{n.textContent=nodes.at(-1)?.textContent||''};
  doc.createTextNode=s=>Object.assign(doc.createElement('span'),{textContent:s});
  c.notifT=null;c.clearTimeout=()=>{};c.setTimeout=()=>1;
  load(c,['notify']);
  a.equal(c.abrirEditorPpto('key11'),true);
  a.match(n.textContent,/Editando presupuesto P-QA-11/);
  if(newer)c.notify('Mensaje posterior');
  if(event==='salir')c.volverListaPpto();
  else doc.dispatchEvent({type:'sisventas:'+event});
  a.equal(n.classList.contains('show'),newer);
  a.equal(n.textContent,newer?' Mensaje posterior':'');
 });
}
