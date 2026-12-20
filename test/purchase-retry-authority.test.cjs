'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{createRequire}=require('node:module'),vm=require('node:vm');
const fixture=require.resolve('./helpers/purchase-receipt-interleave.cjs'),local=createRequire(fixture);
const F=require('../cotizador/sale-financial-dependencies-model');
const gather=require('./helpers/purchase-gather-fixture.cjs');
const Commercial=require('../js/core/purchase-commercial');
// Reuse the real issuer fixture. Seed two sales before building indexes and enable
// the combined planner only in this RAM test, as the issuer composition allows.
function joined(get,set){
 const seed=gather();
 for(const [key,row] of seed.data)if(!key.startsWith('sisventas/ventas/'))set(key,row);
 const sale={...get('sisventas/ventas/s'),listaMaterialesId:'venta_s',items:seed.data.get('sisventas/ventas/s').items};
 delete sale.ordenesCompraIds;
 set('sisventas/ventas/s',sale);
 set('sisventas/ventas/s2',{...sale,id:'V-SECOND',listaMaterialesId:'venta_s2'});
 set('sisventas/listas_materiales/venta_s2',{...get('sisventas/listas_materiales/venta_s'),ventaFbKey:'s2',ventaId:'V-SECOND',numero:'LM-SECOND'});
}
const src=fs.readFileSync(fixture,'utf8').replace('if(!operatorBackend)for(const domain','if(arguments[0].combined)joined(get,set);if(!operatorBackend)for(const domain')
 .replace('await businessPlan(stockMode===undefined?args:{...args,stockMode})','await businessPlan({...args,gatherEnabled:true,stockMode})')
 .replace('return{execute:async','return{client,storage,events,set,execute:async');
const {create}=vm.compileFunction(src+'\nreturn module.exports;',['require','module','__dirname','joined'])(local,{exports:{}},path.dirname(fixture),joined);
function open(f,sdk){const api=Commercial.create(f.client);api.install({...f.sdk,...sdk});return api;}
function run(f,api,kind){
 if(kind==='manual-order')return api.execute(kind,{providerKey:'fixture',number:'OC-0042',date:'2026-12-15',items:[{productKey:'P',quantity:2,unitCost:12.5}]});
 if(kind==='gather-sources')return api.gatherSources({preparationKey:null,expectedPreparationHash:null,sources:['s','s2'].map(key=>({kind:'sale',key,sourceHash:F.sourceDigest(f.get('sisventas/ventas/'+key))}))});
 return api.capture('sisventas/ordenes/o').then(snapshot=>api.execute(kind,{orderKey:'o',lines:[{index:0,quantity:1,unitCost:20,providerKey:'fixture'}]},snapshot));
}
function roundtrip(f){
 for(const role of ['administrativo','admin']){
  f.set('sv_chat_roles/u/rol',role);f.client.currentRole=role;
  f.client._svOperacionesSesionEpoch=(f.client._svOperacionesSesionEpoch||0)+1;
  f.events.dispatchEvent(new Event('sisventas:role-changed'));
 }
 f.client.PERMISOS_ROLES.admin.indiceRevision=2;f.set('sv_permisos/admin/indiceRevision',2);
}
async function init(t,kind,mode='revision'){
 const f=await create({cleanStock:true,stockMode:'clean-v1',aligned:true,newSku:kind==='manual-order',combined:kind==='gather-sources'});
 t.after(()=>f.close());
 const initial=f.get('sisventas');
 const api=open(f,{update:async(r,patch)=>{
  a.equal(Object.keys(patch).length,1);
  if(mode!=='queued')await f.sdk.update(r,patch);
  else f.set(Object.keys(patch)[0],Object.values(patch)[0]);
  throw Error('request ACK lost');
 }});
 await a.rejects(run(f,api,kind),{code:'SV_PURCHASE_REQUEST_UNCONFIRMED'});
 a.equal(f.storage.size,1);
 const [key,raw]=[...f.storage][0],d=JSON.parse(raw),id=d.operationId;
 a.equal(d.phase,'request');a.equal(d.kind,kind);
 const approval=f.get('sv_purchase_approvals/'+id);
 if(mode!=='queued'){
  a.ok(approval,JSON.stringify(f.beforeBarrier().beforeBarrierErrors));
  a.equal(approval.status,undefined,JSON.stringify(f.beforeBarrier().beforeBarrierErrors));
  a.equal(approval.permissionRevision,1);a.equal(approval.role,'admin');
 }
 if(mode==='revision'||mode==='queued')roundtrip(f);
 if(mode==='version'){
  f.client.fbAuth.currentUser.getIdTokenResult=async()=>({claims:{svAccessVersion:2}});
  f.set('sv_access_resets/u/version',2);
 }
 if(mode!=='unchanged')t.after(()=>{a.deepEqual(f.get('sisventas'),initial);});
 return {f,key,id,raw,approval};
}

for(const kind of ['receipt','manual-order','gather-sources'])for(const mode of ['revision','version']){
 test('OC · '+kind+' tras cambio de '+mode+' no pasa a committing y acepta sólo verificación vigente',async t=>{
  const {f,key,id,raw,approval}=await init(t,kind,mode);
  const attempts=[],api=open(f,{update:async(r,patch)=>{
   attempts.push(patch);
   if(Object.values(patch)[0].kind!=='resolve')throw Object.assign(Error('lote inesperado'),{code:'PERMISSION_DENIED'});
   return f.sdk.update(r,patch);
  }});
  a.equal(approval.accessVersion,1);
  if(kind==='gather-sources')a.equal(Object.keys(approval.records).length,3);
  if(kind==='manual-order')a.equal(Object.keys(approval.records).length,2);
  const error=await run(f,api,kind).then(()=>null,e=>e);
  a.equal(attempts.length,0,'se intentó enviar un lote con aprobación anterior');
  a.equal(error?.code,'SV_PURCHASE_APPROVAL_PENDING');
  a.equal(f.storage.get(key),raw);a.equal(f.get('sv_purchase_receipts/'+id),null);
  a.equal(api.canResolvePending(),true);
  a.deepEqual(await api.resolvePending(),{pending:false,committed:false});
  a.equal(f.storage.has(key),false);a.equal(f.get('sv_purchase_receipts/'+id).rejected,true);
  a.deepEqual(f.sdkWrites.map(p=>Object.values(p)[0].kind),[kind,'resolve']);
  const resolution=Object.values(f.sdkWrites[1])[0];
  a.equal(resolution.input.targetOperationId,id);
  a.equal(resolution.permissionRevision,mode==='revision'?2:1);
  a.equal(resolution.accessVersion,mode==='version'?2:1);
 });
}
test('OC · aprobación aún vigente, mismo ID y un solo lote de borrador',async t=>{
 const {f,key,id}=await init(t,'manual-order','unchanged');
 const api=open(f),pending=run(f,api,'manual-order');
 await Promise.race([f.reached,pending.then(()=>a.fail('faltó el lote'))]);
 await f.project();
 a.equal((await pending).committed,true);
 a.equal(f.storage.has(key),false);a.equal(f.sdkWrites.length,2);
 a.equal(f.get('sv_purchase_receipts/'+id).committed,true);
 const orders=Object.values(f.get('sisventas/ordenes'));
 a.equal(orders.length,1);a.equal(orders[0].estado,'borrador');a.equal(orders[0].total,25);
 a.equal(f.get('sisventas/inventario_operativo/P/enCompra'),2);
});
test('OC · acuse perdido en committing, otra revisión no reenvía y recupera el comprobante',async t=>{
 const {f,key,id}=await init(t,'manual-order','unchanged');
 const api=open(f,{update:async(r,patch)=>{
  await f.sdk.update(r,patch);f.client._svOperacionesSesionEpoch=1;f.endSession();throw Error('acuse perdido');
 }});
 await a.rejects(run(f,api,'manual-order'),{code:'SV_PURCHASE_SESSION'});
 a.equal(JSON.parse(f.storage.get(key)).phase,'committing');
 a.equal(f.get('sv_purchase_receipts/'+id).committed,true);
 a.equal(f.get('sv_purchase_pending/'+id),true);
 roundtrip(f);
 const observing=Promise.withResolvers(),next=open(f,{onValue(ref,fn,err){
  const stop=f.sdk.onValue(ref,fn,err);
  if(ref.path==='sv_purchase_pending/'+id)observing.resolve();
  return stop;
 }});
 const retry=run(f,next,'manual-order');
 await Promise.race([observing.promise,retry.then(()=>a.fail('se adelantó a la proyección'))]);
 a.equal(JSON.parse(f.storage.get(key)).phase,'projecting');a.equal(f.sdkWrites.length,2);
 await f.project();a.equal((await retry).committed,true);a.equal(f.sdkWrites.length,2);
 a.equal(f.storage.has(key),false);a.equal(Object.keys(f.get('sisventas/ordenes')).length,1);
});
test('OC · solicitud previa sin aprobación, el emisor antiguo no confirma y Verificar resuelve sin lote',async t=>{
 const {f,key,id}=await init(t,'manual-order','queued');
 await a.rejects(f.issuer.process(id),{code:'SV_PURCHASE_AUTH_CHANGED'});
 a.equal(f.get('sv_purchase_approvals/'+id),null);
 a.deepEqual(await open(f).resolvePending(),{pending:false,committed:false});
 a.equal(f.storage.has(key),false);a.equal(f.get('sv_purchase_receipts/'+id).rejected,true);
 a.deepEqual(f.sdkWrites.map(p=>Object.values(p)[0].kind),['resolve']);
 await f.issuer.process(id);a.equal(f.get('sv_purchase_approvals/'+id),null);
});

test('OC · primera aprobación con revisión distinta deja el pedido para Verificar',async t=>{
 const f=await create({newSku:true,cleanStock:true,stockMode:'clean-v1'});t.after(()=>f.close());
 const writes=[],api=open(f,{update:async(r,patch)=>{
  writes.push(patch);
  if(writes.length>1)throw Object.assign(Error('lote inesperado'),{code:'PERMISSION_DENIED'});
  await f.sdk.update(r,patch);
  const id=f.operationId;
  a.equal(f.get('sv_purchase_approvals/'+id).permissionRevision,1);
  f.set('sv_purchase_approvals/'+id+'/permissionRevision',2);
 }});
 await a.rejects(run(f,api,'manual-order'),{code:'SV_PURCHASE_APPROVAL_PENDING'});
 a.equal(writes.length,1);a.equal(api.canResolvePending(),true);
 a.equal(JSON.parse([...f.storage.values()][0]).phase,'request');
 a.equal(f.get('sv_purchase_receipts/'+f.operationId),null);
});
