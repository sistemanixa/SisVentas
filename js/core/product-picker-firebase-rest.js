(function(root,factory){'use strict';const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.SVProductPickerFirebaseREST=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){'use strict';
const INDEXES=['sv_product_picker_search/v1','sv_product_picker_public_search/v1'];
const error=(code)=>Object.assign(new Error('No se pudo verificar el producto en Firebase.'),{code});
function create({databaseURL,getUser,fetch:request=globalThis.fetch,now=Date.now,maxBytes=1048576}={}){
 const base=new URL(databaseURL);
 if(base.protocol!=='https:'||base.username||base.password||base.search||base.hash||base.pathname!=='/'||typeof getUser!=='function'||typeof request!=='function'||!Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>1048576)throw TypeError('Configuración Firebase inválida.');
 const key=x=>typeof x==='string'&&x.length>0&&x.length<=128&&!/[.#$\[\]\/\u0000-\u001f\u007f]/.test(x);
 const same=(u)=>getUser()===u&&typeof u?.uid==='string'&&u.uid.length>0;
 async function get(path,{signal,query}={}){
  const u=getUser();if(!same(u))throw error('SV_PRODUCT_PICKER_DENIED');
  const own='sv_chat_roles/'+u.uid;
  const point=path===own||/^sv_permisos\/[^/.#$\[\]\u0000-\u001f]+$/.test(path)||/^(sisventas\/(productos|proveedores)|sv_catalogo_publico)\/[^/.#$\[\]\u0000-\u001f]+$/.test(path)||['sisventas/config/tipoCambio','sisventas/config/preferencias'].includes(path);
  const lane=INDEXES.find(p=>path.startsWith(p+'/'));let cap=0;
  if(lane){const tail=path.slice(lane.length+1).split('/');if(tail[0]==='config'&&tail.length===1&&!query)cap=1;else if(tail[0]==='rows'&&(tail.length===1||tail.length===2&&key(tail[1])))cap=25;else if(['grams','identities'].includes(tail[0])&&tail.length===2&&key(tail[1]))cap=tail[0]==='grams'?52:3;}
  if(!point&&!cap)throw error('SV_PRODUCT_PICKER_INPUT');
  const url=new URL(path+'.json',base);
  if(query){if(!cap||Object.keys(query).some(k=>!['limitToFirst','startAt'].includes(k))||!Number.isInteger(query.limitToFirst)||query.limitToFirst<1||query.limitToFirst>cap||query.startAt!==undefined&&!key(query.startAt))throw error('SV_PRODUCT_PICKER_INPUT');url.searchParams.set('orderBy',JSON.stringify('$key'));url.searchParams.set('limitToFirst',String(query.limitToFirst));if(query.startAt!==undefined)url.searchParams.set('startAt',JSON.stringify(query.startAt));}
  else if(lane&&path===lane+'/rows')throw error('SV_PRODUCT_PICKER_INPUT');
  signal?.throwIfAborted();const token=await u.getIdToken();signal?.throwIfAborted();if(!same(u)||typeof token!=='string'||!token)throw error('SV_PRODUCT_PICKER_DENIED');url.searchParams.set('auth',token);
  let response;try{response=await request(url.href,{method:'GET',cache:'no-store',redirect:'error',credentials:'omit',signal});}catch(e){if(signal?.aborted)throw signal.reason;throw error('SV_PRODUCT_PICKER_REMOTE');}
  if(!response.ok){await response.body?.cancel().catch(()=>{});throw error(response.status===401||response.status===403?'SV_PRODUCT_PICKER_DENIED':'SV_PRODUCT_PICKER_REMOTE');}
  let bytes=0,text='';const reader=response.body?.getReader();if(!reader)throw error('SV_PRODUCT_PICKER_REMOTE');const decoder=new TextDecoder();try{for(;;){const chunk=await reader.read();signal?.throwIfAborted();if(!same(u))throw error('SV_PRODUCT_PICKER_CHANGED');if(chunk.done)break;bytes+=chunk.value.byteLength;if(bytes>maxBytes)throw error('SV_PRODUCT_PICKER_REVIEW');text+=decoder.decode(chunk.value,{stream:true});}text+=decoder.decode();}catch(e){await reader.cancel().catch(()=>{});throw e;}finally{reader.releaseLock();}
  let value;try{value=JSON.parse(text);}catch{throw error('SV_PRODUCT_PICKER_REMOTE');}
  if(query&&(value!==null&&(typeof value!=='object'||Array.isArray(value)||Object.keys(value).length>query.limitToFirst)))throw error('SV_PRODUCT_PICKER_REVIEW');
  signal?.throwIfAborted();if(!same(u))throw error('SV_PRODUCT_PICKER_CHANGED');return{value,bytes,checkedAt:now()};
 }
 return Object.freeze({get});
}
return Object.freeze({create});
});
