'use strict';
// Protected index metadata only. This predicate grants no writes or reads.
const MAX=9007199254740991;
function baseline({shape,graph,record,count,micro,maxItems=1000}) {
 if(!Number.isSafeInteger(maxItems)||maxItems<1)throw new TypeError('Invalid item limit');
 const child=(s,k)=>s+".child('"+k+"')", val=(s,k)=>child(s,k)+'.val()';
 const integer=(s,min,max)=>s+'.isNumber() && '+s+'.val() % 1 === 0 && '+s+'.val() >= '+min+' && '+s+'.val() <= '+max;
 return '('+[
 val(shape,'schema')+' === 1',val(shape,'domain')+" === 'ventas'",val(record,'domain')+" === 'ventas'",
 val(shape,'key')+' === '+val(record,'key'),val(shape,'path')+' === '+val(record,'path'),
 val(graph,'domain')+' === '+val(shape,'domain'),val(graph,'key')+' === '+val(shape,'key'),val(graph,'path')+' === '+val(shape,'path'),
 child(shape,'sourceHash')+'.isString()',val(shape,'sourceHash')+'.matches(/^[a-f0-9]{64}$/)',
 val(shape,'sourceHash')+' === '+val(graph,'sourceHash'),val(shape,'sourceHash')+' === '+val(record,'beforeSourceHash'),
 '(!'+child(shape,'sourceRevision')+'.exists() || ('+integer(child(shape,'sourceRevision'),0,MAX)+' && '+val(shape,'sourceRevision')+' === '+val(record,'beforeRevision')+'))',val(shape,'dense')+' === true',val(shape,'costPolicy')+" === 'sale-cost-micro-v1'",
 integer(child(shape,'itemsCount'),1,maxItems),integer(child(shape,'canonicalCostMicro'),0,MAX),
 count+'.isNumber()',count+'.val() === '+val(shape,'itemsCount'),micro+'.isNumber()',micro+'.val() === '+val(shape,'canonicalCostMicro')
 ].map(x=>'('+x+')').join(' && ')+')';
}
module.exports=Object.freeze({baseline});

