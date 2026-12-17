'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs');
const Summary=require('../js/core/survey-summaries.v1');
const Planner=require('../scripts/plan-survey-summaries.cjs');
const {mount,photo,data}=require('./helpers/v4-local-photo.cjs');
const Labor=require('../js/core/labor-writes');
const uiSource=fs.readFileSync(require.resolve('./survey-draft-context.test.cjs'),'utf8');
const form=Function('require',uiSource.slice(0,uiSource.indexOf("test('la clave de IndexedDB"))+'\nreturn fixture;')(require);
const key='A@example.test';
function state(){
 return {index:Planner.plan({}).index,records:{},reads:[],writes:[],lose:false};
}
function host(s,old){
 const h=form(),w=h.window;
 mount(h.context);h.records.clear();
 if(old)for(const [k,v] of old.records)h.records.set(k,structuredClone(v));
 h.page.contains=()=>true;
 const controls=h.page.querySelectorAll;
 h.page.querySelectorAll=selector=>selector.startsWith('details')?[]:controls(selector);
 Object.assign(w,{SISVENTAS_SURVEY_SUMMARIES_READY:true,SVSurveySummaries:Summary});
 w.fbRef=(_,path)=>path||'';
 w.permisoModulo=m=>m==='relevamientos';
 const forbidden=()=>a.fail('No debe haber escritura alternativa');
 const get=w.fbGet=async path=>{
  s.reads.push(path);
  const id=path.split('/').at(-1);
  a.ok([Summary.DETAIL+'/'+id,Summary.INDEX+'/records/'+id].includes(path));
  const snapshot=structuredClone((path.startsWith(Summary.DETAIL+'/')?s.records:s.index.records)?.[id]??null);
  return {val:()=>snapshot};
 };
 async function update(base,patch){
  a.equal(base,'');
  const [detail,summary]=Object.keys(patch),record=structuredClone(patch[detail]);
  a.deepEqual(Object.keys(patch),[Summary.DETAIL+'/'+record.id,Summary.INDEX+'/records/'+record.id]);
  a.deepEqual(patch[summary],Summary.summary(record,record.id));
  s.writes.push(structuredClone(patch));
  s.records[record.id]=record;
  (s.index.records??={})[record.id]=structuredClone(patch[summary]);
  if(s.lose){s.lose=false;throw Error('Respuesta perdida tras aplicar ambos registros');}
 }
 w.SVLaborWrites=Labor.create(w);
 w.SVLaborWrites.install({sdk:{ref:w.fbRef,get,update,set:forbidden,push:forbidden,remove:forbidden,runTransaction:forbidden}});
 const button=(dataset={},attr)=>({dataset,closest(selector){return selector==='button'?this:h.page;},hasAttribute:name=>name===attr});
 h.click=(dataset,attr)=>h.emitUI('click',button(dataset,attr));
 h.input=(dataset,value)=>h.emitUI('input',{dataset,value,closest:()=>h.page});
 h.openDetail=async id=>{
  const body={innerHTML:''},node={open:true,isConnected:true,dataset:{surveyKey:id},matches:sel=>sel==='details[data-survey-key]',querySelector:()=>body};
  await h.emitUI('toggle',node);
  return {body,node};
 };
 return h;
}
async function collect(h){
 await h.hooks.open();
 await h.input({meta:'cliente'},'Cliente local');await h.input({meta:'direccion'},'Piso 1');
 await h.click({step:'1'});await h.click({service:'otro'});await h.click({step:'2'});
 const id='otro.necesidad';
 await h.input({valueField:id},'Revisar acceso');await h.input({note:id},'Nota de la visita');
 await h.emitUI('change',{dataset:{photo:id},files:[photo('visita.png')],closest:()=>h.page});
 await h.click({step:'3'});
 a.match(h.page.innerHTML,/Revisar acceso/);a.ok(h.page.innerHTML.includes(data));
 const draft=h.hooks.getDraft();
 a.equal(draft.items[id].photo.data,data);
 return draft.id;
}
function deliver(watch,value){
 watch.receive({val:()=>structuredClone(value)});
}
async function list(h,s,id){
 await h.click({},'data-list');
 a.equal(h.watches.length,1);a.equal(h.watches[0].ref,Summary.INDEX);
 deliver(h.watches[0],s.index);
 a.match(h.page.innerHTML,/Cliente local/);
 a.doesNotMatch(h.page.innerHTML,/Nota de la visita|data:image/);
 const d=await h.openDetail(id);
 a.equal(h.watches.length,2);a.equal(h.watches[1].ref,Summary.DETAIL+'/'+id);
 return d;
}
test('V4-41 · foto desde formulario, doble clic, pérdida del acuse, recuperar y reabrir',async()=>{
 const s=state(),first=host(s),id=await collect(first);
 s.lose=true;
 const saving=first.hooks.save();await first.hooks.save();await saving;
 a.equal(s.writes.length,1,first.notices.join());
 a.match(first.notices.join(),/borrador se conserva/);
 a.equal(first.records.get(key).items['otro.necesidad'].photo.data,data);
 a.equal(s.records[id].items.otro.necesidad.photo.data,data);
 a.doesNotMatch(JSON.stringify(s.index),/data:image|Nota de la visita/);
 const before=structuredClone(s.writes),next=host(s,first);
 await next.hooks.open();
 a.equal(next.hooks.getDraft().id,id);await next.hooks.save();
 a.equal(next.hooks.getDraft(),null,next.notices.join());a.equal(next.records.has(key),false);
 a.deepEqual(s.writes,before);a.equal(next.notices.filter(n=>n==='Relevamiento guardado').length,1);
 a.deepEqual(s.reads,[Summary.DETAIL+'/'+id,Summary.INDEX+'/records/'+id,Summary.DETAIL+'/'+id,Summary.INDEX+'/records/'+id]);
 const last=host(s,next),d=await list(last,s,id);
 deliver(last.watches[1],s.records[id]);
 a.ok(d.body.innerHTML.includes(data));a.match(d.body.innerHTML,/Nota de la visita/);
 d.node.open=false;await last.emitUI('toggle',d.node);
 a.equal(last.watches[1].stops,1);a.equal(d.body.innerHTML,'');
 deliver(last.watches[1],s.records[id]);a.equal(d.body.innerHTML,'');
 a.equal(s.writes.length,1);
});
for(const field of Summary.fields)test('V4-41 · no presentar evidencia si difiere '+field+' respecto del listado',async()=>{
 const s=state(),h=host(s),id=await collect(h);
 await h.hooks.save();a.equal(s.writes.length,1,h.notices.join());
 const d=await list(h,s,id);
 deliver(h.watches[1],s.records[id]);
 a.ok(d.body.innerHTML.includes(data));
 deliver(h.watches[1],{...s.records[id],[field]:'Otro'});
 a.doesNotMatch(d.body.innerHTML,/Nota de la visita|data:image/);
 a.match(d.body.innerHTML,/Reintentar/);
 a.equal(h.watches[1].stops,1);
 await h.emitUI('click',{dataset:{},closest(sel){return sel==='button'?this:sel.startsWith('details')?d.node:h.page;},hasAttribute:k=>k==='data-survey-retry'});
 a.equal(h.watches.length,3);deliver(h.watches[2],s.records[id]);
 a.ok(d.body.innerHTML.includes(data));a.equal(s.writes.length,1);
});
test('V4-41 · edición de foto posterior al acuse perdido conserva el borrador para revisar',async()=>{
 const s=state(),h=host(s),id=await collect(h);s.lose=true;
 await h.hooks.save();const next=host(s,h);
 await next.hooks.open();
 await next.emitUI('change',{dataset:{photo:'otro.necesidad'},files:[photo('posterior.png')],closest:()=>next.page});
 await next.hooks.save();
 a.equal(s.writes.length,1);a.match(next.notices.join(),/cambió/);
 a.equal(s.records[id].items.otro.necesidad.photo.nombre,'visita.png');
 a.equal(next.records.get(key).items['otro.necesidad'].photo.nombre,'posterior.png');
});
test('V4-41 · volver a la pestaña retoma sólo el detalle abierto tras cotejar la lista',async()=>{
 const s=state(),h=host(s),id=await collect(h);
 await h.hooks.save();const {node,body}=await list(h,s,id);
 deliver(h.watches[1],s.records[id]);a.ok(body.innerHTML.includes(data));
 const controls=h.page.querySelectorAll;
 h.page.querySelectorAll=sel=>sel==='details[open]'?[node]:controls(sel);
 const listHTML=h.page.innerHTML;
 h.document.hidden=true;await h.emit('visibilitychange');
 a.deepEqual(h.watches.map(w=>w.stops),[1,1]);
 h.document.hidden=false;await h.emit('visibilitychange');
 a.equal(h.watches.length,3);a.equal(h.watches[2].ref,Summary.INDEX);
 deliver(h.watches[2],s.index);deliver(h.watches[2],s.index);
 a.equal(h.watches.length,4);a.equal(h.watches[3].ref,Summary.DETAIL+'/'+id);
 a.equal(h.page.innerHTML,listHTML);a.doesNotMatch(body.innerHTML,/data:image/);
 deliver(h.watches[1],s.records[id]);a.doesNotMatch(body.innerHTML,/data:image/);
 deliver(h.watches[3],s.records[id]);a.ok(body.innerHTML.includes(data));
 a.equal(s.writes.length,1);
});
test('V4-41 · histórico sin id ni fecha conserva la clave de la fuente sin reescritura',async()=>{
 const s=state(),h=host(s),id='visita-legacy';
 const record={cliente:'Cliente local',services:['otro'],items:{otro:{necesidad:{value:'Acceso',note:'Visita anterior',photo:{data}}}}};
 s.index=Planner.plan({[id]:record}).index;
 const {body}=await list(h,s,id);
 deliver(h.watches[1],record);
 a.ok(body.innerHTML.includes(data));a.match(body.innerHTML,/Visita anterior/);
 a.match(body.innerHTML,/visita-legacy/);a.equal(s.writes.length,0);
});
test('V4-41 · no se suscribe a una clave fuera del resumen validado',async()=>{
 const s=state(),h=host(s);
 await h.click({},'data-list');deliver(h.watches[0],s.index);
 const {body}=await h.openDetail('otra-visita');
 a.equal(h.watches.length,1);a.equal(body.innerHTML,'');a.equal(s.writes.length,0);
});
