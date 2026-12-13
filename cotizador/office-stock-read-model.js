(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.SVV4OfficeStockReadModel=api;})(globalThis,function(){
 'use strict';
 // Same legacy shape boundary as purchase-order-models.stockFactory.clean.
 // Read-only classification: never normalizes or writes an operational record.
 const legacyFields=Object.freeze(['reservado','asignaciones','consumido','rendicionesOT','confirmacionesOT','regularizacionesOT','cancelacionesOT','correccionesOT']);
 const number=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0,revision=v=>Number.isSafeInteger(v)&&v>=0;
 function project(original){
  if(!original||typeof original!=='object'||Array.isArray(original))return{inventory:null,inventoryState:'pending',available:null,legacyFields:[],reason:'missing-or-invalid'};
  const legacy=legacyFields.filter(k=>Object.hasOwn(original,k)),inventory={};
  for(const k of ['general','enCompra','stockFlowRevision','reservado','consumido'])if(Object.hasOwn(original,k)){const value=original[k];if(value!==null&&(!['number','string','boolean'].includes(typeof value)||typeof value==='number'&&!Number.isFinite(value)))return{inventory:null,inventoryState:'pending',available:null,legacyFields:legacy,reason:'invalid-scalar'};inventory[k]=value;}
  inventory.revision=original._svReadRevision??0;
  if(legacy.length)return{inventory,inventoryState:'legacy',available:null,legacyFields:legacy,reason:'legacy-shape'};
  const known=number(original.general)&&revision(original.stockFlowRevision)&&revision(inventory.revision)&&(!Object.hasOwn(original,'enCompra')||number(original.enCompra));
  return{inventory:known?inventory:null,inventoryState:known?'ready':'pending',available:known?original.general:null,legacyFields:[],reason:known?null:'quantity-or-revision'};
 }
 function pending(original,reason){return{...project(original),inventory:null,inventoryState:'pending',available:null,reason};}
 function proof(original){const result=project(original);return{_svStockReadVersion:1,_svStockReadState:result.inventoryState,...(result.legacyFields.length?{_svStockReadLegacy:Object.fromEntries(result.legacyFields.map(k=>[k,true]))}:{})};}
 function fromProjection(value){
  if(!value||typeof value!=='object'||Array.isArray(value)||value._svStockReadVersion!==1||!['ready','pending','legacy'].includes(value._svStockReadState)||!revision(value._svReadRevision))return pending(value,'projection-proof-missing');
  const described=project(value),mask=value._svStockReadLegacy,marked=mask&&typeof mask==='object'&&!Array.isArray(mask)?Object.keys(mask):[];
  if(mask!=null&&(!marked.length||marked.some(k=>!legacyFields.includes(k)||mask[k]!==true)))return pending(value,'projection-proof-invalid');
  if(value._svStockReadState==='ready')return described.inventoryState==='ready'&&!marked.length?described:pending(value,'projection-proof-invalid');
  if(value._svStockReadState==='legacy')return marked.length&&described.legacyFields.every(k=>marked.includes(k))?{...described,inventoryState:'legacy',available:null,legacyFields:marked,reason:'legacy-shape'}:pending(value,'projection-proof-invalid');
  return pending(value,'projection-pending');
 }
 // Variante explícita para ensayar proyecciones sin alterar los productores activos.
 function withProjection(base){
  const domain='inventario_operativo';
  function summary(name,raw){
   const value=base.summary(name,raw);
   if(name===domain&&value)Object.assign(value,proof(raw));
   return value;
  }
  function plan(path,before,after,id){
   const patch=base.plan(path,before,after,id);
   const original=base.recordPath(path),parts=original.split('/');
   if(parts[1]===domain&&after!==null){
    Object.assign(patch[base.index+'/'+domain+'/'+parts[2]],proof(patch[original]));
   }
   return patch;
  }
  function parseIndex(name,value){
   const rows=base.parseIndex(name,value);
   if(name!==domain)return rows;
   for(const [id,row]of Object.entries(rows)){
    const source=value[id];
    if(value._svCoverage.stockReadVersion!==1||source._svStockReadVersion!==1)continue;
    const state=fromProjection(source).inventoryState;
    row._svStockReadVersion=1;
    row._svStockReadState=state;
    if(state==='legacy')row._svStockReadLegacy=base.clone(source._svStockReadLegacy);
   }
   return rows;
  }
  return Object.freeze({...base,summary,plan,parseIndex});
 }
 return Object.freeze({project,pending,proof,fromProjection,legacyFields,withProjection});
});
