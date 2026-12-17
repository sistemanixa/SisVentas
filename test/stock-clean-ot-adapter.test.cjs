'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {create}=require('../js/core/stock-clean-ot-adapter.v1');
const ot='sisventas/ordenes_trabajo/ot',sku='sisventas/inventario_operativo/p',mirror='sisventas/compras_resumen/inventario_operativo/p';
function fixture({lost=false,service=false,pendingStorage}={}){
 const stock={general:8,stockFlowRevision:1,_svReadRevision:3,_svReadOperation:'previous'};
 const rows={0:{productoKey:'p',vendida:3,entregada:0,instalada:0}};
 const state=new Map([[ot,{id:'OT-001',stockFlowRevision:2,materiales:rows}],[sku,stock],[mirror,{...stock}],
  ['sisventas/config/stockFlow',{ready:true,schema:1,cutId:'cut'}],['sisventas/productos/p',{unidad:'Unidad',service}]]);
 const writes=[],reads=[],actor={uid:'a',role:'admin',permissionRevision:1,accessVersion:null,name:'Ficticio'};
 let valid=true;
 const reopen=(databaseId="demo")=>create({pendingStorage,databaseId,capture:()=>actor,current:()=>valid,operationId:()=>'op',now:()=>1000,isService:(_row,product)=>product.service,
  readFresh:async path=>{reads.push(path);return structuredClone(state.get(path)??null);},
  update:async patch=>{writes.push(patch);for(const [path,value] of Object.entries(patch))state.set(path,value);if(lost)throw Error('Sin acuse');}});
 return {api:reopen(),reopen,writes,reads,state,revoke:()=>{valid=false;}};
}
const prepare={otKey:'ot',kind:'delivery',expectedRevision:2};
const lines=[{rowKey:'0',productKey:'p',quantity:2}];
test('prepara una entrega puntual, escribe remito y espejo y recupera el mismo ID',async()=>{
 const {api,writes,reads}=fixture({lost:true});
 const handle=await api.prepare(prepare);
 await assert.rejects(api.save(handle,lines),{code:'SV_STOCK_WRITE_UNCONFIRMED'});
 await assert.rejects(api.prepare(prepare),{code:'SV_STOCK_WRITE_UNCONFIRMED'});
 assert.deepEqual(await api.resolve({otKey:'ot'}),{status:'committed',operationId:'op'});
 assert.equal(writes.length,1);
 assert.equal(writes[0][sku+'/general'],6);assert.equal(writes[0][mirror+'/general'],6);
 assert.equal(writes[0][ot+'/remitosEntrega/op'].items[0].cantidad,2);
 assert(reads.includes('sisventas/productos/p'));assert(!reads.includes('sisventas/productos'));
});
test('la baja de sesión y un servicio no producen update',async()=>{
 const first=fixture(),handle=await first.api.prepare(prepare);first.revoke();
 await assert.rejects(first.api.save(handle,lines),{code:'SV_STOCK_SESSION'});
 const second=fixture({service:true});
 await assert.rejects(second.api.save(await second.api.prepare(prepare),lines),{code:'SV_STOCK_OT_REVIEW'});
 assert.equal(first.writes.length+second.writes.length,0);
});

test('una recarga conserva el intento solo en su base hasta confirmar sin repetir la escritura',async()=>{
 const map=new Map(),storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
 const f=fixture({lost:true,pendingStorage:storage});
 await assert.rejects(f.api.save(await f.api.prepare(prepare),lines),{code:'SV_STOCK_WRITE_UNCONFIRMED'});
 const restored=f.reopen();
 assert.deepEqual(await f.reopen('otra').resolve({otKey:'ot'}),{status:'none'});
 await assert.rejects(restored.prepare(prepare),{code:'SV_STOCK_WRITE_UNCONFIRMED'});
 assert.deepEqual(await restored.resolve({otKey:'ot'}),{status:'committed',operationId:'op'});
 assert.equal(f.writes.length,1);assert.equal(map.size,0);
});
test('sin espacio para el intento no despacha el movimiento',async()=>{
 const f=fixture({pendingStorage:{getItem:()=>null,setItem(){throw Error('cuota');},removeItem(){}}});
 await assert.rejects(f.api.save(await f.api.prepare(prepare),lines),/cuota/);
 assert.equal(f.writes.length,0);
});

test('v4 usa el saldo vigente al confirmar si otra OT retiró unidades y todavía alcanza',async()=>{
 const f=fixture(),handle=await f.api.prepare(prepare);
 for(const path of [sku,mirror])Object.assign(f.state.get(path),{general:3,stockFlowRevision:2,_svReadRevision:4,_svReadOperation:'otra'});
 await f.api.save(handle,lines);
 assert.equal(f.writes.length,1);
 for(const path of [sku,mirror])assert.equal(f.writes[0][path+'/general'],1);
});
test('v4 informa el faltante acumulado entre filas del mismo producto sin guardar nada',async()=>{
 const f=fixture(),rows=f.state.get(ot).materiales;
 rows[0].cod='P-101';rows[1]=structuredClone(rows[0]);
 const handle=await f.api.prepare(prepare);
 for(const path of [sku,mirror])Object.assign(f.state.get(path),{general:2.5,stockFlowRevision:2,_svReadRevision:4,_svReadOperation:'otra'});
 const before=structuredClone(f.state);
 await assert.rejects(f.api.save(handle,[...lines,{rowKey:'1',productKey:'p',quantity:1}]),e=>{
  assert.equal(e.code,'SV_STOCK_CLEAN_INSUFFICIENT');
  assert.equal(e.productKey,'p');assert.equal(e.available,2.5);assert.equal(e.requested,3);
  assert.match(e.message,/P-101.*Disponible: 2,5.*Solicitado: 3/);return true;
 });
 assert.deepEqual(f.state,before);assert.equal(f.writes.length,0);
 assert.equal((await f.api.resolve({otKey:'ot'})).status,'none');
});
test('Revisión física de original y resumen explícita, sin reservas heredadas',async()=>{
 for(const mutate of [
   f=>{delete f.state.get(sku).stockFlowRevision;delete f.state.get(mirror).stockFlowRevision;},
   f=>{f.state.get(sku).stockFlowRevision=0;delete f.state.get(mirror).stockFlowRevision;},
   f=>{f.state.get(sku).reservado=1;},
   f=>{f.state.get(mirror).asignaciones={p:true};}
 ]){
  const f=fixture();mutate(f);
  await assert.rejects(f.api.save(await f.api.prepare(prepare),lines),{code:'SV_STOCK_OT_REVIEW'});
  assert.equal(f.writes.length,0);
 }
 const f=fixture();
 for(const path of [sku,mirror])f.state.get(path).stockFlowRevision=0;
 await f.api.save(await f.api.prepare(prepare),lines);
 assert.equal(f.writes[0][sku+'/stockFlowRevision'],1);
 assert.equal(f.writes[0][mirror+'/stockFlowRevision'],1);
});
for(const mode of ['ignored','changed'])test('entrega sin respaldo recuperable no se despacha '+mode,async()=>{
 let saved=null;
 const pendingStorage={getItem:()=>saved,setItem:(_,raw)=>{
  if(mode==='changed')saved=JSON.stringify({...JSON.parse(raw),extra:true});
 },removeItem:()=>{saved=null;}};
 const {api,writes}=fixture({pendingStorage});
 const handle=await api.prepare(prepare);
 await assert.rejects(api.save(handle,lines),{code:'SV_STOCK_WRITE_UNCONFIRMED'});
 assert.equal(writes.length,0);
});
