'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const H=require('./helpers/f8-operator.cjs'),{createCoordinatedBackend}=require('./helpers/coordinated-backend.cjs');
const {coordinate}=require('./helpers/commercial-budget-port.cjs');

test('F8 · el transporte local no interpreta una lectura desconocida como ausencia de índices',()=>{
 const read=values=>p=>Object.hasOwn(values,p)?values[p]:null;
 a.equal(H.needsCoordinator(read({})),false);
 for(const [p,v] of [['sv_client_history_config/ready',true],['sv_client_history_config/writerMode','coordinated-v1'],['sv_client_history/v1/state',false],['sv_sale_financial_dependencies/v1',0]]){
  a.equal(H.needsCoordinator(read({[p]:v})),true,p);
 }
 a.throws(()=>H.needsCoordinator(()=>undefined));
 a.throws(()=>H.needsCoordinator(()=>{throw Error('offline');}),/offline/);
});

for(const history of [true,false])test('F8 · puente de compra local H='+history+' · dos unidades, primer ingreso o rechazo verificado',async t=>{
 const row={cod:'P-0',productoFbKey:'p0',desc:'Producto 0',qty:2,punit:100,sub:200,costoUnitarioCompra:20,costoTotalCompra:40,costoVersion:1};
 Object.assign(row,{pid:'p0',imagenUrl:'data:image/svg+xml;base64,PHN2Zy8+',disc:0,
  orden:1,precioActualizadoEn:0,precioVigencia:'sin_verificar',unidad:'Unidad',
  descripcionPersonalizada:'',monedaOriginal:'',precioUsdOriginal:0,cotizacionUsada:0,cotizacionTipo:'',
  garantiaConfig:{estado:'sin_definir'},garantiaLinea:crypto.randomUUID()});
 const sale={cliente:'Cliente ficticio',id:'V-0001',total:242,subtotal:200,iva:42,conIva:true,totalPagado:242,estadoPago:'pago_total',fecha:'2026-11-04',clienteFbKey:'c',responsableUid:'u',items:[row]};
 const payment={ventaFbKey:'s',ventaId:sale.id,monto:242,medio:'Efectivo',fecha:sale.fecha,ts:Date.now()};
 const b=await createCoordinatedBackend({productos:{p0:{codigo:'P-0',nombre:'Producto 0'}},ventas:{s:sale},pagos:{p:payment}},{purchaseLabWithoutHistory:!history});
 coordinate(b);H.seed(b);
 b.state.sv_permisos=require('../js/core/permission-index.js').build({admin:{bloqueados:[],permitidos:[]}});
 const bridge={},page={exposeFunction(name,fn){bridge[name]=fn;}};
 const {f,denied,kinds,info}=await H.connect(b,page,t);
 a.equal(H.needsCoordinator(f.get),history);
 const store=new Map();
 const root={fbDB:{},fbAuth:{currentUser:{uid:'u',getIdTokenResult:async()=>({claims:{}})}},currentUserUid:'u',currentRole:'admin',currentUser:'Admin ficticio',PERMISOS_ROLES:b.state.sv_permisos,crypto,document:new EventTarget(),sessionStorage:{getItem:k=>store.get(k)??null,removeItem:k=>store.delete(k),setItem:(k,v)=>store.set(k,v)},SVPurchaseActionPolicy:require('../js/core/purchase-action-policy.v1')};
 root.fbApp={options:{databaseURL:'https://purchase-fixture.invalid/'}};root.fbDB.app=root.fbApp;
 const api=require('../js/core/purchase-commercial').create(root);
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
  const before=f.get('sisventas');
  const submit=run('receipt',{orderKey,lines:[{index:0,quantity:2,unitCost:22,providerKey:'fixture'}]},op);
  if(history){
   await a.rejects(submit,{code:'SV_PURCHASE_APPROVAL_PENDING'});
   a.equal(denied.length,1);a.equal(api.hasPending(),true);
   a.deepEqual(await api.resolveReceipt(orderKey),{status:'rejected',orderKey});
   a.deepEqual(f.get('sisventas'),before);stock(0,0);
   a.deepEqual(kinds,['prepare-sale','save-materials','confirm','receipt','resolve']);
   a.equal(f.get('sv_purchase_requests/'+f.operationId+'/input/targetOperationId'),denied[0]);
  }else{
   await submit;stock(2,1);
   a.equal(f.get(op+'/recepciones').length,1);
   a.equal(f.get('sisventas/ventas/s/costoTotal'),44);
   const received=b.get('sisventas/inventario_operativo/p0');
   const delivered=await require('./helpers/f8-operator-ot.cjs').finishReceivedSale(b);
   await require('./helpers/f8-settlement.cjs').verify(t,b,{prior,received,delivered});
   await reviewAfterInstallation(b);
   a.deepEqual(kinds,['prepare-sale','save-materials','confirm','receipt']);
   a.deepEqual(denied,[]);
  }
  a.equal(api.hasPending(),false);
  a.deepEqual(await api.resolveReceipt(orderKey),{status:'none',orderKey});
  a.equal(f.get('sisventas/ventas/s/totalPagado'),242);a.deepEqual(f.get('sisventas/pagos/p'),payment);
  a.equal(kinds.filter(k=>k==='receipt').length,1);a.deepEqual(f.errors,[]);
 }catch(e){t.diagnostic(JSON.stringify(info()));throw e;}
});

async function reviewAfterInstallation(b){
 const {assess}=require('../cotizador/f8-reconciliation-trial-v4');
 const {roots}=require('../cotizador/local-admin-delete-plan-v4');
 const raw=Object.fromEntries(roots.map(k=>[k,b.get(k)||{}]));
 const actor={uid:'u',role:'admin',impersonating:false,permissionRevision:1,canDeleteSale:true,canDeleteOT:true};
 const input={kind:'v4-fictional',raw,saleKey:'s',databaseId:'demo',cutId:'cut',authority:()=>actor};
 const original=structuredClone(raw);
 const result=await assess(input);
 a.equal(result.status,'blocked');
 a.equal(result.normal,'SV_SALE_DELETE_ACTIVITY');
 a.equal(result.reverse,'SV_SALE_DELETE_STOCK_REVIEW');
 a.deepEqual(result.evidence,{received:2,delivered:2,installed:2,net:0,paid:242});
 a.deepEqual(raw,original);
 for(const [reason,change]of [
  ['shared',rows=>{rows['sisventas/ventas'].extra={id:'V-9999',listaMaterialesId:rows['sisventas/ventas'].s.listaMaterialesId};}],
  ['receipt-proof',rows=>{rows['sisventas/inventario_operativo'].p0.operaciones={};}],
  ['custody-proof',rows=>{rows['sisventas/inventario_operativo'].p0.stockTransition.operationId='other';}],
  ['quantities',rows=>{Object.values(rows['sisventas/ordenes_trabajo'])[0].materiales[0].instalada=1;}]
 ]){
  const copy=structuredClone(raw);change(copy);const before=structuredClone(copy);
  const r=await assess({...input,raw:copy});
  a.equal(r.status,'blocked');a.equal(r.review,reason);a.equal(r.evidence,null);a.deepEqual(copy,before);
 }
 let calls=0;
 await a.rejects(assess({...input,authority:()=>({...actor,permissionRevision:++calls})}),{reason:'stale'});
 a.deepEqual(raw,original);
}
