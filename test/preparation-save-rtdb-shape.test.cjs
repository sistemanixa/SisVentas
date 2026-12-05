'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const Snapshot=require('../js/core/purchase-source-snapshot.v1'),Guarded=require('../js/core/guarded-writes'),F=require('../cotizador/sale-financial-dependencies-model');
const source=fs.readFileSync('js/modules/purchase-orders.js','utf8');
function persisted(v){if(v==null)return null;if(typeof v!=='object')return v;const pairs=Object.entries(v).map(([k,x])=>[k,persisted(x)]).filter(([,x])=>x!==null);if(!pairs.length)return null;return Array.isArray(v)?Object.assign([],Object.fromEntries(pairs)):Object.fromEntries(pairs);}
// Unit CAS/RTDB transport, deliberately not a DTO/Rules acceptance fixture.
function fixture({getDb,onDraft=async()=>{},applyCosts=async()=>assert.fail('Unexpected cost application')}={}){
 const standalone={estado:'preparacion',origen:'stock_paraguay'},db=()=>getDb?getDb():standalone,stats={draftWrites:0,listReads:0,commercialCalls:0};let beforeTransform=()=>{};
 const list={fbKey:'L',...structuredClone(db())},w={currentUserUid:'fixture_admin',fbDB:{},fbRef:(_,p)=>p,SVPurchaseSourceSnapshot:Snapshot,SVGuardedWrites:{equal:Guarded.equal}};
 w.SVOperationalWrites={async purchaseTransaction(path,transform){assert.equal(path,'sisventas/listas_materiales/L');beforeTransform();const before=structuredClone(db()),next=transform(structuredClone(before));if(next===undefined)return{committed:false};Object.keys(db()).forEach(k=>delete db()[k]);Object.assign(db(),persisted(next));stats.draftWrites++;await onDraft(before,structuredClone(db()));return{committed:true,value:structuredClone(db())};}};
 const context={window:w,PATH_LISTS:'sisventas/listas_materiales',materialListLocked:()=>false,structuredClone,
  detail:async(path,key)=>{assert.equal(path,'sisventas/listas_materiales');assert.equal(key,'L');stats.listReads++;return{fbKey:key,...structuredClone(db())};},
  commercialRun:async(kind,input,path)=>{assert.equal(kind,'apply-costs');assert.equal(path,'sisventas/listas_materiales/L');stats.commercialCalls++;return applyCosts(kind,input);}};
 vm.createContext(context);const start=source.indexOf('  async function savePreparationAndSaleCosts'),end=source.indexOf('\n  function watchMaterialProjection',start);assert(start>=0&&end>start);vm.runInContext(source.slice(start,end),context);
 return{get db(){return db();},w,stats,list,save:context.savePreparationAndSaleCosts,before:fn=>beforeTransform=fn};
}
// Noncanonical fields exercise equality only and never go through the issuer.
const snap=(qty=1,stamp=1)=>({version:6,rows:[],extras:[{code:'P-FICTICIO',qty,method:'exterior',agreed:24,providerKey:'F',options:{},note:null}],parameters:{usd:1540,enabled:false,fee:0,label:''},empty:{},updatedAt:stamp});
const canonical=(qty=1)=>({version:6,complete:true,rows:[],extras:[{code:'P-FICTICIO',qty,method:'exterior',agreed:24,providerKey:'F'}],parameters:{usd:1540}});
async function flowFixture(list){return require('./helpers/purchase-planned-flow.cjs')({listas_materiales:{L:list},proveedores:{F:{nombre:'Proveedor ficticio',activo:true}},inventario_operativo:{P:{general:7,reservado:0,enCompra:0}},ventas:{}});}
async function currentStockFixture(){
 const flow=await flowFixture({estado:'preparacion',origen:'stock_paraguay'}),Operational=require('../js/core/operational-read-model'),Graph=require('../cotizador/sale-delete-target-index'),put=require('./helpers/labor-ui-flow.cjs').apply;let sequence=0;
 const f=fixture({getDb:()=>flow.state.sisventas.listas_materiales.L,onDraft:async(before,after)=>{
  put(flow.state,Operational.plan('sisventas/listas_materiales/L',before,after,'fixture_draft_'+(++sequence)));
  put(flow.state,(await Graph.prepare(Object.fromEntries(Graph.roots.map(p=>[p,flow.get(p)])),{generation:'fixture-shape-graph'})).patch);
 },applyCosts:(kind,input)=>flow.commit(kind,input)});
 return{f,flow};
}
test('dos guardados del mismo usuario aceptan sólo la omisión de vacíos propia de RTDB',async()=>{
 const f=fixture(),first=snap();await f.save(f.list,first,{});assert.equal(f.db.simuladorParaguay.rows,undefined);const next=snap(2,2),before=JSON.stringify(next);await f.save(f.list,next,{});
 assert.equal(f.db.simuladorParaguay.extras[0].qty,2);assert.equal(f.stats.draftWrites,2);assert.equal(f.stats.listReads,2,'one actual list refresh after each successful draft');assert.equal(f.stats.commercialCalls,0);assert.equal(JSON.stringify(next),before);assert.equal(f.db.simuladorParaguay.parameters.enabled,false);assert.equal(f.db.simuladorParaguay.parameters.fee,0);assert.equal(f.db.simuladorParaguay.parameters.label,'');
});
test('guardar y aplicar stock usa Business/Materializer/Wire/proyección reales sin cambiar ventas ni stock',async()=>{
 const{f,flow}=await currentStockFixture(),stock=structuredClone(flow.get('sisventas/inventario_operativo')),sales=structuredClone(flow.get('sisventas/ventas'));
 for(const qty of [1,2]){const next={...canonical(qty),exteriorAppliedAt:(f.db.simuladorParaguay?.exteriorAppliedAt||100)+1};await f.save(f.list,next,{});assert.equal(f.db.simuladorParaguay.extras[0].qty,qty);assert(Number.isSafeInteger(f.db.simuladorParaguay.exteriorAppliedAt));}
 assert.equal(f.stats.draftWrites,2);assert.equal(f.stats.commercialCalls,2);assert.equal(flow.commits.length,2);assert.equal(f.stats.listReads,4,'draft refresh plus committed apply refresh for each save');assert.deepEqual(flow.get('sisventas/inventario_operativo'),stock);assert.deepEqual(flow.get('sisventas/ventas'),sales);
 for(const patch of flow.commits)assert(!Object.keys(patch).some(p=>p.startsWith('sisventas/ventas/')||p.startsWith('sisventas/inventario_operativo/')));
});
test('un cambio real de cantidad conserva el conflicto y no sobrescribe al otro editor',async()=>{const f=fixture();await f.save(f.list,snap(),{});f.db.simuladorParaguay.extras[0].qty=3;await assert.rejects(f.save(f.list,snap(2,2),{}),/Otro usuario/);assert.equal(f.db.simuladorParaguay.extras[0].qty,3);assert.equal(f.stats.draftWrites,1);assert.equal(f.stats.listReads,1);});
test('false, cero, texto vacío y orden de filas siguen siendo cambios reales',async()=>{for(const change of [s=>s.parameters.enabled=true,s=>s.parameters.fee=1,s=>s.parameters.label='x',s=>s.extras.unshift({...s.extras[0],code:'P-OTRO'})]){const f=fixture();await f.save(f.list,snap(),{});change(f.db.simuladorParaguay);const before=structuredClone(f.db);await assert.rejects(f.save(f.list,snap(2,2),{}),/Otro usuario/);assert.equal(f.stats.draftWrites,1);assert.deepEqual(f.db,before);}});
test('sesión cambiada y compra confirmada siguen impidiendo guardar',async()=>{for(const mode of ['session','confirmed']){const f=fixture();if(mode==='session')f.before(()=>f.w.currentUserUid='other');else f.db.compraConfirmacion={estado:'confirmada'};const before=structuredClone(f.db);await assert.rejects(f.save(f.list,snap(),{}),/La compra cambió/);assert.equal(f.stats.draftWrites,0);assert.equal(f.stats.listReads,0);assert.deepEqual(f.db,before);}});
test('stock histórico con arrays vacíos omitidos exige recuperar explícitamente el mismo diario antes de guardar',async()=>{
 const stamp=1796459999800,id='L-'+stamp,snapshot={...canonical(),exteriorAppliedAt:stamp},journal=persisted({id,before:null,snapshot,changes:{simuladorParaguay:snapshot},steps:[]});
 const flow=await flowFixture({estado:'preparacion',origen:'stock_paraguay',aplicacionExteriorPendiente:journal}),f=fixture({getDb:()=>flow.state.sisventas.listas_materiales.L}),stock=structuredClone(flow.get('sisventas/inventario_operativo')),sales=structuredClone(flow.get('sisventas/ventas'));
 assert.equal(journal.steps,undefined);assert.equal(journal.snapshot.rows,undefined);await assert.rejects(f.save(f.list,canonical(2),{}),/La compra cambió/);assert.equal(f.stats.draftWrites,0);assert.deepEqual(flow.get('sisventas/listas_materiales/L/aplicacionExteriorPendiente'),journal);
 const input={target:'list',key:'L',expectedHash:F.sourceDigest(flow.get('sisventas/listas_materiales/L'))},options={operationId:'fixture_explicit_recover_stock'};await flow.commit('recover-journal',input,options);const recovered=flow.get('sisventas/listas_materiales/L');assert.equal(recovered.aplicacionExteriorPendiente,undefined);assert.equal(recovered.aplicacionExteriorId,id);assert.equal(recovered.simuladorParaguay.exteriorAppliedAt,stamp);assert.equal(recovered.simuladorParaguay.extras[0].qty,1);assert.deepEqual(recovered.recuperacionesCompra[id].journal,journal);
 const after=structuredClone(flow.state),count=flow.commits.length;await flow.commit('recover-journal',input,options);assert.equal(flow.commits.length,count);assert.deepEqual(flow.state,after);assert.deepEqual(flow.get('sisventas/inventario_operativo'),stock);assert.deepEqual(flow.get('sisventas/ventas'),sales);
 for(const patch of flow.commits)assert(!Object.keys(patch).some(p=>p.startsWith('sisventas/ventas/')||p.startsWith('sisventas/inventario_operativo/')));
});
test('una operación pendiente de una venta sin pasos no se da por aplicada',async()=>{
 const stamp=1796459999800,snapshot={...canonical(),exteriorAppliedAt:stamp},flow=await flowFixture({origen:'venta',estado:'preparacion',ventaFbKey:'S',aplicacionExteriorPendiente:persisted({id:'L-'+stamp,snapshot,changes:{simuladorParaguay:snapshot},before:null,steps:[]})}),before=structuredClone(flow.state);
 await assert.rejects(flow.commit('recover-journal',{target:'list',key:'L'}),error=>error.statusCode===409);assert.equal(flow.commits.length,0);assert.deepEqual(flow.state,before);assert.equal(flow.get('sisventas/listas_materiales/L/aplicacionExteriorPendiente/id'),'L-'+stamp);
});
