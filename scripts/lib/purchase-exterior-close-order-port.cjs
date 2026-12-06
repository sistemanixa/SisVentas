'use strict';
// Trusted offline expression compiler. No Rules tree installation or source grant.
const and=xs=>'('+xs.join(' && ')+')',or=xs=>'('+xs.join(' || ')+')',c=(n,p)=>n+'.child('+JSON.stringify(p)+')',v=(n,p)=>c(n,p)+'.val()';
const idx=(n,max=999)=>and([n+'.isNumber()',n+'.val() >= 0',n+'.val() <= '+max,n+'.val() % 1 === 0']);
const safe=(n,positive=false,max=9007199254740991)=>and([idx(n,max),positive?n+'.val() > 0':'true']);
const validKey=n=>and([n+'.isString()',n+'.val().matches(/^[-A-Za-z0-9_]{1,160}$/)',...['constructor','prototype','__proto__'].map(k=>n+'.val() !== '+JSON.stringify(k))]);
// Unicode literals are generated offline. RTDB regex does not interpret JS \u escapes.
const urlUnicode=String.fromCharCode(0x0009,0x000b,0x000c,0x0020,0x00a0,0x1680,0x2000)+'-'+String.fromCharCode(0x200a,0x202f,0x205f,0x3000,0xfeff);
function urlPolicy(node){
 if(typeof node!=='string'||!node.trim())throw Error('Missing URL snapshot expression');
 const pattern='/^[hH][tT][tT][pP][sS]?:\\/\\/[^\\/@?#'+urlUnicode+']+([\\/?#].*)?$/';
 const noLines=[0x000a,0x000d,0x2028,0x2029].map(code=>'!'+node+'.val().contains("\\u'+code.toString(16).padStart(4,'0')+'")');
 return and([node+'.isString()',node+'.val().length <= 4096',node+'.val().matches('+pattern+')',...noLines]);
}

function context(input){
 const x={};for(const key of ['post','intent','receipt','record','target','sourceOld','sourceNew','relative','domain','key']){if(typeof input?.[key]!=='string'||!input[key].trim())throw Error('Missing order compiler expression: '+key);x[key]=input[key];}
 const {post,intent,receipt,record,target,sourceNew}=x;
 // Optional only for trusted compiler placements on the actual receipt order
 // node (or its line grandparent). Client data never selects this expression.
 const groupExpression=input.groupExpression;
 if(groupExpression!==undefined&&(typeof groupExpression!=='string'||!groupExpression.trim()||groupExpression.length>4096))throw Error('Invalid order group snapshot expression');
 x.order=sourceNew;x.row=groupExpression===undefined?receipt+".child('orders').child("+v(record,'orderSlot')+" + '')":groupExpression;
 x.first=x.row+".child('lines/0')";x.firstPrice=receipt+".child('closingPrices').child("+v(x.first,'priceSlot')+" + '')";
 x.snapshot=post+".child('sv_purchase_exterior_drafts').child("+v(intent,'listKey')+").child('simulator')";
 x.draft=post+".child('sv_purchase_exterior_drafts').child("+v(intent,'listKey')+')';
 x.chosen=price=>'('+c(price,'ventaKey')+'.exists() ? '+x.snapshot+".child('rows').child("+v(price,'index')+" + '') : "+x.snapshot+".child('extras').child("+v(price,'extraIndex')+" + ''))";
 x.firstChosen=x.chosen(x.firstPrice);x.provider="root.child('sisventas/proveedores').child("+v(x.firstChosen,'providerKey')+')';
 return x;
}
const postRootLink=x=>x.post+".child('sisventas/listas_materiales').child("+v(x.intent,'listKey')+").child('ordenesIds').child("+v(x.row,'slot')+" + '').val() === "+x.key;
function group(input){
 const x=context(input),{intent,receipt,record,sourceOld,order,row,first,firstPrice,firstChosen,provider,draft}=x,actor=v(intent,'actorUid'),op=v(intent,'operationId'),sale=c(firstPrice,'ventaKey')+'.exists()',oldSale="root.child('sisventas/ventas').child("+v(firstPrice,'ventaKey')+" + '')",last=row+".child('lines').child("+v(row,'lastLineSlot')+" + '')";
 return and([
  x.domain+" === 'ordenes'",'!'+sourceOld+'.exists()',v(record,'beforePresent')+' === false',v(record,'beforeRevision')+' === 0',idx(c(record,'orderSlot'),63),
  row+'.exists()',v(row,'slot')+' === '+v(record,'orderSlot'),v(row,'recordSlot')+' === '+v(record,'slot'),v(row,'orderKey')+' === '+x.key,v(row,'path')+' === '+v(record,'path'),
  x.key+" === 'ext_' + "+op+" + '_' + "+v(row,'slot'),safe(c(row,'itemsCount'),true,1000),v(row,'lastLineSlot')+' === '+v(row,'itemsCount')+' - 1',v(first,'slot')+' === 0',v(last,'slot')+' === '+v(row,'lastLineSlot'),
  safe(c(row,'quantityMicro'),true),safe(c(row,'lotCents'),true,900719925474),v(last,'prefixQuantityMicro')+' === '+v(row,'quantityMicro'),v(last,'prefixLotCents')+' === '+v(row,'lotCents'),
  idx(c(first,'priceSlot'),999),v(firstPrice,'slot')+' === '+v(first,'priceSlot'),v(firstPrice,'orderSlot')+' === '+v(row,'slot'),v(firstPrice,'orderItemIndex')+' === 0',
  v(draft,'status')+" === 'committed'",v(draft,'operationId')+' === '+op,v(draft,'revision')+' === '+v(intent,'draft/afterRevision'),
  validKey(c(firstChosen,'providerKey')),v(row,'providerKey')+' === '+v(firstChosen,'providerKey'),provider+'.exists()',v(provider,'activo')+' !== false',c(provider,'nombre')+'.isString()',v(firstChosen,'provider')+' === '+v(provider,'nombre'),
  order+'.hasChildren('+JSON.stringify(['numero','origen','listaMaterialesId','proveedorKey','proveedor','items','estado','fecha','ts','recibidoEn','usuario','moneda','total','monto','totalRealRecibido','totalPresupuestadoRecibido','diferenciaCompra','proveedorFinalResumen','recepciones'])+')',
  postRootLink(x),v(order,'numero')+' === '+x.key,v(order,'listaMaterialesId')+' === '+v(intent,'listKey'),v(order,'estado')+" === 'recibida'",v(order,'moneda')+" === 'ARS'",v(order,'usuario')+' === '+actor,
  v(order,'proveedorKey')+' === '+v(firstChosen,'providerKey'),v(order,'proveedor')+' === '+v(provider,'nombre'),v(order,'proveedorFinalResumen')+' === '+v(provider,'nombre'),
  ...['total','monto','totalRealRecibido','totalPresupuestadoRecibido'].map(p=>v(order,p)+' === '+v(row,'lotCents')+' / 100'),v(order,'diferenciaCompra')+' === 0',
  idx(c(receipt,'stamp'),9007199254740991),v(receipt,'stamp')+' >= now - 60000',v(receipt,'stamp')+' <= now',v(order,'ts')+' === '+v(receipt,'stamp'),v(order,'recibidoEn')+' === '+v(order,'ts'),c(order,'fecha')+'.isString()',v(order,'fecha')+'.matches(/^\\d{4}-\\d{2}-\\d{2}$/)',
  v(order,'recepciones/0/id')+' === '+op,v(order,'recepciones/0/usuario')+' === '+actor,v(order,'recepciones/0/ts')+' === '+v(order,'ts'),
  or([and([sale,v(order,'origen')+" === 'venta'",v(order,'ventaFbKey')+' === '+v(firstPrice,'ventaKey'),v(order,'listaOrigenId')+' === '+v(firstPrice,'sourceListId'),idx(c(row,'sourceListOrderIndex'),63),x.post+".child('sisventas/listas_materiales').child("+v(firstPrice,'sourceListId')+").child('ordenesIds').child("+v(row,'sourceListOrderIndex')+" + '').val() === "+x.key,x.post+".child('sisventas/ventas').child("+v(firstPrice,'ventaKey')+").child('ordenesCompraIds').child("+v(row,'sourceListOrderIndex')+" + '').val() === "+x.key,v(order,'ventaId')+' === ('+c(oldSale,'id')+'.exists() ? '+v(oldSale,'id')+" : '')",v(order,'cliente')+' === ('+c(oldSale,'cliente')+'.exists() ? '+v(oldSale,'cliente')+" : '')"]),and(['!'+sale,v(order,'origen')+" === 'extra_stock'",...['ventaFbKey','ventaId','cliente','listaOrigenId'].map(p=>'!'+c(order,p)+'.exists()')])])
 ]);
}
function predicate(input){
 const x=context(input),{post,intent,receipt,record,target,relative,order,row,firstPrice}=x;
 const price=receipt+".child('closingPrices').child("+v(target,'lineSlot')+" + '')",chosen=x.chosen(price),sale=c(price,'ventaKey')+'.exists()',line=row+".child('lines').child("+v(price,'orderItemIndex')+" + '')",item=order+".child('items').child("+v(price,'orderItemIndex')+" + '')",received=order+".child('recepciones/0/items').child("+v(price,'orderItemIndex')+" + '')";
 const material="root.child('sisventas/listas_materiales').child("+v(price,'sourceListId')+").child('items').child("+v(price,'materialIndex')+" + '')",label='('+sale+' ? '+material+' : '+chosen+')',provider="root.child('sisventas/proveedores').child("+v(chosen,'providerKey')+')';
 const qty='('+v(price,'receivedDecimal/n')+' / '+v(price,'receivedDecimal/d')+')',unit='('+v(price,'lotCents')+' / 100 / '+qty+')';
 const itemPath="'items/' + "+v(price,'orderItemIndex')+" + '/'",receiptPath="'recepciones/0/items/' + "+v(price,'orderItemIndex')+" + '/'";
 const field=(base,p,expected)=>and([relative+' === '+base+' + '+JSON.stringify(p),v(target,'value')+' === '+expected]);
 const it=(p,expected)=>field(itemPath,p,expected),rc=(p,expected)=>field(receiptPath,p,expected);
 const headers=['numero','origen','listaMaterialesId','proveedorKey','proveedor','estado','fecha','ts','recibidoEn','usuario','moneda','total','monto','totalRealRecibido','totalPresupuestadoRecibido','diferenciaCompra','proveedorFinalResumen','ventaFbKey','ventaId','cliente','listaOrigenId','recepciones/0/id','recepciones/0/ts','recepciones/0/usuario'];
 const historic=c(material,'proveedorKey')+'.val() === '+v(chosen,'providerKey')+' && '+c(material,'proveedorUrl')+'.exists()';
 const choice=c(material,'proveedores')+'.child('+v(price,'providerChoiceIndex')+" + '')";
 const safeUrl=urlPolicy;
 const providerUrl=and([sale,or([and([historic,c(material,'proveedorUrl')+'.isString()',v(material,'proveedorUrl')+'.length <= 4096',it('proveedorUrl',v(material,'proveedorUrl'))]),and(['!('+historic+')',idx(c(price,'providerChoiceIndex'),999),v(choice,'proveedorKey')+' === '+v(chosen,'providerKey'),safeUrl(c(choice,'url')),it('proveedorUrl',v(choice,'url'))])])]);
 const stringDefault=(node,a,b,fallback)=>'('+c(node,a)+'.exists() && '+v(node,a)+" !== '' ? "+v(node,a)+(b?' : '+c(node,b)+'.exists() && '+v(node,b)+" !== '' ? "+v(node,b):'')+' : '+JSON.stringify(fallback)+')';
 const cases=[it('productoKey',v(price,'productKey')),it('codigo','('+sale+' ? ('+c(material,'codigo')+'.exists() ? '+v(material,'codigo')+' : '+v(material,'cod')+') : '+v(chosen,'code')+") + ''"),it('descripcion',stringDefault(label,'descripcion','description','')),it('unidad',stringDefault(label,'unidad',null,'Unidad')),
  ...['cantidadOrdenada','cantidadRecibida','cantidadCostoReal'].map(p=>it(p,qty)),...['costoUnitario','costoUnitarioPresupuestado','costoUnitarioReal','ultimoCostoReal'].map(p=>it(p,unit)),...['costoRealAcumulado','subtotal'].map(p=>it(p,v(price,'lotCents')+' / 100')),it('proveedorFinal',v(provider,'nombre')),it('proveedorFinalKey',v(chosen,'providerKey')),it('destino','('+sale+" ? 'venta' : 'stock')"),
  and([sale,or([it('sourceLine',v(price,'sourceIndex')),it('sourceSaleQty',v(price,'neededDecimal/n')+' / '+v(price,'neededDecimal/d')),it('sourceOriginalUnit',v(price,'originalUnitDecimal/n')+' / '+v(price,'originalUnitDecimal/d'))])]),providerUrl,
  rc('index',v(price,'orderItemIndex')),rc('cantidad',qty),rc('costoUnitarioReal',unit),rc('proveedor',v(provider,'nombre')),rc('proveedorKey',v(chosen,'providerKey'))];
 const receivedMicro='('+v(price,'receivedDecimal/n')+' * (1000000 / '+v(price,'receivedDecimal/d')+'))';
 const prefixGuard=or([and([v(line,'slot')+' === 0','!'+c(line,'previousSlot')+'.exists()',v(line,'prefixLotCents')+' === '+v(price,'lotCents'),v(line,'prefixQuantityMicro')+' === '+receivedMicro]),and([v(line,'slot')+' > 0',v(line,'previousSlot')+' === '+v(line,'slot')+' - 1',v(line,'prefixLotCents')+' === '+row+".child('lines').child("+v(line,'previousSlot')+" + '').child('prefixLotCents').val() + "+v(price,'lotCents'),v(line,'prefixQuantityMicro')+' === '+row+".child('lines').child("+v(line,'previousSlot')+" + '').child('prefixQuantityMicro').val() + "+receivedMicro])]);
 const detail=and([idx(c(target,'lineSlot'),999),v(price,'slot')+' === '+v(target,'lineSlot'),idx(c(price,'orderItemIndex'),999),v(price,'orderItemIndex')+' < '+v(row,'itemsCount'),v(price,'orderSlot')+' === '+v(record,'orderSlot'),v(line,'slot')+' === '+v(price,'orderItemIndex'),v(line,'orderItemIndex')+' === '+v(price,'orderItemIndex'),v(line,'priceSlot')+' === '+v(price,'slot'),prefixGuard,
  v(price,'received')+' === '+qty,v(price,'received')+' > 0',safe(c(price,'lotCents'),true,900719925474),v(chosen,'providerKey')+' === '+v(row,'providerKey'),v(chosen,'provider')+' === '+v(provider,'nombre'),v(provider,'activo')+' !== false',v(chosen,'productKey')+' === '+v(price,'productKey'),v(chosen,'qty')+' === '+qty,
  or([and([sale,v(price,'ventaKey')+' === '+v(firstPrice,'ventaKey'),v(price,'sourceListId')+' === '+v(firstPrice,'sourceListId'),v(material,'productoKey')+' === '+v(price,'productKey'),or([v(material,'linea')+' === '+v(price,'sourceIndex'),v(material,'linea')+' === '+v(price,'sourceIndex')+" + ''"]),v(material,'esManoDeObra')+' !== true']),and(['!'+sale,'!'+c(firstPrice,'ventaKey')+'.exists()'])]),or(cases)]);
 return and([group(input),v(target,'present')+' === true',v(target,'value')+' === '+order+'.child('+relative+').val()',or([or(headers.map(p=>relative+' === '+JSON.stringify(p))),detail])]);
}

// Required by the receipt's complete line chain, independent of which scalar
// targets exist. The record proof separately requires group(ctx).
function line(input,priceExpression){
 const x=context(input);if(typeof priceExpression!=='string'||!priceExpression.trim())throw Error('Missing price snapshot expression');
 const p=priceExpression,{row,receipt,intent,order}=x,chosen=x.chosen(p),sale=c(p,'ventaKey')+'.exists()',slot=v(p,'orderItemIndex'),proof=row+".child('lines').child("+slot+" + '')",item=order+".child('items').child("+slot+" + '')",received=order+".child('recepciones/0/items').child("+slot+" + '')";
 const material="root.child('sisventas/listas_materiales').child("+v(p,'sourceListId')+").child('items').child("+v(p,'materialIndex')+" + '')",label='('+sale+' ? '+material+' : '+chosen+')',provider="root.child('sisventas/proveedores').child("+v(chosen,'providerKey')+')';
 const qty='('+v(p,'receivedDecimal/n')+' / '+v(p,'receivedDecimal/d')+')',qMicro='('+v(p,'receivedDecimal/n')+' * (1000000 / '+v(p,'receivedDecimal/d')+'))',unit='('+v(p,'lotCents')+' / 100 / '+qty+')';
 const fallback=(node,a,b,last)=>'('+c(node,a)+'.exists() && '+v(node,a)+" !== '' ? "+v(node,a)+(b?' : '+c(node,b)+'.exists() && '+v(node,b)+" !== '' ? "+v(node,b):'')+' : '+JSON.stringify(last)+')';
 const expected={productoKey:v(p,'productKey'),codigo:'('+sale+' ? ('+c(material,'codigo')+'.exists() ? '+v(material,'codigo')+' : '+v(material,'cod')+') : '+v(chosen,'code')+") + ''",descripcion:fallback(label,'descripcion','description',''),unidad:fallback(label,'unidad',null,'Unidad'),cantidadOrdenada:qty,cantidadRecibida:qty,cantidadCostoReal:qty,costoUnitario:unit,costoUnitarioPresupuestado:unit,costoRealAcumulado:v(p,'lotCents')+' / 100',costoUnitarioReal:unit,ultimoCostoReal:unit,proveedorFinal:v(provider,'nombre'),proveedorFinalKey:v(chosen,'providerKey'),subtotal:v(p,'lotCents')+' / 100',destino:'('+sale+" ? 'venta' : 'stock')"};
 const expectedReceipt={index:slot,cantidad:qty,costoUnitarioReal:unit,proveedor:v(provider,'nombre'),proveedorKey:v(chosen,'providerKey')};
 const historic=and([sale,v(material,'proveedorKey')+' === '+v(chosen,'providerKey'),c(material,'proveedorUrl')+'.exists()']),choice=c(material,'proveedores')+'.child('+v(p,'providerChoiceIndex')+" + '')";
 const url=or([and([historic,c(material,'proveedorUrl')+'.isString()',v(material,'proveedorUrl')+'.length <= 4096',v(item,'proveedorUrl')+' === '+v(material,'proveedorUrl')]),and(['!'+historic,or([and([c(p,'providerChoiceIndex')+'.exists()',sale,idx(c(p,'providerChoiceIndex'),999),v(choice,'proveedorKey')+' === '+v(chosen,'providerKey'),urlPolicy(c(choice,'url')),v(item,'proveedorUrl')+' === '+v(choice,'url')]),and(['!'+c(p,'providerChoiceIndex')+'.exists()','!'+c(item,'proveedorUrl')+'.exists()'])])])]);
 const previous=row+".child('lines').child("+v(proof,'previousSlot')+" + '')";
 return and([
  x.domain+" === 'ordenes'",'!'+x.sourceOld+'.exists()',v(row,'slot')+' === '+v(p,'orderSlot'),v(row,'recordSlot')+' === '+v(x.record,'slot'),v(row,'orderKey')+' === '+x.key,
  idx(c(p,'orderItemIndex'),999),slot+' < '+v(row,'itemsCount'),v(proof,'slot')+' === '+slot,v(proof,'orderItemIndex')+' === '+slot,v(proof,'priceSlot')+' === '+v(p,'slot'),
  safe(c(p,'receivedDecimal/n'),true),safe(c(p,'receivedDecimal/d'),true,1000000),'1000000 % '+v(p,'receivedDecimal/d')+' === 0',qMicro+' <= 9007199254740991',v(p,'received')+' === '+qty,qty+' > 0',safe(c(p,'lotCents'),true,900719925474),
  safe(c(proof,'prefixQuantityMicro'),true),safe(c(proof,'prefixLotCents'),true),or([and([slot+' === 0','!'+c(proof,'previousSlot')+'.exists()',v(proof,'prefixQuantityMicro')+' === '+qMicro,v(proof,'prefixLotCents')+' === '+v(p,'lotCents')]),and([slot+' > 0',v(proof,'previousSlot')+' === '+slot+' - 1',v(proof,'prefixQuantityMicro')+' === '+v(previous,'prefixQuantityMicro')+' + '+qMicro,v(proof,'prefixLotCents')+' === '+v(previous,'prefixLotCents')+' + '+v(p,'lotCents')])]),
  v(chosen,'providerKey')+' === '+v(row,'providerKey'),v(chosen,'provider')+' === '+v(provider,'nombre'),provider+'.exists()',v(provider,'activo')+' !== false',v(chosen,'productKey')+' === '+v(p,'productKey'),v(chosen,'qty')+' === '+qty,or([v(chosen,'method')+" === 'local'",v(chosen,'method')+" === 'exterior'"]),
  item+'.hasChildren('+JSON.stringify(Object.keys(expected))+')',...Object.entries(expected).map(([field,value])=>v(item,field)+' === '+value),received+'.hasChildren('+JSON.stringify(Object.keys(expectedReceipt))+')',...Object.entries(expectedReceipt).map(([field,value])=>v(received,field)+' === '+value),
  or([and([sale,v(p,'ventaKey')+' === '+v(x.firstPrice,'ventaKey'),v(p,'sourceListId')+' === '+v(x.firstPrice,'sourceListId'),v(material,'productoKey')+' === '+v(p,'productKey'),v(material,'esManoDeObra')+' !== true',or([v(material,'linea')+' === '+v(p,'sourceIndex'),v(material,'linea')+' === '+v(p,'sourceIndex')+" + ''"]),v(item,'sourceLine')+' === '+v(p,'sourceIndex'),v(item,'sourceSaleQty')+' === '+v(p,'neededDecimal/n')+' / '+v(p,'neededDecimal/d'),v(item,'sourceOriginalUnit')+' === '+v(p,'originalUnitDecimal/n')+' / '+v(p,'originalUnitDecimal/d')]),and(['!'+sale,'!'+c(x.firstPrice,'ventaKey')+'.exists()',...['sourceLine','sourceSaleQty','sourceOriginalUnit'].map(field=>'!'+c(item,field)+'.exists()')])]),url
 ]);
}

// Optimized target reference ONLY when the same fresh immutable receipt forces
// group(ctx) on every order record AND line(ctx,price) on EVERY order line.
// This does not replace either validator and must never be a source grant alone.
function leafReference(input){
 const x=context(input),{receipt,record,target,relative,order,row}=x,price=receipt+".child('closingPrices').child("+v(target,'lineSlot')+" + '')",proof=row+".child('lines').child("+v(price,'orderItemIndex')+" + '')";
 const headers=['numero','origen','listaMaterialesId','proveedorKey','proveedor','estado','fecha','ts','recibidoEn','usuario','moneda','total','monto','totalRealRecibido','totalPresupuestadoRecibido','diferenciaCompra','proveedorFinalResumen','ventaFbKey','ventaId','cliente','listaOrigenId','recepciones/0/id','recepciones/0/ts','recepciones/0/usuario'];
 const itemFields='productoKey|codigo|descripcion|unidad|cantidadOrdenada|cantidadRecibida|cantidadCostoReal|costoUnitario|costoUnitarioPresupuestado|costoRealAcumulado|costoUnitarioReal|ultimoCostoReal|proveedorFinal|proveedorFinalKey|subtotal|destino|sourceLine|sourceSaleQty|sourceOriginalUnit|proveedorUrl';
 return and([x.domain+" === 'ordenes'",'!'+x.sourceOld+'.exists()',idx(c(record,'orderSlot'),63),v(row,'slot')+' === '+v(record,'orderSlot'),v(row,'recordSlot')+' === '+v(record,'slot'),v(row,'orderKey')+' === '+x.key,v(row,'path')+' === '+v(record,'path'),v(target,'present')+' === true',v(target,'value')+' === '+order+'.child('+relative+').val()',or([
  and(['!'+c(target,'lineSlot')+'.exists()',or(headers.map(p=>relative+' === '+JSON.stringify(p)))]),
  and([idx(c(target,'lineSlot'),999),v(price,'slot')+' === '+v(target,'lineSlot'),v(price,'orderSlot')+' === '+v(record,'orderSlot'),idx(c(price,'orderItemIndex'),999),v(price,'orderItemIndex')+' < '+v(row,'itemsCount'),v(proof,'slot')+' === '+v(price,'orderItemIndex'),v(proof,'orderItemIndex')+' === '+v(price,'orderItemIndex'),v(proof,'priceSlot')+' === '+v(price,'slot'),or([
   and([relative+'.matches(/^items\\/(0|[1-9][0-9]*)\\/('+itemFields+')$/)',relative+".beginsWith('items/' + "+v(price,'orderItemIndex')+" + '/')"]),
   and([relative+'.matches(/^recepciones\\/0\\/items\\/(0|[1-9][0-9]*)\\/(index|cantidad|costoUnitarioReal|proveedor|proveedorKey)$/)',relative+".beginsWith('recepciones/0/items/' + "+v(price,'orderItemIndex')+" + '/')"])
  ])])
 ])]);
}
module.exports=Object.freeze({predicate,group,line,leafReference,urlPolicy});
