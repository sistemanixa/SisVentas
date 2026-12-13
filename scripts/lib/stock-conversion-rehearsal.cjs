'use strict';
const {plan}=require('./stock-conversion-plan.cjs');
const {sourceDigest,digest}=require('../../js/core/stock-model-digest');
const Projection=require('../../js/core/operational-read-model');
const stock='sisventas/inventario_operativo/',mirror='sisventas/compras_resumen/inventario_operativo/';
function checkSnapshot(snapshot,checks,phase){
 const {records,mirrors}=snapshot;
 if(!Array.isArray(checks)||!checks.length||new Set(checks.map(c=>c.sku)).size!==checks.length||
    !records||!mirrors||Object.keys(records).length!==checks.length||
    Object.keys(mirrors).some(k=>!Object.hasOwn(records,k)))throw Error('Cobertura del inventario modificada');
 for(const c of checks){
  if(!Projection.key(c.sku)||!Object.hasOwn(records,c.sku))throw Error('Producto ausente');
  const row=records[c.sku],summary=mirrors[c.sku]??null;
  if(sourceDigest(row)!==c[phase]||sourceDigest(summary)!==(phase==='after'?sourceDigest(Projection.summary('inventario_operativo',row)):c.mirror))
   throw Error('El inventario o su resumen cambiaron');
 }
}
function prepare(snapshot){
 const {checks,available,recount,patch}=plan(snapshot);
 checkSnapshot(snapshot,checks,'before');
 const reverse={};
 for(const p of Object.keys(patch)){
  const [,domain,sku,field]=p.split('/');
  if(domain==='inventario_operativo'&&p===stock+sku+'/'+field)reverse[p]=structuredClone(snapshot.records[sku][field]??null);
  else if(domain==='compras_resumen'&&sku==='inventario_operativo'&&p===mirror+field)reverse[p]=structuredClone(snapshot.mirrors[field]??null);
  else throw Error('Destino de conversión inesperado');
 }
 // This object stays in memory. Never persist it in a repository or a log.
 const checksum=digest({checks,patch,reverse});
 return {checks,available,recount,checksum,patch,reverse};
}
function changes(prepared,current,direction){
 if(!['convert','restore'].includes(direction))throw Error('Dirección desconocida');
 const {checks,patch,reverse,checksum}=prepared;
 if(checksum!==digest({checks,patch,reverse}))throw Error('Cambió el plan de conversión');
 checkSnapshot(current,checks,direction==='convert'?'before':'after');
 return structuredClone(direction==='convert'?patch:reverse);
}
module.exports={prepare,changes};
