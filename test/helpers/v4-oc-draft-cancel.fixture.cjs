'use strict';
const assert=require('node:assert/strict');
const {fixture:receipt}=require('./v4-oc-annul-ui.fixture.cjs'),Adapter=require('../../js/core/purchase-order-receipt-adapter.v1'),Joint=require('../../js/core/v4/receipt-joint'),Projection=require('../../js/core/purchase-order-sale-projection.v1'),Service=require('../../cotizador/purchase-receipt-joint-v4'),F=require('../../cotizador/sale-financial-dependencies-model');
const clone=v=>structuredClone(v),get=(s,p)=>F.normalizeRtdb(p.split('/').reduce((v,k)=>v?.[k],s)??null);
function put(s,p,v){const keys=p.split('/');let row=s;for(const k of keys.slice(0,-1))row=row[k]??={};if(v===null)delete row[keys.at(-1)];else row[keys.at(-1)]=clone(v);}
async function initial(){
 const x=await receipt({received:false}),port=Joint.client(x.sendReceipt).create({current:()=>true,actor:x.f.options.capture(),cutId:'fixture-cut'}),adapter=Adapter.create({...x.f.options,...port,projectSale:Projection.create()});
 await adapter.commit(await adapter.prepare({orderKey:'order',expectedRevision:2,lines:[{index:0,quantity:2,unitCost:12,providerKey:'provider',provider:'Proveedor',expectedItem:clone(x.tree.sisventas.ordenes.order.items[0])}]}));
 const data=clone(x.tree.sisventas);data.ordenes.draft={numero:'OC-QA-DRAFT',estado:'borrador',origen:'manual',fecha:'2026-12-13',proveedor:'Proveedor ficticio',items:[{productoKey:'product',codigo:'P',descripcion:'Ficticio',cantidadOrdenada:2,cantidadRecibida:0,costoUnitario:10}]};
 data.inventario_operativo.product.enCompra+=2;assert.ok(x.tree.sv_purchase_receipt_origins?.v1);return {data,origins:clone(x.tree.sv_purchase_receipt_origins)};
}
function cancellation(state,{onCommit=()=>{},uid='fixture_admin',accessVersion=null}={}){
 // build increments the stored revision. Seed 0 produces revision 1, matching
 // the browser fixture's initial SDK session and Materializer authority.
 state.sv_chat_roles??={};state.sv_chat_roles[uid]={activo:true,rol:'admin'};state.sv_permisos=require('../../js/core/permission-index').build({admin:{indiceRevision:0,acciones:{ordenes:{registrarRecepcion:true,anularRecepcion:true}}}});assert.equal(state.sv_permisos.admin.indiceRevision,1);state.sv_access_resets??={};if(accessVersion===null)delete state.sv_access_resets[uid];else state.sv_access_resets[uid]={version:accessVersion};
 let writes=0,calls=0;const patches=[];
 const cancel=Service.cancellation({readFresh:async p=>clone(get(state,p)),authenticatedActor:async()=>({uid,claims:{uid,...(accessVersion===null?{}:{svAccessVersion:accessVersion})}}),now:()=>300,atomicCommit:async request=>{
  for(const[p,v]of Object.entries(request.preconditions))assert.deepEqual(get(state,p),v,p);
  for(const[p,v]of Object.entries(request.patch))put(state,p,v);writes++;patches.push(clone(request.patch));await onCommit(clone(request.patch),clone(state));return{committed:true,operationId:request.operationId};
 }});
 return {readFresh:async p=>clone(get(state,p)),sendIntent:async b=>{calls++;return cancel(JSON.parse(JSON.stringify(b)));},get writes(){return writes;},get calls(){return calls;},patches};
}
const Shape=require('../../cotizador/purchase-exterior-source-shape');
const Pages=require('../../cotizador/commercial-pages-projections');
const Accounts=require('../../cotizador/client-account-projections');
const Payments=require('../../cotizador/payment-membership-index');
const {set}=require('./purchase-order-receipt-persistence.fixture.cjs');

async function seedLinkedSale(s){
 // El flujo genérico de borradores parte sin pagos ni imagen de venta.
 const sales=s.sisventas.ventas,payments=s.sisventas.pagos,owner=record=>record.responsableUid;
 const pages=await Pages.prepare({sales,payments,owner,generation:s.sv_commercial_pages_config.generation,nativeCollections:true});
 const accounts=await Accounts.prepare({sales,payments,owner,generation:s.sv_client_accounts_config.generation,customers:{clients:{},structures:{},index:{}}});
 const membership=Payments.buildIndex(payments,{generation:'fixture-membership',ready:true});
 // Reemplazar las proyecciones sintéticas completas para no retener filas del usuario genérico.
 s.sv_commercial_pages={};s.sv_client_accounts={};
 for(const plan of [pages,accounts,membership])for(const [path,value] of Object.entries(plan.patch))set(s,path,value);
 const path='sisventas/ventas/sale';
 set(s,Shape.recordPath(path),Shape.image(path,sales.sale));
 assert.equal(get(s,'sv_commercial_pages/v1/coverage/payments'),1);
 assert.equal(get(s,'sv_client_accounts/v1/coverage/all/paymentRecords'),1);
}
function assertReversed(s,before,operationId,uid){
 const expected=structuredClone(before.ventas),sale=expected.sale,line=sale.items[0];
 assert.equal(line.costoTotalPresupuestado,14);assert.equal(line.costoUnitarioPresupuestado,7);
 for(const k of ['cantidadCompraReal','costoRealCompraAcumulado','ultimoCostoCompraReal','proveedorCompraReal','proveedorCompraRealKey'])delete line[k];
 delete sale.recepcionesAplicadas;
 Object.assign(line,{costoTotalCompra:14,costoUnitarioCompra:7});
 Object.assign(sale,{costoTotal:14,margenPct:86,compraEstado:'preparacion',_svReadRevision:sale._svReadRevision+1,
  _svReadOperation:operationId,conciliacionCompraActualizadaEn:300,conciliacionCompraActualizadaPor:uid});
 assert.deepEqual(get(s,'sisventas/ventas'),expected);
 assert.deepEqual(get(s,Shape.recordPath('sisventas/ventas/sale')),Shape.image('sisventas/ventas/sale',sale));
}
module.exports={initial,cancellation,get,seedLinkedSale,assertReversed};
