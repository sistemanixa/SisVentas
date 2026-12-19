'use strict';
// Exclusivo para laboratorio de dos OT ficticias. No instala transporte ni modifica reglas.
const a=require('node:assert/strict');
const {fixture,input}=require('./client-address-data.cjs');
const {open}=require('./client-address-exclusive-trial.cjs');
const Time=require('./client-address-server-time.cjs');
const {build}=require('../../js/core/permission-index');
const {createLaborRtdbStore}=require('../../cotizador/labor-rtdb-store');
const {issue:split,leaves}=require('../../scripts/v4-coverage/client-address-demo/issue.cjs');
const {classify}=require('../../scripts/v4-coverage/client-address-demo/discriminator.cjs');
async function frame({profile='control'}={}){
 const f=await fixture(),events=[];
 a.ok(['control','demo'].includes(profile));
 const acciones=structuredClone(f.image.sv_permisos.admin.acciones);
 // Dos semillas independientes. No actualizar un rol ya cargado.
 const demo={clientes:{editar:true},ot:{editar:true,editarDatosAdministrativos:true},
  ventas:{crear:true},presupuestos:{editar:true}};
 f.image.sv_permisos=profile==='demo'?{admin:{indiceRevision:1,indiceVersion:2,
  indiceModulos:{venta:true,presupuesto:true,clientes:true,ordentrabajo:true},acciones:demo}}:build({admin:{acciones}});
 const raw=f.image.sisventas;
 const financial=await require('../../cotizador/sale-financial-dependencies-model').prepare({
  ventas:raw.ventas,gastos:raw.gastos,ctaemp:raw.ctaemp,comisiones_generacion:raw.comisiones_generacion||{},
  sv_commission_generation:f.image.sv_commission_generation||{}},{generation:'address-demo'});
 require('./labor-ui-flow.cjs').apply(f.image,financial.patch);
 const store=createLaborRtdbStore({databaseURL:'http://127.0.0.1/?ns=demo-local',accessToken:async()=>'fictional',
  fetchImpl:async(url,init)=>{
   const target=new URL(url);a.equal(target.hostname,'127.0.0.1');
   if(init.method==='GET')return Response.json(target.pathname.slice(1,-5).split('/').reduce((x,k)=>x?.[decodeURIComponent(k)],f.image)??null);
   a.ok(['PUT','PATCH','DELETE'].includes(init.method));
   events.push({method:init.method,body:init.body?JSON.parse(init.body):null,identity:JSON.parse(target.searchParams.get('auth_variable_override'))});
   return new Response(null,{status:200});
  }});
 const api=open({kind:'v4-fictional',store:f.store,session:()=>f.session,capture:(action,args)=>store[action](...args)});
 const ticket=api.prepare(input);
 await api.confirm(ticket);
 await store.abort(events[0].body);
 return {before:f.image,after:f.store.image,events,ticket,review:f.store.reviews.get(ticket.id)};
}
function issue(f,locked){
 const {id,scope}=f.ticket,profile=locked.sv_chat_roles.u,admin=locked.sv_permisos.admin;
 a.equal(profile.activo,true);a.equal(profile.rol,'admin');
 a.equal(admin.indiceRevision,f.review.actor.revision);
 for(const k of ['venta','presupuesto','clientes','ordentrabajo'])a.equal(admin.indiceModulos[k],true);
 for(const x of [admin.acciones.clientes.editar,admin.acciones.ot.editar,admin.acciones.ot.editarDatosAdministrativos])a.equal(x,true);
 a.equal(classify(f),'address-only');
 const original=split(f,locked);
 a.equal(original.identity.token.svSaleFinancialWriterVersion,1);
 a.deepEqual(f.before.sv_sale_financial_dependencies,f.after.sv_sale_financial_dependencies);
 const body=Time.prepare(original.body,f.ticket);
 const record=body['sv_client_address_trial/'+id],receipt=body['sv_labor_receipts/'+id];
 const token={...original.identity.token,svAddressDemo:2,svAddressRecordHash:receipt.result.recordHash,
  svAddressO:record.events.o,svAddressOther:record.events.other};
 for(const k of scope.orders){
  const p='sisventas/ordenes_trabajo/'+k+'/';
  a.equal(body[p+'_svListOperation'],id);a.equal(body[p+'_svOTFieldsOperation'],id);
  a.ok(!Object.keys(body).some(path=>path.startsWith(p+'stock')));
 }
 return {body,identity:{uid:original.identity.uid,token}};
}
function verify(f,image,anchor){
 const {id,scope}=f.ticket,record=image.sv_client_address_trial[id],receipt=image.sv_labor_receipts[id];
 a.equal(receipt.digest,f.ticket.hash);a.equal(receipt.actorUid,f.review.actor.uid);
 a.equal(receipt.fence,f.events[0].body.fence);a.equal(receipt.result.id,id);
 a.equal(record.id,id);a.equal(record.uid,receipt.actorUid);a.equal(record.source,f.review.source);
 a.deepEqual(record.scope,scope);
 Time.recover({review:f.review,record,receipt,image,anchor});
 const expected=structuredClone(f.after);
 expected.sv_client_address_trial[id]=record;
 expected.sv_labor_receipts[id]=receipt;
 for(const k of scope.orders)expected.sv_ot_fields_audit[k][id].at=receipt.confirmedAt;
 a.deepEqual(leaves(image),leaves(expected));
 return {id,confirmedAt:receipt.confirmedAt};
}
module.exports={frame,issue,verify,leaves};
