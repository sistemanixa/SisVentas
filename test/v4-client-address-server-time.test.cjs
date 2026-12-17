'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const frame=require('../scripts/v4-coverage/client-address-demo/frame.cjs');
const {fixture,input}=require('./helpers/client-address-data.cjs');
const {prepare}=require('./helpers/client-address-server-time.cjs');
const clone=structuredClone;
async function sample(){
 const f=await fixture(),api=f.start(),ticket=api.prepare(input),id=ticket.id;
 await api.confirm(ticket);
 const image=f.store.image,r='sv_client_address_trial/'+id,p='sv_labor_receipts/'+id;
 const events=ticket.scope.orders.map(k=>'sv_ot_fields_audit/'+k+'/'+id);
 const original={sv_labor_guard:null};
 for(const path of [r,p,...events])original[path]=path.split('/').reduce((obj,k)=>obj[k],image);
 const wire=prepare(original,ticket);
 // Usamos una fecha ya registrada en la prueba local. No emulamos el reloj de Firebase.
 const confirmedAt=original[p].confirmedAt;
 for(const path of [r,p,...events]){
  const parts=path.split('/'),key=parts.pop(),parent=parts.reduce((v,k)=>v[k],image);
  parent[key]={...clone(wire[path]),[path===p?'confirmedAt':'at']:confirmedAt};
 }
 const anchor=clone(image.sv_labor_receipts[id]);
 return {f,ticket,id,original,wire,r,p,events,anchor,image,resolve:()=>f.start().resolve(ticket,anchor)};
}
test('v2 prepara tres clases de marcas sin cambiar el lote de entrada',async()=>{
 const {wire,r,p,events,original,ticket}=await sample();
 a.deepEqual(Object.keys(wire),Object.keys(original));a.equal(wire[r].proofVersion,2);
 a.equal(original[r].proofVersion,undefined);
 for(const path of [r,...events])a.deepEqual(wire[path].at,{'.sv':'timestamp'});
 a.deepEqual(wire[p].confirmedAt,{'.sv':'timestamp'});
 a.deepEqual(prepare(original,ticket),wire);
 a.throws(()=>prepare(wire,ticket));
 for(const mutate of [x=>x[events[0]].revision++,x=>delete x[events[1]],x=>x[p].digest='otro',x=>x[r].uid='otro']){
  const changed=clone(original);mutate(changed);a.throws(()=>prepare(changed,ticket));
 }
});
test('recuperación repetida en la misma sesión sin escribir',async()=>{
 const {resolve,image,anchor}=await sample(),before=clone(image);
 a.equal(resolve().record.at,anchor.confirmedAt);a.equal(resolve().status,'committed');
 a.deepEqual(image,before);
});
test('requiere recibo independiente y fecha resuelta de todo el grupo',async()=>{
 const {f,ticket,id,image,resolve,anchor}=await sample();
 a.throws(()=>f.start().resolve(ticket),{reason:'receipt'});
 for(const value of [null,0,-1,1.5,'fecha',{'.sv':'timestamp'},Number.MAX_SAFE_INTEGER+1,anchor.confirmedAt+1]){
  const copy=clone(image);copy.sv_labor_receipts[id].confirmedAt=value;
  copy.sv_client_address_trial[id].at=value;
  for(const k of ticket.scope.orders)copy.sv_ot_fields_audit[k][id].at=value;
  f.store.image=copy;a.throws(resolve,{reason:'receipt'});
  if(value!==anchor.confirmedAt+1)a.throws(()=>f.start().resolve(ticket,clone(copy.sv_labor_receipts[id])),{reason:'receipt'});
 }
});
test('se conserva la identidad, versión, autoridad y huella de cada evento',async()=>{
 const {f,id,image,resolve}=await sample();
 for(const mutate of [
 x=>x.sv_client_address_trial[id].proofVersion=3,x=>delete x.sv_client_address_trial[id].proofVersion,
 x=>x.sv_client_address_trial[id].at++,x=>x.sv_client_address_trial[id].permissionRevision++,
 x=>x.sv_permisos.admin.indiceRevision++,x=>x.sv_chat_roles.u.activo=false,
 ...['at','uid','id','group','schema','revision','extra'].map(k=>x=>x.sv_ot_fields_audit.o[id][k]='otro'),
 x=>x.sv_ot_fields_audit.other[id].values.dir='Otra',x=>delete x.sv_ot_fields_audit.other[id],
 x=>x.sv_ot_fields_audit.o[id].at++,x=>x.sv_labor_receipts[id].fence='otro'
 ]){
 f.store.image=clone(image);mutate(f.store.image);a.throws(resolve);
 }
});
test('v1 conserva la huella histórica incluida la fecha',async()=>{
 const f=await fixture(),api=f.start(),ticket=api.prepare(input);
 const previous=await api.confirm(ticket);a.deepEqual(f.start().resolve(ticket),previous);
 f.store.image.sv_ot_fields_audit.o[ticket.id].at++;a.throws(()=>api.resolve(ticket),{reason:'event'});
});
test('el lote coordinado conserva todos los demás destinos y la exclusión',async()=>{
 const {events,ticket}=await frame(),batch=events[1].body;
 const wire=prepare(batch,ticket);a.equal(Object.keys(batch).length,34);
 a.deepEqual(Object.keys(wire),Object.keys(batch));
 const allowed=['sv_client_address_trial/','sv_labor_receipts/','sv_ot_fields_audit/'];
 for(const [path,value] of Object.entries(batch))if(!allowed.some(prefix=>path.startsWith(prefix)))a.deepEqual(wire[path],value);
 a.equal(wire.sv_labor_guard,null);
});
test('sin ancla no reenvía una confirmación ya escrita',async()=>{
 const {f,ticket,image}=await sample(),before=clone(image);
 await a.rejects(f.start().confirm(ticket),{reason:'receipt'});
 a.deepEqual(f.store.image,before);
});
