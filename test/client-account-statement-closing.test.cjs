'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),{functionSource}=require('./helpers/app-functions.cjs');
function setup(from='',to=''){const values={'cc-extracto-desde':from,'cc-extracto-hasta':to},ctx={document:{getElementById:id=>({value:values[id]||''})}};vm.createContext(ctx);for(const name of ['_ccTimestampFechaInput','_ccFechaInputLegible','_ccVistaExtractoFiltrada'])vm.runInContext(functionSource(name),ctx);return ctx;}
const ts=date=>new Date(date+'T12:00:00').getTime(),rows=()=>[{ts:ts('2026-08-31'),saldo:100},{ts:ts('2026-09-01'),saldo:140},{ts:ts('2026-09-01'),saldo:120},{ts:ts('2026-10-03'),saldo:180}];
for(const order of ['asc','desc']){
 const statement=()=>({ordenMovimientos:order,movimientos:order==='desc'?rows().reverse():rows()});
 test('closing follows chronological last movement without changing '+order+' presentation',()=>{const source=statement(),before=JSON.stringify(source),v=setup()._ccVistaExtractoFiltrada(source);a.equal(v.saldoFinal,180);a.equal(v.saldoAnterior,0);a.equal(JSON.stringify(v.movimientos),JSON.stringify(source.movimientos));a.equal(JSON.stringify(source),before);});
 test('filtered opening and closing preserve same-day ordering for '+order,()=>{const v=setup('2026-09-01','2026-09-30')._ccVistaExtractoFiltrada(statement());a.equal(v.saldoAnterior,100);a.equal(v.saldoFinal,120);a.equal(v.movimientos.length,2);});
 test('empty future period carries the actual previous balance for '+order,()=>{const v=setup('2099-01-01','2099-01-31')._ccVistaExtractoFiltrada(statement());a.equal(v.saldoAnterior,180);a.equal(v.saldoFinal,180);a.equal(v.movimientos.length,0);});
 test('historical end date does not use current balance for '+order,()=>{const v=setup('','2026-09-30')._ccVistaExtractoFiltrada(statement());a.equal(v.saldoFinal,120);});
}
test('empty account and invalid range keep existing behavior',()=>{a.equal(setup()._ccVistaExtractoFiltrada({movimientos:[]}).saldoFinal,0);a.equal(setup('2026-10-01','2026-09-01')._ccVistaExtractoFiltrada({movimientos:[]}).valido,false);});
