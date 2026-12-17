'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const Session=require('../js/core/v4/receipt-annul-session'),Service=require('../cotizador/purchase-receipt-joint-v4');
const {fixture,set}=require('./helpers/purchase-order-receipt-persistence.fixture.cjs');
const Adapter=require('../js/core/purchase-order-receipt-adapter.v1'),Projection=require('../js/core/purchase-order-sale-projection.v1'),Joint=require('../js/core/v4/receipt-joint'),Graph=require('../cotizador/sale-delete-target-index'),F=require('../cotizador/sale-financial-dependencies-model');
const digestText=async text=>crypto.createHash('sha256').update(text).digest('hex');
async function setup(count=1){
 const f=await fixture(),t=f.tree,graph=await Graph.prepare(Object.fromEntries(Graph.roots.map(r=>[r,r==='sisventas/ordenes'?t.sisventas.ordenes:null])),{generation:'fixture-generation'});
 for(const[p,v]of Object.entries(graph.patch))set(t,p,v);
 set(t,'sv_chat_roles/actor',{activo:true,rol:'administrativo'});set(t,'sv_permisos/administrativo',{indiceVersion:2,indiceRevision:4,indiceModulos:{ordenes:true},acciones:{ordenes:{registrarRecepcion:true,anularRecepcion:true}}});set(t,'sv_access_resets/actor',{version:8});
 const options={Adapter,Joint,Projection,readFresh:f.options.readFresh,now:f.options.now,authenticatedActor:async()=>({uid:'actor',claims:{uid:'actor',svAccessVersion:8}}),atomicCommit:f.options.compareAndUpdate};
 const confirm=Service.create(options),port=Joint.client(confirm).create({current:()=>true,actor:f.options.capture(),cutId:'fixture-cut'}),adapter=Adapter.create({...f.options,...port,projectSale:Projection.create()});
 const receipt=await adapter.commit(await adapter.prepare(f.request));
 const ids=[receipt.operationId];
 if(count===2){
  const current=t.sisventas.ordenes[f.orderKey];
  const second=await adapter.commit(await adapter.prepare({...f.request,expectedRevision:current._svReadRevision,lines:[{...f.request.lines[0],expectedItem:structuredClone(current.items[0]),unitCost:9}]}));
  ids.push(second.operationId);assert.notEqual(ids[0],ids[1]);
 }
 const order=t.sisventas.ordenes[f.orderKey],body={orderKey:f.orderKey,expectedHash:F.sourceDigest(order),declaration:{kind:'incorrect-entry',reason:'Ingreso duplicado por error, motivo privado',receiptIds:ids,quantities:[{index:0,quantity:count}],custody:'none-affected',priorEffect:'not-reversed'}};
 const cache=new Map();let sendCalls=0,failSet=false,failRemove=false,wrongReadback=false;
 const storage={getItem:k=>wrongReadback&&cache.has(k)?'corrupt':cache.get(k)??null,setItem:(k,v)=>{if(failSet)throw Error('quota');cache.set(k,v);},removeItem:k=>{if(failRemove)throw Error('blocked');cache.delete(k);}};
 const cancel=Service.cancellation({...options,now:()=>300});
 const ports={databaseId:'demo_db',cutId:'fixture-cut',capture:f.options.capture,current:f.options.current,storage,operationId:()=> 'annul1',now:()=>300,digestText,readFresh:f.options.readFresh,sendIntent:async b=>{sendCalls++;assert.equal(cache.size,1);return cancel(b);}};
 return{f,t,body,cache,ports,make:extra=>Session.create({...ports,...extra}),get calls(){return sendCalls;},quota:()=>failSet=true,cleanup:()=>failRemove=true,readback:()=>wrongReadback=true};
}
test('compone servicio conjunto genuino, persiste antes de envío y confirma una vez',async()=>{const x=await setup();const r=await x.make().submit(x.body);assert.equal(r.status,'committed');assert.equal(x.calls,1);assert.equal(x.f.writes,2);assert.equal(x.cache.size,0);assert.equal(x.t.sisventas.inventario_operativo.product.general,10);assert.equal(x.t.sisventas.compras_resumen.inventario_operativo.product.general,10);assert.ok(Object.keys(x.f.patches[1]).some(p=>p.startsWith(Graph.ROOT)));});
test('ACK perdido, nueva sesión y resolve sólo lectura no repiten descuento',async()=>{const x=await setup();x.f.mode('lost');await assert.rejects(x.make().submit(x.body),{code:'SV_OC_ANNUL_UNCONFIRMED'});const raw=[...x.cache.values()][0];assert.ok(!raw.includes('motivo privado'));assert.ok(!raw.includes('declaration"'));assert.equal(Object.keys(JSON.parse(raw)).length,9);const writes=x.f.writes,calls=x.calls;const r=await x.make().resolve(x.body.orderKey);assert.equal(r.status,'committed');assert.equal(r.recovered,true);assert.equal(x.calls,calls);assert.equal(x.f.writes,writes);assert.equal(x.cache.size,0);assert.equal(x.t.sisventas.inventario_operativo.product.general,10);});
test('incierto sin efecto bloquea nuevos y resolve ausente no reenvía',async()=>{const x=await setup();x.f.mode('not-sent');await assert.rejects(x.make().submit(x.body),{code:'SV_OC_ANNUL_UNCONFIRMED'});assert.equal((await x.make().resolve(x.body.orderKey)).status,'unknown');await assert.rejects(x.make().submit(x.body),{code:'SV_OC_ANNUL_UNCONFIRMED'});assert.equal(x.calls,1);assert.equal(x.f.writes,1);assert.equal(x.cache.size,1);});
test('único rechazo definitivo limpia pendiente sin aparentar confirmado',async()=>{const x=await setup();const e=Object.assign(Error('definite'),{code:'SV_OC_RECEIPT_CONFLICT'});await assert.rejects(x.make({sendIntent:async()=>{throw e;}}).submit(x.body),e);assert.equal(x.cache.size,0);assert.equal(x.f.writes,1);});
for(const mode of ['quota','readback'])test('storage '+mode+' aborta antes del envío',async()=>{const x=await setup();x[mode]();await assert.rejects(x.make().submit(x.body),{code:'SV_OC_ANNUL_STORAGE'});assert.equal(x.calls,0);assert.equal(x.f.writes,1);});
test('corrupto no se borra ni se sustituye por fallback RAM',async()=>{const x=await setup();x.cache.set('sv.oc.annul.v1:demo_db:actor:'+x.body.orderKey,'broken');await assert.rejects(x.make().submit(x.body),{code:'SV_OC_ANNUL_STORAGE'});assert.equal(x.calls,0);assert.equal(x.cache.size,1);});
test('cleanup posterior a ACK falla con committed true y jamás reenvía',async()=>{const x=await setup();x.cleanup();await assert.rejects(x.make().submit(x.body),{code:'SV_OC_ANNUL_CLEANUP_REQUIRED',committed:true});await assert.rejects(x.make().submit(x.body),{code:'SV_OC_ANNUL_UNCONFIRMED'});assert.equal(x.calls,1);assert.equal(x.f.writes,2);});
test('rechazo definitivo con cleanup fallido no afirma committed',async()=>{const x=await setup();x.cleanup();await assert.rejects(x.make({sendIntent:async()=>{throw Object.assign(Error(),{code:'SV_OC_RECEIPT_CONFLICT'});}}).submit(x.body),e=>e.code==='SV_OC_ANNUL_CLEANUP_REQUIRED'&&e.committed!==true);});
test('cambio de actor después del envío conserva pendiente del actor original',async()=>{const x=await setup();const send=x.ports.sendIntent;await assert.rejects(x.make({sendIntent:async b=>{const ack=await send(b);x.f.live(false);return ack;}}).submit(x.body),{code:'SV_OC_ANNUL_SESSION'});assert.equal(x.cache.size,1);x.f.live(true);assert.equal((await x.make().resolve(x.body.orderKey)).status,'committed');assert.equal(x.calls,1);});
test('base y actor no leen intención ajena; corte distinto bloquea propia',async()=>{const x=await setup();x.f.mode('lost');await assert.rejects(x.make().submit(x.body));assert.equal((await x.make({databaseId:'other_db'}).resolve(x.body.orderKey)).status,'none');assert.equal((await x.make({capture:()=>({uid:'other'}),current:()=>true}).resolve(x.body.orderKey)).status,'none');await assert.rejects(x.make({cutId:'other_cut'}).resolve(x.body.orderKey),{code:'SV_OC_ANNUL_SCOPE'});assert.equal(x.cache.size,1);assert.equal(x.calls,1);});
test('marker cambiado no envía ni confirma',async()=>{const x=await setup();x.t.sisventas.config.stockFlow.cutId='other';await assert.rejects(x.make().submit(x.body),{code:'SV_OC_ANNUL_SCOPE'});assert.equal(x.calls,0);assert.equal(x.cache.size,0);});
for(const [name,change]of Object.entries({declaration:x=>x.t.sisventas.ordenes[x.body.orderKey].anulacionRecepcion.declaration.reason='alterado',operation:x=>x.t.sisventas.ordenes[x.body.orderKey].anulacionRecepcion.operationId='other',stock:x=>delete x.t.sisventas.inventario_operativo.product.operaciones.annul1,products:x=>x.t.sisventas.ordenes[x.body.orderKey].anulacionRecepcion.products=['other']}))test('terminal divergente '+name+' queda unknown',async()=>{const x=await setup();x.f.mode('lost');await assert.rejects(x.make().submit(x.body));change(x);assert.equal((await x.make().resolve(x.body.orderKey)).status,'unknown');assert.equal(x.calls,1);assert.equal(x.cache.size,1);});
test('doble submit simultáneo entre instancias comparte bloqueo local',async()=>{const x=await setup();const results=await Promise.allSettled([x.make().submit(x.body),x.make().submit(x.body)]);assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(x.calls,1);assert.equal(x.f.writes,2);});
for(const rejected of [false,true])test('limpieza conserva intención reemplazada, rechazo '+rejected,async()=>{const x=await setup(),send=x.ports.sendIntent;await assert.rejects(x.make({sendIntent:async b=>{let ack;if(!rejected)ack=await send(b);const [slot,raw]=[...x.cache.entries()][0],pending=JSON.parse(raw);pending.operationId='other-operation';x.cache.set(slot,JSON.stringify(pending));if(rejected)throw Object.assign(Error(),{code:'SV_OC_RECEIPT_CONFLICT'});return ack;}}).submit(x.body),e=>e.code==='SV_OC_ANNUL_CLEANUP_REQUIRED'&&(rejected?e.committed!==true:e.committed===true));assert.equal(JSON.parse([...x.cache.values()][0]).operationId,'other-operation');});

for(const [count,index,change] of [[1,0,'missing'],[1,0,'orderKey'],[1,0,'reversedBy'],[2,0,'missing'],[2,1,'missing'],[2,1,'eventHash'],[2,0,'bindingHash'],[2,1,'unavailable']]){
 test('resolve exige cada origen y permite verificar de nuevo sin reenviar · '+[count,index,change].join('/'),async()=>{
  const x=await setup(count),key=x.body.orderKey,ids=x.body.declaration.receiptIds;
  x.f.mode('lost');
  await assert.rejects(x.make().submit(x.body),{code:'SV_OC_ANNUL_UNCONFIRMED'});
  const tree=structuredClone(x.t),pending=structuredClone(x.cache),origins=x.t.sv_purchase_receipt_origins.v1;
  assert.equal(x.calls,1);assert.equal(x.f.writes,count+1);assert.equal(x.cache.size,1);
  for(const id of ids){assert.equal(origins[id].orderKey,key);assert.equal(origins[id].reversedBy,'annul1');}
  const id=ids[index],path='sv_purchase_receipt_origins/v1/'+id;
  if(change==='missing')delete origins[id];
  else if(change!=='unavailable')origins[id][change]=change.endsWith('Hash')?'0'.repeat(64):'other';
  const changed=structuredClone(x.t),reads=[];
  const readFresh=async p=>{reads.push(p);if(p===path&&change==='unavailable')throw Error('sin lectura');return x.ports.readFresh(p);};
  for(const extra of [{databaseId:'other_db'},{capture:()=>({uid:'other'}),current:()=>true}]){
   assert.equal((await x.make({...extra,readFresh}).resolve(key)).status,'none');
  }
  assert.deepEqual(reads,[]);
  const result=await x.make({readFresh}).resolve(key);
  assert.equal(result.status,'unknown');assert.ok(reads.includes(path));
  assert.deepEqual(x.cache,pending);assert.deepEqual(x.t,changed);assert.equal(x.calls,1);
  origins[id]=structuredClone(tree.sv_purchase_receipt_origins.v1[id]);
  const resolved=await x.make().resolve(key);
  assert.equal(resolved.status,'committed');assert.equal(resolved.operationId,'annul1');
  assert.equal((await x.make().resolve(key)).status,'none');
  assert.equal(x.cache.size,0);assert.equal(x.calls,1);assert.equal(x.f.writes,count+1);
  assert.deepEqual(x.t,tree);
 });
}

for(const [field,value] of Object.entries({schema:2,sourceKey:'another',kind:'supplier-return',receiptIds:['foreign']}))test('anulación pendiente conserva intento si difiere '+field,async()=>{
 const x=await setup();x.f.mode('lost');
 await assert.rejects(x.make().submit(x.body),{code:'SV_OC_ANNUL_UNCONFIRMED'});
 const snapshot=[...x.cache],terminal=x.t.sisventas.ordenes[x.body.orderKey].anulacionRecepcion;
 const old=terminal[field];terminal[field]=value;
 assert.equal((await x.make().resolve(x.body.orderKey)).status,'unknown');
 assert.deepEqual([...x.cache],snapshot);terminal[field]=old;
 assert.equal((await x.make().resolve(x.body.orderKey)).status,'committed');
 assert.equal(x.calls,1);assert.equal(x.f.writes,2);
});
test('corte cambiado durante lectura del origen conserva la anulación sin reenviar',async()=>{
 const x=await setup();x.f.mode('lost');
 await assert.rejects(x.make().submit(x.body),{code:'SV_OC_ANNUL_UNCONFIRMED'});
 const snapshot=[...x.cache],marker=x.t.sisventas.config.stockFlow,old=marker.cutId;
 const port=x.make({readFresh:async path=>{
  const value=await x.ports.readFresh(path);
  if(path.startsWith('sv_purchase_receipt_origins/'))marker.cutId='other';
  return value;
 }});
 await assert.rejects(port.resolve(x.body.orderKey),{code:'SV_OC_ANNUL_SCOPE'});
 assert.deepEqual([...x.cache],snapshot);
 marker.cutId=old;
 assert.equal((await x.make().resolve(x.body.orderKey)).status,'committed');
 assert.equal(x.calls,1);assert.equal(x.f.writes,2);
});