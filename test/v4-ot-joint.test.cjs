'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const Adapter=require('../js/core/stock-clean-ot-adapter.v1');
const Client=require('../js/core/v4/ot-joint-session');
const Service=require('../cotizador/ot-joint-commit-v4');
const G=require('../cotizador/sale-delete-target-index');
const List=require('../cotizador/record-list-model');
const Op=require('../cotizador/operational-read-model');
const {get,set}=require('./helpers/purchase-order-receipt-persistence.fixture.cjs');
const path='sisventas/ordenes_trabajo/ot',sku='sisventas/inventario_operativo/product';
async function graph(t){return G.prepare(Object.fromEntries(G.roots.map(p=>[p,get(t,p)])),{generation:'joint-test'});}
async function setup(kind='delivery',now=()=>400){
 const t={},actor={uid:'actor',name:'Admin',role:'admin',permissionRevision:1,accessVersion:null};
 set(t,'sv_chat_roles/actor',{rol:'admin',activo:true});
 set(t,'sv_permisos/admin',{indiceVersion:2,indiceRevision:1,indiceModulos:{ordentrabajo:true},acciones:{ot:{entregarMateriales:true,rendirMateriales:true}}});
 set(t,'sisventas/config/stockFlow',{schema:1,ready:true,cutId:'cut'});
 const row={productoKey:'product',vendida:3,entregada:kind==='delivery'?0:2,instalada:0};
 if(kind==='returnReceived')row.devueltaPendiente=2;
 const original={id:'OT-1',stockFlowRevision:2,materiales:{0:row},firma:'intacta',ventaFbKey:'sale',eliminado:kind==='returnReceived'};
 set(t,path,original);set(t,'sisventas/listados_resumen/ordenes_trabajo/ot',List.summary('ordenes_trabajo',original));
 const stock={general:11,stockFlowRevision:2,_svReadRevision:5,_svReadOperation:'oc1',enCompra:1};
 set(t,sku,stock);set(t,'sisventas/compras_resumen/inventario_operativo/product',Op.summary('inventario_operativo',stock));
 set(t,'sisventas/productos/product',{service:false,unidad:'Unidad'});
 for(const [p,v] of Object.entries((await graph(t)).patch))set(t,p,v);
 const f={t,writes:0,attempts:0,between:()=>{},change:()=>{}};
 const readFresh=async p=>get(t,p),isService=(_,p)=>p.service;
 const confirm=Service.create({Adapter,readFresh,isService,now,authenticatedActor:async()=>actor,
  authorize:async({original})=>({allowed:original.id==='OT-1',closed:false}),atomicCommit:f.atomicCommit=async plan=>{
   f.attempts++;f.between(t);
   for(const [p,v]of Object.entries(plan.preconditions))if(!require('node:util').isDeepStrictEqual(get(t,p),v))
    throw Object.assign(Error('conflict'),{code:'SV_OT_JOINT_CONFLICT'});
   for(const [p,v] of Object.entries(plan.patch))set(t,p,v);
   f.writes++;if(f.lost)throw Error('ACK lost');
   return {committed:true,operationId:plan.operationId};
  }});
 const joint=Client.create(async intent=>{a.equal(intent.expectedPatch,undefined);f.change(intent);return confirm(intent);});
 const ports={joint,readFresh,isService,update:a.fail,current:x=>x===actor,capture:()=>actor,operationId:()=> 'op',now:()=>400};
 const api=Adapter.create(ports);f.ports=ports;f.api=api;
 f.run=async()=>api.save(await api.prepare({kind,otKey:'ot',expectedRevision:2}),[{rowKey:'0',productKey:'product',quantity:1}]);
 return f;
}
for(const kind of ['delivery','returnReceived'])test(kind+' original, espejo e índice en un envío',async()=>{
 const f=await setup(kind);await f.run();a.equal(f.writes,1);
 a.equal(get(f.t,sku).general,kind==='delivery'?10:12);
 a.equal(get(f.t,path).firma,'intacta');
 G.validateRecord(path,get(f.t,path),get(f.t,G.recordPath(path)));
 a.equal(get(f.t,G.ROOT+'/coverage').sourceAccumulator,(await graph(f.t)).coverage.sourceAccumulator);
});
for(const p of [sku,'sisventas/compras_resumen/inventario_operativo/product',path,'sisventas/listados_resumen/ordenes_trabajo/ot',G.CONFIG,G.ROOT+'/coverage',G.recordPath(path),'sv_permisos/admin','sisventas/config/stockFlow']){
 test('carrera '+p,async()=>{
  const f=await setup();let expected;
  f.between=t=>{set(t,p,null);expected=structuredClone(t);};
  await a.rejects(f.run,{code:'SV_STOCK_WRITE_REJECTED'});a.equal(f.attempts,1);a.equal(f.writes,0);a.deepEqual(f.t,expected);
 });
}
test('acuse perdido conserva una entrega',async()=>{
 const f=await setup();f.lost=true;await a.rejects(f.run,{code:'SV_STOCK_WRITE_UNCONFIRMED'});
 a.equal((await f.api.resolve({otKey:'ot'})).status,'committed');a.equal(f.writes,1);
});
test('huella distinta no se envía',async()=>{
 const f=await setup();f.change=b=>b.hash='0'.repeat(64);
 await a.rejects(f.run,{code:'SV_STOCK_WRITE_REJECTED'});a.equal(f.attempts,0);
});
test('sesión real de rendición sin movimiento de inventario',async()=>{
 const f=await setup('custody'),before=get(f.t,sku);
 const m=new Map(),sessionStorage={getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};
 const session=require('../js/core/stock-clean-ot-session.v1').create({...f.ports,sessionStorage,
  databaseURL:'https://fixture.invalid',readConfirmed:async()=>get(f.t,path)});
 const ot={...get(f.t,path),fbKey:'ot'},draft=structuredClone(ot);
 Object.assign(draft.materiales[0],{instalada:1,enTecnico:1});
 const result=await session.save(ot,draft,{kind:'custody'});
 a.equal(result.confirmed,true);a.equal(f.writes,1);a.deepEqual(get(f.t,sku),before);
 a.equal(m.size,0);G.validateRecord(path,get(f.t,path),get(f.t,G.recordPath(path)));
});
test('sin estado de relaciones no hay envío ni alternativa directa',async()=>{
 const f=await setup();set(f.t,G.CONFIG,null);
 await a.rejects(f.run,{code:'SV_STOCK_WRITE_REJECTED'});a.equal(f.attempts,0);
});
test('host → lifecycle → sesión → servicio → una confirmación conjunta sin update directo',async()=>{
 const f=await setup('delivery',Date.now),storage=new Map(),app={options:{databaseURL:'https://fixture.invalid'}};
 const user={uid:'actor',getIdTokenResult:async()=>({token:'fixture',claims:{}})};
 const root={currentUserUid:'actor',currentUser:'Admin',currentRole:'admin',PERMISOS_ROLES:{admin:{indiceRevision:1}},
  fbApp:app,fbDB:{app},fbAuth:{app,currentUser:user},fbUpdate:a.fail,fbRef:a.fail,crypto:{randomUUID:()=> 'op'},
  sessionStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
  SVOTFirebaseRead:require('../js/core/ot-firebase-read.v1'),SVStockCleanOTSession:require('../js/core/stock-clean-ot-session.v1'),
  fetch:async url=>Response.json(get(f.t,new URL(url).pathname.slice(1,-5)))};
 root.SVOTLifecycle=require('../js/modules/ot-lifecycle').create(root);
 const host=require('../js/core/ot-direct-host.v1');
 await a.rejects(host.install(root,{joint:f.ports.joint}),{code:'SV_OT_DIRECT_HOST'});
 await host.install(root,{expectedCutId:'cut',joint:f.ports.joint});
 const ot={...get(f.t,path),fbKey:'ot'},options={kind:'delivery'};
 const prepared=await root.SVOTLifecycle.prepare(ot,options);
 const result=await root.SVOTLifecycle.save(ot,{entregas:[{index:0,qty:1}]},{...options,prepared});
 a.equal(result.confirmed,true);a.equal(f.writes,1);a.equal(storage.size,0);
 G.validateRecord(path,get(f.t,path),get(f.t,G.recordPath(path)));
});
test('permiso revocado antes de derivar impide enviar',async()=>{
 const f=await setup();set(f.t,'sv_permisos/admin/acciones/ot/entregarMateriales',false);
 await a.rejects(f.run,{code:'SV_STOCK_WRITE_REJECTED'});a.equal(f.attempts,0);
});
test('espejo anterior incoherente no se repara de forma implícita',async()=>{
 const f=await setup();set(f.t,'sisventas/compras_resumen/inventario_operativo/product/enCompra',9);
 await a.rejects(f.run,{code:'SV_STOCK_WRITE_REJECTED'});a.equal(f.attempts,0);
});
test('sin transporte condicional no se fabrica un servicio',()=>{
 a.throws(()=>Service.create({Adapter,authenticatedActor:a.fail,authorize:a.fail,readFresh:a.fail,isService:a.fail}));
});
async function wire(){
 const f=await setup('delivery',Date.now),values=new Map(),app={options:{databaseURL:'https://demo.invalid'}};
 const readFresh=f.ports.readFresh;
 set(f.t,'sv_chat_directorio/actor',{nombre:'Admin'});
 set(f.t,'sisventas/ventas/sale',{total:42});
 for(const [p,v]of Object.entries((await graph(f.t)).patch))set(f.t,p,v);
 const user={uid:'actor',getIdToken:async()=>'synthetic',getIdTokenResult:async()=>({token:'synthetic',claims:{}})};
 const businessAuth=require('../cotizador/user-access').createBusinessAuth({verifyIdToken:async token=>{
  a.equal(token,'synthetic');return {uid:'actor'};
 }},{ref:p=>({get:async()=>({val:()=>get(f.t,p)})})});
 const reader=require('../js/core/ot-firebase-read.v1');
 const options={Adapter,businessAuth,databaseURL:app.options.databaseURL,isService:reader.isService,readFresh,
  readAsUser:async path=>f.denied?null:readFresh(path),atomicCommit:f.atomicCommit};
 const handle=require('../cotizador/ot-joint-transport-v4').create(options);
 f.calls=0;
 const root={document:new EventTarget(),isAuthenticated:true,currentUserUid:'actor',currentUser:'Admin',currentRole:'admin',
  PERMISOS_ROLES:{admin:{indiceRevision:1}},fbApp:app,fbDB:{app},fbAuth:{app,currentUser:user},
  fbUpdate:a.fail,fbRef:a.fail,crypto:{randomUUID:()=> 'op'},setTimeout,clearTimeout,
  SVV4Session:require('../js/core/v4/session'),SVOTDirectHost:require('../js/core/ot-direct-host.v1'),
  svCapturarContextoOperacion:()=>()=>true,permisoModulo:m=>m==='ordentrabajo',svPuedeLeerDominio:d=>d==='ordenesTrabajo',
  sessionStorage:{getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)},
  SVOTFirebaseRead:reader,SVStockCleanOTSession:require('../js/core/stock-clean-ot-session.v1'),
  fetch:async (url,request)=>{
   const u=new URL(url);
   if(request.method==='GET')return Response.json(get(f.t,u.pathname.slice(1,-5)));
   f.calls++;a.equal(u.origin,'https://service.invalid');a.equal(request.redirect,'error');
   const body=JSON.parse(request.body);f.change(body);
   const response=await handle({method:request.method,headers:{authorization:request.headers.Authorization}},u.pathname,body);
   if(f.wrong)response.body.operationId='other';
   return Response.json(response.body,{status:response.status});
  }};
 require('node:vm').runInNewContext(require('node:fs').readFileSync(require.resolve('../js/core/service-auth'),'utf8'),{window:root});
 root.SVOTLifecycle=require('../js/modules/ot-lifecycle').create(root);
 const provider=require('../js/core/v4/receipt-transport').create({databaseURL:app.options.databaseURL,serviceOrigin:'https://service.invalid'});
 await Client.install(root,{provider,cutId:'cut',confirmCut:async port=>(await port.readFresh('sisventas/config/stockFlow')).ready});
 const ot={...get(f.t,path),fbKey:'ot'},kind='delivery';
 f.root=root;f.values=values;
 f.send=()=>root.SVOTLifecycle.save(ot,{entregas:[{index:0,qty:1}]},{kind});
 f.resolve=()=>root.SVOTLifecycle.resolve(ot);
 return f;
}
test('transporte autenticado OT recalcula y confirma Graph y saldos',async()=>{
 const f=await wire();a.equal((await f.send()).confirmed,true);
 a.equal(f.calls,1);a.equal(f.writes,1);a.equal(get(f.t,sku).general,10);
 a.equal(get(f.t,G.ROOT+'/coverage').sourceAccumulator,(await graph(f.t)).coverage.sourceAccumulator);
});
for(const [name,mutate] of Object.entries({
 scope:f=>f.denied=true,db:f=>f.change=b=>b.databaseURL='other',cut:f=>f.change=b=>b.cutId='other',
 patch:f=>f.change=b=>b.intent.patch={},actor:f=>f.change=b=>b.intent.actor='different'
}))test('rechazo antes del envío físico: '+name,async()=>{
 const f=await wire();mutate(f);await a.rejects(f.send,{code:'SV_STOCK_WRITE_REJECTED'});
 a.equal(f.attempts,0);a.equal(f.values.size,0);a.equal(f.calls,1);
});
for(const mode of ['lost','wrong'])test('confirmación por lectura sin segundo POST '+mode,async()=>{
 const f=await wire();f[mode]=true;await a.rejects(f.send,{code:'SV_STOCK_WRITE_UNCONFIRMED'});
 a.equal((await f.resolve()).status,'committed');a.equal(f.calls,1);a.equal(f.writes,1);
});
test('cambio de sesión retira el envío',async()=>{
 const f=await wire();f.root.currentUserUid='other';await a.rejects(f.send);a.equal(f.calls,0);
});
for(const kind of ['delivery','returnReceived','custody'])test('revisiones coordinadas '+kind,async()=>{
 const f=await setup(kind),before=structuredClone(f.t);
 if(kind==='custody'){
  const h=await f.api.prepare({otKey:'ot',kind,expectedRevision:2});
  await f.api.save(h,[{rowKey:'0',productKey:'product',target:{instalada:1,enTecnico:1,devueltaPendiente:0,danada:0,faltante:0}}]);
 }else await f.run();
 const mirrors=['sisventas/listados_resumen/ordenes_trabajo/ot','sisventas/compras_resumen/inventario_operativo/product'];
 for(const p of [path,mirrors[0]]){
  a.equal(get(f.t,p).stockFlowRevision,3);a.equal(get(f.t,p)._svListRevision,1);a.equal(get(f.t,p)._svListOperation,'op');
 }
 for(const p of [sku,mirrors[1]]){
  if(kind==='custody'){a.deepEqual(get(f.t,p),get(before,p));continue;}
  a.equal(get(f.t,p).stockFlowRevision,3);a.equal(get(f.t,p)._svReadRevision,6);a.equal(get(f.t,p)._svReadOperation,'op');
 }
 a.equal(get(f.t,G.ROOT+'/coverage').revision,get(before,G.ROOT+'/coverage').revision+1);
});
test('Exterior marca cada original del cierre y sus resúmenes operativos',async()=>{
 const F=require('./helpers/purchase-exterior-volume-fixture.cjs')();
 const result=await F.build(F.create({rows:2}));
 a.equal(result.records.length,5);
 for(const record of result.records){
  const p=record.path,mirror=p.replace('sisventas/','sisventas/compras_resumen/');
  a.equal(result.patch[p+'/_svReadRevision'],record.beforeRevision+1);
  a.equal(result.patch[p+'/_svReadOperation'],result.intent.operationId);
  if(p.startsWith('sisventas/ventas/'))continue;
  a.equal(result.patch[mirror+'/_svReadRevision'],record.beforeRevision+1);
  if(p.includes('/inventario_operativo/')){
   a.equal(result.patch[p+'/stockFlowRevision'],2);a.equal(result.patch[mirror+'/stockFlowRevision'],2);
  }
 }
});
test('la recepción vinculada incrementa la revisión y cambia la huella al cambiar el costo',async()=>{
 const {changes}=await require('./purchase-order-sale-projection.test.cjs').fixture();
 const sale=changes.find(c=>c.path==='sisventas/ventas/sale');
 a.deepEqual([sale.before.costoTotal,sale.after.costoTotal],[14,16]);
 a.equal(sale.after._svReadRevision,(sale.before._svReadRevision??0)+1);
 a.notEqual(require('../cotizador/sale-financial-dependencies-model').sourceDigest(sale.before),
  require('../cotizador/sale-financial-dependencies-model').sourceDigest(sale.after));
});
