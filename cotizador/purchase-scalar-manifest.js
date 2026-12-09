'use strict';
// Candidate protocol. This module does not authorize writes or issue approvals.
const MAX_TARGETS=512;
const key=s=>typeof s==='string'&&/^[-A-Za-z0-9_]{1,160}$/.test(s)&&!['constructor','prototype','__proto__'].includes(s);
const plain=v=>v!==null&&typeof v==='object'&&Object.getPrototypeOf(v)===Object.prototype;
const scalar=v=>typeof v==='string'||typeof v==='boolean'||typeof v==='number'&&Number.isFinite(v);
const error=()=>Object.assign(new Error('La escritura de compra no coincide con la aprobación.'),{code:'SV_PURCHASE_MANIFEST',statusCode:409});
function path(value){
  if(typeof value!=='string')throw error();
  const parts=value.split('/');
  if(parts.length<4||parts[0]!=='sisventas'||!['ventas','ordenes','listas_materiales','inventario_operativo','compras_resumen'].includes(parts[1])||parts[1]==='compras_resumen'&&(parts.length<5||!['ordenes','listas_materiales','inventario_operativo'].includes(parts[2]))||!parts.slice(2).every(key))throw error();
  return value;
}
function targets(value,condition=false,limit=MAX_TARGETS){
  if(!Array.isArray(value)||value.length<1||value.length>limit)throw error();
  const seen=[];
  for(const row of value){
    if(!plain(row)||typeof row.present!=='boolean'||Object.keys(row).sort().join(',')!==(row.present?'path,present,value':'path,present'))throw error();
    if(condition&&typeof row.path==='string'&&(/^sv_purchase_exterior_drafts\/[-A-Za-z0-9_]{1,160}\/revision$/.test(row.path)||!row.present&&/^sv_purchase_exterior_drafts\/[-A-Za-z0-9_]{1,160}$/.test(row.path)||/^sv_purchase_exterior_draft_counters\/[-A-Za-z0-9_]{1,160}\/(revision|operationId)$/.test(row.path)||row.path==='sv_sale_delete_relations/v1/coverage/revision'||/^sisventas\/(productos|proveedores)\/[-A-Za-z0-9_]{1,160}\//.test(row.path)&&row.path.split('/').slice(3).every(key)&&row.path.split('/').length<=12||/^sisventas\/config\/(tipoCambio|preferencias)\/[-A-Za-z0-9_]{1,160}$/.test(row.path)||/^sv_sale_delete_relations\/v1\/records\/[a-f0-9]{64}\/sourceHash$/.test(row.path)||/^sisventas\/(proveedores|productos)\/[-A-Za-z0-9_]{1,160}\/(activo|nombre|codigo|esManoDeObra|esManoObra|categoria|catId|tipoProducto|descripcion)$/.test(row.path))){}
    else path(row.path);
    if(row.present&&!scalar(row.value))throw error();
    if(seen.some(p=>p===row.path||p.startsWith(row.path+'/')||row.path.startsWith(p+'/')))throw error();
    seen.push(row.path);
  }
  return value;
}
function patch(value){
  targets(value);
  return Object.fromEntries(value.map(row=>[row.path,row.present?row.value:null]));
}
function assertExact(value,actual){
  targets(value);
  if(!plain(actual)||Object.keys(actual).length!==value.length)throw error();
  for(const row of value)if(!Object.hasOwn(actual,row.path)||!Object.is(actual[row.path],row.present?row.value:null))throw error();
  return true;
}
function diff(recordPath,before,after,limit=MAX_TARGETS){
  const out=[];
  function walk(p,left,right){
    const leftObject=left!==null&&typeof left==='object',rightObject=right!==null&&typeof right==='object';
    if(leftObject||rightObject){
      if(left!==undefined&&left!==null&&!leftObject||right!==undefined&&right!==null&&!rightObject)throw error();
      if(leftObject&&!Array.isArray(left)&&!plain(left)||rightObject&&!Array.isArray(right)&&!plain(right))throw error();
      for(const field of new Set([...Object.keys(left||{}),...Object.keys(right||{})]))walk(p+'/'+field,left?.[field],right?.[field]);
    }else if(!Object.is(left??null,right??null))out.push(right==null?{path:p,present:false}:{path:p,present:true,value:right});
  }
  walk(recordPath,before,after);if(out.length)targets(out,false,limit);return out;
}
module.exports=Object.freeze({MAX_TARGETS,targets,conditions:(value,limit)=>targets(value,true,limit),patch,assertExact,diff});
