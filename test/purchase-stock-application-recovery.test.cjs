'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),Input=require('../cotizador/purchase-split-recovery-input'),Recovery=require('../cotizador/purchase-legacy-journal-recovery-plan'),Shape=require('../cotizador/commercial-models/purchase-legacy-journal-shape.v1'),Graph=require('../cotizador/sale-delete-target-index'),F=require('../cotizador/sale-financial-dependencies-model');
async function fixture({emptyArrays=false,extra=false}={}){
 const appliedAt=1796459999800,journalId='L-'+appliedAt,snapshot={version:6,complete:true,exteriorAppliedAt:appliedAt,parameters:{usd:1540}};
 if(emptyArrays){snapshot.rows=[];snapshot.extras=[];}
 if(extra)snapshot.extras=[{productKey:'P',code:'P',qty:1,agreed:1,method:'exterior',providerKey:'E'}];
 const journal={id:journalId,snapshot,changes:{simuladorParaguay:structuredClone(snapshot)}};if(emptyArrays)journal.steps=[];
 const list={origen:'stock_paraguay',estado:'preparacion',aplicacionExteriorPendiente:journal};
 const graph=await Graph.prepare(Object.fromEntries(Graph.roots.map(p=>[p,p==='sisventas/listas_materiales'?{L:list}:null])),{generation:'stock-recovery-fixture'}),reads=[];
 const read=async path=>{reads.push(path);if(path==='sisventas/listas_materiales/L')return structuredClone(list);if(Object.hasOwn(graph.patch,path))return structuredClone(graph.patch[path]);for(const [base,value]of Object.entries(graph.patch))if(path.startsWith(base+'/'))return structuredClone(path.slice(base.length+1).split('/').reduce((row,key)=>row?.[key],value)??null);return null;};
 return {list,journalId,appliedAt,reads,input:{request:{schema:1,operationId:'recover_stock_fixture_001',kind:'recover-journal',input:{target:'list',key:'L',expectedHash:F.sourceDigest(list)}},read,query:async()=>{throw Error('Stock application has no order query');},actor:'admin_fixture',stamp:appliedAt+100}};
}
for(const config of [{},{emptyArrays:true},{extra:true}])test('stock-only application recovers one list and archives exact RAW '+JSON.stringify(config),async()=>{
 const f=await fixture(config),before=structuredClone(f.list),plan=await Input.plan(f.input);
 a.equal(plan.records.length,1);a.equal(plan.records[0].path,'sisventas/listas_materiales/L');
 const after=plan.records[0].after;
 a.deepEqual(plan.records[0].before,before);a.deepEqual(f.list,before);a.deepEqual(after.recuperacionesCompra[f.journalId].journal,before.aplicacionExteriorPendiente);
 a.deepEqual(after.simuladorParaguay,before.aplicacionExteriorPendiente.snapshot);a.equal(after.aplicacionExteriorId,f.journalId);a.equal(after.aplicacionExteriorPendiente,undefined);
 a.equal(after.simuladorParaguay.exteriorAppliedAt,f.appliedAt);a.equal(f.reads.some(p=>p.startsWith('sisventas/ventas/')||p.startsWith('sisventas/inventario_operativo/')),false);
 a.deepEqual(Shape.validateRecords(plan.records),plan.records);
 const replay=Recovery.finalizeExteriorApplication({listKey:'L',list:after,sales:{},operationId:f.journalId,stamp:f.input.stamp+1,coverageRevision:plan.preconditions[0].value});
 a.equal(replay.alreadyRecovered,true);a.deepEqual(replay.records,[]);
});
for(const [name,mutate]of [
 ['sale FK',f=>f.list.ventaFbKey='S'],['sale number',f=>f.list.ventaId='V1'],
 ['sources',f=>f.list.sources=[{listId:'L',ventaFbKey:'S'}]],
 ['nonempty steps',f=>f.list.aplicacionExteriorPendiente.steps=[{key:'S'}]],
 ['null steps',f=>f.list.aplicacionExteriorPendiente.steps=null],
 ['invalid rows',f=>f.list.aplicacionExteriorPendiente.snapshot.rows={}],
 ['sale rows inside stock snapshot',f=>f.list.aplicacionExteriorPendiente.snapshot.rows=[{sourceListId:'L',code:'P'}]],
 ['wrong journal id',f=>f.list.aplicacionExteriorPendiente.id='foreign'],
 ['future application',f=>f.list.aplicacionExteriorPendiente.snapshot.exteriorAppliedAt=f.input.stamp+1],
 ['sale preparation without steps',f=>{f.list.origen='venta';f.list.ventaFbKey='S';}]
])test('ambiguous stock application remains review: '+name,async()=>{
 const f=await fixture();mutate(f);f.input.request.input.expectedHash=F.sourceDigest(f.list);const before=structuredClone(f.list);
 await a.rejects(()=>Input.plan(f.input),e=>e.statusCode===409);a.deepEqual(f.list,before);
});
test('generic journal validation still rejects missing steps without the genuine original record',async()=>{
 const f=await fixture();a.throws(()=>Shape.validate('exterior-application',f.list.aplicacionExteriorPendiente,{operationId:f.journalId}),{code:'SV_PURCHASE_LEGACY_JOURNAL_REVIEW'});
});
