'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {frame,issue,verify}=require('./helpers/client-address-wire-v2.cjs');
const lock=f=>({...f.before,sv_labor_guard:f.events[0].body});
for(const profile of ['control','demo'])test('lote de domicilio con índice financiero y sin transición · '+profile,async()=>{
 const f=await frame({profile}),id=f.ticket.id,old=structuredClone(f.before);
 const event=issue(f,lock(f)),{body,identity}=event;
 const actions=f.before.sv_permisos.admin.acciones;
 if(profile==='demo')a.deepEqual(f.before.sv_permisos.admin.indiceModulos,{venta:true,presupuesto:true,clientes:true,ordentrabajo:true});
 a.equal(actions.ventas?.crear,profile==='demo'?true:undefined);
 a.equal(actions.presupuestos?.editar,profile==='demo'?true:undefined);
 a.equal(identity.uid,f.events[1].identity.uid);
 for(const [k,v]of Object.entries(f.events[1].identity.token))a.deepEqual(identity.token[k],v);
 a.equal(identity.token.svSaleFinancialWriterVersion,1);
 a.equal(identity.token.svClientHistoryWriterVersion,1);
 a.equal(Object.keys(body).length,62);
 a.equal(Object.keys(body).some(p=>/stock|inventario|materiales|remitosEntrega/i.test(p)),false);
 a.deepEqual(old,f.before);
 const record=body['sv_client_address_trial/'+id],receipt=body['sv_labor_receipts/'+id];
 a.equal(record.proofVersion,2);
 const image=structuredClone(f.after),time=image.sv_labor_receipts[id].confirmedAt;
 image.sv_labor_receipts[id]={...receipt,confirmedAt:time};
 image.sv_client_address_trial[id]={...record,at:time};
 for(const k of f.ticket.scope.orders){
  const event=body['sv_ot_fields_audit/'+k+'/'+id];
  for(const value of [record.at,receipt.confirmedAt,event.at])a.deepEqual(value,{'.sv':'timestamp'});
  image.sv_ot_fields_audit[k][id]={...event,at:time};
 }
 const anchor=structuredClone(image.sv_labor_receipts[id]);
 a.equal(verify(f,image,anchor).id,id);
 a.throws(()=>verify(f,image,null));
 image.sisventas.ordenes_trabajo.o.stockFlowRevision=1;
 a.throws(()=>verify(f,image,anchor));
});
test('rechazo de deriva y cambios físicos antes de entregar al transporte',async()=>{
 const f=await frame({profile:'demo'});
 for(const change of [x=>x.sv_permisos.admin.indiceRevision++,x=>x.sv_chat_roles.u.rol='otro',
  x=>x.sv_permisos.admin.acciones.ot.editar=false,x=>x.sv_permisos.admin.acciones.ventas.crear=false,
  x=>x.sisventas.ordenes_trabajo.other.estado='cerrada']){
  const source=structuredClone(lock(f));change(source);a.throws(()=>issue(f,source));
 }
 for(const change of [x=>x.ordenes_trabajo.o.stockTransition={operationId:f.ticket.id},
  x=>x.inventario_operativo={p:{general:1}},x=>x.ordenes_trabajo.o.materiales[0].qty++]){
  const bad=structuredClone(f);change(bad.after.sisventas);a.throws(()=>issue(bad,lock(f)));
 }
});
