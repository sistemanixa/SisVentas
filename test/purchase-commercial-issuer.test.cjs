'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),Issuer=require('../cotizador/purchase-commercial-issuer'),Graph=require('../cotizador/sale-delete-target-index'),{createLaborGuard,child,parts,put}=require('../cotizador/labor-guard');
async function fixture(){
 const before={id:'V1',total:121,subtotal:100,iva:21,items:[{cod:'P1',qty:1,punit:100,sub:100,costoTotalCompra:20}],costoTotal:20};
 const state={sv_labor_config:{schema:1,ready:true,writerSchema:2},sv_chat_roles:{admin:{activo:true,rol:'admin'}},sv_permisos:{admin:{indiceVersion:2,indiceRevision:1,indiceModulos:{detalle:true,balancecompra:true,ordenes:true},acciones:{ventas:{corregirCosto:true}}}},sv_purchase_protocol:{config:{schema:1,ready:true}},sv_purchase_requests:{operation1:{schema:1,operationId:'operation1',actorUid:'admin',role:'admin',permissionRevision:1,kind:'apply-costs',input:{saleKey:'sale'}}},sisventas:{ventas:{sale:before}}};
 function set(path,value){const next=put(state,parts(path),value);for(const name of Object.keys(state))delete state[name];Object.assign(state,next);}
 const built=await Graph.prepare(Object.fromEntries(Graph.roots.map(path=>[path,path==='sisventas/ventas'?{sale:before}:null])),{generation:'fixture-generation'});for(const [path,value]of Object.entries(built.patch))set(path,value);
 const f={state,set,commits:0,mutate:false};
 const store={read:async path=>structuredClone(child(state,parts(path))),exists:async path=>child(state,parts(path))!==null,query:async()=>({}),acquire:async lease=>set('sv_labor_guard',lease),abort:async()=>set('sv_labor_guard',null),commit:async(patch,lease,actor)=>{
  const claims=Issuer.commitClaims(actor.purchaseApprovalProof,actor,lease,patch);assert.equal(claims.svPurchaseCommercialApprovalOperationId,actor.input.operationId);assert.equal(Object.keys(patch).some(path=>path.startsWith('sisventas/')),false);f.commits++;for(const [path,value]of Object.entries(patch))set(path,value);
 }};
 const guard=createLaborGuard({store,now:()=>1000,uuid:()=> 'fence-approval-1',commercialPages:true,clientAccounts:true,saleDeleteRelations:true,purchaseProjections:true,purchaseCommercialWrites:true});
 const planner=async({read,query})=>{if(f.probe)await f.probe(read,query);if(f.reject)throw Object.assign(Error('PRIVATE business input'),{code:'SV_PURCHASE_BUSINESS_REVIEW',statusCode:409,...f.rejection});const before=await read('sisventas/ventas/sale'),after=structuredClone(before);after.costoTotal=24;after.items[0].costoTotalCompra=24;if(f.mutate)set('sv_permisos/admin/acciones/ventas/corregirCosto',false);return{purpose:'purchase-costs',records:[{path:'sisventas/ventas/sale',before,after}]};};
 f.options={guard,store,planner,enabled:true,now:()=>1000};f.store=store;f.issuer=Issuer.create({guard,store,planner,enabled:true,now:()=>1000});return f;
}
test('real Guard approval issuer emits only immutable authority and private snapshots, never the business write',async()=>{
 const f=await fixture(),before=structuredClone(f.state.sisventas);const result=await f.issuer.process('operation1');assert.equal(result.approved,true);assert.equal(f.commits,1);assert.deepEqual(f.state.sisventas,before);assert.equal(f.state.sv_purchase_approvals.operation1.actorUid,'admin');assert.equal(require('../cotizador/commercial-models/purchase-approved-wire.v1').buildPatch(f.state.sv_purchase_approvals.operation1)['sisventas/ventas/sale/costoTotal'],24);assert.equal(Object.hasOwn(f.state.sv_purchase_approvals.operation1,'patch'),false);assert.equal((await f.issuer.process('operation1')).approved,true);assert.equal(f.commits,1);
 assert.throws(()=>Issuer.consume({operationId:'operation1'},{}));assert.throws(()=>Issuer.commitClaims({}, {}, {}, {}));
});
test('explicit order action for each internal role issues through the real Guard without unrelated cost modules',async()=>{for(const role of ['administrativo','vendedor','tecnico_vendedor','tecnico']){const f=await fixture();f.set('sv_chat_roles/admin/rol',role);f.set('sv_permisos/'+role,{indiceVersion:2,indiceRevision:1,indiceModulos:{ordenes:true},acciones:{ordenes:{conciliarCostos:true}}});f.set('sv_purchase_requests/operation1/role',role);f.set('sv_purchase_requests/operation1/kind','order-reconcile');f.set('sv_purchase_protocol/config/approvalSchema',2);const before=structuredClone(f.state.sisventas);await f.issuer.process('operation1');assert.equal(f.commits,1);const approval=f.state.sv_purchase_approvals.operation1;assert.equal(approval.role,role);assert.equal(approval.schema,2);assert.equal(approval.status,undefined);assert(approval.targets.length>0);assert.deepEqual(f.state.sisventas,before);}});
test('revoked permission, reset and concurrent authority change produce no approval',async()=>{
 for(const change of [f=>f.set('sv_permisos/admin/acciones/ventas/corregirCosto',false),f=>f.set('sv_access_resets/admin',{required:true,version:2}),f=>f.mutate=true]){const f=await fixture();change(f);await assert.rejects(()=>f.issuer.process('operation1'));assert.equal(f.commits,0);assert.equal(f.state.sv_purchase_approvals,undefined);}
});
test('deterministic business rejection is terminal metadata with no source write and no private error disclosure',async()=>{const f=await fixture(),before=structuredClone(f.state.sisventas);f.reject=true;const result=await f.issuer.process('operation1');assert.equal(result.status,'rejected');assert.equal(f.state.sv_purchase_approvals.operation1.status,'rejected');assert.equal(f.state.sv_purchase_approvals.operation1.targets,undefined);assert.equal(JSON.stringify(f.state.sv_purchase_approvals).includes('PRIVATE'),false);assert.deepEqual(f.state.sisventas,before);});
test('a delayed event cannot approve a resolved attempt and replay after revocation creates no new capability',async()=>{
 const sealed=()=>({schema:1,operationId:'operation1',approvalId:'operation1',actorUid:'admin',committed:false,rejected:true});
 const f=await fixture();f.set('sv_purchase_receipts/operation1',sealed());f.set('sv_chat_roles/admin/activo',false);assert.equal((await f.issuer.process('operation1')).status,'resolved');assert.equal(f.commits,0);assert.equal(f.state.sv_purchase_approvals,undefined);assert.equal(f.state.sv_purchase_approval_sources,undefined);
 const approved=await fixture();await approved.issuer.process('operation1');approved.set('sv_chat_roles/admin/activo',false);assert.equal((await approved.issuer.process('operation1')).alreadyProcessed,true);assert.equal(approved.commits,1);
 const race=await fixture(),acquire=race.store.acquire;race.store.acquire=async lease=>{race.set('sv_purchase_receipts/operation1',sealed());return acquire(lease);};await assert.rejects(()=>race.issuer.process('operation1'));assert.equal(race.commits,0);assert.equal(race.state.sv_purchase_approvals,undefined);assert.equal((await race.issuer.process('operation1')).status,'resolved');
});
test('explicit resolution atomically seals an uncommitted original attempt and never rolls back a committed receipt',async()=>{
 for(const committed of [false,true]){
  const f=await fixture();await f.issuer.process('operation1');const before=structuredClone(f.state.sisventas);
  if(committed){f.set('sv_purchase_receipts/operation1',{operationId:'operation1',actorUid:'admin',committed:true});f.set('sv_purchase_pending/operation1',true);}
  f.set('sv_purchase_requests/resolve0001',{schema:1,operationId:'resolve0001',actorUid:'admin',role:'admin',permissionRevision:1,kind:'resolve',input:{targetOperationId:'operation1'}});
  const result=await f.issuer.process('resolve0001');assert.equal(result.status,'resolved');assert.equal(f.state.sv_purchase_receipts.operation1.committed,committed);assert.equal(f.state.sv_purchase_approvals.resolve0001.committed,committed);assert.deepEqual(f.state.sisventas,before);
 }
});

test('partial historical review identifies only a validated row and never exposes raw diagnostic fields',async()=>{for(const line of [2,-1,'PRIVATE']){const f=await fixture();f.reject=true;f.rejection={code:'SV_PURCHASE_LEGACY_PARTIAL_REVIEW',line,stage:'PRIVATE'};await f.issuer.process('operation1');const message=f.state.sv_purchase_approvals.operation1.message;assert.equal(message.includes('renglón 3'),line===2);assert.equal(message.includes('PRIVATE'),false);assert.match(message,/no vuelvas a cargarla/);assert.equal(f.state.sv_purchase_approvals.operation1.targets,undefined);}});

test('replayed rejected request remains a rejection with no new approval commit',async()=>{const f=await fixture();f.reject=true;await f.issuer.process('operation1');const before=f.commits,result=await f.issuer.process('operation1');assert.equal(result.approved,false);assert.equal(result.status,'rejected');assert.equal(result.alreadyProcessed,true);assert.equal(f.commits,before);});

test('emisión comparte consultas simultáneas y relee cada condición al confirmar',async()=>{
 for(const race of ['none','query','catalog']){
  const f=await fixture(),product='sisventas/productos/demo',field=product+'/nombre';
  f.set(product,{nombre:'Demo'});
  const reads=[],queries=[],original=f.store.read;
  f.store.read=async path=>{
   reads.push(path);
   return race==='catalog'&&path===product&&reads.filter(p=>p===product).length===2?{nombre:'Cambio'}:original(path);
  };
  f.store.query=async(path,key,value)=>{
   queries.push([path,key,value]);
   const changed=race==='query'&&queries.filter(q=>q[2]===value).length===2;
   return {a:{numero:value,revision:changed?2:1}};
  };
  f.probe=async(read,query)=>{
   const lookup=n=>query('sisventas/ordenes','numero',n);
   const [a,b,c,row,name]=await Promise.all([lookup(1),lookup(1),lookup('1'),read(product),read(field)]);
   a.a.revision=5;
   assert.equal(b.a.revision,1);
   assert.equal(c.a.numero,'1');
   assert.equal(row.nombre,name);
   assert.equal(queries.length,2);
   assert.equal(reads.includes(field),false);
  };
  if(race==='none'){
   await f.issuer.process('operation1');
   assert.equal(f.commits,1);
   assert.equal(queries.length,4);
   assert.equal(reads.filter(p=>p===product).length,2);
   assert.equal(reads.includes(field),false);
  }else{
   await assert.rejects(f.issuer.process('operation1'),{code:'SV_PURCHASE_APPROVAL_CAPABILITY'});
   assert.equal(f.commits,0);
  }
 }
});

const Financial=require('../cotizador/sale-financial-dependencies-model');
const financeRoot=Financial.ROOT,coverage=financeRoot+'/coverage';
const record=financeRoot+'/records/'+Financial.digest('sisventas/ventas/sale'),summary=financeRoot+'/sales/sale';
async function indexedIssuer(){
 const f=await fixture();
 const built=await Financial.prepare({ventas:f.state.sisventas.ventas,gastos:{},ctaemp:{},comisiones_generacion:{},sv_commission_generation:{}},{generation:'ficticia'});
 for(const [p,v]of Object.entries(built.patch))f.set(p,v);
 const read=f.store.read,counts=new Map();
 f.store.read=async p=>{
  if(p.startsWith(financeRoot)){
   assert([record,summary,coverage].includes(p),'lectura no puntual '+p);
   counts.set(p,(counts.get(p)||0)+1);
   if(counts.get(p)===2&&p===f.race)f.set(p+'/sourceHash','concurrente');
  }
  return read(p);
 };
 return Object.assign(f,{counts});
}
for(const [field,value] of [[record+'/sourceHash','stale'],[summary+'/sourceHash','stale'],[summary+'/generation','otra'],[record+'/tokens',null],[coverage+'/revision',Number.MAX_SAFE_INTEGER],[coverage,null]]){
 test('emisor rechaza índice previo incoherente '+field,async()=>{
  const f=await indexedIssuer();f.set(field,value);
  const before=structuredClone(f.state.sisventas);
  const result=await f.issuer.process('operation1');
  assert.equal(result.approved,false);assert.equal(result.status,'rejected');assert.equal(f.state.sv_purchase_approvals.operation1.targets,undefined);
  assert.equal(f.state.sv_purchase_approval_sources?.operation1,undefined);
  assert.deepEqual(f.state.sisventas,before);
 });
}
for(const p of [record,summary,coverage])test('emisor rechaza carrera financiera '+p,async()=>{
 const f=await indexedIssuer();f.race=p;
 await assert.rejects(f.issuer.process('operation1'),{code:'SV_PURCHASE_APPROVAL_CAPABILITY'});
 assert.equal(f.commits,0);assert.equal(f.counts.get(p),2);
});
test('emisor reutiliza los tres puntos por fase incluso si el plan ya los leyó',async()=>{
 const f=await indexedIssuer();
 f.probe=read=>Promise.all([coverage,record,summary].map(read));
 const result=await f.issuer.process('operation1');
 assert.equal(result.approved,true);assert.equal(result.status,undefined);
 for(const p of [coverage,record,summary])assert.equal(f.counts.get(p),2);
});
test('emisor bloquea instalación financiera concurrente sin cobertura',async()=>{
 const f=await fixture(),exists=f.store.exists;let n=0;
 f.store.exists=async p=>{
  if(p===financeRoot&&++n===2)f.set(summary,{generation:'nueva'});
  return exists(p);
 };
 await assert.rejects(f.issuer.process('operation1'),{code:'SV_PURCHASE_APPROVAL_CAPABILITY'});
 assert.equal(f.commits,0);assert.equal(n,2);
});
test('emisor no presume índice ausente ante fallo de lectura',async()=>{
 const f=await fixture(),exists=f.store.exists;
 f.store.exists=async path=>{if(path===financeRoot)throw Error('offline');return exists(path);};
 await assert.rejects(f.issuer.process('operation1'),/offline/);
 assert.equal(f.commits,0);
});
test('emisor no vuelve a consultar el índice ante una aprobación ya sellada',async()=>{
 const f=await indexedIssuer();
 await f.issuer.process('operation1');
 const counts=new Map(f.counts);
 assert.equal((await f.issuer.process('operation1')).alreadyProcessed,true);
 assert.deepEqual(f.counts,counts);assert.equal(f.commits,1);
});

for(const mode of ['old-client','disabled','missing','changed','withdrawn','wrong-store','foreign-url','ready']){
 test('sesión coordinada y cobertura de pagos '+mode,async()=>{
  const f=await fixture(),sessionId='demo-pagos123';
  const I=require('../cotizador/payment-membership-index');
  const c=I.buildIndex({},{generation:'demo-coverage',ready:true}).patch[I.COVERAGE_PATH];
  const hc='sv_sale_payment_history/v1/coverage';
  f.set(I.COVERAGE_PATH,c);
  f.set(hc,{schema:1,revision:1,ready:true,generation:c.generation,sequence:c.sequence,matcherHash:c.matcherHash,saleCount:1});
  f.set('sv_purchase_protocol/config',{schema:2,approvalSchema:2,ready:true,paymentHistorySession:sessionId});
  if(mode!=='old-client')f.set('sv_purchase_requests/operation1/paymentHistorySession',sessionId);
  let active=true;
  const opt={sessionId,store:f.store,current:id=>active&&id===sessionId,databaseURL:'http://127.0.0.1:1/?ns=demo-purchase-interleave'};
  if(mode==='wrong-store'||mode==='foreign-url'){
   if(mode==='wrong-store')opt.store={};else opt.databaseURL='https://fixture.invalid/';
   assert.throws(()=>Issuer.create({...f.options,paymentHistoryDemo:opt}));return;
  }
  if(mode==='missing')f.set(hc,null);
  if(mode==='changed')f.probe=async()=>f.set(hc+'/revision',2);
  if(mode==='withdrawn')f.probe=async()=>{active=false;};
  const issuer=Issuer.create({...f.options,...(mode==='disabled'?{}:{paymentHistoryDemo:opt})});
  const before=structuredClone(f.state.sisventas);
  if(mode==='ready'){
   assert.equal((await issuer.process('operation1')).approved,true);
   assert.equal(f.state.sv_purchase_approvals.operation1.paymentHistorySession,sessionId);
   assert.equal(f.commits,1);
  }else{
   await assert.rejects(issuer.process('operation1'));
   assert.equal(f.commits,0);assert.equal(f.state.sv_purchase_approvals?.operation1,undefined);
  }
  assert.deepEqual(f.state.sisventas,before);
 });
}
