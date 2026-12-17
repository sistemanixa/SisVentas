'use strict';
// No deducir una clave técnica a partir de un número, nombre ni fecha.
const present=v=>v!==undefined&&v!==null&&v!=='';
const fields=['presupuestoFbKey','pptoFbKey','presupuestoKey'];
const evidence=ot=>fields.some(k=>present(ot[k]))||present(ot.conversionId);
const fail=()=>Object.assign(Error('Revisá el origen de la OT y su venta.'),{statusCode:409,code:'SV_OT_STOCK_ORIGIN'});
function verify(ot,sale){
 if(!sale||typeof sale!=='object'||Array.isArray(sale)||present(ot.ventaKey)&&ot.ventaKey!==ot.ventaFbKey)throw fail();
 if(present(ot.conversionId)&&ot.conversionId!==sale.conversionId)throw fail();
 const refs=row=>fields.map(k=>row[k]).filter(present);
 const source=refs(ot),target=refs(sale);
 if(source.length&&(!target.length||[...source,...target].some(k=>typeof k!=='string'||k!==source[0])))throw fail();
}
// La asignación antigua no debe modificar un corte con certificado de stock conjunto.
function legacy(row){
 if(row&&(Object.hasOwn(row,'stockFlowRevision')||Object.hasOwn(row,'stockTransition')))
  throw Object.assign(Error('El movimiento requiere el circuito de stock de esta OT.'),{statusCode:409,code:'SV_OT_STOCK_MODEL'});
}
module.exports={verify,evidence,legacy};
