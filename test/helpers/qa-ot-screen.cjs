'use strict';
const a=require('node:assert/strict');
const Adapter=require('../../js/core/stock-clean-ot-adapter.v1');
const Session=require('../../js/core/stock-clean-ot-session.v1');
const Joint=require('../../js/core/v4/ot-joint-session');
const Service=require('../../cotizador/ot-joint-commit-v4');
const Lists=require('../../cotizador/record-list-model'),Op=require('../../cotizador/operational-read-model');
const Graph=require('../../cotizador/sale-delete-target-index');
const {get,set}=require('./purchase-order-receipt-persistence.fixture.cjs');
const path='sisventas/ordenes_trabajo/ot',sku='sisventas/inventario_operativo/p',mirror='sisventas/compras_resumen/inventario_operativo/p';
async function lab(general,configure,now=Date.now){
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
 configure?.(db);
 const graph=await Graph.prepare(Object.fromEntries(Graph.roots.map(p=>[p,get(db,p)])),{generation:'trial-undo-1294'});
 for(const [p,v] of Object.entries(graph.patch))set(db,p,v);
 const storage=new Map(),writes=[],isService=(_,p)=>p.service,readFresh=async p=>get(db,p);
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
 f.joint=joint;
 f.session=id=>Session.create({databaseURL:'https://qa.invalid',sessionStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
  now,joint:async input=>{const result=await joint(input);if(f.loseAck){f.loseAck=false;f.onLoss?.();throw Error("Acuse perdido");}return result;},capture:()=>actor,current:x=>x===actor,readFresh,readConfirmed:()=>readFresh(path),operationId:()=>typeof id==='function'?id():id,isService,update:a.fail
 });
 f.save=(id,draft)=>f.session(id).save({...get(db,path),fbKey:'ot'},draft,{kind:'delivery'});
 return f;
}
module.exports={lab,path,sku,mirror,get,set,Lists,Op};
