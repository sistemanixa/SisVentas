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
async function setup(kind='delivery',now=()=>400,seed){
 const t={},actor={uid:'actor',name:'Admin',role:'admin',permissionRevision:1,accessVersion:null};
 set(t,'sv_chat_roles/actor',{rol:'admin',activo:true});
 set(t,'sv_permisos/admin',{indiceVersion:2,indiceRevision:1,indiceModulos:{ordentrabajo:true},acciones:{ot:{entregarMateriales:true,rendirMateriales:true}}});
 set(t,'sisventas/config/stockFlow',{schema:1,ready:true,cutId:'cut'});
 const row={productoKey:'product',vendida:3,entregada:kind==='delivery'?0:2,instalada:0};
 if(kind==='returnReceived')row.devueltaPendiente=2;
 const original={id:'OT-1',stockFlowRevision:2,materiales:{0:row},firma:'intacta',ventaFbKey:'sale',eliminado:kind==='returnReceived'};
 if(seed)seed(original);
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
 const ports={joint,readFresh,isService,update:a.fail,current:x=>x===actor,capture:()=>actor,operationId:()=> 'op',now};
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
async function undoFixture(now=()=>400){
 const f=await setup('delivery',now,ot=>{
  ot.estado='en_curso';ot.tecnico='Persona ficticia';ot.audit=[{accion:'anterior'}];
  ot.materiales=[{...ot.materiales[0],costoUnitarioCompra:14,punit:37}];
 });
 await f.run();
 const storage=new Map();
 const session=()=>require('../js/core/stock-clean-ot-session.v1').create({...f.ports,
  sessionStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
  databaseURL:'https://fixture.invalid',readConfirmed:async()=>get(f.t,path),operationId:()=> 'undo1'});
 const ot={...get(f.t,path),fbKey:'ot'},save=(id='op')=>session().save(ot,{undoDelivery:id},{kind:'delivery'});
 return {f,storage,session,ot,save};
}
test('deshacer por ID sólo reintegra el neto y conserva el remito en auditoría',async()=>{
 const {f,save,ot}=await undoFixture();
 let sent;f.change=intent=>sent=intent.lines;
 const result=await save();
 a.deepEqual(sent,[{undoDelivery:'op'}]);
 const next=get(f.t,path);
 a.equal(result.confirmed,true);a.equal(f.writes,2);
 a.equal(next.materiales[0].entregada,0);a.equal(next.materiales[0].custodiaActiva,false);
 a.equal(next.materiales[0].costoUnitarioCompra,14);a.equal(next.materiales[0].punit,37);
 a.equal(next.audit.length,2);a.deepEqual(next.audit[1].remito,ot.remitosEntrega.op);
 a.equal(next.audit[1].reintegro,1);a.equal(next.audit[1].ajusteAnulado,0);
 a.equal(next.remitosEntrega?.op,undefined);
 for(const p of [sku,sku.replace('sisventas/','sisventas/compras_resumen/')]){
  const stock=get(f.t,p);a.equal(stock.general,11);a.equal(stock.enCompra,1);
  a.equal(stock.stockFlowRevision,4);a.equal(stock.reservado,undefined);
 }
 G.validateRecord(path,next,get(f.t,G.recordPath(path)));
 a.equal(get(f.t,G.ROOT+'/coverage').sourceAccumulator,(await graph(f.t)).coverage.sourceAccumulator);
 await a.rejects(save());a.equal(f.writes,2);
});
test('doble clic y acuse perdido: recuperar desde otra sesión de la misma pestaña sin reenvío',async()=>{
 const {f,save,ot,session,storage}=await undoFixture();
 f.lost=true;
 const results=await Promise.allSettled([save(),save()]);
 a.ok(results.every(x=>x.status==='rejected'));a.equal(f.writes,2);a.equal(f.attempts,2);
 a.equal(storage.size,1);await a.rejects(save(),{code:'SV_STOCK_WRITE_UNCONFIRMED'});
 const recovered=await session().resolve(ot);
 a.equal(recovered.confirmed,true);a.equal(recovered.ot.stockTransition.undoDelivery,'op');
 a.equal(storage.size,0);a.equal((await session().resolve(ot)).status,'none');
 a.equal(get(f.t,sku).general,11);a.equal(f.attempts,2);
});
for(const field of ['instalada','cantidadInstalada','devuelta','devueltaPendiente','enTecnico','danada','faltante']){
 test('deshacer rechaza evidencia de '+field,async()=>{
  const {f,save}=await undoFixture();
  set(f.t,path+'/materiales/0/'+field,1);
  const old=structuredClone(f.t);await a.rejects(save(),{code:'SV_STOCK_OT_REVIEW'});
  a.deepEqual(f.t,old);a.equal(f.attempts,1);
 });
}
test('sin confirmación conjunta o con otro ID no despacha',async()=>{
 const {f,save}=await undoFixture();
 await a.rejects(save('otro'));
 delete f.ports.joint;
 await a.rejects(save(),{code:'SV_STOCK_OT_REVIEW'});
 a.equal(f.attempts,1);
});
test('el cambio concurrente del saldo impide publicar la reversión completa',async()=>{
 const {f,save}=await undoFixture();let expected;
 f.between=t=>{set(t,sku+'/general',77);expected=structuredClone(t);};
 await a.rejects(save(),{code:'SV_STOCK_WRITE_REJECTED'});
 a.equal(f.writes,1);a.deepEqual(f.t,expected);
});
test('botón real, doble clic y pérdida del acuse con verificación desde la OT',async()=>{
 const {f,ot,storage}=await undoFixture(Date.now);
 f.lost=true;
 const dialogs=[],notes=[],tbody={innerHTML:''},root={
  otData:[ot],otActualId:'ot',currentRole:'admin',currentUserUid:'actor',currentUser:'Admin',
  PERMISOS_ROLES:{admin:{indiceRevision:1}},fbAuth:{currentUser:{uid:'actor'}},fbDB:{},
  fbApp:{options:{databaseURL:'https://fixture.invalid'}},crypto:{randomUUID:()=> 'undo-button'},
  sessionStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
  SVStockCleanOTSession:require('../js/core/stock-clean-ot-session.v1'),SVStockCleanOTPatch:require('../js/core/stock-clean-ot-patch.v1'),
  SVCommercialMoney:require('../js/core/commercial-money.v1'),tienePermiso:k=>k==='ot.entregarMateriales',
  fbRef:a.fail,fbUpdate:a.fail,svConfirm:async m=>{dialogs.push(m);return true;},notify:m=>notes.push(m)
 };
 root.SVOTLifecycle=require('../js/modules/ot-lifecycle').create(root);
 root.SVOTLifecycle.installDirect({...f.ports,accessVersion:()=>null});
 require('node:vm').runInNewContext(require('node:fs').readFileSync(require.resolve('../js/modules/ot-material-custody'),'utf8'),
  {window:root,document:{getElementById:id=>id==='ot-materiales'?tbody:null,body:{},documentElement:{}},requestAnimationFrame:()=>{}});
 root.otCustodiaRenderMateriales(ot);
 a.match(tbody.innerHTML,/Deshacer entrega/);
 await Promise.all([root.otCustodiaDeshacerEntrega(0),root.otCustodiaDeshacerEntrega(0)]);
 a.equal(dialogs.length,1);a.equal(f.writes,2,notes.join(' '));a.equal(storage.size,0);
 a.equal(ot.materiales[0].entregada,0);a.equal(ot.remitosEntrega?.op,undefined);
 a.equal(get(f.t,sku).general,11);a.doesNotMatch(tbody.innerHTML,/Deshacer entrega/);
 a.match(notes.at(-1),/Entrega deshecha/);
});
// Historical receipts predating the explicit adjustment breakdown.
for(const before of [0,2])test('remito previo de tres con regularización y saldo anterior '+before,async()=>{
 const {f,session}=await undoFixture();
 const original=get(f.t,path),proof=original.stockTransition;
 original.materiales[0].entregada=3;
 original.remitosEntrega.op.items[0].cantidad=3;
 Object.assign(proof.lines[0],{qty:3,prefix:3});proof.lines[0].after.entregada=3;
 proof.groups[0].total=3;
 Object.assign(proof.groups[0].stock,{beforeGeneral:before,afterGeneral:0});
 const inv={...get(f.t,sku),general:0};
 set(f.t,path,original);set(f.t,sku,inv);
 set(f.t,'sisventas/listados_resumen/ordenes_trabajo/ot',List.summary('ordenes_trabajo',original));
 set(f.t,'sisventas/compras_resumen/inventario_operativo/product',Op.summary('inventario_operativo',inv));
 for(const [p,v] of Object.entries((await graph(f.t)).patch))set(f.t,p,v);
 const result=await session().save({...original,fbKey:'ot'},{undoDelivery:'op'},{kind:'delivery'});
 a.equal(result.confirmed,true);a.equal(f.writes,2);
 a.equal(result.ot.audit.at(-1).ajusteAnulado,3-before);
 a.equal(result.ot.audit.at(-1).reintegro,before);
 a.deepEqual(get(f.t,sku),{...inv,general:before,stockFlowRevision:4,_svReadRevision:7,_svReadOperation:'undo1',
  stockTransition:{otKey:'ot',operationId:'undo1',group:0}});
 a.equal(result.ot.materiales[0].costoUnitarioCompra,14);
 a.equal(get(f.t,'sisventas/compras_resumen/inventario_operativo/product').general,before);
});
for(const [name,mutate] of [
 ['permisos',t=>set(t,'sv_permisos/admin/acciones/ot/entregarMateriales',false)],
 ['puntero',t=>set(t,sku+'/stockTransition/operationId','otra')],
 ['estado',t=>set(t,path+'/estado','completada')],
 ['remito',t=>set(t,path+'/remitosEntrega/op/items/0/cantidad',2)],
 ['origen',t=>set(t,path+'/ventaFbKey','ajena')],
 ['cantidad enviada',(_t,f)=>f.change=i=>i.lines[0].quantity=99],
 ['ajuste manipulado',t=>set(t,path+'/stockTransition/groups/0/stock/beforeGeneral',42)]
])test('deshacer bloqueado por '+name,async()=>{
 const {f,save}=await undoFixture();mutate(f.t,f);const prior=structuredClone(f.t);
 await a.rejects(save());a.deepEqual(f.t,prior);a.equal(f.attempts,1);
});
test('no se despacha si la pestaña no conserva el comprobante',async()=>{
 const {f,save,storage}=await undoFixture();storage.set=()=>{};
 await a.rejects(save(),{code:'SV_STOCK_WRITE_UNCONFIRMED'});
 a.equal(f.attempts,1);a.equal(get(f.t,sku).general,10);
});
test('sin rol de administrador la devolución del remito no sale del adaptador',async()=>{
 const {f,save}=await undoFixture();
 f.ports.capture().role='administrativo';
 await a.rejects(save(),{code:'SV_STOCK_OT_REVIEW'});a.equal(f.attempts,1);
});
for(const [balance,qty,left,adjust] of [[5,1,4,0],[0,1,0,1],[null,1,0,1],[2,3,0,1],[1,3,0,2]])test('Joint entrega '+qty+' desde '+balance+' y regulariza '+adjust,async()=>{
 const f=await setup('delivery',()=>400,x=>{x.estado='en_curso';});
 const mirror=sku.replace('sisventas/','sisventas/compras_resumen/');
 const inv=balance===null?null:{...get(f.t,sku),general:balance};
 set(f.t,sku,inv);set(f.t,mirror,inv&&Op.summary('inventario_operativo',inv));
 const h=await f.api.prepare({kind:'delivery',otKey:'ot',expectedRevision:2});
 await f.api.save(h,[{rowKey:'0',productKey:'product',quantity:qty}]);
 a.equal(f.writes,1);
 for(const p of [sku,mirror]){
  const row=get(f.t,p);a.equal(row.general,left);a.equal(row.enCompra,inv?.enCompra);
  a.equal(row.reservado,undefined);a.equal(row.stockFlowRevision,(inv?.stockFlowRevision??0)+1);
 }
 const ot=get(f.t,path);
 a.equal(ot.remitosEntrega.op.items[0].cantidad,qty);
 a.equal(ot.remitosEntrega.op.ajustesStock?.[0]?.regularizado??0,adjust);
 a.equal(ot.stockTransition.groups[0].stock.regularized??0,adjust);
 if(adjust){
  const patch=require('../js/core/stock-clean-ot-patch.v1');
  a.ok(patch.undoTarget(ot,'op','ot'));
  ot.remitosEntrega.op.ajustesStock[0].regularizado+=1;
  a.equal(patch.undoTarget(ot,'op','ot'),undefined);
 }
 a.equal(ot.materiales[0].entregada,qty);
 a.equal(get(f.t,'sisventas/ordenes'),null);
});
for(const bad of ['unavailable','one-sided','race'])test('Joint no infiere cero ante '+bad,async()=>{
 const f=await setup(),mirror=sku.replace('sisventas/','sisventas/compras_resumen/');
 set(f.t,sku,null);if(bad!=='one-sided')set(f.t,mirror,null);
 const api=Adapter.create({...f.ports,readFresh:p=>bad==='unavailable'&&p===sku?Promise.reject(Error('offline')):f.ports.readFresh(p)});
 let expected=structuredClone(f.t);
 if(bad==='race')f.between=t=>{set(t,sku,{general:5});expected=structuredClone(t);};
 await a.rejects(async()=>api.save(await api.prepare({kind:'delivery',otKey:'ot',expectedRevision:2}),[{rowKey:'0',productKey:'product',quantity:1}]));
 a.equal(f.writes,0);a.deepEqual(f.t,expected);
});

for(const scenario of ['ok','inactive','role','permission','reset','closed','stale','late-revocation','other-view','replay']){
 test('deshacer por transporte conjunto · '+scenario,async()=>{
  const {f,save}=await undoFixture();
  const databaseURL='https://fixture.invalid',uid='actor';
  set(f.t,'sv_chat_directorio/actor',{nombre:'Admin'});
  set(f.t,'sisventas/ventas/sale',{id:'venta-ficticia',total:90});
  for(const [p,v] of Object.entries((await graph(f.t)).patch))set(f.t,p,v);
  let intent;
  const initial=structuredClone(f.t);
  f.change=v=>{intent=structuredClone(v)};
  await save();
  const t=initial,readFresh=async p=>structuredClone(get(t,p));
  if(scenario==='inactive')t.sv_chat_roles.actor.activo=false;
  if(scenario==='role'){t.sv_chat_roles.actor.rol='administrativo';t.sv_permisos.administrativo=structuredClone(t.sv_permisos.admin);}
  if(scenario==='permission')t.sv_permisos.admin.acciones.ot.entregarMateriales=false;
  if(scenario==='reset')set(t,'sv_access_resets/actor',{required:true});
  if(scenario==='closed')set(t,path+'/estado','completada');
  let attempts=0,commits=0;
  const handle=require('../cotizador/ot-joint-transport-v4').create({
   databaseURL,Adapter,now:()=>intent.at,businessAuth:{verifyIdToken:async()=>({uid})},
   isService:f.ports.isService,readFresh,readAsUser:async p=>scenario==='other-view'?null:readFresh(p),
   atomicCommit:async plan=>{
    attempts++;
    if(scenario==='late-revocation')t.sv_permisos.admin.acciones.ot.entregarMateriales=false;
    if(scenario==='stale')set(t,sku+'/general',get(t,sku).general+1);
    for(const [p,v] of Object.entries(plan.preconditions))if(!require('node:util').isDeepStrictEqual(get(t,p),v))
     throw Object.assign(Error('stale'),{code:'SV_OT_JOINT_CONFLICT'});
    for(const p of ['sv_chat_roles/actor','sv_permisos/admin','sv_access_resets/actor',path,sku,'sisventas/ventas/sale','sisventas/compras_resumen/inventario_operativo/product'])
     a.ok(Object.hasOwn(plan.preconditions,p),p);
    for(const [p,v]of Object.entries(plan.patch))set(t,p,v);
    commits++;return {operationId:plan.operationId,committed:true};
   }
  });
  const request=()=>handle({method:'POST',headers:{authorization:'Bearer demo'}},'/v4/ot/materials',{databaseURL,cutId:intent.cutId,intent});
  const original=structuredClone(t),result=await request();
  if(['ok','replay'].includes(scenario)){
   a.equal(result.status,200);a.equal(get(t,sku).general,11);a.equal(get(t,path).stockTransition.kind,'undoDelivery');
   if(scenario==='replay'){const saved=structuredClone(t);a.equal((await request()).status,409);a.deepEqual(t,saved)}
   a.equal(attempts,1);a.equal(commits,1);
  }else{
   a.equal(result.status,409);a.equal(commits,0);a.equal(attempts,Number(['stale','late-revocation'].includes(scenario)));
   if(scenario==='late-revocation')original.sv_permisos.admin.acciones.ot.entregarMateriales=false;
   if(scenario==='stale')set(original,sku+'/general',get(original,sku).general+1);
   a.deepEqual(t,original);
  }
 });
}
test('deshacer no usa update SDK sin confirmación conjunta',async()=>{
 const {f}=await undoFixture(),prior=structuredClone(f.t),pending=new Map();
 let calls=0;
 const api=Adapter.create({...f.ports,joint:undefined,operationId:()=> 'undo1',databaseId:'demo',pendingStorage:{
  getItem:k=>pending.get(k)??null,setItem:(k,v)=>pending.set(k,v),removeItem:k=>pending.delete(k)
 },update:async()=>{calls++}});
 const handle=await api.prepare({otKey:'ot',kind:'delivery',expectedRevision:get(f.t,path).stockFlowRevision});
 await a.rejects(api.save(handle,[{undoDelivery:'op'}]),{code:'SV_STOCK_OT_REVIEW'});
 a.equal(calls,0);a.equal(pending.size,0);a.deepEqual(f.t,prior);
});
