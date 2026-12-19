'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {generateKeyPairSync,sign}=require('node:crypto');
const {digest}=require('../cotizador/labor-guard');
const {gate}=require('../cotizador/labor-demo-frame');
const {createLaborRtdbStore}=require('../cotizador/labor-rtdb-store');
const {databaseURL}=require('./helpers/v4-oc-demo-authority.cjs');
const nope=()=>{throw Error('unexpected fetch');};
test('opt-in exclusivo demo y sin respaldo no se expone el método',()=>{
 const {publicKey}=generateKeyPairSync('ed25519'),demoFrame={publicKey,proof:nope,current:nope,purpose:'delivery'};
 for(const url of ['https://example.invalid','http://127.0.0.1:8080/?ns=demo-xyz','http://127.0.0.1:9909/?ns=xyz'])
  a.throws(()=>createLaborRtdbStore({databaseURL:url,fetchImpl:nope,demoFrame}));
 a.throws(()=>createLaborRtdbStore({databaseURL,demoFrame}));
 for(const option of [undefined,demoFrame])a.equal(createLaborRtdbStore({databaseURL,fetchImpl:nope,demoFrame:option}).commitWithBackup,undefined);
});
for(const purpose of ['delivery','undoDelivery'])test('contrato de borde OT '+purpose,async()=>{
 const {publicKey,privateKey}=generateKeyPairSync('ed25519');
 const lease={actorUid:'u',opId:'op',digest:digest(['req']),fence:'f',mode:'user',expiresAt:Date.now()+5000};
 const actor={uid:'u',role:'admin',permissionRevision:2,operation:'ot-lifecycle',otLifecycle:{kind:'delivery',otKey:'ot'}};
 const backup={uid:'u',operationId:'op',cutId:'cut',requestHash:lease.digest,originals:{ot:{revision:1}}};
 const path='sisventas/ordenes_trabajo/ot',receipt='sv_labor_receipts/op';
 const preconditions={sv_labor_guard:lease,[receipt]:null,[path]:{revision:1},'sv_chat_roles/u':{activo:true,rol:'admin'},
  'sv_permisos/admin':{indiceRevision:2},'sv_access_resets/u':{version:4}};
 const patch={sv_labor_guard:null,[path+'/revision']:2,[receipt]:{actorUid:'u',digest:lease.digest,fence:'f',result:{operationId:'op',backupHash:digest(backup)}}};
 const payload={schema:1,actorUid:'u',role:'admin',purpose,accessVersion:4,permissionRevision:2,operationId:'op',otKey:'ot',cutId:'cut',preconditions,patch,lease};
 const frame={...payload,frameHash:digest(payload)};
 const signature=sign(null,Buffer.from(JSON.stringify(['demo-joint-exact-v1',databaseURL,frame.frameHash])),privateKey).toString('base64');
 const override={uid:'u',token:{actorUid:'u',mode:'commit',svLaborService:true,svAccessVersion:4,opId:'op',fence:'f',digest:lease.digest}};
 let committed=null;
 const backupPort={read:id=>committed?.[id],commit:async(url,init,data)=>{
  a.deepEqual(init.demoFrame,{frame,signature});a.deepEqual(JSON.parse(init.body),patch);
  committed={op:data,patch:JSON.parse(init.body)};return new Response(null,{status:204});
 }};
 const options={purpose,publicKey,proof:()=>({frame,signature}),current:()=>({uid:'u',svAccessVersion:4}),backupPort};
 const {send}=gate(databaseURL,nope,options);
 const input={patch,lease,actor,override,read:async p=>preconditions[p],backup,session:()=>true,frame,url:new URL(databaseURL),init:{body:JSON.stringify(patch)}};
 for(const diff of [{backup:{...backup,originals:{}}},{session:()=>false},{frame:null},{init:{body:'{}'}},
  {read:async p=>p===path?{revision:3}:preconditions[p]}])await a.rejects(send({...input,...diff}));
 for(const diff of [{purpose:'annul'},{publicKey:generateKeyPairSync('ed25519').publicKey},{proof:()=>({frame,signature:''})}])
  await a.rejects(gate(databaseURL,nope,{...options,...diff}).send(input));
 a.equal(committed,null);
 a.equal((await send(input)).ok,true);a.deepEqual(committed,{op:backup,patch});
 await a.rejects(send(input));
});
