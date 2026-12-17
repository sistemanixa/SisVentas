'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {fixture,set}=require('./helpers/purchase-order-receipt-persistence.fixture.cjs');
const {fixture:linked}=require('./purchase-order-sale-projection.test.cjs');
const Adapter=require('../js/core/purchase-order-receipt-adapter.v1');
const Projection=require('../js/core/purchase-order-sale-projection.v1');
const Joint=require('../js/core/v4/receipt-joint');
const Service=require('../cotizador/purchase-receipt-joint-v4');
async function setup(sale=false,change=()=>{},observe=null){
 const f=await fixture(),t=f.tree;
 if(!sale){
  const G=require('../cotizador/sale-delete-target-index');
  const sources=Object.fromEntries(G.roots.map(r=>[r,r==='sisventas/ordenes'?t.sisventas.ordenes:null]));
  const graph=await G.prepare(sources,{generation:'fixture-generation'});
  for(const [path,v] of Object.entries(graph.patch))set(t,path,v);
 }
 if(sale){
  const src=await linked(),marker=t.sisventas.config.stockFlow;
  Object.assign(t,structuredClone(src.state));
  set(t,'sisventas/config/stockFlow',marker);
  for(const c of src.changes){
   const [,domain,key]=c.path.split('/');
   if(domain!=='ventas')set(t,'sisventas/compras_resumen/'+domain+'/'+key,require('../js/core/operational-read-model').summary(domain,c.before));
  }
  f.request={orderKey:src.orderKey,expectedRevision:src.order._svReadRevision||0,lines:src.lines};
 }
 set(t,'sv_chat_roles/actor',{activo:true,rol:'administrativo'});
 set(t,'sv_permisos/administrativo',{indiceVersion:2,indiceRevision:4,indiceModulos:{ordenes:true},acciones:{ordenes:{registrarRecepcion:true}}});
 set(t,'sv_access_resets/actor',{version:8});
 const options={Adapter,Joint,Projection,readFresh:f.options.readFresh,now:f.options.now,
  authenticatedActor:async()=>({uid:'actor',claims:{uid:'actor',svAccessVersion:8}}),atomicCommit:f.options.compareAndUpdate};
 if(observe)options.readFresh=path=>observe(path,f);
 const confirm=Service.create(options);
 const port=Joint.client(async input=>{
  const wire=JSON.parse(JSON.stringify(input));
  a.deepEqual(Object.keys(wire).sort(),['expectedRevision','hash','lines','operationId','orderKey','stamp']);
  change(wire);
  return confirm(wire);
 },({operationId})=>f.options.readFresh('sv_purchase_receipt_origins/v1/'+operationId)).create({current:()=>true,actor:f.options.capture(),cutId:'fixture-cut'});
 const adapter=Adapter.create({...f.options,...port,projectSale:Projection.create()});
 return {f,t,adapter,options,run:async()=>adapter.commit(await adapter.prepare(f.request))};
}
for(const sale of [false,true])test('una confirmación, venta '+sale,async()=>{
 const {f,run}=await setup(sale);
 a.equal((await run()).status,'committed');
 a.equal(f.writes,1);
 a.equal(f.tree.sisventas.inventario_operativo.product.general,11);
 if(sale)for(const prefix of ['sisventas/ventas/','sv_sale_delete_relations/','sv_purchase_exterior_source_shapes/'])
  a.ok(Object.keys(f.patches[0]).some(p=>p.startsWith(prefix)));
});
for(const prefix of ['sv_permisos/','sv_access_resets/','sv_chat_roles/','sisventas/config/stockFlow','sisventas/inventario_operativo/','sisventas/ventas/','sv_sale_delete_relations/']){
 test('competencia final '+prefix,async()=>{
  const {f,run,t}=await setup(true);
  let expected;
  f.between(plan=>{
   const path=Object.keys(plan.preconditions).find(k=>k.startsWith(prefix));
   set(t,path,'changed');expected=structuredClone(t);
  });
  await a.rejects(run,{code:'SV_STOCK_WRITE_REJECTED'});
  a.ok(expected);a.deepEqual(t,expected);a.equal(f.writes,0);
 });
}
for(const [name,change] of Object.entries({uid:b=>b.uid='otro',patch:b=>b.patch={},cost:b=>b.lines[0].unitCost++,precision:b=>b.lines[0].quantity=0.001,hash:b=>b.hash='0'.repeat(64)})){
 test('rechaza '+name,async()=>{
  const {f,run}=await setup(false,change);
  await a.rejects(run,{code:'SV_STOCK_WRITE_REJECTED'});a.equal(f.attempts,0);
 });
}
test('acuse perdido',async()=>{
 const {f,adapter,run}=await setup(true);f.mode('lost');
 await a.rejects(run,{code:'SV_OC_RECEIPT_UNCONFIRMED'});
 a.equal((await adapter.resolve(f.request.orderKey)).status,'committed');a.equal(f.writes,1);a.equal(f.attempts,1);
});
test('sin puerto no se instala',()=>a.throws(()=>Service.create({readFresh:async()=>null,authenticatedActor:async()=>null,Adapter,Joint,Projection})));
test('sin cobertura de orden aislada no envía',async()=>{
 const {t,f,run}=await setup();
 set(t,require('../cotizador/sale-delete-target-index').ROOT+'/coverage',null);
 await a.rejects(run,{code:'SV_STOCK_WRITE_REJECTED'});a.equal(f.attempts,0);
});
async function reversal(){
 const s=await setup(),{t,f,run,options}=s;
 const receipt=await run();
 t.sv_permisos.administrativo.acciones.ordenes.anularRecepcion=true;
 const orderKey=f.orderKey;
 const body={operationId:'annul1',orderKey,expectedHash:require('../cotizador/sale-financial-dependencies-model').sourceDigest(t.sisventas.ordenes[orderKey]),
  declaration:{kind:'incorrect-entry',reason:'Ingreso duplicado por error',receiptIds:[receipt.operationId],
   quantities:[{index:0,quantity:1}],custody:'none-affected',priorEffect:'not-reversed'}};
 return {...s,body,cancel:Service.cancellation({...options,now:()=>300})};
}
test('anulación bajo declaración, acuse perdido y recuperación sin segundo descuento',async()=>{
 const {f,t,body,cancel,options}=await reversal();
 f.mode('lost');
 await a.rejects(cancel(body),/ACK lost/);
 const r=await Service.cancellation(options)(body);
 a.equal(r.status,'replay');a.equal(f.writes,2);
 a.equal(t.sisventas.inventario_operativo.product.general,10);
 a.equal(t.sisventas.compras_resumen.inventario_operativo.product.general,10);
 a.ok(f.patches[1][require('../cotizador/sale-delete-target-index').ROOT+'/coverage']);
});
test('revocación en anulación sin descuento',async()=>{
 const {f,t,body,cancel}=await reversal();
 f.between(()=>{t.sv_permisos.administrativo.acciones.ordenes.anularRecepcion=false;});
 await a.rejects(cancel(body),{code:'SV_OC_RECEIPT_CONFLICT'});
 a.equal(f.writes,1);a.equal(t.sisventas.inventario_operativo.product.general,11);
});
test('declaración no admite cantidades con tres decimales',async()=>{
 const {body,cancel,f}=await reversal();
 body.declaration.quantities[0].quantity=0.001;
 await a.rejects(cancel(body),/Declaración inválida/);a.equal(f.attempts,1);
});
test('acuse incorrecto queda pendiente hasta comprobar el mismo recibo',async()=>{
 const {f,adapter,run}=await setup();f.mode('empty-ack');
 await a.rejects(run,{code:'SV_OC_RECEIPT_UNCONFIRMED'});
 a.equal((await adapter.resolve(f.orderKey)).status,'committed');a.equal(f.attempts,1);
});

const Transport=require('../js/core/v4/receipt-transport');
const Endpoint=require('../cotizador/purchase-receipt-transport-v4');
async function wire(s=undefined){
 s??=await setup(true);
 const {f,options}=s;
 const databaseURL='https://synthetic.invalid',serviceOrigin='https://service.invalid';
 let live=true,calls=0;
 const user={uid:'actor',getIdToken:async()=>'synthetic'};
 const businessAuth=require('../cotizador/user-access').createBusinessAuth({
  verifyIdToken:async(value,revoked)=>{
   a.equal(value,'synthetic');a.equal(revoked,true);return {uid:'actor',svAccessVersion:8};
  }
 },{ref:path=>({get:async()=>({val:()=>s.t.sv_access_resets.actor})})});
 const config={...options,businessAuth,databaseURL};
 const handle=Endpoint.create(config);
 const root={fbApp:{options:{databaseURL}},fbDB:{},fbAuth:{currentUser:user},setTimeout,clearTimeout,
  fetch:async(url,request)=>{
   calls++;
   a.equal(new URL(url).origin,serviceOrigin);a.equal(request.redirect,'error');
   const input=JSON.parse(request.body);
   a.equal(input.intent.patch,undefined);a.equal(input.intent.uid,undefined);
   const reply=await handle({method:request.method,headers:{authorization:request.headers.Authorization}},new URL(url).pathname,input);
   return Response.json(reply.body,{status:reply.status});
  }};
 require('node:vm').runInNewContext(require('node:fs').readFileSync(require.resolve('../js/core/service-auth'),'utf8'),{window:root});
 const context={root,actor:user,cutId:'fixture-cut',database:root.fbDB,current:()=>live};
 const provider=Transport.create({databaseURL,serviceOrigin,readReceiptOrigin:({operationId})=>f.options.readFresh('sv_purchase_receipt_origins/v1/'+operationId)});
 const adapter=Adapter.create({...f.options,projectSale:Projection.create(),...provider.create(context)});
 return {...s,root,adapter,handle,config,send:provider.cancellation(context),get calls(){return calls;},
  retire:()=>{live=false;},run:async()=>adapter.commit(await adapter.prepare(f.request))};
}
test('transporte sesión y servicio con venta',async()=>{
 const w=await wire();a.equal((await w.run()).status,'committed');
 a.equal(w.calls,1);a.equal(w.f.writes,1);
});
test('pérdida de acuse en transporte no reenvía',async()=>{
 const w=await wire();w.f.mode('lost');
 await a.rejects(w.run,{code:'SV_OC_RECEIPT_UNCONFIRMED'});
 a.equal((await w.adapter.resolve(w.f.request.orderKey)).status,'committed');
 a.equal(w.calls,1);a.equal(w.f.writes,1);
});
test('cambio antes del envío no ejecuta solicitud',async()=>{
 const w=await wire();w.retire();await a.rejects(w.run,{code:'SV_STOCK_WRITE_REJECTED'});
 a.equal(w.calls,0);a.equal(w.f.writes,0);
});
test('conflicto final niega confirmación y no deja intención pendiente',async()=>{
 const w=await wire();w.f.between(()=>w.t.sv_access_resets.actor.version++);
 await a.rejects(w.run,{code:'SV_STOCK_WRITE_REJECTED'});
 a.equal((await w.adapter.resolve(w.f.request.orderKey)).status,'none');a.equal(w.f.writes,0);
});
test('declaración por transporte y repetición sin segundo descuento',async()=>{
 const w=await wire(await reversal());
 a.equal((await w.send(w.body)).status,'committed');
 a.equal((await w.send(w.body)).status,'replay');a.equal(w.f.writes,2);
});
test('base o corte ajenos bloqueados antes de confirmar',async()=>{
 const w=await wire(await reversal());
 const req={method:'POST',headers:{authorization:'Bearer synthetic'}};
 for(const delta of [{cutId:'foreign'},{databaseURL:'https://other.invalid'}]){
  const reply=await w.handle(req,'/v4/purchase/receipt/annul',{databaseURL:w.config.databaseURL,cutId:'fixture-cut',intent:w.body,...delta});
  a.equal(reply.status,409);
 }
 a.equal(w.f.attempts,1);
 a.throws(()=>Endpoint.create({...w.config,atomicCommit:null}));
});
test('acceso retirado en servidor no deja pendiente falso',async()=>{
 const w=await wire();w.t.sv_access_resets.actor.required=true;
 await a.rejects(w.run,{code:'SV_STOCK_WRITE_REJECTED'});
 a.equal(w.f.attempts,0);a.equal((await w.adapter.resolve(w.f.request.orderKey)).status,'none');
});
test('respuesta de otro intento no equivale a rechazo confirmado',async()=>{
 const w=await wire();
 w.root.fetch=async()=>Response.json({status:'rejected',action:'confirm',operationId:'other'},{status:409});
 await a.rejects(w.run,{code:'SV_OC_RECEIPT_UNCONFIRMED'});
 a.equal((await w.adapter.resolve(w.f.request.orderKey)).status,'unknown');a.equal(w.f.attempts,0);
});
test('sin identidad antes de enviar no crea solicitud',async()=>{
 const w=await wire();w.root.fbAuth.currentUser.getIdToken=async()=>{throw Error('retirada');};
 await a.rejects(w.run,{code:'SV_STOCK_WRITE_REJECTED'});a.equal(w.calls,0);
});
test('sesión de anulación recreada después de perder acuse en transporte',async()=>{
 const w=await wire(await reversal()),values=new Map();
 const storage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
 const create=()=>require('../js/core/v4/receipt-annul-session').create({
  databaseId:'synthetic_invalid',cutId:'fixture-cut',storage,operationId:()=>w.body.operationId,
  sendIntent:w.send,readFresh:w.options.readFresh,capture:w.f.options.capture,current:w.f.options.current});
 w.f.mode('lost');
 await a.rejects(create().submit(w.body),{code:'SV_OC_ANNUL_UNCONFIRMED'});
 a.equal(values.size,1);a.ok(![...values.values()][0].includes(w.body.declaration.reason));
 const result=await create().resolve(w.body.orderKey);
 a.equal(result.status,'committed');a.equal(result.operationId,w.body.operationId);
 a.equal(values.size,0);a.equal(w.calls,1);a.equal(w.f.writes,2);
 a.equal(w.t.sisventas.inventario_operativo.product.general,10);
});

for(const linkedOrder of [false,true]){
 test('Joint reads one order snapshot for planning and one fresh for commit, linked='+linkedOrder,async()=>{
  let reads=0;
  const x=await setup(linkedOrder,undefined,(path,f)=>{
   if(path==='sisventas/ordenes/'+f.request.orderKey)reads++;
   return f.options.readFresh(path);
  });
  a.equal((await x.run()).status,'committed');
  a.equal(x.f.writes,1);a.equal(reads,2);
 });
 test('Joint rejects an order-only change before final comparison, linked='+linkedOrder,async()=>{
  let reads=0;
  const x=await setup(linkedOrder,undefined,(path,f)=>{
   if(path==='sisventas/ordenes/'+f.request.orderKey&&++reads===2)f.tree.sisventas.ordenes[f.request.orderKey].observacion='concurrente';
   return f.options.readFresh(path);
  });
  await a.rejects(x.run,{code:'SV_STOCK_WRITE_REJECTED'});
  a.equal(x.f.writes,0);a.equal(x.t.sisventas.ordenes[x.f.request.orderKey].observacion,'concurrente');
  a.equal(x.t.sisventas.inventario_operativo.product.general,10);
 });
}
