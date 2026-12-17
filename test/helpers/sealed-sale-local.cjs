'use strict';
const a=require('node:assert/strict');
const {createCoordinatedBackend}=require('./coordinated-backend.cjs');
const {apply}=require('./labor-ui-flow.cjs');
const {digest}=require('../../cotizador/labor-guard');
const List=require('../../cotizador/record-list-model');
const Financial=require('../../cotizador/sale-financial-dependencies-model');
const {createSaleDeleteHttpAdapter,PATH}=require('../../cotizador/sale-delete-http-adapter');
const stock='sisventas/inventario_operativo/p',order='sisventas/ordenes_trabajo/ot';
async function setup(general,steps=[3],withOther=false){
 const row={cod:'P',desc:'Producto',productoKey:'p',vendida:3,entregada:0,instalada:0,devuelta:0,devueltaPendiente:0,enTecnico:0,danada:0,faltante:0,custodiaActiva:false,custodiaClasificada:false};
 const ot={id:'OT-X',ventaFbKey:'s',tecnico:'Demo',estado:'en_curso',materiales:[row],audit:[]};
 const sale={id:'V-001',clienteFbKey:'c',responsableUid:'u',total:100,fecha:'2026-11-01'};
 const inventory={general,reservado:5,consumido:0,enCompra:7,_svReadRevision:1,asignaciones:{foreign:{reservado:5,consumido:0}}};
 const extra=withOther?{foreign:{...sale,id:'V-002',total:280}}:{};
 const pagos=withOther?{keep:{ventaFbKey:'foreign',monto:75,fecha:sale.fecha},own:{ventaFbKey:'s',monto:25,fecha:sale.fecha}}:{};
 const f=await createCoordinatedBackend({ventas:{s:sale,...extra},...(withOther?{pagos}:{}),ordenes_trabajo:{ot},inventario_operativo:{p:inventory},productos:{p:{codigo:'P',nombre:'Producto'}}});
 apply(f.state,{sv_operational_read_config:{schema:1,ready:true,generation:'fixture'},sv_record_list_config:{schema:1,ready:true},
  'sv_labor_config/otLifecycleVersion':1,'sv_labor_config/otDeliveryVersion':1,'sv_chat_roles/u':{rol:'admin',activo:true},
  'sv_permisos/admin':{indiceVersion:2,indiceRevision:1,indiceModulos:{venta:true,ordentrabajo:true},acciones:{ventas:{eliminar:true},ot:{eliminar:true,entregarMateriales:true}}},
  [List.index+'/ordenes_trabajo']:{_svCoverage:{schema:1,ready:true,baselineCount:1,sourceHash:'a'.repeat(64)},ot:List.summary('ordenes_trabajo',ot)}});
 f.store.query=async(p,k,v)=>Object.fromEntries(Object.entries(f.get(p)||{}).filter(([,r])=>r[k]===v));
 f.store.verifyOTDeliveryFence=async()=>({schema:1,verified:true,canonicalOT:true,inventory:true,rulesDigest:'f'.repeat(64)});
 const now=()=>1792530000000;
 const api=require('../../cotizador/ot-lifecycle').createOTLifecycle({db:{ref:p=>({get:async()=>({val:()=>f.get(p)})})},store:f.store,guard:f.guard,enabled:true,commercialPages:true,now});
 for(const [i,qty] of steps.entries()){
  const changes=qty==='undo'?{undoDelivery:'delivery-test-0001'}:{entregas:[{index:0,cantidad:qty}]};
  await api.execute({uid:'u',claims:{uid:'u'}},{id:'delivery-test-000'+(i+1),otKey:'ot',kind:'delivery',expectedOTHash:digest(f.get(order)),changes,action:'Entrega ficticia'});
 }
 if(steps.length===1)a.equal(f.get(order).deshacerEntrega.transfer,Math.min(3,general));
 a.equal(f.get(stock).general,Math.max(0,general-3));
 apply(f.state,(await Financial.prepare({ventas:f.get('sisventas/ventas'),gastos:{},ctaemp:{},comisiones_generacion:{},sv_commission_generation:{}},{generation:'sale-safety-real-provider'})).patch);
 f.store.saleDeleteFinancialEvidence=require('../../cotizador/sale-financial-dependencies-provider').create();
 f.store.saleDeleteFenceReady=true;f.store.saleDeleteActivityFenceReady=true;
 const adapter=createSaleDeleteHttpAdapter({authorize:f.gateway.authorize,guard:f.guard,store:f.store,enabled:true,now});
 const body={id:'sale-delete-sealed-0001',ventaKey:'s',expectedHash:digest(f.get('sisventas/ventas/s')),undoUnperformedDelivery:true};
 return {...f,body,run:()=>adapter.handle({method:'POST',url:PATH,headers:{authorization:'Bearer fixture-token'}},body)};
}
module.exports={setup,stock,order};
