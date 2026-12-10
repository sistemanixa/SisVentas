'use strict';
const key=v=>typeof v==='string'&&/^[-A-Za-z0-9_]{1,128}$/.test(v)&&!['__proto__','constructor','prototype'].includes(v);
const fail=(statusCode=503)=>Object.assign(Error('No se pudieron consultar los orígenes de compra.'),{code:'SV_PURCHASE_GATHER_READ',statusCode});
function create({databaseURL,accessToken,fetchImpl=fetch,requestMs=15000}){
 const base=new URL(databaseURL);if(base.protocol!=='https:'||base.pathname!=='/'||base.username||base.password||base.search||base.hash||typeof accessToken!=='function'||!Number.isInteger(requestMs)||requestMs<1||requestMs>15000)throw TypeError('Lector de Compras inválido.');
 async function get(path,{actor,query,signal}={}){
  if(!key(actor?.uid)||actor.claims?.uid!==actor.uid)throw fail(403);
  if(query){if(!['sisventas/ventas','sisventas/presupuestos'].includes(path)||Object.keys(query).some(k=>!['orderBy','limitToFirst','startAt'].includes(k))||query.orderBy!=='$key'||!Number.isInteger(query.limitToFirst)||query.limitToFirst<2||query.limitToFirst>26||query.startAt!==undefined&&!key(query.startAt))throw fail(400);}
  else if(!/^sisventas\/(ventas|presupuestos|listas_materiales)\/[-A-Za-z0-9_]{1,120}$/.test(path)&&!/^sv_purchase_exterior_drafts\/[-A-Za-z0-9_]{1,120}\/(revision|status|schema|flow|sourceReadRevision|simulator)$/.test(path)&&!/^sv_purchase_exterior_draft_counters\/[-A-Za-z0-9_]{1,120}\/(revision|status)$/.test(path))throw fail(400);
  const url=new URL(path+'.json',base);for(const[k,v]of Object.entries(query||{}))url.searchParams.set(k,JSON.stringify(v));url.searchParams.set('auth_variable_override',JSON.stringify({uid:actor.uid,token:actor.claims}));signal?.throwIfAborted();const token=await accessToken();signal?.throwIfAborted();
  let response;try{response=await fetchImpl(url,{method:'GET',headers:{Authorization:'Bearer '+token,'Cache-Control':'no-store'},cache:'no-store',redirect:'error',signal:signal?AbortSignal.any([signal,AbortSignal.timeout(requestMs)]):AbortSignal.timeout(requestMs)});}catch{if(signal?.aborted)throw signal.reason;throw fail();}
  if(!response.ok){await response.body?.cancel().catch(()=>{});throw fail([401,403].includes(response.status)?403:503);}let bytes=0;const chunks=[];for await(const chunk of response.body){bytes+=chunk.length;if(bytes>2*1024*1024)throw fail();chunks.push(Buffer.from(chunk));}signal?.throwIfAborted();let value;try{value=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw fail();}if(query&&Object.keys(value||{}).length>query.limitToFirst)throw fail();return value;
 }
 return Object.freeze({readAsUser:(path,actor,signal)=>get(path,{actor,signal}),queryPageAsUser:(path,query,actor,signal)=>get(path,{query,actor,signal})});
}
module.exports=Object.freeze({create});
