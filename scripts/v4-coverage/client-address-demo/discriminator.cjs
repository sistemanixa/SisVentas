'use strict';
// Oráculo offline para una imagen completa. No decide permisos ni valida una escritura remota.
const a=require('node:assert/strict'),Fields=require('../../../cotizador/ot-fields-model'),{digest}=require('../../../cotizador/labor-guard');
function classify({before,after,ticket}){
 const id=ticket.id,record=after.sv_client_address_trial[id],receipt=after.sv_labor_receipts[id];
 a.deepEqual(record.scope.orders,['o','other']);a.equal(record.id,id);a.equal(record.uid,'u');
 a.equal(receipt.result.recordHash,digest(record));a.equal(receipt.digest,ticket.hash);
 for(const k of ['inventario_operativo','compras_resumen','productos'])a.deepEqual(before.sisventas[k],after.sisventas[k]);
 const expected=structuredClone(before.sisventas),events=structuredClone(before.sv_ot_fields_audit||{});
 for(const k of record.scope.orders){
  const event=after.sv_ot_fields_audit[k][id],prior=before.sisventas.ordenes_trabajo[k];
  a.ok(!events[k]?.[id]);a.equal(event.id,id);a.equal(event.uid,record.uid);
  a.equal(event.group,'direccion');a.equal(event.revision,(prior._svOTFieldsRevision??0)+1);
  a.equal(event.at,record.at);a.equal(record.events[k],digest(event));
  const address=record.scope.address;
  const plan=Fields.plan(prior,'direccion',{dir:address,direccion:address,direccionPersonalizada:false},{id,uid:event.uid,at:event.at});
  a.deepEqual(plan.change,event);
  for(const [p,v] of Object.entries(Fields.wire(k,plan))){
   const parts=p.split('/'),last=parts.pop();
   if(parts[0]==='sv_ot_fields_audit'){(events[k]??={})[last]=v;continue}
   a.equal(parts.shift(),'sisventas');parts.reduce((x,y)=>x[y],expected)[last]=v
  }
 }
 a.deepEqual(events,after.sv_ot_fields_audit);
 for(const k of ['ordenes_trabajo','listados_resumen'])a.deepEqual(expected[k],after.sisventas[k]);
 return 'address-only'
}
module.exports={classify};
