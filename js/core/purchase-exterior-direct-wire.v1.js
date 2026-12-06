(function(root,factory){'use strict';if(typeof module==='object'&&module.exports)module.exports=factory(require('./purchase-exterior-close-plan.v1'),require('./operational-read-model'),require('./purchase-source-snapshot.v1'),require('./commercial-money.v1'));else root.SVPurchaseExteriorDirectPlan=factory(root.SVPurchaseExteriorClosePlan,root.SVOperationalReadModel,root.SVPurchaseSourceSnapshot,root.SVCommercialMoney);})(typeof window==='object'?window:globalThis,function(Model,Operational,Snapshot,Money){
 'use strict';
 const copy=value=>structuredClone(value),hex=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
 const key=value=>typeof value==='string'&&/^[-A-Za-z0-9_]{1,160}$/.test(value)&&!['__proto__','constructor','prototype'].includes(value);
 const part=value=>typeof value==='string'&&value.length>0&&!/[.#$\[\]/\x00-\x1f\x7f]/.test(value)&&!['__proto__','constructor','prototype'].includes(value);
 const fail=message=>Object.assign(Error(message||'La preparación cambió. Volvé a revisarla antes de cerrar.'),{code:'SV_EXTERIOR_CLOSE_REVIEW'});
 function put(target,path,value){let node=target;const names=path.split('/');for(const name of names.slice(0,-1)){if(!part(name))throw fail();node=node[name]??={};}if(!part(names.at(-1))||Object.hasOwn(node,names.at(-1)))throw fail();node[names.at(-1)]=value;}
 function difference(before,after,summary=false){
  const targets=[];
  function walk(old,next,path=''){
   if(old===next)return;
   const oldTree=old!==null&&typeof old==='object',nextTree=next!==null&&typeof next==='object';
   if(oldTree||nextTree){
    if(old!=null&&!oldTree||next!=null&&!nextTree)throw fail('Un campo original tiene un formato incompatible.');
    for(const name of new Set([...Object.keys(old||{}),...Object.keys(next||{})])){if(!part(name))throw fail();walk(old?.[name]??null,next?.[name]??null,path?path+'/'+name:name);}
    return;
   }
   if(!path)throw fail();
   targets.push({targetSlot:targets.length,path,summary,present:next!==null,oldPresent:old!==null,...(next!==null?{value:next}:{}),...(old!==null?{oldValue:old}:{})});
  }
  walk(Snapshot.normalize(before),Snapshot.normalize(after));return targets;
 }

 const max=BigInt(Number.MAX_SAFE_INTEGER),scale=1000000n;
 const safe=n=>{if(typeof n!=='bigint'||n<0n||n>max)throw fail('El agregado excede la precisión verificable.');return Number(n);};
 const integer=v=>{if(!Number.isSafeInteger(v)||v<0)throw fail();return BigInt(v);};
 function micro(v){const d=Money.decimal(v);if(d.n<0n||d.n*scale%d.d!==0n)throw fail('La fuente excede seis decimales verificables.');return safe(d.n*scale/d.d);}
 const plus=(a,b)=>safe(integer(a)+integer(b));
 const terminal=rows=>rows.length-1;
 const slotRow=(rows,row)=>{const slot=rows.length;rows.push({slot,...(slot?{previousSlot:slot-1}:{}),...row});return slot;};
 const quantity=item=>{const fields=['qty','cantidad','cant'].filter(k=>Object.hasOwn(item,k));if(!fields.length)throw fail();const values=fields.map(k=>micro(item[k]));if(values[0]===0||values.some(v=>v!==values[0]))throw fail();return item[fields[0]];};
 const costUnit=item=>{for(const field of ['costoUnitarioAntesPreparacion','costoCompraAnterior','costoUnitarioPresupuestado','costoUnitarioCompra','costoUnitario','costoCompra'])if(item[field]!==null&&item[field]!==undefined&&item[field]!=='')return item[field];throw fail('Falta el costo original.');};
 function contribution(item){if(item.costoTotalCompra!==null&&item.costoTotalCompra!==undefined)return micro(item.costoTotalCompra);const a=Money.decimal(quantity(item)),b=Money.decimal(costUnit(item));return safe(integer(Money.cents({n:a.n*b.n,d:a.d*b.d}))*10000n);}
 const dense=items=>Array.isArray(items)&&items.length>=1&&items.length<=1000&&Object.keys(items).every((k,i)=>k===String(i))&&Object.keys(items).length===items.length&&items.every(x=>x&&typeof x==='object');
 // These are derived proof claims, never authority: Rules independently bind the
 // reciprocal slots, protected baseline and prefix arithmetic to the originals.
 async function aggregates({planned,records,actorUid}){
  const result={closingPrices:planned.certificate.lines.map((line,slot)=>({...copy(line),slot,actorUid})),priceByLine:{},priceByMaterial:{},lists:[],sales:[],inventory:[],orders:[]};
  const byPath=new Map(planned.records.map(r=>[r.path,r]));
  const inventoryByKey=new Map(),orderByKey=new Map(),saleByKey=new Map(),listByKey=new Map();
  for(const record of records){const source=byPath.get(record.path);if(!source)throw fail();
   if(record.domain==='listas_materiales'){
    const before=source.before;if(!before||typeof before!=='object')throw fail();
    const items=before.items??[],sources=before.sources??[];
    const denseList=a=>Array.isArray(a)&&a.length<=1000&&Object.keys(a).length===a.length&&Object.keys(a).every((k,i)=>k===String(i))&&a.every(x=>x&&typeof x==='object');
    if(!denseList(items)||!denseList(sources)||sources.length>20)throw fail('La forma de la lista requiere revisión.');
    const main=record.key===planned.receipt.listKey,joint=main&&before.origen==='conjunta',stock=main&&before.origen==='stock_paraguay';
    if(stock&&items.length!==0||!stock&&items.length===0||joint&&sources.length===0||!joint&&sources.length!==0)throw fail('Los materiales originales de la lista no están cubiertos.');
    const materialSource=!joint&&!stock;if(materialSource&&!key(before.ventaFbKey))throw fail();
    const row={slot:result.lists.length,recordSlot:record.slot,listKey:record.key,path:record.path,graphKey:record.graphKey,sourceHash:record.beforeSourceHash,itemsCount:items.length,sourcesCount:sources.length,materialSource,sources:[],lastSourceSlot:-1};
    record.listSlot=row.slot;result.lists.push(row);listByKey.set(record.key,row);
   }else if(record.domain==='inventario_operativo'){

    const before=source.before??{general:0,reservado:0};const row={slot:result.inventory.length,recordSlot:record.slot,productKey:record.key,path:record.path,beforeGeneralMicro:micro(before.general),beforeReservedMicro:micro(before.reservado),afterGeneralMicro:micro(source.after.general),afterReservedMicro:micro(source.after.reservado),existingMicro:0,saleReceivedMicro:0,extraReceivedMicro:0,lines:[],lastLineSlot:-1,assignments:[],assignmentBySale:{}};record.inventorySlot=row.slot;result.inventory.push(row);inventoryByKey.set(record.key,row);
   }else if(record.domain==='ordenes'){
    if(source.before!==null||!dense(source.after.items))throw fail();const row={slot:result.orders.length,recordSlot:record.slot,orderKey:record.key,path:record.path,providerKey:source.after.proveedorKey,itemsCount:source.after.items.length,quantityMicro:0,lotCents:0,lines:[],lastLineSlot:-1};record.orderSlot=row.slot;result.orders.push(row);orderByKey.set(record.key,row);
   }else if(record.domain==='ventas'){
    if(!dense(source.before?.items))throw fail();
    const itemsCount=source.before.items.length,baselineMicro=source.before.items.reduce((total,item)=>plus(total,contribution(item)),0);
    const sourceListId=planned.certificate.lines.find(line=>line.ventaKey===record.key)?.sourceListId;if(!key(sourceListId))throw fail();
    const baseProof={subtotalMicro:micro(source.before.subtotal??0),grossMicro:micro(source.before.total??source.before.totalVenta??0),taxMicro:micro(source.before.conIva===false?0:source.before.iva??0)};
    let base=source.before.subtotal??0;if(micro(base)===0)base=Money.sum([source.before.total??source.before.totalVenta,source.before.conIva===false?0:-(source.before.iva??0)]);
    const row={slot:result.sales.length,recordSlot:record.slot,saleKey:record.key,path:record.path,graphKey:record.graphKey,sourceListId,itemsCount,sourceHash:record.beforeSourceHash,costPolicy:'sale-cost-micro-v1',baselineMicro,costChanged:false,oldTouchedMicro:0,newTouchedCents:0,newMicro:baselineMicro,headerCents:0,base:baseProof,baseMicro:micro(base),marginPct:0,priceSlots:[],lines:[],lastLineSlot:-1};record.saleSlot=row.slot;result.sales.push(row);saleByKey.set(record.key,row);
   }
  }
  const usedOrderItems=new Map();
  for(const price of result.closingPrices){
   if(price.ventaKey){
    const sale=saleByKey.get(price.ventaKey),list=byPath.get('sisventas/listas_materiales/'+price.sourceListId)?.before,original=byPath.get('sisventas/ventas/'+price.ventaKey)?.before;
    if(!sale||!list||!Number.isSafeInteger(price.lineIndex)||price.lineIndex<0||!original?.items?.[price.lineIndex])throw fail();
    const materialIndexes=list.items.map((item,index)=>({item,index})).filter(({item})=>Number(item.linea)===price.lineIndex&&item.productoKey===price.productKey&&item.esManoDeObra!==true).map(({index})=>index);
    if(materialIndexes.length!==1)throw fail('La identidad de la línea original es ambigua.');
    price.sourceIndex=price.lineIndex;price.materialIndex=materialIndexes[0];
    const materialList=listByKey.get(price.sourceListId);if(!materialList?.materialSource)throw fail();price.materialListSlot=materialList.slot;
    result.priceByMaterial[price.sourceListId]??={};if(Object.hasOwn(result.priceByMaterial[price.sourceListId],String(price.materialIndex)))throw fail('El material original está duplicado.');result.priceByMaterial[price.sourceListId][price.materialIndex]={slot:price.slot};
    result.priceByLine[price.ventaKey]??={};if(Object.hasOwn(result.priceByLine[price.ventaKey],String(price.lineIndex)))throw fail('La línea de venta está duplicada.');result.priceByLine[price.ventaKey][price.lineIndex]={slot:price.slot};sale.priceSlots.push(price.slot);
    if(price.excluded!==true&&micro(price.received)>0){
     const oldContributionMicro=contribution(original.items[price.lineIndex]),newContributionCents=plus(safe(integer(price.stockCostCents)),safe(integer(price.lotCents)));
     sale.oldTouchedMicro=plus(sale.oldTouchedMicro,oldContributionMicro);sale.newTouchedCents=plus(sale.newTouchedCents,newContributionCents);
     price.saleSlot=sale.slot;price.saleTouchedSlot=slotRow(sale.lines,{priceSlot:price.slot,lineIndex:price.lineIndex,oldContributionMicro,newContributionCents,prefixOldMicro:sale.oldTouchedMicro,prefixNewCents:sale.newTouchedCents});
    }
   }
   if(price.excluded===true)continue;
   const inventory=inventoryByKey.get(price.productKey);if(!inventory)throw fail();
   const existing=price.ventaKey?micro(price.existing):0,received=micro(price.received),saleReceived=price.ventaKey?received:0,extraReceived=price.ventaKey?0:received;
   inventory.existingMicro=plus(inventory.existingMicro,existing);inventory.saleReceivedMicro=plus(inventory.saleReceivedMicro,saleReceived);inventory.extraReceivedMicro=plus(inventory.extraReceivedMicro,extraReceived);
   price.inventorySlot=inventory.slot;price.inventoryLineSlot=slotRow(inventory.lines,{priceSlot:price.slot,prefixExistingMicro:inventory.existingMicro,prefixSaleReceivedMicro:inventory.saleReceivedMicro,prefixExtraReceivedMicro:inventory.extraReceivedMicro});
   if(price.ventaKey){
    let assignment=inventory.assignments.find(a=>a.saleKey===price.ventaKey);if(!assignment){assignment={slot:inventory.assignments.length,saleKey:price.ventaKey,quantityMicro:0,lines:[],lastLineSlot:-1};inventory.assignments.push(assignment);inventory.assignmentBySale[price.ventaKey]={slot:assignment.slot};}
    const quantityMicro=plus(existing,received);assignment.quantityMicro=plus(assignment.quantityMicro,quantityMicro);price.assignmentSlot=assignment.slot;price.assignmentLineSlot=slotRow(assignment.lines,{priceSlot:price.slot,quantityMicro,prefixQuantityMicro:assignment.quantityMicro});
   }
   if(received>0){
    const orderKey=planned.certificate.orders[price.groupKey],order=orderByKey.get(orderKey),source=byPath.get('sisventas/ordenes/'+orderKey);if(!order||!source)throw fail();
    const used=usedOrderItems.get(orderKey)??new Set();usedOrderItems.set(orderKey,used);
    const orderItemIndex=source.after.items.findIndex((item,index)=>!used.has(index)&&item.productoKey===price.productKey&&(!price.ventaKey||item.sourceLine===price.lineIndex)&&micro(item.cantidadRecibida)===received);
    if(orderItemIndex<0||orderItemIndex!==order.lines.length)throw fail('La orden no conserva el orden de sus líneas.');used.add(orderItemIndex);
    order.quantityMicro=plus(order.quantityMicro,received);order.lotCents=plus(order.lotCents,safe(integer(price.lotCents)));price.orderSlot=order.slot;price.orderItemIndex=orderItemIndex;
    if(price.ventaKey&&Object.hasOwn(source.after.items[orderItemIndex],'proveedorUrl')){
     const original=byPath.get('sisventas/listas_materiales/'+price.sourceListId).before.items[price.materialIndex];
     if(!(original.proveedorKey===source.after.proveedorKey&&Object.hasOwn(original,'proveedorUrl'))){
      const choices=Array.isArray(original.proveedores)?original.proveedores:[],matches=choices.map((offer,index)=>({offer,index})).filter(({offer})=>offer?.proveedorKey===source.after.proveedorKey);
      if(matches.length!==1)throw fail('La oferta capturada no identifica un proveedor único.');price.providerChoiceIndex=matches[0].index;
     }
    }
    slotRow(order.lines,{priceSlot:price.slot,orderItemIndex,prefixQuantityMicro:order.quantityMicro,prefixLotCents:order.lotCents});
   }
  }
  for(const list of result.lists){
   const source=byPath.get(list.path).before;
   if(list.materialSource){
    for(const [index,material]of source.items.entries()){
     if(material.esManoDeObra===true)continue;
     const slot=result.priceByMaterial[list.listKey]?.[index]?.slot,price=result.closingPrices[slot];
     if(!price||price.sourceListId!==list.listKey||price.materialIndex!==index||price.materialListSlot!==list.slot||price.ventaKey!==source.ventaFbKey)throw fail('Falta el comprobante de un material original.');
    }
   }
   for(const [sourceIndex,named]of (source.sources??[]).entries()){
    const child=listByKey.get(named.listId),sale=saleByKey.get(named.ventaFbKey);
    if(!child?.materialSource||!sale||child.listKey===list.listKey||sale.sourceListId!==child.listKey||byPath.get(child.path).before.compraConjuntaId!==list.listKey||Object.hasOwn(child,'parentListSlot'))throw fail('La fuente conjunta no corresponde a su lista original.');
    const slot=list.sources.length;list.sources.push({slot,sourceIndex,listSlot:child.slot,saleSlot:sale.slot});child.parentListSlot=list.slot;child.parentSourceSlot=slot;
   }
   list.lastSourceSlot=terminal(list.sources);if(list.sources.length!==list.sourcesCount)throw fail();
  }
  for(const sale of result.sales){
   sale.lastLineSlot=terminal(sale.lines);sale.costChanged=sale.lines.length>0;
   const remaining=integer(sale.baselineMicro)-integer(sale.oldTouchedMicro);if(remaining<0n)throw fail();sale.newMicro=safe(remaining+integer(sale.newTouchedCents)*10000n);
   const u=integer(sale.newMicro);sale.headerCents=safe(u/10000n+(u%10000n>=5000n?1n:0n));sale.marginPct=sale.baseMicro?(sale.baseMicro/1e6-sale.headerCents/100)/(sale.baseMicro/1e6)*100:0;
   const after=byPath.get(sale.path).after;
   if(sale.costChanged&&(micro(after.costoTotal)!==safe(integer(sale.headerCents)*10000n)||after.margenPct!==sale.marginPct))throw fail('El total de la venta no conserva la política de costos original.');
  }
  for(const inventory of result.inventory){
   inventory.lastLineSlot=terminal(inventory.lines);
   const extras=inventory.lines.filter(line=>!result.closingPrices[line.priceSlot].ventaKey);inventory.lastExtraLineSlot=extras.length?extras.at(-1).slot:-1;
   let referenceQuantityMicro=0,referenceLotCents=0;
   if(extras.length)inventory.referenceOrderSlot=result.closingPrices[extras.at(-1).priceSlot].orderSlot;
   for(const line of inventory.lines){const price=result.closingPrices[line.priceSlot];if(!price.ventaKey&&price.orderSlot===inventory.referenceOrderSlot){referenceQuantityMicro=plus(referenceQuantityMicro,micro(price.received));referenceLotCents=plus(referenceLotCents,safe(integer(price.lotCents)));}line.prefixReferenceQuantityMicro=referenceQuantityMicro;line.prefixReferenceLotCents=referenceLotCents;}
   if(extras.length){inventory.referenceQuantityMicro=referenceQuantityMicro;inventory.referenceLotCents=referenceLotCents;}
   const general=integer(inventory.beforeGeneralMicro)-integer(inventory.existingMicro)+integer(inventory.extraReceivedMicro),reserved=integer(inventory.beforeReservedMicro)+integer(inventory.existingMicro)+integer(inventory.saleReceivedMicro);
   if(safe(general)!==inventory.afterGeneralMicro||safe(reserved)!==inventory.afterReservedMicro)throw fail();
   for(const assignment of inventory.assignments){assignment.lastLineSlot=terminal(assignment.lines);const source=byPath.get(inventory.path),current=source.after.asignaciones?.[assignment.saleKey];if(!current||micro(current.reservado)!==assignment.quantityMicro)throw fail();}
  }
  for(const order of result.orders){
   const after=byPath.get(order.path).after,rootList=byPath.get('sisventas/listas_materiales/'+planned.receipt.listKey).after;
   if(rootList.ordenesIds?.[order.slot]!==order.orderKey)throw fail();
   if(after.ventaFbKey){const listIds=byPath.get('sisventas/listas_materiales/'+after.listaOrigenId)?.after.ordenesIds,saleIds=byPath.get('sisventas/ventas/'+after.ventaFbKey)?.after.ordenesCompraIds;
    const indexes=Array.isArray(listIds)?listIds.map((id,index)=>({id,index})).filter(r=>r.id===order.orderKey):[];
    if(indexes.length!==1||!Array.isArray(saleIds)||saleIds[indexes[0].index]!==order.orderKey||saleIds.filter(id=>id===order.orderKey).length!==1)throw fail();order.sourceListOrderIndex=indexes[0].index;
   }
  }
  for(const order of result.orders){order.lastLineSlot=terminal(order.lines);const after=byPath.get(order.path).after;if(order.lines.length!==order.itemsCount||micro(after.total)!==safe(integer(order.lotCents)*10000n))throw fail();}
  for(const record of records)for(const target of record.targets){
   if(record.domain==='inventario_operativo'){const assignment=/^asignaciones\/([-A-Za-z0-9_]{1,160})\//.exec(target.path);if(assignment){const slot=result.inventory[record.inventorySlot].assignmentBySale[assignment[1]]?.slot;if(slot===undefined)throw fail();target.assignmentSlot=slot;}}
   let priceSlot;const match=/^items\/(0|[1-9][0-9]*)(?:\/|$)/.exec(target.path);
   if(record.domain==='ventas'&&match)priceSlot=result.priceByLine[record.key]?.[match[1]]?.slot;
   if(record.domain==='ordenes'){
    const receiptItem=/^recepciones\/0\/items\/(0|[1-9][0-9]*)(?:\/|$)/.exec(target.path),itemIndex=match?Number(match[1]):receiptItem?Number(receiptItem[1]):null;
    if(itemIndex!==null)priceSlot=result.orders[record.orderSlot].lines[itemIndex]?.priceSlot;
   }
   if(priceSlot!==undefined)target.lineSlot=priceSlot;
  }
  return result;
 }
 async function build({kind,input,operationId,inputHash,actor,read,query}){
  if(kind!=='exterior-close'||!input||!key(input.listKey)||!key(operationId)||!hex(inputHash)||!key(actor?.uid)||actor.role!=='admin'||!Number.isSafeInteger(actor.permissionRevision)||typeof read!=='function'||typeof query!=='function'||typeof Model?.plan!=='function')throw fail();
  const listKey=input.listKey,listPath='sisventas/listas_materiales/'+listKey,draftPath='sv_purchase_exterior_drafts/'+listKey;
  const [list,draft]=await Promise.all([read(listPath),read(draftPath)]);
  if(!list||!draft||draft.revision!==input.expectedRevision||draft.status!=='draft'||(list._svReadRevision??0)!==draft.sourceReadRevision)throw fail('La lista o su borrador cambiaron. Volvé a abrir la preparación.');
  const simulator=copy(input.snapshot),count=Model.countBusinessRecords({listKey,list,draft,simulator});
  if(count.overLimit)throw Object.assign(fail('Dividí la compra antes de cerrarla: supera el límite de registros.'),{code:'SV_EXTERIOR_CLOSE_LIMIT',recordCount:count.records,maxRecords:count.maxRecords});
  const sources=list.origen==='conjunta'?list.sources:list.ventaFbKey?[{listId:listKey,ventaFbKey:list.ventaFbKey}]:[];
  if(!Array.isArray(sources)||sources.length>20||sources.some(source=>!key(source?.listId)||!key(source?.ventaFbKey))||new Set(sources.map(source=>source.listId)).size!==sources.length||new Set(sources.map(source=>source.ventaFbKey)).size!==sources.length)throw fail();
  const children={},sales={};
  await Promise.all(sources.map(async source=>{const [child,sale]=await Promise.all([source.listId===listKey?list:read('sisventas/listas_materiales/'+source.listId),read('sisventas/ventas/'+source.ventaFbKey)]);children[source.listId]=child;sales[source.ventaFbKey]=sale;}));
  // Bounded user-action queries diagnose previous orders; they are not a Rules capability.
  const lists=[...new Set([listKey,...sources.map(source=>source.listId)])];
  await Promise.all(lists.map(async id=>{const existing=await query('sisventas/ordenes','listaMaterialesId',id);if(existing&&Object.keys(existing).length)throw fail('La preparación ya tiene órdenes registradas. Revisalas antes de cerrar.');}));
  const products=new Set(),providerIds=new Set();
  for(const row of [...simulator.rows||[],...simulator.extras||[]]){
   if(row.purchaseExcluded===true)continue;
   if(!key(row.productKey))throw fail();products.add(row.productKey);
   if(row.method!=='stock'&&Number(row.qty)>0){if(!key(row.providerKey))throw fail();providerIds.add(row.providerKey);}
  }
  const orderKeys=Model.orderKeysFor({operationId,listKey,list,draft,simulator}),inventory={},providers={},orders={};
  await Promise.all([...products].map(async id=>{inventory[id]=await read('sisventas/inventario_operativo/'+id);}));
  await Promise.all([...providerIds].map(async id=>{providers[id]=await read('sisventas/proveedores/'+id);}));
  await Promise.all(orderKeys.map(async id=>{orders[id]=await read('sisventas/ordenes/'+id);}));
  const stamp=Date.now(),date=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Argentina/Buenos_Aires',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(stamp));
  const planned=Model.plan({listKey,list,draft,children,sales,inventory,orders,providers,simulator,expectedDraftRevision:input.expectedRevision,operationId,actorUid:actor.uid,stamp,date});
  const patch={},records=[],recordsByPath={},targetsByPath={};let targetCount=0;
  for(const record of planned.records){
   const [,domain,id]=record.path.split('/');if(!['ventas','listas_materiales','ordenes','inventario_operativo'].includes(domain)||!key(id))throw fail();
   const before=Snapshot.normalize(record.before),after=copy(record.after),beforeRevision=before?._svReadRevision??0;
   if(!Number.isSafeInteger(beforeRevision)||beforeRevision<0||beforeRevision>=Number.MAX_SAFE_INTEGER)throw fail();
   after._svReadRevision=beforeRevision+1;after._svReadOperation=operationId;after._svPurchaseOperation=operationId;
   const entry={slot:records.length,path:record.path,domain,key:id,beforePresent:before!==null,beforeRevision,afterRevision:beforeRevision+1,targets:[]};
   if(domain!=='inventario_operativo'){
    entry.graphKey=await Snapshot.digest(record.path);
    if(before!==null){entry.beforeSourceHash=await Snapshot.digest(before);const stored=await read('sv_sale_delete_relations/v1/records/'+entry.graphKey+'/sourceHash');if(!hex(stored)||stored!==entry.beforeSourceHash)throw fail('La fuente y su índice no coinciden. No se aplicaron valores.');}
   }
   const targets=difference(before,after);
   if(Operational.domains.includes(domain)){
    const summaryPath='sisventas/compras_resumen/'+domain+'/'+id,expected=before===null?null:Operational.summary(domain,before),actual=await read(summaryPath);
    if(await Snapshot.digest(actual)!==await Snapshot.digest(expected))throw fail('El resumen de la compra necesita revisión antes de cerrar.');
    targets.push(...difference(expected,Operational.summary(domain,after),true));
   }
   for(const target of targets){
    target.targetSlot=entry.targets.length;entry.targets.push(target);
    const full=(target.summary?'sisventas/compras_resumen/'+domain+'/'+id:record.path)+'/'+target.path;
    if(Object.hasOwn(patch,full))throw fail();patch[full]=target.present?copy(target.value):null;
    put(targetsByPath,full,{recordSlot:entry.slot,targetSlot:target.targetSlot});targetCount++;
   }
   if(!entry.targets.length||entry.targets.length>4096||targetCount>6144)throw fail('El cierre supera el tamaño admitido. Dividí la compra.');
   entry.lastTargetSlot=entry.targets.length-1;entry.targetPrefix=targetCount;put(recordsByPath,record.path,{slot:entry.slot});records.push(entry);
  }
  const aggregate=await aggregates({planned,records,actorUid:actor.uid});
  const at={'.sv':'timestamp'},receipt={schema:1,flow:'exterior-direct',kind,operationId,actorUid:actor.uid,listKey,inputHash,beforeRevision:input.expectedRevision,afterRevision:input.expectedRevision+1,at,stamp:planned.receipt.stamp,committed:true,costAuthority:'declared-landed-lot-admin',reason:'Cierre de compra con importes finales confirmados',...aggregate,proofs:{records:{},targets:{}}};
  Object.assign(receipt,{records,lastRecordSlot:records.length-1,recordsByPath,targetsByPath});
  receipt.proofs.materials={};
  for(const list of aggregate.lists)if(list.materialSource&&list.itemsCount>0)receipt.proofs.materials[list.slot]=Object.fromEntries(Array.from({length:list.itemsCount},(_,index)=>[index,index]));
  for(const record of records){receipt.proofs.records[record.slot]=true;receipt.proofs.targets[record.slot]=Object.fromEntries(record.targets.map(target=>[target.targetSlot,true]));}
  const intent={schema:4,flow:'exterior-direct',kind,operationId,actorUid:actor.uid,listKey,inputHash,permissionRevision:actor.permissionRevision,accessVersion:actor.accessVersion??null,at,draft:{beforeRevision:input.expectedRevision,afterRevision:input.expectedRevision+1}};
  patch['sv_purchase_changes/'+operationId]=intent;
  patch['sv_purchase_exterior_receipts/'+operationId]=receipt;
  patch['sv_purchase_pending/'+operationId]=true;patch.sv_purchase_commercial_active=operationId;patch.sv_purchase_head=operationId;
  for(const path of ['sv_sale_delete_relations/config/ready','sv_commercial_pages_config/ready','sv_client_accounts_config/ready'])patch[path]=false;
  const draftAfter={...planned.draftAfter,actorUid:actor.uid,updatedAt:at};
  for(const [path,value]of Object.entries(draftAfter))if(path!=='documents')patch[draftPath+'/'+path]=copy(value);
  return{patch,intent,receipt,records,targetCount,planned};
 }
 return Object.freeze({build,difference});
});
