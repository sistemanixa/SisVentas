(function(root,factory){'use strict';const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.SVPurchaseSourceSnapshot=api;})(typeof window==='object'?window:globalThis,function(){
 'use strict';
 const key=value=>value&& !/[.#$\[\]\/\x00-\x1f\x7f]/.test(value)&&!['__proto__','constructor','prototype'].includes(value);
 function normalize(value,depth=0,seen=new Set()){
  if(depth>32)throw Error('El registro está demasiado anidado.');if(value==null)return null;if(['string','boolean'].includes(typeof value))return value;if(typeof value==='number'){if(!Number.isFinite(value))throw Error('El importe no es válido.');return Object.is(value,-0)?0:value;}if(typeof value!=='object'||seen.has(value))throw Error('El registro no es válido.');seen.add(value);
  try{const out={};let count=0,max=-1,numeric=true;for(const name of Object.keys(value)){if(!key(name))throw Error('La referencia no es válida.');const child=normalize(value[name],depth+1,seen);if(child===null)continue;out[name]=child;count++;if(!/^(0|[1-9][0-9]*)$/.test(name)||Number(name)>2147483647)numeric=false;else max=Math.max(max,Number(name));}if(!count)return null;if(numeric&&max<2*count){const array=Array(max+1).fill(null);for(const name of Object.keys(out))array[Number(name)]=out[name];return array;}return out;}finally{seen.delete(value);}
 }
 const canonical=value=>value==null?'null':Array.isArray(value)?'['+value.map(canonical).join(',')+']':typeof value==='object'?'{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+canonical(value[key])).join(',')+'}':JSON.stringify(value);
 async function digest(value){const bytes=new TextEncoder().encode(canonical(normalize(value))),hash=await globalThis.crypto.subtle.digest('SHA-256',bytes);return Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('');}
 return Object.freeze({normalize,digest});
});
