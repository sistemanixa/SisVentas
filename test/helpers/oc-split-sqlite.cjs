'use strict';
const a=require('node:assert/strict'),{DatabaseSync}=require('node:sqlite');
const H=require('./purchase-split-local-fixture.cjs'),Flow=require('./purchase-planned-flow.cjs');
const F=require('../../cotizador/sale-financial-dependencies-model');
const History=require('../../cotizador/client-history-model');
async function seed(db,configure){
 const source=H.getPurchaseSource(),legacy=H.recoveryFixture();
 source.ordenes=legacy.originals.ordenes;
 Object.assign(source.inventario_operativo,legacy.originals.inventario_operativo);
 const customers={clients:{A:{nombre:'A',dir:'Sede A'},B:{nombre:'B',dir:'Sede B'}},index:{},structures:{}};
 source.clientes=customers.clients;
 for(const k of ['A','B'])source.ventas['sale'+k].clienteFbKey=k;
 source.listas_materiales.stock={origen:'stock_paraguay',estado:'preparacion',simuladorParaguay:{version:6,parameters:{usd:1000},rows:[],extras:[{code:'X',qty:2}]}};
 configure?.(source);
 const flow=await Flow(source),records=Object.fromEntries(History.domains.map(d=>[d,source[d]||{}]));
 H.setPaths(flow.state,{...(await History.prepare({records,customers,owner:()=>H.seller,generation:'history-demo'})).patch,
  ...(await F.prepare({ventas:source.ventas,gastos:{},ctaemp:{},comisiones_generacion:{},sv_commission_generation:{}},{generation:'financial-demo'})).patch,
  sv_client_history_config:{schema:1,ready:true,generation:'history-demo',writerSchema:1},
  'sv_purchase_exterior_draft_counters/stock':{schema:1,status:'discarded',revision:2,operationId:'previous_discard'}});
 db.exec('PRAGMA journal_mode=WAL; CREATE TABLE cut(id INTEGER PRIMARY KEY CHECK(id=1),rev INTEGER NOT NULL,body TEXT NOT NULL)');
 db.prepare('INSERT INTO cut VALUES(1,0,?)').run(JSON.stringify(flow.state));
 return legacy;
}
function read(db){const {rev,body}=db.prepare('SELECT rev,body FROM cut WHERE id=1').get();return {rev,body,state:JSON.parse(body)};}
function publish(db,base,state){
 const r=db.prepare('UPDATE cut SET rev=rev+1,body=? WHERE id=1 AND rev=? AND body=?').run(JSON.stringify(state),base.rev,base.body);
 if(r.changes!==1)throw Error('conflict');
}
async function open(db){
 const base=read(db),flow=await Flow(base.state.sisventas);
 for(const key of Object.keys(flow.state))delete flow.state[key];
 Object.assign(flow.state,structuredClone(base.state));
 return {base,flow,commit:()=>publish(db,base,flow.state)};
}
async function resume(db,id){
 const {flow,commit}=await open(db);
 const receipt=flow.get('sv_purchase_receipts/'+id);
 a.equal(receipt?.actorUid,H.seller);a.equal(receipt.operationId,id);a.equal(receipt.committed,true);
 if(flow.get('sv_purchase_pending/'+id)){
  await flow.project(id);
  a.equal(flow.get('sv_purchase_pending/'+id),null);
  commit();
 }
 a.equal(flow.commits.length,0);
}
if(require.main===module){
 const db=new DatabaseSync(process.argv[2]);
 resume(db,process.argv[3]).catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>db.close());
}
module.exports={seed,read,open,publish};
