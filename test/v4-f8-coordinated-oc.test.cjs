'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createCoordinatedBackend}=require('./helpers/coordinated-backend.cjs');
const {coordinate}=require('./helpers/commercial-budget-port.cjs');
const {apply}=require('./helpers/labor-ui-flow.cjs');
const H=require('./helpers/f8-operator.cjs');
const storage=m=>({getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)});
const databaseURL='https://purchase-fixture.invalid/';

async function purchase(t,quantity){
 const row={cod:'P-0',productoFbKey:'p0',pid:'p0',desc:'Producto 0',qty:2,punit:100,sub:200,costoUnitarioCompra:20,costoTotalCompra:40,costoVersion:1,unidad:'Unidad'};
 const sale={cliente:'Cliente ficticio',id:'V-0001',total:242,subtotal:200,iva:42,conIva:true,totalPagado:242,estadoPago:'pago_total',fecha:'2026-11-04',clienteFbKey:'c',responsableUid:'u',items:[row]};
 const payment={ventaFbKey:'s',ventaId:sale.id,monto:242,medio:'Efectivo',fecha:sale.fecha,ts:Date.now()};
 const b=await createCoordinatedBackend({productos:{p0:{codigo:'P-0',nombre:'Producto 0'}},ventas:{s:sale},pagos:{p:payment}},{purchaseLabWithoutHistory:false});
 coordinate(b);H.seed(b);
 b.state.sv_permisos=require('../js/core/permission-index').build({admin:{bloqueados:[],permitidos:[]}});
 const transport={};
 const {f,kinds,denied}=await H.connect(b,{exposeFunction(name,fn){transport[name]=fn;}},t);
 a.equal(H.needsCoordinator(f.get),true);
 const fbApp={options:{databaseURL}};
 const api=require('../js/core/purchase-commercial').create({fbApp,fbDB:{app:fbApp},fbAuth:{currentUser:{uid:'u',getIdTokenResult:async()=>({claims:{}})}},
  currentUserUid:'u',currentRole:'admin',currentUser:'Admin ficticio',PERMISOS_ROLES:b.state.sv_permisos,crypto,document:new EventTarget(),
  sessionStorage:storage(new Map()),SVPurchaseActionPolicy:require('../js/core/purchase-action-policy.v1')});
 api.install({...f.sdk,async update(ref,patch){
  a.equal(ref.path,'');const code=await transport.f8Update(patch);if(code)throw Object.assign(Error(code),{code});
 }});
 const run=async(kind,input,path)=>api.execute(kind,input,await api.capture(path));
 const listKey='venta_s',list='sisventas/listas_materiales/'+listKey;
 await run('prepare-sale',{saleKey:'s'},'sisventas/ventas/s');
 await run('save-materials',{listKey,decisions:[{index:0,include:true,existing:0,providerKey:'fixture',unitCost:20}]},list);
 await run('confirm',{listKey},list);
 const orderKey=f.get('sisventas/ventas/s/ordenesCompraIds/0');
 await finance(b.state);
 const before=structuredClone(b.state);
 a.equal(H.needsCoordinator(f.get),true);
 a.deepEqual(kinds,['prepare-sale','save-materials','confirm']);
 const order=before.sisventas.ordenes[orderKey];
 const request={orderKey,expectedRevision:order._svReadRevision,lines:[{index:0,quantity,expectedItem:order.items[0],unitCost:22,providerKey:'fixture',provider:'Proveedor ficticio'}]};
 await a.rejects(run('receipt',{orderKey,lines:[{index:0,quantity,unitCost:22,providerKey:'fixture'}]},'sisventas/ordenes/'+orderKey));
 a.equal(denied.length,1);a.deepEqual(b.state.sisventas,before.sisventas);
 return {before:F.normalizeRtdb(before),request};
}
const {open}=require('./helpers/oc-integral-sqlite.cjs'),{local}=require('./helpers/oc-durable-client.cjs');
const F=require('../cotizador/sale-financial-dependencies-model');
async function finance(state){
 const {patch}=await F.prepare({ventas:state.sisventas.ventas,gastos:{},ctaemp:{},comisiones_generacion:{},sv_commission_generation:{}},{generation:'demo-fin'});
 apply(state,patch);
}
for(const [quantity,mode] of [[1,"history"],[1,"absence"],[1,"overflow"],[1,"race"],[1,"partial"],[2,"full"]])test("F8 "+mode,async t=>{
 const {before,request}=await purchase(t,quantity);

 before.sisventas.config.stockFlow={schema:1,ready:true,cutId:'fixture-cut'};
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'f8-oc-'));
 const db=open(path.join(dir,'business.sqlite'),before),client=local(dir,true);
 t.after(()=>{store.close();db.close();client.close();fs.rmSync(dir,{recursive:true,force:true});});
 const identity={uid:'u',claims:{uid:'u'}},databaseId=require('./helpers/oc-durable-client.cjs').base,cutId='fixture-cut',current=()=>true;

 const Adapter=require('../js/core/purchase-order-receipt-adapter.v1'),Joint=require('../js/core/v4/receipt-joint');
 const store=require('../cotizador/purchase-receipt-sqlite-v4').open(path.join(dir,'business.sqlite'),databaseId);

 const missing='sv_client_accounts/v1/search/fixture_missing/entry';
 const canonical=require('../js/core/purchase-order-sale-projection.v1');
 // Two independent boundary probes. The operator scenarios use the original projection.
 const Projection=['absence','overflow'].includes(mode)?{create(){
  const project=canonical.create();
  return async input=>{
   const out=await project(input);
   if(mode==='absence')out.patch[missing]=null;
   else for(const key of Object.keys(out.patch))if(key.includes('/search/'))out.patch[key]='changed';
   return out;
  };
 }}:canonical;
 let omitted,targets;
 const port=require('../cotizador/purchase-receipt-conditional-provider-v4').create({
  Adapter,Joint,Projection,authenticatedActor:async()=>identity,databaseId,cutId,current,store,
  beforeApply:r=>{
   omitted=r.omitted;targets=r.targets;
   if(mode==='absence'){a.ok(omitted.includes(missing));a.equal(db.point(missing),null);db.mutate(missing,'concurrent');}
   if(mode==='race')db.mutate(omitted[0],'concurrent');
  }
 });
 let sends=0;
 const joint=require('../js/core/v4/receipt-joint').client(async intent=>{
  sends++;
  return port.send('receipt',intent);
 },q=>db.point('sv_purchase_receipt_origins/v1/'+q.operationId)).create({actor:identity,current,cutId});
 const adapter=require('../js/core/purchase-order-receipt-adapter.v1').create({...joint,current,databaseId,cutId,capture:()=>identity,
  operationId:()=>'receipt01',canReceive:current,pendingStorage:client.pendingStorage,readFresh:async p=>db.point(p),
  projectSale:Projection.create()});
 const handle=await adapter.prepare(request);
 const historyPath='sv_client_history/v1/state';
 if(mode==='history'){
  // Cost-only changes normally leave history unchanged. Force a valid revision
  // advance in this test process after the genuine history projection.
  const file=require.resolve('../cotizador/client-history-projections');
  const original=require(file);
  t.after(()=>{require.cache[file].exports=original;});
  require.cache[file].exports={...original,async augment(args){
   await original.augment(args);
   const old=await args.raw(historyPath);
   args.patch[historyPath]={...old,revision:old.revision+1};
  }};
 }
 if(['race','absence','overflow'].includes(mode)){
  await a.rejects(adapter.commit(handle));
  a.equal(sends,1);a.equal(db.count(),0);
  if(mode==='overflow'){a.equal(targets,undefined);a.deepEqual(db.load(),before);return;}
  a.ok(omitted.length>0);
  require('./helpers/purchase-order-receipt-persistence.fixture.cjs').set(before,mode==='absence'?missing:omitted[0],'concurrent');
  a.deepEqual(db.load(),before);return;
 }
 await adapter.commit(handle);
 const state=db.load(),d=state.sisventas;
 a.ok(targets.length<=256);a.ok(omitted.length+targets.length>256);a.equal(db.count(),1);a.equal(sends,1);a.ok(omitted.length>0);
 a.deepEqual(d.pagos,before.sisventas.pagos);a.deepEqual(d.clientes,before.sisventas.clientes);
 a.equal(d.ventas.s.clienteFbKey,'c');a.equal(d.ventas.s.costoTotal,40+2*quantity);
 a.equal(d.ordenes[request.orderKey].items[0].cantidadRecibida,quantity);
 a.equal(d.inventario_operativo.p0.general,quantity);a.equal(d.inventario_operativo.p0.enCompra,2-quantity);
 for(const totals of Object.values(state.sv_client_accounts.v1.totals))
  a.deepEqual([totals.totalCents,totals.paidCents,totals.balanceCents,totals.paymentRecords],[24200,24200,0,1]);
 const rebuilt=await createCoordinatedBackend(d);
 a.deepEqual(F.normalizeRtdb(state.sv_client_history.v1.sources),F.normalizeRtdb(rebuilt.state.sv_client_history.v1.sources));
 await finance(rebuilt.state);
 for(const field of ['sales','records'])a.deepEqual(state.sv_sale_financial_dependencies.v1[field],rebuilt.state.sv_sale_financial_dependencies.v1[field]);
 const p=omitted[0],old=db.point(p);
 t.diagnostic(JSON.stringify({quantity,kept:targets.length,omitted:omitted.length}));
 db.mutate(p,'late');
 await a.rejects(port.evidence('receipt',request.orderKey,'receipt01'));
 db.mutate(p,old);
 const proof=await port.evidence('receipt',request.orderKey,'receipt01');
 if(mode==='history'){
  const final=db.point(historyPath);
  a.equal(final.revision,before.sv_client_history.v1.state.revision+1);
  db.mutate(historyPath,{...final,revision:final.revision+1});
  let cleared=false;
  a.throws(()=>proof.clear(()=>{cleared=true;}));
  a.equal(cleared,false);
  db.mutate(historyPath,final);
 }
 a.equal((await adapter.resolve(request.orderKey)).status,'none');
 a.equal(sends,1);a.deepEqual(db.load(),state);
});
