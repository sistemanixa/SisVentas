'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const P=require('../js/core/private-finance-pdf');
function run(line,change={}){
 const m={concept:'Tienda',current:12,total:12,date:'2026-12-24',kind:'Cuota',page:1,amount:12345,currency:'ARS',...change};
 const reading={fields:{close:{value:'2026-12-10',original:'10/12/2026'}},movements:[m]};
 return P.calendar(P.reconcileEvidence(reading,P.statementEvidence([line])),'2026-12-16').movements[0];
}
for(const d of ['24-Dic-25','24-12-25','24/12/2025']){
 test('Última cuota conserva el año impreso '+d,()=>{
  const row=run(d+' * TIENDA 12/12 000001 123,45');
  assert.equal(row.date,'2025-12-24');
  assert.equal(row.dateEvidence.date,row.date);
  assert.equal(row.amount,12345);
 });
}
test('No atribuir evidencia ambigua o de otra cuota',()=>{
 const line='24-Dic-25 TIENDA 12/12 000001 123,45';
 for(const change of [{page:2},{current:11},{total:15},{amount:10000},{concept:'Otra'}])assert.equal(run(line,change).dateEvidence,undefined);
 assert.equal(run(line+'\n'+line).dateEvidence,undefined);
});
