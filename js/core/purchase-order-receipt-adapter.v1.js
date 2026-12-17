(function(root,factory){'use strict';const api=typeof module==='object'&&module.exports?factory(require('./purchase-order-models.v1'),require('./operational-read-model'),require('./stock-clean-commit.v1'),()=>require('./stock-model-digest')):factory(root.SVPurchaseOrderModels,root.SVOperationalReadModel,root.SVStockCleanCommit,()=>root.SVStockImages);if(typeof module==='object'&&module.exports)module.exports=api;else root.SVPurchaseOrderReceiptAdapter=api;})(globalThis,function(Models,Projection,Commit,images){
 'use strict';
 const orderPath='sisventas/ordenes/',stockPath='sisventas/inventario_operativo/',summary='sisventas/compras_resumen/';
 const key=v=>typeof v==='string'&&/^[-A-Za-z0-9_]{1,128}$/.test(v)&&!['__proto__','prototype','constructor'].includes(v);
 const copy=v=>structuredClone(v),same=(a,b)=>{if(a===b)return true;if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;const keys=Object.keys(a);return keys.length===Object.keys(b).length&&keys.every(k=>Object.hasOwn(b,k)&&same(a[k],b[k]));};
 const error=(code,message)=>Object.assign(Error(message),{code}),review=()=>error('SV_OC_RECEIPT_REVIEW','La orden o sus saldos cambiaron. Volvé a preparar la recepción.');
 function create({readFresh,compareAndUpdate,capture,current,canReceive,operationId,now=Date.now,models=Models.create(),projectSale,pendingStorage,databaseId,digestText,jointRecovery}={}){
  if([readFresh,compareAndUpdate,capture,current,canReceive,operationId,now].some(f=>typeof f!=='function')||typeof models?.plan!=='function')throw TypeError('Faltan los puertos de recepción condicional.');
  const prepared=new WeakMap(),pending=new Map(),busy=new Set();
  const scope=(uid,id)=>JSON.stringify([uid,id]);
  if(digestText!==undefined&&typeof digestText!=='function')throw TypeError('Falta la función de huella local.');
  const dbScope=databaseId??'memory';
  if(!key(dbScope)||pendingStorage&&['getItem','setItem','removeItem'].some(k=>typeof pendingStorage[k]!=='function'))throw TypeError('Falta el almacenamiento de recepción y su base.');
  if(pendingStorage&&!databaseId)throw TypeError('La recepción persistente necesita databaseId.');
  const storageError=cause=>Object.assign(error('SV_OC_RECEIPT_STORAGE_REVIEW','No se pudo verificar el intento pendiente. No se reenvió la recepción.'),{cause});
  const storageKey=(uid,orderKey)=>'sv.oc.receipt.pending.v1:'+dbScope+':'+uid+':'+orderKey;
  const canonical=v=>v==null?'null':Array.isArray(v)?'['+v.map(canonical).join(',')+']':typeof v==='object'?'{'+Object.keys(v).filter(k=>v[k]!==undefined).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}':JSON.stringify(v);
  async function fingerprint(event){const text=canonical(event);let value;if(digestText)value=await digestText(text);else{if(!globalThis.crypto?.subtle)throw storageError();const bytes=await globalThis.crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));value=Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,'0')).join('');}if(typeof value!=='string'||!/^[a-f0-9]{64}$/.test(value))throw storageError();return value;}
  function validIntent(value,uid,orderKey){return !!value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).sort().join(',')==='cutId,databaseId,eventHash,operationId,orderKey,products,schema,stamp,uid'&&(value.schema===1||value.schema===2)&&value.databaseId===dbScope&&value.uid===uid&&value.orderKey===orderKey&&key(value.operationId)&&key(value.cutId)&&Number.isSafeInteger(value.stamp)&&value.stamp>0&&Array.isArray(value.products)&&value.products.length>0&&value.products.length<=100&&Object.keys(value.products).length===value.products.length&&value.products.every(key)&&new Set(value.products).size===value.products.length&&typeof value.eventHash==='string'&&/^[a-f0-9]{64}$/.test(value.eventHash);}
  function lookup(uid,orderKey){try{let value;if(pendingStorage){const raw=pendingStorage.getItem(storageKey(uid,orderKey));if(raw===null)return;if(typeof raw!=='string'||raw.length>20000)throw storageError();value=JSON.parse(raw);}else value=pending.get(scope(uid,orderKey));if(value===undefined)return;if(!validIntent(value,uid,orderKey))throw storageError();return copy(value);}catch(cause){if(cause?.code==='SV_OC_RECEIPT_STORAGE_REVIEW')throw cause;throw storageError(cause);}}
  function remember(intent){if(lookup(intent.uid,intent.orderKey))throw error('SV_OC_RECEIPT_UNCONFIRMED','Hay una recepción pendiente.');try{if(pendingStorage)pendingStorage.setItem(storageKey(intent.uid,intent.orderKey),JSON.stringify(intent));else pending.set(scope(intent.uid,intent.orderKey),copy(intent));if(!same(lookup(intent.uid,intent.orderKey),intent))throw storageError();}catch(cause){throw storageError(cause);}}
  function forget(intent){try{const found=lookup(intent.uid,intent.orderKey);if(!found)return;if(!same(found,intent))throw storageError();if(pendingStorage)pendingStorage.removeItem(storageKey(intent.uid,intent.orderKey));else pending.delete(scope(intent.uid,intent.orderKey));if(lookup(intent.uid,intent.orderKey)!==undefined)throw storageError();}catch(cause){throw storageError(cause);}}

  function active(actor,uid=actor?.uid){if(!actor||!key(uid)||actor.uid!==uid||!current(actor)||canReceive(actor)!==true)throw error('SV_OC_RECEIPT_SESSION','La sesión o el permiso de recepción cambió.');}
  async function read(actor,uid,path){active(actor,uid);const value=await readFresh(path);active(actor,uid);return copy(value);}
  function mirror(domain,record){const out=Projection.summary(domain,record);if(domain==='inventario_operativo'){if(Object.hasOwn(record,'reservado'))throw review();out.stockFlowRevision=record.stockFlowRevision;}return out;}
  function compose(path,before,after,id){const result=Projection.plan(path,before,after,id),domain=path.split('/')[1],record=result[path];result[summary+domain+'/'+path.split('/')[2]]=mirror(domain,record);return result;}
  async function prepare({orderKey,expectedRevision,lines}={}){
   if(!key(orderKey)||!Number.isSafeInteger(expectedRevision)||expectedRevision<0||!Array.isArray(lines)||lines.length<1||lines.length>100||Object.keys(lines).length!==lines.length)throw review();
   const actor=capture(),uid=actor?.uid;active(actor,uid);const scopeKey=scope(uid,orderKey);if(lookup(uid,orderKey)||busy.has(scopeKey))throw error('SV_OC_RECEIPT_UNCONFIRMED','Revisá la recepción pendiente antes de repetir.');
   const input=copy(lines),io=Commit.create({readFresh,update:()=>{throw review();},current:()=>current(actor)&&actor.uid===uid&&canReceive(actor)===true});
   const cutId=await io.fence(),order=await read(actor,uid,orderPath+orderKey);
   if(!order||order._svSummary||order._svListSummary||(order._svReadRevision??0)!==expectedRevision||!Array.isArray(order.items))throw review();
   const inventory={},originals={},preconditions={},patch={};
   async function original(path){if(Object.hasOwn(originals,path))return originals[path];const value=await read(actor,uid,path);originals[path]=value;preconditions[path]=copy(value);return value;}
   originals[orderPath+orderKey]=order;preconditions[orderPath+orderKey]=copy(order);
   const oldOrderSummary=await original(summary+'ordenes/'+orderKey);if(!same(oldOrderSummary,mirror('ordenes',order)))throw review();
   const products=[...new Set(input.map(line=>order.items[line?.index]?.productoKey))];if(!products.every(key))throw review();
   for(const productKey of products){const value=await original(stockPath+productKey);if(!value)throw review();inventory[productKey]=value;const oldMirror=await original(summary+'inventario_operativo/'+productKey);if(!same(oldMirror,mirror('inventario_operativo',value)))throw review();}
   let sale=null;if(order.ventaId&&!order.ventaFbKey)throw review();if(order.ventaFbKey){if(!key(order.ventaFbKey)||typeof projectSale!=='function')throw error('SV_OC_RECEIPT_SALE_PROJECTION_REQUIRED','Falta el proyector autorizado de la venta vinculada.');sale=await original('sisventas/ventas/'+order.ventaFbKey);if(!sale)throw review();}
   const id=operationId();if(!key(id))throw review();const stamp=now();if(!Number.isSafeInteger(stamp)||stamp<=0)throw review();
   const plan=await models.plan('receipt',{operationId:id,orderKey,order,sale,inventory,lines:input,stamp,actor:uid});active(actor,uid);
   Object.assign(patch,compose(orderPath+orderKey,order,plan.order,id));
   for(const[productKey,value]of Object.entries(plan.inventory)){if(!Object.hasOwn(inventory,productKey))throw review();Object.assign(patch,compose(stockPath+productKey,inventory[productKey],value,id));}
   if(sale){
    const salePath='sisventas/ventas/'+order.ventaFbKey;
    const changes=[orderPath+orderKey,...Object.keys(plan.inventory).map(k=>stockPath+k)]
     .map(path=>({path,before:copy(originals[path]),after:copy(patch[path])}));
    changes.push({path:salePath,before:copy(sale),after:copy(plan.sale)});
    const digests=images();
    if(typeof digests?.sourceDigest!=='function')throw review();
    const expected={};
    for(const change of changes)expected[change.path]=await digests.sourceDigest(change.after);
    active(actor,uid);
    const projected=await projectSale({saleKey:order.ventaFbKey,before:copy(sale),after:copy(plan.sale),
     operationId:id,actor:uid,stamp,lines:copy(input),changes,readFresh:async path=>copy(await original(path))});
    active(actor,uid);
    if(!projected?.patch||!same(projected.patch[salePath],plan.sale))
     throw error('SV_OC_RECEIPT_SALE_PROJECTION_REQUIRED','La proyección de venta no corresponde al costo calculado.');
    if(projected.scope!=='complete-OC-source-changes'||!same(expected,projected.sourceAfter))throw review();
    for(const [path,value] of Object.entries(projected.patch)){
     if(path.startsWith('sisventas/')&&path!==salePath&&!Object.hasOwn(patch,path))throw review();
     if(Object.hasOwn(patch,path)&&!same(patch[path],value))throw review();
     patch[path]=copy(value);
    }
    for(const [path,value] of Object.entries(projected.preconditions||{})){
     if(Object.hasOwn(preconditions,path)&&!same(preconditions[path],value))throw review();
     preconditions[path]=copy(value);
    }
   }
   preconditions['sisventas/config/stockFlow']={schema:1,ready:true,cutId};
   // The complete marker may contain reviewed technical metadata; bind the
   // actual original rather than pretending those fields do not exist.
   const marker=await read(actor,uid,'sisventas/config/stockFlow');if(marker?.schema!==1||marker.ready!==true||marker.cutId!==cutId)throw review();preconditions['sisventas/config/stockFlow']=marker;
   const event=plan.order.recepciones?.find(r=>r?.id===id);if(!event)throw review();
   const eventHash=await fingerprint(event);active(actor,uid);const handle=Object.freeze({orderKey,operationId:id}),state={actor,uid,scopeKey,orderKey,id,cutId,patch:copy(patch),preconditions:copy(preconditions),eventHash,products,stamp};prepared.set(handle,state);return handle;
  }
  async function commit(handle){const state=prepared.get(handle);if(!state)throw review();const {actor,uid,scopeKey,orderKey}=state;active(actor,uid);if(busy.has(scopeKey)||lookup(uid,orderKey))throw error('SV_OC_RECEIPT_UNCONFIRMED','Hay una recepción pendiente.');prepared.delete(handle);busy.add(scopeKey);
   const intent={schema:jointRecovery?2:1,databaseId:dbScope,uid,orderKey,operationId:state.id,cutId:state.cutId,stamp:state.stamp,products:copy(state.products),eventHash:state.eventHash};let remembered=false,submitted=false;
   function cleanupConfirmed(cause){try{forget(intent);}catch(cleanup){throw Object.assign(error('SV_OC_RECEIPT_CLEANUP_REQUIRED','La recepción se confirmó; falta limpiar el pendiente local.'),{committed:true,operationId:state.id,orderKey,cause:cleanup});}if(cause)throw cause;}
   try{for(const[path,value]of Object.entries(state.preconditions))if(!same(await read(actor,uid,path),value))throw review();
    const io=Commit.create({readFresh,current:()=>current(actor)&&actor.uid===uid&&canReceive(actor)===true,update:async patch=>{let ack;remember(intent);remembered=true;active(actor,uid);submitted=true;try{ack=await compareAndUpdate({patch:copy(patch),preconditions:copy(state.preconditions),operationId:state.id,actor});}catch(cause){if(cause?.code==='SV_OC_RECEIPT_CONFLICT')throw Object.assign(error('VALIDATION_FAILED','Cambió una precondición de recepción.'),{cause});throw cause;}if(ack?.committed!==true||ack.operationId!==state.id)throw error('SV_OC_RECEIPT_UNCONFIRMED','Falta confirmar el intento condicional.');}});
    try{const result=await io.commit({cutId:state.cutId,operationId:state.id,patch:state.patch});cleanupConfirmed();return{status:result.status,orderKey,operationId:state.id};}
    catch(cause){if(cause.code==='SV_OC_RECEIPT_CLEANUP_REQUIRED')throw cause;if(cause.committed===true){cleanupConfirmed(cause);}if(!submitted){if(remembered)forget(intent);throw cause.code==='SV_STOCK_WRITE_UNCONFIRMED'&&cause.cause?cause.cause:cause;}if(cause.code==='SV_STOCK_WRITE_REJECTED'){forget(intent);throw cause;}if(cause.code==='SV_STOCK_WRITE_UNCONFIRMED')throw Object.assign(error('SV_OC_RECEIPT_UNCONFIRMED','La recepción no se confirmó. Revisá el mismo intento antes de repetir.'),{operationId:state.id,cause});throw cause;}
   }finally{busy.delete(scopeKey);}
  }
  async function originState(actor,intent,order,event,stocks){
   const {uid,operationId,orderKey,eventHash,stamp,cutId}=intent;
   if(!jointRecovery||jointRecovery.cutId!==cutId||!Array.isArray(event.items)||!event.items.length||event.items.length>100)return;
   const pairs=[],indices=new Set();
   for(const line of event.items){
    const i=line?.index,sku=order.items?.[i]?.productoKey;
    if(!Number.isSafeInteger(i)||i<0||indices.has(i)||!key(sku)||!stocks.has(sku)||
       !Number.isFinite(line.cantidad)||line.cantidad<=0||!Number.isFinite(line.costoUnitarioReal)||line.costoUnitarioReal<0)return;
    indices.add(i);pairs.push([i,sku]);
   }
   if(new Set(pairs.map(pair=>pair[1])).size!==stocks.size)return;
   const bindingHash=await fingerprint(['joint-receipt-v1',orderKey,operationId,uid,eventHash,pairs]);
   active(actor,uid);
   const record=await jointRecovery.read(operationId,orderKey);
   active(actor,uid);
   const expected={schema:1,operationId,orderKey,actorUid:uid,stamp,eventHash,bindingHash};
   if(!order.anulada&&!order.anulacionRecepcion&&order.estado!=='cancelada')return same(record,expected)?'received':undefined;
   const terminal=order.anulacionRecepcion,id=terminal?.operationId;
   if(order.anulada!==true||order.estado!=='cancelada'||!key(id)||id===operationId||
      !same(record,{...expected,reversedBy:id})||terminal.schema!==1||terminal.cutId!==cutId||
      terminal.sourceKey!==id||terminal.kind!==terminal.declaration?.kind||
      !['incorrect-entry','supplier-return'].includes(terminal.kind)||
      terminal.evidenceOrigin!=='authorized-responsible-declaration'||!key(terminal.actor)||
      !Number.isSafeInteger(terminal.stamp)||terminal.stamp<stamp||!Array.isArray(terminal.products)||
      !same(terminal.receiptIds,order.recepciones.map(r=>r.id))||
      !same(terminal.declaration?.receiptIds,terminal.receiptIds))return;
   if(!Array.isArray(order.items)||!order.items.length||order.items.length>100)return;
   const expectedProducts=new Set();
   for(const row of order.items){
    const ordered=row?.cantidadOrdenada??row?.cantidad,received=row?.cantidadRecibida??0;
    if(!key(row?.productoKey)||!Number.isFinite(ordered)||!Number.isFinite(received)||received<0||received>ordered)return;
    if(ordered>0)expectedProducts.add(row.productoKey);
   }
   if(expectedProducts.size!==terminal.products.length||new Set(terminal.products).size!==expectedProducts.size)return;
   for(const sku of terminal.products){
    if(!expectedProducts.has(sku))return;
    const stock=stocks.has(sku)?stocks.get(sku):await read(actor,uid,stockPath+sku);
    if(stock?.operaciones?.[id]!==terminal.stamp)return;
   }
   for(const sku of stocks.keys())if(!expectedProducts.has(sku))return;
   return 'reversed';
  }
  async function resolve(orderKey){if(!key(orderKey))throw review();const actor=capture(),uid=actor?.uid;active(actor,uid);const intent=lookup(uid,orderKey);if(!intent)return{status:'none',orderKey};const order=await read(actor,uid,orderPath+orderKey),matches=Array.isArray(order?.recepciones)?order.recepciones.filter(r=>r?.id===intent.operationId):[];if(matches.length!==1||matches[0].usuario!==uid||matches[0].ts!==intent.stamp)return{status:'unknown',orderKey,operationId:intent.operationId};const eventHash=await fingerprint(matches[0]);active(actor,uid);if(eventHash!==intent.eventHash)return{status:'unknown',orderKey,operationId:intent.operationId};const stocks=new Map();for(const productKey of intent.products){const stock=await read(actor,uid,stockPath+productKey);stocks.set(productKey,stock);if(stock?.operaciones?.[intent.operationId]!==intent.stamp)return{status:'unknown',orderKey,operationId:intent.operationId};}
   let evidence;
   if(intent.schema===2||jointRecovery){
    try{evidence=await originState(actor,intent,order,matches[0],stocks);}catch{active(actor,uid);}
    active(actor,uid);
    if(!evidence)return{status:'unknown',reason:'origin',orderKey,operationId:intent.operationId};
    // The provider may still hold the original cut after a restart. Check
    // the live marker after the last asynchronous proof, before local cleanup.
    let marker;
    try{marker=await read(actor,uid,'sisventas/config/stockFlow');}
    catch{active(actor,uid);}
    active(actor,uid);
    if(marker?.schema!==1||marker.ready!==true||marker.cutId!==intent.cutId)
     return{status:'unknown',reason:'cut',orderKey,operationId:intent.operationId};
   }
   try{forget(intent);}catch(cause){throw Object.assign(error('SV_OC_RECEIPT_CLEANUP_REQUIRED','La recepción se confirmó; falta limpiar el pendiente local.'),{committed:true,operationId:intent.operationId,orderKey,cause});}return{status:'committed',orderKey,operationId:intent.operationId,recovered:true,...(evidence==='reversed'?{reversed:true}:{})};}
  return Object.freeze({prepare,commit,resolve});
 }
 return Object.freeze({create});
});
