'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {createCoordinatedBackend}=require('./helpers/coordinated-backend.cjs');
const {apply}=require('./helpers/labor-ui-flow.cjs');
const Graph=require('../cotizador/sale-delete-target-index');
const {digest}=require('../cotizador/labor-guard');
const {createSaleDeleteCommand}=require('../cotizador/sale-delete-command');
const draftPath='sv_purchase_exterior_drafts/group',root='sisventas/listas_materiales/';
async function fixture(){
 const sources=Array.from({length:5},(_,i)=>({ventaFbKey:'v'+i,listId:'l'+i,ventaId:'V-'+i,revenue:10+i,baseline:2+i}));
 const ventas={},listas_materiales={},items=[];
 for(const [i,src]of sources.entries()){
  ventas[src.ventaFbKey]={id:src.ventaId,clienteFbKey:'c',total:src.revenue,fecha:'2026-11-01',responsableUid:'u',compraEstado:'preparacion',listaMaterialesId:src.listId};
  const child=Array.from({length:[12,6,11,4,8][i]},(_,linea)=>({linea,productoKey:'p'+linea,cantidadComprar:1}));
  listas_materiales[src.listId]={origen:'venta',estado:'preparacion',ventaFbKey:src.ventaFbKey,compraConjuntaId:'group',items:child};
  items.push(...child.map(row=>({...row,linea:src.listId+':'+row.linea,sourceListId:src.listId})));
 }
 const group={_svReadRevision:1,origen:'conjunta',estado:'preparacion',items,sources,gatherSources:sources.map(s=>({kind:'sale',key:s.ventaFbKey,sourceHash:digest(s)})),simuladorParaguay:{complete:false,version:6,parameters:{baseline:20,revenue:60}}};
 listas_materiales.group=group;
 const draft={schema:1,status:'draft',flow:'exterior-direct',revision:28,sourceReadRevision:1,simulator:{version:6,parameters:{usd:1000,baseline:20,revenue:60},rows:items.map(r=>({key:r.linea,sourceListId:r.sourceListId,sourceLine:r.linea,agreed:1.25})),extras:Array.from({length:17},(_,i)=>({key:'extra'+i,qty:2,agreed:7.15})),result:{orderTotal:999},complete:true}};
 const backend=await createCoordinatedBackend({ventas,listas_materiales},{saleDeleteRelations:true});
 apply(backend.state,{[draftPath]:draft,sv_operational_read_config:{schema:1,ready:true},'sv_permisos/admin':{indiceVersion:2,indiceModulos:{venta:true,ordenes:true,balancecompra:true,detalle:true},acciones:{ventas:{eliminar:true}}}});
 const {get,store,guard}=backend;
 require('./helpers/sale-delete-financial-evidence.cjs').install(backend);store.saleDeleteFenceReady=true;store.saleDeleteActivityFenceReady=true;
 apply(backend.state,(await Graph.prepare(Object.fromEntries(Graph.roots.map(p=>[p,get(p)||{}])),{generation:'fixture-graph'})).patch);
 const originalQuery=store.query;
 store.query=async(path,field,value)=>{
  if(path!=='sisventas/ordenes')return originalQuery(path,field,value);
  assert.equal(field,'listaMaterialesId');
  return Object.fromEntries(Object.entries(get(path)||{}).filter(([,row])=>row[field]===value));
 };
 const cmd=createSaleDeleteCommand({enabled:true,store,guard,verifyActor:async()=>{}});
 return {...backend,execute:()=>cmd.execute({uid:'u',claims:{uid:'u'}},{id:'remove-sale-preparation-test',ventaKey:'v0',expectedHash:digest(ventas.v0)})};
}
test('sale deletion retires only its own list and revises group, draft and summary in one commit',async()=>{
 const f=await fixture(),prior=structuredClone(f.get(draftPath)),sibling=structuredClone(f.get(root+'l3'));
 await f.execute();
 assert.equal(f.commits.length,1);
 assert.equal(f.get('sisventas/ventas/v0'),null);assert.equal(f.get(root+'l0'),null);
 assert.deepEqual(f.get(root+'l3'),sibling);
 const group=f.get(root+'group'),d=f.get(draftPath);
 assert.equal(group.items.length,29);assert.equal(group.sources.length,4);assert.equal(group.gatherSources.length,4);
 assert.deepEqual(d,prior);
 const view=require('../cotizador/purchase-gather-draft-view').view({list:group,draft:d});
 assert.equal(view.hasAdditions,true);assert.equal(view.expectedSourceRevision,2);
 assert.deepEqual(view.simulator.rows,prior.simulator.rows.slice(12));assert.deepEqual(view.simulator.extras,prior.simulator.extras);
 assert.deepEqual(view.simulator.parameters,{usd:1000,baseline:18,revenue:50});assert.equal(view.simulator.result,undefined);assert.equal(view.simulator.complete,false);
 assert.equal(f.get('sisventas/compras_resumen/listas_materiales/group/_svReadRevision'),2);
 assert.equal(f.get('sisventas/inventario_operativo'),null);
});
for(const [label,path,value] of [['confirmed',root+'group/estado','confirmada'],['draft changed',draftPath+'/sourceReadRevision',0],['orphan row',draftPath+'/simulator/rows/0/sourceListId','other'],['denied','sv_permisos/admin/indiceModulos/balancecompra',false],['orders',root+'l0/ordenesIds',['oc']]]){
 test('no partial delete on '+label,async()=>{const f=await fixture();apply(f.state,{[path]:value});await assert.rejects(f.execute(),{code:'SV_SALE_DELETE_PREPARATION'});assert.equal(f.commits.length,0);assert.ok(f.get('sisventas/ventas/v0'));});
}
test('budget price provenance is not custody and genuine activity still blocks deletion',()=>{
 const check=require('../cotizador/sale-delete-activity').assertNoPhysicalOT;
 const row={cod:'sku',desc:'Pieza',productoFbKey:'sku',vendida:2,qty:2,custodiaActiva:false,custodiaClasificada:false,entregada:0,instalada:0,devueltaPendiente:0,devuelta:0,enTecnico:0,danada:0,faltante:0,cotizacionUsada:900,costoStockReferencia:{cantidad:2,costoUnitario:7.12,orden:'old'}};
 check({materiales:[row]});
 for(const delta of [{entregada:1},{instalada:1},{custodiaActiva:true},{productoKey:'different'},{costoStockReferencia:{costoUnitario:1,stockRegistro:'touch'}}])assert.throws(()=>check({materiales:[{...row,...delta}]}));
});

test('order linked only by the preparation prevents deletion',async()=>{
 const f=await fixture();
 apply(f.state,{'sisventas/ordenes/oc':{listaMaterialesId:'group'}});
 await assert.rejects(f.execute(),{code:'SV_SALE_DELETE_PREPARATION'});
 assert.equal(f.commits.length,0);assert.ok(f.get(root+'l0'));
});
test('concurrent draft edit is retained without removing the sale or its list',async()=>{
 const f=await fixture(),read=f.store.read;
 let n=0;
 f.store.read=async path=>{
  if(path===draftPath&&++n===2)apply(f.state,{[draftPath+'/revision']:29,[draftPath+'/simulator/extras/0/qty']:7});
  return read(path);
 };
 await assert.rejects(f.execute(),/cambiaron/);
 assert.equal(f.commits.length,0);assert.ok(f.get('sisventas/ventas/v0'));
 assert.equal(f.get(root+'group').items.length,41);assert.equal(f.get(draftPath).simulator.extras[0].qty,7);
});
test('grouped exterior keeps actual purchase as stock, including a missing reciprocal link',async()=>{
 const f=await fixture(),salePath='sisventas/ventas/v0',group=f.get(root+'group');
 const draft=structuredClone(f.get(draftPath));
 draft.simulator.chosen='onsite';draft.simulator.previewChoice='onsite';
 const rows=draft.simulator.rows.filter(r=>r.sourceListId==='l0');
 for(const r of rows)Object.assign(r,{qty:0,include:false,method:'exterior',purchaseExcluded:true});
 const chosen=rows[5];delete chosen.purchaseExcluded;
 Object.assign(chosen,{productKey:'p5',code:'P-TEST',qty:30,usd:2,agreed:2,include:true,provider:'original',reference:{amount:3,currency:'USD'},unitCostARS:2500});
 group.gatherAdditions=[{revision:1,operationId:'previous',baseDraftRevision:27,simulator:{}}];
 apply(f.state,{[draftPath]:draft,[root+'group']:group});
 apply(f.state,(await Graph.prepare(Object.fromEntries(Graph.roots.map(p=>[p,f.get(p)||{}])),{generation:'fixture-graph'})).patch);
 const sale=structuredClone(f.get(salePath));delete sale.listaMaterialesId;delete sale.compraEstado;
 apply(f.state,{[salePath]:sale});
 apply(f.state,{sv_client_history:null,sv_client_history_config:null,sv_sale_financial_dependencies:null});
 f.guard=require('../cotizador/labor-guard').createLaborGuard({store:f.store,operationalSummaries:true,commercialPages:true,clientAccounts:true,saleDeleteRelations:true,saleDeleteActivity:true});
 f.store.exists=async p=>f.get(p)!=null;
 f.store.saleDeleteTargetedEvidence=require('../cotizador/sale-delete-targeted-evidence').create({store:f.store});
 const cmd=createSaleDeleteCommand({enabled:true,store:f.store,guard:f.guard,verifyActor:async()=>{}});
 await cmd.execute({uid:'u',claims:{uid:'u'}},{id:'sale-stock-transfer-01',ventaKey:'v0',expectedHash:digest(sale)});
 assert.equal(f.commits.length,1);assert.equal(f.get(salePath),null);
 const next=f.get(root+'group'),view=require('../cotizador/purchase-gather-draft-view').view({list:next,draft:f.get(draftPath)});
 assert.equal(view.simulator.chosen,'onsite');assert.equal(view.simulator.previewChoice,'onsite');
 const extras=view.simulator.extras;
 assert.deepEqual(extras.slice(0,-1),draft.simulator.extras);
 assert.deepEqual(extras.at(-1),{key:chosen.key,productKey:'p5',code:'P-TEST',qty:30,usd:2,agreed:2,include:true,provider:'original',reference:chosen.reference,unitCostARS:2500,method:'exterior',destination:'stock'});
 assert.deepEqual(view.simulator.rows,draft.simulator.rows.slice(12));
 assert.equal(next.sources.length,4);assert.equal(f.get(root+'l0'),null);
});
