(function(root,factory){
 'use strict';
 if(typeof module==='object'&&module.exports)module.exports=factory(
  require('./purchase-canonical-projections.v1'),require('./purchase-exterior-order-coverage.v1'),
  require('./purchase-exterior-cancel-projection.v1'),require('./purchase-preparation-cancel-clean.v1'));
 else root.SVPurchaseExteriorPorts=factory(root.SVPurchaseCanonicalProjections,root.SVPurchaseExteriorOrderCoverage,
  root.SVPurchaseExteriorCancelProjection,root.SVPurchasePreparationCancelClean);
})(globalThis,function(Canonical,Coverage,Projection,Cancel){
 'use strict';
 const key=x=>typeof x==='string'&&/^[-A-Za-z0-9_]{1,160}$/.test(x)&&!['__proto__','prototype','constructor'].includes(x);
 const review=()=>Object.assign(Error('Revisá la sesión, los originales y las órdenes de la preparación.'),{code:'SV_EXTERIOR_COVERAGE_REVIEW'});
 function create(root,{capture,current,canCancel}={}){
  const db=root.fbDB;
  if(!db||!Canonical?.graph||[capture,current,canCancel,root.fbRef,root.fbGet,root.fbQuery,root.fbOrderByChild,
   root.fbEqualTo,root.fbLimitToFirst].some(f=>typeof f!=='function'))throw review();
  const {financial,graph,projection}=Canonical;
  const model=Projection.build?Projection:Projection.create(Cancel.create(financial),projection,financial);
  async function plan({listKey,expectedHashes,operationId,at}={}){
   if(!key(listKey)||!key(operationId)||!expectedHashes||!Number.isSafeInteger(at)||at<1)throw review();
   const expected=structuredClone(expectedHashes),actor=capture();
   const valid=()=>root.fbDB===db&&root.navigator?.onLine!==false&&key(actor?.uid)&&current(actor)&&canCancel(actor,listKey)===true;
   function check(){if(!valid())throw review();}
   async function get(path,spec){
    check();
    const ref=root.fbRef(db,path);
    const query=spec?root.fbQuery(ref,root.fbOrderByChild(spec.orderByChild),root.fbEqualTo(spec.equalTo),root.fbLimitToFirst(spec.limitToFirst)):ref;
    const snapshot=await root.fbGet(query);
    check();
    if(typeof snapshot?.val!=='function')throw review();
    return snapshot.val();
   }
   const originals={},summaries={};
   async function load(id){
    const row=await get('sisventas/listas_materiales/'+id);
    if(!row||financial.sourceDigest(row)!==expected[id])throw review();
    originals[id]=row;
    summaries[id]=await get('sisventas/compras_resumen/listas_materiales/'+id);
   }
   await load(listKey);
   const list=originals[listKey],sources=list.origen==='conjunta'?list.sources:[];
   if(!Array.isArray(sources)||sources.length>20||sources.some(s=>!key(s?.listId)))throw review();
   const listKeys=[...new Set([listKey,...sources.map(s=>s.listId)])];
   if(Object.keys(expected).length!==listKeys.length)throw review();
   for(const id of listKeys.slice(1))await load(id);
   const verifier=Coverage.create({capture:()=>actor,current:valid,readFresh:path=>get(path),query:spec=>get(spec.path,spec),
    digest:financial.sourceDigest,validateConfig:graph.validateConfig,validateCoverage:graph.validateCoverage});
   const coverage=await verifier.collect({listKeys});
   check();
   return model.build({listKey,originals,summaries,expectedHashes:expected,operationId,actor:actor.uid,at,
    coverage,verifyCoverage:verifier.verifyCoverage});
  }
  return Object.freeze({plan});
 }
 return Object.freeze({create});
});
