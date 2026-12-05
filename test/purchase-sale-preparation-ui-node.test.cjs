'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fixture=require('./helpers/purchase-sale-preparation-node-fixture.cjs');
const prepared=notes=>notes.some(note=>note.startsWith('Lista de materiales preparada'));
const counts=f=>({requests:f.attempts.filter(row=>row.request).length,commits:f.attempts.filter(row=>!row.request).length});
const existing={origen:'venta',ventaFbKey:'sale',ventaId:'V-FICTICIA',numero:'LM-HISTORICA',estado:'preparacion',items:[{productoKey:'p',codigo:'P',descripcion:'Snapshot histórico',cantidadNecesaria:1,cantidadComprar:1,costoUnitario:12.34}],audit:[{accion:'Preexistente'}]};

test('double click shares one SDK preparation and opens the deterministic fresh list only after projection',async t=>{
 const f=await fixture({loseCommitAck:true});t.after(()=>f.close());
 const stale={fbKey:'sale',items:[{qty:99}],cliente:'Cache vieja',responsableUid:'must-not-reassign'},first=f.call(stale),second=f.call(stale);
 assert.equal(first,second);first.catch(()=>{});await f.until(()=>counts(f).commits===1&&f.descriptor()?.phase==='projecting');
 assert.deepEqual(counts(f),{requests:1,commits:1});assert.deepEqual(f.opened,[]);assert.equal(prepared(f.notes),false);assert.equal(f.state.lists.length,0);
 const request=Object.values(f.attempts[0].patch)[0];assert.equal(request.kind,'prepare-sale');assert.deepEqual(Object.keys(request.input).sort(),['expectedHash','saleKey']);assert.equal(request.input.saleKey,'sale');
 const linked=await f.backend.read('sisventas/ventas/sale'),{listaMaterialesId,compraEstado,_svPurchaseOperation,...business}=linked;
 assert.equal(listaMaterialesId,'venta_sale');assert.equal(compraEstado,'preparacion');assert.equal(_svPurchaseOperation,request.operationId);assert.deepEqual(business,f.originalSale);
 assert.deepEqual(await f.backend.read('sisventas/inventario_operativo'),f.originalInventory);
 await f.project();const stored=await first;
 assert.equal(stored.fbKey,'venta_sale');assert.equal(stored.ventaFbKey,'sale');assert.equal(stored.items[0].cantidadNecesaria,2);assert.equal(stored.cliente,f.originalSale.cliente);
 assert.deepEqual(f.opened,['venta_sale']);assert.equal(prepared(f.notes),true);assert.equal(f.descriptor(),null);
 await f.call(stale);assert.deepEqual(counts(f),{requests:1,commits:1});assert.equal(Object.keys(await f.backend.read('sisventas/listas_materiales')).length,1);assert.deepEqual(f.legacy,[]);
});

test('an existing exact foreign-key list is opened without refreshing its historical materials or issuing any write',async t=>{
 const f=await fixture({change:initial=>{initial.ventas.sale.listaMaterialesId='historical';initial.ventas.sale.compraEstado='preparacion';initial.listas_materiales.historical=structuredClone(existing);}});t.after(()=>f.close());
 const before=await f.backend.read('sisventas/listas_materiales/historical');f.state.lists=[{fbKey:'wrong',ventaId:'V-FICTICIA',ventaFbKey:'someone_else',items:[]}];
 const result=await f.call({fbKey:'sale',items:[{qty:999}]});assert.equal(result.fbKey,'historical');assert.deepEqual(await f.backend.read('sisventas/listas_materiales/historical'),before);
 assert.deepEqual(f.opened,['historical']);assert.deepEqual(counts(f),{requests:0,commits:0});assert.deepEqual(await f.backend.read('sisventas/ventas/sale'),f.originalSale);assert.deepEqual(f.legacy,[]);
});

test('a linked sale after an uncertain projection cannot bypass the outstanding SDK confirmation by taking the existing-list path',async t=>{
 const f=await fixture({rejectProjectionWait:true});t.after(()=>f.close());await assert.rejects(f.call(),/projection wait unavailable/);
 assert.equal(f.descriptor().phase,'projecting');assert.equal((await f.backend.read('sisventas/ventas/sale')).listaMaterialesId,'venta_sale');
 await assert.rejects(f.call(),/Verificá el guardado/);assert.deepEqual(counts(f),{requests:1,commits:1});assert.equal(f.state.lists.length,0);assert.deepEqual(f.opened,[]);assert.equal(prepared(f.notes),false);assert.deepEqual(f.legacy,[]);
});

test('a globally pending purchase keeps even an existing exact list closed until confirmation',async t=>{
 const f=await fixture({change:initial=>{initial.ventas.sale.listaMaterialesId='historical';initial.listas_materiales.historical=structuredClone(existing);}});t.after(()=>f.close());f.state.purchaseCommercialPending=true;
 await assert.rejects(f.call(),/Verificá el guardado/);assert.deepEqual(counts(f),{requests:0,commits:0});assert.equal(f.state.lists.length,0);assert.deepEqual(f.opened,[]);assert.deepEqual(f.legacy,[]);
});

test('a sale pointer to another sale list is rejected instead of opening or rewriting it',async t=>{
 const f=await fixture({change:initial=>{initial.ventas.sale.listaMaterialesId='wrong';initial.listas_materiales.wrong={...structuredClone(existing),ventaFbKey:'other_sale'};}});t.after(()=>f.close());
 await assert.rejects(f.call(),/no corresponde/);assert.deepEqual(f.opened,[]);assert.deepEqual(counts(f),{requests:0,commits:0});assert.equal(f.state.lists.length,0);assert.deepEqual(f.legacy,[]);
});

test('matching a historical sale number without the sale foreign key never selects or mutates that list',async t=>{
 const f=await fixture({change:initial=>{initial.listas_materiales.ambiguous={...structuredClone(existing),ventaFbKey:'other_sale'};}});t.after(()=>f.close());
 f.state.lists=[{fbKey:'ambiguous',...structuredClone(existing),ventaFbKey:'other_sale'}];const before=await f.backend.read('sisventas/listas_materiales');
 await assert.rejects(f.call());assert.deepEqual(f.opened,[]);assert.deepEqual(await f.backend.read('sisventas/listas_materiales'),before);assert.equal(await f.backend.read('sisventas/listas_materiales/venta_sale'),null);
 assert.deepEqual(await f.backend.read('sisventas/ventas/sale'),f.originalSale);assert.equal(counts(f).commits,0);assert.deepEqual(f.legacy,[]);
});

test('missing SDK adapter and precommit refusal never use the old HTTP, transaction or separate sale update',async t=>{
 for(const missing of [true,false]){const f=await fixture({rejectRequest:true});t.after(()=>f.close());if(missing)f.root.SVPurchaseCommercial=null;
  await assert.rejects(f.call());assert.equal(counts(f).commits,0);assert.deepEqual(f.opened,[]);assert.equal(prepared(f.notes),false);assert.equal(await f.backend.read('sisventas/listas_materiales'),null);
  assert.deepEqual(await f.backend.read('sisventas/ventas/sale'),f.originalSale);assert.deepEqual(await f.backend.read('sisventas/inventario_operativo'),f.originalInventory);assert.deepEqual(f.legacy,[]);
 }
});

test('changing session or epoch while the sale is loading retires the task before any business request',async t=>{
 for(const change of [f=>{f.root.fbAuth.currentUser={uid:'other',getIdTokenResult:async()=>({claims:{}})};f.root.currentUserUid='other';},f=>f.state.epoch++,f=>f.root.PERMISOS_ROLES.admin.indiceRevision++]){
  const f=await fixture({holdSaleRead:true});t.after(()=>f.close());const pending=f.call();await f.until(()=>f.reads.includes('sisventas/ventas/sale'));change(f);f.releaseSale();
  await assert.rejects(pending,/sesión|cuenta|venta/);assert.deepEqual(counts(f),{requests:0,commits:0});assert.deepEqual(f.opened,[]);assert.equal(f.state.lists.length,0);assert.deepEqual(f.notes,[]);
 }
});

test('a confirmation received after session retirement cannot open or cache the previous user list',async t=>{
 const f=await fixture();t.after(()=>f.close());const pending=f.call();await f.until(()=>f.descriptor()?.phase==='projecting');
 const rejected=assert.rejects(pending,/sesión|cuenta/);f.root._svOperacionesSesionEpoch=1;await f.project();await rejected;
 assert.deepEqual(f.opened,[]);assert.equal(f.state.lists.length,0);assert.deepEqual(f.notes,[]);assert.deepEqual(counts(f),{requests:1,commits:1});assert.deepEqual(f.legacy,[]);
});

test('a new session task replaces the retired sale task and an old finalizer cannot remove its shared promise',async t=>{
 const f=await fixture({holdSaleRead:true});t.after(()=>f.close());const old=f.call(),retired=assert.rejects(old,/sesión|cuenta/);
 await f.until(()=>f.reads.includes('sisventas/ventas/sale'));f.root._svOperacionesSesionEpoch=1;const next=f.call();assert.notEqual(next,old);next.catch(()=>{});
 f.releaseSale();await retired;await f.until(()=>f.descriptor()?.phase==='projecting');assert.equal(f.call(),next);
 await f.project();await next;assert.deepEqual(counts(f),{requests:1,commits:1});assert.deepEqual(f.opened,['venta_sale']);assert.equal(f.state.lists.length,1);assert.deepEqual(f.legacy,[]);
});

test('a display number is not a Firebase sale key and no cache alias is promoted into one',async t=>{
 const f=await fixture();t.after(()=>f.close());f.root.ventasList=[{fbKey:'sale',id:'V-FICTICIA'}];
 await assert.rejects(f.call({id:'V-FICTICIA'}),/abrir la venta/);await assert.rejects(f.call('V-FICTICIA'));
 assert.deepEqual(counts(f),{requests:0,commits:0});assert.deepEqual(f.opened,[]);assert.deepEqual(f.legacy,[]);
});
