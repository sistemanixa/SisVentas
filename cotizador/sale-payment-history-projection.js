'use strict';
// Offline only. The host must supply one exhaustive, fenced snapshot and publish
// the replacement under that same fence. No SDK, route or runtime registration.
const I=require('./payment-membership-index');
const {paymentHistory}=require('./commercial-sale-payments');
const ROOT='sv_sale_payment_history/v1';
const check=value=>{if(!value)throw Object.assign(Error('Revisá la cobertura de cobros.'),{code:'SV_HISTORY_REVIEW'});};
const same=(a,b)=>I.canonical(I.normalizeRtdb(a))===I.canonical(I.normalizeRtdb(b));
function key(k){I.recordKey(k);check(!['__proto__','constructor','prototype'].includes(k));return k;}
function prepare({sales,payments,index,previous=null}){
 for(const rows of [sales,payments])check(rows&&typeof rows==='object'&&!Array.isArray(rows));
 const c=I.validateCoverage(index?.coverage);
 const expected=Object.create(null);
 for(const [path,value]of Object.entries(I.buildIndex(payments,c).patch)){
  const keys=path.slice(I.INDEX_ROOT.length+1).split('/');
  let node=expected;
  for(const part of keys.slice(0,-1))node=node[part]??=Object.create(null);
  node[key(keys.at(-1))]=value;
 }
 check(same(index,expected));
 if(previous){
  check(previous.coverage?.schema===1);
  if(previous.coverage.generation===c.generation)check(previous.coverage.sequence<=c.sequence);
 }
 const revision=previous?.coverage.generation===c.generation?previous.coverage.revision+1:1;
 check(Number.isSafeInteger(revision)&&revision>0);
 const records={},current={};
 for(const [saleKey,record]of Object.entries(sales)){
  key(saleKey);
  check(record&&typeof record==='object'&&!Array.isArray(record)&&
   (record.fbKey==null||record.fbKey===saleKey)&&typeof record.id==='string'&&String(record.id).trim());
  const sale={...record,fbKey:saleKey},ids=new Set();
  for(const path of I.queryPaths(sale)){
   const bucket=path.slice(I.INDEX_ROOT.length+1).split('/').reduce((o,k)=>o?.[k],expected);
   for(const id of Object.keys(bucket||{}))ids.add(id);
  }
  check(ids.size<=1000);
  const rows=[...ids].map(id=>({...payments[id],fbKey:id})).filter(p=>I.belongsToSale(p,sale));
  const history=paymentHistory(record,sale,rows);
  const identity={revision,generation:c.generation,complete:true,saleId:String(record.id)};
  if(record.conversionId!=null){
   check(typeof record.conversionId==='string'&&record.conversionId.length>0);identity.conversionId=record.conversionId;
  }
  current[saleKey]=identity;
  records[saleKey]={schema:1,saleKey,...identity,paymentHistory:{...history,count:history.payments.length}};
 }
 const coverage={schema:1,revision,ready:true,generation:c.generation,sequence:c.sequence,matcherHash:c.matcherHash,saleCount:Object.keys(records).length};
 return {[ROOT]:{records,current,coverage}};
}
// Include this delta in the same write as the source. A changed payment can
// move between sales through a historical alias, so invalidate global coverage.
function invalidate(changes){
 const patch={};
 for(const path of Object.keys(changes)){
  const p=path.replace(/^\/+|\/+$/g,'');
  if(!p||['sisventas','sisventas/ventas','sv_labor_indexes'].includes(p)||/^sisventas\/pagos(?:\/|$)/.test(p)||
    p===I.INDEX_ROOT||p.startsWith(I.INDEX_ROOT+'/'))patch[ROOT+'/coverage/ready']=false;
  else if(p.startsWith('sisventas/ventas/'))patch[ROOT+'/current/'+key(p.split('/')[2])+'/complete']=false;
 }
 return patch;
}
function compare(record,response){
 if(!record?.complete||!response?.paymentHistory)return false;
 const {count,...history}=record.paymentHistory||{};
 const rows=history.payments??[];
 if(!Array.isArray(response.paymentHistory.payments)||!Array.isArray(rows)||!rows.every(p=>p&&typeof p==='object'))return false;
 if(rows.length!==count)return false;
 return same({...history,payments:rows},response.paymentHistory);
}
module.exports={ROOT,prepare,invalidate,compare};
