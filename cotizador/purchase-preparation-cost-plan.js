'use strict';
const Money=require('./commercial-models/commercial-money.v1'),Costs=require('./sale-cost-correction');
const num=v=>Number.isFinite(Number(v))?Math.max(0,Number(v)):0;
const copy=v=>structuredClone(v);
function applySaleCosts(sale,rows,rate,costOfItem,income){
    const next=copy(sale),items=next.items||[];
    rows.forEach(r=>{
      if(r.destination==='stock'||r.purchaseExcluded===true)return;
      const index=Number(String(r.sourceLine??String(r.key||'').split('|')[1]??'').split(':').pop());
      const item=items[index],code=String(item?.cod||item?.codigo||'');
      if(!item||!r.code||code!==String(r.code))throw new Error('Cambió el detalle de la venta. Volvé a abrir la preparación.');
      const qty=num(item.qty??item.cantidad??item.cant);
      if(!qty||qty!==num(r.needed))throw new Error('Cambió la cantidad de la venta. Volvé a abrir la preparación.');
      if(num(item.cantidadCompraReal)>0)throw new Error('El producto ya tiene una recepción registrada. Revisá la compra antes de cambiar su costo.');
      if(r.method!=='stock'&&(!r.providerKey||!(num(r.agreed)>0)))throw new Error('Faltan proveedor o precio acordado: '+r.code);
      if(r.method==='exterior'&&!(num(rate)>0))throw new Error('Falta la cotización del dólar para actualizar la venta.');
      const original=num(item.costoUnitarioAntesPreparacion??item.costoCompraAnterior??item.costoUnitarioPresupuestado??(costOfItem(item)/qty));
      const purchased=r.method==='stock'?0:r.requestedQty==null?Math.max(0,qty-num(r.existing)):num(r.requestedQty);
      if(purchased+num(r.existing)>qty)throw new Error('La cantidad supera lo necesario para la venta. Agregá el excedente como extra para stock.');
      const existing=qty-purchased;
      const unit=r.unitCostARS!=null&&r.unitCostARS!==''?num(r.unitCostARS):r.method==='exterior'?num(r.agreed)*num(rate):num(r.agreed);
      if(r.method!=='stock'&&!(unit>0))throw new Error('Falta el costo final acordado: '+r.code);
      item.costoUnitarioAntesPreparacion=original;
      item.preparacionCompra={cantidadStock:existing,costoStockUnitario:original,cantidadComprar:purchased,costoCompraUnitario:unit};
      item.costoTotalCompra=Money.sum([Money.product(existing,original),Money.product(qty-existing,unit)]);
      item.costoUnitarioCompra=item.costoTotalCompra/qty;
      delete item.costoUnitarioUSD;
      item.proveedorCompra=r.method==='stock'?'Stock disponible':r.provider;
      item.proveedorCompraKey=r.method==='stock'?'':r.providerKey;
      item.origenCompra=r.method==='exterior'?'Exterior':r.method==='stock'?'Stock':'Local';
      if(r.method==='exterior')item.compraExteriorAplicada={origen:'preparacion',proveedor:r.provider,proveedorKey:r.providerKey,cantidad:purchased,cantidadStock:num(r.existing),cantidadPendiente:Math.max(0,qty-purchased-num(r.existing)),precioUnitarioUSD:num(r.agreed),cotizacion:num(rate)};
      else delete item.compraExteriorAplicada;
      item.precioAcordadoCompra=r.method==='stock'?original:num(r.agreed);
      item.monedaCompra=r.method==='exterior'?'USD':'ARS';
      item.cotizacionCompra=r.method==='exterior'?num(rate):1;
    });
    next.costoTotal=items.reduce((sum,item)=>sum+num(costOfItem(item)),0);
    const revenue=num(income(next));next.margenPct=revenue?(revenue-next.costoTotal)/revenue*100:0;
    return next;
  }
function plan({sale,rows,rate}){
 if(!sale||!Array.isArray(sale.items)||!Array.isArray(rows)||rows.length>100)throw Error('La preparación requiere revisión.');
 const used=new Set();
 for(const row of rows){
  if(row.purchaseExcluded===true||row.destination==='stock')continue;
  const index=Number(String(row.sourceLine??String(row.key||'').split('|')[1]??'').split(':').pop());
  if(!Number.isSafeInteger(index)||index<0||used.has(index)||!['local','stock','exterior'].includes(row.method))throw Error('La línea de compra es ambigua.');used.add(index);
  for(const field of ['needed','existing','requestedQty','agreed','unitCostARS'])if(row[field]!=null&&row[field]!==''&&(!Number.isFinite(Number(row[field]))||Number(row[field])<0))throw Error('Hay una cantidad o un costo inválido.');
 }
 return applySaleCosts(sale,rows,rate,item=>{const unit=Costs.unit(item),quantity=Number(item.qty??item.cantidad??item.cant);if(unit===null||!Number.isFinite(unit)||unit<0||!Number.isFinite(quantity)||quantity<=0)throw Error('Falta el costo original del material.');return Money.product(unit,quantity);},record=>{const subtotal=Number(record.subtotal),total=Number(record.total??record.totalVenta),iva=record.conIva===false?0:Number(record.iva??0);if(subtotal>0)return subtotal;if(!Number.isFinite(total)||!Number.isFinite(iva)||total<iva)throw Error('Falta la base comercial de la venta.');return Money.sum([total,-iva]);});
}
module.exports=Object.freeze({plan});
