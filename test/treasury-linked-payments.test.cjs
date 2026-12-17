'use strict';
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {load}=require('./helpers/app-functions.cjs');
function ledger(g,m=[]){
 const c={gastosData:[g],movsEmpData:m,_gastosPagosCache:new WeakMap(),document:{addEventListener(){},getElementById(){return null;}}};
 c.window=c;load(c,['_gastoPagosArray','pagoGastoEstaAnulado']);
 vm.runInContext(fs.readFileSync('js/modules/treasury.js','utf8'),c);
 return c;
}
test('voided receipts are never revived from stale paid summary',()=>{
 const g={fbKey:'g',monto:100,montoPagado:100,estado:'pagado',pagos:{p:{monto:100,anulado:true}}};
 a.equal(ledger(g)._tesoreriaPagos().length,0);
});
for(const array of [true,false])test('treasury binds actual receipt after void, preserves batch and excludes mirrored payment '+array,()=>{
 const p={ts:2,monto:35,lotePagoKey:'batch',comprobante:{nombre:'second'}},old={ts:1,monto:66,estado:'anulado'};
 const g={fbKey:'g',pagos:array?[old,p]:{new:p,old}},m={fbKey:'m',gastoKey:'g',pagos:g.pagos};
 const before=structuredClone(g),c=ledger(g,[m]),rows=c._tesoreriaPagos();
 a.equal(rows.length,1);a.equal(rows[0].loteId,'batch');
 a.equal(c._gastoPagosArray(g)[rows[0]._idx].comprobante.nombre,'second');a.deepEqual(g,before);
});
