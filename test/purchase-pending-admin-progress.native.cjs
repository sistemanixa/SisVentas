'use strict';
const {describe,before,after,test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(process.env.SV_PURCHASE_SOURCE_ROOT||path.join(__dirname,'..')),N=require(path.join(root,'test/helpers/ot-fields-native-rules-fixture.cjs')),runtime=N.prerequisites();
runtime.rulesBase=process.env.SV_PURCHASE_RULES_FILE;runtime.rulesSetupTimeoutMs=120000;runtime.missing=runtime.missing.filter(v=>!v.startsWith('SV_OT_FIELDS_RULES_BASE='));
if(!runtime.rulesBase||!fs.existsSync(runtime.rulesBase))runtime.missing.push('SV_PURCHASE_RULES_FILE requerido');
const expectedHash=process.env.SV_PURCHASE_RULES_SHA256;if(!/^[a-f0-9]{64}$/.test(expectedHash||''))runtime.missing.push('SV_PURCHASE_RULES_SHA256 requerido');
const dep=require('node:module').createRequire('C:/SisVentas/tmp/firebase-security-tools/package.json'),App=dep('firebase/app'),DB=dep('firebase/database'),op='purchase_progress_fixture_001';
const denied=error=>/permission.?denied/i.test(String(error?.code||error?.message||''));
function state(){return{sv_labor_config:{schema:1,ready:true,writerSchema:2},sv_chat_roles:{a:{rol:'admin',activo:true},b:{rol:'admin',activo:true}},sv_permisos:{admin:{indiceVersion:2,indiceRevision:1,indiceModulos:{balancecompra:true,ordenes:true,detalle:true},acciones:{ventas:{corregirCosto:true}}}},sv_purchase_changes:{[op]:{schema:1,kind:'joint-create',operationId:op,actorUid:'a',at:1796459999800,jointKey:'joint',records:{}}},sv_purchase_pending:{[op]:true},sv_labor_guard:{expiresAt:Date.now()+60000},sv_sale_delete_relations:{config:{ready:false}},sv_commercial_pages_config:{ready:false},sv_client_accounts_config:{ready:false},sv_purchase_protocol:{config:{schema:1,approvalSchema:2,ready:false}},sisventas:{listas_materiales:{L:{nombreLista:'Ficticia'}}}};}
function watch(db){const values=[],waiting=new Set();let failure;const stop=DB.onValue(DB.ref(db,'sv_purchase_pending/'+op),s=>{const value=s.val();values.push(value);for(const row of [...waiting])if(row.value===value){clearTimeout(row.timer);waiting.delete(row);row.resolve(value);}},error=>{failure=error;for(const row of waiting){clearTimeout(row.timer);row.reject(error);}waiting.clear();});return{values,next(value){if(values.includes(value))return Promise.resolve(value);if(failure)return Promise.reject(failure);return new Promise((resolve,reject)=>{const row={value,resolve,reject,timer:setTimeout(()=>{waiting.delete(row);reject(Error('Pending listener state not received'));},5000)};waiting.add(row);});},close(){stop();for(const row of waiting){clearTimeout(row.timer);row.reject(Error('Listener closed'));}waiting.clear();}};}
describe('pending progress is a point metadata read for two authorized admins',{concurrency:false,skip:runtime.missing.length?runtime.missing.join('; '):false},()=>{
 let native,sequence=0;const hash=()=>crypto.createHash('sha256').update(fs.readFileSync(runtime.rulesBase)).digest('hex');
 before(async()=>{assert.equal(hash(),expectedHash);native=await N.create({sourceRoot:root,state:state(),runtime,exactRules:true});assert.equal(hash(),expectedHash);},{timeout:130000});
 after(async()=>{await native?.close();},{timeout:30000});
 async function client(uid,fn,token={}){const app=App.initializeApp({projectId:native.ns,databaseURL:'https://'+native.ns+'.firebaseio.com'},'pending-admin-'+Date.now()+'-'+sequence++),db=DB.getDatabase(app);DB.connectDatabaseEmulator(db,'127.0.0.1',Number(new URL(native.base).port),{mockUserToken:{sub:uid,user_id:uid,...token}});try{return await fn(db);}finally{DB.goOffline(db);await App.deleteApp(app);}}
 async function seed(change){const s=state();change?.(s);await native.seed(s);}
 test('A and B receive true then null for schema1 and schema3 while readiness is false and lease is active',{timeout:60000},async()=>{
  for(const [schema,kind]of [[1,'joint-create'],[1,'list-edit'],[1,'stock-create'],[2,'commercial-commit'],[3,'commercial-commit']]){
   await seed(s=>Object.assign(s.sv_purchase_changes[op],{schema,kind}));
   await client('a',dbA=>client('b',async dbB=>{const a=watch(dbA),b=watch(dbB);try{assert.equal(await a.next(true),true);assert.equal(await b.next(true),true);const response=await native.request('sv_purchase_pending/'+op,'DELETE');assert.equal(response.status,200,await response.text());assert.equal(await a.next(null),null);assert.equal(await b.next(null),null);}finally{a.close();b.close();}}));
  }
 });
 test('foreign B cannot read namespaces, private results or intent and cannot write the pending marker',{timeout:60000},async()=>{
  await seed(s=>{s.sv_purchase_requests={[op]:{schema:1,operationId:op,actorUid:'a'}};s.sv_purchase_approvals={[op]:{schema:2,operationId:op,actorUid:'a'}};s.sv_purchase_receipts={[op]:{schema:1,operationId:op,actorUid:'a',committed:true}};s.sv_purchase_approval_sources={[op]:{private:'secret'}};});
  const original=await native.get('sisventas');await client('b',async db=>{
   assert.equal((await DB.get(DB.ref(db,'sv_purchase_pending/'+op))).val(),true);
   for(const p of ['sv_purchase_pending','sv_purchase_approvals/'+op,'sv_purchase_receipts/'+op,'sv_purchase_requests/'+op,'sv_purchase_approval_sources/'+op,'sv_purchase_changes/'+op,'sv_sale_delete_relations/config/ready'])await assert.rejects(DB.get(DB.ref(db,p)),denied,p);
   for(const value of [null,false,true,{private:'changed'}])await assert.rejects(DB.set(DB.ref(db,'sv_purchase_pending/'+op),value),denied);
  });assert.deepEqual(await native.get('sisventas'),original);assert.equal(await native.get('sv_purchase_pending/'+op),true);
 });
 test('inactive, revoked, reset or malformed metadata never authorizes B to read A progress',{timeout:120000},async()=>{
  const invalid=[s=>s.sv_chat_roles.b.rol='administrativo',s=>s.sv_chat_roles.b.rol='tecnico',s=>s.sv_chat_roles.b.activo=false,s=>delete s.sv_chat_roles.b,
   ...['balancecompra','ordenes','detalle'].map(module=>s=>s.sv_permisos.admin.indiceModulos[module]=false),s=>s.sv_permisos.admin.acciones.ventas.corregirCosto=false,s=>s.sv_permisos.admin.indiceVersion=1,s=>delete s.sv_permisos.admin.indiceRevision,s=>s.sv_permisos.admin.indiceRevision='1',s=>s.sv_permisos.admin.indiceRevision=-1,s=>s.sv_access_resets={b:{required:true}},s=>s.sv_access_resets={b:{version:2}},s=>delete s.sv_purchase_changes[op],s=>s.sv_purchase_changes[op].operationId='different_operation',s=>s.sv_purchase_changes[op].schema=4,s=>s.sv_purchase_changes[op].kind='unknown',s=>Object.assign(s.sv_purchase_changes[op],{schema:3,kind:'joint-create'}),s=>s.sv_purchase_pending[op]=false,s=>s.sv_purchase_pending[op]={private:'not a boolean'}];
  for(const change of invalid){await seed(change);await client('b',db=>assert.rejects(DB.get(DB.ref(db,'sv_purchase_pending/'+op)),denied));}
  await seed();for(const token of [{svLaborService:true},{svPasswordChangeRequired:true}])await client('b',db=>assert.rejects(DB.get(DB.ref(db,'sv_purchase_pending/'+op)),denied),token);
  await client('b',db=>assert.rejects(DB.get(DB.ref(db,'sv_purchase_pending/unknown_operation')),denied));
  const anonymous=await fetch(native.base+'/sv_purchase_pending/'+op+'.json?ns='+native.ns,{signal:AbortSignal.timeout(15000)});assert([401,403].includes(anonymous.status));await anonymous.body?.cancel();
  await seed(s=>s.sv_access_resets={b:{version:2}});await client('b',async db=>assert.equal((await DB.get(DB.ref(db,'sv_purchase_pending/'+op))).val(),true),{svAccessVersion:2});
  await seed(s=>s.sv_permisos.admin.indiceRevision=2);await client('b',async db=>assert.equal((await DB.get(DB.ref(db,'sv_purchase_pending/'+op))).val(),true));assert.equal(hash(),expectedHash);
 });
});
