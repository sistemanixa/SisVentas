'use strict';
const a=require('node:assert/strict');
const Recovery=require('../../cotizador/purchase-receipt-projection-recovery-v4');
const Graph=require('../../cotizador/sale-delete-target-index');
const flags=['sv_commercial_pages_config/ready','sv_client_accounts_config/ready','sv_sale_delete_relations/config/ready'];
async function verify({read,backend,operationId:id,linked}){
 const paths=['sisventas/ordenes/o','sisventas/compras_resumen/ordenes/o','sisventas/inventario_operativo/P','sisventas/compras_resumen/inventario_operativo/P','sisventas/ventas/s','sisventas/comisiones/untouched','sv_purchase_receipts/'+id];
 const snapshot=()=>Promise.all(paths.map(p=>read(p)));
 const before=await snapshot();
 for(const path of flags)a.equal(await read(path),false,path);
 a.equal(await read('sv_purchase_pending/'+id),true);
 a.equal(await read('sv_purchase_commercial_active'),id);
 for(const row of before.slice(0,2)){
  a.equal(row.items[0].cantidadRecibida,1);
  a.equal(row.items[0].costoRealAcumulado,20);
 }
 for(const sku of before.slice(2,4)){
  a.deepEqual([sku.general,sku.enCompra,sku.stockFlowRevision,sku.costoReferenciaStock.unit],[11,0,4,20]);
  a.equal(Object.hasOwn(sku,'reservado'),false);
 }
 if(linked)a.deepEqual([before[4].total,before[4].items[0].costoUnitarioCompra],[100,20]);
 else a.equal(before[4],null);
 a.equal(before[5].monto,7);a.equal(before[6].committed,true);
 const host=()=>Recovery.create({...backend,enabled:true});
 await a.rejects(host().consistent(()=>a.fail('lectura anticipada')),{code:'SV_PURCHASE_PROJECTION_PENDING'});
 a.equal((await host().process(id)).projected,true);
 a.equal((await host().process(id)).alreadyProcessed,true);
 a.equal((await host().recover()).status,'idle');
 for(const path of flags)a.equal(await read(path),true,path);
 a.deepEqual(await host().consistent(snapshot),before);
 for(const i of linked?[0,4]:[0])Graph.validateRecord(paths[i],before[i],await read(Graph.recordPath(paths[i])));
 return {linked,projected:true,duplicateIgnored:true};
}
module.exports={verify};
