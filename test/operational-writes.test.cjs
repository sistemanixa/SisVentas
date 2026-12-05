'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),Model=require('../js/core/operational-read-model'),{create}=require('../js/core/operational-writes');
function fixture(){
 let id=0,writes=[],reads=[],data={'sisventas/inventario_operativo/P1':{general:37,reservado:2,asignaciones:{sale:{reservado:2}},operaciones:{old:1}}};
 const root={currentUserUid:'u',currentRole:'admin',fbAuth:{currentUser:{uid:'u'}},fbDB:{},SVOperationalReadModel:Model,crypto:{randomUUID:()=> 'operation-'+(++id)}};
 const ref=(_,path='')=>({key:path.split('/').at(-1),toString:()=>path});
 const sdk={ref,get:async r=>{const path=Model.path(r);reads.push(path);return {val:()=>Model.clone(data[path]??null)};},update:async(_,patch)=>{writes.push(Model.clone(patch));for(const [p,v]of Object.entries(patch))data[p]=Model.clone(v);},set:async()=>{throw Error('Unexpected unguarded set');},push:()=>ref(null,'generated'),remove:async()=>{},runTransaction:()=>{throw Error('Unexpected SDK root transaction');}};
 const api=create(root);api.install({sdk});return {api,root,sdk,writes,reads,data,ref};
}
test('stock transaction reads one SKU and preserves allocations, receipts and precision',async()=>{
 const f=fixture(),path='sisventas/inventario_operativo/P1',result=await f.root.fbRunTransaction(f.ref(null,path),current=>({...current,general:current.general-1}));
 assert.equal(result.committed,true);assert.equal(result.snapshot.val().general,36);assert.equal(result.snapshot.val()._svReadRevision,1);assert.equal(f.writes.length,1);assert.deepEqual(f.reads,[path]);assert.equal(f.data[path].asignaciones.sale.reservado,2);assert.equal(f.data[path].operaciones.old,1);assert.equal(f.data[Model.index+'/inventario_operativo/P1'].asignaciones,undefined);
});
test('an acknowledgement lost after commit is recovered without consuming twice',async()=>{
 const f=fixture(),write=f.sdk.update;f.sdk.update=async(...args)=>{await write(...args);throw Object.assign(Error('connection lost'),{code:'NETWORK_ERROR'});};
 const result=await f.api.transaction(f.ref(null,'sisventas/inventario_operativo/P1'),current=>({...current,general:current.general-1}));
 assert.equal(result.committed,true);assert.equal(f.data['sisventas/inventario_operativo/P1'].general,36);assert.equal(f.writes.length,1);
});
test('an ambiguous network failure never retries a stock increment blindly',async()=>{
 const f=fixture();let attempts=0;f.sdk.update=async()=>{attempts++;f.data['sisventas/inventario_operativo/P1']._svReadRevision=1;f.data['sisventas/inventario_operativo/P1']._svReadOperation='somebody-else';throw Object.assign(Error('network'),{code:'NETWORK_ERROR'});};
 await assert.rejects(f.api.transaction(f.ref(null,'sisventas/inventario_operativo/P1'),current=>({...current,general:current.general-1})),/network/);assert.equal(attempts,1);assert.equal(f.data['sisventas/inventario_operativo/P1'].general,37);
});
test('server-rejected revision conflict rereads just selected records and retries safely',async()=>{
 const f=fixture(),save=f.sdk.update;let attempts=0;f.sdk.update=async(...args)=>{if(!attempts++){const source='sisventas/inventario_operativo/P1';f.data[source]={...f.data[source],general:36,_svReadRevision:1,_svReadOperation:'other'};throw Object.assign(Error('conflict'),{code:'PERMISSION_DENIED'});}return save(...args);};
 await f.api.transaction(f.ref(null,'sisventas/inventario_operativo/P1'),current=>({...current,general:current.general-1}));assert.equal(f.data['sisventas/inventario_operativo/P1'].general,35);assert.equal(f.data['sisventas/inventario_operativo/P1']._svReadRevision,2);assert.ok(f.reads.every(p=>p==='sisventas/inventario_operativo/P1'));
});
test('multi-record operation never reads the complete list history',async()=>{
 const f=fixture();f.data['sisventas/listas_materiales/a']={estado:'preparacion'};f.data['sisventas/listas_materiales/b']={estado:'preparacion'};
 const result=await f.api.multi('listas_materiales',['a','b','joint'],map=>{map.a.compraConjuntaId='joint';map.b.compraConjuntaId='joint';map.joint={estado:'preparacion',sources:[{listId:'a'},{listId:'b'}]};return map;});
 assert.equal(result.committed,true);assert.equal(f.writes.length,1);assert.equal(f.writes[0]['sisventas/listas_materiales/a'].compraConjuntaId,'joint');assert.deepEqual(f.reads,['sisventas/listas_materiales/a','sisventas/listas_materiales/b','sisventas/listas_materiales/joint']);
});

test('joint SDK confirmation adds a durable intent and only changes source pointer leaves',async()=>{
 const f=fixture();for(const id of ['a','b'])f.data['sisventas/listas_materiales/'+id]={estado:'preparacion',items:[{codigo:id,cantidad:2}],audit:[{unchanged:true}]};
 const original=Model.clone(f.data),options={purchaseChange:{kind:'joint-create',jointKey:'joint'}};
 await f.api.multi('listas_materiales',['a','b','joint'],all=>{for(const id of ['a','b'])all[id].compraConjuntaId='joint';all.joint={origen:'conjunta',estado:'preparacion',sources:[{listId:'a'},{listId:'b'}]};return all;},options);
 const patch=f.writes[0],intent=patch['sv_purchase_changes/operation-1'];assert.equal(f.writes.length,1);assert.equal(intent.operationId,'operation-1');assert.equal(intent.actorUid,'u');assert.deepEqual(intent.at,{'.sv':'timestamp'});assert.equal(intent.records.a.sourceIndex,'0');assert.equal(intent.records.b.sourceIndex,'1');assert.equal(intent.records.joint.beforeRevision,0);
 for(const id of ['a','b']){const p='sisventas/listas_materiales/'+id;assert.equal(Object.hasOwn(patch,p),false);assert.equal(patch[p+'/compraConjuntaId'],'joint');assert.equal(patch[p+'/_svReadRevision'],1);assert.deepEqual(f.data[p].items,original[p].items);assert.deepEqual(f.data[p].audit,original[p].audit);}
 assert.equal(patch.sv_purchase_head,'operation-1');assert.equal(patch['sv_purchase_pending/operation-1'],true);assert.equal(patch['sv_sale_delete_relations/config/ready'],false);
 assert.equal(patch['sisventas/listas_materiales/joint'].purchaseOperationId,'operation-1');assert.equal(f.data['sisventas/listas_materiales/joint'].purchaseOperationId,'operation-1');
});

test('joint creation rejects a source product change before any write',async()=>{
 const f=fixture();for(const id of ['a','b'])f.data['sisventas/listas_materiales/'+id]={estado:'preparacion',items:[{cantidad:2}]};
 await assert.rejects(f.api.multi('listas_materiales',['a','b','joint'],all=>{all.a.items[0].cantidad=99;all.a.compraConjuntaId=all.b.compraConjuntaId='joint';all.joint={origen:'conjunta'};return all;},{purchaseChange:{kind:'joint-create',jointKey:'joint'}}),/productos/);assert.equal(f.writes.length,0);assert.equal(f.data['sisventas/listas_materiales/a'].items[0].cantidad,2);
});

test('read, write and unconfirmed verification errors identify their phase without leaking upstream messages',async()=>{
 const f=fixture(),logged=[];f.root.console={warn:(...x)=>logged.push(x)};const denied=Object.assign(Error('PRIVATE upstream key/token'),{code:'PERMISSION_DENIED'});f.sdk.get=async()=>{throw denied;};
 await assert.rejects(f.api.transaction(f.ref(null,'sisventas/inventario_operativo/P1'),x=>x),e=>e===denied&&e.svOperationalPhase==='read'&&e.svOperationalOutcome==='not-started');assert(!JSON.stringify(logged).includes('PRIVATE'));
 const w=fixture();w.sdk.update=async()=>{throw Object.assign(Error('denied'),{code:'PERMISSION_DENIED'});};await assert.rejects(w.api.transaction(w.ref(null,'sisventas/inventario_operativo/P1'),x=>({...x,general:36})),e=>e.svOperationalPhase==='write'&&e.svOperationalOutcome==='rejected');
 const v=fixture(),get=v.sdk.get;let attempted=false;v.sdk.update=async()=>{attempted=true;throw Object.assign(Error('ACK lost'),{code:'NETWORK_ERROR'});};v.sdk.get=async(...args)=>{if(attempted)throw Object.assign(Error('read denied'),{code:'PERMISSION_DENIED'});return get(...args);};await assert.rejects(v.api.transaction(v.ref(null,'sisventas/inventario_operativo/P1'),x=>({...x,general:36})),e=>e.svOperationalPhase==='verification'&&e.svOperationalOutcome==='unknown'&&e.cause.code==='NETWORK_ERROR');assert.equal(v.writes.length,0);
});
test('authorization failure is not retried or sent to Cotizador as a fallback',async()=>{
 const f=fixture();let attempts=0;f.sdk.update=async()=>{attempts++;throw Object.assign(Error('Permission denied'),{code:'PERMISSION_DENIED'});};await assert.rejects(f.api.transaction(f.ref(null,'sisventas/inventario_operativo/P1'),current=>({...current,general:36})),/Permission/);assert.equal(attempts,1);assert.equal(f.data['sisventas/inventario_operativo/P1'].general,37);
});
test('an omitted selected record is not interpreted as an authorized deletion',async()=>{
 const f=fixture();f.data['sisventas/listas_materiales/a']={estado:'preparacion'};f.data['sisventas/listas_materiales/b']={estado:'preparacion'};
 await assert.rejects(f.api.multi('listas_materiales',['a','b'],map=>({a:map.a})),/Falta un registro/);
 assert.equal(f.writes.length,0);assert.equal(f.data['sisventas/listas_materiales/b'].estado,'preparacion');
});
test('patching a deleted record never recreates a partial order',async()=>{
 const f=fixture();await assert.rejects(f.root.fbUpdate(f.ref(null,'sisventas/ordenes/deleted'),{estado:'recibida'}),/ya no existe/);assert.equal(f.writes.length,0);
});

test('unmaterialized split children cannot be edited or regrouped by typed SDK operations',async()=>{for(const field of ['splitBase','splitManifest']){const f=fixture(),path='sisventas/listas_materiales/a';f.data[path]={estado:'preparacion',[field]:{jointKey:'old_joint'}};await assert.rejects(f.api.records([path],map=>({[path]:{...map[path],nombreLista:'changed'}}),{},{purchaseChange:{kind:'list-edit',jointKey:'a'}}),/no admite cambios directos/);await assert.rejects(f.api.multi('listas_materiales',['a','joint'],map=>({...map,a:{...map.a,compraConjuntaId:'joint'},joint:{estado:'preparacion'}}),{purchaseChange:{kind:'joint-create',jointKey:'joint'}}),/productos separados/);assert.equal(f.writes.length,0);assert.equal(f.data[path][field].jointKey,'old_joint');}});
