(function(root,factory){'use strict';const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.SVPurchaseExteriorOrderCoverage=api;})(globalThis,function(){
 'use strict';const ROOT='sv_sale_delete_relations/v1',CONFIG='sv_sale_delete_relations/config';
 const key=v=>typeof v==='string'&&/^[-A-Za-z0-9_]{1,160}$/.test(v)&&!['constructor','prototype','__proto__'].includes(v);
 const fail=()=>Object.assign(Error('No se pudo verificar la ausencia de órdenes de la preparación.'),{code:'SV_PURCHASE_ORDER_COVERAGE_REVIEW'});
 function create({readFresh,query,capture,current,digest,validateCoverage,validateConfig}){
  if([readFresh,query,capture,current,digest,validateCoverage,validateConfig].some(fn=>typeof fn!=='function'))throw TypeError('Faltan puertos de cobertura de órdenes.');
  const certificates=new WeakMap();
  const keysFor=keys=>{if(!Array.isArray(keys)||keys.length<1||keys.length>21||keys.some(k=>!key(k))||new Set(keys).size!==keys.length)throw fail();return [...keys].sort();};
  async function collect({listKeys}){
   const keys=keysFor(listKeys),actor=capture(),check=()=>{if(!current(actor))throw fail();};check();
   const read=async p=>{check();const v=await readFresh(p,actor);check();return v;};
   const before=await read(ROOT+'/coverage'),config=await read(CONFIG);validateCoverage(before);validateConfig(config,before);
   const conditions=[];
   for(const listKey of keys){const spec={path:'sisventas/ordenes',orderByChild:'listaMaterialesId',equalTo:listKey,limitToFirst:1};check();const result=await query(Object.freeze({...spec}),actor);check();
    // A nonempty result or {} is NOT a certified absence. RTDB empty query is null.
    if(result!==null)throw fail();conditions.push({...spec,expectedHash:await digest(null)});check();
   }
   const after=await read(ROOT+'/coverage'),postConfig=await read(CONFIG);validateCoverage(after);validateConfig(postConfig,after);
   if(await digest(before)!==await digest(after)||await digest(config)!==await digest(postConfig))throw fail();check();
   const token=Object.freeze({kind:'verified-order-absence'});
   certificates.set(token,{actor,keys,conditions,fences:[{path:ROOT+'/coverage',expectedHash:await digest(before)},{path:CONFIG,expectedHash:await digest(config)}]});check();return token;
  }
  function verifyCoverage({coverage,listKeys}){const state=coverage&&certificates.get(coverage),keys=keysFor(listKeys);if(!state||!current(state.actor)||JSON.stringify(keys)!==JSON.stringify(state.keys))throw fail();
   return {verified:true,proofKind:'bounded-query-absence',listKeys:[...state.keys],orders:{},conditions:structuredClone(state.conditions),fences:structuredClone(state.fences),requiresAtomicQueryRevalidation:true};
  }
  return Object.freeze({collect,verifyCoverage});
 }
 return Object.freeze({create});
});
