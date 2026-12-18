'use strict';
const a=require('node:assert/strict');
const H=require('./f8-operator.cjs'),{createCoordinatedBackend}=require('./coordinated-backend.cjs');
const {coordinate}=require('./commercial-budget-port.cjs');
async function scenario(t){
 const row={cod:'P-0',productoFbKey:'p0',desc:'Producto 0',qty:2,punit:100,sub:200,costoUnitarioCompra:20,costoTotalCompra:40,costoVersion:1};
 Object.assign(row,{pid:'p0',imagenUrl:'data:image/svg+xml;base64,PHN2Zy8+',disc:0,
  orden:1,precioActualizadoEn:0,precioVigencia:'sin_verificar',unidad:'Unidad',
  descripcionPersonalizada:'',monedaOriginal:'',precioUsdOriginal:0,cotizacionUsada:0,cotizacionTipo:'',
  garantiaConfig:{estado:'sin_definir'},garantiaLinea:crypto.randomUUID()});
 const sale={cliente:'Cliente ficticio',id:'V-0001',total:242,subtotal:200,iva:42,conIva:true,totalPagado:242,estadoPago:'pago_total',fecha:'2026-11-04',clienteFbKey:'c',responsableUid:'u',items:[row]};
 const payment={ventaFbKey:'s',ventaId:sale.id,monto:242,medio:'Efectivo',fecha:sale.fecha,ts:Date.now()};
 const b=await createCoordinatedBackend({productos:{p0:{codigo:'P-0',nombre:'Producto 0'}},ventas:{s:sale},pagos:{p:payment}},{purchaseLabWithoutHistory:true});
 coordinate(b);H.seed(b);
 b.state.sv_permisos=require('../../js/core/permission-index.js').build({admin:{bloqueados:[],permitidos:[]}});
 const bridge={},page={exposeFunction(name,fn){bridge[name]=fn;}};
 const {f,info}=await H.connect(b,page,t);
 a.equal(H.needsCoordinator(f.get),false);
 const store=new Map();
 const root={fbDB:{},fbAuth:{currentUser:{uid:'u',getIdTokenResult:async()=>({claims:{}})}},currentUserUid:'u',currentRole:'admin',currentUser:'Admin ficticio',PERMISOS_ROLES:b.state.sv_permisos,crypto,document:new EventTarget(),sessionStorage:{getItem:k=>store.get(k)??null,removeItem:k=>store.delete(k),setItem:(k,v)=>store.set(k,v)},SVPurchaseActionPolicy:require('../../js/core/purchase-action-policy.v1')};
 root.fbApp={options:{databaseURL:'https://purchase-fixture.invalid/'}};root.fbDB.app=root.fbApp;
 const api=require('../../js/core/purchase-commercial').create(root);
 api.install({...f.sdk,async update(ref,patch){
  a.equal(ref.path,'');const code=await bridge.f8Update(patch);if(code)throw Object.assign(Error(code),{code});
 }});
 async function run(kind,input,path){
  const snapshot=await api.capture(path);
  return api.execute(kind,input,snapshot);
 }
 const stock=(amount,revision)=>{
  for(const p of ['sisventas/','sisventas/compras_resumen/']){
   const s=f.get(p+'inventario_operativo/p0');
   a.deepEqual([s.general,s.enCompra,s.stockFlowRevision],[amount,2-amount,revision]);
   a.equal(Object.hasOwn(s,'reservado'),false);
  }
 };
 try{
  const prior={sale:b.get('sisventas/ventas/s'),stock:b.get('sisventas/inventario_operativo/p0')};
  const listKey='venta_s',path='sisventas/listas_materiales/'+listKey;
  await run('prepare-sale',{saleKey:'s'},'sisventas/ventas/s');
  const planned=f.get(path+'/items/0');
  a.deepEqual(planned.origenVentaItem,row);
  a.equal(planned.cantidadComprar,2);a.equal(planned.proveedorKey,'fixture');
  await run('save-materials',{listKey,decisions:[{index:0,include:true,existing:0,providerKey:'fixture',unitCost:20}]},path);
  await run('confirm',{listKey},path);
  stock(0,0);
  const orderKey=f.get('sisventas/ventas/s/ordenesCompraIds/0'),op='sisventas/ordenes/'+orderKey;
  const submit=run('receipt',{orderKey,lines:[{index:0,quantity:2,unitCost:22,providerKey:'fixture'}]},op);
  await submit;stock(2,1);
  const received=b.get('sisventas/inventario_operativo/p0');
  const delivered=await require('./f8-operator-ot.cjs').finishReceivedSale(b);
  return inputs(b,{prior,received,delivered});
 }catch(e){t.diagnostic(JSON.stringify(info()));throw e;}
}
const {digest}=require('../../cotizador/labor-guard');
const Provider=require('../../cotizador/local-admin-delete-sqlite-v4');
function inputs(b,images){
 const originals=Object.fromEntries(Provider.roots.map(k=>[k,b.get(k)??{}]));
 originals['sisventas/ventas'].other={id:'V-9998',total:48,clienteFbKey:'c',responsableUid:'u'};
 originals['sisventas/pagos'].otherPay={ventaFbKey:'other',ventaId:'V-9998',monto:48};
 const saleKey='s',finalSale=originals['sisventas/ventas'].s,otKey=finalSale.otId;
 const purchaseKey=finalSale.ordenesCompraIds[0],finalOrder=originals['sisventas/ordenes'][purchaseKey];
 const finalList=originals['sisventas/listas_materiales'][finalSale.listaMaterialesId],finalOT=originals['sisventas/ordenes_trabajo'][otKey];
 const finalPayment=originals['sisventas/pagos'].p,finalStock=originals['sisventas/inventario_operativo'].p0;
 const event={sourceHash:digest(originals),saleKey,uid:'warehouse',confirmed:true};
 const recovery={...event,kind:'returned-from-installation',id:'event1',otKey,remito:Object.keys(finalOT.remitosEntrega)[0],
  custody:finalOT.stockTransition.operationId,sku:'p0',qty:2,condition:'intact'};
 const supplier={...event,kind:'supplier-return',id:'event2',receipt:finalOrder.recepciones[0].id,orderKey:purchaseKey,sku:'p0',qty:2,
  provider:finalOrder.proveedorKey,amount:44,currency:'ARS',recovery:'event1'};
 const refund={...event,kind:'customer-refund',id:'event3',uid:'cashier',paymentKey:'p',amount:242,currency:'ARS'};
 const proof={kind:'v4-fictional',sourceHash:event.sourceHash,saleKey,
  ...images,finalSale,finalStock,finalOrder,finalList,finalOT,finalPayment,recovery,supplier,refund};
 return {originals,proof};
}
module.exports={scenario};
