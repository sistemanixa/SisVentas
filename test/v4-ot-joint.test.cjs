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
 const original={id:'OT-1',estado:'en_curso',stockFlowRevision:2,materiales:{0:row},firma:'intacta',ventaFbKey:'sale',eliminado:kind==='returnReceived'};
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
   f.attempts++;f.between(t,plan);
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

function seedLargeAck(ot){
 const size=v=>Buffer.byteLength(JSON.stringify(v));
 ot.notasTecnico=[{foto:'data:image/jpeg;base64,'}];
 ot.notasTecnico[0].foto+='A'.repeat(1389483-size(ot.notasTecnico));
 ot.materiales[0].detalle='';ot.materiales[0].detalle='m'.repeat(896-size(ot.materiales));
 ot.observaciones='';ot.observaciones='n'.repeat(1403315-size(ot));
 a.equal(size(ot),1403315);
}
async function pendingDelivery(){
 const f=await setup('delivery',()=>1800000000000,seedLargeAck);
 const store=new Map(),sessionStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
 const ot={...get(f.t,path),fbKey:'ot'},reads=[];
 const readFresh=async p=>{
  const value=await f.ports.readFresh(p);
  reads.push([p,Buffer.byteLength(JSON.stringify(value))]);
  await f.intercept?.(p);
  return value;
 };
 const open=(overrides={})=>require('../js/core/stock-clean-ot-session.v1').create({
  ...f.ports,readFresh,sessionStorage,databaseURL:'https://fixture.invalid',readConfirmed:()=>readFresh(path),...overrides});
 f.lost=true;
 await a.rejects(open().save(ot,{entregas:[{index:0,qty:1}]},{kind:'delivery'}),{code:'SV_STOCK_WRITE_UNCONFIRMED'});
 a.equal(f.writes,1);a.equal(store.size,1);reads.length=0;
 return {f,ot,open,reads,store};
}
for(const mode of ['document','receipt'])test('OT ACK aislado '+mode,async t=>{
 const {f,ot,open,reads,store}=await pendingDelivery();
 set(f.t,path+'/notasTecnico/0/foto','N'+ot.notasTecnico[0].foto.slice(1));
 const session=open();
 const result=mode==='document'?await session.resolve(ot):await session.resolveReceipt(ot.fbKey);
 a.equal(result.status,'committed');a.equal(result.operationId,'op');
 a.equal(store.size,0);a.equal(f.writes,1);a.equal(f.attempts,1);
 a.equal(get(f.t,sku).general,10);
 a.equal(reads.length,2);
 t.diagnostic(JSON.stringify({mode,reads,bytes:reads.reduce((s,[,n])=>s+n,0)}));
 if(mode==='document'){
  a.deepEqual(result.ot,{...get(f.t,path),fbKey:'ot'});
  a.notDeepEqual(result.ot.notasTecnico,ot.notasTecnico);
 }else{
  a.deepEqual(result,{status:'committed',operationId:'op',requiresRefresh:true});
  a.deepEqual(reads.map(([p])=>p),[path+'/stockTransition',sku+'/stockTransition']);
  a.equal((await session.resolveReceipt('ot')).status,'none');
  a.equal(reads.length,2);
 }
});
for(const mode of ['pointer','certificate','denied','retired','base','actor'])test('OT ACK aislado conserva pendiente '+mode,async()=>{
 const {f,open,store}=await pendingDelivery(),saved=[...store];
 let active=true;
 const actor=f.ports.capture();
 const opts={current:x=>active&&x===actor};
 if(mode==='base')opts.databaseURL='https://other.invalid';
 if(mode==='actor'){opts.capture=()=>({uid:'other'});opts.current=x=>x.uid==='other';}
 if(mode==='pointer')set(f.t,sku+'/stockTransition/operationId','new');
 if(mode==='certificate')set(f.t,path+'/stockTransition/afterOTRevision',77);
 f.intercept=p=>{
  if(mode==='denied')throw Error('denied');
  if(mode==='retired'&&p.startsWith(sku+'/'))active=false;
 };
 const attempt=open(opts).resolveReceipt('ot');
 if(mode==='denied'||mode==='retired')await a.rejects(attempt,mode==='denied'?/denied/:{code:'SV_STOCK_SESSION'});
 else a.equal((await attempt).status,['base','actor'].includes(mode)?'none':'unknown');
 a.deepEqual([...store],saved);a.equal(f.attempts,1);a.equal(f.writes,1);
});
test('OT ACK aislado no consume un intento sin punteros',async()=>{
 const {open,store}=await pendingDelivery();
 const [k,raw]=[...store][0],intent=JSON.parse(raw);
 intent.expected.pointers={};
 store.set(k,JSON.stringify(intent));
 const saved=[...store];
 a.equal((await open().resolveReceipt('ot')).status,'unknown');
 a.deepEqual([...store],saved);
});
test('ACK de entrega · corruptos se conservan sin lecturas ni envío',async t=>{
 const {open,store,reads,f}=await pendingDelivery(),[[k,original]]=[...store];
 const cases={
  broken:()=>'{',empty:()=>'',nil:()=> 'null',nonobject:()=> 'false',
  duplicated:()=>original.replace('{','{"operationId":"foreign",'),
  id:v=>{v.operationId='bad/key';},uid:v=>{v.expected.certificate.authority.uid='other';},
  extra:v=>{v.extra=true;},cut:v=>{delete v.expected.certificate.cutId;},
  rev:v=>{v.expected.certificate.afterOTRevision='3';},
  lines:v=>{v.expected.certificate.lines=null;},
  group:v=>{v.expected.certificate.groups[0]=null;},
  product:v=>{v.expected.certificate.groups[0].productKey='other';},
  pointer:v=>{v.expected.pointers.product=null;},
  unsafe:v=>{v.expected.pointers.constructor={};},
  missing:v=>{v.expected.pointers={};},
  alien:v=>{v.expected.pointers.product.operationId='other';},
  other:v=>{v.expected.certificate.kind='undoDelivery';}
 };
 for(const [name,modify] of Object.entries(cases))await t.test(name,async()=>{
  const v=JSON.parse(original),bad=modify(v)??JSON.stringify(v);
  reads.length=0;store.set(k,bad);
  a.equal((await open().resolveReceipt('ot')).status,'unknown');
  a.equal(store.get(k),bad);a.equal(reads.length,0);a.equal(f.attempts,1);
 });
 store.set(k,original);
 a.equal((await open().resolveReceipt('ot')).status,'committed');
 a.equal(store.size,0);
});
test('ACK de entrega · un solo actor y una sola lectura local inicial',async()=>{
 const {open,f,store}=await pendingDelivery();
 let captures=0,gets=0;
 const sessionStorage={getItem:k=>{gets++;return store.get(k)??null;},setItem:a.fail,removeItem:k=>store.delete(k)};
 f.intercept=p=>{if(p===path+'/stockTransition')a.equal(gets,1);};
 const r=await open({sessionStorage,capture:()=>{captures++;return f.ports.capture();}}).resolveReceipt('ot');
 a.equal(captures,1);a.equal(r.status,'committed');a.equal(store.size,0);
});
test('ACK de entrega · intento reemplazado por JSON roto durante último GET',async()=>{
 const {open,f,store}=await pendingDelivery(),[k]=store.keys();
 f.intercept=p=>{if(p.startsWith(sku+'/'))store.set(k,'{');};
 a.equal((await open().resolveReceipt('ot')).status,'unknown');
 a.equal(store.get(k),'{');a.equal(f.writes,1);
});
test('ACK de entrega · retiro durante lectura local no consume ni consulta',async()=>{
 const {open,store,reads}=await pendingDelivery();
 let live=true;
 const sessionStorage={getItem:k=>{live=false;return store.get(k);},setItem:a.fail,removeItem:a.fail};
 await a.rejects(open({sessionStorage,current:()=>live}).resolveReceipt('ot'),{code:'SV_STOCK_SESSION'});
 a.equal(store.size,1);a.equal(reads.length,0);
});
for(const mode of ['unavailable','remove','retired'])test('ACK de entrega · storage '+mode,async()=>{
 const {open,store,reads}=await pendingDelivery(),saved=[...store];
 let active=true,n=0;
 const sessionStorage={
  getItem(k){
   if(mode==='unavailable')throw Error('storage');
   if(++n===2&&mode==='retired')active=false;
   return store.get(k)??null;
  },
  setItem:a.fail,removeItem(){if(mode==='remove')throw Error('storage');a.fail('unexpected removal');}
 };
 const pending=open({sessionStorage,current:()=>active}).resolveReceipt('ot');
 if(mode==='retired')await a.rejects(pending,{code:'SV_STOCK_SESSION'});
 else a.equal((await pending).status,'unknown');
 a.equal(reads.length,mode==='unavailable'?0:2);
 a.deepEqual([...store],saved);
});
test('ACK de entrega · el adaptador también recupera en memoria sin storage',async()=>{
 const f=await setup();f.lost=true;
 await a.rejects(f.run,{code:'SV_STOCK_WRITE_UNCONFIRMED'});
 a.deepEqual(await f.api.resolveReceipt('ot'),{status:'committed',operationId:'op',requiresRefresh:true});
 a.deepEqual(await f.api.resolveReceipt('ot'),{status:'none'});
 a.equal(f.attempts,1);
});
// Optional protocol experiment only. One authorized full snapshot supplies
// both the projection and its notes commitment. No HTTP route installed.
for(const scenario of ['same','changed','removed','wrongHash','wrongOperation','pointer'])test('OT ACK proyección '+scenario,async t=>{
 const {f,ot,open,reads,store}=await pendingDelivery(),saved=[...store];
 if(scenario==='changed')set(f.t,path+'/notasTecnico/0/foto','B'+ot.notasTecnico[0].foto.slice(1));
 if(scenario==='removed')set(f.t,path+'/notasTecnico',null);
 if(scenario==='pointer')set(f.t,sku+'/stockTransition/operationId','later');
 const digest=v=>require('node:crypto').createHash('sha256').update(JSON.stringify(v)).digest('hex');
 const notes=structuredClone(ot.notasTecnico);
 const scope=['demo','actor','cut','ot','op'];
 const hash=digest([...scope,notes]);
 let returned=0,upstream=0;
 const readConfirmed=async(key,op)=>{
  const fresh=await f.ports.readFresh(path);
  upstream=Buffer.byteLength(JSON.stringify(fresh));
  const matched=Object.hasOwn(fresh,'notasTecnico')&&digest([...scope,fresh.notasTecnico])===hash;
  const reply={scope:[...scope],fresh,reuse:matched?hash:null};
  if(matched)delete fresh.notasTecnico;
  if(scenario==='wrongHash')reply.reuse='0'.repeat(64);
  if(scenario==='wrongOperation')reply.scope[4]='another';
  returned=Buffer.byteLength(JSON.stringify(reply));
  if(digest(reply.scope)!==digest(['demo','actor','cut',key,op]))throw Error('scope');
  if(reply.reuse!==null){
   if(reply.reuse!==hash||Object.hasOwn(fresh,'notasTecnico'))throw Error('notes');
   fresh.notasTecnico=notes;
  }
  return fresh;
 };
 const attempt=open({readConfirmed}).resolve(ot);
 if(scenario.startsWith('wrong'))await a.rejects(attempt,/scope|notes/);
 else if(scenario==='pointer')a.equal((await attempt).status,'unknown');
 else{
  const result=await attempt;
  a.equal(result.confirmed,true);
  a.deepEqual(result.ot,{...get(f.t,path),fbKey:'ot'});
  a.equal(store.size,0);
  a.equal(reads.length,1);
  t.diagnostic(JSON.stringify({scenario,upstream,returned,pointer:reads[0][1],downstream:returned+reads[0][1]}));
  if(scenario==='same')a.ok(returned<20000);
 }
 if(scenario.startsWith('wrong')||scenario==='pointer')a.deepEqual([...store],saved);
 a.equal(f.writes,1);a.equal(f.attempts,1);
});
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
async function wire(seed,observe=()=>{},httpTest,trial){
 const point=(stage,p)=>{
  const value=get(f.t,p);
  observe(stage,p,value);
  return value;
 };
 const f=await setup('delivery',Date.now,seed),values=new Map(),app={options:{databaseURL:'https://demo.invalid'}};
 const readFresh=async p=>f.omitPoint===p?undefined:point('provider',p);
 set(f.t,'sv_chat_directorio/actor',{nombre:'Admin'});
 set(f.t,'sisventas/ventas/sale',{total:42});
 for(const [p,v]of Object.entries((await graph(f.t)).patch))set(f.t,p,v);
 const user={uid:'actor',getIdToken:async()=>'synthetic',getIdTokenResult:async()=>({token:'synthetic',claims:{}})};
 const businessAuth=require('../cotizador/user-access').createBusinessAuth({verifyIdToken:async token=>{
  a.equal(token,'synthetic');return {uid:'actor'};
 }},{ref:p=>({get:async()=>({val:()=>point('auth',p)})})});
 const reader=require('../js/core/ot-firebase-read.v1');
 const options={Adapter,businessAuth,databaseURL:app.options.databaseURL,isService:reader.isService,readFresh,
  readAsUser:async p=>f.denied?null:point('user',p),atomicCommit:plan=>{
   f.plan=plan;
   return f.atomicCommit(plan);
  }};
 const handle=require('../cotizador/ot-joint-transport-v4').create(options);
 if(httpTest)f.http=await localMaterials(httpTest,handle);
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
   if(request.method==='GET'&&f.badRead?.path===u.pathname.slice(1,-5))return f.badRead.respond();
   if(request.method==='GET')return Response.json(point(f.calls?'recovery':'client',u.pathname.slice(1,-5)));
   f.calls++;a.equal(u.origin,'https://service.invalid');a.equal(request.redirect,'error');
   if(f.http){
    a.equal(u.href,'https://service.invalid/v4/ot/materials');
    a.equal(request.method,'POST');
    a.equal(request.headers.Authorization,'Bearer synthetic');
    f.payload=request.body;
    const result=await f.http.send(f.payload,request.headers.Authorization,request.signal);
    return Response.json(result.body,{status:result.status});
   }
   const body=JSON.parse(request.body);f.change(body);
   const response=await handle({method:request.method,headers:{authorization:request.headers.Authorization}},u.pathname,body);
   if(f.wrong)response.body.operationId='other';
   return Response.json(response.body,{status:response.status});
  }};
 require('node:vm').runInNewContext(require('node:fs').readFileSync(require.resolve('../js/core/service-auth'),'utf8'),{window:root});
 root.SVOTLifecycle=require('../js/modules/ot-lifecycle').create(root);
 const provider=require('../js/core/v4/receipt-transport').create({databaseURL:app.options.databaseURL,serviceOrigin:'https://service.invalid'});
 const install={provider,verifyCoverage:require('./helpers/ot-coverage-ram.cjs'),cutId:'cut',confirmCut:async port=>(await port.readFresh('sisventas/config/stockFlow')).ready};
 if(trial===undefined)await Client.install(root,install);
 else await installAbsentTrial(root,install,trial);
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
function mountUndo(f,ot,storage){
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
 return {root,dialogs,notes,tbody};
}
test('botón real, doble clic y pérdida del acuse con verificación desde la OT',async()=>{
 const {f,ot,storage}=await undoFixture(Date.now);
 f.lost=true;
 const {root,dialogs,notes,tbody}=mountUndo(f,ot,storage);
 a.match(tbody.innerHTML,/Deshacer entrega/);
 await Promise.all([root.otCustodiaDeshacerEntrega(0),root.otCustodiaDeshacerEntrega(0)]);
 a.equal(dialogs.length,1);a.equal(f.writes,2,notes.join(' '));a.equal(storage.size,0);
 a.equal(ot.materiales[0].entregada,0);a.equal(ot.remitosEntrega?.op,undefined);
 a.equal(get(f.t,sku).general,11);a.doesNotMatch(tbody.innerHTML,/Deshacer entrega/);
 a.match(notes.at(-1),/Entrega deshecha/);
});
// Synthetic persisted history. Legacy receipts predate the adjustment breakdown.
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

async function several(now=()=>400){
 const f=await setup('delivery',now,original=>{
  original.estado='en_curso';original.tecnico='Técnica ficticia';original.audit=[];
  original.materiales=['product','product','second'].map((productoKey,i)=>({
   productoKey,cod:'FIC-'+i,vendida:5,entregada:0,instalada:0,costoUnitarioCompra:14+i,punit:37+i
  }));
 });
 const sku2='sisventas/inventario_operativo/second',inv={...get(f.t,sku),general:8};
 set(f.t,sku2,inv);set(f.t,sku2.replace('sisventas/','sisventas/compras_resumen/'),Op.summary('inventario_operativo',inv));
 set(f.t,'sisventas/productos/second',{service:false,unidad:'m'});
 set(f.t,'sisventas/productos/product',{service:false,unidad:'m'});
 const storage=new Map(),read=()=>({...get(f.t,path),fbKey:'ot'});
 const session=id=>require('../js/core/stock-clean-ot-session.v1').create({...f.ports,
  sessionStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
  databaseURL:'https://fixture.invalid',readConfirmed:async()=>get(f.t,path),operationId:()=>id});
 const save=(id,draft,original=read())=>session(id).save(original,draft,{kind:'delivery'});
 const undo=(id,source=read())=>save('undo-'+id,{undoDelivery:id},source);
 await save('first',{entregas:[{index:0,qty:1.25},{index:1,qty:0.75},{index:2,qty:1}]});
 await save('next',{entregas:[{index:0,qty:0.5},{index:2,qty:0.5}]});
 return {f,read,sku2,storage,session,save,undo};
}
for(const id of ['first','next'])test('remitos superpuestos por ID, tres filas y dos SKU, primero '+id,async()=>{
 const {f,read,sku2,undo,save}=await several(),other=id==='first'?'next':'first';
 const money=()=>read().materiales.map(x=>[x.punit,x.costoUnitarioCompra]),prices=money();
 const balance=()=>[sku,sku2].map(p=>get(f.t,p).general);
 a.deepEqual(balance(),[8.5,6.5]);
 const old=read();await undo(id);
 a.deepEqual(balance(),id==='first'?[10.5,7.5]:[9,7]);
 a.deepEqual(read().materiales.map(x=>x.entregada),id==='first'?[0.5,0,0.5]:[1.25,0.75,1]);
 a.equal(read().custodiaIniciada,true);a.equal(read().materiales[0].custodiaActiva,true);
 a.deepEqual(Object.keys(read().remitosEntrega),[other]);
 a.deepEqual(money(),prices);a.equal(f.writes,3);
 await a.rejects(undo(id,old));await a.rejects(undo(id));a.equal(f.writes,3);
 await undo(other);
 a.deepEqual(balance(),[11,8]);a.equal(read().custodiaIniciada,false);
 a.deepEqual(read().materiales.map(x=>x.entregada),[0,0,0]);a.deepEqual(money(),prices);
 a.deepEqual(read().audit.map(x=>x.remito.id),[id,other]);a.equal(f.writes,4);
 for(const p of [sku,sku2])a.deepEqual(get(f.t,p.replace('sisventas/','sisventas/compras_resumen/')),Op.summary('inventario_operativo',get(f.t,p)));
 a.equal(get(f.t,G.ROOT+'/coverage').sourceAccumulator,(await graph(f.t)).coverage.sourceAccumulator);
 await save('third',{entregas:[{index:1,qty:1}]});a.equal(read().remitosEntrega.third.numero,'RE-OT-1-3');
});
test('dos pulsaciones y pérdida de acuse: comprobante y todos los punteros en la sesión recreada',async()=>{
 const {f,undo,session,storage,read,sku2}=await several();f.lost=true;
 const both=await Promise.allSettled([undo('first'),undo('first')]);
 a.ok(both.every(x=>x.status==='rejected'));a.equal(f.writes,3);a.equal(storage.size,1);
 const pointer=get(f.t,sku2+'/stockTransition');set(f.t,sku2+'/stockTransition',null);
 a.equal((await session('other').resolve(read())).status,'unknown');a.equal(storage.size,1);
 set(f.t,sku2+'/stockTransition',pointer);
 const result=await session('other').resolve(read());
 a.equal(result.confirmed,true);a.equal(result.ot.stockTransition.undoDelivery,'first');
 a.equal(storage.size,0);a.equal(f.writes,3);a.equal(get(f.t,sku2).general,7.5);
});
for(const [label,field,value] of [
 ['falta el comprobante','remitosEntrega/first/stockProof',null],
 ['instalación en segunda fila','materiales/1/instalada',0.25],
 ['pendiente en tercer renglón','materiales/2/devueltaPendiente',0.5],
 ['índice repetido','remitosEntrega/first/items/1/index',0],
 ['cantidad discordante','remitosEntrega/first/items/2/cantidad',2],
 ['otro corte','remitosEntrega/first/stockProof/cutId','otro'],
 ['otra venta','remitosEntrega/first/items/1/ventaFbKey','otra']
])test('bloqueo íntegro: '+label,async()=>{
 const {f,undo}=await several();set(f.t,path+'/'+field,value);
 const prior=structuredClone(f.t);
 await a.rejects(undo('first'),{code:'SV_STOCK_OT_REVIEW'});
 a.deepEqual(f.t,prior);a.equal(f.attempts,2);
});
test('VM exige ID si dos remitos empiezan en la misma fila y confirma sólo el elegido',async()=>{
 const {f,storage,read}=await several(Date.now),ot=read();
 const {root,dialogs,notes,tbody}=mountUndo(f,ot,storage);
 a.equal((tbody.innerHTML.match(/data-remito=/g)||[]).length,2);
 a.match(tbody.innerHTML,/data-remito="first"/);a.match(tbody.innerHTML,/data-remito="next"/);
 await root.otCustodiaDeshacerEntrega(0);
 await root.otCustodiaDeshacerEntrega(0,'inexistente');
 a.equal(dialogs.length,0);
 await Promise.all([root.otCustodiaDeshacerEntrega(0,'first'),root.otCustodiaDeshacerEntrega(0,'next')]);
 a.equal(dialogs.length,1);a.equal(f.writes,3,notes.join(' '));
 a.match(dialogs[0],/RE-OT-1-1/);a.match(dialogs[0],/fila 3/);
 a.match(dialogs[0],/product: reintegro 2/);a.match(dialogs[0],/second: reintegro 1/);
 a.deepEqual(Object.keys(ot.remitosEntrega),['next']);a.doesNotMatch(tbody.innerHTML,/data-remito="first"/);
});
// Historia sintética con saldos exactos ya regularizados. No habilita entregas nuevas con faltantes.
test('dos SKU regularizados, dos filas del mismo SKU y reintegro neto una vez por grupo',async()=>{
 const {f,read,sku2,undo}=await several(),original=get(f.t,path);
 const first=original.remitosEntrega.first.stockProof,second=original.stockTransition;
 for(const [i,p] of [sku,sku2].entries()){
  const g=first.groups[i],h=second.groups[i];
  const before=i===0?1.25:0;
  Object.assign(g.stock,{beforeGeneral:before*g.denominator,afterGeneral:0});
  Object.assign(h.stock,{beforeGeneral:0,afterGeneral:0});
  const inv={...get(f.t,p),general:0};
  set(f.t,p,inv);set(f.t,p.replace('sisventas/','sisventas/compras_resumen/'),Op.summary('inventario_operativo',inv));
 }
 set(f.t,path,original);set(f.t,'sisventas/listados_resumen/ordenes_trabajo/ot',List.summary('ordenes_trabajo',original));
 for(const [p,v] of Object.entries((await graph(f.t)).patch))set(f.t,p,v);
 await undo('first');
 a.deepEqual(read().audit.at(-1).movimientos.map(m=>[m.transfer,m.adjustment]),[[1.25,0.75],[0,1]]);
 a.deepEqual([get(f.t,sku).general,get(f.t,sku2).general],[1.25,0]);
 await undo('next');
 a.deepEqual([get(f.t,sku).general,get(f.t,sku2).general],[1.25,0]);
 a.deepEqual(read().audit.at(-1).movimientos.map(m=>[m.transfer,m.adjustment]),[[0,0.5],[0,0.5]]);
 a.equal(f.writes,4);
});
test('una instalación ajena al remito queda intacta, la afectada impide revertir',async()=>{
 const {read,session,f,undo}=await several();
 const original=read(),draft=structuredClone(original);
 draft.materiales[1].instalada=0.75;
 await session('custody').save(original,draft,{kind:'custody'});
 const before=structuredClone(f.t);
 await a.rejects(undo('first'),{code:'SV_STOCK_OT_REVIEW'});a.deepEqual(f.t,before);
 await undo('next');
 a.deepEqual(read().materiales[1],get(before,path).materiales[1]);a.equal(read().custodiaIniciada,true);
 a.equal(get(f.t,sku).general,9);
});
test('una carrera en el segundo SKU no publica el primero ni retira el remito',async()=>{
 const {f,sku2,undo}=await several();let competing;
 f.between=t=>{set(t,sku2+'/general',21);competing=structuredClone(t);};
 await a.rejects(undo('first'),{code:'SV_STOCK_WRITE_REJECTED'});
 a.deepEqual(f.t,competing);a.equal(f.writes,2);
});
test('tercer remito tras una reversión parcial conserva la referencia de fila',async()=>{
 const {f,save,undo,read}=await several();
 await undo('first');
 await save('third',{entregas:[{index:0,qty:0.25}]});
 await undo('next');a.equal(read().materiales[0].entregada,0.25);
 await undo('third');a.equal(get(f.t,sku).general,11);
 a.equal(read().materiales[0].entregada,0);a.equal(f.writes,6);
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

const absentMirror='sisventas/compras_resumen/inventario_operativo/product';
async function absentWire(observe){
 const f=await wire(undefined,observe,undefined,absenceTrial);
 set(f.t,sku,null);set(f.t,absentMirror,null);
 return f;
}
for(const lost of [false,true])test('alta conjunta sin inventario / ACK perdido '+lost,async()=>{
 const f=await absentWire(),sale=get(f.t,'sisventas/ventas/sale');
 let frame;
 f.between=(_,plan)=>{frame=plan;};
 f.lost=lost;
 if(lost){
  await a.rejects(f.send,{code:'SV_STOCK_WRITE_UNCONFIRMED'});
  a.equal((await f.resolve()).status,'committed');
 }else a.equal((await f.send()).confirmed,true);
 a.equal(f.calls,1);a.equal(f.attempts,1);a.equal(f.writes,1);
 for(const k of [sku,absentMirror])a.equal(frame.preconditions[k],null);
 for(const k of ['sv_permisos/admin','sv_chat_roles/actor','sisventas/ventas/sale','sisventas/config/stockFlow',path,'sisventas/productos/product'])a.ok(frame.preconditions[k],k);
 const s=get(f.t,sku),ot=get(f.t,path);
 a.equal(s.general,0);a.equal(s.stockFlowRevision,1);a.equal(s._svReadRevision,1);
 a.equal(s._svReadOperation,'op');
 a.deepEqual(get(f.t,absentMirror),Op.summary('inventario_operativo',s));
 a.deepEqual(ot.remitosEntrega.op.ajustesStock,[{productoKey:'product',disponible:0,regularizado:1,entregado:1,saldo:0,sinRegistro:true}]);
 a.equal(ot.materiales[0].entregada,1);a.equal(ot.materiales[0].custodiaActiva,true);
 a.deepEqual(get(f.t,'sisventas/ventas/sale'),sale);
 a.equal(get(f.t,G.ROOT+'/coverage').sourceAccumulator,(await graph(f.t)).coverage.sourceAccumulator);
});
for(const [name,change] of Object.entries({
 action:f=>set(f.t,'sv_permisos/admin/acciones/ot/entregarMateriales',false),
 module:f=>set(f.t,'sv_permisos/admin/indiceModulos/ordentrabajo',false),
 visible:f=>{f.denied=true;}
}))test('alta conjunta denegada / '+name,async()=>{
 const f=await absentWire();change(f);const before=structuredClone(f.t);
 await a.rejects(f.send,{code:'SV_STOCK_WRITE_REJECTED'});
 a.equal(f.calls,1);a.equal(f.attempts,0);a.equal(f.writes,0);a.deepEqual(f.t,before);
});
for(const k of [sku,absentMirror,'ambos','sv_permisos/admin'])test('alta conjunta carrera / '+k,async()=>{
 const f=await absentWire();let expected;
 f.between=t=>{
  const stock={general:9,stockFlowRevision:1,_svReadRevision:1,_svReadOperation:'other'};
  if(k===sku||k==='ambos')set(t,sku,stock);
  if(k===absentMirror||k==='ambos')set(t,absentMirror,Op.summary('inventario_operativo',stock));
  if(k==='sv_permisos/admin')set(t,k+'/acciones/ot/entregarMateriales',false);
  expected=structuredClone(t);
 };
 await a.rejects(f.send,{code:'SV_STOCK_WRITE_REJECTED'});
 a.equal(f.calls,1);a.equal(f.attempts,1);a.equal(f.writes,0);a.deepEqual(f.t,expected);
});

// Explicit test-only mount. Neither the host nor the port can come from the
// request, Firebase options, environment or a redirect. All DB reads stay in RAM.
async function localMaterials(t,handle){
 const http=require('node:http'),host='127.0.0.1',route='/v4/ot/materials',statuses=[];
 const server=http.createServer(async(req,res)=>{
  function end(status,body){
   statuses.push(status);
   res.writeHead(status,{'Content-Type':'application/json','Connection':'close'});
   res.end(JSON.stringify(body));
  }
  try{
   if(req.socket.remoteAddress!==host||req.url!==route||req.method!=='POST')return end(404,{});
   let raw='';
   req.setEncoding('utf8');
   for await(const chunk of req){
    raw+=chunk;
    if(raw.length>65536)return end(413,{});
   }
   const body=JSON.parse(raw);
   if(body.databaseURL!=='https://demo.invalid')return end(400,{});
   const result=await handle(req,req.url,body);
   end(result.status,result.body);
  }catch{end(500,{});}
 });
 await new Promise((resolve,reject)=>{
  server.once('error',reject);
  server.listen({host,port:0,exclusive:true},resolve);
 });
 t.after(async()=>{
  await new Promise((resolve,reject)=>server.close(e=>e?reject(e):resolve()));
  a.equal(server.listening,false);
 });
 const {address,port}=server.address();
 a.equal(address,host);
 function send(raw,authorization,signal){
  return new Promise((resolve,reject)=>{
   const headers={'Content-Type':'application/json'};
   if(authorization)headers.Authorization=authorization;
   const req=http.request({host,port,path:route,method:'POST',agent:false,signal,headers},res=>{
    const chunks=[];
    res.on('data',chunk=>chunks.push(chunk));
    res.on('error',reject);
    res.on('end',()=>{
     try{resolve({status:res.statusCode,body:JSON.parse(Buffer.concat(chunks).toString())});}
     catch(e){reject(e);}
    });
   });
   req.on('error',reject);
   req.setTimeout(4000,()=>req.destroy(Error('loopback timeout')));
   req.end(raw);
  });
 }
 return {send,statuses};
}
const emptySummary='sisventas/compras_resumen/inventario_operativo/product';
async function emptyHTTP(t){
 const f=await wire(undefined,undefined,t);
 set(f.t,sku,null);set(f.t,emptySummary,null);
 return f;
}
test('HTTP local OT / alta ausente y POST duplicado exacto',async t=>{
 const f=await emptyHTTP(t),sale=get(f.t,'sisventas/ventas/sale');
 a.equal((await f.send()).confirmed,true);
 a.deepEqual(f.http.statuses,[200]);
 const after=structuredClone(f.t),s=get(f.t,sku),ot=get(f.t,path);
 a.equal(s.general,0);a.equal(s.stockFlowRevision,1);a.equal(s._svReadRevision,1);
 a.equal(s._svReadOperation,'op');
 a.deepEqual(get(f.t,emptySummary),Op.summary('inventario_operativo',s));
 a.deepEqual(Object.keys(ot.remitosEntrega),['op']);
 a.deepEqual(ot.remitosEntrega.op.ajustesStock,[{productoKey:'product',disponible:0,regularizado:1,entregado:1,saldo:0,sinRegistro:true}]);
 a.equal(ot.materiales[0].entregada,1);a.equal(ot.materiales[0].custodiaActiva,true);
 a.equal(ot.stockFlowRevision,3);a.equal(ot.firma,'intacta');
 a.deepEqual(get(f.t,'sisventas/ventas/sale'),sale);
 a.equal(get(f.t,G.ROOT+'/coverage').sourceAccumulator,(await graph(f.t)).coverage.sourceAccumulator);
 const duplicate=await f.http.send(f.payload,'Bearer synthetic');
 a.deepEqual(duplicate,{status:409,body:{action:'ot-materials',operationId:'op',status:'rejected'}});
 a.deepEqual(f.http.statuses,[200,409]);a.equal(f.attempts,1);a.equal(f.writes,1);
 a.deepEqual(f.t,after);
});
test('HTTP local OT / sin permiso, sin token y token rechazado',async t=>{
 const f=await emptyHTTP(t);
 set(f.t,'sv_permisos/admin/acciones/ot/entregarMateriales',false);
 const before=structuredClone(f.t);
 await a.rejects(f.send,{code:'SV_STOCK_WRITE_REJECTED'});
 for(const auth of [undefined,'Bearer invalid']){
  const r=await f.http.send(f.payload,auth);
  a.equal(r.status,401);a.equal(r.body.status,'rejected');
 }
 a.deepEqual(f.http.statuses,[409,401,401]);a.equal(f.attempts,0);a.equal(f.writes,0);
 a.deepEqual(f.t,before);
});
test('HTTP local OT / alta competidora antes del commit',async t=>{
 const f=await emptyHTTP(t);let expected;
 f.between=tree=>{
  const stock={general:8,stockFlowRevision:1,_svReadRevision:1,_svReadOperation:'other'};
  set(tree,sku,stock);set(tree,emptySummary,Op.summary('inventario_operativo',stock));
  expected=structuredClone(tree);
 };
 await a.rejects(f.send,{code:'SV_STOCK_WRITE_REJECTED'});
 a.deepEqual(f.http.statuses,[409]);a.equal(f.attempts,1);a.equal(f.writes,0);
 a.deepEqual(f.t,expected);
});


function largeOT(ot){
 const bytes=v=>Buffer.byteLength(JSON.stringify(v));
 ot.notasTecnico=[{foto:'data:image/jpeg;base64,'}];
 ot.notasTecnico[0].foto+='A'.repeat(1389483-bytes(ot.notasTecnico));
 ot.materiales[0].detalle='';ot.materiales[0].detalle='m'.repeat(896-bytes(ot.materiales));
 ot.observaciones='';ot.observaciones='n'.repeat(1403315-bytes(ot));
 a.equal(bytes(ot),1403315);
}
test('OT 1.4MB · lecturas por fase y ACK perdido',async t=>{
 t.mock.method(Date,'now',()=>1800000000000);
 const phases={},calls=[];
 const f=await wire(largeOT,(phase,p,v)=>{
  const stats=phases[phase]??={count:0,bytes:0,full:0};
  stats.count++;stats.bytes+=Buffer.byteLength(JSON.stringify(v));stats.full+=Number(p===path);
  calls.push([phase,p]);
 });
 const before=structuredClone(f.t);
 f.lost=true;
 await a.rejects(f.send,{code:'SV_STOCK_WRITE_UNCONFIRMED'});
 a.equal(f.writes,1);
 a.equal((await f.resolve()).status,'committed');
 a.equal(f.calls,1);a.equal(f.writes,1);
 a.equal(get(f.t,sku).general,10);
 a.deepEqual(get(f.t,path).notasTecnico,get(before,path).notasTecnico);
 const {preconditions,patch}=f.plan;
 for(const [p,v]of Object.entries(preconditions))a.deepEqual(v,get(before,p));
 for(const p of [path,sku,'sv_chat_roles/actor','sv_permisos/admin','sv_chat_directorio/actor','sv_access_resets/actor'])
  a.ok(Object.hasOwn(preconditions,p));
 const size=v=>Buffer.byteLength(JSON.stringify(v));
 const digest=require('../cotizador/sale-financial-dependencies-model').digest;
 t.diagnostic(JSON.stringify({phases,oldHash:digest(preconditions),patchHash:digest(patch),old:Object.keys(preconditions).length,oldBytes:size(preconditions),
  writes:Object.keys(patch).length,patchBytes:size(patch),calls}));
 a.equal(phases.user.full,1);
 a.equal(phases.provider.full,0);
 for(const p of ['sv_chat_roles/actor','sv_permisos/admin','sv_chat_directorio/actor'])
  a.equal(calls.filter(([stage,k])=>stage==='provider'&&k===p).length,1);
});
for(const p of ['notasTecnico/0/foto','role','permission','directory'])test('OT 1.4MB · OLD tardío '+p,async()=>{
 const f=await wire(largeOT);
 let changed;
 f.between=tree=>{
  if(p==='role')tree.sv_chat_roles.actor.activo=false;
  else if(p==='permission')tree.sv_permisos.admin.acciones.ot.entregarMateriales=false;
  else if(p==='directory')tree.sv_chat_directorio.actor.nombre='Cambio';
  else set(tree,path+'/'+p,'foto posterior');
  changed=structuredClone(tree);
 };
 await a.rejects(f.send,{code:'SV_STOCK_WRITE_REJECTED'});
 a.equal(f.attempts,1);a.equal(f.writes,0);a.deepEqual(f.t,changed);
});
test('OT 1.4MB · la vista autorizada sin fotos nunca permite escribir',async()=>{
 const f=await wire(largeOT,(stage,p,v)=>{if(stage==='user'&&p===path)delete v.notasTecnico;});
 const initial=structuredClone(f.t);
 await a.rejects(f.send,{code:'SV_STOCK_WRITE_REJECTED'});
 a.equal(f.writes,0);a.deepEqual(f.t,initial);
});

const MinimalOT=require('../cotizador/ot-delivery-minimal-v4');
async function miniFixture(change=()=>{}){
 const f=await setup('delivery',()=>400,ot=>{
  ot._svListRevision=5;ot._svListOperation='old';
  ot.adjuntos=[{archivoData:'adjunto-ficticio'}];
  ot.materiales[0].notas='no copiar';
  ot.materiales[0].cod='P';
  ot.materiales[0].desc='Producto';
  largeOT(ot);change(ot);
 });
 const actor={...f.ports.capture(),databaseId:'demo',epoch:1};
 const reads=[];
 const options={enabled:true,databaseId:'demo',Adapter,now:f.ports.now,isService:f.ports.isService,
  readFresh:f.ports.readFresh,authenticatedActor:async()=>actor,
  authorize:async({original})=>({allowed:original.id==='OT-1',closed:false}),
  readAsUser:async p=>{a.equal(p,path);const v=get(f.t,p);reads.push(Buffer.byteLength(JSON.stringify(v)));return v;},
  atomicCommit:f.atomicCommit};
 const prepare=options=>MinimalOT.create(options).prepare({otKey:'ot',cutId:'cut',expectedRevision:2,expectedListRevision:5});
 const values=new Map();
 const sessionStorage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
 const session=()=>require('../js/core/stock-clean-ot-session.v1').create({...f.ports,sessionStorage,
  databaseURL:'https://demo.invalid',readConfirmed:()=>f.ports.readFresh(path)});
 const drive=async prepared=>{
  const api=Adapter.create({...f.ports,pendingStorage:sessionStorage,databaseId:'demo_2einvalid',readFresh:async p=>p===path?structuredClone(prepared.projection):f.ports.readFresh(p),
   joint:Client.create(v=>{f.intent=structuredClone(v);return prepared.confirm(v);})});
  f.api=api;
  const handle=await api.prepare({kind:'delivery',otKey:'ot',expectedRevision:2});
  return api.save(handle,[{rowKey:'0',productKey:'product',quantity:1}]);
 };
 return {actor,f,options,reads,prepare,drive,session};
}
test('Preparación mínima OFF y sin proveedor condicional',()=>{
 a.equal(MinimalOT.create(),null);
 a.equal(MinimalOT.create({enabled:'true'}),null);
 a.throws(()=>MinimalOT.create({enabled:true}),{code:'VALIDATION_FAILED'});
});
test('Preparación mínima 1.4 MB · mismo OLD, parche y estado que Joint',async t=>{
 const x=await miniFixture(),ref=await miniFixture();
 let original,compact;
 ref.f.between=(_,plan)=>{original=structuredClone(plan);};
 x.f.between=(_,plan)=>{compact=structuredClone(plan);};
 await ref.f.run();
 const p=await x.prepare(x.options);
 const wire=JSON.stringify(p.projection);
 a.doesNotMatch(wire,/notas|adjuntos|archivos|foto|firma|no copiar|adjunto-ficticio/);
 a.equal((await x.drive(p)).status,'committed');
 a.deepEqual(compact,original);a.deepEqual(x.f.t,ref.f.t);
 a.equal(get(x.f.t,sku).general,10);
 a.deepEqual(x.reads,[1403315,1403315]);
 t.diagnostic(JSON.stringify({authorizedReads:x.reads,projectionBytes:Buffer.byteLength(wire),
  old:Object.keys(compact.preconditions).length,targets:Object.keys(compact.patch).length}));
 await a.rejects(p.confirm(x.f.intent),{code:'VALIDATION_FAILED'});
 a.equal(x.f.writes,1);
});
for(const [name,change] of Object.entries({
 photo:({f})=>set(f.t,path+'/notasTecnico/0/foto','B'+get(f.t,path+'/notasTecnico/0/foto').slice(1)),
 attachment:({f})=>set(f.t,path+'/adjuntos/0/archivoData','otra'),
 list:({f})=>set(f.t,path+'/_svListRevision',6),
 physical:({f})=>set(f.t,path+'/stockFlowRevision',3),
 epoch:({actor})=>actor.epoch++,database:({actor})=>actor.databaseId='other',
 permission:({f})=>set(f.t,'sv_permisos/admin/acciones/ot/entregarMateriales',false),
 cut:({f})=>set(f.t,'sisventas/config/stockFlow/cutId','other'),
 projection:(_,p)=>p.projection.materiales[0].desc='cambio'
}))test('Preparación mínima rechaza '+name,async()=>{
 const x=await miniFixture(),p=await x.prepare(x.options);
 change(x,p);
 const before=structuredClone(x.f.t);
 await a.rejects(x.drive(p),{code:'SV_STOCK_WRITE_REJECTED'});
 a.equal(x.f.attempts,0);a.deepEqual(x.f.t,before);
});
test('Preparación mínima foto distinta al aplicar conserva concurrente',async()=>{
 const x=await miniFixture(),p=await x.prepare(x.options);
 let concurrent;
 x.f.between=t=>{set(t,path+'/notasTecnico/0/foto','posterior');concurrent=structuredClone(t);};
 await a.rejects(x.drive(p),{code:'SV_STOCK_WRITE_REJECTED'});
 a.equal(x.f.attempts,1);a.equal(x.f.writes,0);a.deepEqual(x.f.t,concurrent);
});
test('Preparación mínima ACK perdido usa certificado una sola vez',async()=>{
 const x=await miniFixture(),p=await x.prepare(x.options);
 x.f.lost=true;
 await a.rejects(x.drive(p),{code:'SV_STOCK_WRITE_UNCONFIRMED'});
 a.equal((await x.session().resolveReceipt('ot')).status,'committed');
 a.equal((await x.session().resolveReceipt('ot')).status,'none');
 a.equal(x.f.writes,1);a.equal(get(x.f.t,sku).general,10);
});
test('Preparación mínima no admite resumen, revisión faltante ni comprobante previo por archivar',async()=>{
 for(const mutate of [
  o=>o._svListSummary=true,o=>delete o._svListRevision,o=>o._svListRevision=6,o=>o.eliminado=true,
  o=>{o.stockTransition={kind:'delivery',operationId:'old',afterOTRevision:2};o.remitosEntrega={old:{id:'old'}};}
 ]){
  const x=await miniFixture(mutate);
  await a.rejects(x.prepare(x.options),{code:'VALIDATION_FAILED'});
  a.equal(x.f.attempts,0);
 }
});
test('Preparación mínima no reemplaza una lectura de usuario denegada',async()=>{
 const x=await miniFixture();
 await a.rejects(x.prepare({...x.options,readAsUser:async()=>null}),{code:'VALIDATION_FAILED'});
 await a.rejects(x.prepare({...x.options,authorize:async()=>({allowed:false})}),{code:'VALIDATION_FAILED'});
 a.equal(x.f.attempts,0);
});
test('Preparación mínima conserva colisiones y numeración sin enviar el historial',async()=>{
 const seed=o=>{
  o.audit=[{tipo:'entrega_deshecha',operationId:'undo1',remito:{id:'retired',nota:'privada'}}];
  o.remitosEntrega={previous:{id:'previous',adjuntos:['privada']}};
 };
 const x=await miniFixture(seed),ref=await miniFixture(seed);
 const p=await x.prepare(x.options);
 a.doesNotMatch(JSON.stringify(p.projection),/privada/);
 await ref.f.run();await x.drive(p);
 a.deepEqual(x.f.t,ref.f.t);
 a.equal(get(x.f.t,path).remitosEntrega.op.numero,'RE-OT-1-3');
});
test('Preparación mínima liga también la venta leída por la política',async()=>{
 const x=await miniFixture(),sale='sisventas/ventas/sale';
 set(x.f.t,sale,{id:'S',total:20});
 for(const [k,v] of Object.entries((await graph(x.f.t)).patch))set(x.f.t,k,v);
 const prepared=await x.prepare({...x.options,authorize:async({original,readFresh})=>{
  const linked=await readFresh('sisventas/ventas/'+original.ventaFbKey);
  return {allowed:linked?.id==='S',closed:false};
 }});
 set(x.f.t,sale+'/total',21);
 const current=structuredClone(x.f.t);
 await a.rejects(x.drive(prepared),{code:'SV_STOCK_WRITE_REJECTED'});
 a.equal(x.f.attempts,0);a.deepEqual(x.f.t,current);
});
test('Preparación mínima no admite deshacer ni otro corte al confirmar',async()=>{
 for(const delta of [{kind:'custody'},{otKey:'other'},{lines:[{undoDelivery:'prior'}]},{cutId:'other'}]){
  const x=await miniFixture(),p=await x.prepare(x.options);
  await a.rejects(p.confirm({kind:'delivery',otKey:'ot',expectedRevision:2,cutId:'cut',lines:[],...delta}),
   {code:'VALIDATION_FAILED'});
  a.equal(x.f.attempts,0);a.equal(x.reads.length,1);
 }
});

for(const change of [{estado:null},{estado:'anulada'},{estado:'finalizada'},{estado:'completada'},
 {estado:'cerrada'},{estado:'con_observaciones'},{estado:'desconocida'},{anulada:true},{cancelada:true},
 {finalizada:true},{eliminado:true}])test('Joint sólo OT activa '+JSON.stringify(change),async()=>{
 const f=await setup('delivery',()=>400,ot=>{
  Object.assign(ot,change);if(ot.estado===null)delete ot.estado;
  ot.audit=[{accion:'intervención anterior'}];
 });
 const old=structuredClone(f.t);
 await a.rejects(f.run);a.equal(f.attempts,0);a.equal(f.writes,0);a.deepEqual(f.t,old);
});
for(const state of ['pendiente','en_proceso','en_curso','asignada'])test('Joint activa '+state,async()=>{
 const f=await setup('delivery',()=>400,ot=>{ot.estado=state;ot.audit=[{accion:'anterior'}];});
 const old=get(f.t,path);
 await f.run();a.equal(f.writes,1);
 a.equal(get(f.t,path).estado,state);a.deepEqual(get(f.t,path).audit,old.audit);
});
for(const state of [null,'anulada','finalizada'])test('Compacta bloquea antes de proyectar '+state,async()=>{
 const x=await miniFixture(ot=>{if(state===null)delete ot.estado;else ot.estado=state;});
 const old=structuredClone(x.f.t);await a.rejects(x.prepare(x.options),{code:'VALIDATION_FAILED'});
 a.equal(x.f.attempts,0);a.deepEqual(x.f.t,old);
});
test('Compacta no desconoce cierre comunicado por autoridad',async()=>{
 const x=await miniFixture();
 x.options.authorize=async()=>({allowed:true,closed:true});
 await a.rejects(x.prepare(x.options),{code:'VALIDATION_FAILED'});a.equal(x.f.attempts,0);
});

// Test-only boot choice, never inferred from a failed read, rejection or stock quantity.
const absenceTrial=Symbol('explicit Joint sandbox');
async function installAbsentTrial(root,options,selection){
 if(selection!==absenceTrial||root.fbApp?.options?.databaseURL!=='https://demo.invalid'||
    root.SVOTDirectConfig?.enabled===true||typeof options.provider?.otMaterials!=='function')
  throw Error('OT_TRIAL_DISABLED');
 await Client.install(root,options);
}
test('OT opt-in · explicit selection only',async()=>{
 for(const option of [true,false,'joint',null,{error:'DENIED'}])
  await a.rejects(wire(undefined,undefined,undefined,option),/OT_TRIAL_DISABLED/);
 for(const root of [{fbApp:{options:{databaseURL:'https://other.invalid'}}},
  {fbApp:{options:{databaseURL:'https://demo.invalid'}},SVOTDirectConfig:{enabled:true}}])
  await a.rejects(installAbsentTrial(root,{provider:{otMaterials:a.fail}},absenceTrial),/OT_TRIAL_DISABLED/);
});
test('OT opt-in · two absent records, authenticated confirmation and no retry after lost ACK',async()=>{
 const f=await absentWire();f.lost=true;
 await a.rejects(f.send,{code:'SV_STOCK_WRITE_UNCONFIRMED'});
 await a.rejects(f.send);
 a.equal(f.calls,1);a.equal(f.writes,1);a.equal(f.attempts,1);
 for(const p of [sku,absentMirror]){
  a.ok(Object.hasOwn(f.plan.preconditions,p));a.equal(f.plan.preconditions[p],null);
  a.equal(get(f.t,p).general,0);a.equal(get(f.t,p).stockFlowRevision,1);
 }
 for(const p of ['sv_chat_roles/actor','sv_permisos/admin','sv_access_resets/actor','sisventas/config/stockFlow',
  'sv_chat_directorio/actor','sisventas/productos/product',path])a.ok(Object.hasOwn(f.plan.preconditions,p),p);
 a.equal(get(f.t,path).remitosEntrega.op.ajustesStock[0].sinRegistro,true);
 a.equal((await f.resolve()).status,'committed');a.equal(f.calls,1);a.equal(f.writes,1);
});
for(const point of [sku,absentMirror]){
 for(const phase of ['client','provider'])test('OT opt-in · read error '+phase+' '+point,async()=>{
  let hit=false;
  const f=await absentWire((stage,p)=>{if(stage===phase&&p===point){hit=true;throw Error('offline');}});
  const before=structuredClone(f.t);
  await a.rejects(f.send);a.ok(hit);a.equal(f.calls,phase==='client'?0:1);
  a.equal(f.attempts,0);a.equal(f.writes,0);a.deepEqual(f.t,before);
 });
}
for(const [label,change] of Object.entries({
 reset:f=>set(f.t,'sv_access_resets/actor',{required:true}),
 role:f=>set(f.t,'sv_chat_roles/actor/activo',false),
 cut:f=>set(f.t,'sisventas/config/stockFlow/cutId','other'),
 partial:f=>set(f.t,absentMirror,{general:0})
}))test('OT opt-in · no fallback '+label,async()=>{
 const f=await absentWire();change(f);const before=structuredClone(f.t);
 await a.rejects(f.send);a.equal(f.calls,['partial','cut'].includes(label)?0:1);
 a.equal(f.writes,0);a.equal(f.attempts,0);a.deepEqual(f.t,before);
});
for(const target of ['sv_permisos/admin/indiceRevision','sisventas/config/stockFlow/cutId'])
 test('OT opt-in · race at apply '+target,async()=>{
  const f=await absentWire();let expected;
  f.between=t=>{
   set(t,target,target.endsWith('cutId')?'other':2);
   expected=structuredClone(t);
  };
  await a.rejects(f.send);a.equal(f.calls,1);a.equal(f.attempts,1);a.equal(f.writes,0);
  a.deepEqual(f.t,expected);
 });
test('OT opt-in · same provider when SKU exists, no routing by shortage',async()=>{
 const f=await wire(undefined,undefined,undefined,absenceTrial);
 a.equal((await f.send()).confirmed,true);
 a.equal(f.plan.preconditions[sku].general,11);a.equal(f.plan.preconditions[absentMirror].general,11);
 a.equal(f.calls,1);a.equal(f.attempts,1);a.equal(f.writes,1);a.equal(get(f.t,sku).general,10);
});
test('OT opt-in · missing provider or expired identity never uses direct update',async()=>{
 await a.rejects(installAbsentTrial({fbApp:{options:{databaseURL:'https://demo.invalid'}}},{},absenceTrial),/OT_TRIAL_DISABLED/);
 const f=await absentWire();const before=structuredClone(f.t);f.root.currentUserUid='changed';
 await a.rejects(f.send);a.equal(f.calls,0);a.equal(f.writes,0);a.deepEqual(f.t,before);
});

// Distinguish the two successful null reads from missing evidence at each boundary.
const registeredZero={general:0,stockFlowRevision:0,_svReadRevision:0};
for(const point of [sku,absentMirror]){
 for(const [name,status,body] of [['denied',403,'null'],['unavailable',503,'null'],['empty',204,null],
  ['truncated',200,'nu'],['string',200,'"null"'],['false',200,'false'],['number',200,'0'],['empty record',200,'{}']]){
  test('OT absence boundary · '+point+' '+name,async()=>{
   const f=await absentWire(),old=structuredClone(f.t);let reads=0;
   f.badRead={path:point,respond(){reads++;return new Response(body,{status});}};
   await a.rejects(f.send);
   a.equal(reads,1);a.equal(f.calls,0);a.equal(f.attempts,0);a.equal(f.writes,0);
   a.deepEqual(f.t,old);
  });
 }
 test('OT absence boundary · omitted server read '+point,async()=>{
  const f=await absentWire(),old=structuredClone(f.t);f.omitPoint=point;
  await a.rejects(f.send,{code:'SV_STOCK_WRITE_REJECTED'});
  a.equal(f.calls,1);a.equal(f.attempts,0);a.equal(f.writes,0);a.deepEqual(f.t,old);
 });
 test('OT absence boundary · registered zero without counterpart '+point,async()=>{
  const f=await absentWire();set(f.t,point,registeredZero);const old=structuredClone(f.t);
  await a.rejects(f.send);a.equal(f.calls,0);a.equal(f.attempts,0);a.deepEqual(f.t,old);
 });
 test('OT absence boundary · one point disappears before Joint '+point,async()=>{
  const f=await wire();let target;
  f.change=()=>{set(f.t,point,null);target=structuredClone(f.t);};
  await a.rejects(f.send,{code:'SV_STOCK_WRITE_REJECTED'});
  a.equal(f.calls,1);a.equal(f.attempts,0);a.equal(f.writes,0);a.deepEqual(f.t,target);
 });
}
for(const mode of ['zero','created','removed'])test('OT absence boundary · zero vs null '+mode,async()=>{
 const f=await absentWire();
 const pair=value=>{set(f.t,sku,value);set(f.t,absentMirror,value===null?null:Op.summary('inventario_operativo',value));};
 if(mode!=='created')pair(registeredZero);
 if(mode==='zero'){
  a.equal((await f.send()).confirmed,true);
  a.equal(f.writes,1);a.equal(f.attempts,1);
  a.deepEqual(get(f.t,path).remitosEntrega.op.ajustesStock,[{productoKey:'product',disponible:0,regularizado:1,entregado:1,saldo:0,sinRegistro:false}]);
  a.deepEqual(f.plan.preconditions[sku],registeredZero);
  a.deepEqual(f.plan.preconditions[absentMirror],Op.summary('inventario_operativo',registeredZero));
 }else{
  let target;f.change=()=>{pair(mode==='created'?registeredZero:null);target=structuredClone(f.t);};
  await a.rejects(f.send,{code:'SV_STOCK_WRITE_REJECTED'});
  a.equal(f.attempts,0);a.equal(f.writes,0);a.deepEqual(f.t,target);
 }
 a.equal(f.calls,1);
});
for(const mode of ['valid','missing mirror','race mirror'])test('OT absence boundary · mixed batch '+mode,async()=>{
 const f=await wire(o=>{o.materiales[1]={...o.materiales[0],productoKey:'second'};},undefined,undefined,absenceTrial);
 const second=sku.replace(/product$/,'second'),mirror2=absentMirror.replace(/product$/,'second');
 set(f.t,'sisventas/productos/second',{service:false,unidad:'Unidad'});
 if(mode==='missing mirror')set(f.t,second,registeredZero);
 let expected=structuredClone(f.t);
 if(mode==='race mirror')f.between=t=>{set(t,mirror2,registeredZero);expected=structuredClone(t);};
 const save=()=>f.root.SVOTLifecycle.save({...get(f.t,path),fbKey:'ot'},{entregas:[{index:0,qty:1},{index:1,qty:1}]},{kind:'delivery'});
 if(mode==='valid'){
  a.equal((await save()).confirmed,true);a.equal(f.writes,1);a.equal(f.attempts,1);a.equal(f.calls,1);
  for(const k of [second,mirror2]){
   a.ok(Object.hasOwn(f.plan.preconditions,k));a.equal(f.plan.preconditions[k],null);
   a.equal(get(f.t,k).general,0);a.equal(get(f.t,k).stockFlowRevision,1);
  }
  a.equal(get(f.t,sku).general,10);a.equal(get(f.t,absentMirror).general,10);
  const receipt=get(f.t,path).remitosEntrega.op;
  a.equal(receipt.items.length,2);
  a.deepEqual(receipt.ajustesStock,[{productoKey:'second',disponible:0,regularizado:1,entregado:1,saldo:0,sinRegistro:true}]);
 }else{
  await a.rejects(save);a.equal(f.writes,0);a.deepEqual(f.t,expected);
  a.equal(f.calls,mode==='race mirror'?1:0);a.equal(f.attempts,f.calls);
 }
});

test('vínculo desde otra línea sólo enfoca el remito correcto, luego se deshace completo una vez',async()=>{
 const {f,storage,read}=await several(Date.now),ot=read();
 const {root,dialogs,notes,tbody}=mountUndo(f,ot,storage);
 a.match(tbody.innerHTML,/data-undo-link="first"/);
 a.match(tbody.innerHTML,/Deshacer remito completo/);
 const focus=[];
 tbody.querySelectorAll=()=>['next','first'].map(remito=>({dataset:{otKey:'ot',remito},focus:()=>focus.push(remito)}));
 root.otCustodiaIrADeshacer(2,{dataset:{otKey:'ot',undoLink:'first'}});
 a.deepEqual(focus,['first']);a.equal(dialogs.length,0);a.equal(f.writes,2);
 await root.otCustodiaDeshacerEntrega(0,'first','otra');a.equal(dialogs.length,0);
 const lifecycle=root.SVOTLifecycle;
 root.SVOTLifecycle={...lifecycle,prepare:async(...args)=>{
  a.match(tbody.innerHTML,/disabled data-remito="first"[^>]+>Deshaciendo entrega/);
  return lifecycle.prepare(...args);
 }};
 await Promise.all([root.otCustodiaDeshacerEntrega(0,'first','ot'),root.otCustodiaDeshacerEntrega(0,'first','ot')]);
 a.equal(dialogs.length,1);a.match(dialogs[0],/remito completo/);a.equal(f.writes,3,notes.join(' '));
 a.doesNotMatch(tbody.innerHTML,/data-undo-link="first"|Deshaciendo entrega/);
 await root.otCustodiaDeshacerEntrega(0,'first','ot');
 a.match(notes.at(-1),/ya no está vigente/);a.equal(f.writes,3);
});
