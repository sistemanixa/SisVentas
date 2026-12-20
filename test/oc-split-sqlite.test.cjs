'use strict';
const test=require('node:test'),a=require('node:assert/strict'),{DatabaseSync}=require('node:sqlite');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawnSync}=require('node:child_process');
const H=require('./helpers/purchase-split-local-fixture.cjs'),DB=require('./helpers/oc-split-sqlite.cjs');
const F=require('../cotizador/sale-financial-dependencies-model');
async function setup(t,configure){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'oc55-')),file=path.join(dir,'lab.sqlite');
 const db=new DatabaseSync(file),legacy=await DB.seed(db,configure),peer=new DatabaseSync(file);
 t.after(()=>{peer.close();db.close();fs.rmSync(dir,{recursive:true,force:true});});
 function restart(id){
  const r=spawnSync(process.execPath,[require.resolve('./helpers/oc-split-sqlite.cjs'),file,id],{encoding:'utf8'});
  a.equal(r.status,0,r.stderr);
 }
 return {db,peer,legacy,restart};
}
test('split and order journal survive process replacement with two SQLite handles',async t=>{
 const {db,peer,legacy,restart}=await setup(t),initial=DB.read(db).state;
 const one=await DB.open(db),other=await DB.open(peer);
 await one.flow.commit('joint-split',{listKey:'joint'},{operationId:H.splitId});
 await other.flow.commit('joint-split',{listKey:'joint'},{operationId:'competing_split'});
 one.commit();a.throws(other.commit,/conflict/);
 const parent=DB.read(peer).state.sisventas.listas_materiales.joint;
 for(const [key,c] of [['A',db],['B',peer]]){
  const next=await DB.open(c);
  await next.flow.commit('materialize-split',{listKey:key,sourceRevision:parent._svReadRevision,sourceOperation:parent._svReadOperation},{operationId:'materialize_'+key});
  next.commit();
 }
 const step=await DB.open(peer),key=legacy.orderKey;
 await a.rejects(step.flow.commit('recover-journal',{target:'order',key,expectedHash:F.sourceDigest(step.flow.get(H.ORDER+key))},
  {operationId:H.recoveryId,loseAckBeforeProjection:true}),/lost before projection/);
 step.commit();
 const pending=DB.read(db);a.ok(pending.state.sv_purchase_pending[H.recoveryId]);
 restart(H.recoveryId);
 const final=DB.read(peer),s=F.normalizeRtdb(final.state.sisventas);
 a.equal(final.rev,5);a.equal(s.ordenes[key].recepciones.length,1);a.equal(s.ordenes[key].recepciones[0].id,legacy.receiptId);
 a.equal(s.inventario_operativo.productB.general,initial.sisventas.inventario_operativo.productB.general+1);
 a.equal(s.inventario_operativo.productB.enCompra,initial.sisventas.inventario_operativo.productB.enCompra-1);
 a.deepEqual(s.inventario_operativo.productA,initial.sisventas.inventario_operativo.productA);
 for(const k of ['A','B']){a.equal(s.listas_materiales[k].ventaFbKey,'sale'+k);a.equal(s.listas_materiales[k].compraConjuntaId,undefined);}
 for(const k of ['sv_client_history','sv_sale_financial_dependencies'])a.deepEqual(final.state[k],initial[k]);
 a.deepEqual(s.ventas,initial.sisventas.ventas);
 restart(H.recoveryId);restart(H.splitId);a.equal(DB.read(db).body,final.body);a.equal(DB.read(db).rev,5);
});
for(const kind of ['discard-preparation','cancel-preparation']){
 test(kind+' loses to an unindexed concurrent order',async t=>{
  const {db,peer}=await setup(t),one=await DB.open(db);
  await one.flow.commit(kind,{listKey:'stock'},{operationId:'attempt_001'});
  const prior=DB.read(peer),state=structuredClone(prior.state);
  state.sisventas.ordenes.rival={listaMaterialesId:'stock',numero:'OC-9001',estado:'borrador'};
  DB.publish(peer,prior,state);
  a.throws(one.commit,/conflict/);a.deepEqual(DB.read(db).state,state);
  const fresh=await DB.open(db);
  await a.rejects(fresh.flow.commit(kind,{listKey:'stock'},{operationId:'attempt_002'}),{statusCode:409});
  a.deepEqual(DB.read(peer).state,state);
 });
 test(kind+' restarts after a lost acknowledgement',async t=>{
  const {db,peer,restart}=await setup(t),step=await DB.open(db),id='valid_operation_01';
  await a.rejects(step.flow.commit(kind,{listKey:'stock'},{operationId:id,loseAck:true}),/acknowledgement lost/);
  step.commit();const saved=DB.read(peer);
  restart(id);a.deepEqual(DB.read(db),saved);
  const s=F.normalizeRtdb(saved.state.sisventas),b=F.normalizeRtdb(step.base.state.sisventas);
  if(kind==='discard-preparation')a.equal(s.listas_materiales.stock,undefined);
  else a.deepEqual(s.listas_materiales.stock.preparacionExteriorEliminada.simulador,b.listas_materiales.stock.simuladorParaguay);
  for(const k of ['ventas','inventario_operativo','ordenes'])a.deepEqual(s[k],b[k]);
 });
}
test('list journal restores projection after restart without creating a second order',async t=>{
 const key='plan_stock_order',id='list_recovery_01';
 const {db,peer,restart}=await setup(t,s=>{
  const planned={fbKey:key,estado:'borrador',numero:'OC-F',generacionPendiente:true,
   listaMaterialesId:'stock',origen:'extra_stock',ventaFbKey:'',items:[{productoKey:'product',cantidadOrdenada:2}]};
  s.ordenes[key]={...planned,generacionPendiente:false};
  s.listas_materiales.stock={origen:'stock_paraguay',estado:'ordenada',ordenesIds:[key],
   compraConfirmacion:{fecha:Date.now()-20,estado:'pendiente',ordenes:[planned]}};
  Object.assign(s.inventario_operativo.product,{enCompra:2,operaciones:{['compra_'+key]:Date.now()-10}});
 });
 const step=await DB.open(db),before=step.base.state.sisventas;
 const body={target:'list',key:'stock',expectedHash:F.sourceDigest(step.flow.get(H.LIST+'stock'))};
 await a.rejects(step.flow.commit('recover-journal',body,{operationId:id,loseAckBeforeProjection:true}),/lost before projection/);
 step.commit();a.ok(DB.read(peer).state.sv_purchase_pending[id]);
 restart(id);const done=DB.read(peer);
 a.equal(done.state.sisventas.listas_materiales.stock.compraConfirmacion.estado,'completa');
 for(const k of ['ventas','ordenes','inventario_operativo'])a.deepEqual(done.state.sisventas[k],before[k]);
 restart(id);a.deepEqual(DB.read(db),done);a.equal(done.rev,2);
});
