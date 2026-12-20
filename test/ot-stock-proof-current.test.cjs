'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {fixture}=require('./helpers/ot-material-state-fixture.cjs');
test('entrega con código conserva verificación puntual final contra cambios del producto',async()=>{
 const f=await fixture({estado:'en_curso'});
 f.state.sv_labor_config.otDeliveryStockVersion=1;
 const info=await f.api.available(f.identity,{kind:'delivery',otKey:'ot'});
 const original=structuredClone(f.state.sisventas.inventario_operativo);
 let checks=0;
 f.onRead(path=>{
  if(path==='sisventas/productos/p'){
   checks++;
   f.state.sisventas.productos.p.descripcion='Cambio concurrente';
  }
 });
 await a.rejects(f.api.execute(f.identity,{...f.body(),stockProof:{0:info.stockProof[0]}}),{code:'SV_OT_DELIVERY_CONFLICT'});
 a.equal(checks,1);a.equal(f.commits.length,0);
 a.deepEqual(f.state.sisventas.inventario_operativo,original);
});test('fila puntual conserva el hash de OT completa y omite inventario ajeno',async()=>{
 const f=await fixture({estado:'en_curso'}),ot=f.get('sisventas/ordenes_trabajo/ot');
 f.setOT({...ot,materiales:[...ot.materiales,{productoKey:'a',cod:'A',vendida:1,instalada:0}]});
 const query={kind:'delivery',otKey:'ot'};
 const all=await f.api.available(f.identity,query);
 const start=f.requests.length;
 const one=await f.api.available(f.identity,{...query,stockIndex:'1'});
 a.deepEqual(one.stockProof,{1:all.stockProof[1]});
 a.equal(one.expectedOTHash,all.expectedOTHash);
 a.deepEqual(f.requests.slice(start).filter(r=>r.path.startsWith('sisventas/inventario_operativo/')).map(r=>r.path),['sisventas/inventario_operativo/a']);
 await a.rejects(f.api.available(f.identity,{...query,stockIndex:'2'}),{code:'SV_OT_DELIVERY_CONFLICT'});
});