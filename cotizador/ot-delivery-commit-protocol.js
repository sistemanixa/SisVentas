'use strict';
// Reserved writer evidence, derived from full records under the existing lease.
const {digest,parts}=require('./labor-guard');
const Policy=require('./ot-lifecycle-policy'),Rows=require('./ot-material-rows-model'),State=require('./ot-material-state');
const base='sisventas/ordenes_trabajo';
const fields=['cod','codigo','sku','productoKey','adicionalOT','origen','destinoVenta','ventaDestinoFbKey','ventaDestinoId','origenMaterialHistorico','entregada','custodiaActiva','entregadoEn','entregadoPor','entregadoA'];
const fail=()=>Object.assign(Error('El cambio de entrega requiere el protocolo autorizado de OT.'),{statusCode:409,code:'SV_OT_DELIVERY_PROTOCOL'});
async function batch(values,work){const out=[];for(let i=0;i<values.length;i+=6)out.push(...await Promise.all(values.slice(i,i+6).map((value,j)=>work(value,i+j))));return out;}
function projection(ot){const materiales=Object.entries(ot?.materiales||{}).filter(([,row])=>row&&((row.entregada!=null&&Number(row.entregada)!==0)||row.custodiaActiva===true||['entregadoEn','entregadoPor','entregadoA'].some(k=>row[k]!=null))).map(([index,row])=>[index,Object.fromEntries(fields.filter(k=>row[k]!==undefined).map(k=>[k,row[k]]))]);const remitosEntrega=ot?.remitosEntrega??null;return {ventaFbKey:materiales.length||remitosEntrega?ot?.ventaFbKey??null:null,materiales,remitosEntrega};}
function apply(record,path,value){if(!path.length)return structuredClone(value);let out=structuredClone(record)||{},at=out;for(const key of path.slice(0,-1)){if(!at[key]||typeof at[key]!=='object')at[key]={};at=at[key];}if(value===null)delete at[path.at(-1)];else at[path.at(-1)]=structuredClone(value);return out;}
async function claims({patch,lease,actor,read,query,otDeleteStockProtocol=null}){
 if(actor?.compoundOTDeleteStockVersion===1){if(typeof otDeleteStockProtocol?.assertPrepared!=='function')throw fail();await otDeleteStockProtocol.assertPrepared(actor.otDeleteStockCommitProof,actor,lease,patch);return{svOTDeliveryUnchanged:false,svOTDeliveryCommitVersion:1,svOTDeliveryHistoricalVerified:false};}

 // These promises belong only to this commit check, never another operation,
 // user or planning phase. Missing and ambiguous products remain checked.
 const pendingReads=new Map(),pendingQueries=new Map(),originalRead=read,originalQuery=query;
 read=async path=>{if(!pendingReads.has(path))pendingReads.set(path,Promise.resolve().then(()=>originalRead(path)));return structuredClone(await pendingReads.get(path));};
 if(typeof originalQuery==='function')query=async(path,field,value)=>{const id=JSON.stringify([path,field,value]);if(!pendingQueries.has(id))pendingQueries.set(id,Promise.resolve().then(()=>originalQuery(path,field,value)));return structuredClone(await pendingQueries.get(id));};
 const grouped=new Map(),inventoryEdits=new Map(),inventoryBase='sisventas/inventario_operativo';
 for(const [path,value]of Object.entries(patch)){
  const keys=parts(path),normalized=keys.join('/');
  if(normalized===base||base.startsWith(normalized+'/'))throw fail();
  if(normalized===inventoryBase)throw fail();
  if(normalized.startsWith(inventoryBase+'/')){
   if(keys.some(k=>['__proto__','prototype','constructor'].includes(k)))throw fail();
   const id=keys[2];if(!inventoryEdits.has(id))inventoryEdits.set(id,[]);inventoryEdits.get(id).push({keys:keys.slice(3),value});
  }
  if(!normalized.startsWith(base+'/'))continue;
  if(keys.some(k=>['__proto__','prototype','constructor'].includes(k)))throw fail();
  const id=keys[2];if(!grouped.has(id))grouped.set(id,[]);grouped.get(id).push({keys:keys.slice(3),value});
 }
 for(const edits of inventoryEdits.values())for(let i=0;i<edits.length;i++)for(let j=0;j<i;j++){const a=edits[i].keys.join('/'),b=edits[j].keys.join('/');if(a===b||!a||!b||a.startsWith(b+'/')||b.startsWith(a+'/'))throw fail();}
 // Only receipt validation uses the proposed inventory. Product identity and OT
 // transition preconditions continue to read committed originals.
 const inventoryOriginal=new Map(),readOriginal=async path=>{
  const keys=parts(path);if(keys.length!==3||keys.slice(0,2).join('/')!==inventoryBase)return read(path);
  if(!inventoryOriginal.has(path))inventoryOriginal.set(path,read(path));
  return structuredClone(await inventoryOriginal.get(path));
 };
 const inventoryAfter=new Map(),receiptRead=async path=>{
  if(!path.startsWith(inventoryBase+'/'))return read(path);
  const keys=parts(path),id=keys[2],edits=inventoryEdits.get(id);if(!edits)return readOriginal(path);
  if(!inventoryAfter.has(id))inventoryAfter.set(id,(async()=>{let value=await readOriginal(inventoryBase+'/'+id);for(const edit of edits)value=apply(value,edit.keys,edit.value);return value;})());
  let value=await inventoryAfter.get(id);for(const key of keys.slice(3))value=value?.[key];return value===undefined?null:structuredClone(value);
 };

 // A sale cascade can remove delivery evidence only if the exact stock
 // reversal is in the same coordinated patch.
 if(actor.operation==='sale-delete'&&inventoryEdits.size){
  const saleKey=actor.input?.ventaKey;
  if(actor.input?.undoUnperformedDelivery!==true||inventoryEdits.size!==1||actor.mode!=='user'||actor.role!=='admin'||actor.financialAction!=='ventas.eliminar'||
     actor.uid!==lease.actorUid||actor.opId!==lease.opId||!saleKey||
     patch['sisventas/ventas/'+saleKey]!==null||grouped.size!==1)throw fail();
  const [[otKey,edits]]=grouped;
  if(edits.length!==1||edits[0].keys.length||edits[0].value!==null)throw fail();
  const orders={[otKey]:await read(base+'/'+otKey)};
  if(!orders[otKey])throw fail();
  const reversal=await require('./sale-delete-delivery-reversal').prepare({
   read,saleKey,orders,assertPristine:require('./sale-delete-activity').assertNoPhysicalOT
  });
  if(!reversal.verified.has(otKey)||Object.keys(reversal.patch).length!==inventoryEdits.size)throw fail();
  for(const [id,stockEdits] of inventoryEdits){
   const path=inventoryBase+'/'+id;
   if(stockEdits.length!==1||stockEdits[0].keys.length||!Object.hasOwn(reversal.patch,path))throw fail();
   // The coordinated writer adds its summary revision after planning.
   const value=structuredClone(stockEdits[0].value);
   const expected=structuredClone(reversal.patch[path]);
   for(const item of [value,expected]){
    delete item._svReadRevision;
    delete item._svReadOperation;
   }
   if(digest(value)!==digest(expected))throw fail();
  }
  return {svOTDeliveryUnchanged:false,svOTDeliveryCommitVersion:1,svOTDeliveryHistoricalVerified:false,svSaleDeleteReversalOT:otKey,svSaleDeleteReversalSale:saleKey,svSaleDeleteReversalProduct:[...inventoryEdits.keys()][0]};
 }
 const token=Policy.token(actor,lease);let historical=false,changed=false;
 for(const [id,edits]of grouped){
  // Reject overlapping patches; the server must not guess their ordering.
  for(let i=0;i<edits.length;i++)for(let j=0;j<i;j++){const a=edits[i].keys.join('/'),b=edits[j].keys.join('/');if(a===b||!a||!b||a.startsWith(b+'/')||b.startsWith(a+'/'))throw fail();}
  const before=await read(base+'/'+id);let after=before;for(const edit of edits)after=apply(after,edit.keys,edit.value);
  const custody=token.svOTLifecycleVersion===1&&token.svOTLifecycleOTKey===id&&token.svOTLifecycleKind==='custody';
  let transitions;
  if(custody){
   if(digest(before?.items??null)!==digest(after?.items??null))throw fail();
   const materialInput=digest(before?.materiales??null)===digest(after?.materiales??null)?Rows.persisted(Rows.view(before)):after?.materiales;
   transitions=require('./ot-lifecycle-model').materialChanges(before,materialInput,'custody');
   const validations=[];
   const resolved=await batch(transitions,async(transition,rowIndex)=>{if(!transition.needsStockReceipt&&!transition.needsProductBinding)return null;try{const productKey=await State.resolveProduct(transition.target,{read,query,source:transition.needsProductBinding?transition.source:null});return{transition,productKey,rowKey:String(rowIndex)};}catch(error){if(error.code==='SV_OT_MATERIAL_REVIEW')throw fail();throw error;}});validations.push(...resolved.filter(Boolean));
   await batch(validations,async entry=>{try{await State.verifyReceipt({ot:before,otKey:id,transition:entry.transition,productKey:entry.productKey,read:receiptRead,stockExceptionContext:{actor,lease,group:validations.filter(v=>v.productKey===entry.productKey),readOriginal,query}});}catch(error){if(error.code==='SV_OT_MATERIAL_REVIEW')throw fail();throw error;}});
   // Passive persistence retains the authoritative items history; it is not a
   // new delivery merely because Rows.persisted materializes the source row.
   if(digest(projection({...before,materiales:Rows.persisted(Rows.view(before))}))===digest(projection(after)))continue;
  }
  if(digest(projection(before))===digest(projection(after)))continue;
  changed=true;
  if(token.svOTLifecycleVersion!==1||token.svOTLifecycleOTKey!==id)throw fail();
  if(token.svOTLifecycleKind==='delivery')continue;
  // Only the existing recovery model may initialize a previously recovered row.
  if(token.svOTLifecycleKind!=='custody'||digest(before?.remitosEntrega??null)!==digest(after?.remitosEntrega??null)||before?.ventaFbKey!==after?.ventaFbKey)throw fail();
  const source=Rows.view(before),targets=after?.materiales;
  const expected=Rows.persisted(source).map((row,i)=>transitions[i].recovery?targets[i]:row);
  if(digest(projection({...before,materiales:expected}))!==digest(projection(after)))throw fail();
  if(!transitions.some(t=>t.recovery))throw fail();
  historical=true;
 }
 return {svOTDeliveryUnchanged:!changed,svOTDeliveryCommitVersion:1,svOTDeliveryHistoricalVerified:historical};
}
module.exports={claims,projection};
