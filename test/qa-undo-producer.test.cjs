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
async function lab(general){
 const actor={uid:'actor',role:'admin',name:'QA',permissionRevision:1,accessVersion:null};
 const db={sisventas:{ventas:{v:{id:"V-1",total:60,costoTotal:30}},pagos:{pay:{ventaFbKey:'v',monto:12}}}};
 set(db,'sv_chat_roles/actor',{rol:'admin',activo:true});
 set(db,'sv_permisos/admin',{indiceVersion:2,indiceRevision:1,indiceModulos:{ordentrabajo:true},acciones:{ot:{entregarMateriales:true,rendirMateriales:true}}});
 set(db,'sisventas/config/stockFlow',{schema:1,cutId:'trial',ready:true});
 set(db,'sisventas/productos/p',{service:false,unidad:'Unidad'});
 const original={id:'OT-1',estado:'en_curso',ventaFbKey:'v',stockFlowRevision:1,tecnico:'T',materiales:[{productoKey:'p',vendida:3,entregada:0,instalada:0,punit:20,costoUnitarioCompra:10}]};
 set(db,path,original);set(db,'sisventas/listados_resumen/ordenes_trabajo/ot',Lists.summary('ordenes_trabajo',original));
 if(general!==null){
  const stock={general,enCompra:2,_svReadRevision:1,_svReadOperation:'purchase',stockFlowRevision:1};
  set(db,sku,stock);set(db,mirror,Op.summary('inventario_operativo',stock));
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
for(const [initial,qty] of [[5,1],[null,1],[0,1],[2,3]])test('ida y vuelta real '+initial+' entrega '+qty,async t=>{
 const f=await lab(initial),before=structuredClone(f.db),general=initial??0;
 let sent;
 try{sent=await f.save('send',{entregas:[{index:0,qty}]});}
 catch(e){a.deepEqual(f.db,before);a.deepEqual(f.writes,[]);t.diagnostic(JSON.stringify({initial,qty,error:e.code,writes:0,unchanged:true}));throw e;}
 a.equal(sent.confirmed,true);
 const receipt=sent.ot.remitosEntrega.send,net=Math.min(general,qty),adj=qty-net;
 a.equal(receipt.items[0].cantidad,qty);
 for(const p of [sku,mirror])a.equal(get(f.db,p).general,general-net);
 if(adj){
  a.equal(sent.ot.stockTransition.groups[0].stock.regularized,adj);
  a.deepEqual(receipt.ajustesStock,[{productoKey:'p',disponible:general,regularizado:adj,entregado:qty,saldo:0,sinRegistro:initial===null}]);
 }
 const result=await f.save('undo',{undoDelivery:'send'}),audit=result.ot.audit.at(-1);
 a.equal(result.confirmed,true);a.deepEqual(audit.remito,receipt);
 a.deepEqual([audit.reintegro,audit.ajusteAnulado],[net,adj]);
 a.equal(result.ot.materiales[0].entregada,0);a.equal(result.ot.materiales[0].costoUnitarioCompra,10);
 for(const p of [sku,mirror])a.equal(get(f.db,p).general,general);
 for(const k of ['ventas','pagos'])a.deepEqual(f.db.sisventas[k],before.sisventas[k]);
 const done=structuredClone(f.db);
 await a.rejects(f.save('again',{undoDelivery:'send'}));a.deepEqual(f.db,done);a.deepEqual(f.writes,['send','undo']);
});
for(const race of [true,false])test(race?'cambio concurrente en decisión RAM':'puntero desplazado antes de deshacer',async()=>{
 const f=await lab(5);await f.save('send',{entregas:[{index:0,qty:3}]});
 let expected;
 const change=()=>{
  const next={...get(f.db,sku),general:4,stockFlowRevision:3,_svReadRevision:3,_svReadOperation:'otra',stockTransition:{operationId:'otra',otKey:'otra',group:0}};
  set(f.db,sku,next);set(f.db,mirror,Op.summary('inventario_operativo',next));expected=structuredClone(f.db);
 };
 if(race)f.interleave=change;else change();
 await a.rejects(f.save('undo',{undoDelivery:'send'}));
 a.ok(expected);a.deepEqual(f.db,expected);a.deepEqual(f.writes,['send']);
});
