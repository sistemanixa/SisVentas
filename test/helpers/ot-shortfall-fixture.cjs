'use strict';
const { create } = require('../../js/core/stock-clean-ot-adapter.v1');
const Record = require('../../js/core/record-list-model');

function seed(twoOrders) {
  const product = {general:5,stockFlowRevision:2,_svReadRevision:3};
  const orders = {}, summaries = {};
  for (const key of twoOrders ? ['ot','ot2'] : ['ot']) {
    orders[key] = {
      fbKey:key, id:'OT-FICTICIA-'+key, estado:'en_proceso', stockFlowRevision:1,
      materiales:[{productoKey:'p',cod:'P-FIC',vendida:4,entregada:2,instalada:0,
        devueltaPendiente:0,devuelta:0,custodiaActiva:true,costoUnitario:37,
        enTecnico:0,danada:0,faltante:0}]
    };
    summaries[key] = Record.summary('ordenes_trabajo',orders[key]);
  }
  return {
    sv_chat_roles:{uid:{activo:true,rol:'admin'}},
    sv_permisos:{admin:{indiceVersion:2,indiceRevision:1,indiceModulos:{ordentrabajo:true},
      acciones:{ot:{entregarMateriales:true,rendirMateriales:true}}}},
    sisventas:{
      config:{stockFlow:{schema:1,ready:true,cutId:'cut'}}, productos:{p:{unidad:'Unidad'}},
      inventario_operativo:{p:product},compras_resumen:{inventario_operativo:{p:structuredClone(product)}},
      ordenes_trabajo:orders,listados_resumen:{ordenes_trabajo:summaries}
    }
  };
}

const actor={uid:'uid',role:'admin',permissionRevision:1,accessVersion:null,name:'Ficticio'};
const inv='sisventas/inventario_operativo/p',mirror='sisventas/compras_resumen/inventario_operativo/p',ot='sisventas/ordenes_trabajo/ot';
const get=(t,p)=>p.split('/').reduce((v,k)=>v?.[k],t)??null;
function put(t,p,v){const keys=p.split('/'),k=keys.pop(),obj=keys.reduce((o,key)=>o[key]??={},t);if(v===null)delete obj[k];else obj[k]=structuredClone(v)}

module.exports=async(g,qty)=>{
 const db=seed(false),frames=[];db.sv_chat_roles.other={activo:true,rol:'admin'};
 for(const p of [inv,mirror])if(g===null)put(db,p,null);else get(db,p).general=g;
 const row=get(db,ot).materiales[0];row.vendida=5;row.entregada=0;delete row.custodiaActiva;

 db.sisventas.listados_resumen.ordenes_trabajo.ot=Record.summary('ordenes_trabajo',get(db,ot));
 async function step(id,kind,undo=false){
 const pending=new Map();
 const client=create({databaseId:'demo',pendingStorage:{getItem:k=>pending.get(k)??null,setItem:(k,v)=>pending.set(k,v),removeItem:k=>pending.delete(k)},capture:()=>actor,current:()=>true,operationId:()=>id,isService:()=>false,readFresh:async p=>structuredClone(get(db,p)),
 conditionalUpdate:async patch=>{
 const state=structuredClone(db);
 for(const [p,v]of Object.entries(patch))put(db,p,v);
 frames.push({id,state,patch});
 }});
 const h=await client.prepare({otKey:'ot',kind,expectedRevision:get(db,ot).stockFlowRevision});
 await client.save(h,undo?[{undoDelivery:'delivery-000'}]:get(db,ot).materiales.map((r,i)=>({rowKey:String(i),productKey:r.productoKey,quantity:qty})))
 }
 await step('delivery-000','delivery');
 await step('reverse-000','delivery',true);
 return frames
}
