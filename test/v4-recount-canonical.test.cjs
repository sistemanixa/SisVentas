'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const C=require('../scripts/v4-recount-canonical.cjs');
const R=require('../scripts/v4-recount-native.cjs');
test('la réplica solo varía el perfil y conserva el documento generado por Compras',async()=>{
 const {canonical,negative}=await C.fixtures();
 assert.deepEqual({...canonical,sv_permisos:negative.sv_permisos},negative);
 assert.deepEqual(negative.sv_permisos,R.seed().sv_permisos);
 assert.equal(canonical.sv_permisos.admin.indiceModulos.productos,true);
 assert.equal(canonical.sv_permisos.admin.indiceModulos.ordenes,true);
 assert.equal(canonical.sisventas.inventario_operativo.p._svReadOperation,'native-seed');
});
test('lotes reales parten del mismo saldo y respetan las dos revisiones',async()=>{
 const result=await C.offline();
 assert.deepEqual(result.planned,[7,6,4]);
 assert.deepEqual(result.operational,[1,2]);
 assert.deepEqual(result.physical,[2,3]);
 assert.equal(result.native,'NOT_RUN');
});
test('un control negativo incorrecto corta antes de la admisión',async()=>{
 let seeds=0;
 await assert.rejects(C.run({seed:async()=>seeds++,request:async()=>({status:200})},{}),/control de solo órdenes/);
 assert.equal(seeds,1);
});
test('si falla el recuento positivo no se declara aceptada la carrera',async()=>{
 let db,requests=0;const report={race:'NOT_RUN'};
 const emu={seed:async state=>{db=state;},get:async()=>db.sisventas,
  request:async(path,method)=>{requests++;assert.equal(method,'GET');assert.equal(path,R.source);
    return {status:401,json:async()=>({error:'Permission denied'})};}};
 await assert.rejects(C.run(emu,report),/RECOUNT_READ_NOT_CONFIRMED/);
 assert.equal(report.negative,401);assert.equal(report.race,'NOT_RUN');assert.equal(requests,2);
});
test('el recuento canónico satisface ambos predicados físicos y exige espejo',async()=>{
 const vm=require('node:vm');
 const rules=require('../scripts/lib/v4-stock-revision-rules.cjs');
 const {canonical}=await C.fixtures();
 const {patch}=await R.prepare(canonical,1,1710000000000);
 function snap(db,path){
  const v=path.split('/').reduce((o,k)=>o?.[k],db)??null;
  return {val:()=>v,isNumber:()=>Number.isFinite(v),isString:()=>typeof v==='string',exists:()=>v!==null,
   child:key=>snap(db,path+'/'+key),parent:()=>snap(db,path.slice(0,path.lastIndexOf('/')))};
 }
 const next=structuredClone(canonical);
 next.sisventas.inventario_operativo.p=patch[R.source];
 next.sisventas.compras_resumen.inventario_operativo.p=patch[R.summary];
 for(const [i,path] of [R.source,R.summary].entries()){
  const guard=new vm.Script(rules.predicate(i));
  const ok=db=>guard.runInNewContext({data:snap(canonical,path),newData:snap(db,path),$record:'p'});
  assert.equal(ok(next),true);
  assert.equal(ok(canonical),false);
  for(const key of ['general','stockFlowRevision','_svReadRevision','_svReadOperation']){
   const skew=structuredClone(next);
   (i?skew.sisventas:skew.sisventas.compras_resumen).inventario_operativo.p[key]=null;
   assert.equal(ok(skew),false);
  }
 }
});
test('dos decimales nuevos sin redondear saldo anterior ni historial',()=>{
 const m=require('../js/core/inventory-count-model.v1');
 const stock={general:3.123456,stockFlowRevision:2,ajustesConteo:{old:{cantidadContada:3.123456}}};
 const cmd={...R.command(1,1710000000000),unitCount:false,expectedGeneral:stock.general,count:4.01};
 const out=m.plan(stock,cmd);
 assert.equal(out.general,4.01);
 assert.equal(out.ajustesConteo[cmd.id].cantidadAnterior,3.123456);
 assert.deepEqual(out.ajustesConteo.old,stock.ajustesConteo.old);
 for(const count of [4.011,'4.000001',1.0000000000001])assert.throws(()=>m.plan(stock,{...cmd,count}),/dos decimales/);
 assert.throws(()=>m.plan(stock,{...cmd,unitCount:true}),/enteras/);
});
test('la composición para recuento exige escritura del registro sin crear permisos',()=>{
 const Rules=require('../scripts/lib/v4-stock-revision-rules.cjs');
 const node={'.validate':'newData.exists()','.write':false,general:{'.write':'data.exists()'}};
 const db={rules:{sisventas:{inventario_operativo:{$item:node},compras_resumen:{inventario_operativo:{$item:node}}}}};
 const before=structuredClone(db);
 assert.throws(()=>Rules.compose(db,{requireRecount:true}),/RECOUNT_RECORD_WRITE_UNAVAILABLE sisventas\/inventario_operativo/);
 assert.deepEqual(db,before);
});
