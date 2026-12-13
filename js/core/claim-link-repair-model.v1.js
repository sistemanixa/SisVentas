(function(root,factory){'use strict';if(typeof module==='object'&&module.exports)module.exports=factory(require('./stock-model-digest'));else root.SVClaimLinkRepair=Object.freeze({create:factory});})(typeof globalThis==='object'?globalThis:this,function create(Images){
 'use strict';
 const fail=m=>Object.assign(Error(m),{code:'SV_CLAIM_LINK_REVIEW',statusCode:409}),key=v=>typeof v==='string'&&/^[^.#$\[\]/\x00-\x1f\x7f]{1,128}$/.test(v)&&!['__proto__','prototype','constructor'].includes(v),present=v=>v!==undefined&&v!==null&&v!=='';
 function snapshot(name,k,row,expected){if(!key(k)||!row||typeof row!=='object'||Array.isArray(row)||row._svListSummary||row._svPagedSummary||row.eliminado===true||row.anulado===true||row.anulada===true||(row.fbKey!=null&&row.fbKey!==k)||Images.sourceDigest(row)!==expected)throw fail('Cambió el original de '+name+'.');}
 function aliases(row,names,accepted,required=false){const refs=names.filter(n=>present(row[n])).map(n=>String(row[n]).trim());if(required&&!refs.length||refs.some(v=>!accepted.includes(v)))throw fail('Los vínculos existentes no identifican el mismo reclamo, venta y OT.');return refs.length>0;}
 function plan({claimKey,claim,expectedClaimHash,otKey,ot,expectedOTHash,saleKey,sale,expectedSaleHash}){
  snapshot('reclamo',claimKey,claim,expectedClaimHash);snapshot('OT',otKey,ot,expectedOTHash);snapshot('venta',saleKey,sale,expectedSaleHash);
  const claimIds=[claimKey,claim.id,claim.numero].filter(present).map(v=>String(v).trim()),otIds=[otKey,ot.id,ot.numero].filter(present).map(v=>String(v).trim()),saleIds=[saleKey,sale.id,sale.numero].filter(present).map(v=>String(v).trim());
  aliases(ot,['reclamoKey','reclamoFbKey','reclamoFBKey','reclamoId'],claimIds,true);
  const saleRef=aliases(sale,['reclamoKey','reclamoFbKey','reclamoFBKey','reclamoId'],claimIds);
  aliases(claim,['otKey','otFbKey'],[otKey]);aliases(claim,['otId','otNumero'],otIds);aliases(claim,['ventaKey','ventaFbKey'],[saleKey]);aliases(claim,['ventaId','ventaNumero'],saleIds);
  const otSaleRef=aliases(ot,['ventaFbKey','ventaKey'],[saleKey]);aliases(ot,['ventaId','venta'],saleIds);
  if(!saleRef&&!otSaleRef)throw fail('La venta seleccionada no tiene un vínculo técnico verificable con esta OT o reclamo.');
  aliases(sale,['otKey','otFbKey','ordenTrabajoKey','ordenTrabajoFbKey'],[otKey]);aliases(sale,['otId','otNumero','ordenTrabajoId','ot'],otIds);
  const patch={},source='sisventas/reclamos/'+claimKey,order='sisventas/ordenes_trabajo/'+otKey,sold='sisventas/ventas/'+saleKey;
  function set(path,row,field,value){if(row[field]!==value)patch[path+'/'+field]=value;}
  const claimNumber=claim.id||claim.numero||claimKey,orderNumber=ot.id||ot.numero||'',saleNumber=sale.id||sale.numero||'';
  for(const[field,value]of Object.entries({otKey,otId:orderNumber,otNumero:orderNumber,ventaKey:saleKey,ventaFbKey:saleKey,ventaId:sale.id||''}))set(source,claim,field,value);
  for(const[field,value]of Object.entries({reclamoKey:claimKey,reclamoFbKey:claimKey,reclamoId:claimNumber,ventaId:saleNumber,venta:saleNumber,ventaFbKey:saleKey,ventaKey:saleKey}))set(order,ot,field,value);
  for(const[field,value]of Object.entries({reclamoKey:claimKey,reclamoFbKey:claimKey,reclamoId:claimNumber}))set(sold,sale,field,value);
  return{kind:'repair-claim-links',claimKey,otKey,saleKey,patch,conditions:[{path:source,expectedHash:expectedClaimHash},{path:order,expectedHash:expectedOTHash},{path:sold,expectedHash:expectedSaleHash}],physicalDelta:0,requiresAtomicProjection:true,alreadyLinked:Object.keys(patch).length===0};
 }
 return Object.freeze({create,plan});
});
