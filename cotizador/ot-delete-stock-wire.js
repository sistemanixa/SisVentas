'use strict';
// Pure inventory diff plus caller-provided fresh point reads. No parent grant.
const key=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v)&&!['constructor','prototype','__proto__'].includes(v);
const fail=()=>Object.assign(Error('El cambio de stock no pertenece a la eliminación de OT.'),{code:'SV_OT_DELETE_STOCK_WIRE',statusCode:403});
const plain=v=>v&&typeof v==='object'&&!Array.isArray(v);
function equals(a,b){return JSON.stringify(a)===JSON.stringify(b);}
const traceFields=new Set(['schema','operationId','otKey','productKey','actorUid','at','inputHash','beforeHash','afterHash','refund','held']);
const rowFields=new Set(['rowKey','receipt','revision','allocation','held','installed','received','regularized','refund']);
function allowed(parts,op){
 if(parts.length===1)return ['general','reservado','_svReadRevision','_svReadOperation'].includes(parts[0]);
 if(parts[0]==='asignaciones')return parts.length===3&&key(parts[1])&&['reservado','liberado'].includes(parts[2]);
 if(parts[0]==='rendicionesOT')return parts.length===3&&/^[a-f0-9]{64}$/.test(parts[1])&&['enReserva','revision','canceladoPorOperacion'].includes(parts[2]);
 if(parts[0]!=='cancelacionesOT'||parts[1]!==op)return false;
 if(parts.length===3)return traceFields.has(parts[2]);
 if(parts[2]!=='rows'||!/^(0|[1-9][0-9]*)$/.test(parts[3]||''))return false;
 if(parts.length===5)return rowFields.has(parts[4]);
 return false;
}
function diff(before,after,{operationId}){
 if(!plain(before)||!plain(after)||!key(operationId))throw fail();const result={};
 function visit(a,b,parts){
  if(equals(a,b))return;
  if(b===undefined||b===null)throw fail();
  if(typeof b==='object'){
   if(a!==undefined&&(a===null||typeof a!=='object'||Array.isArray(a)!==Array.isArray(b)))throw fail();
   for(const k of new Set([...Object.keys(a||{}),...Object.keys(b)])){if(!key(k))throw fail();visit(a?.[k],b[k],[...parts,k]);}
   return;
  }
  if(!allowed(parts,operationId)||!['number','string','boolean'].includes(typeof b)||typeof b==='number'&&!Number.isFinite(b)||typeof b==='string'&&b.length>160)throw fail();
  if(parts.length===1&&parts[0]==='_svReadOperation'&&b!==operationId)throw fail();
  if(parts.length===1&&parts[0]==='_svReadRevision'&&(!Number.isSafeInteger(b)||b!==(a??0)+1))throw fail();
  result[parts.join('/')]=b;if(Object.keys(result).length>4096)throw fail();
 }
 visit(before,after,[]);return result;
}
function saleDiff(before,after,{operationId,otKey,original}){
 if(!plain(before)||!plain(after)||!key(operationId)||!key(otKey)||!plain(original))throw fail();
 const aliases=new Set(['otId','otNumero','otKey','otFbKey','ordenTrabajoId','ordenTrabajoKey','ordenTrabajoFbKey','ot']);
 const normalized=v=>typeof v==='string'?v.trim().replace(/^#/,''):typeof v==='number'&&Number.isFinite(v)?String(v):'';
 const identities=new Set([otKey,original.id,original.numero,original.otId].map(normalized).filter(Boolean));const changes={};
 for(const field of new Set([...Object.keys(before),...Object.keys(after)])){
  const a=before[field],b=after[field];if(equals(a,b))continue;
  if(aliases.has(field)&&b===undefined&&a!=null&&identities.has(normalized(a))){changes[field]=null;continue;}
  throw fail();
 }
 return changes;
}
async function normalize({patch,readFresh,operationId,otKey}){
 if(!plain(patch)||typeof readFresh!=='function'||!key(operationId))throw fail();const wire={};
 for(const[p,v]of Object.entries(patch)){
  if(p.startsWith('sisventas/compras_resumen/inventario_operativo/')){
   const pieces=p.split('/');if(pieces.length!==4||!key(pieces[3])||!plain(v))throw fail();const before=await readFresh(p),allowedFields=new Set(['_svReadRevision','_svReadOperation','codigo','descripcion','unidad','general','reservado','enCompra','costoReferenciaStock']);
   if(before!==null&&!plain(before))throw fail();
   for(const f of new Set([...Object.keys(before||{}),...Object.keys(v)])){
    const a=before?.[f],b=v[f];if(equals(a,b))continue;if(!allowedFields.has(f))throw fail();
    if(f==='costoReferenciaStock'&&(plain(a)||plain(b))){const refFields=new Set(['unit','order','number','stamp','receipt','basis']);if(a!=null&&!plain(a)||b!=null&&!plain(b))throw fail();for(const k of new Set([...Object.keys(a||{}),...Object.keys(b||{})])){if(!refFields.has(k)||b?.[k]!=null&&typeof b[k]==='object')throw fail();if(!equals(a?.[k],b?.[k]))wire[p+'/'+f+'/'+k]=b?.[k]??null;}continue;}
    if(b!=null&&typeof b==='object')throw fail();wire[p+'/'+f]=b===undefined?null:structuredClone(b);
   }continue;
  }
  if(p.startsWith('sisventas/ventas/')){
   const parts=p.split('/');if(parts.length!==3||!key(parts[2])||!key(otKey))throw fail();
   const original=await readFresh('sisventas/ordenes_trabajo/'+otKey);if((original?.ventaFbKey||original?.ventaKey)!==parts[2])throw fail();
   const changes=saleDiff(await readFresh(p),v,{operationId,otKey,original});for(const[rel,value]of Object.entries(changes))wire[p+'/'+rel]=value;continue;
  }
  if(!p.startsWith('sisventas/inventario_operativo/')){wire[p]=structuredClone(v);continue;}
  const parts=p.split('/');if(parts.length!==3||!key(parts[2]))throw fail();
  const changes=diff(await readFresh(p),v,{operationId});for(const[rel,value]of Object.entries(changes)){const target=p+'/'+rel;if(Object.hasOwn(wire,target))throw fail();wire[target]=value;}
 }
 return wire;
}
module.exports={allowed,diff,saleDiff,normalize};
