(function(root,factory){'use strict';if(typeof module==='object'&&module.exports)module.exports=factory(require('./purchase-preparation-cancel-clean.v1'),require('./operational-read-model'),require('./stock-model-digest'));else root.SVPurchaseExteriorCancelProjection=Object.freeze({create:factory});})(globalThis,function(Cancel,Operational,Images){
 'use strict';
 const key=v=>typeof v==='string'&&/^[-A-Za-z0-9_]{1,160}$/.test(v)&&!['constructor','prototype','__proto__'].includes(v);
 const fail=m=>Object.assign(Error(m),{code:'SV_PURCHASE_CANCEL_PROJECTION_REVIEW'});
 const same=(a,b)=>Images.sourceDigest(a)===Images.sourceDigest(b);
 function build({listKey,originals,summaries,expectedHashes,coverage,verifyCoverage,operationId,actor,at}){
  if(!key(listKey)||!key(operationId)||!key(actor)||!originals||!summaries||!expectedHashes||typeof verifyCoverage!=='function')throw fail('Faltan originales, resúmenes o verificador de cobertura.');
  const list=originals[listKey],sources=list?.origen==='conjunta'?list.sources:[];
  if(!Array.isArray(sources)||sources.length>20)throw fail('Fuentes inválidas.');
  const keys=[...new Set([listKey,...sources.map(s=>s?.listId)])];if(keys.some(k=>!key(k)))throw fail('Clave de fuente inválida.');
  if(Object.keys(originals).length!==keys.length||Object.keys(summaries).length!==keys.length||Object.keys(expectedHashes).length!==keys.length)throw fail('La cobertura de fuentes no coincide.');
  const children={},childHashes={},conditions=[];
  for(const id of keys){const before=originals[id],summary=summaries[id];
   if(!before||Images.sourceDigest(before)!==expectedHashes[id]||!Number.isSafeInteger(before._svReadRevision)||before._svReadRevision<0||before._svReadRevision>=Number.MAX_SAFE_INTEGER||!same(summary,Operational.summary('listas_materiales',before)))throw fail('El original o su resumen cambió.');
   if(id!==listKey){children[id]=before;childHashes[id]=expectedHashes[id];}
   conditions.push({path:'sisventas/listas_materiales/'+id,expectedHash:expectedHashes[id]},{path:'sisventas/compras_resumen/listas_materiales/'+id,expectedHash:Images.sourceDigest(summary)});
  }
  // Mandatory external verifier owns completeness/authority. A client `complete:true`
  // or an empty order map is never accepted as evidence by this compositor.
  const verified=verifyCoverage({coverage,listKeys:[...keys],originals:structuredClone(originals)});
  if(!verified||typeof verified.then==='function'||verified.verified!==true||!verified.orders||!Array.isArray(verified.conditions)||!verified.conditions.length||!same([...(verified.listKeys||[])].sort(),[...keys].sort()))throw fail('La cobertura de órdenes no está verificada.');
  if(verified.proofKind!=='bounded-query-absence'||verified.requiresAtomicQueryRevalidation!==true||!Array.isArray(verified.fences)||verified.fences.length!==2||verified.conditions.length!==keys.length)throw fail('Falta evidencia acotada de órdenes.');
  const covered=new Set();for(const condition of verified.conditions){if(condition.path!=='sisventas/ordenes'||condition.orderByChild!=='listaMaterialesId'||condition.limitToFirst!==1||!keys.includes(condition.equalTo)||covered.has(condition.equalTo)||condition.expectedHash!==Images.sourceDigest(null))throw fail('Condición de órdenes inválida.');covered.add(condition.equalTo);conditions.push(structuredClone(condition));}
  const fencePaths=new Set();for(const fence of verified.fences){if(!['sv_sale_delete_relations/config','sv_sale_delete_relations/v1/coverage'].includes(fence?.path)||fencePaths.has(fence.path)||!/^[a-f0-9]{64}$/.test(fence.expectedHash||''))throw fail('Fence Graph inválido.');fencePaths.add(fence.path);conditions.push(structuredClone(fence));}
  const cancelled=Cancel.plan({listKey,list,expectedHash:expectedHashes[listKey],children,childHashes,orders:verified.orders,operationId,actor,at}),patch={};
  for(const id of keys){const path='sisventas/listas_materiales/'+id,after=structuredClone(originals[id]);for(const[field,value]of Object.entries(cancelled.patch)){const prefix=path+'/';if(field.startsWith(prefix)){const leaf=field.slice(prefix.length);if(!['estado','exteriorCanceladoEn','cancelacionExteriorAplicada'].includes(leaf))throw fail('Campo de cancelación inesperado.');after[leaf]=value;}}
   const projection=Operational.plan(path,originals[id],after,operationId),next=projection[path];
   // Leaf patch preserves unrelated original and summary fields; conditions guard OLD.
   for(const field of ['estado','exteriorCanceladoEn','cancelacionExteriorAplicada','_svReadRevision','_svReadOperation'])patch[path+'/'+field]=next[field];
   const mirror='sisventas/compras_resumen/listas_materiales/'+id,postSummary=projection[mirror];
   for(const field of new Set([...Object.keys(summaries[id]),...Object.keys(postSummary)]))if(!same(summaries[id][field]??null,postSummary[field]??null))patch[mirror+'/'+field]=postSummary[field]??null;
  }
  return {kind:'cancel-preparation-clean-projection',patch,conditions,physicalDelta:0,financialWrites:[],readyToCommit:false,missing:['rules-coupled-commit','confirmed-readback']};
 }
 return Object.freeze({build});
});
