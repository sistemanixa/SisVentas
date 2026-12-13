'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const vm=require('node:vm');
const Rules=require('../scripts/lib/v4-stock-revision-rules.cjs');
const Count=require('../js/core/inventory-count-model.v1');
const Project=require('../js/core/operational-read-model');
const Writer=require('../js/core/operational-writes');
const Adapter=require('../js/core/stock-clean-ot-adapter.v1');
const Lists=require('../js/core/record-list-model');
const stock='sisventas/inventario_operativo/P', mirror='sisventas/compras_resumen/inventario_operativo/P';
const ot='sisventas/ordenes_trabajo/T';
const get=(db,path)=>path.split('/').reduce((o,k)=>o?.[k],db)??null;
function apply(db,patch){
 const copy=structuredClone(db);
 for(const [path,value] of Object.entries(patch)){
   const keys=path.split('/'),last=keys.pop();
   const target=keys.reduce((o,k)=>o[k]??={},copy);
   target[last]=structuredClone(value);
 }
 return copy;
}
// Synthetic closed envelope for composition only. No grants or business rules are simulated.
function envelope(){
 const node={'.read':false,'.write':false,'.validate':'newData.hasChildren()'};
 return {rules:{'.write':false,sisventas:{inventario_operativo:{$record:structuredClone(node)},
   compras_resumen:{inventario_operativo:{$record:structuredClone(node)}}}}};
}
function snap(db,path){
 const v=get(db,path);
 return {val:()=>v,isNumber:()=>Number.isFinite(v),isString:()=>typeof v==='string',exists:()=>v!==null,
  child:key=>snap(db,path+'/'+key),parent:()=>snap(db,path.slice(0,path.lastIndexOf('/')))};
}
// Evaluate just the fixed local arithmetic predicates, never an input rule file.
const guards=[0,1].map(i=>new vm.Script(Rules.predicate(i)));
function accepts(before,after){
 return [stock,mirror].every((path,i)=>guards[i].runInNewContext({
   data:snap(before,path),newData:snap(after,path),$record:'P'
 })===true);
}
function fixture(initial=true){
 const row={general:8,stockFlowRevision:3,_svReadRevision:7,_svReadOperation:'initial',
  enCompra:5,costoReferenciaStock:8.25};
 const order={id:'OT-1',tecnico:'Técnico',_svListRevision:1,_svListOperation:'initial',stockFlowRevision:2,
  materiales:{0:{productoKey:'P',vendida:4,entregada:0,instalada:0,devueltaPendiente:0}}};
 let db=apply({},{
  'sisventas/config/stockFlow':{schema:1,ready:true,cutId:'cut'},
  'sisventas/productos/P':{unidad:'Unidad',service:false},
  [ot]:order,'sisventas/listados_resumen/ordenes_trabajo/T':Lists.summary('ordenes_trabajo',order),
  ...(initial?{[stock]:row,[mirror]:Project.summary('inventario_operativo',row)}:{})
 });
 let sequence=0;
 const batches=[];
 const id=()=> 'ficticia_'+(++sequence);
 const actor={uid:'demo',name:'Prueba',role:'admin',permissionRevision:2,accessVersion:null};
 const update=async patch=>{
  const next=apply(db,patch);
  if(Object.keys(patch).some(p=>p===stock||p.startsWith(stock+'/')||p===mirror||p.startsWith(mirror+'/')))
    assert.equal(accepts(db,next),true);
  batches.push({before:db,patch,next});db=next;
 };
 const host={fbAuth:{currentUser:{uid:actor.uid}},currentUserUid:actor.uid,currentRole:actor.role,crypto:{randomUUID:id},fbDB:{}};
 const service=Writer.create(host,Project);
 service.install({sdk:{ref:(_,path)=>path,get:async p=>({val:()=>structuredClone(get(db,p))}),update:(_,patch)=>update(patch)}});
 const adapter=Adapter.create({capture:()=>actor,current:a=>a===actor,now:()=>1000,operationId:id,
  isService:(_,p)=>p.service,readFresh:async p=>structuredClone(get(db,p)),update});
 return {batches,row:()=>get(db,stock),summary:()=>get(db,mirror),
  count:cmd=>service.transaction(stock,value=>Count.plan(value,cmd)),
  move:async(kind,quantity)=>adapter.save(await adapter.prepare({otKey:'T',kind,expectedRevision:get(db,ot).stockFlowRevision}),
   [{rowKey:'0',productKey:'P',quantity}])};
}
const cmd={id:'conteo1',uid:'demo',count:10,reason:'Conteo físico',ts:200,expectedRevision:3,expectedGeneral:8};
test('composición reproducible, solo dos validaciones adicionales',t=>{
 const base=envelope(),copy=structuredClone(base);
 const {candidate,report}=Rules.compose(base);
 assert.deepEqual(base,copy);
 assert.deepEqual(Rules.compose(base).candidate,candidate);
 assert.equal(report.delta,report.additions.reduce((n,x)=>n+x.addedBytes,0));
 assert.equal(candidate.rules.sisventas.inventario_operativo.$record['.write'],false);
 assert.throws(()=>Rules.compose(candidate),/incorporada/);
 assert.throws(()=>Rules.compose({rules:{}}),/Falta/);
 t.diagnostic(JSON.stringify(report));
});
test('recuento, entrega, pendiente y devolución por adaptadores reales',async()=>{
 const f=fixture();
 await f.count(cmd);
 assert.equal(f.row().general,10);
 await f.move('delivery',3);
 assert.equal(f.row().general,7);
 await f.move('returnPending',2);
 assert.equal(f.row().stockFlowRevision,5);
 await f.move('returnReceived',2);
 assert.equal(f.row().general,9);
 assert.equal(f.row().stockFlowRevision,6);
 assert.equal(f.row()._svReadRevision,10);
 assert.equal(f.row().costoReferenciaStock,8.25);
 assert.equal(f.row().enCompra,5);
 assert.deepEqual(f.summary(),Project.summary('inventario_operativo',f.row()));
 await f.count(cmd);
 assert.equal(f.batches.length,4);
 assert.equal(f.row().general,9);
});
test('una OT deja obsoleto el conteo previo incluso al recuperar el saldo',async()=>{
 const f=fixture();
 await f.move('delivery',2);
 await f.move('returnPending',2);
 await f.move('returnReceived',2);
 assert.equal(f.row().general,8);
 await assert.rejects(f.count(cmd),/stock cambió/);
 assert.equal(f.batches.length,3);
 await f.count({...cmd,expectedRevision:5});
 assert.equal(f.row().stockFlowRevision,6);
});
test('alta por conteo sin inventario anterior y primera entrega',async()=>{
 const f=fixture(false);
 await f.count({...cmd,expectedGeneral:0,expectedRevision:null});
 assert.equal(f.row().stockFlowRevision,1);
 await f.move('delivery',2);
 assert.equal(f.row().general,8);
 assert.equal(f.summary().stockFlowRevision,2);
});
test('dos lotes sobre la misma revisión solo admiten el primero, en ambos órdenes',async()=>{
 const a=fixture(),b=fixture();
 await a.count(cmd);await b.move('delivery',2);
 for(const [first,second] of [[a,b],[b,a]]){
   const db=first.batches[0].next;
   assert.equal(accepts(db,apply(db,second.batches[0].patch)),false);
 }
});
test('la proyección exige ambas revisiones y el mismo saldo e identificador',async()=>{
 const f=fixture();await f.count(cmd);
 const {before,next}=f.batches[0];
 for(const path of [stock,mirror])for(const field of ['general','stockFlowRevision','_svReadRevision','_svReadOperation']){
  const altered=apply(next,{[path+'/'+field]:get(before,path+'/'+field)});
  assert.equal(accepts(before,altered),false);
 }
});
test('cambio informativo de enCompra solo avanza la revisión operativa',()=>{
 const f=fixture(),before=apply({},{[stock]:f.row(),[mirror]:f.summary()});
 const delta=Project.plan(stock,f.row(),{...f.row(),enCompra:9},'pedido_02');
 assert.equal(accepts(before,apply(before,delta)),true);
});
test('los validadores de ambas ramas conservan el prefijo original exacto',()=>{
 const base=envelope();
 base.rules.sisventas.inventario_operativo.$record['.validate']="data.exists() || newData.hasChildren()";
 const {candidate}=Rules.compose(base);
 for(const key of [stock,mirror]){
   const path=key.replace(/P$/,'$record');
   const old=get(base.rules,path),next=get(candidate.rules,path);
   assert.ok(next['.validate'].startsWith('('+old['.validate']+')&&('));
   assert.equal(next['.write'],old['.write']);
   assert.equal(next['.read'],old['.read']);
 }
});
test('límite local de composición medido sobre JSON UTF-8',()=>{
 const input=envelope();
 input.rules.padding={'.validate':'true'+' '.repeat(10485760)};
 assert.throws(()=>Rules.compose(input),error=>error.report.remaining<0);
});
test('composición con comodines compactados diferentes en origen y resumen',()=>{
 const base=envelope();
 const parents=[base.rules.sisventas,base.rules.sisventas.compras_resumen];
 const names=['$a','$b'];
 parents.forEach((p,i)=>{
   const old=p.inventario_operativo.$record;
   p.inventario_operativo={[names[i]]:old};
 });
 const {candidate,report}=Rules.compose(base);
 const f=fixture();
 const before=apply({},{[stock]:f.row(),[mirror]:f.summary()});
 const next=apply(before,Project.plan(stock,f.row(),Count.plan(f.row(),cmd),'count_test'));
 for(const [i,path] of [stock,mirror].entries()){
   const record=report.additions[i].path;
   const expression=get(candidate.rules,record)['.validate'];
   assert.equal(expression,'(newData.hasChildren())&&('+Rules.predicate(i,names[i])+')');
   const run=after=>new vm.Script(Rules.predicate(i,names[i])).runInNewContext({
     data:snap(before,path),newData:snap(after,path),[names[i]]:'P'
   });
   assert.equal(run(next),true);
   assert.equal(run(apply(next,{[path+'/stockFlowRevision']:3})),false);
 }
});
test('rechaza ramas con más de un comodín de registro',()=>{
 const base=envelope();
 base.rules.sisventas.inventario_operativo.$a={'.validate':'false'};
 assert.throws(()=>Rules.compose(base),/ambiguo/);
});
