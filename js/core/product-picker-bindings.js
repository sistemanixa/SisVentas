(function(root){
  'use strict';
  const keys=(value,names)=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).every(key=>names.includes(key));
  const text=value=>typeof value==='string'&&value.trim().length>0&&value.length<=160;
  const tech=value=>text(value)&&/^[A-Za-z0-9_-]+$/.test(value)&&!['constructor','prototype','__proto__'].includes(value);
  function manual(item,detail,providerKey,offerKey){
    if(!keys(detail,['providerKey'])||!tech(providerKey)||detail.providerKey!==providerKey||
      (item.selection.offerKey!==undefined&&!tech(item.selection.offerKey))||
      (offerKey!==undefined&&item.selection.offerKey!==offerKey)||(item.quote!==null&&(!item.quote||item.quote.currency!=='ARS')))throw new Error('El costo del proveedor no está verificado.');
    const cost=item.quote===null?null:Number(item.quote.amount);
    if(cost!==null&&(!Number.isFinite(cost)||cost<0))throw new Error('Costo inválido.');
    return {productoKey:item.selection.productKey,codigo:item.code,descripcion:item.name,unidad:item.unit,cantidadOrdenada:1,cantidadRecibida:0,costoUnitario:cost};
  }
  function localReference(value){
    if(value===null)return null;
    if(!keys(value,['amount','currency','providerKey','providerName','priceDate'])||value.currency!=='ARS'||
      typeof value.amount!=='number'||!Number.isFinite(value.amount)||value.amount<=0||!tech(value.providerKey)||
      !text(value.providerName)||(value.priceDate!==null&&(typeof value.priceDate!=='string'||value.priceDate.length>32)))throw new Error('Referencia local inválida.');
    return {amount:value.amount,currency:'ARS',basis:'current',providerKey:value.providerKey,provider:value.providerName,...(value.priceDate===null?{}:{priceDate:value.priceDate})};
  }
  function offerLink(value){
    if(value===null)return null;
    if(typeof value!=='string'||value.length>2048||/[\s\\]/.test(value))throw new Error('Enlace de oferta inválido.');
    let url;try{url=new URL(value);}catch(_){throw new Error('Enlace de oferta inválido.');}
    if(!['http:','https:'].includes(url.protocol)||url.username||url.password)throw new Error('Enlace de oferta inválido.');
    return url.href;
  }
  function exterior(item,detail){
    if(!keys(detail,['providerKey','providerName','method','priceDate','converted','localReference','offerLink','offerCode'])||!tech(detail.providerKey)||!text(detail.providerName)||
      !['local','exterior'].includes(detail.method)||(detail.priceDate!==null&&(typeof detail.priceDate!=='string'||detail.priceDate.length>32))||
      typeof detail.converted!=='boolean'||!item.quote||item.quote.currency!==(detail.method==='exterior'?'USD':'ARS')||
      !tech(item.selection.offerKey)||!(detail.offerCode===null||text(detail.offerCode)))throw new Error('La oferta del proveedor no está verificada.');
    const amount=Number(item.quote.amount);
    if(!Number.isFinite(amount)||amount<=0)throw new Error('Costo de oferta inválido.');
    return {productKey:item.selection.productKey,code:item.code,description:item.name,providerKey:detail.providerKey,provider:detail.providerName,
      method:detail.method,destination:'stock',include:detail.method==='exterior',qty:1,agreed:amount,manualPrice:false,
      offerKey:item.selection.offerKey,offerLink:offerLink(detail.offerLink),offerCode:detail.offerCode,localReference:localReference(detail.localReference),
      reference:{amount,currency:item.quote.currency,provider:detail.providerName,providerKey:detail.providerKey,...(detail.priceDate===null?{}:{date:detail.priceDate}),converted:detail.converted}};
  }
  function documentWarranty(warranty){
    if(!keys(warranty,['state','months','start','serialRequired'])||
      !['si','no','sin_definir'].includes(warranty.state))throw new Error('El comprobante requiere precio y garantía verificados.');
    if(warranty.state==='si'&&(!Number.isSafeInteger(warranty.months)||warranty.months<1||warranty.months>120||!['entrega','instalacion'].includes(warranty.start)||typeof warranty.serialRequired!=='boolean')||
      warranty.state!=='si'&&Object.keys(warranty).length!==1)throw new Error('Garantía inválida.');
    return {...warranty};
  }
  function documentLine(item,detail,currency){
    if(!keys(detail,['warranty'])||!item.quote||item.quote.currency!==currency)throw new Error('El comprobante requiere precio y garantía verificados.');
    const warranty=documentWarranty(detail.warranty);
    const unitPrice=Number(item.quote.amount);
    if(!Number.isFinite(unitPrice)||unitPrice<=0)throw new Error('Precio de comprobante inválido.');
    return {id:item.selection.productKey,code:item.code,name:item.name,qty:1,unitPrice,warranty,serials:[]};
  }
  function distributorList(item,detail,currency){
    if(!keys(detail,['providerReference'])||!item.quote||item.quote.currency!==currency)throw new Error('El precio público no está verificado.');
    const publicPrice=Number(item.quote.amount);
    if(!Number.isFinite(publicPrice)||publicPrice<=0)throw new Error('Precio público inválido.');
    const reference=detail.providerReference;
    if(reference!==null&&(!keys(reference,['amount','currency','providerKey','providerName','priceDate'])||
      reference.currency!=='USD'||!Number.isFinite(reference.amount)||reference.amount<=0||
      !tech(reference.providerKey)||!text(reference.providerName)||(reference.priceDate!==null&&(typeof reference.priceDate!=='string'||reference.priceDate.length>32))))throw new Error('Referencia del proveedor inválida.');
    return {productKey:item.selection.productKey,code:item.code,name:item.name,unit:item.unit,
      agreedPublicPrice:{amount:publicPrice,currency},providerReference:reference&&{...reference}};
  }
  function itemType(_item,detail,expected){
    if(!keys(detail,['itemType'])||!['product','labor'].includes(detail.itemType)||
      (expected!==undefined&&detail.itemType!==expected))throw new Error('El tipo de ítem no coincide con la selección.');
    return {itemType:detail.itemType};
  }
  const api={manual,exterior,distributorList,documentLine,documentWarranty,itemType};
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.SVProductPickerBindings=api;
})(typeof window==='object'?window:globalThis);
