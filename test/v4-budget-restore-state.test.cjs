'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const ui=require('../js/core/sale-budget-transition.v1'),server=require('../cotizador/commercial-models/sale-budget-transition.v1');
const root={document:{addEventListener(){}},SVCommercialOwnership:{author:()=> 'Autor'}};
vm.runInNewContext(fs.readFileSync('js/modules/commercial-document-controls.js','utf8'),{window:root,document:root.document});
function sample(estado){
 const budget={id:'PP-1',estado,total:121,items:[{qty:1,punit:100}]};
 if(['visto','aceptado'].includes(estado))Object.assign(budget,{vistoPor:'original',vistoEn:'original'});
 if(estado==='aceptado')Object.assign(budget,{aceptadoPor:'original',aceptadoEn:'original'});
 const {venta,event}=structuredClone(root.SVCommercialDocument.conversion(budget,{id:'V-1',presupuestoFbKey:'p'},{nombre:'U',uid:'u'},100));
 const original={vistoEn:'auto',vistoPor:'U',aceptadoEn:'auto',aceptadoPor:'U',...budget,estado:'convertido',ventaFbKey:'s',ventaId:'V-1',audit:[{usuario:'U',fecha:'auto'},structuredClone(event)]};
 return {budget,original,venta};
}
for(const estado of ['aprobado_int','enviado','visto','aceptado'])test('recupera '+estado+' sin fabricar contacto del cliente',()=>{
 const {budget,original,venta}=sample(estado),before=structuredClone({original,venta});
 const out=ui.reopenOriginal(venta,original,'s','u',200);
 a.deepEqual(out,server.reopenOriginal(venta,original,'s','u',200));a.equal(out.estado,estado);
 for(const k of ['vistoEn','vistoPor','aceptadoEn','aceptadoPor','items','total'])a.deepEqual(out[k],budget[k]);
 a.deepEqual(out.audit.slice(0,-1),original.audit);a.deepEqual({original,venta},before);
});
for(const change of [f=>f.original.audit[1].estadoPresupuestoAnterior='aceptado',f=>f.venta.audit[0].ventaId='V-2',f=>f.original.aceptadoPor='Cambio'])test('no restaura ante evidencia contradictoria '+change,()=>{
 const f=sample('aprobado_int');change(f);a.throws(()=>server.reopenOriginal(f.venta,f.original,'s','u',200));
});
test('mapa con claves mixtas y contacto separado de la conversión',()=>{
 const {venta,original}=sample('visto'),[contact,event]=original.audit;
 contact.accion='Cliente considerado visto y aceptado al convertir a venta';
 original.audit={0:event,42:{accion:'Nota'},contact};
 for(const model of [ui,server]){
  const next=model.reopenOriginal(venta,original,'s','u',200);
  a.equal(next.estado,'visto');a.equal(next.vistoPor,'original');a.equal(next.aceptadoPor,undefined);
  a.deepEqual(next.audit[0],event);a.equal(next.audit.retorno_200.ts,200);
  for(const extra of [{copy:contact},{extra:{...event,ts:101}}]){
   a.throws(()=>model.reopenOriginal(venta,{...original,audit:{...original.audit,...extra}},'s','u',200),/auditoría/);
  }
  a.throws(()=>model.reopenOriginal({...venta,convertidaPorUid:'otro'},original,'s','u',200),/auditoría/);
 }
});
test('contrato histórico sólo tras una reapertura acreditada entre las dos conversiones',()=>{
 const {venta,original}=sample('visto'),prior=original.audit[1];
 const current={...prior,ts:300,ventaId:'V-2'};
 delete current.camposConversion;delete current.estadoPresupuestoAnterior;
 const sale={...venta,id:'V-2',convertidaEn:300,audit:[current]};
 const returned={accion:'Reabierto desde venta V-1',ts:200};
 const p={...original,ventaId:'V-2',audit:{0:current,prior,returned}};
 for(const model of [ui,server]){
  a.equal(model.reopenOriginal(sale,p,'s','u',400).estado,'enviado');
  for(const audit of [{0:current,prior},{...p.audit,extra:{...returned,ts:210}},{...p.audit,returned:{...returned,ts:310}}])
   a.throws(()=>model.reopenOriginal(sale,{...p,audit},'s','u',400),/auditoría/);
 }
});
test('el contacto se identifica por ciclo aun si se repiten operador y fecha corta',()=>{
 const {venta,original}=sample('aprobado_int'),[contact,event]=original.audit;
 const action='Cliente considerado visto y aceptado al convertir a venta';
 const current={...contact,accion:action,conversionTs:event.ts,ventaId:event.ventaId};
 const previous={...current,conversionTs:50,ventaId:'V-previa'};
 const history={0:event,anterior:previous,hoy:current,prev:{...event,ts:50,ventaId:previous.ventaId}};
 for(const model of [ui,server]){
  const read=audit=>model.reopenOriginal(venta,{...original,audit},'s','u',200);
  a.equal(read(history).estado,'aprobado_int');
  for(const bad of [{...history,duplicado:current},{...history,hoy:{...current,conversionTs:99}},
   {...history,hoy:{...current,ventaId:'otro'}},{...history,hoy:{...current,usuario:'otro'}},
   {...history,hoy:{...current,accion:'Otra'}},{...history,hoy:{...current,ventaId:null}}])
   a.throws(()=>read(bad),/auditoría/);
 }
});
test('intención durable por base, usuario y ciclo sin duplicar al recargar',()=>{
 const storage=new Map();
 function tab(uid='u',db='https://fixture.invalid'){
  const w={document:{addEventListener(){}},currentUserUid:uid,fbAuth:{currentUser:{uid}}};
  require('./helpers/transition-identity.cjs')(w,storage);
  w.fbDB.app.options.databaseURL=db;
  vm.runInNewContext(fs.readFileSync('js/modules/commercial-document-controls.js','utf8'),{window:w});
  return w.SVCommercialDocument.transitionId;
 }
 const one=tab()('conversion','p'),back=tab()('retorno','p',one);
 a.equal(tab()('conversion','p'),one);a.equal(tab()('retorno','p',one),back);
 a.notEqual(one,back);a.notEqual(tab()('conversion','p',back),one);
 a.notEqual(tab('v')('conversion','p'),one);
 a.notEqual(tab('u','https://other.invalid')('retorno','p',one),back);
});
test('el ID une contacto, venta, presupuesto y retorno aunque se repita la fecha',()=>{
 const {randomUUID}=require('node:crypto'),id=randomUUID(),rid=randomUUID(),key='ppto_p';
 const {venta,event}=structuredClone(root.SVCommercialDocument.conversion({id:'P',estado:'aceptado',vistoEn:'a',vistoPor:'b',aceptadoEn:'c',aceptadoPor:'d'},{id:'V',presupuestoFbKey:'p'},{uid:'u',nombre:'Operador'},Date.now(),{conversionId:id,ventaFbKey:key}));
 const contact={accion:'Cliente considerado visto y aceptado al convertir a venta',conversionId:id,actorUid:'u',ventaFbKey:key,presupuestoFbKey:'p',ventaId:'V',presupuestoId:'P'};
 const p={id:'P',estado:'convertido',ventaId:'V',ventaFbKey:key,conversionId:id,audit:{0:event,prev:{...event,ventaId:'X',conversionId:randomUUID()},contact}};
 for(const m of [ui,server]){
  const run=(b,r=rid)=>m.reopenOriginal(venta,b,key,'u',Date.now(),r);
  const out=run(p);a.equal(out.estado,'aceptado');a.equal(out.retornoId,rid);a.equal(out.audit['retorno_'+rid].conversionId,id);
  a.throws(()=>run(p,id),/auditoría/);
  a.throws(()=>run({...p,conversionId:randomUUID()}),/auditoría/);
  for(const change of [{actorUid:'otro'},{presupuestoId:'P2'},{ventaFbKey:'ajena'},{conversionId:randomUUID()}]){
   a.throws(()=>run({...p,audit:{...p.audit,contact:{...contact,...change}}}),/auditoría/);
  }
  a.throws(()=>run({...p,audit:{...p.audit,duplicate:contact}}),/auditoría/);
 }
});
