'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),Path=require('node:path');
const {lab,path,sku,mirror,get,set,Lists,Op}=require('./helpers/qa-ot-screen.cjs');
const {createCoordinatedBackend}=require('./helpers/coordinated-backend.cjs');
const {apply}=require('./helpers/labor-ui-flow.cjs');
const Graph=require('../cotizador/sale-delete-target-index');
const Financial=require('../cotizador/sale-financial-dependencies-model');
const Service=require('../cotizador/ot-coordinated-delivery-local-v4');
const Client=require('../js/core/v4/ot-joint-session');
const Adapter=require('../js/core/stock-clean-ot-adapter.v1');
const {open}=require('./helpers/ot-history-sqlite.cjs');
const list='sisventas/listados_resumen/ordenes_trabajo/ot';
async function setup(t,n,configure=()=>{}){
 const {db}=await lab(n);
 db.sisventas.ventas.v.clienteFbKey='c';
 configure(db);
 const b=await createCoordinatedBackend(db.sisventas);
 const {state}=b;
 for(const [root,mirrorRoot]of [['ordenes_trabajo','listados_resumen'],['inventario_operativo','compras_resumen']]){
  const rows=b.get('sisventas/'+root)||{};
  set(state,'sisventas/'+mirrorRoot+'/'+root+'/_svCoverage',{schema:1,ready:true,
   baselineCount:Object.keys(rows).length,sourceHash:require('../cotizador/labor-guard').digest(rows)});
 }
 const config={schema:1,ready:true,generation:'local'};
 apply(state,{'sv_operational_read_config':config,'sv_record_list_config':config,
  'sv_labor_config/otLifecycleVersion':1,'sv_labor_config/otDeliveryVersion':1,
  'sv_chat_directorio/u':{nombre:'QA'},sv_permisos:db.sv_permisos,
  fixtureFence:{schema:1,verified:true,canonicalOT:true,inventory:true,rulesDigest:'f'.repeat(64)}});
 apply(state,(await Financial.prepare({ventas:b.get('sisventas/ventas'),gastos:{},ctaemp:{},comisiones_generacion:{},sv_commission_generation:{}},{generation:'financial-local'})).patch);
 apply(state,(await Graph.prepare(Object.fromEntries(Graph.roots.map(p=>[p,b.get(p)])),{generation:'graph-local'})).patch);
 const directory=fs.mkdtempSync(Path.join(os.tmpdir(),'v4-ot-history-'));
 const file=Path.join(directory,'fiction.sqlite'),handles=[];
 const f={identity:{uid:'u',claims:{uid:'u'}},hook(){}};
 f.connect=seed=>{
  const store=open({file,seed,checkpoint:p=>f.hook(p)});
  handles.push(store);
  const service=Service.create({mode:'v4-fictional',store,session:()=>f.identity,isService:(_,p)=>p.service});
  return {store,...service};
 };
 t.after(()=>{for(const h of handles)h.close();fs.rmSync(directory,{recursive:true,force:true});});
 Object.assign(f,f.connect(state));
 f.intent=async (operationId,undo,rows)=>{
  const actor={uid:'u',role:'admin',name:'QA',permissionRevision:1,accessVersion:null};
  let body;
  const pending=new Map();
  const pendingStorage={getItem:k=>pending.get(k)??null,setItem:(k,v)=>pending.set(k,v),removeItem:k=>pending.delete(k)};
  const adapter=Adapter.create({pendingStorage,databaseId:'lab',readFresh:f.store.read,capture:()=>actor,current:()=>true,operationId:()=>operationId,
   isService:(_,p)=>p.service,update:a.fail,joint:Client.create(async data=>{body=data;return {committed:true,operationId};})});
  const handle=await adapter.prepare({otKey:'ot',kind:'delivery',expectedRevision:f.store.read(path).stockFlowRevision});
  await adapter.save(handle,undo?[{undoDelivery:undo}]:rows||[{rowKey:'0',productKey:'p',quantity:3}]);
  return body;
 };
 return f;
}

async function parity(f){
 const data=f.store.inspect().data,ot=get(data,path);
 a.deepEqual(get(data,list),Lists.summary('ordenes_trabajo',ot));
 a.deepEqual(get(data,mirror),Op.summary('inventario_operativo',get(data,sku)));
 Graph.validateRecord(path,ot,get(data,Graph.recordPath(path)));
 const rebuilt=await createCoordinatedBackend(data.sisventas);
 for(const root of ['sv_client_history','sv_client_accounts','sv_commercial_pages'])
  a.deepEqual(data[root],rebuilt.state[root]);
}
for(const n of [null,0,2,5])test('historial y dos índices, entrega y reversión con saldo '+n,async t=>{
 const f=await setup(t,n);
 const delivery=await f.intent('delivery-local-01');
 const ack=await f.execute(delivery);
 a.equal(f.store.read(sku).general,Math.max(0,n-3));
 a.equal(f.store.readBackup(delivery.operationId).originals[sku]?.general??null,n);
 a.equal(f.store.read(path).remitosEntrega[delivery.operationId].ajustesStock?.[0]?.regularizado??0,Math.max(0,3-n));
 await parity(f);
 const undo=await f.intent('undo-local-01',delivery.operationId);
 const ack2=await f.execute(undo);
 a.equal(f.store.read(sku).general,n??0);
 a.equal(f.store.read(path).audit.at(-1).tipo,'entrega_deshecha');
 await parity(f);
 const reload=f.connect();
 a.deepEqual(await reload.execute(delivery),ack);
 a.deepEqual(await reload.execute(undo),ack2);
 a.equal(reload.store.inspect().seq,3);
});

for(const [name,p,v] of [
 ['rol','sv_chat_roles/u/activo',false],
 ['revisión','sv_permisos/admin/indiceRevision',3],
 ['configuración de historial','sv_client_history_config/ready',false],
 ['cobertura de listado','sisventas/listados_resumen/ordenes_trabajo/_svCoverage/ready',false],
 ['cobertura de inventario','sisventas/compras_resumen/inventario_operativo/_svCoverage/ready',false],
 ['cobertura financiera',Financial.ROOT+'/coverage',null],
 ['índice inverso',Graph.CONFIG+'/ready',false],
 ['incongruencia de inventario',mirror+'/general',20],
 ['evidencia de protocolo','fixtureFence/verified',false],
 ['origen',path+'/conversionId','ciclo-ajeno']
])test('rechaza sin efectos por '+name,async t=>{
 const f=await setup(t,2),intent=await f.intent('delivery-test-01');
 f.store.change(p,v);
 const before=f.store.inspect();
 await a.rejects(f.execute(intent));
 a.deepEqual(f.store.inspect(),before);a.equal(f.store.readBackup(intent.operationId),null);
});
for(const [name,p,v]of [
 ['historial','sv_client_history/v1/state/revision',9],
 ['stock',sku+'/general',7],
 ['cambio de permisos','sv_permisos/admin/acciones/ot/entregarMateriales',false],
 ['cambio de OT',path+'/estado','cerrada'],
 ['corte','sisventas/config/stockFlow/cutId','nuevo']
])test('otro escritor modifica '+name+' antes de publicar',async t=>{
 const f=await setup(t,2),other=f.connect(),intent=await f.intent('race-test-01');
 let concurrent;
 f.hook=stage=>{if(stage==='ready'){other.store.change(p,v);concurrent=other.store.inspect();}};
 await a.rejects(f.execute(intent),/corte concurrente/);
 a.deepEqual(f.store.inspect(),concurrent);
 a.equal(f.store.readBackup(intent.operationId),null);
});
test('rollback del respaldo y recuperación de acuse perdido sin reenviar',async t=>{
 const f=await setup(t,null),delivery=await f.intent('delivery-test-02');
 for(const intent of [delivery,null]){
  const command=intent||await f.intent('reverse-test-02',delivery.operationId);
  const before=f.store.inspect();
  f.hook=stage=>{if(stage==='backup')throw Error('interrupción');};
  await a.rejects(f.execute(command),/interrupción/);
  a.deepEqual(f.store.inspect(),before);a.equal(f.store.readBackup(command.operationId),null);
  f.hook=stage=>{if(stage==='committed')throw Error('sin acuse');};
  await a.rejects(f.execute(command),/sin acuse/);
  const after=f.store.inspect();
  a.equal(after.seq,before.seq+1);
  const reopened=f.connect();
  const receipt=await reopened.resolve(command);
  a.deepEqual(await reopened.execute(command),receipt);
  a.equal(receipt.committed,true);
  await a.rejects(reopened.execute({...command,hash:'0'.repeat(64)}));
  a.deepEqual(f.store.inspect(),after);
 }
 f.store.change('sv_permisos/admin/acciones/ot/entregarMateriales',false);
 await a.rejects(f.execute(delivery));
});
test('dos productos, auditoría previa y recuperación de sólo lo descontado',async t=>{
 const f=await setup(t,2,db=>{
  const ot=get(db,path);
  ot.audit=[{tipo:'nota',accion:'conservar'}];
  ot.materiales.push({...ot.materiales[0],productoKey:'q'});
  set(db,path,ot);set(db,list,Lists.summary('ordenes_trabajo',ot));
  set(db,'sisventas/productos/q',get(db,'sisventas/productos/p'));
  const stock={...get(db,sku),general:6};
  set(db,sku.slice(0,-1)+'q',stock);set(db,mirror.slice(0,-1)+'q',Op.summary('inventario_operativo',stock));
 });
 const delivery=await f.intent('delivery-multi-01',null,['p','q'].map((productKey,i)=>({productKey,rowKey:String(i),quantity:3})));
 await f.execute(delivery);
 a.equal(f.store.read(sku).general,0);a.equal(f.store.read(sku.slice(0,-1)+'q').general,3);
 await f.execute(await f.intent('reverse-multi-01',delivery.operationId));
 a.equal(f.store.read(sku).general,2);a.equal(f.store.read(sku.slice(0,-1)+'q').general,6);
 const audit=f.store.read(path).audit;
 a.equal(audit.length,2);a.equal(audit[0].accion,'conservar');
 await parity(f);
});

test('consulta sin efecto, sesión reemplazada y comprobante sin respaldo',async t=>{
 const f=await setup(t,5),delivery=await f.intent('delivery-check-01');
 const start=f.store.inspect();
 a.equal((await f.resolve(delivery)).status,'unconfirmed');
 a.deepEqual(f.store.inspect(),start);
 f.hook=stage=>{if(stage==='backup')f.identity=structuredClone(f.identity);};
 await a.rejects(f.execute(delivery),{reason:'session'});
 a.deepEqual(f.store.inspect(),start);
 f.hook=()=>{};
 await f.execute(delivery);
 const end=f.store.inspect();
 f.store.readBackup=()=>null;
 await a.rejects(f.resolve(delivery),{reason:'backup'});
 await a.rejects(f.execute(delivery),{reason:'backup'});
 a.deepEqual(f.store.inspect(),end);
});
test('no admite custodia, parches suministrados ni identidad suplantada',async t=>{
 const f=await setup(t,5),delivery=await f.intent('delivery-check-02');
 const before=f.store.inspect();
 await a.rejects(f.execute({...delivery,kind:'custody'}),{reason:'input'});
 await a.rejects(f.execute({...delivery,patch:{}}),{reason:'input'});
 f.identity.realUid='otro';
 await a.rejects(f.execute(delivery),{reason:'session'});
 a.deepEqual(f.store.inspect(),before);
});
