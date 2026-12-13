'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),path=require('node:path');

const Adapter=require(path.join(__dirname,'..','js/core/stock-clean-ot-adapter.v1.js'));
function fixture(){
 const ot='sisventas/ordenes_trabajo/ot',sku='sisventas/inventario_operativo/p',mirror='sisventas/compras_resumen/inventario_operativo/p';
 const stock={general:7,stockFlowRevision:3,_svReadRevision:5,_svReadOperation:'previous'};
 const db={sisventas:{config:{stockFlow:{ready:true,schema:1,cutId:'cut'}},productos:{p:{unidad:'Unidad',service:false}},ordenes_trabajo:{ot:{id:'OT-QA',eliminado:true,stockFlowRevision:2,materiales:{0:{productoKey:'p',vendida:4,entregada:3,instalada:1,devuelta:1,devueltaPendiente:1,costo:40.125,precio:129.37,comision:7.1234}},remitosEntrega:{prior:{cantidad:3}}}},inventario_operativo:{p:structuredClone(stock)},compras_resumen:{inventario_operativo:{p:structuredClone(stock)}}}};
 const list=require('../js/core/record-list-model');
 const source=db.sisventas.ordenes_trabajo.ot;
 source._svListRevision=7;
 source.fotos=['data:image/png;base64,AAAA'];
 db.sisventas.listados_resumen={ordenes_trabajo:{ot:list.summary('ordenes_trabajo',source)}};
 let writes=0,ids=0;
 const actor={uid:'actor',role:'admin',permissionRevision:2,accessVersion:null,name:'Ficticio'};
 const get=p=>p.split('/').reduce((v,k)=>v?.[k],db)??null;
 const map=new Map(),pendingStorage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
 const make=()=>Adapter.create({pendingStorage,databaseId:'demo',capture:()=>actor,current:()=>true,operationId:()=>`return_${++ids}`,now:()=>1000,isService:(_r,p)=>p.service,
  readFresh:async p=>structuredClone(get(p)),update:async patch=>{writes++;for(const[p,value]of Object.entries(patch)){const parts=p.split('/');let node=db;for(const k of parts.slice(0,-1))node=node[k]??={};node[parts.at(-1)]=structuredClone(value);}throw Error('ACK perdido después de aplicar update ficticio');}});
 return {make,get,ot,sku,mirror,writes:()=>writes};
}
const request={otKey:'ot',kind:'returnReceived',expectedRevision:2},lines=[{rowKey:'0',productKey:'p',quantity:1}];
test('devolución aplicada sin ACK recupera la MISMA operación tras recrear adaptador',async()=>{
 const f=fixture(),before=structuredClone(f.get(f.ot)),first=f.make();
 await a.rejects(first.save(await first.prepare(request),lines),{code:'SV_STOCK_WRITE_UNCONFIRMED'});
 a.equal(f.get(f.sku).general,8);a.equal(f.get(f.mirror).general,8);a.equal(f.writes(),1);
 for(const k of ['costo','precio','comision'])a.equal(f.get(f.ot).materiales[0][k],before.materiales[0][k]);a.deepEqual(f.get(f.ot).remitosEntrega,before.remitosEntrega);
 const summary=f.get('sisventas/listados_resumen/ordenes_trabajo/ot');
 a.deepEqual(summary,require('../js/core/record-list-model').summary('ordenes_trabajo',f.get(f.ot)));
 a.equal(summary._svListRevision,8);a.equal(summary._svListOperation,'return_1');a.equal(summary.fotos,undefined);
 const recreated=f.make();a.deepEqual(await recreated.resolve({otKey:'ot'}),{status:'committed',operationId:'return_1'});
 a.equal(f.writes(),1);a.equal(f.get(f.sku).general,8);
});
test('nuevo adaptador no suma de nuevo una devolución cuyo pendiente quedó cero',async()=>{
 const f=fixture(),first=f.make();await a.rejects(first.save(await first.prepare(request),lines),{code:'SV_STOCK_WRITE_UNCONFIRMED'});
 const recreated=f.make();await a.rejects(recreated.prepare(request),{code:"SV_STOCK_WRITE_UNCONFIRMED"});a.equal((await recreated.resolve({otKey:"ot"})).status,"committed");const handle=await recreated.prepare({...request,expectedRevision:3});
 await a.rejects(recreated.save(handle,lines),{code:'SV_STOCK_CLEAN_QUANTITY'});
 a.equal(f.writes(),1);a.equal(f.get(f.sku).general,8);a.equal(f.get(f.mirror).general,8);
 a.equal(f.get(f.ot).materiales[0].devuelta,2);a.equal(f.get(f.ot).materiales[0].devueltaPendiente,0);
});
