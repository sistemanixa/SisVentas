'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const Stock=require('../js/core/stock-clean.v1');
const row=(productoKey,vendida,extra={})=>({productoKey,vendida,entregada:0,instalada:0,...extra});
const defaults=({kind='delivery',operationId='fiction-operation',rows={'0':row('sku1',4)},stocks={sku1:{general:4,revision:1}},
  lines=[{rowKey:'0',productKey:'sku1',quantity:1}],expectedOTRevision=8}={})=>({operationId,otKey:'ot-fiction',expectedOTRevision,kind,rows,stocks,lines});

test('one saldo and real custody transitions with exact decimals',()=>{
  const original=row('sku1',3.5,{precioHistorico:100,costoUnitarioCompra:47,comision:11,detalle:{original:true}});
  const step=(kind,quantity,current,inventory,rev)=>Stock.plan(defaults({kind,rows:{'0':current},stocks:inventory,
    lines:[{rowKey:'0',productKey:'sku1',quantity}],expectedOTRevision:rev}));
  const delivered=step('delivery','2.500001',original,{sku1:{general:4.250001,revision:9}},8);
  assert.deepEqual(delivered.stocks.sku1,{general:1.75,revision:10});
  assert.equal(delivered.rows[0].entregada,2.500001);
  assert.equal(delivered.certificate.groups[0].denominator,1000000);
  const installed=step('installation','1.25',delivered.rows[0],{},9);
  assert.deepEqual(installed.stocks,{});
  assert.equal(installed.rows[0].instalada,1.25);
  const pending=step('returnPending','1.125',installed.rows[0],{},10);
  assert.deepEqual(pending.stocks,{});
  assert.equal(pending.rows[0].devueltaPendiente,1.125);
  const received=step('returnReceived','0.1',pending.rows[0],delivered.stocks,11);
  assert.deepEqual(received.stocks.sku1,{general:1.85,revision:11});
  assert.equal(received.rows[0].devueltaPendiente,1.025);
  assert.equal(received.rows[0].devuelta,.1);
  for(const field of ['precioHistorico','costoUnitarioCompra','comision','detalle'])assert.deepEqual(received.rows[0][field],original[field]);
  assert.equal(original.entregada,0);
});
test('per SKU exact grouped prefix preserves cross-line identity and aggregates once',()=>{
  const rows={'0':row('sku1',.1),'1':row('sku2',2.5),'2':row('sku1',.2)};
  const stocks={sku1:{general:.3,revision:4},sku2:{general:3.5,revision:7}};
  const result=Stock.plan(defaults({rows,stocks,lines:[{rowKey:'0',productKey:'sku1',quantity:.1},{rowKey:'1',productKey:'sku2',quantity:2.5},{rowKey:'2',productKey:'sku1',quantity:.2}]}));
  assert.deepEqual(result.stocks,{sku1:{general:0,revision:5},sku2:{general:1,revision:8}});
  assert.deepEqual(result.certificate.rowSlots,{0:0,1:2,2:1});
  assert.deepEqual(result.certificate.productSlots,{sku1:0,sku2:1});
  assert.deepEqual(result.certificate.lines.map(x=>[x.qty,x.prefix,x.group]),[[1,1,0],[2,3,0],[25,25,1]]);
  assert.deepEqual(result.certificate.groups.map(x=>[x.first,x.last,x.total,x.denominator]),[[0,1,3,10],[2,2,25,10]]);
  assert.deepEqual(result.certificate.groups[0].stock,{beforeGeneral:3,afterGeneral:0,beforeRevision:4,afterRevision:5});
});
test('insufficient grouped balance rejects the whole plan without side effects',()=>{
  const rows={'0':row('sku1',.2),'1':row('sku1',.2)},stocks={sku1:{general:.3,revision:4}};
  const input=defaults({rows,stocks,lines:[{rowKey:'0',productKey:'sku1',quantity:.2},{rowKey:'1',productKey:'sku1',quantity:.2}]});
  const snapshot=structuredClone(input);
  assert.throws(()=>Stock.plan(input),{code:'SV_STOCK_CLEAN_INSUFFICIENT'});
  assert.deepEqual(input,snapshot);
});
test('legacy ambiguities, services and nonrepresentable precision require review',()=>{
  for(const source of [row('other',3),row('sku1',3,{instalada:2,entregada:1}),row('sku1',3,{cantidadInstalada:1}),
    row('sku1',3,{esManoDeObra:true}),row('sku1',3,{stockPendiente:true}),row('sku1',3,{vendida:.10000000000000002})]) {
    assert.throws(()=>Stock.plan(defaults({rows:{0:source}})),{code:'SV_STOCK_CLEAN_REVIEW'});
  }
  assert.throws(()=>Stock.plan(defaults({stocks:{sku1:{general:Number.MAX_SAFE_INTEGER,revision:0}}})),{code:'SV_STOCK_CLEAN_REVIEW'});
});
test('qty transitions honor pending stock and keep delivered installed returned classifications',()=>{
  const start=row('sku1',7,{entregada:5,instalada:1,devuelta:1,devueltaPendiente:1,enTecnico:1,danada:1});
  const argv=defaults({kind:'installation',rows:{0:start},stocks:{},lines:[{rowKey:'0',productKey:'sku1',quantity:1}]});
  const done=Stock.plan(argv);
  assert.equal(done.rows[0].enTecnico,0);
  assert.equal(done.rows[0].instalada,2);
  assert.equal(done.rows[0].entregada,5);
  assert.equal(done.rows[0].danada,1);
  assert.throws(()=>Stock.plan({...argv,kind:'returnReceived',stocks:{sku1:{general:2,revision:4}},lines:[{rowKey:'0',productKey:'sku1',quantity:2}]}),{code:'SV_STOCK_CLEAN_QUANTITY'});
  assert.throws(()=>Stock.plan({...argv,kind:'returnPending',lines:[{rowKey:'0',productKey:'sku1',quantity:2}]}),{code:'SV_STOCK_CLEAN_QUANTITY'});
});
test('installation updates known alias only and does not create stock fields',()=>{
  const value=row('sku1',5,{entregada:2,instalada:1,cantidadInstalada:1});
  const result=Stock.plan(defaults({kind:'installation',rows:{0:value},stocks:{}}));
  assert.deepEqual(result.stocks,{});
  assert.equal(result.rows[0].cantidadInstalada,2);
  assert.equal(Object.hasOwn(result.rows[0],'stockRegistro'),false);
  assert.equal(Object.hasOwn(result.certificate.groups[0],'stock'),false);
});
test('the finite lot does not silently split or rely on a sale',()=>{
  const count=Stock.MAX_SLOTS;
  const rows=Object.fromEntries(Array.from({length:count},(_,index)=>[String(index),row('sku1',1)]));
  const lines=Object.keys(rows).map(rowKey=>({rowKey,productKey:'sku1',quantity:1}));
  const result=Stock.plan(defaults({rows,stocks:{sku1:{general:count,revision:1}},lines}));
  assert.equal(result.certificate.lineCount,count);
  assert.equal(result.certificate.groups[0].last,count-1);
  assert.equal(result.certificate.lines.at(-1).prefix,count);
  assert.equal(result.stocks.sku1.general,0);
  assert.throws(()=>Stock.plan(defaults({rows,lines:[...lines,lines[0]]})),{code:'SV_STOCK_CLEAN_INPUT'});
  assert.throws(()=>Stock.plan(defaults({rows,lines:[lines[0],lines[0]]})),{code:'SV_STOCK_CLEAN_INPUT'});
});


test('mixed custody reclassification is one exact OT revision and zero stock writes',()=>{
  const start=row('sku1',8,{entregada:6,instalada:1,devuelta:1,devueltaPendiente:0,enTecnico:4,
    cantidadInstalada:1,precioHistorico:100,costoUnitarioCompra:27,comision:7});
  const target={instalada:'2.125',devueltaPendiente:1,enTecnico:.625,danada:.25,faltante:.75};
  const input=defaults({kind:'custody',rows:{0:start},stocks:{},lines:[{rowKey:'0',productKey:'sku1',target}]});
  const plan=Stock.plan(input),changed=plan.rows[0];
  assert.equal(plan.otRevision,9);
  assert.deepEqual(plan.stocks,{});
  assert.deepEqual(changed,{...start,instalada:2.125,devueltaPendiente:1,enTecnico:.625,danada:.25,faltante:.75,cantidadInstalada:2.125});
  assert.deepEqual(Object.keys(plan.certificate.lines[0]),['operationId','index','group','rowKey','before','after']);
  assert.deepEqual(Object.keys(plan.certificate.groups[0]),['operationId','index','productKey','first','last','denominator']);
  assert.equal(plan.certificate.groups[0].denominator,1000);
  assert.equal(plan.certificate.lines[0].after.instalada,2125);
  assert.equal(start.instalada,1);
});
test('mixed custody denies fabricated return, rewound installation and excess classification',()=>{
  const rows={0:row('sku1',3,{entregada:3,instalada:1,devuelta:1})};
  const base={instalada:1,devueltaPendiente:0,enTecnico:1,danada:0,faltante:0};
  const run=target=>Stock.plan(defaults({kind:'custody',rows,stocks:{},lines:[{rowKey:'0',productKey:'sku1',target}]}));
  assert.deepEqual(run(base).stocks,{});
  assert.throws(()=>run({...base,devuelta:2}),{code:'SV_STOCK_CLEAN_INPUT'});
  assert.throws(()=>run({...base,instalada:0}),{code:'SV_STOCK_CLEAN_QUANTITY'});
  assert.throws(()=>run({...base,faltante:.5}),{code:'SV_STOCK_CLEAN_QUANTITY'});
  assert.throws(()=>run({...base,instalada:1.0000000000000002}),{code:'SV_STOCK_CLEAN_REVIEW'});
  assert.throws(()=>Stock.plan(defaults({kind:'custody',rows,stocks:{}})),{code:'SV_STOCK_CLEAN_INPUT'});
});
