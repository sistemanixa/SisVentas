'use strict';
// Pure proposal for a reverse index. Never installed by the application.
const P=require('../../cotizador/payment-membership-index');
const domains=Object.freeze(['ordenes_trabajo','ordenesTrabajo','agenda','ordenes','comisiones_generacion','listas_materiales']);
const tech=P.TECHNICAL_FIELDS,visible=P.BUSINESS_FIELDS;
const policy=P.digest({schema:1,domains,tech,visible,payments:P.MATCHER_HASH,aliases:'exact-string-digits-hash-v1'});
function check(value){
 if(!value)throw Object.assign(Error('Cobertura de retorno no verificable'),{code:'SV_RETURN_INDEX_REVIEW'});
}
function key(id){
 check(typeof id==='string'&&id&&!['__proto__','constructor','prototype'].includes(id));
 return P.recordKey(id);
}
function token(family,value){return P.digest([policy,family,value]);}
function paymentTokens(refs){
 return ['technical','businessExact','businessDigits'].flatMap(k=>refs[k].map(v=>token('payment/'+k,v)));
}
function describe(id,sale){
 key(id);check(sale&&typeof sale==='object'&&!Array.isArray(sale));
 const labels=[sale.id,sale.numero].filter(v=>v!=null&&v!=='').map(String);
 const names=new Set([...labels,...labels.map(v=>v.replace(/\D/g,'')),...labels.map(v=>'#'+v)].filter(Boolean));
 const tokens=[token('key',id),...Array.from(names,v=>token('name',v)),...paymentTokens(P.saleReferences({...sale,fbKey:id}))];
 return {id,sale:structuredClone(sale),names,tokens:[...new Set(tokens)].sort()};
}
function entries(domain,id,row){
 key(id);check(domains.includes(domain)||domain==='pagos');
 if(row===null)return [];
 check(row&&typeof row==='object'&&!Array.isArray(row));
 if(domain==='pagos')return [...new Set(paymentTokens(P.paymentReferences(row)))].sort();
 const out=new Set();
 // No technical priority for the six historical queries. String equality is deliberate.
 for(const [family,fields]of [['key',tech],['name',visible]])for(const field of fields){
  const value=row[field];if(typeof value==='string'&&value)out.add(token(family,value));
 }
 return [...out].sort();
}
function classify(target,rows){
 const lists={},blocked=[],seen=new Set();
 for(const {domain,id,row,alias}of rows){
  check(target.tokens.includes(alias)&&entries(domain,id,row).includes(alias));
  const k=domain+'/'+id;if(seen.has(k))continue;seen.add(k);
  if(domain==='pagos'){
   check(P.belongsToSale(row,{...target.sale,fbKey:target.id}));
  }else if(domain==='listas_materiales'){
   lists[id]=structuredClone(row);continue;
  }
  blocked.push(k);
 }
 return {lists,blocked:blocked.sort()};
}
module.exports={policy,domains,describe,entries,classify,check};
