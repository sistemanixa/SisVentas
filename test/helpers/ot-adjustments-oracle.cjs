'use strict';
// Oracle for normalized delivery evidence. Caller supplies trusted OLD point reads.
const own=(o,k)=>Object.hasOwn(o,k);
const check=(ok,field)=>{if(!ok)throw Object.assign(Error(field),{code:'SV_ADJUSTMENT_REVIEW'});};
const key=k=>typeof k==='string'&&/^[-a-zA-Z0-9_]{1,128}$/.test(k)&&!['constructor','prototype','__proto__'].includes(k);
const natural=n=>Number.isSafeInteger(n)&&n>=0&&!Object.is(n,-0);
const unit=n=>natural(n)&&n<2**52;
function shape(o,names){
 return o&&[Object.prototype,null].includes(Object.getPrototypeOf(o))&&
  Object.keys(o).length===names.length&&names.every(k=>own(o,k));
}
function amount(value,d,n){
 if(!unit(n)||!Number.isFinite(value)||value<0||Object.is(value,-0))return false;
 const [m,e='0']=String(value).split('e'),[whole,fraction='']=m.split('.');
 const shift=Number(e)-fraction.length;
 return BigInt(whole+fraction)*BigInt(d)*10n**BigInt(Math.max(shift,0))===
  BigInt(n)*10n**BigInt(Math.max(-shift,0));
}
function validate({certificate:c,receipt:r,stocks,mirrors}){
 check(c?.schema===1&&c.kind==='delivery'&&key(c.operationId)&&r?.id===c.operationId,'identity');
 const list=(v,n)=>Array.isArray(v)&&natural(n)&&n>0&&n<=100&&v.length===n&&Object.keys(v).length===n;
 check(list(c.groups,c.groupCount)&&list(c.lines,c.lineCount)&&list(r.items,c.lineCount)&&
  c.groupCount<=c.lineCount,'slots');
 let cursor=0,count=0;
 const products=new Set(),rows=new Set();
 for(let i=0;i<c.groupCount;i++){
  const g=c.groups[i],k=g?.productKey,d=g?.denominator,s=g?.stock;
  check(key(k)&&!products.has(k)&&g.operationId===r.id&&g.index===i&&own(c.productSlots,k)&&
   c.productSlots[k]===i&&g.first===cursor&&natural(g.last)&&g.last>=cursor&&g.last<c.lineCount,'group');
  products.add(k);
  check(natural(d)&&/^10{0,15}$/.test(String(d)),'scale');
  let total=0;
  for(;cursor<=g.last;cursor++){
   const l=c.lines[cursor],item=r.items[cursor];
   check(l?.group===i&&l.operationId===r.id&&l.index===cursor&&natural(item?.index)&&
    String(item.index)===l.rowKey&&!rows.has(l.rowKey)&&own(c.rowSlots,l.rowKey)&&c.rowSlots[l.rowKey]===cursor&&
    item.productoKey===k&&unit(l.qty)&&l.qty>0&&amount(item.cantidad,d,l.qty),'line');
   rows.add(l.rowKey);
   total+=l.qty;
   check(unit(total)&&l.prefix===total,'prefix');
  }
  check(total===g.total&&unit(s?.beforeGeneral)&&unit(s.afterGeneral)&&natural(s.beforeRevision)&&
   natural(s.afterRevision)&&s.afterRevision===s.beforeRevision+1,'stock');
  check(own(stocks,k)&&own(mirrors,k),'missing point');
  const a=stocks[k],b=mirrors[k],missing=a===null&&b===null;
  if(missing)check(s.beforeGeneral===0&&s.beforeRevision===0,'absent');
  else check(a&&b&&amount(a.general,d,s.beforeGeneral)&&b.general===a.general&&
   a.stockFlowRevision===s.beforeRevision&&b.stockFlowRevision===s.beforeRevision&&
   natural(a._svReadRevision)&&a._svReadRevision<Number.MAX_SAFE_INTEGER&&b._svReadRevision===a._svReadRevision&&
   a._svReadOperation===b._svReadOperation&&
   !['reservado','consumido','asignaciones','rendicionesOT'].some(p=>own(a,p)||own(b,p)),'OLD');
  const shortage=Math.max(0,total-s.beforeGeneral);
  check(s.afterGeneral===s.beforeGeneral+shortage-total&&shape(s,['beforeGeneral','afterGeneral',
   'beforeRevision','afterRevision',...(shortage?['regularized']:[])]),'balance');
  if(!shortage)continue;
  const adj=r.ajustesStock?.[count++];
  check(s.regularized===shortage&&shape(adj,['productoKey','disponible','regularizado','entregado','saldo','sinRegistro'])&&
   adj.productoKey===k&&adj.sinRegistro===missing&&amount(adj.disponible,d,s.beforeGeneral)&&
   amount(adj.entregado,d,total)&&amount(adj.regularizado,d,shortage)&&amount(adj.saldo,d,s.afterGeneral),'adjustment');
 }
 check(cursor===c.lineCount&&Object.keys(c.rowSlots).length===cursor&&Object.keys(c.productSlots).length===products.size,'coverage');
 check(count?own(r,'ajustesStock')&&list(r.ajustesStock,count):!own(r,'ajustesStock'),'adjustment count');
 return {groups:products.size,adjustments:count};
}
module.exports=input=>{
 try{return validate(input);}catch(e){if(e?.code==='SV_ADJUSTMENT_REVIEW')throw e;check(false,'shape');}
};
