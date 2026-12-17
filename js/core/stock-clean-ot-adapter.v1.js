(function(root,factory){
 const api=typeof module==='object'&&module.exports
  ?factory(require('./stock-clean-commit.v1'),require('./stock-clean-ot-patch.v1'),require('./stock-clean.v1'))
  :factory(root.SVStockCleanCommit,root.SVStockCleanOTPatch,root.SVStockClean);
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.SVStockCleanOTAdapter=api;
})(globalThis,function(Commit,Patch,Model){
 'use strict';
 const otPath='sisventas/ordenes_trabajo/',stockPath='sisventas/inventario_operativo/',mirrorPath='sisventas/compras_resumen/inventario_operativo/';
 const key=value=>typeof value==='string'&&/^[-A-Za-z0-9_]{1,128}$/.test(value)&&!['__proto__','prototype','constructor'].includes(value);
 const kinds=new Set(['delivery','installation','returnPending','returnReceived','custody']);
 const moving=new Set(['delivery','returnReceived']);
 const fail=(code,message)=>Object.assign(Error(message),{code});
 function create({readFresh,update,joint,conditionalUpdate,capture,current,operationId,isService,now=Date.now,pendingStorage,databaseId}){
  if(conditionalUpdate!==undefined){
   if(typeof conditionalUpdate!=='function'||joint!==undefined||update!==undefined)throw TypeError('El puerto condicional debe ser exclusivo.');
   update=conditionalUpdate;
  }
  if([readFresh,update,capture,current,operationId,isService,now].some(fn=>typeof fn!=='function'))throw TypeError('Faltan los puertos de OT.');
  if(joint!==undefined&&typeof joint!=='function')throw TypeError('Falta la confirmación conjunta de OT.');
  const prepared=new WeakMap(),busy=new Set(),memory=new Map();
  const scope=(actor,otKey)=>JSON.stringify([actor.uid,otKey]);
  const retired=()=>fail('SV_STOCK_SESSION','La sesión cambió.');
  const review=()=>fail('SV_STOCK_OT_REVIEW','La OT o el inventario cambiaron. Volvé a abrirlos.');
  const uncertain=()=>fail('SV_STOCK_WRITE_UNCONFIRMED','Revisá el estado de la misma operación antes de repetir.');
  if(pendingStorage&&(!key(databaseId)||['getItem','setItem','removeItem'].some(k=>typeof pendingStorage[k]!=='function')))throw TypeError('Falta identificar la base de datos.');
  const storageKey=id=>'sv.stock.pending.v1:'+databaseId+':'+id;
  function lookup(id,receipt=false){
   if(!pendingStorage)return memory.get(id);
   const raw=pendingStorage.getItem(storageKey(id));
   if(raw===null)return;
   const intent=JSON.parse(raw),cert=intent?.expected?.certificate;
   // Only records serialized by remember are eligible for ACK-only recovery.
   // Round-tripping also detects duplicate JSON keys before any remote read.
   if(receipt&&JSON.stringify(intent)!==raw)throw uncertain();
   if(!key(intent?.operationId)||cert?.operationId!==intent.operationId||
      JSON.stringify([cert.authority?.uid,cert.otKey])!==id||
      !intent.expected.pointers||!Object.keys(intent.expected.pointers).every(key))throw uncertain();
   return intent;
  }
  function remember(id,intent){
   if(lookup(id))throw uncertain();
   if(pendingStorage)pendingStorage.setItem(storageKey(id),JSON.stringify(intent));
   else memory.set(id,intent);
  }
  function forget(id,intent,actor){
   const raw=actor&&pendingStorage?pendingStorage.getItem(storageKey(id)):JSON.stringify(lookup(id));
   if(actor&&!current(actor))throw retired();
   if(raw!==JSON.stringify(intent))return false;
   if(pendingStorage)pendingStorage.removeItem(storageKey(id));
   else memory.delete(id);
   return true;
  }
  function port(actor){
   if(!actor||!key(actor.uid)||!current(actor))throw retired();
   return Commit.create({readFresh,update,current:()=>current(actor)});
  }
  async function read(actor,path){
   if(!current(actor))throw retired();
   const value=await readFresh(path);
   if(!current(actor))throw retired();
   return value;
  }
  async function prepare({otKey,kind,expectedRevision}){
   if(!key(otKey)||!kinds.has(kind)||!Number.isSafeInteger(expectedRevision)||expectedRevision<0)throw review();
   const actor=capture(),io=port(actor),id=scope(actor,otKey);
   if(lookup(id)||busy.has(id))throw uncertain();
   const [cutId,original]=await Promise.all([io.fence(),read(actor,otPath+otKey)]);
   if(!original||(original.stockFlowRevision??0)!==expectedRevision||original.eliminado===true&&kind==='delivery')throw review();
   const handle=Object.freeze({atomicStock:true,otKey,kind});
   prepared.set(handle,{actor,cutId,original:structuredClone(original)});
   return handle;
  }
  async function save(handle,lines){
   const state=prepared.get(handle);
   if(!state||!Array.isArray(lines)||lines.length<1||lines.length>Model.MAX_SLOTS)throw review();
   const {actor,cutId,original}=state,{otKey,kind}=handle,scopeKey=scope(actor,otKey);
   const io=port(actor);
   if(lookup(scopeKey)||busy.has(scopeKey))throw uncertain();
   prepared.delete(handle);
   busy.add(scopeKey);
   try{
    const input=structuredClone(lines),inventory=Object.create(null);
    let selected=input;
    if(input.some(l=>l&&Object.hasOwn(l,'undoDelivery'))){
     if(kind!=='delivery'||actor.role!=='admin'||(!conditionalUpdate&&(!joint||!pendingStorage))||
        input.length!==1||Object.keys(input[0]).length!==1)throw review();
     const target=Patch.undoTarget(original,input[0].undoDelivery,otKey);
     if(!target)throw review();
     selected=target.selected;
    }
    const absentStocks=new Set();
    const regularizeDelivery=kind==='delivery'&&selected===input&&!!(joint||conditionalUpdate);
    const products=[...new Set(selected.map(line=>line?.productKey))];
    if(!products.every(key))throw review();
    // Verify using canonical products, never a catalogue root or cached rows.
    const catalog=Object.create(null);
    for(const sku of products){
     const product=await read(actor,'sisventas/productos/'+sku);
     if(!product)throw review();
     let stock,summary;
     catalog[sku]=product;
     if(moving.has(kind)){
      [stock,summary]=await Promise.all([read(actor,stockPath+sku),read(actor,mirrorPath+sku)]);
      // Una ausencia doble comprobada se protege con ambas precondiciones en Joint.
      if(regularizeDelivery&&stock===null&&summary===null){
       absentStocks.add(sku);
       inventory[sku]={general:0,stockFlowRevision:0,_svReadRevision:0};
       continue;
      }
      if(!stock||!summary||stock.general!==summary.general||!Number.isSafeInteger(stock.stockFlowRevision)||
       stock.stockFlowRevision<0||stock.stockFlowRevision>=Number.MAX_SAFE_INTEGER||
       stock.stockFlowRevision!==summary.stockFlowRevision||
       ['reservado','consumido','asignaciones','rendicionesOT'].some(k=>Object.hasOwn(stock,k)||Object.hasOwn(summary,k))||
       !Number.isSafeInteger(stock._svReadRevision)||stock._svReadRevision<0||stock._svReadRevision>=Number.MAX_SAFE_INTEGER||
       stock._svReadRevision!==summary._svReadRevision||stock._svReadOperation!==summary._svReadOperation)throw review();
      inventory[sku]=stock;
     }
    }
    if(selected.some(line=>!key(line.rowKey)||!original.materiales?.[line.rowKey]||
     isService(original.materiales[line.rowKey],catalog[line.productKey])!==false))throw review();
    const op=operationId(),at=now();
    const patch=Patch.build({jointEvidence:!!(joint||conditionalUpdate),model:Model,regularizeDelivery,absentStocks,operationId:op,otKey,original,inventory,kind,lines:input,cutId,authority:actor,actorName:actor.name,at,catalog});
    const pointers={};
    for(const [sku,stock] of Object.entries(inventory)){
     for(const field of ['general','stockFlowRevision'])patch[mirrorPath+sku+'/'+field]=patch[stockPath+sku+'/'+field];
     for(const prefix of [stockPath,mirrorPath]){
      patch[prefix+sku+'/_svReadRevision']=stock._svReadRevision+1;
      patch[prefix+sku+'/_svReadOperation']=op;
     }
     pointers[sku]=patch[stockPath+sku+'/stockTransition'];
    }
    const intent={operationId:op,expected:{certificate:patch[otPath+otKey+'/stockTransition'],pointers}};
    // Persist before dispatch so reloading during a write cannot lose the intent.
    remember(scopeKey,intent);
    if(intent.expected.certificate.kind==='undoDelivery'&&JSON.stringify(lookup(scopeKey))!==JSON.stringify(intent))throw uncertain();
    let result;
    try{
     const writer=joint===undefined?io:Commit.create({readFresh,current:()=>current(actor),update:async()=>{
      const ack=await joint({otKey,kind,cutId,operationId:op,at,expectedRevision:original.stockFlowRevision??0,
       lines:input,expectedPatch:structuredClone(patch)});
      if(ack?.committed!==true||ack.operationId!==op)throw uncertain();
     }});
     result=await writer.commit({cutId,operationId:op,patch});
    }
    catch(error){if(error?.code!=='SV_STOCK_WRITE_UNCONFIRMED')forget(scopeKey,intent);throw error;}
    forget(scopeKey,intent);
    return result;
   }finally{busy.delete(scopeKey);}
  }
  function completeDelivery(intent){
   const {operationId,expected}=intent;
   const {certificate:c,pointers}=expected;
   return Object.keys(intent).length===2&&Object.keys(expected).length===2&&
    c.kind==='delivery'&&c.schema===1&&key(c.cutId)&&Number.isSafeInteger(c.afterOTRevision)&&
    Array.isArray(c.lines)&&c.lines.length>0&&c.lines.length===c.lineCount&&
    Array.isArray(c.groups)&&c.groups.length>0&&c.groups.length===c.groupCount&&
    typeof pointers==='object'&&!Array.isArray(pointers)&&Object.keys(pointers).length===c.groupCount&&
    c.groups.every((g,i)=>g?.index===i&&g.operationId===operationId&&key(g.productKey)&&
     Object.hasOwn(pointers,g.productKey)&&pointers[g.productKey]?.group===i&&
     pointers[g.productKey].otKey===c.otKey&&pointers[g.productKey].operationId===operationId);
  }
  // Receipt-only never marks a cached document or its notes as current.
  const resolveReceipt=otKey=>recover(otKey,undefined,true);
  const resolve=({otKey},readConfirmed)=>recover(otKey,readConfirmed,false);
  async function recover(otKey,readConfirmed,receipt){
   if(!key(otKey))throw review();
   const actor=capture(),io=port(actor),id=scope(actor,otKey);
   if(busy.has(id))throw uncertain();
   let intent;
   try{intent=lookup(id,receipt);}
   catch(error){
    if(!current(actor))throw retired();
    if(!receipt)throw error;
    return {status:'unknown'};
   }
   if(!current(actor))throw retired();
   if(!intent)return {status:'none'};
   const unknown={status:'unknown',operationId:intent.operationId};
   if(receipt&&!completeDelivery(intent))return unknown;
   // Leer el documento antes de los punteros para no reutilizar evidencia anterior.
   let ot;
   const result=await io.resolve({...intent,readEvidence:async()=>{
    if(readConfirmed)ot=await readConfirmed(otKey,intent.operationId);
    if(!current(actor))throw retired();
    const certificate=readConfirmed?ot?.stockTransition:await read(actor,otPath+otKey+'/stockTransition');
    const pointers={};
    for(const sku of Object.keys(intent.expected.pointers))pointers[sku]=await read(actor,stockPath+sku+'/stockTransition');
    return {certificate,pointers};
   }});
   if(result.status!=='committed')return result;
   if(!current(actor))throw retired();
   if(receipt){
    try{
     const removed=forget(id,intent,actor);
     const remains=pendingStorage?pendingStorage.getItem(storageKey(id))!==null:memory.has(id);
     if(!current(actor))throw retired();
     if(!removed||remains)return unknown;
    }catch(error){
     if(!current(actor)||error?.code==='SV_STOCK_SESSION')throw retired();
     return unknown;
    }
    return {status:'committed',operationId:intent.operationId,requiresRefresh:true};
   }
   forget(id,intent);
   return readConfirmed?{...result,ot}:result;
  }
  return Object.freeze({prepare,save,resolve,resolveReceipt});
 }
 return Object.freeze({create});
});
