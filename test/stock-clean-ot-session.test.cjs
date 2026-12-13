'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {create}=require('../js/core/stock-clean-ot-session.v1');
test('tras recrear la sesión del adaptador resuelve sólo en la misma base y con una escritura',async()=>{
 const ot='sisventas/ordenes_trabajo/ot',sku='sisventas/inventario_operativo/p',mirror='sisventas/compras_resumen/inventario_operativo/p';
 const inv={general:5,_svReadRevision:1,stockFlowRevision:1};
 const original={id:'OT-001',eliminado:true,stockFlowRevision:1,materiales:[{productoKey:'p',vendida:2,entregada:2,instalada:0,devueltaPendiente:2}]};
 const values=new Map([[ot,original],[sku,{...inv}],[mirror,{...inv}],['sisventas/productos/p',{}],['sisventas/config/stockFlow',{schema:1,cutId:'cut',ready:true}]]);
 const storage=new Map(),sessionStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)};
 const readFresh=async path=>structuredClone(values.get(path)??null);
 let writes=0;
 const make=databaseURL=>create({databaseURL,sessionStorage,readFresh,readConfirmed:()=>readFresh(ot),
  capture:()=>({uid:'uid',role:'admin',permissionRevision:1,accessVersion:null,name:'Ficticio'}),
  current:()=>true,operationId:()=>'return-op',isService:()=>false,now:()=>123,
  update:async patch=>{
   writes++;for(const [path,value] of Object.entries(patch))values.set(path,value);
   values.set(ot,{...original,stockTransition:patch[ot+'/stockTransition']});
   throw Error('ACK perdido');
  }});
 const url='https://stock.fixture.invalid/',context={...original,fbKey:'ot'},draft=structuredClone(context);
 Object.assign(draft.materiales[0],{devueltaPendiente:1,devuelta:1});
 await assert.rejects(make(url).save(context,draft,{kind:'return'}),{code:'SV_STOCK_WRITE_UNCONFIRMED'});
 assert.equal(storage.size,1);
 assert.deepEqual(await make('https://other.fixture.invalid/').resolve(context),{status:'none'});
 const result=await make(url).resolve(context);
 assert.equal(result.status,'committed');assert.equal(result.ot.eliminado,true);
 assert.equal(values.get(sku+'/general'),6);assert.equal(values.get(mirror+'/general'),6);
 assert.equal(storage.size,0);assert.equal(writes,1);
});
