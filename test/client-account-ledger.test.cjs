'use strict';
const{test}=require('node:test'),assert=require('node:assert/strict'),Projection=require('../cotizador/client-account-projection'),Ledger=require('../cotizador/client-account-ledger');
async function fixture(sales,payments){const built=await Projection.build({sales,payments,customers:{clients:{c:{}},index:{},structures:{}},owner:()=> 'u',generation:'ledger-fake'}),account=built.patch[Projection.ROOT+'/records/all/'+Projection.hash('client:c')],sources=kind=>Object.entries(built.patch).filter(([p])=>p.startsWith(Projection.ROOT+'/sources/'+kind+'/')).map(([,row])=>row);return{account,sales:sources('sales'),payments:sources('payments')};}
test('complete extract paginates 121 sales without reconciliation inventions and preserves cent balances',async()=>{const sales=Object.fromEntries(Array.from({length:121},(_,i)=>['s'+i,{id:'V'+i,total:1.01,clienteFbKey:'c',fecha:'2026-11-01'}])),input=await fixture(sales,{}),before=structuredClone(input),ledger=Ledger.build(input);assert.equal(ledger.balanceCents,12221);const a=Ledger.page(ledger),b=Ledger.page(ledger,{cursor:a.cursor}),c=Ledger.page(ledger,{cursor:b.cursor});assert.equal(a.rows.length,50);assert.equal(b.rows.length,50);assert.equal(c.rows.length,21);assert.equal(c.closingCents,12221);assert.equal(b.rows[0].openingCents,a.rows.at(-1).balanceCents);assert.deepEqual(input,before);});
test('date filtering carries complete prior balance rather than a total over the visible page',async()=>{const input=await fixture({s:{id:'V',total:100,clienteFbKey:'c',fecha:'2026-09-01'}},{p:{ventaFbKey:'s',monto:20,fecha:'2026-10-01'},q:{ventaFbKey:'s',monto:30,fecha:'2026-11-01'}}),view=Ledger.page(Ledger.build(input),{from:'2026-11-01',to:'2026-11-30'});assert.equal(view.openingCents,8000);assert.equal(view.closingCents,5000);assert.equal(view.rows.length,1);});
test('grouped payment retains exact original member keys and receipt availability',async()=>{const input=await fixture({s:{id:'V',total:100,clienteFbKey:'c'}},{p:{ventaFbKey:'s',monto:10.1,fecha:'2026-11-01',medio:'Transferencia',comprobanteRef:'document'},q:{ventaFbKey:'s',monto:20.2,fecha:'2026-11-01',medio:'Transferencia'}}),ledger=Ledger.build(input),row=ledger.movements.find(row=>row.kind==='payment');assert.deepEqual(row.paymentKeys,['p','q']);assert.equal(row.creditCents,3030);assert.equal(row.hasReceipt,true);assert.equal(ledger.balanceCents,6970);});
test('receipt navigation includes only members that actually have a document',async()=>{const input=await fixture({s:{total:100,clienteFbKey:'c'}},{p:{ventaFbKey:'s',monto:10,fecha:'2026-11-01',comprobanteRef:'file'},q:{ventaFbKey:'s',monto:20,fecha:'2026-11-01'}}),row=Ledger.build(input).movements.find(row=>row.kind==='payment');assert.deepEqual(row.paymentKeys,['p','q']);assert.deepEqual(row.receiptPaymentKeys,['p']);assert.equal(row.creditCents,3000);});
test('legacy known paid amount is labelled without inventing a payment or receipt; annulled globals do not revive it',async()=>{const source={s:{total:100,totalPagado:100,clienteFbKey:'c'}};let ledger=Ledger.build(await fixture(source,{}));assert.equal(ledger.movements.find(row=>row.legacy).creditCents,10000);assert.deepEqual(ledger.movements.find(row=>row.legacy).paymentKeys,[]);ledger=Ledger.build(await fixture(source,{p:{ventaFbKey:'s',monto:100,anulado:true}}));assert.equal(ledger.paidCents,0);assert.equal(ledger.movements.length,1);});
test('overpayment and refund preserve actual amounts separately from the portion applied to sale',async()=>{const input=await fixture({s:{total:100,clienteFbKey:'c'}},{p:{ventaFbKey:'s',monto:120,fecha:'2026-10-01'},q:{ventaFbKey:'s',monto:-30,fecha:'2026-11-01'}}),ledger=Ledger.build(input),rows=ledger.movements.filter(row=>row.kind==='payment');assert.equal(ledger.paidCents,9000);assert.equal(rows[0].originalCents,12000);assert.equal(rows[0].creditCents,10000);assert.equal(rows[1].originalCents,-3000);assert.equal(rows[1].creditCents,-1000);assert.equal(ledger.balanceCents,1000);});
test('missing members fail closed, unknown dates stay unknown, cancelled sales never add account debt',async()=>{const input=await fixture({s:{total:100,clienteFbKey:'c'},x:{total:50,clienteFbKey:'c',anulada:true}},{});assert.throws(()=>Ledger.build({...input,sales:input.sales.slice(0,1)}));const ledger=Ledger.build(input);assert.equal(ledger.movements.length,1);assert.equal(ledger.unknownDates,1);assert.equal(ledger.movements[0].date,'');assert.equal(ledger.balanceCents,10000);});

test('conciliación anual: pagos de diciembre y enero, dos cierres y último centavo',async()=>{
 const c={SVCommercialMoney:require('../js/core/commercial-money.v1')};c.window=c;
 require('./helpers/app-functions.cjs').load(c,['_cajaCentavos','_cajaSaldoDatos']);
 const statement=require('../cotizador/client-account-statement').statementPage;
 const sales={sale:{id:'V-FICTICIA',total:121.01,clienteFbKey:'c',fecha:'2025-12-30'}};
 const payments={p:{ventaFbKey:'sale',monto:100.10,fecha:'2025-12-31'},q:{ventaFbKey:'sale',monto:20.90,fecha:'2026-01-01'},r:{ventaFbKey:'sale',monto:0.01,fecha:'2026-01-01'}};
 const days=[{A:{apertura:2.10,ingresos:100.10},cierres:{z:{saldoCalculado:102.2}},A_movs:{p:{monto:100.10}}},
             {A:{apertura:102.20,ingresos:20.90},B:{ingresos:0.01},cierres:{k:{saldoCalculado:123.11}},B_movs:{r:{monto:0.01}}}];
 const before=structuredClone({sales,payments,days});
 const actor={role:'admin',uid:'a',canReadAccounts:true};
 for(const rows of [payments,Object.fromEntries(Object.entries(payments).reverse())]){
  const ledger=Ledger.build(await fixture(sales,rows));
  const [dec,jan]=['2025-12','2026-01'].map(m=>statement(ledger,{actor,from:m+'-01',to:m+'-31'}));
  assert.deepEqual([dec.openingCents,dec.closingCents,jan.openingCents,jan.closingCents],[0,2091,2091,0]);
  const closing=days.map(day=>c._cajaCentavos(c._cajaSaldoDatos(day,'all').amount));
  assert.deepEqual(closing,[10220,12311]);
  assert.deepEqual([dec,jan].map(v=>v.rows.reduce((n,m)=>n+m.creditCents,0)),[closing[0]-210,closing[1]-closing[0]]);
  assert.equal(c._cajaSaldoDatos(days[1].A,'personal').amount,123.10);
  assert.equal(jan.rows.length,1);
 }
 assert.deepEqual({sales,payments,days},before);
});
