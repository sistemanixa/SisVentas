'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{createRequire}=require('node:module');
const fixture=require.resolve('./helpers/purchase-receipt-interleave.cjs'),local=createRequire(fixture);
const read=file=>fs.readFileSync(file,'utf8');
const req=require;
// Only expose the laboratory transport, per-tab state and role fixture, never modify product code.
const seed=read(fixture)
 .replace('const commercial=require(', "const watching=Promise.withResolvers(),onValue=sdk.onValue;sdk.onValue=(r,cb,err)=>{const stop=onValue(r,cb,err);if(r.path.startsWith('sv_purchase_pending/'))watching.resolve(r.path);return stop;};const commercial=require(")
 .replace('return{execute:async','return{client,storage,events,set,watching:watching.promise,execute:async');
const create=require('node:vm').compileFunction(seed+'\nreturn create;',['require','module','__dirname'])(local,{exports:{}},path.dirname(fixture));
const Commercial=req('../js/core/purchase-commercial'),Policy=req('../js/core/purchase-action-policy.v1');
const A='admin',B='administrativo';
function descriptor(f){
 const k='sv:purchase:commercial:v2:'+encodeURIComponent(f.client.fbApp.options.databaseURL.slice(0,-1))+':u';
 return JSON.parse(f.storage.get(k)||'null');
}
function role(f,name){
 const profile=f.get('sv_permisos/'+name);
 a.equal(Policy.allowed({role:name,permissions:profile,kind:'receipt'}),true);
 f.set('sv_chat_roles/u/rol',name);f.client.currentRole=name;
 f.client._svOperacionesSesionEpoch=(f.client._svOperacionesSesionEpoch||0)+1;
 f.events.dispatchEvent(new Event('sisventas:role-changed'));
 a.equal(f.get('sv_chat_roles/u/rol'),name);
 a.equal(f.client.fbAuth.currentUser.uid,'u');
}
function financial(f){
 return ['sisventas','sv_purchase_receipts','sv_commercial_pages','sv_client_accounts','sv_labor_indexes/paymentRefs_v1'].map(p=>f.get(p));
}
function summary(f){
 const writes=f.sdkWrites,reqs=writes.filter(p=>Object.keys(p).some(k=>k.startsWith('sv_purchase_requests/')));
 const resolves=reqs.filter(o=>Object.values(o)[0].kind==='resolve');
 const d=descriptor(f);
 return {business:writes.length-reqs.length,requests:reqs.length-resolves.length,verifications:resolves.length,role:f.client.currentRole,phase:d?.phase||null,resolutionId:d?.resolutionId||null};
}
async function lost(t,build){
 const f=await create({aligned:true,cleanStock:true,loseBusinessAck:true});
 // Two authorized roles with the same revision, UID, version, database and storage.
 const b={...f.get('sv_permisos/admin'),acciones:{ordenes:{registrarRecepcion:true}}};
 f.set('sv_permisos/'+B,b);f.client.PERMISOS_ROLES[B]=structuredClone(b);
 const receive=build?f.execute('receipt',build(f),'sisventas/ordenes/o'):f.receive();t.after(async()=>{await f.close();await receive.catch(()=>{});});
 await Promise.race([f.reached,receive.then(()=>a.fail('missing business barrier'))]);
 a.equal(await Promise.race([f.watching,receive]),'sv_purchase_pending/'+f.operationId);a.equal(f.businessAckLost,true);
 a.equal(f.get('sv_purchase_receipts/'+f.operationId).committed,true);
 a.equal(f.get('sv_purchase_pending/'+f.operationId),true);
 f.endSession();
 await a.rejects(receive,{code:'SV_PURCHASE_SESSION'});
 await f.project();
 a.equal(f.get('sv_purchase_pending/'+f.operationId),null);
 a.equal(f.get('sv_purchase_commercial_active'),null);
 a.equal(f.get('sv_client_accounts_config/ready'),true);
 a.equal(f.get('sv_commercial_pages_config/ready'),true);
 a.equal(f.get('sisventas/ordenes/o/items/0/cantidadRecibida'),1);
 a.equal(f.get('sisventas/inventario_operativo/P/general'),11);
 const d=descriptor(f);a.equal(d.operationId,f.operationId);a.ok(['committing','projecting'].includes(d.phase));
 a.equal(f.get('sv_purchase_requests/'+f.operationId).role,A);
 const initial=financial(f);
 t.after(()=>{
  a.deepEqual(financial(f),initial);
  a.equal(summary(f).business,1);a.equal(summary(f).requests,1);
  a.equal(f.get('sisventas/ordenes/o/recepciones').length,1);

 });
 return f;
}
// Split the SDK request acknowledgement from the issuer event. Reads are RAM snapshots,
// not emulated Rules. Fail the test for any additional business submission.
function reopen(f,{afterIssue=()=>{},previewOnly=false}={}){
 const api=Commercial.create(f.client),reads=[],events=[];
 api.install({...f.sdk,
  get:async r=>{reads.push(r.path);return f.sdk.get(r);},
  onValue(r,fn,err){
   reads.push(r.path);

   return f.sdk.onValue(r,fn,err);
  },
  async update(ref,patch){
   a.equal(ref.path,'');a.equal(previewOnly,false);a.equal(Object.keys(patch).length,1);
   const [[p,v]]=Object.entries(patch);
   a.equal(v.kind,'resolve');a.equal(v.input.targetOperationId,f.operationId);
   a.equal(p,'sv_purchase_requests/'+v.operationId);a.equal(f.get(p),null);
   f.sdkWrites.push(structuredClone(patch));f.set(p,v);
   try{events.push(await f.issuer.process(v.operationId));}
   catch(e){events.push({code:e.code,status:e.statusCode});throw e;}
   afterIssue(v.operationId);f.emit();
  }
 });
 return {api,reads,events};
}
function journal(f){return [...f.storage.entries()].find(([key])=>key.startsWith('sv:purchase:commercial:v2:'));}
function legacy(f){
 const [key,text]=journal(f),d=JSON.parse(text);
 a.equal(d.originRole,A);delete d.originRole;f.storage.set(key,JSON.stringify(d));
}
async function resolveAsA(f,{reuse=false}={}){
 role(f,A);
 const session=reopen(f,{previewOnly:reuse});
 const n=f.sdkWrites.length;
 a.equal(session.api.canResolvePending(),true);
 a.equal((await session.api.resolveReceipt('o')).status,'committed');
 a.equal(session.reads.filter(p=>p==='sv_purchase_requests/'+f.operationId).length,1);
 a.equal(f.sdkWrites.length-n,reuse?0:1);
 a.equal(summary(f).verifications,1);a.equal(descriptor(f),null);
}
async function halted(f){
 const first=reopen(f,{afterIssue(id){a.equal(f.get('sv_purchase_approvals/'+id).role,A);f.endSession();}});
 await a.rejects(first.api.resolveReceipt('o'),{code:'SV_PURCHASE_SESSION'});
 a.equal(first.events[0].status,'resolved');
 const d=descriptor(f);a.ok(d.resolutionId);return d.resolutionId;
}
for(const old of [false,true])for(const issued of [false,true]){
 test('OC · rol permitido A → B → A tras acuse perdido, diario '+(old?'antiguo':'nuevo')+', resolución '+(issued?'emitida':'nueva'),async t=>{
  const f=await lost(t);a.equal(descriptor(f).originRole,A);
  if(issued)await halted(f);
  if(old)legacy(f);
  role(f,B);const original=journal(f),n=f.sdkWrites.length;
  const other=reopen(f,{previewOnly:true});a.equal(other.api.canResolvePending(),old);
  for(const call of [()=>other.api.resolveReceipt('o'),()=>other.api.resolvePending()]){
   await a.rejects(call(),{code:'SV_PURCHASE_UNRESOLVED'});
   a.deepEqual(journal(f),original);a.equal(f.sdkWrites.length,n);
  }
  a.equal(other.reads.filter(p=>p==='sv_purchase_requests/'+f.operationId).length,old?2:0);
  a.ok(!other.reads.some(p=>p.startsWith('sv_purchase_approvals/')));
  await resolveAsA(f,{reuse:issued});
 });
}
test('OC · el cambio mientras llega la aprobación conserva el mismo ID para A',async t=>{
 const f=await lost(t);
 const first=reopen(f,{afterIssue(){role(f,B);}});
 await a.rejects(first.api.resolveReceipt('o'),{code:'SV_PURCHASE_SESSION'});
 a.equal(f.get('sv_purchase_approvals/'+descriptor(f).resolutionId).role,A);
 await resolveAsA(f,{reuse:true});
});
test('OC · el emisor admite una verificación del rol original con nueva revisión de permisos',async t=>{
 const f=await lost(t);legacy(f);
 f.client.PERMISOS_ROLES[A].indiceRevision=2;f.set('sv_permisos/'+A+'/indiceRevision',2);
 await resolveAsA(f);
 const q=Object.values(f.sdkWrites.at(-1))[0];
 a.equal(q.permissionRevision,2);a.equal(f.get('sv_purchase_approvals/'+q.operationId).permissionRevision,2);
});
test('OC · una verificación anterior de B no se acepta ni se rota con A',async t=>{
 const f=await lost(t);legacy(f);
 const [key,text]=journal(f),d=JSON.parse(text);d.resolutionId='resolve_other_role';
 f.storage.set(key,JSON.stringify(d));
 f.set('sv_purchase_requests/'+d.resolutionId,{schema:1,operationId:d.resolutionId,kind:'resolve',actorUid:'u',role:B,permissionRevision:1,accessVersion:1,input:{targetOperationId:d.operationId}});
 const saved=journal(f),api=reopen(f,{previewOnly:true});
 await a.rejects(api.api.resolvePending(),{code:'SV_PURCHASE_REQUEST_INVALID'});
 a.deepEqual(journal(f),saved);a.equal(summary(f).verifications,0);
 a.ok(!api.reads.some(p=>p.startsWith('sv_purchase_approvals/')));
});
for(const field of ['missing','denied','actorUid','operationId','role','kind','input','paymentHistorySession']){
 test('OC · diario sin marca conserva intento si falla original por '+field,async t=>{
  const f=await lost(t);legacy(f);const saved=journal(f);
  const original='sv_purchase_requests/'+f.operationId;
  if(field==='denied'){
   const get=f.sdk.get;
   f.sdk.get=async r=>{if(r.path===original)throw Object.assign(Error('Lectura denegada'),{code:'PERMISSION_DENIED'});return get(r);};
  }else if(field==='missing')f.set(original,null);
  else f.set(original+'/'+field,field==='input'?{orderKey:'otra'}:'distinto');
  const session=reopen(f,{previewOnly:true});
  await a.rejects(session.api.resolvePending(),{code:field==='denied'?'PERMISSION_DENIED':field==='role'?'SV_PURCHASE_UNRESOLVED':'SV_PURCHASE_REQUEST_INVALID'});
  a.deepEqual(journal(f),saved);a.equal(summary(f).verifications,0);
 });
}
for(const field of ['role','permissionRevision','accessVersion','targetOperationId','actorUid','schema','committed']){
 test('OC · no libera si una aprobación recibida difiere en '+field,async t=>{
  const f=await lost(t),id=await halted(f),saved=journal(f);
  f.set('sv_purchase_approvals/'+id+'/'+field,field==='role'?B:field==='committed'?null:9);
  const next=reopen(f,{previewOnly:true});
  await a.rejects(next.api.resolveReceipt('o'),{code:'SV_PURCHASE_RECEIPT_INVALID'});
  a.deepEqual(journal(f),saved);a.equal(summary(f).verifications,1);
  a.ok(!next.reads.some(p=>p.startsWith('sv_purchase_receipts/')));
 });
}

function receiptInput(f){
 const item=f.get('sisventas/ordenes/o/items/0');
 // Same envelope as the approved receipt UI. RTDB elides empty optional children.
 return {orderKey:'o',lines:[{index:0,quantity:1,unitCost:20,providerKey:'fixture',provider:null,
  expectedItem:{...item,nota:'',activo:false,referencia:{fecha:null},descuentos:[],extras:{},
   detalles:[null,{nombre:'A',fecha:null},null],opciones:[null,null,null,'B']}}]};
}
for(const old of [false,true])test('OC · recupera la forma RTDB tras acuse perdido, diario '+(old?'anterior':'actual'),async t=>{
 const f=await lost(t,receiptInput);
 if(old)legacy(f);
 const persisted=f.get('sv_purchase_requests/'+f.operationId).input;
 const local=descriptor(f).input;
 a.deepEqual(local.lines[0].expectedItem.extras,{});
 a.notDeepEqual(local,persisted);a.equal(persisted.expectedHash,local.expectedHash);
 const line=persisted.lines[0],item=line.expectedItem;
 a.equal(Object.hasOwn(line,'provider'),false);
 for(const key of ['referencia','descuentos','extras'])a.equal(Object.hasOwn(item,key),false);
 a.deepEqual(item.detalles,[null,{nombre:'A'}]);a.deepEqual(item.opciones,{'3':'B'});
 a.equal(item.activo,false);a.equal(item.nota,'');a.equal(line.index,0);
 await resolveAsA(f);
});
for(const [field,value] of [['expectedHash','c'.repeat(64)],['lines/0/index',null],['lines/0/quantity','1'],
 ['lines/0/expectedItem/activo',null],['lines/0/expectedItem/nota',null],['lines/0/expectedItem/opciones',{'2':'B'}],
 ['lines/0/expectedItem/extras',{monto:0}]]){
 test('OC · el GET distingue cambios persistentes en '+field,async t=>{
  const f=await lost(t,receiptInput);legacy(f);
  const before=journal(f);
  f.set('sv_purchase_requests/'+f.operationId+'/input/'+field,value);
  const next=reopen(f,{previewOnly:true});
  await a.rejects(next.api.resolvePending(),{code:'SV_PURCHASE_REQUEST_INVALID'});
  a.deepEqual(journal(f),before);a.equal(summary(f).verifications,0);
 });
}
