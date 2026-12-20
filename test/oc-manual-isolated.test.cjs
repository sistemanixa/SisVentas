'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {run}=require('./helpers/oc-manual-isolated.cjs');
const F=require('../cotizador/sale-financial-dependencies-model');
const DB=require('./helpers/oc-integral-sqlite.cjs');
const {account}=require('./helpers/f8-linked-purchase.cjs');
const Graph=require('../cotizador/sale-delete-target-index');
const Op=require('../cotizador/operational-read-model');
const create=()=>({kind:'manual-order',operationId:'manual_demo_01',input:{number:'OC-8123',providerKey:'fixture',date:'2026-12-17',
 expectedHash:F.sourceDigest(null),items:[{productKey:'p0',quantity:2,unitCost:12.5}]}});
async function setup(t,role='admin'){
 const sessionId='demo-pagos123',initial=await require('./helpers/oc-preparation-seed.cjs')(t,100,sessionId);
 if(role!=='admin'){
  initial.sv_chat_roles.u.rol=role;
  initial.sv_permisos[role]={indiceVersion:2,indiceRevision:7,indiceModulos:{ordenes:true},acciones:{ordenes:{editar:true}}};
 }
 const actor={uid:'u',role,permissionRevision:initial.sv_permisos[role].indiceRevision,svAccessVersion:1,cutId:'fixture-cut',sessionId};
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'oc-manual-test-')),file=path.join(dir,'demo.sqlite'),db=DB.open(file,initial);
 t.after(()=>{db.close();fs.rmSync(dir,{recursive:true,force:true});});
 const call=(command,beforeCommit)=>run({file,current:()=>actor,command,beforeCommit});
 return {db,actor,call,initial};
}
function edit(orderKey,order){
 return {kind:'edit-order',operationId:'edit_demo_01',input:{orderKey,expectedHash:F.sourceDigest(order),providerKey:'fixture',date:'2026-12-17',
 items:[{productKey:'p0',quantity:3,unitCost:14,sourceIndex:0,sourceHash:F.sourceDigest(order.items[0])}]}};
}
test('admin creates, edits and sends a manual order with both indexes active',async t=>{
 const {db,call,initial}=await setup(t);
 const ack=await call(create()),key=ack.orderKey,p='sisventas/ordenes/'+key;
 a.deepEqual(await call(create()),ack);
 verify(db,initial,key);const first=db.point(p);
 a.equal(first.total,25);
 await call(edit(key,first));
 verify(db,initial,key);const edited=db.point(p);
 a.equal(edited.total,42);
 await call({kind:'order-status',operationId:'send_demo_01',input:{orderKey:key,status:'enviada',expectedHash:F.sourceDigest(edited)}});
 a.equal(db.point(p).estado,'enviada');
 verify(db,initial,key);a.equal(db.count(),3);
 account(db.load(),100);
});
function verify(db,initial,key){
 const tree=db.load(),s=tree.sisventas,p='sisventas/ordenes/'+key,order=s.ordenes[key],stock=s.inventario_operativo.p0;
 Graph.validateRecord(p,order,db.point(Graph.recordPath(p)));
 a.deepEqual(s.compras_resumen.ordenes[key],F.normalizeRtdb(Op.summary('ordenes',order)));
 a.deepEqual(s.compras_resumen.inventario_operativo.p0,F.normalizeRtdb(Op.summary('inventario_operativo',stock)));
 a.equal(stock.general,0);
 a.equal(stock.stockFlowRevision,0);
 a.equal(stock.enCompra,order.items[0].cantidadOrdenada);
 a.equal(stock.reservado,undefined);
 for(const k of ['ventas','pagos','ordenes_trabajo','comisiones'])a.deepEqual(s[k],initial.sisventas[k]);
 for(const k of ['sv_client_history','sv_sale_financial_dependencies','sv_sale_payment_history','sv_labor_indexes'])a.deepEqual(tree[k],initial[k]);
 account(tree,100);
}
test('administrativo can create under old editar grant, not edit or send',async t=>{
 const {db,call,initial}=await setup(t,'administrativo');
 const {orderKey}=await call(create()),before=db.load(),order=before.sisventas.ordenes[orderKey];
 verify(db,initial,orderKey);
 await a.rejects(call(edit(orderKey,order)),{statusCode:403});
 await a.rejects(call({kind:'order-status',operationId:'send_demo_02',input:{orderKey,status:'enviada',expectedHash:F.sourceDigest(order)}}),{statusCode:403});
 a.deepEqual(db.load(),before);a.equal(db.count(),1);
});
for(const role of ['tecnico','vendedor','tecnico_vendedor'])test(role+' cannot create with generic editar',async t=>{
 const {call,db}=await setup(t,role),before=db.load();
 await a.rejects(call(create()),{statusCode:403});
 a.deepEqual(db.load(),before);a.equal(db.count(),0);
});
test('second writer claims same number without updating graph during plan',async t=>{
 const {call,db}=await setup(t);
 let current;
 await a.rejects(call(create(),()=>{
  db.mutate('sisventas/ordenes/competing',{numero:'OC-8123'});
  current=db.load();
 }),{code:'OC_REVIEW'});
 a.deepEqual(db.load(),current);a.equal(db.count(),0);
});
for(const [name,p,v] of [
 ['role','sv_chat_roles/u/rol','tecnico'],
 ['reset','sv_access_resets/u/required',true],
 ['action','sv_permisos/admin/acciones/ordenes/crearManual',false],
 ['provider','sisventas/proveedores/fixture/activo',false],
 ['product','sisventas/productos/p0/codigo','CHANGED'],
 ['financial','sv_sale_financial_dependencies/v1/coverage/revision',8888],
 ['history','sv_client_history/v1/state/revision',8888],
 ['stock','sisventas/inventario_operativo/p0/general',3],
 ['mirror','sisventas/compras_resumen/inventario_operativo/p0/general',3],
 ['receipt','sv_purchase_receipts/manual_demo_01',{actorUid:'other'}]
])test('stop create after competing '+name,async t=>{
 const {call,db}=await setup(t);
 let current;
 await a.rejects(call(create(),()=>{
  db.mutate(p,v);current=db.load();
 }),{code:'OC_REVIEW'});
 a.deepEqual(db.load(),current);a.equal(db.count(),0);
});
test('no identity override, stale edit, incompatible replay or replay after revocation',async t=>{
 const {db,call}=await setup(t);
 await a.rejects(call({...create(),role:'admin'}),{code:'OC_REVIEW'});
 const {orderKey}=await call(create()),order=db.point('sisventas/ordenes/'+orderKey);
 const next=edit(orderKey,order);
 await call(next);
 const stale={...next,operationId:'edit_stale_01'};
 await a.rejects(call(stale),{statusCode:409});
 const altered=create();altered.input.items[0].quantity++;
 await a.rejects(call(altered),{code:'OC_REVIEW'});
 db.mutate('sv_permisos/admin/acciones/ordenes/crearManual',false);
 await a.rejects(call(create()),{statusCode:403});
 a.equal(db.count(),2);
});
for(const editing of [false,true])test('only one writer wins competing '+(editing?'edits':'creates'),async t=>{
 const {call,db,initial}=await setup(t);
 const key=editing?(await call(create())).orderKey:null;
 const losing=editing?edit(key,db.point('sisventas/ordenes/'+key)):create();
 const winning=structuredClone(losing);
 winning.operationId='rival_demo_01';
 winning.input.items[0].quantity=5;
 let ack,committed;
 await a.rejects(call(losing,async()=>{
  ack=await call(winning);
  committed=db.load();
 }),{code:'OC_REVIEW'});
 a.deepEqual(db.load(),committed);
 a.deepEqual(await call(winning),ack);
 a.equal(db.count(),editing?2:1);
 a.equal(db.point('sisventas/inventario_operativo/p0/enCompra'),5);
 verify(db,initial,ack.orderKey);
});
