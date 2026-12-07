'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),N=require('./ot-fields-native-rules-fixture.cjs'),Raw=require('./purchase-raw-loader.cjs'),Wire=require('../../js/core/purchase-approved-wire.v1');
const put=(root,p,v)=>{let node=root;const parts=p.split('/');for(const k of parts.slice(0,-1))node=node[k]??={};if(v===null)delete node[parts.at(-1)];else node[parts.at(-1)]=structuredClone(v);};
async function seed(raw,originals,uid='fixture_admin',{role='admin',permissionConfig}={}){
 const state={sv_labor_config:{schema:1,ready:true,writerSchema:2},sv_operational_read_config:{schema:1,ready:true},sv_purchase_protocol:{config:{schema:1,ready:true,approvalSchema:2}},sv_chat_roles:{[uid]:{activo:true,rol:'admin'}},sv_permisos:{admin:{indiceVersion:2,indiceRevision:1,indiceModulos:{balancecompra:true,ordenes:true,detalle:true,venta:true,productos:true},acciones:{ventas:{corregirCosto:true}}}},sisventas:structuredClone(originals)},Operational=raw.require('./operational-read-model'),Graph=raw.require('./sale-delete-target-index');
 if(role!=='admin'){state.sv_chat_roles[uid].rol=role;state.sv_permisos[role]=structuredClone(permissionConfig||{indiceVersion:2,indiceRevision:1,indiceModulos:{ordenes:true},acciones:{ordenes:{editar:true}}});}
 for(const domain of Operational.domains)for(const [key,value]of Object.entries(state.sisventas[domain]||{}))for(const [p,v]of Object.entries(Operational.plan('sisventas/'+domain+'/'+key,null,value,'native-seed')))put(state,p,v);
 for(const domain of Operational.domains){const index=state.sisventas.compras_resumen??={},rows=index[domain]??={};rows._svCoverage={schema:1,ready:true,baselineCount:Object.keys(rows).length,sourceHash:raw.require('./sale-financial-dependencies-model').sourceDigest(state.sisventas[domain]||null)};}
 const Pages=raw.require('./commercial-pages-projections'),Accounts=raw.require('./client-account-projections'),Membership=raw.require('./payment-membership-index'),sales=state.sisventas.ventas||{},pages=await Pages.prepare({sales,payments:{},owner:()=>uid,generation:'native-pages',nativeCollections:true}),accounts=await Accounts.prepare({sales,payments:{},customers:{clients:{},structures:{},index:{}},owner:()=>uid,generation:'native-accounts'});
 for(const [p,v]of Object.entries({...pages.patch,...accounts.patch,...Membership.buildIndex({},{generation:'native-membership',ready:true}).patch}))put(state,p,v);state.sv_commercial_pages_config={schema:1,ready:true,generation:'native-pages',nativeCollectionsReady:true,nativeCollectionsSchema:1};state.sv_client_accounts_config={schema:1,ready:true,generation:'native-accounts'};
 const get=p=>p.split('/').reduce((v,k)=>v?.[k],state)??null;for(const [p,v]of Object.entries((await Graph.prepare(Object.fromEntries(Graph.roots.map(p=>[p,get(p)])),{generation:'native-graph'})).patch))put(state,p,v);return state;
}
function prerequisites(){const r=N.prerequisites();r.rulesSetupTimeoutMs=120000;r.rulesBase=process.env.SV_PURCHASE_RULES_FILE;r.missing=r.missing.filter(x=>!x.startsWith('SV_OT_FIELDS_RULES_BASE='));for(const env of ['SV_PURCHASE_RULES_FILE','SV_PURCHASE_BACKEND_ROOT'])if(!process.env[env]||!fs.existsSync(process.env[env]))r.missing.push(env+' requerido');return r;}
const sharedEmulators=new WeakMap();
const rulesDigest=file=>require('node:crypto').createHash('sha256').update(fs.readFileSync(file)).digest('hex');
async function openEmulator({runtime=prerequisites()}={}){
 const rules=path.resolve(runtime.rulesBase),hash=rulesDigest(rules);
 const native=await N.create({sourceRoot:path.resolve(__dirname,'../..'),runtime,exactRules:true});
 try{assert.equal(rulesDigest(rules),hash,'Rules file changed during emulator setup');}
 catch(error){await native.close();throw error;}
 sharedEmulators.set(native,{rules,hash,busy:false,poisoned:false});
 return native;
}
async function create({originals,uid='fixture_admin',role='admin',permissionConfig,runtime=prerequisites(),native:injected}){
 const raw=Raw.create(process.env.SV_PURCHASE_BACKEND_ROOT),state=await seed(raw,originals,uid,{role,permissionConfig});
 const shared=injected&&sharedEmulators.get(injected);
 if(injected){
  assert(shared&&!shared.busy&&!shared.poisoned,'Shared purchase emulator is unavailable for a fresh fixture');
  assert.equal(path.resolve(runtime.rulesBase),shared.rules);
  assert.equal(rulesDigest(shared.rules),shared.hash,'Rules changed since shared emulator setup');
  shared.busy=true;
 }
 const native=injected||await N.create({sourceRoot:path.resolve(__dirname,'../..'),state,runtime,exactRules:true});
 let App,DB,app,db,released=false;
 async function release(reuse){
  if(released)return;
  released=true;
  let clean=false;
  try{if(db)DB.goOffline(db);if(app)await App.deleteApp(app);clean=true;}
  finally{
   if(shared){shared.poisoned=!reuse||!clean;shared.busy=false;}
   else await native.close();
  }
 }
 try{
 if(shared){
  // Owner PUT replaces the entire fictional namespace; Rules are outside this data tree.
  await native.seed(state);
  const F=raw.require('./sale-financial-dependencies-model');
  assert.equal(F.sourceDigest(await native.get()),F.sourceDigest(state),'Shared emulator seed left residual state');
 }
 const dep=require('node:module').createRequire('C:/SisVentas/tmp/firebase-security-tools/package.json');
 App=dep('firebase/app');DB=dep('firebase/database');
 app=App.initializeApp({projectId:native.ns,databaseURL:'https://'+native.ns+'.firebaseio.com'},'purchase-runtime-'+crypto.randomUUID());
 db=DB.getDatabase(app);DB.connectDatabaseEmulator(db,'127.0.0.1',Number(new URL(native.base).port),{mockUserToken:{sub:uid,user_id:uid}});
 const writes=[],metrics={rulesCompileMs:native.rulesCompileMs,rulesSetupTimeoutMs:native.rulesSetupTimeoutMs,rulesBytes:fs.statSync(runtime.rulesBase).size,reads:0,patches:0,sentBytes:0,receivedBytes:0,sdkBusinessCommits:0};
 const fetchImpl=async(input,options={})=>{const url=new URL(input),encoded=url.searchParams.get('auth_variable_override'),headers=new Headers(options.headers);if(encoded){const actor=JSON.parse(encoded),enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url'),now=Math.floor(Date.now()/1000);url.searchParams.delete('auth_variable_override');url.searchParams.set('auth',enc({alg:'none',typ:'JWT'})+'.'+enc({iss:'https://securetoken.google.com/'+native.ns,aud:native.ns,sub:actor.uid,user_id:actor.uid,iat:now,exp:now+300,...actor.token,firebase:{sign_in_provider:'custom'}})+'.');headers.delete('Authorization');}if(options.method==='PATCH'){writes.push(JSON.parse(options.body));metrics.patches++;}else if((options.method||'GET')==='GET')metrics.reads++;metrics.sentBytes+=Buffer.byteLength(options.body||'');const response=await fetch(url,{...options,headers});metrics.receivedBytes+=(await response.clone().arrayBuffer()).byteLength;return response;};
 const backend=raw.require('./labor-runtime').createLaborRuntime({db:{},databaseURL:native.base+'/?ns='+native.ns,accessToken:async()=>'owner',fetchImpl,enabled:true,operationalSummaries:true,commercialPages:true,clientAccounts:true,clientHistory:false,saleFinancialDependencies:false,saleDeleteRelations:true,purchaseProjections:true,purchaseCommercialWrites:true,dashboardActivity:false,dashboardBudgets:false,dashboardPolicyRenewal:false,deliveryEnvironment:{},deleteEnvironment:{}}),issuer=raw.require('./purchase-commercial-issuer').create({guard:backend.guard,store:backend.store,enabled:true,planner:raw.require('./purchase-business-planner').plan}),projector=raw.require('./purchase-commercial-projector').create({guard:backend.guard,store:backend.store,enabled:true});let sequence=0;
 async function commit(kind,input,source=null,{operationId='native_purchase_'+(++sequence),project=true,beforeSdk}={}){
  const F=raw.require('./sale-financial-dependencies-model'),request={schema:1,operationId,actorUid:uid,role,permissionRevision:state.sv_permisos[role].indiceRevision,kind,input:{...structuredClone(input),expectedHash:F.sourceDigest(source?await native.get(source):null)}};
  await DB.update(DB.ref(db),{['sv_purchase_requests/'+operationId]:request});assert.equal((await issuer.process(operationId)).approved,true);const approval=(await DB.get(DB.ref(db,'sv_purchase_approvals/'+operationId))).val();assert.equal(approval.schema,2,JSON.stringify(approval));const patch=Wire.buildPatch(approval);assert.equal(patch['sv_purchase_changes/'+operationId].schema,3);
  if(beforeSdk)await beforeSdk({approval,patch,request});
  const before=await native.get('');try{await DB.update(DB.ref(db),patch);}catch(error){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'purchase-sdk-fictional-failure-'));fs.writeFileSync(path.join(dir,'capture.fictional.json'),JSON.stringify({state:before,patch,approval,kind,uid,rules:runtime.rulesBase},null,2));error.message+=' (fictional '+kind+' SDK capture '+dir+')';throw error;}metrics.sdkBusinessCommits++;
  assert.equal(await native.get('sv_purchase_pending/'+operationId),true);if(project){assert.equal((await projector.process(operationId)).projected,true);assert.equal(await native.get('sv_purchase_pending/'+operationId),null);}return{operationId,approval,patch,request};
 }
 async function close({reuse=true}={}){
  try{
   const dir=fs.mkdtempSync(path.join(os.tmpdir(),'purchase-native-runtime-'));
   fs.writeFileSync(path.join(dir,'report.private.json'),JSON.stringify({backendRoot:raw.root,rules:runtime.rulesBase,files:raw.report(),metrics},null,2));
   return{dir,metrics,files:raw.report().length};
  }finally{await release(reuse);}
 }
 return{raw,state,native,backend,issuer,projector,DB,db,commit,writes,metrics,close};
 }catch(error){await release(false);throw error;}
}
module.exports={create,openEmulator,seed,prerequisites};
