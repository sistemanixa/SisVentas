'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const Adapter=require('../js/core/stock-clean-ot-adapter.v1');
const Session=require('../js/core/stock-clean-ot-session.v1');
const Joint=require('../js/core/v4/ot-joint-session');
const Service=require('../cotizador/ot-joint-commit-v4');
const Lists=require('../cotizador/record-list-model'),Op=require('../cotizador/operational-read-model');
const Graph=require('../cotizador/sale-delete-target-index');
const {get,set}=require('./helpers/purchase-order-receipt-persistence.fixture.cjs');
const path='sisventas/ordenes_trabajo/ot',sku='sisventas/inventario_operativo/p',mirror='sisventas/compras_resumen/inventario_operativo/p';
async function lab(){
 const actor={uid:'actor',role:'admin',name:'QA',permissionRevision:1,accessVersion:null};
 const db={sisventas:{ventas:{v:{id:"V-1",total:21,costoTotal:10.5}},pagos:{pay:{ventaFbKey:'v',monto:12}}}};
 set(db,'sv_chat_roles/actor',{rol:'admin',activo:true});
 set(db,'sv_permisos/admin',{indiceVersion:2,indiceRevision:1,indiceModulos:{ordentrabajo:true},acciones:{ot:{entregarMateriales:true,rendirMateriales:true}}});
 set(db,'sisventas/config/stockFlow',{schema:1,cutId:'trial',ready:true});
 const materiales=cases.map(([productoKey,,vendida,,costoUnitarioCompra])=>({productoKey,vendida,unidad:'Metro',entregada:0,instalada:0,costoUnitarioCompra,punit:20}));
 const original={id:'OT-1',estado:'en_curso',ventaFbKey:'v',stockFlowRevision:1,tecnico:'T',materiales};
 set(db,path,original);set(db,list,Lists.summary('ordenes_trabajo',original));
 for(const [k,general] of cases){
  set(db,'sisventas/productos/'+k,{service:false,unidad:'Metro'});
  const stock={general,enCompra:2,_svReadRevision:1,_svReadOperation:'purchase',stockFlowRevision:1};
  set(db,key(sku,k),stock);set(db,key(mirror,k),Op.summary('inventario_operativo',stock));
 }
 const graph=await Graph.prepare(Object.fromEntries(Graph.roots.map(p=>[p,get(db,p)])),{generation:'trial-undo-1294'});
 for(const [p,v] of Object.entries(graph.patch))set(db,p,v);
 const storage=new Map(),writes=[],now=()=>500,isService=(_,p)=>p.service,readFresh=async p=>get(db,p);
 const f={db,writes,storage,interleave(){}};
 const joint=Joint.create(Service.create({Adapter,now,isService,readFresh,authenticatedActor:async()=>actor,
  authorize:async({original})=>({allowed:original.id==='OT-1',closed:false}),
  atomicCommit:async({preconditions,patch,operationId})=>{
   f.interleave();
   for(const [p,v] of Object.entries(preconditions))if(!require('node:util').isDeepStrictEqual(get(db,p),v))
    throw Object.assign(Error('conflict'),{code:'SV_OT_JOINT_CONFLICT'});
   for(const [p,v] of Object.entries(patch))set(db,p,v);
   writes.push(operationId);return {committed:true,operationId};
  }}));
 f.save=(id,draft)=>Session.create({databaseURL:'https://qa.invalid',sessionStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
  now,joint,capture:()=>actor,current:x=>x===actor,readFresh,readConfirmed:()=>readFresh(path),operationId:()=>id,isService,update:a.fail
 }).save({...get(db,path),fbKey:'ot'},draft,{kind:'delivery'});
 return f;
}
const cases=[['p',0.2,0.3,0.1,5],['q',0.6,0.75,0.15,12]];
const key=(base,k)=>base.slice(0,-1)+k,list='sisventas/listados_resumen/ordenes_trabajo/ot';
function check(f,ot,rev){
 a.deepEqual(get(f.db,list),Lists.summary('ordenes_trabajo',ot));
 for(const [i,[k,start,qty,,cost]] of cases.entries()){
  const stock=get(f.db,key(sku,k)),row=ot.materiales[i];
  a.deepEqual([stock.general,stock.enCompra,stock.stockFlowRevision],[rev===2?0:start,2,rev]);
  a.deepEqual(get(f.db,key(mirror,k)),Op.summary('inventario_operativo',stock));
  a.deepEqual([row.productoKey,row.vendida,row.entregada,row.costoUnitarioCompra,row.punit],[k,qty,rev===2?qty:0,cost,20]);
 }
}
async function deliver(f){
 const sent=await f.save('send',{entregas:[{index:1,qty:0.75},{index:0,qty:0.3}]});
 a.equal(sent.confirmed,true);check(f,sent.ot,2);
 const receipt=sent.ot.remitosEntrega.send;
 a.equal(receipt.items.length,2);a.equal(receipt.ajustesStock.length,2);
 for(const [productoKey,disponible,entregado,regularizado] of cases){
  const g=sent.ot.stockTransition.groups.find(x=>x.productKey===productoKey);
  a.equal(g.stock.regularized/g.denominator,regularizado);
  a.deepEqual(receipt.ajustesStock.find(x=>x.productoKey===productoKey),{productoKey,disponible,regularizado,entregado,saldo:0,sinRegistro:false});
 }
 return structuredClone(receipt);
}
test('Dos SKU decimales con ajuste simultáneo y reversión única por ID',async()=>{
 const f=await lab(),before=structuredClone(f.db),receipt=await deliver(f),middle=structuredClone(f.db);
 await a.rejects(f.save('bad',{undoDelivery:'other'}));a.deepEqual(f.db,middle);
 const back=await f.save('undo',{undoDelivery:'send'});
 a.equal(back.confirmed,true);check(f,back.ot,3);
 const audit=back.ot.audit.at(-1);
 a.deepEqual(audit.remito,receipt);a.equal(audit.movimientos.length,2);
 a.ok(!back.ot.remitosEntrega?.send);
 for(const [k,start,,adjustment] of cases){
  const m=audit.movimientos.find(x=>x.productKey===k);
  a.deepEqual([m.operationId,m.transfer,m.adjustment,m.general],['undo',start,adjustment,start]);
 }
 for(const k of ['ventas','pagos'])a.deepEqual(f.db.sisventas[k],before.sisventas[k]);
 const done=structuredClone(f.db);
 await a.rejects(f.save('again',{undoDelivery:'send'}));a.deepEqual(f.db,done);a.deepEqual(f.writes,['send','undo']);
});
test('Cambio concurrente en q rechaza el conjunto sin restituir p',async()=>{
 const f=await lab();await deliver(f);let expected;
 f.interleave=()=>{
  const next={...get(f.db,key(sku,'q')),general:0.5,stockFlowRevision:3,_svReadRevision:3,_svReadOperation:'otro'};
  set(f.db,key(sku,'q'),next);set(f.db,key(mirror,'q'),Op.summary('inventario_operativo',next));
  expected=structuredClone(f.db);
 };
 await a.rejects(f.save('undo',{undoDelivery:'send'}));a.ok(expected);a.deepEqual(f.db,expected);a.deepEqual(f.writes,['send']);
});
