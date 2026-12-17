'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {fixture,data}=require('./helpers/v4-expense-lifecycle.fixture.cjs');

test('V4-25 Gastos: asignar un gasto Personal no crea un adelanto',async()=>{
 const {p,c,reload,f}=fixture();
 const expense={...data(),categoria:'Personal',descripcion:'Adelanto ficticio',empleadoId:'e',empleadoNombre:'Persona ficticia'};
 const {key}=await c._guardarGastoCompletoAtomico(null,null,expense,null);
 const row=reload().context.gastosData.find(g=>g.fbKey===key);
 assert.ok(row);
 assert.equal(c._esGastoAdelanto(row),false);
 async function reconcile(paid){
  const ctx=reload().context;
  const account=(await ctx.fbGet(ctx.fbRef(ctx.fbDB,'sisventas/ctaemp/e'))).val();
  const rows=Object.values(account);
  assert.equal(rows.length,1);
  assert.equal(rows[0].tipo,'gasto_empresa');
  assert.equal(rows[0].gastoFbKey,key);
  assert.equal(rows[0].montoPagado,paid);
  const g=ctx.gastosData.find(row=>row.fbKey===key);
  assert.equal(g.montoPagado,paid);
  assert.deepEqual(rows[0].pagos||{},g.pagos||{});
 }
 await reconcile(0);
 p.refresh();
 await c.SVBonusPayments.pay([{fbKey:key,monto:expense.monto}],'Transferencia',null,null,'expense');
 await reconcile(expense.monto);
 p.refresh();
 const g=c.gastosData.find(row=>row.fbKey===key),[id]=Object.keys(g.pagos);
 await c.SVBonusPayments.adjust(g,g.pagos[id],id,{},'anulacion','Reversión ficticia de gasto');
 await reconcile(0);
 assert.equal(f.commits.length,3);
 assert.deepEqual(f.direct,[]);
});

test('V4-25 Gastos: volver a pagar un adelanto y revertirlo conserva la cuenta al recargar',async()=>{
 const {f,p,c,reload}=fixture();
 const period='2027-03',amount=30.15,date='2026-12-13',method='Transferencia';
 const other={tipo:'adelanto',monto:42.12,montoPagado:42.12,montoCompensado:12.01,periodoDescuento:'2026-10',estado:'pagado'};
 f.state.sisventas.ctaemp.third={advance:structuredClone(other)};
 const advance={tipo:'adelanto',monto:amount,montoPagado:amount,estado:'pagado',fecha:date,periodoDescuento:period,medioPago:method,empleadoNombre:'Persona ficticia',descripcion:'Anticipo ficticio',pagos:{initial:{monto:amount,fecha:date,medio:method,ts:1797163200000}}};
 const {gastoKey:key}=await c._guardarMovimientoVinculadoAtomico('e','advance',advance,{nuevo:true,clase:'adelanto'});
 async function check(paid){
  const page=reload(),ctx=page.context;
  page.load(['_adelantoMontoEntregado','_adelantoEsEntregaLegacy','pagoGastoEstaAnulado','_ctaEmpMontoAdelantoACompensar','_adelantoDescontableEnMes','_adelantoPeriodoDescuento']);
  const account=(await ctx.fbGet(ctx.fbRef(ctx.fbDB,'sisventas/ctaemp/e'))).val();
  assert.deepEqual(Object.keys(account),['advance']);
  const m=account.advance,g=ctx.gastosData.find(row=>row.fbKey===key);
  assert.equal(m.gastoFbKey,key);
  assert.deepEqual(g.pagos,m.pagos);
  for(const row of [g,m]){
   assert.equal(row.periodoDescuento,period);
   assert.equal(row.monto,amount);
   assert.equal(row.montoPagado,paid);
  }
  assert.equal(ctx._adelantoDescontableEnMes(m,'2027-02'),false);
  assert.equal(ctx._adelantoDescontableEnMes(m,period),true);
  assert.equal(ctx._ctaEmpMontoAdelantoACompensar(m),paid);
  assert.deepEqual(f.get('sisventas/ctaemp/third'),{advance:other});
 }
 async function reverse(id,remaining=0){
  p.refresh();
  const g=c.gastosData.find(row=>row.fbKey===key);
  await c.SVBonusPayments.adjust(g,g.pagos[id],id,{},'anulacion','Reversión ficticia desde Gastos');
  await check(remaining);
 }
 await reverse('initial');
 p.refresh();
 await c.SVBonusPayments.pay([{fbKey:key,monto:10.12}],method,null,null,'expense');
 await check(10.12);
 p.refresh();
 await c.SVBonusPayments.pay([{fbKey:key,monto:20.03}],method,null,null,'expense');
 await check(amount);
 const payments=f.get('sisventas/gastos/'+key+'/pagos');
 assert.equal(payments.initial.anulado,true);
 assert.equal(Object.keys(payments).length,3);
 const byAmount=value=>Object.keys(payments).find(id=>payments[id].monto===value);
 await reverse(byAmount(10.12),20.03);
 await reverse(byAmount(20.03));
 assert.equal(f.commits.length,6);
 assert.deepEqual(f.direct,[]);
});
