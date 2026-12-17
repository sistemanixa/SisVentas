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
 // Only a single unclassified remito with its original transition can be reversed.
 // All amounts come from the persisted transition, never from the request.
 function undoTarget(ot,id,otKey){
  const c=ot?.stockTransition,r=ot?.remitosEntrega?.[id],item=r?.items?.[0];
  const g=c?.groups?.[0],line=c?.lines?.[0],s=g?.stock,d=g?.denominator;
  if(!key(id)||!key(otKey)||!ot?.materiales||ot.eliminado||ot.custodiaRendida||ot.custodiaIniciada!==true||
     !['pendiente','en_curso','en_proceso','asignada'].includes(ot.estado)||
     c?.schema!==1||c.kind!=='delivery'||c.operationId!==id||c.otKey!==otKey||ot._svListOperation!==id||
     !Number.isSafeInteger(c.afterOTRevision)||c.afterOTRevision!==ot.stockFlowRevision||
     !Number.isSafeInteger(c.beforeOTRevision)||c.beforeOTRevision<0||c.beforeOTRevision+1!==c.afterOTRevision||c.lineCount!==1||c.groupCount!==1||
     c.lines?.length!==1||c.groups?.length!==1||!s||!line||line.index!==0||line.group!==0||
     g.index!==0||g.first!==0||g.last!==0||line.operationId!==id||g.operationId!==id||
     !item||r.id!==id||r.otId!==ot.id||r.tecnico!==(ot.tecnico||'')||r.items.length!==1||
     !key(c.authority?.uid)||!Number.isSafeInteger(c.at)||c.at<=0||!r.numero||!r.entregadoPor||
     r.entregadoPorUid!==c.authority?.uid||r.fecha!==c.at||Object.keys(ot.remitosEntrega).length!==1||
     !Number.isSafeInteger(item.index)||item.index<0||String(item.index)!==line.rowKey||
     !key(g.productKey)||item.productoKey!==g.productKey||c.productSlots?.[g.productKey]!==0||
     c.rowSlots?.[line.rowKey]!==0||!Number.isSafeInteger(d)||!/^10{0,15}$/.test(String(d)))return;
  const row=ot.materiales?.[line.rowKey],qty=line.qty;
  if(!row||row.productoKey!==g.productKey||row.custodiaActiva!==true||row.custodiaClasificada||
     (row.destinoVenta==='nueva'?row.ventaDestinoFbKey:ot.ventaFbKey)!==item.ventaFbKey||
     row.stockRegistro||row.stockPendiente||row._recuperado||row.esManoDeObra||
     row.entregadoEn!==r.fecha||row.entregadoPor!==r.entregadoPor||row.entregadoA!==r.tecnico||
     ![qty,s.beforeGeneral,s.afterGeneral,line.before?.vendida].every(n=>Number.isSafeInteger(n)&&n>=0&&n<2**52)||
     !qty||qty!==line.prefix||qty!==g.total||qty!==line.after?.entregada||line.before.entregada!==0||
     line.after.vendida!==line.before.vendida||qty>line.before.vendida||line.before.vendida/d!==row.vendida||
     qty/d!==item.cantidad||row.entregada!==item.cantidad||s.afterGeneral!==Math.max(0,s.beforeGeneral-qty)||
     !Number.isSafeInteger(s.beforeRevision)||s.beforeRevision<0||s.afterRevision!==s.beforeRevision+1)return;
  for(const k of ['instalada','devuelta','devueltaPendiente','enTecnico','danada','faltante']){
   if((row[k]??0)!==0||line.before[k]!==0||line.after[k]!==0)return;
  }
  if((row.cantidadInstalada??0)!==0||Object.values(ot.materiales).some(m=>m!==row&&
     (!m||m.custodiaActiva||m.entregada||m.instalada||m.devuelta||m.devueltaPendiente||m.enTecnico||m.danada||m.faltante)))return;
  const net=s.beforeGeneral-s.afterGeneral;
  if(Object.hasOwn(s,'regularized')||Object.hasOwn(r,'ajustesStock')){
   const adj=r.ajustesStock?.[0];
   if(!Array.isArray(r.ajustesStock)||r.ajustesStock.length!==1||!adj||!s.regularized||
      s.regularized!==qty-net||adj.productoKey!==g.productKey||adj.entregado!==item.cantidad||
      adj.regularizado!==s.regularized/d||adj.disponible!==s.beforeGeneral/d||adj.saldo!==s.afterGeneral/d||
      typeof adj.sinRegistro!=='boolean'||(adj.sinRegistro&&(s.beforeGeneral!==0||s.beforeRevision!==0)))return;
  }
  for(const n of [s.beforeGeneral,s.afterGeneral,qty,net,qty-net,line.before.vendida]){
   const exact=Money.decimal(n/d);
   if(exact.n*BigInt(d)!==BigInt(n)*exact.d)return;
  }
  if(Money.quantitySum([s.afterGeneral/d,net/d])!==s.beforeGeneral/d||
     Money.quantitySum([net/d,(qty-net)/d])!==item.cantidad)return;
  return {receipt:r,rowKey:line.rowKey,productKey:g.productKey,transfer:net/d,adjustment:(qty-net)/d};
 }
 function reverse(original,otKey,id,operationId,inventory,cutId,authority,at){
  const proof=undoTarget(original,id,otKey),c=original.stockTransition;
  const reject=()=>{throw Object.assign(Error('Revisá el remito y el stock antes de deshacer la entrega.'),{code:'SV_STOCK_OT_REVIEW'});};
  if(!proof||authority.role!=='admin'||id===operationId||cutId!==c.cutId||!Number.isSafeInteger(at)||at<c.at||
     !Number.isSafeInteger(c.afterOTRevision+1))reject();
  const {receipt,rowKey,productKey,transfer,adjustment}=proof;
  const group=c.groups[0],s=group.stock,line=c.lines[0],stock=inventory[productKey],ptr=stock?.stockTransition;
  if(!stock||ptr?.otKey!==otKey||ptr.operationId!==id||ptr.group!==0||stock._svReadOperation!==id||
     stock.general!==s.afterGeneral/group.denominator||stock.stockFlowRevision!==s.afterRevision||
     !Number.isSafeInteger(s.afterRevision+1))reject();
  const revision=s.afterRevision+1,otRevision=c.afterOTRevision+1;
  const certificate={schema:1,kind:'undoDelivery',operationId,otKey,undoDelivery:id,at,
   beforeOTRevision:c.afterOTRevision,afterOTRevision:otRevision,lineCount:1,groupCount:1,
   productSlots:{[productKey]:0},rowSlots:{[rowKey]:0},
   lines:[{...line,operationId,before:line.after,after:line.before}],
   groups:[{...group,operationId,stock:{beforeGeneral:s.afterGeneral,afterGeneral:s.beforeGeneral,
    beforeRevision:s.afterRevision,afterRevision:revision}}],transfer,adjustment};
  return {certificate,otRevision,rows:{[rowKey]:{entregada:0}},
   stocks:{[productKey]:{revision,general:s.beforeGeneral/group.denominator}},receipt};
 }
 // The caller adds the established projections before issuing one SDK update.
 function build({model,regularizeDelivery=false,absentStocks=new Set(),operationId,otKey,original,inventory,kind,lines,cutId,authority,actorName,at,catalog={}}){
  if(!key(otKey)||!key(operationId)||!Object.hasOwn(fields,kind)||!original?.materiales)throw Error('La operación de stock no es válida.');
  if(original.eliminado===true&&kind==='delivery')throw Error('No se pueden entregar materiales en una OT archivada.');
  if(!key(cutId)||!key(authority?.uid)||!key(authority.role)||!Number.isSafeInteger(authority.permissionRevision)||
   authority.permissionRevision<0||!access(authority.accessVersion)){
   throw Error('Falta verificar la sesión y el corte de stock.');
  }
  const undo=kind==='delivery'&&lines?.[0]?.undoDelivery;
  const result=undo?reverse(original,otKey,undo,operationId,inventory,cutId,authority,at):model.plan({regularizeDelivery,operationId,otKey,expectedOTRevision:original.stockFlowRevision??0,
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
  if(undo){
   const row=path+'/materiales/'+result.certificate.lines[0].rowKey;
   const audit=Object.values(original.audit||{});
   if(original.audit!=null&&(!Array.isArray(original.audit)||audit.length!==original.audit.length))throw Error('Revisá la auditoría de la OT.');
   if(audit.some(a=>a?.operationId===operationId||a?.remito?.id===undo))throw Error('Revisá el historial de la entrega.');
   patch[path+'/audit']=[...audit,{tipo:'entrega_deshecha',operationId,actorUid:uid,fecha:at,
    accion:'Entrega anulada · '+result.receipt.numero,remito:result.receipt,
    ajusteAnulado:result.certificate.adjustment,reintegro:result.certificate.transfer}];
   patch[path+'/remitosEntrega/'+undo]=null;
   patch[path+'/custodiaIniciada']=false;
   patch[path+'/custodiaRendida']=false;
   patch[path+'/custodiaTecnico']=null;
   Object.assign(patch,{[row+'/custodiaActiva']:false,[row+'/custodiaClasificada']:false,
    [row+'/entregadoEn']:null,[row+'/entregadoPor']:null,[row+'/entregadoA']:null});
  }else if(kind==='delivery'){
   if(typeof original.id!=='string'||!original.id||typeof actorName!=='string'||!actorName.trim()||
    Object.hasOwn(original.remitosEntrega??{},operationId)||Object.values(original.audit||{}).some(a=>a?.tipo==='entrega_deshecha'&&(a.operationId===operationId||a.remito?.id===operationId)))throw Error('Faltan los datos del remito de entrega.');
   const receipt={id:operationId,numero:'RE-'+original.id+'-'+(Object.keys(original.remitosEntrega??{}).length+Object.values(original.audit||{}).filter(a=>a?.tipo==='entrega_deshecha').length+1),
    otId:original.id,fecha:at,entregadoPorUid:uid,entregadoPor:actorName,tecnico:original.tecnico||'',cliente:original.cliente||'',
    items:result.certificate.lines.map(({rowKey,group,qty})=>{
     const {productKey,denominator}=result.certificate.groups[group],quantity=qty/denominator;
     const row=original.materiales[rowKey],saleKey=row.destinoVenta==='nueva'?row.ventaDestinoFbKey:original.ventaFbKey,index=Number(rowKey);
     if(!Number.isSafeInteger(index)||index<0||String(index)!==rowKey)throw Error('El renglón del material requiere revisión.');
     return {index,codigo:row.cod||row.codigo||'',descripcion:row.desc||row.descripcion||'',cantidad:quantity,
      unidad:String(row.unidad||catalog[productKey]?.unidad||'unidades'),adicional:row.adicionalOT===true,productoKey:productKey,
      ...(typeof saleKey==='string'&&saleKey.length?{ventaFbKey:saleKey}:{})};
    })};
   const adjustments=result.certificate.groups.filter(g=>g.stock?.regularized>0).map(g=>({
    productoKey:g.productKey,disponible:g.stock.beforeGeneral/g.denominator,
    regularizado:g.stock.regularized/g.denominator,entregado:g.total/g.denominator,
    saldo:g.stock.afterGeneral/g.denominator,sinRegistro:absentStocks.has(g.productKey)
   }));
   if(adjustments.length)receipt.ajustesStock=adjustments;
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
 return Object.freeze({build,undoTarget});
});
