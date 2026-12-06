'use strict';
// Arithmetic/source bindings for receipt.closingPrices entries. No write grant.
const N=require('./purchase-exterior-close-number-rules.cjs');
const c=(s,k)=>s+".child('"+k+"')",v=(s,k)=>c(s,k)+'.val()';
const and=xs=>'('+xs.map(x=>'('+x+')').join(' && ')+')',or=xs=>'('+xs.map(x=>'('+x+')').join(' || ')+')';
const aliases=['qty','cantidad','cant'],coordinates=['productoKey','productoId','pid','fbKeyProducto','productoFbKey','productKey'];
const unitFields=['costoUnitarioAntesPreparacion','costoCompraAnterior','costoUnitarioPresupuestado','costoUnitarioCompra','costoUnitario','costoCompra'];
function originalUnit(source){return unitFields.reduceRight((rest,name)=>'('+c(source,name)+'.exists() && '+v(source,name)+" !== '' ? "+c(source,name)+' : '+rest+')',c(source,'costoCompra'));}
const zero=source=>or([source+'.val() === 0',and([source+'.isString()',source+'.val().matches(/^0([.]0{1,6})?$/)'])]);
function numericEqual(actual,raw){
 const text='('+actual+".val() + '')",forms=[raw+'.val() === '+text];
 for(let z=1;z<=6;z++)forms.push(and([actual+'.val() % 1 === 0',raw+'.val() === '+text+' + '+JSON.stringify('.'+'0'.repeat(z))]));
 for(let z=1;z<=5;z++)forms.push(and([actual+'.val() % 1 !== 0',raw+'.val() === '+text+' + '+JSON.stringify('0'.repeat(z))]));
 return and([actual+'.isNumber()',actual+'.val() >= 0',actual+'.val() <= 1000000000000',or([and([raw+'.isNumber()',actual+'.val() === '+raw+'.val()']),and([raw+'.isString()',raw+'.val().matches(/^(0|[1-9][0-9]*)([.][0-9]{1,6})?$/)',or(forms)])])]);
}
function quantities({price,sourceLine,material,row}){
 const needed=c(price,'neededDecimal'),existing=c(price,'existingDecimal'),received=c(price,'receivedDecimal');
 const codeOf=s=>'('+c(s,'codigo')+'.exists() ? '+c(s,'codigo')+' : '+c(s,'cod')+')';
 return and([N.complete(needed,existing,received),N.fromSource(needed,c(material,'cantidadNecesaria')),
  or(aliases.map(name=>c(sourceLine,name)+'.exists()')),
  ...aliases.map(name=>or(['!'+c(sourceLine,name)+'.exists()',N.fromSource(needed,c(sourceLine,name))])),
  N.fromSource(existing,c(row,'existing')),N.fromSource(received,c(row,'qty')),N.fromSource(needed,c(row,'needed')),
  v(price,'existing')+' === '+v(existing,'n')+' / '+v(existing,'d'),v(price,'received')+' === '+v(received,'n')+' / '+v(received,'d'),
  or(coordinates.map(name=>and([c(sourceLine,name)+'.exists()',v(sourceLine,name)+" !== ''"]))),
  ...coordinates.map(name=>or(['!'+c(sourceLine,name)+'.exists()',v(sourceLine,name)+" === ''",v(sourceLine,name)+' === '+v(price,'productKey')])),
  v(material,'productoKey')+' === '+v(price,'productKey'),v(row,'productKey')+' === '+v(price,'productKey'),
  codeOf(sourceLine)+'.exists()',codeOf(material)+'.exists()',codeOf(sourceLine)+".val() + '' === "+codeOf(material)+".val() + ''",v(row,'code')+" + '' === "+codeOf(material)+".val() + ''",
  or([v(material,'linea')+' === '+v(price,'lineIndex'),v(material,'linea')+' === '+v(price,'lineIndex')+" + ''"]),
  or([v(row,'sourceLine')+' === '+v(price,'lineIndex'),v(row,'sourceLine')+' === '+v(price,'lineIndex')+" + ''",v(row,'sourceLine')+' === '+v(price,'sourceListId')+" + ':' + "+v(price,'lineIndex')]),
  or([v(row,'sourceListId')+' === '+v(price,'sourceListId'),'!'+c(row,'sourceListId')+'.exists()']),
  c(material,'esManoDeObra')+'.val() !== true',c(row,'purchaseExcluded')+'.val() !== true',
  or(['!'+c(sourceLine,'cantidadCompraReal')+'.exists()',zero(c(sourceLine,'cantidadCompraReal'))]),'!'+c(sourceLine,'compraExteriorAplicada')+'.exists()','!'+c(sourceLine,'preparacionCompra')+'.exists()',
  or([and([v(row,'method')+" === 'stock'",v(received,'n')+' === 0']),v(row,'method')+" === 'local'",v(row,'method')+" === 'exterior'"])
 ]);
}
function excluded({price,material,row}){
 return and([v(price,'excluded')+' === true',or([and(['!'+c(price,'index')+'.exists()',v(material,'incluir')+' === false']),and([c(price,'index')+'.exists()',v(row,'purchaseExcluded')+' === true',zero(c(row,'existing')),zero(c(row,'qty'))])]),
  ...['existingDecimal','receivedDecimal','neededDecimal','stockCostCents','lotCents','inventorySlot','orderSlot','saleSlot','assignmentSlot'].map(name=>'!'+c(price,name)+'.exists()')]);
}
function receivedSale({price,sourceLine,afterLine,row}){
 const e=c(price,'existingDecimal'),r=c(price,'receivedDecimal'),q=c(price,'neededDecimal'),unit=c(price,'originalUnitDecimal'),stock=c(price,'stockCostCents'),lot=c(price,'lotCents'),historic=originalUnit(sourceLine);
 const actual='('+lot+'.val() / 100 / ('+v(r,'n')+' / '+v(r,'d')+'))',sum='('+stock+'.val() + '+lot+'.val())',numerator='('+sum+' * '+v(q,'d')+')',den=v(q,'n'),rem='('+numerator+' % '+den+')',half='(('+den+' - ('+den+' % 2)) / 2 + ('+den+' % 2))',quotient='(('+numerator+' - '+rem+') / '+den+' + ('+rem+' >= '+half+' ? 1 : 0))';
 return and([N.fromSource(unit,historic),N.historicalStockCost(e,unit,stock),N.declaredLot(lot,r),N.combinedLineCost(stock,lot,c(afterLine,'costoTotalCompra')),
  or([v(e,'n')+' === 0',and([v(sourceLine,'comisionCostoHistoricoPendiente')+' !== true',or([v(unit,'n')+' > 0',v(sourceLine,'costoVersion')+' === 1',and([v(sourceLine,'costoOrigen')+" === 'correccion_manual_autorizada'",v(sourceLine,'costoUnitarioCompra')+' === 0'])])])]),
  sum+' <= '+N.MAX+' / '+v(q,'d'),v(afterLine,'costoUnitarioCompra')+' === '+quotient+' / 100',
  v(afterLine,'costoVersion')+' === 1',v(afterLine,'cantidadCompraReal')+' === '+v(price,'received'),v(afterLine,'costoRealCompraAcumulado')+' === '+lot+'.val() / 100',v(afterLine,'ultimoCostoCompraReal')+' === '+actual,
  v(afterLine,'preparacionCompra/cantidadStock')+' === '+v(price,'existing'),v(afterLine,'preparacionCompra/cantidadComprar')+' === '+v(price,'received'),v(afterLine,'preparacionCompra/costoStockUnitario')+' === '+v(unit,'n')+' / '+v(unit,'d'),v(afterLine,'preparacionCompra/costoCompraUnitario')+' === '+actual,
  v(afterLine,'costoUnitarioAntesPreparacion')+' === ('+c(sourceLine,'costoUnitarioAntesPreparacion')+'.exists() ? '+v(sourceLine,'costoUnitarioAntesPreparacion')+' : '+historic+'.val())',
  ...['proveedorCompra','proveedorCompraReal'].map(name=>v(afterLine,name)+' === '+v(row,'provider')),
  ...['proveedorCompraKey','proveedorCompraRealKey'].map(name=>v(afterLine,name)+' === '+v(row,'providerKey')),
  v(afterLine,'origenCompra')+' === ('+v(row,'method')+" === 'exterior' ? 'Exterior' : 'Local')",v(afterLine,'monedaCompra')+' === ('+v(row,'method')+" === 'exterior' ? 'USD' : 'ARS')",
  numericEqual(c(afterLine,'precioAcordadoCompra'),c(row,'agreed')),c(afterLine,'cotizacionCompra')+'.isNumber()',v(afterLine,'cotizacionCompra')+' > 0',v(afterLine,'cotizacionCompra')+' <= 1000000000000',
  or([and([v(row,'method')+" !== 'exterior'",v(afterLine,'cotizacionCompra')+' === 1','!'+c(afterLine,'compraExteriorAplicada')+'.exists()']),and([v(row,'method')+" === 'exterior'",v(afterLine,'compraExteriorAplicada/origen')+" === 'recepcion'",v(afterLine,'compraExteriorAplicada/proveedor')+' === '+v(row,'provider'),v(afterLine,'compraExteriorAplicada/proveedorKey')+' === '+v(row,'providerKey'),v(afterLine,'compraExteriorAplicada/cantidad')+' === '+v(price,'received'),v(afterLine,'compraExteriorAplicada/cantidadStock')+' === '+v(price,'existing'),v(afterLine,'compraExteriorAplicada/cantidadPendiente')+' === 0',v(afterLine,'compraExteriorAplicada/precioUnitarioUSD')+' === '+v(afterLine,'precioAcordadoCompra'),v(afterLine,'compraExteriorAplicada/cotizacion')+' === '+v(afterLine,'cotizacionCompra')])])
 ]);
}
module.exports=Object.freeze({originalUnit,quantities,excluded,receivedSale,numericEqual});
