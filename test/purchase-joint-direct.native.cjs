'use strict';
// Explicit local integration: SDK + active relationship index + candidate Rules.
// Never reads credentials or production records. No remote deployment.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const N=require('./helpers/ot-fields-native-rules-fixture.cjs'),M=require('../js/core/operational-read-model'),Graph=require('../cotizador/sale-delete-target-index');
const backendRoot=process.env.SV_PURCHASE_BACKEND_ROOT,backend=name=>require(backendRoot?path.join(backendRoot,name):'../cotizador/'+name);
const Rules=require('../scripts/lib/purchase-joint-direct-rules.cjs'),{create}=require('../js/core/operational-writes'),Projector=backend('purchase-relations-projector');
const {createLaborGuard}=backend('labor-guard'),{createLaborRtdbStore}=backend('labor-rtdb-store');
const runtime=N.prerequisites();runtime.missing=runtime.missing.filter(x=>!x.startsWith('SV_OT_FIELDS_RULES_BASE='));runtime.rulesBase=process.env.SV_PURCHASE_RULES_BASE;if(!runtime.rulesBase||!fs.existsSync(runtime.rulesBase))runtime.missing.push('SV_PURCHASE_RULES_BASE debe señalar el snapshot revisado');
const root=path.resolve(__dirname,'..'),dep=require('node:module').createRequire(process.env.SV_SECURITY_TOOLS?path.join(process.env.SV_SECURITY_TOOLS,'package.json'):'C:/SisVentas/tmp/firebase-security-tools/package.json');
const App=dep('firebase/app'),DB=dep('firebase/database');
function put(root,p,v){let current=root;const parts=p.split('/');for(const k of parts.slice(0,-1))current=current[k]??={};current[parts.at(-1)]=structuredClone(v);}
async function fixture(){
 const state={sv_labor_config:{schema:1,ready:true},sv_chat_roles:{u:{rol:'admin',activo:true}},sv_permisos:{admin:{indiceVersion:2,indiceRevision:1,indiceModulos:{ordenes:true,balancecompra:true,productos:true,venta:true,ordentrabajo:true},acciones:{}}},sisventas:{listas_materiales:{},compras_resumen:{listas_materiales:{}},ventas:{},pagos:{untouched:{monto:10}},inventario_operativo:{untouched:{general:7}}}};
 const ids=['L0','L1','L2','L3'];
 for(let i=0;i<ids.length;i++){
  const items=Array.from({length:[1,11,3,4][i]},(_,j)=>({productoKey:'p'+i+'_'+j,codigo:'P'+i+'_'+j,descripcion:'Material ficticio',linea:j,cantidadNecesaria:2,cantidadComprar:2,incluir:true,origenVentaItem:{cod:'P'+i+'_'+j,qty:2,punit:100,sub:200}}));
  state.sisventas.ventas['S'+i]={id:'V'+i,estadoInst:'pendiente_inst',items:items.map(x=>x.origenVentaItem),total:items.length*200};
  Object.entries(M.plan('sisventas/listas_materiales/'+ids[i],null,{numero:'LM'+i,estado:'preparacion',ventaFbKey:'S'+i,ventaId:'V'+i,cliente:'Cliente ficticio',audit:[{accion:'creada',fecha:1}],items},'seed-'+i)).forEach(([p,v])=>put(state,p,v));
 }
 const graph=await Graph.prepare(Object.fromEntries(Graph.roots.map(p=>[p,p.split('/').reduce((v,k)=>v?.[k],state)??null])),{generation:'fixture-native-purchase'});Object.entries(graph.patch).forEach(([p,v])=>put(state,p,v));
 if(process.env.SV_PURCHASE_COORDINATED_FIXTURE==='true'){
  const customers={clients:{C:{id:'C-FIXTURE',nombre:'Persona ficticia'}},structures:{},index:{}};
  state.sisventas.clientes=customers.clients;for(const sale of Object.values(state.sisventas.ventas))Object.assign(sale,{responsableUid:'u',cliente:'Persona ficticia',clienteFbKey:'C'});
  const owner=()=> 'u',pages=await backend('commercial-pages-projections').prepare({sales:state.sisventas.ventas,payments:state.sisventas.pagos,owner,generation:'fiction-pages',nativeCollections:true}),accounts=await backend('client-account-projections').prepare({sales:state.sisventas.ventas,payments:state.sisventas.pagos,customers,owner,generation:'fiction-accounts'});
  for(const [p,v]of Object.entries({...pages.patch,...accounts.patch,...backend('payment-membership-index').buildIndex(state.sisventas.pagos,{generation:'fiction-membership',ready:true}).patch}))put(state,p,v);
  state.sv_commercial_pages_config={schema:1,ready:true,generation:'fiction-pages',nativeCollectionsReady:true,nativeCollectionsSchema:1};state.sv_client_accounts_config={schema:1,ready:true,generation:'fiction-accounts'};
  const refreshed=await Graph.prepare(Object.fromEntries(Graph.roots.map(p=>[p,p.split('/').reduce((v,k)=>v?.[k],state)??null])),{generation:'fixture-native-purchase'});Object.entries(refreshed.patch).forEach(([p,v])=>put(state,p,v));
 }
 return {state,ids};
}
test('joint purchase commits directly and the trusted event projects only relationships with replay protection',{timeout:90000,skip:runtime.missing.length?runtime.missing.join('; '):false},async t=>{
 const {state,ids}=await fixture(),original=structuredClone(state),baseline=JSON.parse(fs.readFileSync(runtime.rulesBase,'utf8')),rules=process.env.SV_PURCHASE_RULES_EXACT==='true'?baseline:Rules.build(baseline),dir=fs.mkdtempSync(path.join(os.tmpdir(),'sv-purchase-joint-'));fs.writeFileSync(path.join(dir,'rules.private.json'),JSON.stringify(rules));
 const native=await N.create({sourceRoot:root,state,runtime:{...runtime,rulesBase:path.join(dir,'rules.private.json')},exactRules:true});
 const app=App.initializeApp({projectId:native.ns,databaseURL:'https://'+native.ns+'.firebaseio.com'},'purchase-'+Date.now()),db=DB.getDatabase(app);DB.connectDatabaseEmulator(db,'127.0.0.1',Number(new URL(native.base).port),{mockUserToken:{sub:'u',user_id:'u'}});
 const user={uid:'u'},operation='joint-native-operation-1',jointKey='CJ-native-fixture',calls=[],clientReads=[],sdk={ref:DB.ref,get:async r=>{clientReads.push(r.toString());return DB.get(r);},update:async(r,p)=>{calls.push(structuredClone(p));return DB.update(r,p);}};
 const host={currentUserUid:'u',currentRole:'admin',fbAuth:{currentUser:user},fbDB:db,SVOperationalReadModel:M,crypto:{randomUUID:()=>operation}},writer=create(host);writer.install({sdk});
 try{
  const result=await writer.multi('listas_materiales',ids.concat(jointKey),all=>{
   const sources=ids.map((id,i)=>({listId:id,ventaFbKey:all[id].ventaFbKey,ventaId:all[id].ventaId,cliente:'Cliente ficticio',revenue:200,baseline:50,saleFingerprint:'fictitious'}));
   all[jointKey]={numero:jointKey,origen:'conjunta',estado:'preparacion',cliente:'Cuatro ventas',sources,items:ids.flatMap(id=>all[id].items.map(item=>({...item,sourceListId:id}))),fecha:'2026-12-04',ts:1,usuario:'Usuario ficticio',simuladorParaguay:{version:5,rows:[],extras:[],parameters:{revenue:800,baseline:200,retained:''},complete:false}};for(const id of ids)all[id].compraConjuntaId=jointKey;return all;
  },{purchaseChange:{kind:'joint-create',jointKey}});
  assert.equal(result.committed,true);assert.equal(calls.length,1);assert.equal(clientReads.length,5);assert(clientReads.every(p=>/\/sisventas\/listas_materiales\/(L[0-3]|CJ-native-fixture)$/.test(p)));const patch=calls[0];for(const id of ids){assert.equal(Object.hasOwn(patch,'sisventas/listas_materiales/'+id),false);assert.equal(patch['sisventas/listas_materiales/'+id+'/compraConjuntaId'],jointKey);}
  assert.equal(await native.get('sv_sale_delete_relations/config/ready'),false);assert.equal(await native.get('sv_purchase_pending/'+operation),true);
  assert.equal(result.snapshot.val()[jointKey].purchaseOperationId,operation);assert.equal((await DB.get(DB.ref(db,'sv_purchase_pending/'+operation))).val(),true);
  await assert.rejects(DB.set(DB.ref(db,'sv_sale_delete_relations/config/ready'),true));
  await assert.rejects(DB.remove(DB.ref(db,'sv_purchase_pending/'+operation)));
  await assert.rejects(DB.update(DB.ref(db,'sv_purchase_changes/'+operation),{actorUid:'another-user'}));
  await assert.rejects(DB.update(DB.ref(db),patch));
  const commits=[];const fetchImpl=async(input,options={})=>{
   const u=new URL(input),encoded=u.searchParams.get('auth_variable_override'),headers=new Headers(options.headers);
   if(encoded){const actor=JSON.parse(encoded),encode=x=>Buffer.from(JSON.stringify(x)).toString('base64url'),now=Math.floor(Date.now()/1000);u.searchParams.delete('auth_variable_override');u.searchParams.set('auth',encode({alg:'none',typ:'JWT'})+'.'+encode({iss:'https://securetoken.google.com/'+native.ns,aud:native.ns,sub:actor.uid,user_id:actor.uid,iat:now,exp:now+300,...actor.token,firebase:{sign_in_provider:'custom'}})+'.');headers.delete('Authorization');if(options.method==='PATCH')commits.push(JSON.parse(options.body));}
   return fetch(u,{...options,headers});
  };
  const runtimeOptions={db:{},databaseURL:native.base+'/?ns='+native.ns,accessToken:async()=>'owner',fetchImpl,enabled:true,commercialPages:true,clientAccounts:true,saleDeleteRelations:true,purchaseProjections:true,operationalSummaries:true};
  const composed=backendRoot?backend('labor-runtime').createLaborRuntime(runtimeOptions):null,store=composed?.store||createLaborRtdbStore(runtimeOptions),guard=composed?.guard||createLaborGuard({...runtimeOptions,store});
  const projector=Projector.create({guard,store,stageProjection:({scope,plan})=>scope.projectPurchaseRelations(plan),actor:id=>({uid:'sv-labor-service',mode:'server',operation:'purchase-relations-project',opId:'purchase_projection_'+id,input:{operationId:id}})});
  const projected=await projector.process(operation);assert.equal(projected.projected,true);
  assert.equal(await native.get('sv_purchase_pending/'+operation),null);assert.equal(await native.get('sv_sale_delete_relations/config/ready'),true);assert.equal((await native.get('sv_purchase_changes/'+operation)).operationId,operation);
  assert.equal((await DB.get(DB.ref(db,'sv_purchase_pending/'+operation))).val(),null,'the same authorized point remains readable after projection');
  const after=await native.get();for(const id of ids.concat(jointKey))Graph.validateRecord('sisventas/listas_materiales/'+id,after.sisventas.listas_materiales[id],await native.get(Graph.recordPath('sisventas/listas_materiales/'+id)));
  for(const id of ids){assert.deepEqual(after.sisventas.listas_materiales[id].items,original.sisventas.listas_materiales[id].items);assert.deepEqual(after.sisventas.listas_materiales[id].audit,original.sisventas.listas_materiales[id].audit);}
  assert.deepEqual(after.sisventas.ventas,original.sisventas.ventas);assert.deepEqual(after.sisventas.pagos,original.sisventas.pagos);assert.deepEqual(after.sisventas.inventario_operativo,original.sisventas.inventario_operativo);
  assert.equal(commits.length,1);assert(Object.keys(commits[0]).every(p=>p.startsWith('sv_sale_delete_relations/')||p==='sv_purchase_pending/'+operation||p.startsWith('sv_labor_receipts/')||p==='sv_labor_guard'));
  await projector.process(operation);assert.equal(commits.length,1,'duplicate event does not project or execute the purchase again');
  const cases={
   'new joint must retain its pending operation marker':p=>{delete p['sisventas/listas_materiales/'+jointKey].purchaseOperationId;},
   'pending operation marker cannot point to another purchase':p=>{p['sisventas/listas_materiales/'+jointKey].purchaseOperationId='another-operation';},
   'products are immutable':p=>{p['sisventas/listas_materiales/L0/items/0/cantidadNecesaria']=99;},
   'audit is immutable':p=>{p['sisventas/listas_materiales/L0/audit/0/accion']='rewritten';},
   'source sale cannot be replaced':p=>{p['sisventas/listas_materiales/L0/ventaFbKey']='S1';},
   'a source cannot appear twice':p=>{p['sisventas/listas_materiales/'+jointKey].sources[0].listId='L3';},
   'sparse source arrays are refused':p=>{const list=p['sisventas/listas_materiales/'+jointKey],rows=list.sources;list.sources={0:rows[0],1:rows[1],3:rows[2],4:rows[3]};p[M.index+'/listas_materiales/'+jointKey].sources=structuredClone(list.sources);p['sv_purchase_changes/'+operation].records.L2.sourceIndex='3';p['sv_purchase_changes/'+operation].records.L3.sourceIndex='4';},
   'an intent is required':p=>{delete p['sv_purchase_changes/'+operation];},
   'a pending marker is required':p=>{delete p['sv_purchase_pending/'+operation];},
   'SDK cannot leave the graph falsely ready':p=>{p['sv_sale_delete_relations/config/ready']=true;},
   'a stale revision cannot be committed':p=>{p['sisventas/listas_materiales/L0/_svReadRevision']=99;p[M.index+'/listas_materiales/L0']._svReadRevision=99;p['sv_purchase_changes/'+operation].records.L0.afterRevision=99;},
   'a forged summary is refused':p=>{p[M.index+'/listas_materiales/L0'].compraConjuntaId='another-joint';},
   'SDK cannot change graph generation':p=>{p['sv_sale_delete_relations/config/generation']='another-generation';},
   'sale totals remain protected':p=>{p['sisventas/ventas/S0/total']=1;},
   'stock remains outside this write':p=>{p['sisventas/inventario_operativo/untouched/general']=0;}
  };
  for(const[name,change]of Object.entries(cases))await t.test(name,async()=>{await native.request('','PUT',state);const bad=structuredClone(patch);change(bad);await assert.rejects(DB.update(DB.ref(db),bad));assert.deepEqual(await native.get('sisventas'),original.sisventas);assert.equal(await native.get('sv_purchase_pending'),null);});
  for(const[name,mutate]of Object.entries({
   'revoked module':s=>{s.sv_permisos.admin.indiceModulos.balancecompra=false;},
   'inactive user':s=>{s.sv_chat_roles.u.activo=false;},
   'SDK admission paused':s=>{s.sv_labor_config.sdkAdmissionPaused=true;},
   'another guarded write is active':s=>{s.sv_labor_guard={opId:'another-fixture',actorUid:'other',mode:'server',expiresAt:Date.now()+60000};}
  }))await t.test(name,async()=>{const denied=structuredClone(state);mutate(denied);await native.request('','PUT',denied);await assert.rejects(DB.update(DB.ref(db),patch));assert.deepEqual(await native.get('sisventas'),original.sisventas);});
 }finally{DB.goOffline(db);await App.deleteApp(app);await native.close();}
});
