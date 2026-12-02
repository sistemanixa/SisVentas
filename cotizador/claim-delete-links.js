'use strict';
// Bounded, request-local discovery from explicit references and indexed inverse
// equality queries. Never substitutes a failed query with an empty collection.
const {digest}=require('./labor-guard'),{pool}=require('./payment-snapshot'),crypto=require('node:crypto');
const claimFields=['reclamoKey','reclamoFbKey','reclamoFBKey','reclamoId'];
const fail=m=>Object.assign(Error(m),{statusCode:409,code:'SV_CLAIM_DELETE_RELATION_REVIEW'});
const key=v=>typeof v==='string'&&v.length>0&&v.length<=128&&!['__proto__','constructor','prototype'].includes(v)&&!/[.#$\[\]/\x00-\x1f\x7f]/.test(v);
async function resolve({read,query,claimKey,expectedHash}){
 if(!key(claimKey)||typeof query!=='function')throw fail('La referencia del reclamo requiere revisión.');
 const reads=new Map(),queries=new Map();const point=async p=>{if(!reads.has(p))reads.set(p,Promise.resolve().then(()=>read(p)));return structuredClone(await reads.get(p));};
 const claim=await point('sisventas/reclamos/'+claimKey);if(!claim||claim._svListSummary||claim._svPagedSummary)throw fail('El reclamo ya no está disponible.');
 const original=structuredClone(claim);delete original.fbKey;if(claim.fbKey!=null&&claim.fbKey!==claimKey||digest(original)!==expectedHash)throw fail('El reclamo cambió. Volvé a abrirlo antes de eliminar.');
 const refs=[...new Set([claimKey,claim.id,claim.numero].filter(v=>typeof v==='string'&&v))];if(refs.length>3)throw fail('El reclamo tiene referencias ambiguas.');
 const sources={ventas:{},ordenes_trabajo:{},agenda:{}};
 const lookup=async(domain,field,value)=>{const id=JSON.stringify([domain,field,value]);if(!queries.has(id))queries.set(id,(async()=>{const rows=await query('sisventas/'+domain,field,value);if(rows!==null&&(!rows||typeof rows!=='object'||Array.isArray(rows))||Object.keys(rows||{}).length>64)throw fail('Hay demasiados vínculos para eliminar en una operación.');for(const [k,row]of Object.entries(rows||{})){if(!key(k)||!row||typeof row!=='object'||row[field]!==value||row._svListSummary||row._svPagedSummary)throw fail('Una referencia inversa requiere revisión.');sources[domain][k]=structuredClone(row);}return structuredClone(rows);})());return queries.get(id);};
 await pool(['ventas','ordenes_trabajo'].flatMap(domain=>claimFields.flatMap(field=>refs.map(value=>({domain,field,value})))),async x=>lookup(x.domain,x.field,x.value),6);
 for(const ref of [claim.otKey,claim.otFbKey].filter(Boolean)){if(!key(ref))throw fail('La referencia de OT no es válida.');const ot=await point('sisventas/ordenes_trabajo/'+ref);if(ot)sources.ordenes_trabajo[ref]=ot;}
 const saleRefs=new Set([claim.ventaKey,claim.ventaFbKey,...Object.values(sources.ordenes_trabajo).flatMap(ot=>[ot.ventaKey,ot.ventaFbKey])].filter(Boolean));
 for(const ref of saleRefs){if(!key(ref))throw fail('La referencia de venta no es válida.');const sale=await point('sisventas/ventas/'+ref);if(sale)sources.ventas[ref]=sale;}
 for(const ref of [...new Set([claim.ventaId,...Object.values(sources.ordenes_trabajo).map(ot=>ot.ventaId)].filter(Boolean))]){
  if(Object.values(sources.ventas).some(s=>[s.id,s.numero].includes(ref)))continue;
  if(typeof ref!=='string'||ref.length>160)throw fail('La referencia comercial requiere revisión.');
  const hash=crypto.createHash('sha256').update(ref).digest('hex'),bucket=await point('sv_commercial_pages/v1/lookup/all/'+hash),ids=Object.keys(bucket||{}).filter(k=>bucket[k]===true);if(ids.length>1)throw fail('El reclamo apunta a ventas ambiguas.');
  for(const id of ids){if(!key(id))throw fail('La referencia comercial no es válida.');const sale=await point('sisventas/ventas/'+id);if(!sale)throw fail('La venta de origen cambió.');sources.ventas[id]=sale;}
 }
 if(Object.keys(sources.ventas).length>1)throw fail('El reclamo tiene más de una venta vinculada. Revisá esos vínculos antes de eliminar.');
 const saleKey=Object.keys(sources.ventas)[0]||null;
 for(const [id,ot]of Object.entries(sources.ordenes_trabajo)){
  if(ot._svListSummary||ot._svPagedSummary)throw fail('Hace falta la OT original completa.');
  const declared=claimFields.map(f=>ot[f]).filter(Boolean);if(declared.some(ref=>!refs.includes(ref)))throw fail('La OT apunta a otro reclamo.');
  const technical=[ot.ventaKey,ot.ventaFbKey].filter(Boolean);if(technical.some(ref=>ref!==saleKey))throw fail('La OT conserva otra referencia de venta.');
 }
 const otRefs=[...new Set(Object.entries(sources.ordenes_trabajo).flatMap(([id,ot])=>[id,ot.id,ot.numero].filter(Boolean)))];if(otRefs.length>64)throw fail('Hay demasiadas OT vinculadas.');
 await pool(otRefs.flatMap(value=>['otKey','otFbKey','otId','otNumero','ordenTrabajoId','ordenTrabajoKey','ordenTrabajoFbKey'].map(field=>({field,value}))),async x=>lookup('agenda',x.field,x.value),6);
 return {claimKey,claim,saleKey,sale:saleKey?sources.ventas[saleKey]:null,orders:sources.ordenes_trabajo,agenda:sources.agenda,snapshot:{reads:Object.fromEntries(await Promise.all([...reads].map(async([p,v])=>[p,digest(await v)]))),queries:Object.fromEntries(await Promise.all([...queries].map(async([p,v])=>[p,digest(await v)])))}};
}
module.exports={resolve,claimFields};
