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
 // Each remito owns its evidence once the current OT transition is superseded.
 // Never infer a missing balance from the receipt quantity or today's stock.
 const check=ok=>{if(!ok)throw Object.assign(Error('Revisá el remito y el stock antes de deshacer la entrega.'),{code:'SV_STOCK_OT_REVIEW'});};
 const exact=n=>Number.isSafeInteger(n)&&n>=0&&n<2**52;
 const revision=n=>Number.isSafeInteger(n)&&n>=0&&Number.isSafeInteger(n+1);
 function units(value,d){
  const q=Money.decimal(value),num=q.n*BigInt(d);
  check(typeof value==='number'&&num%q.d===0n&&exact(Number(num/q.d)));
  return Number(num/q.d);
 }
 function amount(n,d){
  check(exact(n)&&units(n/d,d)===n);
  return n/d;
 }
 function receiptProof(ot,id,otKey){
  const r=ot.remitosEntrega[id],last=ot.stockTransition;
  const c=last.operationId===id?last:r?.stockProof;
  check(key(id)&&r?.id===id&&r.otId===ot.id&&r.numero&&r.entregadoPor&&r.tecnico===(ot.tecnico||'')&&
   c?.schema===1&&c.operationId===id&&c.kind==='delivery'&&c.otKey===otKey&&c.cutId===last.cutId&&
   revision(c.beforeOTRevision)&&c.beforeOTRevision+1===c.afterOTRevision&&c.afterOTRevision<=last.afterOTRevision&&
   (c===last?!r.stockProof:c.afterOTRevision<last.afterOTRevision)&&
   key(c.authority?.uid)&&r.entregadoPorUid===c.authority.uid&&r.fecha===c.at&&Number.isSafeInteger(c.at)&&c.at>0&&
   Array.isArray(r.items)&&r.items.length>0&&r.items.length<=100&&c.lineCount===r.items.length&&
   c.lines?.length===c.lineCount&&c.groups?.length===c.groupCount&&c.groupCount>0&&
   Object.keys(c.rowSlots).length===c.lineCount&&Object.keys(c.productSlots).length===c.groupCount);
  const selected=[],moves=[];let adjustments=0;
  for(const g of c.groups){
   const sku=g.productKey,d=g.denominator,s=g.stock;
   check(key(sku)&&g.operationId===id&&g.index===moves.length&&c.productSlots[sku]===g.index&&
    g.first===selected.length&&Number.isSafeInteger(g.last)&&g.last>=g.first&&g.last<c.lineCount&&
    Number.isSafeInteger(d)&&/^10{0,15}$/.test(String(d))&&revision(s.beforeRevision)&&s.afterRevision===s.beforeRevision+1);
   let total=0;
   for(let i=g.first;i<=g.last;i++){
    const line=c.lines[i],item=r.items[i],k=line.rowKey,row=ot.materiales[k];
    check(Number.isSafeInteger(item.index)&&item.index>=0&&String(item.index)===k&&line.operationId===id&&
     item.codigo===(row.cod||row.codigo||'')&&item.descripcion===(row.desc||row.descripcion||'')&&
     item.adicional===(row.adicionalOT===true)&&line.index===i&&line.group===g.index&&c.rowSlots[k]===i&&item.productoKey===sku&&row.productoKey===sku&&
     (row.destinoVenta==='nueva'?row.ventaDestinoFbKey:ot.ventaFbKey)===item.ventaFbKey&&
     line.qty>0&&amount(line.qty,d)===item.cantidad&&line.prefix===total+line.qty&&
     exact(line.before.entregada)&&line.after.entregada===line.before.entregada+line.qty&&
     line.before.vendida===line.after.vendida&&line.after.entregada<=line.after.vendida&&amount(line.after.vendida,d)===row.vendida);
    total+=line.qty;
    selected.push({rowKey:k,productKey:sku,quantity:item.cantidad,line,prior:amount(line.before.entregada,d)});
   }
   check(exact(total)&&total===g.total&&exact(s.beforeGeneral)&&s.afterGeneral===Math.max(0,s.beforeGeneral-total));
   const net=s.beforeGeneral-s.afterGeneral;
   if(Object.hasOwn(s,'regularized')){
    const adj=r.ajustesStock?.[adjustments++];
    check(adj&&s.regularized>0&&s.regularized===total-net&&adj.productoKey===sku&&adj.entregado===amount(total,d)&&
     adj.regularizado===amount(s.regularized,d)&&adj.disponible===amount(s.beforeGeneral,d)&&adj.saldo===amount(s.afterGeneral,d)&&
     typeof adj.sinRegistro==='boolean'&&(!adj.sinRegistro||(!s.beforeGeneral&&!s.beforeRevision)));
   }
   moves.push({productKey:sku,group:g.index,operationId:id,revision:s.afterRevision,priorGeneral:amount(s.beforeGeneral,d),
    general:amount(s.afterGeneral,d),transfer:amount(net,d),adjustment:amount(total-net,d)});
  }
  check(adjustments===0?r.ajustesStock===undefined:Array.isArray(r.ajustesStock)&&r.ajustesStock.length===adjustments);
  return {receipt:r,selected,moves,revision:c.afterOTRevision};
 }
 function proofFor(ot,id,otKey){
  const c=ot?.stockTransition;
  check(key(id)&&key(otKey)&&!ot.eliminado&&!ot.custodiaRendida&&ot.custodiaIniciada===true&&
   ['pendiente','en_curso','en_proceso','asignada'].includes(ot.estado)&&
   c?.schema===1&&c.otKey===otKey&&key(c.cutId)&&key(c.operationId)&&ot._svListOperation===c.operationId&&
   revision(ot.stockFlowRevision)&&c.afterOTRevision===ot.stockFlowRevision&&
   Object.hasOwn(ot.remitosEntrega,id)&&(!ot.audit||Array.isArray(ot.audit)));
  const target=receiptProof(ot,id,otKey),byRow=new Map(),latest=new Map(),versions=new Map(),retired=[];
  const include=m=>{
   if(!versions.has(m.productKey))versions.set(m.productKey,new Map());
   const series=versions.get(m.productKey),prev=latest.get(m.productKey);
   check(!series.has(m.revision));
   series.set(m.revision,m);
   if(!prev||prev.revision<m.revision)latest.set(m.productKey,m);
  };
  const wanted=new Set(target.selected.map(x=>x.productKey));
  for(const [other,r] of Object.entries(ot.remitosEntrega)){
   check(r?.id===other&&Array.isArray(r.items)&&r.items.length>0);
   if(other!==id&&!r.items.some(i=>wanted.has(i.productoKey)||target.selected.some(x=>x.rowKey===String(i.index))))continue;
   const proof=other===id?target:receiptProof(ot,other,otKey);
   for(const m of proof.moves)if(wanted.has(m.productKey))include(m);
   for(const item of proof.selected){
    if(!byRow.has(item.rowKey))byRow.set(item.rowKey,[]);
    byRow.get(item.rowKey).push({r,quantity:item.quantity,revision:proof.revision,prior:item.prior});
   }
  }
  for(const a of ot.audit||[]){
   if(a?.tipo!=='entrega_deshecha')continue;
   check(a.remito?.id!==id&&!Object.hasOwn(ot.remitosEntrega,a.remito?.id));
   if(a.movimientos){
    check(revision(a.deliveryRevision)&&revision(a.undoRevision)&&a.deliveryRevision<a.undoRevision&&a.undoRevision<=ot.stockFlowRevision);
    retired.push(a);
   }
   for(const m of a.movimientos||[])if(wanted.has(m.productKey)){
    check(m.operationId===a.operationId&&revision(m.revision));
    include(m);
   }
  }
  for(const series of versions.values()){
   for(const [rev,m] of series){
    if(series.has(rev-1))check(series.get(rev-1).general===m.priorGeneral);
   }
  }
  for(const x of target.selected){
   const row=ot.materiales[x.rowKey],entries=byRow.get(x.rowKey).sort((a,b)=>b.revision-a.revision);
   const last=entries[0].r;
   check(row.custodiaActiva===true&&!row.custodiaClasificada&&!row.stockRegistro&&!row.stockPendiente&&
    !row._recuperado&&!row.esManoDeObra&&row.entregadoEn===last.fecha&&row.entregadoPor===last.entregadoPor&&
    row.entregadoA===last.tecnico&&row.entregada===Money.quantitySum(entries.map(v=>v.quantity))&&
    row.entregada<=row.vendida&&(row.cantidadInstalada??0)===0&&
    new Set(entries.map(e=>e.revision)).size===entries.length);
   for(const k of buckets)check((row[k]??0)===0&&x.line.before[k]===0&&x.line.after[k]===0);
   // Reconstruct only the quantity present on this row at each active delivery.
   for(const entry of entries){
    const prior=entries.filter(e=>e.revision<entry.revision).map(e=>e.quantity);
    for(const a of retired){
     if(a.deliveryRevision>=entry.revision||a.undoRevision<=entry.revision)continue;
     for(const item of a.remito.items)if(String(item.index)===x.rowKey){
      check(item.productoKey===x.productKey&&typeof item.cantidad==='number'&&item.cantidad>0);
      prior.push(item.cantidad);
     }
    }
    check(Money.quantitySum([0,...prior])===entry.prior);
   }
   x.remaining=entries.find(e=>e.r.id!==id)?.r;
  }
  target.latest=latest;
  return target;
 }
 function undoTarget(ot,id,otKey){
  try{return proofFor(ot,id,otKey);}catch(_){return undefined;}
 }
 function reverse(original,otKey,id,operationId,inventory,cutId,authority,at){
  const proof=undoTarget(original,id,otKey),c=original.stockTransition;
  check(proof&&authority.role==='admin'&&!Object.hasOwn(original.remitosEntrega,operationId)&&cutId===c.cutId&&
   Number.isSafeInteger(at)&&at>=proof.receipt.fecha);
  const {receipt,selected,moves,latest}=proof;
  const otRevision=original.stockFlowRevision+1,rows={},stocks={},groups=[],lines=[],rowSlots={},productSlots={},movimientos=[];
  for(const move of moves){
   const {productKey,transfer,adjustment}=move,stock=inventory[productKey],ptr=stock?.stockTransition,prev=latest.get(productKey);
   check(ptr?.otKey===otKey&&ptr.operationId===prev.operationId&&ptr.group===prev.group&&stock._svReadOperation===prev.operationId&&
    stock.general===prev.general&&stock.stockFlowRevision===prev.revision&&revision(prev.revision));
   const group=groups.length,first=lines.length,items=selected.filter(x=>x.productKey===productKey);
   const general=Money.quantitySum([stock.general,transfer]),next=stock.stockFlowRevision+1;
   const values=[stock.general,general,transfer,adjustment,...items.flatMap(x=>{
    const row=original.materiales[x.rowKey];
    return [x.quantity,row.vendida,row.entregada];
   })];
   const d=Math.max(...values.map(v=>Number(Money.decimal(v).d)));
   check(Number.isSafeInteger(d)&&/^10{0,15}$/.test(String(d)));
   let total=0;
   for(const x of items){
    const {rowKey}=x,row=original.materiales[rowKey],qty=units(x.quantity,d),index=lines.length;
    const before={vendida:units(row.vendida,d),entregada:units(row.entregada,d),...Object.fromEntries(buckets.map(k=>[k,0]))};
    const after={...before,entregada:before.entregada-qty};
    rows[rowKey]={entregada:amount(after.entregada,d)};
    rowSlots[rowKey]=index;
    total+=qty;
    lines.push({operationId,index,group,rowKey,qty,prefix:total,before,after});
   }
   check(exact(total)&&units(transfer,d)+units(adjustment,d)===total&&units(stock.general,d)+units(transfer,d)===units(general,d));
   productSlots[productKey]=group;
   stocks[productKey]={general,revision:next};
   groups.push({operationId,index:group,productKey,first,last:lines.length-1,denominator:d,total,
    stock:{beforeGeneral:units(stock.general,d),afterGeneral:units(general,d),beforeRevision:stock.stockFlowRevision,afterRevision:next}});
   movimientos.push({productKey,operationId,group,revision:next,priorGeneral:stock.general,general,transfer,adjustment});
  }
  const certificate={schema:1,kind:'undoDelivery',operationId,otKey,undoDelivery:id,at,
   beforeOTRevision:original.stockFlowRevision,afterOTRevision:otRevision,lineCount:lines.length,groupCount:groups.length,
   productSlots,rowSlots,lines,groups,...(moves.length===1?{transfer:moves[0].transfer,adjustment:moves[0].adjustment}:{})};
  return {certificate,otRevision,rows,stocks,receipt,selected,movimientos,deliveryRevision:proof.revision};
 }
 // The caller adds the established projections before issuing one SDK update.
 function build({jointEvidence=false,regularizeDelivery=false,absentStocks=new Set(),model,operationId,otKey,original,inventory,kind,lines,cutId,authority,actorName,at,catalog={}}){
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
   if(kind==='returnReceived'&&original.materiales[rowKey]?.custodiaClasificada===true){
    const next=status(row,classified(row));
    if(next!==original.materiales[rowKey].estadoCustodia)patch[path+'/materiales/'+rowKey+'/estadoCustodia']=next;
   }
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
   const audit=Object.values(original.audit||{});
   if(original.audit!=null&&(!Array.isArray(original.audit)||audit.length!==original.audit.length))throw Error('Revisá la auditoría de la OT.');
   if(audit.some(a=>a?.operationId===operationId||a?.remito?.id===undo||a?.remito?.id===operationId))throw Error('Revisá el historial de la entrega.');
   const remito={...result.receipt};
   delete remito.stockProof;
   patch[path+'/audit']=[...audit,{tipo:'entrega_deshecha',operationId,actorUid:uid,fecha:at,
    accion:'Entrega anulada · '+remito.numero,remito,movimientos:result.movimientos,
    deliveryRevision:result.deliveryRevision,undoRevision:result.otRevision,
    ...(result.movimientos.length===1?{ajusteAnulado:result.certificate.adjustment,reintegro:result.certificate.transfer}:{})}];
   patch[path+'/remitosEntrega/'+undo]=null;
   const active=Object.entries(original.materiales).some(([k,m])=>(result.rows[k]||m)?.entregada>0);
   check(active===Object.keys(original.remitosEntrega).some(k=>k!==undo));
   patch[path+'/custodiaIniciada']=active;
   patch[path+'/custodiaRendida']=false;
   if(!active)patch[path+'/custodiaTecnico']=null;
   for(const {rowKey,remaining} of result.selected){
    const row=path+'/materiales/'+rowKey;
    Object.assign(patch,{[row+'/custodiaActiva']:!!remaining,[row+'/custodiaClasificada']:false,
     [row+'/entregadoEn']:remaining?.fecha??null,[row+'/entregadoPor']:remaining?.entregadoPor??null,
     [row+'/entregadoA']:remaining?.tecnico??null});
   }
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
  // Preserve the superseded proof only on its own active receipt.
  const prior=original.stockTransition;
  if(patch[path+'/custodiaRendida']!==true&&jointEvidence&&prior?.kind==='delivery'&&prior.operationId!==undo&&key(prior.operationId)&&
     prior.operationId===original._svListOperation&&prior.afterOTRevision===original.stockFlowRevision&&
     original.remitosEntrega?.[prior.operationId]?.id===prior.operationId&&!original.remitosEntrega[prior.operationId].stockProof){
   patch[path+'/remitosEntrega/'+prior.operationId+'/stockProof']=structuredClone(prior);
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
