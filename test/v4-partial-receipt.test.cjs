'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {sample}=require('../scripts/v4-receipt-benchmark.cjs');
const prefix='sisventas/inventario_operativo/';
test('2 de 100: solo consulta saldos recibidos, en paralelo, y conserva 98 líneas',async()=>{
 const {paths,result,peak}=await sample();
 assert.deepEqual(paths,['sisventas/ordenes/o',prefix+'P1',prefix+'P97']);
 assert.equal(peak,2);
 assert.deepEqual(result.dependencies,paths);
 assert.deepEqual(Object.keys(result.dependencySources),paths);
 const [order,...stocks]=result.records;
 assert.equal(stocks.length,2);
 for(const [i,row] of order.after.items.entries()){
  if(i!==1&&i!==97)assert.deepEqual(row,order.before.items[i]);
 }
 for(const {after} of stocks){
  assert.equal(after.general,11);assert.equal(after.enCompra,3);assert.equal(after.stockFlowRevision,4);
 }
});
test('Dos líneas del mismo producto consumen un solo saldo y una revisión',async()=>{
 const {paths,result}=await sample({repeat:true});
 assert.deepEqual(paths,['sisventas/ordenes/o',prefix+'P1']);
 const stock=result.records[1].after;
 assert.equal(stock.general,12);assert.equal(stock.enCompra,2);assert.equal(stock.stockFlowRevision,4);
 assert.equal(result.records[0].after.totalRealRecibido,24);
});
test('Lotes acotados y orden estable de las dependencias',async()=>{
 const {peak,result}=await sample({indexes:[10,8,6,4,2,0]});
 assert.equal(peak,4);
 assert.deepEqual(result.dependencies.slice(1),[0,2,4,6,8,10].map(i=>prefix+'P'+i));
});
test('No genera plan si falta la lectura de un saldo o se repite un índice',async()=>{
 await assert.rejects(sample({failAt:97}),/lectura fallida/);
 for(const indexes of [[100],[0,0],[-1],[]])await assert.rejects(sample({indexes}),{code:'SV_PURCHASE_REQUEST_REVIEW'});
});
test('Valida incluso los renglones sin recepción y detiene los lotes ante un fallo',async()=>{
 const seen=[];
 await assert.rejects(sample({omit:88,onRead:p=>seen.push(p)}),{code:'SV_PURCHASE_REQUEST_REVIEW'});
 assert.deepEqual(seen,['sisventas/ordenes/o']);
 const paths=[];
 await assert.rejects(sample({indexes:[0,1,2,3,4],failAt:1,onRead:p=>paths.push(p)}),/lectura fallida/);
 assert.deepEqual(paths.slice(1),[0,1,2,3].map(i=>prefix+'P'+i));
});
test('Circuito comercial completo de cien productos sólo consulta los dos saldos recibidos',async()=>{
 const f=await require('./helpers/purchase-receipt-interleave.cjs').create({standalone:true,cleanStock:true,hundred:true});
 const before=f.get('sisventas/ordenes/o').items;
 const send=f.receive();
 try{
  await Promise.race([send,f.reached]);
  await f.project();
  await send;
  const after=f.get('sisventas/ordenes/o').items;
  assert.equal(after.length,100);
  assert.deepEqual(after.slice(1,99),before.slice(1,99));
  const gets=f.requests.filter(r=>r.method==='GET');
  const products=new Set(gets.filter(r=>r.path.startsWith(prefix)).map(r=>r.path.slice(prefix.length)));
  assert.deepEqual(products,new Set(['P','P99']));
  for(const id of products){
   assert.equal(f.get(prefix+id+'/general'),11);
   assert.equal(f.get(prefix+id+'/stockFlowRevision'),4);
  }
  assert.equal(f.get(prefix+'P50/general'),10);
  await f.replay();
 }finally{await f.close();await send.catch(()=>{});}
});
