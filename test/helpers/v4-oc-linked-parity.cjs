'use strict';
const a=require('node:assert/strict');
const {install}=require('./v4-oc-rtdb-lab.cjs');
const {wire}=require('./v4-oc-lease-local.cjs');
// Call only after reading the committed image, independently of the ACK.
async function check(tree,phase,previous){
 a.ok(['receipt','annul'].includes(phase));
 const reverse=phase==='annul',d=tree.sisventas,o=d.ordenes.order,v=d.ventas.sale;
 a.deepEqual([o.ventaFbKey,o.ventaId,v.id,o.estado,v.compraEstado],
  ['sale','V1','V1',reverse?'cancelada':'recibida',reverse?'preparacion':'recibida_parcial_o_total']);
 a.equal(o.recepciones.length,1);
 const id=o.recepciones[0].id,origin=tree.sv_purchase_receipt_origins.v1[id];
 a.equal(origin.orderKey,'order');a.equal(origin.operationId,id);
 if(reverse)a.deepEqual(origin,{...previous.sv_purchase_receipt_origins.v1[id],reversedBy:o._svReadOperation});
 else a.equal(origin.reversedBy,undefined);
 a.deepEqual(Object.keys(v.recepcionesAplicadas||{}),reverse?[]:[id]);
 for(const root of [d,d.compras_resumen]){
  const s=root.inventario_operativo.product;
  a.deepEqual([s.general,s.enCompra,s.stockFlowRevision],[reverse?10:12,0,reverse?3:2]);
 }
 const rebuilt={sisventas:structuredClone(d)};await install(rebuilt);
 rebuilt.sv_sale_financial_dependencies.v1.coverage.revision+=reverse?2:1;
 for(const key of ['sv_client_history','sv_sale_financial_dependencies'])a.deepEqual(wire(tree[key]),wire(rebuilt[key]));
 const balance=v.total-v.pagos.reduce((sum,p)=>sum+p.monto,0);
 a.deepEqual([v.total,balance,v.comisionTotal,v.costoTotal,v.margenPct],[100,0,8,reverse?14:24,reverse?86:76]);
 const prior=previous.sisventas.ventas.sale;
 for(const k of ['pagos','estadoPago','comisionTotal','comisionados','total','subtotal','iva'])a.deepEqual(v[k],prior[k]);
 return wire({balance,order:o.estado,status:v.compraEstado,items:v.items,total:v.total,paid:v.pagos,
  commission:v.comisionTotal,cost:v.costoTotal,margin:v.margenPct,history:tree.sv_client_history});
}
module.exports={check};
