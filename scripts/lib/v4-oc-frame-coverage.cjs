'use strict';
// Candidate sources of change, not permissions or an exhaustive runtime writer list.
const inventory=['ordenes.receipt','ordenes.order-cancel-received','productos.registrar-recuento','productos.ajustar-stock-oficina','ordentrabajo.delivery','ordentrabajo.return','balancecompra.close-exterior-purchase'];
const orders=['ordenes.edit-order','ordenes.order-status','ordenes.order-reconcile','ordenes.order-delete','ordenes.receipt'];
const sales=['venta.guardar','venta.confirmar-cambios','venta.eliminar','ordenes.order-reconcile','ordenes.receipt','ordenes.order-delete'];
const payments=['cobranzas.registrar','cobranzas.anular','cuentacorriente.guardar-pago'];
const rules=[
 ['sv_purchase_receipt_origins/v1',['ordenes.receipt','ordenes.order-cancel-received'],'receipt-origin'],
 ['sisventas/ordenes',orders,'order'],
 ['sisventas/compras_resumen/ordenes',orders,'order'],
 ['sisventas/inventario_operativo',inventory,'stock'],
 ['sisventas/compras_resumen/inventario_operativo',inventory,'stock'],
 ['sisventas/ventas',sales,'sale'],['sisventas/pagos',payments,'payment'],
 ...['sv_commercial_pages_config','sv_client_accounts_config','sv_sale_delete_relations/config','sisventas/config/stockFlow'].map(p=>[p,[],'cutover']),
 ...['sv_chat_roles','sv_permisos','sv_access_resets'].map(p=>[p,['usuarios.administrar-acceso','configuracion.roles'],'authority']),
 ['sv_labor_indexes/paymentRefs_v1',payments,'index'],
 ...['sv_sale_delete_relations/v1','sv_purchase_exterior_source_shapes','sv_client_accounts/v1','sv_commercial_pages/v1'].map(p=>[p,[...new Set([...orders,...sales,...payments])],'projection'])
];
const registry=require('../../js/core/v4/operation-registry');
const affected=[...new Set([...sales,...payments,'ordenes.order-cancel-received'])];
function extended(path){
 if(['sv_client_history_config','sv_client_history/v1/state','sv_client_history/v1','sv_sale_financial_dependencies/v1','sv_sale_financial_dependencies/v1/coverage'].includes(path))return [path,[],'cutover'];
 if(/^sv_client_history\/v1\/(coverage\/all\/(ventas|pagos)|dependents\/[a-f0-9]{64}|sources\/(ventas|pagos)\/[-_a-zA-Z0-9]+)$/.test(path))return [path,affected,'history'];
 if(/^sv_sale_financial_dependencies\/v1\/(records\/[a-f0-9]{64}|sales\/[-_a-zA-Z0-9]+|references\/(businessDigits|businessExact|technical)\/[a-f0-9]{64}(\/[a-f0-9]{64})?|aliases\/(businessDigits|businessExact|technical)\/[a-f0-9]{64}\/[-_a-zA-Z0-9]+)$/.test(path))return [path,affected,'financial'];
}
function coverage(paths,targets){
 const rows=[];
 for(const path of paths){
  if(path==='sv_labor_guard'||path.startsWith('sv_labor_receipts/'))continue;
  const source=rules.find(([p])=>path===p||path.startsWith(p+'/'))||extended(path);
  if(!source)throw Error('Unclassified receipt dependency');
  const [,ids,family]=source;
  for(const id of ids)registry.requireOperation(id);
  const readonly=!targets.some(t=>path===t||path.startsWith(t+'/')||t.startsWith(path+'/'));
  rows.push({path,family,readonly,candidates:ids});
 }
 return {rows,activation:false,unverified:['privileged services','maintenance','stale submissions after release']};
}
module.exports={coverage};
