(function(root,factory){
 const api=factory(typeof module==='object'&&module.exports?require('./commercial-money.v1'):root.SVCommercialMoney);
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.SVStockCleanOTPatch=api;
})(globalThis,function(Money){
 'use strict';
 const key=value=>typeof value==='string'&&/^[-A-Za-z0-9_]{1,128}$/.test(value)&&!['__proto__','prototype','constructor'].includes(value);
 const access=value=>value===null||Number.isSafeInteger(value)&&value>=0||typeof value==='string'&&/^[0-9a-f]{48}$/.test(value);
 const timestamp=value=>Number.isSafeInteger(value)&&value>0||
  value&&typeof value==='object'&&Object.keys(value).length===1&&value['.sv']==='timestamp';
 const fields=Object.freeze({
  delivery:['entregada'],
  installation:['instalada','cantidadInstalada','enTecnico'],
  returnPending:['devueltaPendiente','enTecnico'],
  returnReceived:['devueltaPendiente','devuelta'],
  custody:['instalada','cantidadInstalada','devueltaPendiente','enTecnico','danada','faltante']
 });
 const buckets=['instalada','devueltaPendiente','devuelta','enTecnico','danada','faltante'];
 function classified(row){
  const values=buckets.map(k=>row[k]??0);
  return Number.isFinite(row.entregada)&&row.entregada>0&&values.every(v=>Number.isFinite(v)&&v>=0)&&
   Money.quantitySum([...values,-row.entregada])===0;
 }
 function status(row,complete){
  if(!complete)return 'pendiente';
  if(row.enTecnico)return 'en_tecnico';
  if(row.devueltaPendiente)return 'devolucion_pendiente';
  if(row.danada||row.faltante)return 'incidencia';
  if(row.devuelta)return row.instalada?'rendido':'devuelto';
  return 'instalado';
 }
 // The caller adds the established projections before issuing one SDK update.
 function build({model,operationId,otKey,original,inventory,kind,lines,cutId,authority,actorName,at,catalog={}}){
  if(!key(otKey)||!key(operationId)||!Object.hasOwn(fields,kind)||!original?.materiales)throw Error('La operación de stock no es válida.');
  if(original.eliminado===true&&kind==='delivery')throw Error('No se pueden entregar materiales en una OT archivada.');
  if(!key(cutId)||!key(authority?.uid)||!key(authority.role)||!Number.isSafeInteger(authority.permissionRevision)||
   authority.permissionRevision<0||!access(authority.accessVersion)){
   throw Error('Falta verificar la sesión y el corte de stock.');
  }
  const result=model.plan({operationId,otKey,expectedOTRevision:original.stockFlowRevision??0,
   kind,rows:Array.isArray(original.materiales)?Object.fromEntries(Object.entries(original.materiales)):original.materiales,
   stocks:Object.fromEntries(Object.entries(inventory||{}).map(([id,value])=>[id,{general:value.general,revision:value.stockFlowRevision??0}])),lines});
  const patch={},path='sisventas/ordenes_trabajo/'+otKey;
  patch[path+'/stockFlowRevision']=result.otRevision;
  const {uid,role,permissionRevision,accessVersion}=authority;
  if(kind==='delivery'&&!timestamp(at))throw Error('Falta verificar la fecha de la entrega.');
  patch[path+'/stockTransition']={...result.certificate,cutId,authority:{uid,role,permissionRevision,accessVersion},...(kind==='delivery'?{at}:{})};
  for(const [rowKey,row] of Object.entries(result.rows)){
   if(!key(rowKey))throw Error('No se pudo identificar el material.');
   for(const field of fields[kind]){
    if(Object.hasOwn(row,field)&&row[field]!==original.materiales[rowKey]?.[field]){
     patch[path+'/materiales/'+rowKey+'/'+field]=row[field];
    }
   }
  }
  for(const [sku,stock] of Object.entries(result.stocks)){
   if(!key(sku)||!Object.hasOwn(result.certificate.productSlots,sku))throw Error('No se pudo identificar el inventario.');
   const base='sisventas/inventario_operativo/'+sku;
   patch[base+'/general']=stock.general;
   patch[base+'/stockFlowRevision']=stock.revision;
   patch[base+'/stockTransition']={otKey,group:result.certificate.productSlots[sku],operationId};
  }
  if(kind==='delivery'){
   if(typeof original.id!=='string'||!original.id||typeof actorName!=='string'||!actorName.trim()||
    Object.hasOwn(original.remitosEntrega??{},operationId))throw Error('Faltan los datos del remito de entrega.');
   const receipt={id:operationId,numero:'RE-'+original.id+'-'+(Object.keys(original.remitosEntrega??{}).length+1),
    otId:original.id,fecha:at,entregadoPorUid:uid,entregadoPor:actorName,tecnico:original.tecnico||'',cliente:original.cliente||'',
    items:result.certificate.lines.map(({rowKey,group,qty})=>{
     const {productKey,denominator}=result.certificate.groups[group],quantity=qty/denominator;
     const row=original.materiales[rowKey],saleKey=row.destinoVenta==='nueva'?row.ventaDestinoFbKey:original.ventaFbKey,index=Number(rowKey);
     if(!Number.isSafeInteger(index)||index<0||String(index)!==rowKey)throw Error('El renglón del material requiere revisión.');
     return {index,codigo:row.cod||row.codigo||'',descripcion:row.desc||row.descripcion||'',cantidad:quantity,
      unidad:String(row.unidad||catalog[productKey]?.unidad||'unidades'),adicional:row.adicionalOT===true,productoKey:productKey,
      ...(typeof saleKey==='string'&&saleKey.length?{ventaFbKey:saleKey}:{})};
    })};
   patch[path+'/remitosEntrega/'+operationId]=receipt;
   patch[path+'/custodiaIniciada']=true;
   patch[path+'/custodiaRendida']=false;
   patch[path+'/custodiaTecnico']=original.tecnico||'';
   for(const {rowKey} of lines){
    const row=path+'/materiales/'+rowKey;
    Object.assign(patch,{[row+'/custodiaActiva']:true,[row+'/custodiaClasificada']:false,[row+'/entregadoEn']:at,
     [row+'/entregadoPor']:actorName,[row+'/entregadoA']:original.tecnico||''});
   }
  }
  if(kind==='custody'){
   if(!timestamp(at)||typeof actorName!=='string'||!actorName.trim())throw Error('Falta identificar al responsable o la fecha de rendición.');
   // Clasificar una devolución pendiente no equivale a recibirla físicamente.
   let complete=true;
   for(const [id,before] of Object.entries(original.materiales)){
    if(before?.esManoDeObra===true){
     if(Object.hasOwn(result.rows,id))throw Error('La mano de obra no admite rendición física.');
     continue;
    }
    const changed=Object.hasOwn(result.rows,id),row=changed?result.rows[id]:before;
    if(!row||row._recuperado||row.stockPendiente||!Number.isFinite(row.vendida)||row.vendida<=0){
     complete=false;
     continue;
    }
    const done=classified(row);
    if(changed){
     const prefix=path+'/materiales/'+id;
     patch[prefix+'/custodiaClasificada']=done;
     patch[prefix+'/estadoCustodia']=status(row,done);
    }
    if(row.custodiaActiva!==true||row.entregada!==row.vendida||!done)complete=false;
   }
   patch[path+'/custodiaRendida']=complete;
   if(complete){
    patch[path+'/custodiaIniciada']=true;
    patch[path+'/custodiaRendidaPor']=actorName;
    patch[path+'/custodiaRendidaEn']=at;
   }
  }
  // Physical fields are included by the OT list model. Leave documents and unrelated fields alone.
  const revision=original._svListRevision??0;
  if(original._svListSummary||!Number.isSafeInteger(revision)||revision<0||!Number.isSafeInteger(revision+1))
   throw Error('Revisá la versión del detalle de la OT.');
  patch[path+'/_svListRevision']=revision+1;
  patch[path+'/_svListOperation']=operationId;
  const mirror='sisventas/listados_resumen/ordenes_trabajo/'+otKey;
  for(const [field,value] of Object.entries(patch)){
   if(field.startsWith(path+'/'))patch[mirror+field.slice(path.length)]=structuredClone(value);
  }
  return patch;
 }
 return Object.freeze({build});
});
