'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),N=require('./helpers/ot-fields-native-rules-fixture.cjs');
const Graph=require('../cotizador/sale-delete-target-index'),Pages=require('../cotizador/commercial-pages-projections'),Accounts=require('../cotizador/client-account-projections'),ClientRules=require('../scripts/lib/purchase-approved-direct-rules.cjs'),ServiceRules=require('../scripts/lib/purchase-approved-service-rules.cjs'),Issuer=require('../cotizador/purchase-commercial-issuer'),Projector=require('../cotizador/purchase-commercial-projector'),Wire=require('../js/core/purchase-approved-wire.v1');
const runtime=N.prerequisites();runtime.rulesBase=process.env.SV_PURCHASE_RULES_BASE;runtime.missing=runtime.missing.filter(x=>!x.startsWith('SV_OT_FIELDS_RULES_BASE='));if(!runtime.rulesBase||!fs.existsSync(runtime.rulesBase))runtime.missing.push('SV_PURCHASE_RULES_BASE requerido');if(process.env.SV_PURCHASE_PIPELINE_NATIVE!=='1')runtime.missing.push('SV_PURCHASE_PIPELINE_NATIVE=1 requerido');
const dep=require('node:module').createRequire('C:/SisVentas/tmp/firebase-security-tools/package.json'),App=dep('firebase/app'),DB=dep('firebase/database');
function put(root,p,v){const parts=p.split('/');let node=root;for(const k of parts.slice(0,-1))node=node[k]??={};node[parts.at(-1)]=structuredClone(v);}
test('real issuer and fenced metadata projector surround the exact Firebase SDK wire',{timeout:120000,skip:runtime.missing.length?runtime.missing.join('; '):false},async t=>{
 const fixture=require('./helpers/purchase-approved-protocol-fixture.cjs')({stamp:Date.now()}),op=fixture.approval.operationId,uid=fixture.approval.actorUid,source=fixture.approval.records[0].path;
 const state={sv_labor_config:{schema:1,ready:true,writerSchema:2},sv_purchase_protocol:{config:{schema:1,ready:true}},sv_chat_roles:{[uid]:{activo:true,rol:'admin'}},sv_permisos:{admin:{indiceVersion:2,indiceRevision:1,indiceModulos:{balancecompra:true,ordenes:true,detalle:true,venta:true},acciones:{ventas:{corregirCosto:true}}}},sv_purchase_requests:{[op]:{schema:1,operationId:op,actorUid:uid,role:'admin',permissionRevision:1,kind:'fixture-cost',input:{saleKey:'sale_fixture'}}},sisventas:{ventas:{sale_fixture:fixture.before}}};
 const pages=await Pages.prepare({sales:state.sisventas.ventas,payments:{},owner:()=>uid,generation:'fixture-pages',nativeCollections:true}),accounts=await Accounts.prepare({sales:state.sisventas.ventas,payments:{},customers:{clients:{},structures:{},index:{}},owner:()=>uid,generation:'fixture-accounts'});
 for(const [p,v]of Object.entries({...pages.patch,...accounts.patch,...require('../cotizador/payment-membership-index').buildIndex({},{generation:'fixture-membership',ready:true}).patch}))put(state,p,v);
 state.sv_commercial_pages_config={schema:1,ready:true,generation:'fixture-pages',nativeCollectionsReady:true,nativeCollectionsSchema:1};state.sv_client_accounts_config={schema:1,ready:true,generation:'fixture-accounts'};
 const graph=await Graph.prepare(Object.fromEntries(Graph.roots.map(p=>[p,p.split('/').reduce((v,k)=>v?.[k],state)??null])),{generation:'fixture-graph'});for(const [p,v]of Object.entries(graph.patch))put(state,p,v);
 const candidate=ServiceRules.build(ClientRules.build(JSON.parse(fs.readFileSync(runtime.rulesBase,'utf8')))),dir=fs.mkdtempSync(path.join(os.tmpdir(),'sv-purchase-pipeline-'));fs.writeFileSync(path.join(dir,'rules.private.json'),JSON.stringify(candidate));
 const native=await N.create({sourceRoot:path.resolve(__dirname,'..'),state,runtime:{...runtime,rulesBase:path.join(dir,'rules.private.json')},exactRules:true});
 const app=App.initializeApp({projectId:native.ns,databaseURL:'https://'+native.ns+'.firebaseio.com'},'purchase-pipeline-'+Date.now()),db=DB.getDatabase(app);DB.connectDatabaseEmulator(db,'127.0.0.1',Number(new URL(native.base).port),{mockUserToken:{sub:uid,user_id:uid}});
 const writes=[],overrides=[],metrics={reads:0,patches:0,requestBytes:0,responseBytes:0};
 const fetchImpl=async(input,options={})=>{
  const u=new URL(input),encoded=u.searchParams.get('auth_variable_override'),headers=new Headers(options.headers);
  if(encoded){const actor=JSON.parse(encoded),encode=x=>Buffer.from(JSON.stringify(x)).toString('base64url'),now=Math.floor(Date.now()/1000);if(options.method==='PATCH')overrides.push(structuredClone(actor));u.searchParams.delete('auth_variable_override');u.searchParams.set('auth',encode({alg:'none',typ:'JWT'})+'.'+encode({iss:'https://securetoken.google.com/'+native.ns,aud:native.ns,sub:actor.uid,user_id:actor.uid,iat:now,exp:now+300,...actor.token,firebase:{sign_in_provider:'custom'}})+'.');headers.delete('Authorization');}
  if(options.method==='PATCH'){writes.push(JSON.parse(options.body));metrics.patches++;}else if((options.method||'GET')==='GET')metrics.reads++;
  metrics.requestBytes+=Buffer.byteLength(options.body||'');const response=await fetch(u,{...options,headers});metrics.responseBytes+=(await response.clone().arrayBuffer()).byteLength;return response;
 };
 try{
  const runtime=require('../cotizador/labor-runtime').createLaborRuntime({db:{},databaseURL:native.base+'/?ns='+native.ns,accessToken:async()=>'owner',fetchImpl,enabled:true,operationalSummaries:true,commercialPages:true,clientAccounts:true,clientHistory:false,saleFinancialDependencies:false,saleDeleteRelations:true,purchaseProjections:true,purchaseCommercialWrites:true,dashboardActivity:false,dashboardBudgets:false,dashboardPolicyRenewal:false,deliveryEnvironment:{},deleteEnvironment:{}});
  const issuer=Issuer.create({guard:runtime.guard,store:runtime.store,enabled:true,planner:async({read})=>{const before=await read(source),after=structuredClone(before);after.costoTotal=24;after.items[0].costoTotalCompra=24;return{purpose:'purchase-costs',records:[{path:source,before,after}]};}});
  assert.equal((await issuer.process(op)).approved,true);assert.deepEqual(await native.get(source),fixture.before);assert.equal(writes.length,1);assert.equal(Object.keys(writes[0]).some(p=>p.startsWith('sisventas/')),false);
  const approval=(await DB.get(DB.ref(db,'sv_purchase_approvals/'+op))).val();assert.equal(Object.hasOwn(approval,'patch'),false);await assert.rejects(DB.get(DB.ref(db,'sv_purchase_approval_sources/'+op)));
  const patch=Wire.buildPatch(approval);assert.deepEqual(patch['sv_purchase_changes/'+op].at,{'.sv':'timestamp'});await DB.update(DB.ref(db),patch);assert.deepEqual(await native.get(source),fixture.after);assert.equal(await native.get('sv_purchase_commercial_active'),op);
  await native.request('sv_chat_roles/'+uid+'/activo','PUT',false);
  const projector=Projector.create({guard:runtime.guard,store:runtime.store,enabled:true});assert.equal((await projector.process(op)).projected,true);assert.equal(writes.length,2);assert.equal(Object.keys(writes[1]).some(p=>p.startsWith('sisventas/')),false);
  assert.equal(await native.get('sv_purchase_approval_sources/'+op),null);assert.equal(await native.get('sv_purchase_pending/'+op),null);assert.equal(await native.get('sv_purchase_commercial_active'),null);for(const p of ['sv_sale_delete_relations/config','sv_commercial_pages_config','sv_client_accounts_config'])assert.equal(await native.get(p+'/ready'),true);
  Graph.validateRecord(source,await native.get(source),await native.get(Graph.recordPath(source)));assert.equal((await projector.process(op)).alreadyProcessed,true);assert.equal(writes.length,2);assert.deepEqual(await native.get(source),fixture.after);
  await t.test('a previously valid server projection token cannot replay after its fence and receipt were consumed',async()=>{
   const u=new URL(native.base+'/.json?ns='+native.ns);u.searchParams.set('auth_variable_override',JSON.stringify(overrides[1]));
   const response=await fetchImpl(u,{method:'PATCH',headers:{Authorization:'Bearer owner','Content-Type':'application/json'},body:JSON.stringify(writes[1])});assert.ok([401,403].includes(response.status));await response.body?.cancel();assert.deepEqual(await native.get(source),fixture.after);
  });
  await t.test('permission revision changed after approval blocks the exact SDK update without changing the sale',async()=>{
   await native.request('','PUT',structuredClone(state));await issuer.process(op);await native.request('sv_permisos/admin/indiceRevision','PUT',2);
   const approval=await native.get('sv_purchase_approvals/'+op);await assert.rejects(DB.update(DB.ref(db),Wire.buildPatch(approval)));assert.deepEqual(await native.get(source),fixture.before);assert.equal(await native.get('sv_purchase_pending/'+op),null);
  });
  await t.test('source changed outside the protocol keeps pending and never restores readiness or deletes evidence',async()=>{
   await native.request('','PUT',structuredClone(state));await issuer.process(op);await DB.update(DB.ref(db),Wire.buildPatch(await native.get('sv_purchase_approvals/'+op)));await native.request(source+'/total','PUT',99);
   const patchesBefore=writes.length;await assert.rejects(()=>projector.process(op));assert.equal(writes.length,patchesBefore);assert.equal(await native.get('sv_purchase_pending/'+op),true);assert.equal(await native.get('sv_purchase_commercial_active'),op);assert.ok(await native.get('sv_purchase_approval_sources/'+op));for(const p of ['sv_sale_delete_relations/config','sv_commercial_pages_config','sv_client_accounts_config'])assert.equal(await native.get(p+'/ready'),false);
  });
  await t.test('explicit resolution under a fence seals only an uncommitted attempt; a delayed old SDK write stays denied',async()=>{
   await native.request('','PUT',structuredClone(state));await issuer.process(op);const oldApproval=await native.get('sv_purchase_approvals/'+op),resolveId='resolve_fixture_0001';
   await native.request('sv_purchase_requests/'+resolveId,'PUT',{schema:1,operationId:resolveId,actorUid:uid,role:'admin',permissionRevision:1,kind:'resolve',input:{targetOperationId:op}});
   assert.equal((await issuer.process(resolveId)).status,'resolved');const terminal=await native.get('sv_purchase_receipts/'+op);assert.equal(terminal.committed,false);assert.equal(terminal.rejected,true);assert.equal(await native.get('sv_purchase_approval_sources/'+op),null);
   await assert.rejects(DB.update(DB.ref(db),Wire.buildPatch(oldApproval)));assert.deepEqual(await native.get(source),fixture.before);assert.equal(await native.get('sv_purchase_commercial_active'),null);
  });
  await t.test('resolution of a committed attempt preserves the sale, receipt and pending projection',async()=>{
   await native.request('','PUT',structuredClone(state));await issuer.process(op);await DB.update(DB.ref(db),Wire.buildPatch(await native.get('sv_purchase_approvals/'+op)));const before=await native.get(source),receipt=await native.get('sv_purchase_receipts/'+op),resolveId='resolve_fixture_0002';
   await native.request('sv_purchase_requests/'+resolveId,'PUT',{schema:1,operationId:resolveId,actorUid:uid,role:'admin',permissionRevision:1,kind:'resolve',input:{targetOperationId:op}});
   assert.equal((await issuer.process(resolveId)).status,'resolved');assert.deepEqual(await native.get(source),before);assert.deepEqual(await native.get('sv_purchase_receipts/'+op),receipt);assert.equal(await native.get('sv_purchase_pending/'+op),true);await projector.process(op);
  });
  fs.writeFileSync(path.join(dir,'metrics.fictional.json'),JSON.stringify(metrics));
 }finally{DB.goOffline(db);await App.deleteApp(app);await native.close();}
});
