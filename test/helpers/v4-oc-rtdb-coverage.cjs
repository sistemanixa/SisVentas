'use strict';
// Diagnostic for two exact laboratory snapshots. No rules output or network.
// Lack of an ancestor write is decisive. Presence alone never proves admission.
const {readFileSync}=require('node:fs');
const {createHash}=require('node:crypto');
const {local,install}=require('./v4-oc-rtdb-lab.cjs');
const accepted=['be154339301ed8aaf14b56abb9bef9845dfdd9ac56a9cf50899d4f9b59114655','90e475e70b81c3eb362165327c400b50ce651d2b14f255d9e92656ed8cc5841c'];
function possible(node,p){
 for(const key of [...p.split('/'),null]){
  if(!node)return false;
  const exp=node['.write'];
  if(exp===true||typeof exp==='string'&&exp.trim()!=='false')return true;
  if(key===null)return false;
  node=node[key]??node[Object.keys(node).find(k=>k.startsWith('$'))];
 }
 return false;
}
// Alternate serialization only. Never send this map to a database.
const {get,set}=require('./purchase-order-receipt-persistence.fixture.cjs');
const {wire}=require('./v4-oc-lease-local.cjs');
const same=require('node:util').isDeepStrictEqual;
function leafTrial(before,patch){
 const alternate={},expected=structuredClone(before),actual=structuredClone(before);
 function delta(path,old,next){
  if(same(old,next))return;
  if(next&&typeof next==='object'&&!Array.isArray(next)&&(old==null||typeof old==='object'&&!Array.isArray(old))){
   for(const k of new Set([...Object.keys(old||{}),...Object.keys(next)]))delta(path+'/'+k,old?.[k]??null,next[k]??null);
  }else alternate[path]=next;
 }
 for(const [p,v]of Object.entries(patch)){
  set(expected,p,v);
  if(p.startsWith('sisventas/inventario_operativo/'))delta(p,get(before,p),v);
  else alternate[p]=v;
 }
 for(const [p,v]of Object.entries(alternate))set(actual,p,v);
 if(!same(wire(actual),wire(expected)))throw Error('Diferencia de serialización');
 return alternate;
}
async function review(file){
 const bytes=readFileSync(file),pin=createHash('sha256').update(bytes).digest('hex');
 if(!accepted.includes(pin))throw Error('Snapshot de laboratorio sin identificar.');
 const {rules}=JSON.parse(bytes),rows=[];
 for(const kind of ['standalone','linked'])for(const phase of ['receipt','annul']){
  const instance=local({kind,phase,prepareSeed:install}),result=await instance.run();
  if(result.reply.status!==200||!result.patch)throw Error('Sin frame completo');
  const targets=Object.keys(result.patch),missing=targets.filter(p=>!possible(rules,p));
  const leaves=Object.keys(leafTrial(instance.before(),result.patch));
  rows.push({kind,phase,leaves:leaves.length,missingLeaves:leaves.filter(p=>!possible(rules,p)),targets:targets.length,missing,financial:targets.filter(p=>p.startsWith('sv_sale_financial_dependencies/')).length});
 }
 return {pin,rows,nativeAdmission:false};
}
if(require.main===module)review(process.argv[2]).then(r=>console.log(JSON.stringify(r,null,2)));
module.exports={review,leafTrial};
