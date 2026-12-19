'use strict';
// Local demo only. Security supplies the exact, already running rules environment.
// No installation, privileged commit fallback, or seed outside the test fixture.
const assert=require('node:assert/strict');
const {createLocalTrial}=require('../../cotizador/oc-standalone-lease-v4');
const {capture}=require('./v4-oc-plan-measure.fixture.cjs');
const {fixture}=require('./purchase-order-receipt-persistence.fixture.cjs');
const {wire}=require('./v4-oc-lease-local.cjs');
const Adapter=require('../../js/core/purchase-order-receipt-adapter.v1');
const Projection=require('../../js/core/purchase-order-sale-projection.v1');
const Joint=require('../../js/core/v4/receipt-joint');
const F=require('../../cotizador/sale-financial-dependencies-model');
async function trial({kind,phase,databaseURL,accessToken,read,seed,fetchImpl=fetch,conditionalTrial,trace=[],lost=false,afterAcquire,prepareSeed,inventoryLeaves,verifiedOperator,indexedLeaves,authorizeFrame,clientFlow,beforePatch}){
 const url=new URL(databaseURL);
 assert.match(databaseURL,/^http:\/\/127\.0\.0\.1:\d+\/\?ns=demo-[a-z0-9-]+$/);
 assert.ok(!['8080','8766','4173','53490','24189','24204'].includes(url.port));
 assert.ok(['standalone','linked'].includes(kind)&&['receipt','annul'].includes(phase));
 const {before,after}=await capture(kind),t=structuredClone(phase==='annul'?after:before);
 if(prepareSeed)await prepareSeed(t);
 await seed(wire(t));
 const [orderKey]=Object.keys(t.sisventas.ordenes),orderPath='sisventas/ordenes/'+orderKey;
 const order=await read(orderPath);
 let patch,intent,reply,commits=0;
 const handler=createLocalTrial({databaseURL,Adapter,Projection,Joint,accessToken,allowAnnul:true,inventoryLeaves,verifiedOperator,indexedLeaves,authorizeFrame,conditionalTrial,
  businessAuth:{verifyIdToken:async token=>{assert.equal(token,'synthetic');return {uid:'actor',svAccessVersion:8};}},
  fetchImpl:async(u,o)=>{
   assert.equal(u.origin,url.origin);assert.equal(u.searchParams.get('ns'),url.searchParams.get('ns'));
   assert.equal(o.redirect,'error');
   if(o.method==='PATCH'){
    assert.equal(u.pathname,'/.json');
    assert.equal(++commits,1);
    patch=JSON.parse(o.body);
    assert.ok(Object.hasOwn(patch,'sv_labor_guard')&&patch.sv_labor_guard===null);
    assert.ok(Object.keys(patch).some(p=>p.startsWith('sv_purchase_receipt_origins/v1/')));
    if(beforePatch)await beforePatch(structuredClone(patch));
   }
   if(o.method!=='GET'){
    const scope=JSON.parse(u.searchParams.get('auth_variable_override'));
    assert.equal(scope.uid,verifiedOperator&&o.method==='PATCH'?'actor':'sv-labor-service');
    if(verifiedOperator){
     assert.equal(scope.token.actorUid,'actor');
     if(o.method==='PATCH')assert.equal(scope.token.svAccessVersion,8);
    }
    assert.equal(scope.token.svLaborService,true);
    assert.match(scope.token.opId,/^oc4_[0-9a-f]{64}$/);
   }
   const r=await fetchImpl(u,o);
   trace.push({method:o.method,path:u.pathname,status:r.status});
   if(r.ok&&o.method==='PUT'&&afterAcquire)await afterAcquire();
   if(r.ok&&o.method==='PATCH'&&lost){await r.body?.cancel();throw Error('Lost ACK');}
   return r;
  }});
 const send=async body=>{
  intent=structuredClone(body);
  reply=await handler({method:'POST',headers:{authorization:'Bearer synthetic'}},'/v4/purchase/receipt/'+(phase==='annul'?'annul':'confirm'),{databaseURL,cutId:'fixture-cut',intent});
  return {committed:reply.status===200,operationId:intent.operationId};
 };
 if(clientFlow){
  await clientFlow({handler,databaseURL,order,orderKey,kind,phase,read,observe:(body,r)=>{intent=structuredClone(body);reply=r;}});
 }else if(phase==='annul'){
  await send({operationId:'annul01',orderKey,expectedHash:F.sourceDigest(order),declaration:{
   kind:'incorrect-entry',reason:'Ingreso incorrecto ficticio',receiptIds:order.recepciones.map(e=>e.id),
   quantities:order.items.map((it,index)=>({index,quantity:it.cantidadRecibida})).filter(q=>q.quantity>0),
   custody:'none-affected',priorEffect:'not-reversed'}});
 }else{
  const f=await fixture();
  const port=Joint.client(send).create({current:()=>true,actor:f.options.capture(),cutId:'fixture-cut'});
  const adapter=Adapter.create({...f.options,...port,now:Date.now,readFresh:read,projectSale:Projection.create()});
  const line={...f.request.lines[0],expectedItem:order.items[0]};
  if(kind==='linked')Object.assign(line,{quantity:2,unitCost:12});
  const handle=await adapter.prepare({orderKey,expectedRevision:order._svReadRevision,lines:[line]});
  try{await adapter.commit(handle);}catch(e){if(!reply||reply.status===200)throw e;}
 }
 if(reply.status===200&&!conditionalTrial){
  assert.equal(commits,1);
  for(const [p,v]of Object.entries(patch))assert.deepEqual(wire(await read(p)),wire(v),p);
 }
 const replay=()=>handler({method:'POST',headers:{authorization:'Bearer synthetic'}},'/v4/purchase/receipt/'+(phase==='annul'?'annul':'confirm'),{databaseURL,cutId:'fixture-cut',intent:structuredClone(intent)});
 return {reply,patch,intent,commits,trace,orderKey,replay,attempts:()=>commits};
}
const {get,set}=require('./purchase-order-receipt-persistence.fixture.cjs');
async function install(t){
 const H=require('../../cotizador/client-history-model'),F=require('../../cotizador/sale-financial-dependencies-model'),d=t.sisventas;
 const records=Object.fromEntries(H.domains.map(k=>[k,d[k]||{}]));
 const h=await H.prepare({records,customers:{clients:{},index:{},structures:{}},generation:'history-demo',owner:r=>r.responsableUid||'actor'});
 const fin=await F.prepare({ventas:d.ventas||{},gastos:{},ctaemp:{},comisiones_generacion:{},sv_commission_generation:{}},{generation:'financial-demo'});
 for(const [p,v] of Object.entries({...h.patch,...fin.patch}))set(t,p,v);
 t.sv_client_history_config={schema:1,ready:true,generation:'history-demo',writerSchema:1};
}
module.exports={trial,install};

// Security owns the disposable emulator. Use its already loaded rules. Business
// writes go exclusively through the authenticated SDK context, never em.seed.
async function probe({em,initializeTestEnvironment,api,kind,phase,deny=false,lost=false,inventoryLeaves,verifiedOperator,indexedLeaves,authorizeFrame,clientFlow,verifyClient,compete}){
 const url=new URL(em.base),trace=[],writes=[];
 assert.equal(url.protocol,'http:');assert.equal(url.hostname,'127.0.0.1');
 assert.match(em.ns,/^demo-[a-z0-9-]+$/);
 const databaseURL=url.origin+'/?ns='+em.ns;
 if(indexedLeaves){
  assert.ok(url.port&&!['8080','8766','4173','53490','24189','24204'].includes(url.port));
  assert.equal(kind,'linked');assert.equal(inventoryLeaves,true);assert.equal(verifiedOperator,true);
  assert.equal(typeof authorizeFrame,'function');
 }
 const env=await initializeTestEnvironment({projectId:em.ns,database:{host:url.hostname,port:Number(url.port)}});
 let before,checked=false,contended=false;
 try{
  const fetchImpl=async(u,o)=>{
   const p=decodeURIComponent(u.pathname.slice(1,-5));
   if(o.method==='GET'){
    assert.ok(p);
    return Response.json(await em.get(p));
   }
   const {uid,token}=JSON.parse(u.searchParams.get('auth_variable_override'));
   const db=env.authenticatedContext(uid,token).database();
   const ref=api.ref(db,p||undefined);
   const row={method:o.method,stage:token.mode};
   writes.push(row);
   try{
    if(o.method==='PATCH'){
     assert.equal(p,'');const body=JSON.parse(o.body);
     await api.update(ref,body);
    }else{
     assert.equal(p,'sv_labor_guard');
     if(o.method==='PUT')await api.set(ref,JSON.parse(o.body));
     else{assert.equal(o.method,'DELETE');await api.remove(ref);}
    }
    row.status=200;return new Response(null,{status:204});
   }catch(e){
    row.status=String(e.code);
    if(!/permission[_-]denied/i.test(row.status))throw e;
    return new Response(null,{status:403});
   }
  };
  const result=await trial({kind,phase,databaseURL,trace,lost,inventoryLeaves,verifiedOperator,indexedLeaves,authorizeFrame,clientFlow,prepareSeed:async tree=>{
   await install(tree);
   if(deny)tree.sv_chat_roles.actor.activo=false;
  },accessToken:async()=>'synthetic',fetchImpl,read:p=>em.get(p),
  seed:async tree=>{
   await em.seed(tree);before=await em.get();
   if(compete){
    await compete({env,api,held:false});
    assert.notDeepEqual(await em.get(),before);
    await em.seed(tree);assert.deepEqual(await em.get(),before);
   }
  },beforePatch:async()=>{
   if(compete){
    const locked=await em.get();
    await assert.rejects(compete({env,api,held:true}),e=>/permission[_-]denied/i.test(e.code));
    assert.deepEqual(await em.get(),locked);
    contended=true;
   }
  }});
  const after=await em.get();
  if(deny){
   assert.equal(result.reply.status,409);assert.equal(writes.length,0);
   assert.deepEqual(after,before);
  }else if(result.reply.status===200){
   assert.equal(result.attempts(),1);
   assert.equal(writes.filter(w=>w.method==='PATCH'&&w.status===200).length,1);
   const expected=structuredClone(before);
   for(const [path,value] of Object.entries(result.patch))set(expected,path,value);
   assert.deepEqual(wire(after),wire(expected));
   if(verifyClient){
    await verifyClient();
    assert.equal(result.attempts(),1);assert.deepEqual(await em.get(),after);
   }
   const again=await result.replay();
   assert.equal(result.attempts(),1);assert.deepEqual(await em.get(),after);
   assert.equal(phase==='annul'?again.body.status==='replay':again.status!==200,true);
   if(compete)assert.equal(contended,true);
   checked=true;
  }else{
   assert.deepEqual(after,before);
  }
  return {kind,phase,deny,lost,contended,writes,status:result.reply.status,checked,
   attempted:result.attempts(),targets:Object.keys(result.patch||{}).length,
   reads:trace.filter(t=>t.method==='GET').length};
 }finally{await env.cleanup();}
}
module.exports.probe=probe;

function local(options={}){
 let t,initial;
 const read=async p=>get(t,p);
 const fetchImpl=async(u,o)=>{
  const p=decodeURIComponent(u.pathname.slice(1,-5));
  if(o.method==='GET')return Response.json(await read(p));
  if(o.method==='PUT')set(t,p,JSON.parse(o.body));
  if(o.method==='DELETE'){
   const {token}=JSON.parse(u.searchParams.get('auth_variable_override'));
   if(get(t,p)?.fence!==token.fence)return new Response(null,{status:403});
   set(t,p,null);
  }
  if(o.method==='PATCH')for(const [k,v] of Object.entries(JSON.parse(o.body)))set(t,k,wire(v));
  return new Response(null,{status:204});
 };
 const config={databaseURL:'http://127.0.0.1:9909/?ns=demo-oc-contract',accessToken:async()=>'synthetic',read,seed:async tree=>{initial=structuredClone(tree);t=tree;},fetchImpl,...options};
 return {config,run:()=>trial(config),tree:()=>t,before:()=>initial};
}
module.exports.local=local;
