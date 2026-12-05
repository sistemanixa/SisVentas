'use strict';
const Manifest=require('./purchase-scalar-manifest');
const {isDeepStrictEqual:same}=require('node:util');
const COST_FIELDS=new Set(['costoUnitarioAntesPreparacion','costoUnitarioPresupuestado','costoTotalPresupuestado','cantidadCompraReal','costoRealCompraAcumulado','costoTotalCompra','costoUnitarioCompra','ultimoCostoCompraReal','proveedorCompraReal','proveedorCompraRealKey','origenCompra','proveedorCompra','proveedorCompraKey','precioAcordadoCompra','monedaCompra','cotizacionCompra','costoUnitarioUSD','compraExteriorAplicada']);
const SALE_FIELDS=new Set(['costoTotal','margenPct','compraEstado','conciliacionCompraActualizadaEn','conciliacionCompraActualizadaPor','aplicacionExteriorId']);
const NESTED={preparacionCompra:new Set(['cantidadStock','costoStockUnitario','cantidadComprar','costoCompraUnitario']),compraExteriorAplicada:new Set(['origen','proveedor','proveedorKey','cantidad','cantidadStock','cantidadPendiente','precioUnitarioUSD','cotizacion'])};
const fail=()=>Object.assign(new Error('La corrección de compra intenta cambiar otros datos de la venta.'),{code:'SV_PURCHASE_SALE_DELTA',statusCode:409});
const plain=v=>v!==null&&typeof v==='object'&&Object.getPrototypeOf(v)===Object.prototype;
function scalarDiff(path,before,after,out){
  if(same(before,after))return;
  const beforeObject=before!==null&&typeof before==='object',afterObject=after!==null&&typeof after==='object';
  if(beforeObject||afterObject){
    if(before!==undefined&&!beforeObject||after!==undefined&&!afterObject)throw fail();
    if(beforeObject&&!Array.isArray(before)&&!plain(before)||afterObject&&!Array.isArray(after)&&!plain(after))throw fail();
    const keys=new Set([...Object.keys(before||{}),...Object.keys(after||{})]);
    for(const key of [...keys].sort())scalarDiff(path+'/'+key,before?.[key],after?.[key],out);
    return;
  }
  if(after===undefined||after===null)out.push({path,present:false});
  else out.push({path,present:true,value:after});
}
function sale({saleKey,before,after,maxTargets=512}){
  if(![512,4096].includes(maxTargets))throw fail();
  if(!plain(before)||!plain(after)||!Array.isArray(before.items)||!Array.isArray(after.items)||before.items.length!==after.items.length)throw fail();
  const path='sisventas/ventas/'+saleKey,out=[];
  for(const key of new Set([...Object.keys(before),...Object.keys(after)])){
    if(same(before[key],after[key]))continue;
    if(key==='items'){
      before.items.forEach((row,index)=>{
        const next=after.items[index];if(!plain(row)||!plain(next))throw fail();
        for(const field of new Set([...Object.keys(row),...Object.keys(next)])){
          if(same(row[field],next[field]))continue;
          if(NESTED[field]){
            for(const value of [row[field],next[field]])if(value!=null&&(!plain(value)||Object.keys(value).some(key=>!NESTED[field].has(key))||Object.values(value).some(v=>typeof v==='object'||typeof v==='number'&&(!Number.isFinite(v)||v<0))))throw fail();
            scalarDiff(path+'/items/'+index+'/'+field,row[field],next[field],out);continue;
          }
          if(!COST_FIELDS.has(field))throw fail();
          if(next[field]!==undefined&&next[field]!==null&&typeof next[field]==='object')throw fail();
          if(typeof next[field]==='number'&&(!Number.isFinite(next[field])||next[field]<0))throw fail();
          scalarDiff(path+'/items/'+index+'/'+field,row[field],next[field],out);
        }
      });
    }else{
      if(!SALE_FIELDS.has(key))throw fail();
      if(key==='costoTotal'&&(!Number.isFinite(after[key])||after[key]<0))throw fail();
      scalarDiff(path+'/'+key,before[key],after[key],out);
    }
  }
  if(out.length)Manifest.targets(out,false,maxTargets);
  return out;
}
module.exports=Object.freeze({sale});
