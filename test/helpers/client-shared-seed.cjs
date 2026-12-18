'use strict';
// Sólo semilla ficticia antes de lab.seed. No sustituye perfiles ni datos comerciales.
const a=require('node:assert/strict');
const {digest}=require('../../cotizador/labor-guard');
const H=require('../../cotizador/client-history-model');
const A=require('../../cotizador/client-account-projections');
const L=require('../../cotizador/record-list-model');
const {apply}=require('./labor-ui-flow.cjs');
async function addClients(initial){
 const raw=initial.sisventas;
 a.ok(!initial.sv_labor_guard&&!initial.sv_client_shared_receipts);
 for(const k of ['demoAddr','demoDelete']){
  const group=k+'Group',sede='sede_'+k;
  for(const [d,id] of [['clientes',k],['clientes_unificados_indice',k],['clientes_unificados',group]]){
   raw[d]??={};a.ok(!Object.hasOwn(raw[d],id));
  }
  const nombre='Ficticio '+k;
  raw.clientes[k]={id:k,nombre,dir:'Uno',direccion:'Uno',activo:true,activoRevision:3};
  raw.clientes_unificados_indice[k]={clienteKey:group,sedeKey:sede};
  raw.clientes_unificados[group]={esquema:1,nombre,principalLegacyFbKey:k,legacyFbKeys:[k],cantidadSedes:1,
   sedes:{[sede]:{legacyFbKey:k,legacyId:k,direccion:'Uno'}}};
 }
 const orders=raw.ordenes_trabajo??={};
 a.ok(!orders.demoOrder);
 orders.demoOrder={id:'demoOrder',clienteFbKey:'demoAddr',dir:'Uno',estado:'pendiente',
   _svListRevision:1,_svListOperation:'demoStart',notas:'conservar',fotos:['ficticia'],materiales:[{qty:2}]};
 const list=(raw.listados_resumen??={}).ordenes_trabajo??={};
 list.demoOrder=L.summary('ordenes_trabajo',orders.demoOrder);
 list._svCoverage={schema:1,ready:true,baselineCount:Object.keys(orders).length,sourceHash:digest(orders)};
 const customers={clients:raw.clientes,structures:raw.clientes_unificados,index:raw.clientes_unificados_indice};
 const records=Object.fromEntries(H.domains.map(d=>[d,raw[d]||{}])),owner=r=>r.responsableUid||'u';
 const history=await H.prepare({records,customers,owner,generation:initial.sv_client_history_config.generation});
 const accounts=await A.prepare({sales:records.ventas,payments:records.pagos,customers,owner,generation:initial.sv_client_accounts_config.generation});
 const next={};apply(next,{...accounts.patch,...history.patch});
 initial.sv_client_accounts=next.sv_client_accounts;
 initial.sv_client_history=next.sv_client_history;
 const G=require('../../cotizador/sale-delete-target-index');
 const {child}=require('../../cotizador/labor-guard');
 const graph=await G.prepare(Object.fromEntries(G.roots.map(p=>[p,child(initial,p.split('/'))])),
  {generation:initial.sv_sale_delete_relations?.config?.generation||'fixture-relations'});
 const relations={};apply(relations,graph.patch);
 initial.sv_sale_delete_relations=relations.sv_sale_delete_relations;
 return initial;
}
module.exports={addClients};
