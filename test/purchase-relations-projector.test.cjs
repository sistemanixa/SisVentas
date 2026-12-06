'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const Projector=require('../cotizador/purchase-relations-projector');
const Graph=require('../cotizador/sale-delete-target-index');
const clone=structuredClone;
for(const failingPhase of ['pending','guard','prepare','stage','commit'])test('diagnóstico distingue fallo de '+failingPhase+' sin confirmar pendientes',async()=>{
 const {data,read}=await fixture();const guard={run:async(actor,work)=>{if(failingPhase==='guard')throw Error('private guard');const result=await work({get:failingPhase==='prepare'?async()=>{throw Error('private read');}:read,beforeCommit:()=>{}});if(failingPhase==='commit')throw Error('private commit');return result;}};
 const projector=Projector.create({guard,store:{read:failingPhase==='pending'?async()=>{throw Error('private pending');}:read},actor:()=>({mode:'server'}),stageProjection:async({scope,plan})=>{if(failingPhase==='stage')throw Error('private stage');Projector.consume(plan,scope);}});
 await assert.rejects(projector.process('operation_fixture'),error=>error.svPurchaseProjectionPhase===failingPhase);assert.equal(data[Projector.PENDING].operation_fixture,true);
});
async function fixture(){
  const sources=Object.fromEntries(Graph.roots.map(path=>[path,null]));
  const children={first:{ventaFbKey:'sale_first',estado:'preparacion',_svReadRevision:1,items:[{codigo:'material',cantidadComprar:1}]},second:{ventaFbKey:'sale_second',estado:'preparacion',_svReadRevision:1,items:[{codigo:'material',cantidadComprar:2}]}};
  sources['sisventas/listas_materiales']=clone(children);
  const initial=await Graph.prepare(sources,{generation:'fixture_generation'});
  const data={...initial.patch};
  for(const [id,row]of Object.entries(children))data['sisventas/listas_materiales/'+id]={...row,_svReadRevision:2,_svReadOperation:'operation_fixture',compraConjuntaId:'joint'};
  data['sisventas/listas_materiales/joint']={origen:'conjunta',_svReadRevision:1,_svReadOperation:'operation_fixture',sources:Object.entries(children).map(([listId,row])=>({listId,ventaFbKey:row.ventaFbKey})),items:[]};
  data[Graph.CONFIG]={...data[Graph.CONFIG],ready:false};
  data[Projector.PENDING]={operation_fixture:true};
  data['sv_purchase_changes/operation_fixture']={schema:1,kind:'joint-create',operationId:'operation_fixture',actorUid:'actor',at:1,jointKey:'joint',records:{first:{beforeRevision:1,afterRevision:2,sourceIndex:'0'},second:{beforeRevision:1,afterRevision:2,sourceIndex:'1'},joint:{beforeRevision:0,afterRevision:1}}};
  return {data,read:async path=>clone(path.startsWith(Projector.PENDING+'/')?data[Projector.PENDING]?.[path.slice(Projector.PENDING.length+1)]??null:data[path]??null)};
}

test('evento sin pendiente sólo consulta su clave y no adquiere guard ni crea recibos',async()=>{
 const reads=[];const p=Projector.create({store:{read:async path=>{reads.push(path);return null;}},guard:{run:async()=>{throw Error('No write fence for missing pending');}},actor:()=>{throw Error('No actor preparation needed');},stageProjection:()=>{throw Error('No projection needed');}});
 assert.deepEqual(await p.process('probe_operation'),{projected:false,alreadyProcessed:true});assert.deepEqual(reads,[Projector.PENDING+'/probe_operation']);
});
test('proyecta relaciones frescas y conserva intención durable sin tocar originales',async()=>{
  const {data,read}=await fixture(),originals=clone(data);
  const plan=await Projector.prepare({operationId:'operation_fixture',read});
  assert.equal(plan.missing,false);
  assert.equal(plan.patch[Projector.PENDING+'/operation_fixture'],null);
  assert.equal(Object.hasOwn(plan.patch,'sv_purchase_changes/operation_fixture'),false);
  assert.equal(plan.patch[Graph.CONFIG+'/ready'],true);
  const Shape=require('../cotizador/purchase-exterior-source-shape');
  assert.ok(Object.entries(plan.patch).every(([path,value])=>path.startsWith(Graph.ROOT+'/')||path===Projector.PENDING+'/operation_fixture'||path===Graph.CONFIG+'/ready'||Shape.isProjectionEntry(path,value)));
  for(const id of ['first','second','joint']){const path='sisventas/listas_materiales/'+id;assert.deepEqual(plan.patch[Shape.recordPath(path)],Shape.image(path,originals[path]));}
  Object.assign(data,plan.patch);
  for(const id of ['first','second','joint']){const path='sisventas/listas_materiales/'+id;Graph.validateRecord(path,data[path],data[Graph.recordPath(path)]);assert.deepEqual(data[path],originals[path]);}
  data[Projector.PENDING]=null;
  assert.equal((await Projector.prepare({operationId:'operation_fixture',read})).missing,true);
  assert.deepEqual(data['sv_purchase_changes/operation_fixture'],originals['sv_purchase_changes/operation_fixture']);
});
test('eventos fuera de orden proyectan versión actual y conservan otros pendientes',async()=>{
  const {data,read}=await fixture();
  data['sisventas/listas_materiales/first']._svReadRevision=3;
  data['sisventas/listas_materiales/first'].nombreLista='Cambio posterior';
  data[Projector.PENDING].newer_operation=true;
  const plan=await Projector.prepare({operationId:'operation_fixture',read});
  assert.equal(Object.hasOwn(plan.patch,Projector.PENDING+'/newer_operation'),false);
  assert.equal(Object.hasOwn(plan.patch,Graph.CONFIG+'/ready'),false);
  const path='sisventas/listas_materiales/first';Graph.validateRecord(path,data[path],plan.patch[Graph.recordPath(path)]);
});
test('fuentes ausentes, revisión insuficiente o vínculo ajeno dejan pendiente',async()=>{
  for(const mutate of [data=>{data['sisventas/listas_materiales/first']=null;},data=>{data['sisventas/listas_materiales/first']._svReadRevision=1;},data=>{data['sisventas/listas_materiales/first'].compraConjuntaId='other';},data=>{data['sisventas/listas_materiales/first']._svReadOperation='another';}]){
    const {data,read}=await fixture();mutate(data);
    await assert.rejects(Projector.prepare({operationId:'operation_fixture',read}),{code:'SV_PURCHASE_PROJECTION'});
    assert.ok(data['sv_purchase_changes/operation_fixture']);
  }
});
test('proceso exige integración confiable y veta cambios antes del commit',async()=>{
  assert.throws(()=>Projector.create({}),{code:'SV_PURCHASE_PROJECTION'});
  const {data,read}=await fixture();let staged;
  const guard={run:async(actor,work)=>{const checks=[];const result=await work({get:read,beforeCommit:check=>checks.push(check)});data['sisventas/listas_materiales/first']._svReadRevision++;for(const check of checks)await check({readFresh:read});Object.assign(data,staged);return result;}};
  const projector=Projector.create({guard,store:{read},actor:async()=>({mode:'server'}),stageProjection:async({plan,scope})=>{staged=Projector.consume(plan,scope).patch;}});
  await assert.rejects(projector.process('operation_fixture'),{code:'SV_PURCHASE_PROJECTION'});
  assert.ok(data['sv_purchase_changes/operation_fixture']);
});
test('error del proyector no confirma ni borra intención',async()=>{
  const {data,read}=await fixture();
  const guard={run:async(actor,work)=>work({get:read,beforeCommit:()=>{}})};
  const projector=Projector.create({guard,store:{read},actor:async()=>({mode:'server'}),stageProjection:async()=>{throw new Error('fallo ficticio');}});
  await assert.rejects(projector.process('operation_fixture'),/fallo ficticio/);
  assert.ok(data['sv_purchase_changes/operation_fixture']);
});
test('commit confirmado es idempotente ante entrega repetida del evento',async()=>{
  const {data,read}=await fixture();let staged=null,writes=0;
  const guard={run:async(actor,work)=>{staged=null;const checks=[];const result=await work({get:read,beforeCommit:check=>checks.push(check)});for(const check of checks)await check({readFresh:read});if(staged){Object.assign(data,staged);data[Projector.PENDING]=null;data[Graph.CONFIG].ready=true;writes++;}return result;}};
  const projector=Projector.create({guard,store:{read},actor:async()=>({mode:'server'}),stageProjection:async({plan,scope})=>{staged=Projector.consume(plan,scope).patch;}});
  assert.equal((await projector.process('operation_fixture')).projected,true);
  const coverage=clone(data[Graph.ROOT+'/coverage']);
  assert.equal((await projector.process('operation_fixture')).alreadyProcessed,true);
  assert.equal(writes,1);
  assert.deepEqual(data[Graph.ROOT+'/coverage'],coverage);
});
test('intenciones fuera del contrato y metadatos de índice inválidos se rechazan',async()=>{
  const {data,read}=await fixture();
  data['sv_purchase_changes/operation_fixture'].patch={'sisventas/ventas/ajena':null};
  await assert.rejects(Projector.prepare({operationId:'operation_fixture',read}),{code:'SV_PURCHASE_PROJECTION'});
  delete data['sv_purchase_changes/operation_fixture'].patch;
  data[Graph.recordPath('sisventas/listas_materiales/first')].path='sisventas/listas_materiales/another';
  await assert.rejects(Projector.prepare({operationId:'operation_fixture',read}));
  assert.ok(data['sv_purchase_changes/operation_fixture']);
});
test('índices de fuente falsos y readiness prematuro mantienen bloqueo',async()=>{
  for(const mutate of [data=>{data['sv_purchase_changes/operation_fixture'].records.first.sourceIndex='1';},data=>{data['sv_purchase_changes/operation_fixture'].records.first.sourceIndex=0;},data=>{data[Graph.CONFIG].ready=true;}]){
    const {data,read}=await fixture();mutate(data);
    await assert.rejects(Projector.prepare({operationId:'operation_fixture',read}),{code:'SV_PURCHASE_PROJECTION'});
    assert.equal(data[Projector.PENDING].operation_fixture,true);
  }
});
test('un pendiente agregado antes del commit impide restaurar readiness',async()=>{
  const {data,read}=await fixture();let committed=false;
  const guard={run:async(actor,work)=>{const checks=[];await work({get:read,beforeCommit:check=>checks.push(check)});data[Projector.PENDING].another_operation=true;for(const check of checks)await check({readFresh:read});committed=true;}};
  const projector=Projector.create({guard,store:{read},actor:async()=>({mode:'server'}),stageProjection:async({plan,scope})=>{Projector.consume(plan,scope);}});
  await assert.rejects(projector.process('operation_fixture'),{code:'SV_PURCHASE_PROJECTION'});
  assert.equal(committed,false);
  assert.equal(data[Graph.CONFIG].ready,false);
  assert.equal(data[Projector.PENDING].another_operation,true);
});
test('hook no acepta planes fabricados, ajenos, alterados ni reutilizados',async()=>{
  const {data,read}=await fixture();let consumed;
  assert.throws(()=>Projector.consume({patch:{}},{}),{code:'SV_PURCHASE_PROJECTION'});
  const guard={run:async(actor,work)=>work({get:read,beforeCommit:()=>{}})};
  const projector=Projector.create({guard,store:{read},actor:async()=>({mode:'server'}),stageProjection:async({plan,scope})=>{
    assert.throws(()=>Projector.consume(plan,{}),{code:'SV_PURCHASE_PROJECTION'});
    plan.patch['sisventas/ventas/ajena']=null;
    consumed=Projector.consume(plan,scope);
    assert.equal(Object.hasOwn(consumed.patch,'sisventas/ventas/ajena'),false);
    assert.throws(()=>Projector.consume(plan,scope),{code:'SV_PURCHASE_PROJECTION'});
  }});
  await projector.process('operation_fixture');
  assert.equal(consumed.patch[Projector.PENDING+'/operation_fixture'],null);
  assert.ok(data['sv_purchase_changes/operation_fixture']);
});
test('alterar snapshots públicos no elimina la revalidación privada',async()=>{
  const {data,read}=await fixture();
  const guard={run:async(actor,work)=>{const checks=[];await work({get:read,beforeCommit:check=>checks.push(check)});data['sisventas/listas_materiales/first']._svReadRevision++;for(const check of checks)await check({readFresh:read});}};
  const projector=Projector.create({guard,store:{read},actor:async()=>({mode:'server'}),stageProjection:async({plan,scope})=>{plan.snapshots.clear();Projector.consume(plan,scope);}});
  await assert.rejects(projector.process('operation_fixture'),{code:'SV_PURCHASE_PROJECTION'});
  assert.equal(data[Projector.PENDING].operation_fixture,true);
});
