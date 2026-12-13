'use strict';
// Test driver for genuine Runtime/Core. Not the instantaneous UI event handler.
const Legacy=require('./restored-picker-fixture.cjs'),{C}=Legacy;
function fixture(options={}){
 const f=Legacy.fixture(options),plainChoose=f.choose;
 f.chooseInstant=plainChoose;
 f.choose=async row=>{
  if(f.contractPending)return {status:'ignored'};
  const budget=!!row.tr.closest('#pp-body'),currency=()=>budget?f.c._pptoMonedaActual:f.c._ventaMonedaActual,initial=currency(),body=row.tr.parentElement;
  const capture=f.c._svProductSelectionScope(row.tr,()=>f.c.tienePermiso(budget?'presupuestos.crear':'ventas.crear'),()=>String((budget?f.c._pptoEditandoFbKey:f.c._ventaEditandoFbKey)||'new'),()=>row.tr.parentElement===body&&currency()===initial);
  const candidate={productKey:'P',code:'P-1',name:'Producto verificado',unit:'Unidad',indicativeQuote:options.shown||{amount:139,currency:initial,basis:'unit-sale'}};
  const handle=f.c.SVProductSelector.openLegacySelection({consumer:budget?'presupuesto':'venta',candidate,captureContext:capture,getContext:()=>({documentId:'fixture',currency:currency(),operation:'create'}),onAdd:item=>f.c._svApplyVerifiedProductRow(row.tr,item,initial)});
  f.c._svLegacySelection=handle;f.contractPending=true;
  try{let result=await handle.select();while(result.status==='review'){if(!await f.c.svConfirm('Revisar producto/precio vigente'))return {status:'cancelled'};result=await handle.acceptReview(result.reviewRef);}return result;}
  catch(error){f.c.notify(error.message);return {status:'error',error};}
  finally{handle.close();if(f.c._svLegacySelection===handle)f.c._svLegacySelection=null;f.contractPending=false;}
 };
 return f;
}
module.exports={fixture,C};
