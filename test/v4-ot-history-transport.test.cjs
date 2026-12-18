'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),Path=require('node:path');
const {prepare,seed,intent}=require('./helpers/ot-history-frame.cjs');
const {open}=require('./helpers/ot-history-sqlite.cjs');
const {local}=require('./helpers/oc-durable-client.cjs');
const {path,sku,mirror,get,Lists,Op}=require('./helpers/qa-ot-screen.cjs');
const {createBusinessAuth}=require('../cotizador/user-access');
const {createCoordinatedTrial}=require('../cotizador/ot-joint-transport-v4');
const Service=require('../cotizador/ot-coordinated-delivery-local-v4');
const Graph=require('../cotizador/sale-delete-target-index');
const F=require('../cotizador/sale-financial-dependencies-model');
const {isService}=require('../js/core/ot-firebase-read.v1');
const {install}=require('./helpers/v4-ot-joint-trial.cjs');
const mode='v4-fictional',databaseURL='https://demo.invalid';
const list='sisventas/listados_resumen/ordenes_trabajo/ot';
const marker={schema:1,verified:true,canonicalOT:true,inventory:true,rulesDigest:'f'.repeat(64)};

function check(tree,initial,general){
 const ot=get(tree,path),stock=get(tree,sku);
 a.equal(stock.general,general);
 a.deepEqual(get(tree,mirror),Op.summary('inventario_operativo',stock));
 a.deepEqual(F.normalizeRtdb(get(tree,list)),F.normalizeRtdb(Lists.summary('ordenes_trabajo',ot)));
 Graph.validateRecord(path,ot,get(tree,Graph.recordPath(path)));
 Graph.validateConfig(get(tree,Graph.CONFIG),get(tree,Graph.ROOT+'/coverage'));
 for(const root of ['sv_client_history','sv_client_accounts','sv_commercial_pages','sisventas/ventas','sisventas/pagos',F.ROOT,Graph.FINANCIAL_ROOT])
  a.deepEqual(get(tree,root),get(initial,root),root);
 const row=tree.sv_client_history.v1.sources.ventas.v.row;
 a.deepEqual([row.totalCents,row.paidCents,row.balanceCents],[6000,1200,4800]);
}

test('dos lotes del escritor real desde la respuesta normalizada previa, historial y ambos índices',async()=>{
 const f=await prepare({kind:'delivery'});
 const u=await prepare({kind:'undoDelivery',before:f.after});
 for(const batch of [f,u]){
  const [start,write,release]=batch.events;
  a.equal(write.identity.uid,'u');
  const {opId,fence}=start.body;
  a.equal(write.identity.token.opId,opId);
  a.equal(release.identity.token.fence,fence);
  a.equal(write.identity.token.svClientHistoryWriterVersion,1);
  a.equal(write.identity.token.svOTLifecycleVersion,1);
  a.equal(write.identity.token.svOTDeliveryCommitVersion,1);
  a.equal(write.body.sv_labor_guard,null);
  a.equal(write.body['sv_labor_receipts/'+opId].result.operationId,opId);
  a.equal(get(batch.after,path).stockTransition.operationId,opId);
 }
 check(f.after,f.before,0);
 check(u.after,f.before,2);
 a.equal(get(u.after,path).audit.at(-1).reintegro,2);
 a.equal(get(u.after,path).audit.at(-1).ajusteAnulado,1);
});

test('una actualización por operación con sólo cambios y sin sobrescribir documentos ni auditoría',async()=>{
 const f=await prepare({kind:'delivery',leafWire:true});
 const u=await prepare({kind:'undoDelivery',before:f.after,leafWire:true});
 for(const batch of [f,u]){
  const [acquire,commit,release]=batch.events;
  const id=acquire.body.opId;
  a.equal(release.identity.token.opId,id);
  a.equal(commit.body.sv_labor_guard,null);
  a.equal(commit.body['sv_labor_receipts/'+id].result.operationId,id);
  for(const root of [path,sku,list,mirror]){
   a.equal(Object.hasOwn(commit.body,root),false);
   const changes=Object.entries(commit.body).filter(([p])=>p.startsWith(root+'/'));
   a.ok(changes.length>0);
   for(const [p,v] of changes){
    a.notEqual(F.sourceDigest(get(batch.before,p)),F.sourceDigest(v),p);
    a.equal(F.sourceDigest(get(batch.after,p)),F.sourceDigest(v),p);
   }
  }
  a.equal(Object.hasOwn(commit.body,path+'/audit'),false);
 }
 a.equal(u.events[1].body[path+'/audit/0'].remito.id,f.events[0].body.opId);
 check(f.after,f.before,0);
 check(u.after,f.before,2);
});

async function fixture(t,n){
 const dir=fs.mkdtempSync(Path.join(os.tmpdir(),'v4-ot-route-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=Path.join(dir,'ot.sqlite');
 const initial=await seed(n);
 initial.fixtureFence=marker;
 open({file,seed:initial}).close();
 local(dir,true).close();
 const inspect=fn=>{const db=open({file});try{return fn(db);}finally{db.close();}};
 const read=path=>inspect(db=>db.read(path));
 const f={initial,read,open:()=>open({file}),image:()=>inspect(db=>db.inspect()),posts:[],opens:0,lose:false};
 const auth=createBusinessAuth({verifyIdToken:async(token,revoked)=>{
  a.equal(revoked,true);
  if(token!=='synthetic')throw Error('invalid');
  return {uid:'u'};
 }},{ref:p=>({get:async()=>({val:()=>read(p)})})});
 f.route=createCoordinatedTrial({mode,databaseURL,businessAuth:auth,isService,openStore(){
  f.opens++;
  return open({file,normalizeCommit:true,checkpoint(stage){if(stage==='committed'&&f.lose)throw Error('respuesta interrumpida');}});
 }});
 f.use=async(id,fn)=>{
  const client=local(dir);
  const app={options:{databaseURL}},user={uid:'u',getIdTokenResult:async()=>({token:'synthetic',claims:{}}),getIdToken:async()=>'synthetic'};
  const root={document:new EventTarget(),fbApp:app,fbDB:{app},fbAuth:{app,currentUser:user},
   currentUserUid:user.uid,currentRole:'admin',currentUser:'QA',isAuthenticated:true,
   fetch:a.fail,fbUpdate:a.fail,fbRef:a.fail,setTimeout,clearTimeout,
   crypto:{randomUUID:()=>id},PERMISOS_ROLES:initial.sv_permisos,
   permisoModulo:m=>initial.sv_permisos.admin.indiceModulos[m]===true,
   tienePermiso:action=>{
    if(action!=='ot.entregarMateriales')return false;
    const profile=read('sv_chat_roles/u');
    const cfg=read('sv_permisos/'+profile.rol);
    return require('../cotizador/ot-lifecycle-policy').authority(profile,cfg,'delivery').role===root.currentRole;
   },
   svPuedeLeerDominio:d=>d==='ordenesTrabajo'&&root.permisoModulo('ordentrabajo'),
   svCapturarContextoOperacion:()=>()=>root.fbAuth.currentUser===user&&root.fbDB.app===app,
   sessionStorage:client.pendingStorage};
  require('node:vm').runInNewContext(fs.readFileSync(require.resolve('../js/core/service-auth'),'utf8'),{window:root});
  let trial;
  try{
   // La cobertura RAM pertenece al montaje de ensayo, jamás acredita reglas instaladas.
   trial=await install(root,{cutId:'trial',verifyCoverage:require('./helpers/ot-coverage-ram.cjs'),readFresh:read,
    send(raw,authorization,signal){
     signal.throwIfAborted();
     const body=JSON.parse(raw);
     f.posts.push(body);
     return f.route({method:'POST',headers:{authorization}},'/v4/ot/materials',body);
    }});
   a.equal(trial.lifecycle.canUndoDelivery(),true);
   a.equal(trial.lifecycle.route('close'),'service');
   return await fn(trial.lifecycle,client);
  }finally{trial?.dispose();client.close();}
 };
 return f;
}

for(const n of [null,0,2,5])test('transporte de sesión y SQLite, respuesta interrumpida y reapertura, general '+n,async t=>{
 const f=await fixture(t,n);
 let revision=1;
 for(const [id,draft]of [['delivery-01',{entregas:[{index:0,qty:3}]}],['undo-delivery-01',{undoDelivery:'delivery-01'}]]){
  f.lose=true;
  const ot={...f.read(path),fbKey:'ot'};
  await f.use(id,async(api,client)=>{
   await a.rejects(api.save(ot,draft,{kind:'delivery'}),{code:'SV_STOCK_WRITE_UNCONFIRMED'});
   a.ok(client.pending());
  });
  f.lose=false;
  const after=f.image();
  a.equal(after.seq,++revision);
  check(after.data,f.initial,id==='delivery-01'?Math.max(0,n-3):n??0);
  await f.use('unused',async(api,client)=>{
   await a.rejects(api.prepare(ot,{kind:'delivery'}),{code:'SV_STOCK_WRITE_UNCONFIRMED'});
   const saved=await api.resolve(ot);
   a.equal(saved.confirmed,true);
   a.equal(saved.ot.stockTransition.operationId,id);
   a.equal((await api.resolve(ot)).status,'none');
   a.equal(client.pending(),undefined);
  });
  a.equal(f.posts.length,revision-1);
  a.equal(f.opens,revision-1);
  a.deepEqual(f.image(),after);
  const db=f.open();
  try{
   const identity={uid:'u',claims:{uid:'u'}};
   const svc=Service.create({mode,store:db,isService,session:()=>identity});
   const request=f.posts.at(-1).intent;
   const ack=await svc.resolve(request);
   a.equal(ack.backupHash,F.digest(db.readBackup(id)));
   a.equal(ack.operationId,id);
   a.deepEqual(await svc.execute(request),ack);
   a.deepEqual(db.inspect(),after);
  }finally{db.close();}
 }
 const audit=f.read(path).audit.at(-1);
 a.equal(audit.reintegro,Math.min(n??0,3));
 a.equal(audit.ajusteAnulado,3-Math.min(n??0,3));
 a.equal(audit.remito.id,'delivery-01');
});

test('dos ciclos con reapertura SQLite conservan el primer remito y ambas reversiones',async t=>{
 const f=await fixture(t,2);
 let prior;
 for(const cycle of [1,2]){
  const delivery='delivery-'+cycle;
  for(const [id,draft]of [[delivery,{entregas:[{index:0,qty:3}]}],['reverse-'+cycle,{undoDelivery:delivery}]]){
   await f.use(id,async api=>{
    await api.save({...f.read(path),fbKey:'ot'},draft,{kind:'delivery'});
    a.equal(f.read(path).stockTransition.operationId,id);
   });
  }
  check(f.image().data,f.initial,2);
  const audit=f.read(path).audit;
  a.equal(audit.length,cycle);
  a.equal(audit.at(-1).remito.id,delivery);
  if(prior)a.deepEqual(audit[0],prior);
  prior=audit[0];
 }
 a.equal(f.image().seq,5);
 a.equal(f.posts.length,4);
});

for(const [p,v,reason]of [
 [F.ROOT+'/sales/v/sourceHash','0'.repeat(64),'sale-source'],
 [Graph.FINANCIAL_ROOT+'/sales/v/sourceHash','0'.repeat(64),'sale-source'],
 ['sv_client_history/v1/sources/ventas/v/row/paidCents',2400,'sale-balance'],
 ['sv_client_accounts/v1/sources/sales/v/public/balanceCents',0,'sale-balance'],
 ['sv_commercial_pages/v1/records/sales/v/totalCents',42,'sale-balance']
])test('sin movimiento ante divergencia de '+p,async t=>{
 const f=await fixture(t,2),db=f.open();
 try{
  const identity={uid:'u',claims:{uid:'u'}};
  const service=Service.create({mode,store:db,isService,session:()=>identity});
  const body=await intent(f.initial,'delivery');
  db.change(p,v);
  const previous=db.inspect();
  await a.rejects(service.execute(body),{reason});
  a.deepEqual(db.inspect(),previous);
  a.equal(db.readBackup(body.operationId),null);
 }finally{db.close();}
});

test('no reutiliza el acuse de otro corte y no admite un segundo escritor',async t=>{
 a.throws(()=>createCoordinatedTrial({mode,atomicCommit:a.fail,openStore:a.fail,isService}));
 const f=await fixture(t,2);
 const body=await intent(f.initial,'delivery');
 const req={method:'POST',headers:{authorization:'Bearer invalid'}};
 const packet={databaseURL,cutId:'trial',intent:body};
 const invoke=()=>f.route(req,'/v4/ot/materials',packet);
 a.equal((await invoke()).status,401);
 req.headers.authorization='Bearer synthetic';
 packet.databaseURL='https://another.invalid';
 a.equal((await invoke()).status,409);
 a.equal(f.opens,0);
 packet.databaseURL=databaseURL;
 a.equal((await invoke()).status,200);
 const db=f.open();
 try{
  const identity={uid:'u',claims:{uid:'u'}};
  const service=Service.create({mode,store:db,isService,session:()=>identity});
  db.change('sisventas/config/stockFlow/cutId','nuevo');
  const before=db.inspect();
  await a.rejects(service.resolve(body),{reason:'cut'});
  await a.rejects(service.execute(body),{reason:'cut'});
  a.deepEqual(db.inspect(),before);
 }finally{db.close();}
});
