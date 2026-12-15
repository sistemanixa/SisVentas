'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{createRequire}=require('node:module');
async function fixture(){const file=require.resolve('./commercial-payment-commission-crossflow.test.cjs'),code=fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n'),end=code.indexOf('for(const missing of');assert(end>0);const box={require:createRequire(file),module:{exports:{}},structuredClone};vm.runInNewContext(code.slice(0,end)+';module.exports={fixture};',box);return box.module.exports.fixture(false);}
test('V4-06/05 dos cobradores compiten por último centavo y generan una sola comisión canónica',async()=>{
 const f=await fixture(),a={uid:'u',claims:{uid:'u',name:'Operador A ficticio'}},b={uid:'synthetic_b',claims:{uid:'synthetic_b',name:'Operador B ficticio'}};
 f.state.sv_chat_roles.synthetic_b={...structuredClone(f.state.sv_chat_roles.u),nombre:'Operador B ficticio'};
 const source=structuredClone(f.get('sisventas/ventas/v')),commissionsBefore=structuredClone(f.get('sisventas/comisiones'));
 await f.payments.execute(a,f.command('partial-9999',99.99));assert.equal((await f.generate()).status,'pendiente_cobro');assert.equal(Object.keys(f.get('sisventas/gastos')||{}).length,0);
 const bodies=[f.command('last-cent-A',0.01),f.command('last-cent-B',0.01)];
 const outcomes=await Promise.allSettled([f.payments.execute(a,bodies[0]),f.payments.execute(b,bodies[1])]);
 const accepted=outcomes.map((r,i)=>r.status==='fulfilled'?i:-1).filter(i=>i>=0);assert.equal(accepted.length,1);const winner=accepted[0];assert.equal(outcomes[1-winner].status,'rejected');
 const payments=f.get('sisventas/pagos');assert.equal(Object.keys(payments).length,2);assert.equal(Object.values(payments).reduce((n,p)=>n+Math.round(p.monto*100),0),10000);assert.equal(f.get('sisventas/ventas/v/estadoPago'),'pago_total');assert.equal(f.get('sisventas/ventas/v/totalPagado'),100);
 const winningReceipt=structuredClone(f.get('sv_labor_receipts/'+bodies[winner].id));assert(winningReceipt);assert.equal(winningReceipt.actorUid,[a,b][winner].uid);assert.equal(f.get('sv_labor_receipts/'+bodies[1-winner].id),null);
 const commits=f.commits.length;await f.payments.execute([a,b][winner],structuredClone(bodies[winner]));assert.equal(f.commits.length,commits);assert.deepEqual(f.get('sv_labor_receipts/'+bodies[winner].id),winningReceipt);
 const first=await f.generate();assert.equal(first.status,'generada');const generated=structuredClone(f.get('sisventas/gastos'));assert.equal(Object.keys(generated).length,1);assert.equal(Object.values(generated)[0].monto,25);assert.equal(Object.values(generated)[0].empleadoId||Object.values(generated)[0].empleadoFbKey,'e');
 await f.generate();assert.deepEqual(f.get('sisventas/gastos'),generated);assert.deepEqual(f.get('sisventas/pagos'),payments);assert.deepEqual(f.get('sisventas/comisiones'),commissionsBefore);
 for(const key of ['total','subtotal','iva','items','responsableUid','empleadoFbKey'])assert.deepEqual(f.get('sisventas/ventas/v')[key],source[key],key);
});
