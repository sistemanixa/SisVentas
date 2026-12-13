(function(root,factory){'use strict';const api=typeof module==='object'&&module.exports?factory(require('./purchase-order-models.v1'),require('./operational-read-model'),require('./stock-clean-commit.v1')):factory(root.SVPurchaseOrderModels,root.SVOperationalReadModel,root.SVStockCleanCommit);if(typeof module==='object'&&module.exports)module.exports=api;else root.SVPurchaseOrderReceiptAdapter=api;})(globalThis,function(Models,Projection,Commit){
 'use strict';
 const orderPath='sisventas/ordenes/',stockPath='sisventas/inventario_operativo/',summary='sisventas/compras_resumen/';
 const key=v=>typeof v==='string'&&/^[-A-Za-z0-9_]{1,128}$/.test(v)&&!['__proto__','prototype','constructor'].includes(v);
 const copy=v=>structuredClone(v),same=(a,b)=>{if(a===b)return true;if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;const keys=Object.keys(a);return keys.length===Object.keys(b).length&&keys.every(k=>Object.hasOwn(b,k)&&same(a[k],b[k]));};
 const error=(code,message)=>Object.assign(Error(message),{code}),review=()=>error('SV_OC_RECEIPT_REVIEW','La orden o sus saldos cambiaron. Volvé a preparar la recepción.');
 function create({readFresh,compareAndUpdate,capture,current,canReceive,operationId,now=Date.now,models=Models.create(),projectSale}={}){
  if([readFresh,compareAndUpdate,capture,current,canReceive,operationId,now].some(f=>typeof f!=='function')||typeof models?.plan!=='function')throw TypeError('Faltan los puertos de recepción condicional.');
  const prepared=new WeakMap(),pending=new Map(),busy=new Set();
  const scope=(uid,id)=>JSON.stringify([uid,id]);
  function active(actor,uid=actor?.uid){if(!actor||!key(uid)||actor.uid!==uid||!current(actor)||canReceive(actor)!==true)throw error('SV_OC_RECEIPT_SESSION','La sesión o el permiso de recepción cambió.');}
  async function read(actor,uid,path){active(actor,uid);const value=await readFresh(path);active(actor,uid);return copy(value);}
  function mirror(domain,record){const out=Projection.summary(domain,record);if(domain==='inventario_operativo'){if(Object.hasOwn(record,'reservado'))throw review();out.stockFlowRevision=record.stockFlowRevision;}return out;}
  function compose(path,before,after,id){const result=Projection.plan(path,before,after,id),domain=path.split('/')[1],record=result[path];result[summary+domain+'/'+path.split('/')[2]]=mirror(domain,record);return result;}
  async function prepare({orderKey,expectedRevision,lines}={}){
   if(!key(orderKey)||!Number.isSafeInteger(expectedRevision)||expectedRevision<0||!Array.isArray(lines)||lines.length<1||lines.length>100||Object.keys(lines).length!==lines.length)throw review();
   const actor=capture(),uid=actor?.uid;active(actor,uid);const scopeKey=scope(uid,orderKey);if(pending.has(scopeKey)||busy.has(scopeKey))throw error('SV_OC_RECEIPT_UNCONFIRMED','Revisá la recepción pendiente antes de repetir.');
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
   if(sale){const projected=await projectSale({saleKey:order.ventaFbKey,before:copy(sale),after:copy(plan.sale),operationId:id,readFresh:path=>original(path)});active(actor,uid);if(!projected||!projected.patch||!same(projected.patch['sisventas/ventas/'+order.ventaFbKey],plan.sale))throw error('SV_OC_RECEIPT_SALE_PROJECTION_REQUIRED','La proyección de venta no corresponde al costo calculado.');for(const[path,value]of Object.entries(projected.patch)){if(Object.hasOwn(patch,path))throw review();patch[path]=copy(value);}for(const[path,value]of Object.entries(projected.preconditions||{})){if(Object.hasOwn(preconditions,path)&&!same(preconditions[path],value))throw review();preconditions[path]=copy(value);}}
   preconditions['sisventas/config/stockFlow']={schema:1,ready:true,cutId};
   // The complete marker may contain reviewed technical metadata; bind the
   // actual original rather than pretending those fields do not exist.
   const marker=await read(actor,uid,'sisventas/config/stockFlow');if(marker?.schema!==1||marker.ready!==true||marker.cutId!==cutId)throw review();preconditions['sisventas/config/stockFlow']=marker;
   const event=plan.order.recepciones?.find(r=>r?.id===id);if(!event)throw review();
   const handle=Object.freeze({orderKey,operationId:id}),state={actor,uid,scopeKey,orderKey,id,cutId,patch:copy(patch),preconditions:copy(preconditions),event:copy(event),products,stamp};prepared.set(handle,state);return handle;
  }
  async function commit(handle){const state=prepared.get(handle);if(!state)throw review();const {actor,uid,scopeKey}=state;active(actor,uid);if(busy.has(scopeKey)||pending.has(scopeKey))throw error('SV_OC_RECEIPT_UNCONFIRMED','Hay una recepción pendiente.');prepared.delete(handle);busy.add(scopeKey);
   try{for(const[path,value]of Object.entries(state.preconditions))if(!same(await read(actor,uid,path),value))throw review();
    const io=Commit.create({readFresh,current:()=>current(actor)&&actor.uid===uid&&canReceive(actor)===true,update:async patch=>{let ack;try{ack=await compareAndUpdate({patch:copy(patch),preconditions:copy(state.preconditions),operationId:state.id,actor});}catch(cause){if(cause?.code==='SV_OC_RECEIPT_CONFLICT')throw Object.assign(error('VALIDATION_FAILED','Cambió una precondición de recepción.'),{cause});throw cause;}if(ack?.committed!==true||ack.operationId!==state.id)throw error('SV_OC_RECEIPT_UNCONFIRMED','Falta confirmar el intento condicional.');}});
    try{const result=await io.commit({cutId:state.cutId,operationId:state.id,patch:state.patch});return{status:result.status,orderKey:state.orderKey,operationId:state.id};}
    catch(cause){if(cause.code==='SV_STOCK_WRITE_UNCONFIRMED'){pending.set(scopeKey,state);throw Object.assign(error('SV_OC_RECEIPT_UNCONFIRMED','La recepción no se confirmó. Revisá el mismo intento antes de repetir.'),{operationId:state.id,cause});}throw cause;}
   }finally{busy.delete(scopeKey);}
  }
  async function resolve(orderKey){if(!key(orderKey))throw review();const actor=capture(),uid=actor?.uid;active(actor,uid);const scopeKey=scope(uid,orderKey),state=pending.get(scopeKey);if(!state)return{status:'none',orderKey};active(state.actor,state.uid);const order=await read(actor,uid,orderPath+orderKey),event=Array.isArray(order?.recepciones)?order.recepciones.find(r=>r?.id===state.id):null;if(!same(event,state.event))return{status:'unknown',orderKey,operationId:state.id};for(const productKey of state.products){const stock=await read(actor,uid,stockPath+productKey);if(stock?.operaciones?.[state.id]!==state.stamp)return{status:'unknown',orderKey,operationId:state.id};}pending.delete(scopeKey);return{status:'committed',orderKey,operationId:state.id,recovered:true};}
  return Object.freeze({prepare,commit,resolve});
 }
 return Object.freeze({create});
});
