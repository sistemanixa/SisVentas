'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createCoordinatedBackend}=require('./helpers/coordinated-backend.cjs');
const {coordinate}=require('./helpers/commercial-budget-port.cjs');
const {apply}=require('./helpers/labor-ui-flow.cjs');
const H=require('./helpers/f8-operator.cjs');
const Command=require('./helpers/f8-ot-commands.cjs');
const Graph=require('../cotizador/sale-delete-target-index');
const Provider=require('../cotizador/local-admin-delete-sqlite-v4');
const Adapter=require('../js/core/stock-clean-ot-adapter.v1');
const Session=require('../js/core/stock-clean-ot-session.v1');
const Joint=require('../js/core/v4/ot-joint-session');
const Service=require('../cotizador/ot-joint-commit-v4');
const storage=m=>({getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)});
const databaseURL='https://purchase-fixture.invalid/';

async function purchase(t,quantity){
 const row={cod:'P-0',productoFbKey:'p0',pid:'p0',desc:'Producto 0',qty:2,punit:100,sub:200,costoUnitarioCompra:20,costoTotalCompra:40,costoVersion:1,unidad:'Unidad'};
 const sale={cliente:'Cliente ficticio',id:'V-0001',total:242,subtotal:200,iva:42,conIva:true,totalPagado:242,estadoPago:'pago_total',fecha:'2026-11-04',clienteFbKey:'c',responsableUid:'u',items:[row]};
 const payment={ventaFbKey:'s',ventaId:sale.id,monto:242,medio:'Efectivo',fecha:sale.fecha,ts:Date.now()};
 const b=await createCoordinatedBackend({productos:{p0:{codigo:'P-0',nombre:'Producto 0'}},ventas:{s:sale},pagos:{p:payment}},{purchaseLabWithoutHistory:true});
 coordinate(b);H.seed(b);
 b.state.sv_permisos=require('../js/core/permission-index').build({admin:{bloqueados:[],permitidos:[]}});
 const transport={};
 const {f,kinds}=await H.connect(b,{exposeFunction(name,fn){transport[name]=fn;}},t);
 a.equal(H.needsCoordinator(f.get),false);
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
 await run('receipt',{orderKey,lines:[{index:0,quantity,unitCost:22,providerKey:'fixture'}]},'sisventas/ordenes/'+orderKey);
 a.deepEqual(kinds,['prepare-sale','save-materials','confirm','receipt']);
 a.deepEqual(f.errors,[]);a.deepEqual(b.get('sisventas/pagos/p'),payment);
 b.actor=await b.gateway.authorize({method:'POST',url:'/laboral/escritura',headers:{authorization:'Bearer fixture-token'}});
 Object.assign(b.state.sv_labor_config,{otLifecycleVersion:1,otDeliveryVersion:1});
 b.state.sisventas.config.stockFlow={schema:1,ready:true,cutId:'f8-clean-ot'};
 const otKey=await Command.create(b,{sale:'s'});
 const graph=await Graph.prepare(Object.fromEntries(Graph.roots.map(p=>[p,b.get(p)])),{generation:'f8-returns'});
 apply(b.state,graph.patch);
 return {tree:structuredClone(b.state),otKey,uid:b.actor.uid};
}

async function blocked(t,get,actor,review){
 const originals=Object.fromEntries(Provider.roots.map(p=>[p,get(p)??{}]));
 const authority=()=>({...actor,impersonating:false,canDeleteSale:true,canDeleteOT:true,canDeleteClient:true,
  canReverseStock:true,canReversePurchase:true,canReversePayment:true});
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'f8-partial-'));
 const options={directory,authority,settlementEvidence:()=>({physicalReturn:get('sisventas/ordenes_trabajo/'+originals['sisventas/ventas'].s.otId+'/stockTransition')})};
 let db;
 t.after(()=>{
  db?.close();
  if(path.dirname(directory)===path.resolve(os.tmpdir())&&path.basename(directory).startsWith('f8-partial-'))fs.rmSync(directory,{recursive:true});
 });
 db=await Provider.open({...options,seed:{kind:'v4-fictional',originals}});
 const start=db.inspect(),target={scope:'venta',saleKey:'s'};
 a.deepEqual(start.raw,originals);
 await a.rejects(db.prepare(target),{code:'SV_SALE_DELETE_ACTIVITY'});
 await a.rejects(db.prepare(target,{reverseSales:['s']}),{code:'SV_SALE_DELETE_STOCK_REVIEW'});
 // Una devolución física parcial no acredita reintegro al cliente ni devolución al proveedor.
 await a.rejects(db.prepareF8('s'),{code:'SV_LOCAL_DELETE_REVIEW',reason:review});
 a.deepEqual(db.inspect(),start);
 db.close();db=null;db=await Provider.open(options);
 a.deepEqual(db.inspect(),start);
}

for(const qty of [1,2])test('F8 · compra '+qty+'/2, instala una y devuelve una sin repetir tras perder acuse',async t=>{
 let {tree,otKey,uid}=await purchase(t,qty);
 const get=p=>structuredClone(p.split('/').reduce((o,k)=>o?.[k],tree)??null);
 const ot='sisventas/ordenes_trabajo/'+otKey,read=()=>({...get(ot),fbKey:otKey});
 const actor={uid,role:get('sv_chat_roles/'+uid+'/rol'),name:'Titular ficticio',permissionRevision:get('sv_permisos/admin/indiceRevision'),accessVersion:null};
 const writes=[],isService=require('../cotizador/ot-lifecycle-model').service,readFresh=async p=>get(p);
 const joint=Joint.create(Service.create({Adapter,isService,readFresh,authenticatedActor:async()=>actor,
  authorize:async({original,otKey:key,actor:user})=>({allowed:user.uid===uid&&key===otKey&&original.ventaFbKey==='s'&&user.role==='admin',closed:original.estado==='completada'}),
  atomicCommit:async({preconditions,patch,operationId})=>{
   for(const [p,v] of Object.entries(preconditions))a.deepEqual(get(p),v,p);
   const next=structuredClone(tree);apply(next,patch);tree=next;
   writes.push(operationId);return {committed:true,operationId};
  }}));
 let memory=new Map();
 const open=()=>Session.create({sessionStorage:storage(memory),databaseURL,capture:()=>actor,current:x=>x===actor,
  readFresh,readConfirmed:key=>readFresh('sisventas/ordenes_trabajo/'+key),operationId:()=>crypto.randomUUID(),isService,update:a.fail,
  joint:async input=>{
   const result=await joint(input);
   if(input.kind==='returnReceived')throw Error('Acuse perdido después del commit');
   return result;
  }});
 const domains=['ventas','pagos','ordenes','listas_materiales','comisiones','gastos','ctaemp','cobros_grupos'];
 const money=()=>Object.fromEntries(domains.map(k=>[k,get('sisventas/'+k)]));
 const before=money();
 a.deepEqual([before.ventas.s.totalPagado,before.ventas.s.costoTotal],[242,40+2*qty]);
 const stock=(general,rev)=>{
  for(const prefix of ['sisventas/','sisventas/compras_resumen/']){
   const row=get(prefix+'inventario_operativo/p0');
   a.deepEqual([row.general,row.enCompra,row.stockFlowRevision],[general,2-qty,rev]);
   a.equal(Object.hasOwn(row,'reservado'),false);
  }
 };
 stock(qty,1);
 let session=open();
 const delivery=await session.save(read(),{entregas:[{index:0,qty:2}]},{kind:'delivery'});
 a.equal(delivery.confirmed,true);stock(0,2);
 const receipts=read().remitosEntrega;
 a.deepEqual(Object.keys(receipts),[writes[0]]);
 a.deepEqual(receipts[writes[0]].ajustesStock,qty===2?undefined:[{productoKey:'p0',disponible:1,regularizado:1,entregado:2,saldo:0,sinRegistro:false}]);
 const inventory=()=>[get('sisventas/inventario_operativo'),get('sisventas/compras_resumen/inventario_operativo')];
 const delivered=inventory(),draft=read();
 Object.assign(draft.materiales[0],{instalada:1,devueltaPendiente:1});
 a.equal((await session.save(read(),draft,{kind:'custody'})).confirmed,true);
 a.deepEqual(inventory(),delivered);a.equal(read().custodiaRendida,true);
 const classified=structuredClone(tree);
 await a.rejects(session.save(read(),{undoDelivery:writes[0]},{kind:'delivery'}),{code:'SV_STOCK_OT_REVIEW'});
 a.deepEqual(tree,classified);a.equal(memory.size,0);a.equal(writes.length,2);
 const pending=read(),returned=read();
 Object.assign(returned.materiales[0],{devueltaPendiente:0,devuelta:1});
 await a.rejects(session.save(pending,returned,{kind:'return'}),error=>{
  a.equal(error.code,'SV_STOCK_WRITE_UNCONFIRMED');
  a.equal(error.cause?.message,'Acuse perdido después del commit');
  a.equal(error.operationId,writes[2]);
  return true;
 });
 a.equal(memory.size,1);a.equal(writes.length,3);stock(1,3);
 tree=JSON.parse(JSON.stringify(tree));memory=new Map([...memory]);session=open();
 const after=structuredClone(tree);
 await a.rejects(session.prepare(read(),{kind:'return'}),{code:'SV_STOCK_WRITE_UNCONFIRMED'});
 const ack=await session.resolve(pending);
 a.deepEqual([ack.status,ack.confirmed,ack.operationId,memory.size],['committed',true,writes[2],0]);
 const row=ack.ot.materiales[0];
 a.deepEqual([row.entregada,row.instalada,row.devueltaPendiente,row.devuelta,ack.ot.custodiaRendida],[2,1,0,1,true]);
 a.deepEqual(ack.ot.remitosEntrega,receipts);
 a.deepEqual(ack.ot.stockTransition.kind,'returnReceived');
 a.equal(get('sisventas/inventario_operativo/p0/stockTransition/operationId'),ack.operationId);
 a.equal(get('sisventas/compras_resumen/inventario_operativo/p0/_svReadOperation'),ack.operationId);
 Graph.validateRecord(ot,get(ot),get(Graph.recordPath(ot)));
 a.deepEqual(get('sisventas/listados_resumen/ordenes_trabajo/'+otKey),require('../cotizador/record-list-model').summary('ordenes_trabajo',get(ot)));
 a.deepEqual(await session.resolve(read()),{status:'none'});
 await a.rejects(session.save(pending,returned,{kind:'return'}),{code:'SV_STOCK_OT_REVIEW'});
 a.deepEqual(tree,after);a.equal(writes.length,3);stock(1,3);a.deepEqual(money(),before);
 await blocked(t,get,actor,qty===1?'receipt':'custody-proof');
});
