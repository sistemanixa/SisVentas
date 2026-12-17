'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const create=require('./helpers/purchase-planned-flow.cjs');
const Graph=require('../cotizador/sale-delete-target-index');
const base='sisventas/ventas/sale/',operationId='fixture_material_dto_optin';
for(const previous of [null,'anterior'])test('prepare-sale liga los tres OLD de venta, operación previa '+previous,async()=>{
 const sale={id:'V-FICTICIA',cliente:'Cliente ficticio',items:[{cod:'P1',productoFbKey:'p1',qty:2,punit:200,sub:400,costoUnitarioCompra:35,costoTotalCompra:70,porcentajeVentaCompra:0}],subtotal:400,iva:84,total:484,fecha:'2020-01-01'};
 if(previous)sale._svPurchaseOperation=previous;
 const product={codigo:'P1',nombre:'Kit instalación material',activo:true,unidad:'Unidad',proveedores:[{proveedorKey:'v1',nombre:'Proveedor uno',precio:60,disponibilidad:'disponible'}]};
 const tree={sisventas:{ventas:{sale},listas_materiales:{},productos:{p1:product},proveedores:{v1:{nombre:'Proveedor uno',activo:true,pais:'Argentina'}}}};
 for(const root of Graph.roots){let row=tree;for(const part of root.split('/'))row=row[part]??={};}
 const f=await create(tree.sisventas),before=f.get(base.slice(0,-1));
 await a.rejects(f.commit('prepare-sale',{saleKey:'sale'},{operationId,loseAckBeforeProjection:true}),/lost before projection/);
 const approval=f.get('sv_purchase_approvals/'+operationId),receipt=f.get('sv_purchase_receipts/'+operationId);
 a.equal(approval.purpose,'purchase-sale-link');
 const paths=Object.values(approval.targets).filter(t=>t.path.startsWith(base)).map(t=>t.path.slice(base.length)).sort();
 a.deepEqual(paths,['_svPurchaseOperation','compraEstado','listaMaterialesId']);
 for(const key of paths){
  const matches=Object.entries(approval.preconditions).filter(([,c])=>c.path===base+key);
  a.equal(matches.length,1,key);
  const [slot,c]=matches[0];
  a.equal(c.present,Object.hasOwn(before,key));
  a.equal(c.value,before[key]);a.equal(Object.hasOwn(c,'value'),c.present);
  a.ok(receipt.proofs.preconditions[slot]);
  const accepts=row=>c.present?row[key]===c.value:!Object.hasOwn(row,key);
  a(accepts(before));a(!accepts({...before,[key]:key==='compraEstado'?'ordenada':'otra'}));
 }
 a.deepEqual(f.get(base+'items'),before.items);a.equal(f.commits.length,1);
});
