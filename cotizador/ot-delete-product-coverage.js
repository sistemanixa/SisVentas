'use strict';
// Pure discovery only: never derives a refundable quantity or write authority.
const fields=['productoKey','productoFbKey','pid'];
const fail=m=>Object.assign(Error(m),{code:'SV_OT_DELETE_PRODUCT_COVERAGE_REVIEW',statusCode:409});
const key=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v)&&!['__proto__','prototype','constructor'].includes(v);
function dense(v){if(v==null)return[];if(!Array.isArray(v)||Object.keys(v).length!==v.length)throw fail('Filas ambiguas.');return v;}
function discover({otKey,original,sale,ownedRemitos=[]}){
 if(!key(otKey)||!original||typeof original!=='object')throw fail('Identidad incompleta.');
 const products=new Set(),expected=new Set();
 function row(r,physical=false){if(!r||typeof r!=='object')throw fail('Fila incompleta.');const aliases=fields.filter(f=>r[f]!=null).map(f=>r[f]);if(aliases.some(v=>!key(v))||new Set(aliases).size>1)throw fail('Identificadores contradictorios.');const p=aliases[0];if(physical&&!p)throw fail('Material físico sin producto fiable.');if(p){products.add(p);if(physical)expected.add(p);}}
 for(const r of dense(original.materiales))row(r,Boolean(r?.stockRegistro)||['entregada','instalada','devuelta','enTecnico'].some(f=>Number(r?.[f]||0)!==0));
 for(const r of dense(sale?.items))row(r);
 for(const entry of ownedRemitos){if(!entry||entry.otKey!==otKey||entry.identityVerified!==true)throw fail('Remito sin pertenencia demostrada.');for(const r of dense(entry.items))row(r);}
 if(products.size>64)throw fail('Demasiados productos.');
 return{productKeys:[...products].sort(),requiredInventoryKeys:[...expected].sort(),coverage:'finite-source-union'};
}
function fromSources({otKey,original,sale,remitos={}}){
 if(original.fbKey!=null&&original.fbKey!==otKey)throw fail('Clave original contradictoria.');
 const saleKey=original.ventaFbKey||original.ventaKey;
 if(saleKey!=null&&(!key(saleKey)||original.ventaFbKey&&original.ventaKey&&original.ventaFbKey!==original.ventaKey||!sale||typeof sale!=='object'||Array.isArray(sale)||sale.fbKey!=null&&sale.fbKey!==saleKey))throw fail('Clave de venta contradictoria.');
 if(!remitos||typeof remitos!=='object'||Array.isArray(remitos)||original.remitosEntrega!=null&&(!original.remitosEntrega||typeof original.remitosEntrega!=='object'||Array.isArray(original.remitosEntrega)))throw fail('Cobertura de remitos ilegible.');
 const ownedRemitos=[];
 for(const[id,r]of Object.entries(original.remitosEntrega||{})){
  if(!key(id)||!r||r.id!==id||original.id==null||r.otId!==original.id)throw fail('Identidad del remito embebido ambigua.');
  ownedRemitos.push({otKey,identityVerified:true,items:r.items});
 }
 for(const r of Object.values(remitos)){
  if(!r||typeof r!=='object')continue;
  const refs=['otKey','otFbKey','ordenTrabajoKey','ordenTrabajoFbKey'].filter(f=>r[f]!=null).map(f=>r[f]);
  if(!refs.includes(otKey))continue;
  if(refs.some(v=>v!==otKey))throw fail('Vínculos del remito contradictorios.');
  ownedRemitos.push({otKey,identityVerified:true,items:r.items});
 }
 return discover({otKey,original,sale,ownedRemitos});
}
function assertReceipts({otKey,original,coverage,inventories}){
 const rows=dense(original.materiales),covered=new Map();
 rows.forEach((r,i)=>{if(!r.stockRegistro)return;if(!key(r.productoKey)||typeof r.stockRegistro!=='string')throw fail('Recibo sin producto fiable.');if(!covered.has(r.productoKey))covered.set(r.productoKey,new Map());const map=covered.get(r.productoKey);if(map.has(r.stockRegistro))throw fail('Recibo duplicado.');map.set(r.stockRegistro,{row:r,index:String(i)});});
 for(const p of coverage.productKeys){if(!Object.hasOwn(inventories,p)||inventories[p]===undefined)throw fail('Lectura sin resolver.');const inv=inventories[p];if(inv===null){if(coverage.requiredInventoryKeys.includes(p))throw fail('Falta inventario físico.');continue;}if(!inv||typeof inv!=='object'||Array.isArray(inv))throw fail('Inventario incompleto.');const entries=inv.rendicionesOT;if(entries!=null&&(!entries||typeof entries!=='object'||Array.isArray(entries)))throw fail('Mapa de recibos incompleto.');const map=covered.get(p)||new Map();for(const[id,r]of Object.entries(entries??{})){if(!key(id)||!r||typeof r!=='object'||Array.isArray(r)||!key(r.ot))throw fail('Recibo sin pertenencia verificable.');if(r.ot===otKey&&!map.has(id))throw fail('Recibo propio sin renglón cubierto.');}for(const[id,{row,index}]of map){const r=entries?.[id];if(!r||r.ot!==otKey||r.fila!==index||r.revision!==row.stockRevision)throw fail('Recibo físico no corresponde al renglón.');}}
 return true;
}
module.exports={discover,fromSources,assertReceipts};
