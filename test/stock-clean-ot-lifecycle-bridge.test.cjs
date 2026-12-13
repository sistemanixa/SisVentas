'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const Adapter=require('../js/core/stock-clean-ot-adapter.v1');
const Bridge=require('../js/core/stock-clean-ot-lifecycle-bridge.v1');
const listPath='sisventas/listados_resumen/ordenes_trabajo/ot',otPath='sisventas/ordenes_trabajo/ot',stock='sisventas/inventario_operativo/p',mirror='sisventas/compras_resumen/inventario_operativo/p';
function fixture(){
 const original={fbKey:'ot',id:'OT-001',eliminado:true,stockFlowRevision:1,materiales:[{productoKey:'p',vendida:3,entregada:3,instalada:1,devueltaPendiente:2}]};
 const inv={general:5,stockFlowRevision:2,_svReadRevision:3};
 const state=new Map([[listPath,require('../js/core/record-list-model').summary('ordenes_trabajo',original)],[otPath,original],[stock,inv],[mirror,{...inv}],['sisventas/productos/p',{unidad:'Unidad'}],['sisventas/config/stockFlow',{schema:1,ready:true,cutId:'cut'}]]);
 const writes=[];
 const readFresh=async path=>structuredClone(state.get(path)??null);
 const adapter=Adapter.create({readFresh,capture:()=>({uid:'uid',role:'admin',permissionRevision:1,accessVersion:null,name:'Ficticio'}),
  current:()=>true,operationId:()=>'return-op',now:()=>123,isService:()=>false,
  update:async patch=>{writes.push(patch);for(const [path,value] of Object.entries(patch)){
   const base=[otPath,stock,mirror,listPath].find(prefix=>path.startsWith(prefix+'/'));
   const parts=path.slice(base.length+1).split('/'),leaf=parts.pop();
   const target=parts.reduce((record,part)=>record[part]??={},state.get(base));
   target[leaf]=structuredClone(value);
  }}});
 return {original:structuredClone(original),state,writes,bridge:Bridge.create({adapter,readConfirmed:()=>readFresh(otPath)})};
}
test('save de interfaz confirma una devolución parcial de OT archivada y relee el mismo acuse',async()=>{
 const f=fixture(),draft=structuredClone(f.original);
 Object.assign(draft.materiales[0],{devueltaPendiente:1,devuelta:1});
 const result=await f.bridge.save(f.original,draft,{kind:'return'});
 assert.equal(result.confirmed,true);assert.equal(result.ot.eliminado,true);assert.equal(result.ot.materiales[0].devuelta,1);
 assert.equal(f.state.get(stock).general,6);assert.equal(f.state.get(mirror).general,6);
 assert.equal(f.writes.length,1);
});
test('devolución que no concilia pendiente o entrega nueva archivada no escribe',async()=>{
 const f=fixture(),draft=structuredClone(f.original);draft.materiales[0].devuelta=1;
 await assert.rejects(f.bridge.save(f.original,draft,{kind:'return'}),{code:'SV_STOCK_OT_REVIEW'});
 await assert.rejects(f.bridge.prepare(f.original,{kind:'delivery'}),{code:'SV_STOCK_OT_REVIEW'});
 assert.equal(f.writes.length,0);
});
