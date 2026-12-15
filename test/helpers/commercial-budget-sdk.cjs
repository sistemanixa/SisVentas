'use strict';
const {isDeepStrictEqual}=require('node:util');
function create({backend,enabled=false}){
 if(typeof enabled!=='boolean')throw Error('Invalid budget SDK fixture switch');
 const writes=[];
 function check(v,depth=0){if(depth>30)throw Error('Budget fixture depth');if(v===null)return;if(typeof v==='number'){if(!Number.isFinite(v))throw Error('Invalid budget number');return;}if(['string','boolean'].includes(typeof v))return;if(!v||typeof v!=='object')throw Error('Invalid budget JSON');for(const[k,x]of Object.entries(v)){if(/[.#$\[\]\u0000-\u001f]/.test(k)||['__proto__','prototype','constructor'].includes(k))throw Error('Invalid budget field');check(x,depth+1);}}
 async function set({path,value,authorization}){
  if(!enabled||authorization!=='Bearer fixture-token')throw Object.assign(Error('Budget fixture disabled or unauthenticated'),{statusCode:403});
  if(typeof path!=='string'||!/^sisventas\/presupuestos\/[A-Za-z0-9_-]{1,128}$/.test(path)||!value||Array.isArray(value)||typeof value!=='object')throw Object.assign(Error('Unexpected budget SDK set'),{statusCode:400});
  check(value);if(Buffer.byteLength(JSON.stringify(value))>256*1024)throw Object.assign(Error('Budget fixture size'),{statusCode:413});
  if(backend.get('sv_chat_roles/u')?.activo!==true||backend.get('sv_chat_roles/u')?.rol!=='admin')throw Object.assign(Error('Fixture actor changed'),{statusCode:403});
  const current=backend.get(path);if(current!==null){if(isDeepStrictEqual(current,value))return{ok:true,replay:true};throw Object.assign(Error('Budget already exists'),{statusCode:409});}
  const saved=structuredClone(value);require('./labor-ui-flow.cjs').apply(backend.state,{[path]:saved});writes.push({path,value:structuredClone(saved)});return{ok:true,replay:false};
 }
 return{set,writes};
}
module.exports={create};
