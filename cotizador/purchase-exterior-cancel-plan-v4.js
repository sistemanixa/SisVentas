'use strict';
// Server-side planning only. The caller owns authentication and must supply
// one transactional snapshot at apply time, including the bounded queries.
const {isDeepStrictEqual:equal}=require('node:util');
const Graph=require('./sale-delete-target-index');
const Relations=require('./sale-delete-target-projections');
const Coverage=require('../js/core/purchase-exterior-order-coverage.v1');
const Projection=require('../js/core/purchase-exterior-cancel-projection.v1');
const Images=require('../js/core/stock-model-digest');
const base='sisventas/listas_materiales/', mirror='sisventas/compras_resumen/listas_materiales/';
const key=s=>typeof s==='string'&&/^[-A-Za-z0-9_]{1,160}$/.test(s)&&!['__proto__','constructor','prototype'].includes(s);
const conflict=()=>Object.assign(Error('La preparación o sus órdenes cambiaron. Volvé a abrir la lista.'),{code:'SV_EXTERIOR_CANCEL_CONFLICT'});
async function prepare({listKey,expectedHashes,operationId,actor,at},{readFresh,query,current}){
 if(!key(listKey)||!key(actor)||!key(operationId)||!Number.isSafeInteger(at)||at<=0||!expectedHashes)throw conflict();
 const hashes=structuredClone(expectedHashes),expected=new Map(),originals={},summaries={};
 function check(){if(current(actor)!==true)throw conflict();}
 async function raw(path){
  check();
  if(!expected.has(path)){
   const value=await readFresh(path);
   check();
   if(value===undefined)throw conflict();
   expected.set(path,structuredClone(value));
  }
  return structuredClone(expected.get(path));
 }
 async function load(id){
  if(!key(id)||!Object.hasOwn(hashes,id))throw conflict();
  const row=await raw(base+id);
  if(!row||Images.sourceDigest(row)!==hashes[id])throw conflict();
  originals[id]=row;
  summaries[id]=await raw(mirror+id);
 }
 await load(listKey);
 const parent=originals[listKey],sources=parent.origen==='conjunta'?parent.sources:[];
 if(!Array.isArray(sources)||sources.length>20)throw conflict();
 for(const source of sources)if(source?.listId!==listKey)await load(source?.listId);
 const ids=Object.keys(originals);
 // Coverage must read graph metadata twice. Never reuse the first observation.
 const verifier=Coverage.create({capture:()=>actor,current,readFresh,query,digest:Images.sourceDigest,
  validateCoverage:Graph.validateCoverage,validateConfig:Graph.validateConfig});
 const coverage=await verifier.collect({listKeys:ids});
 check();
 const {patch,conditions}=Projection.build({listKey,originals,summaries,expectedHashes:hashes,coverage,
  verifyCoverage:verifier.verifyCoverage,operationId,actor,at});
 const queries=[];
 for(const {path,expectedHash,...filter} of conditions){
  if(filter.orderByChild)queries.push(Object.freeze({path,...filter}));
  else if(Images.sourceDigest(await raw(path))!==expectedHash)throw conflict();
 }
 const result=await Relations.augment({patch,raw});
 if(!result.maintained||queries.length!==ids.length||ids.some(id=>!Object.hasOwn(patch,Graph.recordPath(base+id))))throw conflict();
 // Bind projected destinations that were not read by the graph composer.
 for(const path of Object.keys(patch)){
  if(!path.startsWith(base)&&!path.startsWith(mirror))await raw(path);
 }
 check();
 const paths=Object.freeze([...expected.keys()]);
 return Object.freeze({paths,queries:Object.freeze(queries),readyToCommit:false,
  decide(points,orderResults){
   check();
   if(!(points instanceof Map)||points.size!==paths.length||
      paths.some(p=>!points.has(p)||!equal(points.get(p),expected.get(p))))throw conflict();
   if(!(orderResults instanceof Map)||orderResults.size!==queries.length||
      queries.some(spec=>orderResults.get(spec.equalTo)!==null))throw conflict();
   return structuredClone(patch);
  }
 });
}
module.exports=Object.freeze({prepare});
