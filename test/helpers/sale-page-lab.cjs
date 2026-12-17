'use strict';
// Test-only read contract. An independent writer-owned seal is mandatory.
// No backfill, production store adapter, permissions or routing here.
const M=require('../../cotizador/sale-delete-target-index');
const F=require('../../cotizador/sale-financial-dependencies-model');
const limit=32768;
const check=b=>{if(!b)throw Object.assign(Error('Revisar referencias de la venta'),{code:'PAGE_REVIEW',statusCode:409});};
function spec(key,sale,coverage){
 check(F.key(key)&&M.plain(sale)&&(!Object.hasOwn(sale,'fbKey')||sale.fbKey===key));
 M.validateCoverage(coverage);
 const tokens=F.image('sisventas/ventas/'+key,sale).tokens||[];
 const paths=[...new Set([...M.bucketPathsForSale({...sale,fbKey:key}),
  ...tokens.flatMap(t=>[M.FINANCIAL_ROOT+'/references/'+t,M.FINANCIAL_ROOT+'/aliases/'+t+'/'+key]),
  ...['sales','bySale','candidatesBySale'].map(k=>M.FINANCIAL_ROOT+'/'+k+'/'+key)])].sort();
 check(paths.length<=64);
 return {paths,binding:F.digest([1,key,F.digest(sale),F.digest(coverage),paths])};
}
function verifyPage(page,s,seal){
 check(M.plain(page)&&Object.keys(page).sort().join(',')==='binding,slots'&&page.binding===s.binding&&
  Array.isArray(page.slots)&&page.slots.length===s.paths.length&&Buffer.byteLength(JSON.stringify(page))<=limit);
 for(let i=0;i<s.paths.length;i++)check(Object.hasOwn(page.slots,i)&&page.slots[i]!=null);
 check(typeof seal==='string'&&seal===F.digest(page));
}
// Offline fixture only. Absent keys have explicit slots. Never store null children.
function build(key,sale,coverage,get){
 const s=spec(key,sale,coverage);
 const page={binding:s.binding,slots:s.paths.map(path=>{
  const v=get(path);check(v===null||v===true||M.plain(v));return v===null?0:v;
 })};
 const seal=F.digest(page);verifyPage(page,s,seal);return {page,seal};
}
function phase({key,sale,coverage,read,readSeal,readPage}){
 const s=spec(key,sale,coverage);
 let opening,closed=false;
 async function open(){
  const [seal,page]=await Promise.all([readSeal(key),readPage(key)]);
  verifyPage(page,s,seal);
  return {seal,page:structuredClone(page)};
 }
 return {
  async read(path){
   check(!closed);
   const i=s.paths.indexOf(path);
   if(i<0)return read(path);
   const {page}=await (opening??=open());check(!closed);
   return page.slots[i]===0?null:structuredClone(page.slots[i]);
  },
  async finish(){
   check(!closed&&opening);closed=true;
   const {seal}=await opening;
   check(await readSeal(key)===seal);
  }
 };
}
module.exports={build,phase,spec,limit};
