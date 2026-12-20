'use strict';
// Offline fixture review only. No filesystem, transport or mutation API.
const {isDeepStrictEqual}=require('node:util');
const {resolve}=require('../../cotizador/sale-delete-relations');
const M=require('../../cotizador/commercial-pages-model');
const forward=['presupuestoFbKey','pptoFbKey','presupuestoId','pptoOrigen','presupuestoOrigen','pptoId'];
const reverse=['ventaFbKey','ventaGeneradaFbKey','ventaId','ventaGeneradaId'];
const present=x=>x!==null&&x!==undefined&&x!=='';
const object=x=>!!x&&Object.getPrototypeOf(x)===Object.prototype;
const validKey=k=>!!k&&!/[.#$\[\]\/\x00-\x1f]/.test(k)&&!Object.hasOwn(Object.prototype,k)&&k!=='prototype';
const scalar=x=>typeof x==='string'&&!!x.trim()||Number.isSafeInteger(x)&&x>0;
const reviewed=new WeakMap();
function requireValid(ok){if(!ok)throw Error('Corte incompleto');}

function inspect(input){
  const {ventas,presupuestos,budgetSales,manifest}=input;
  requireValid(input.synthetic===true&&object(manifest)&&manifest.complete===true&&
    Number.isSafeInteger(manifest.revision)&&manifest.revision>0&&
    typeof manifest.generation==='string'&&manifest.generation.trim()&&
    manifest.indexGeneration===manifest.generation&&manifest.indexRevision===manifest.revision);
  for(const [rows,fields,count] of [[ventas,forward,manifest.sales],[presupuestos,reverse,manifest.budgets]]){
    requireValid(object(rows)&&Object.keys(rows).length===count);
    for(const [id,row] of Object.entries(rows)){
      requireValid(validKey(id)&&object(row)&&Object.keys(row).length>0&&(!Object.hasOwn(row,'fbKey')||row.fbKey===id));
      for(const key of [...fields,'id','numero','nro'])if(present(row[key]))requireValid(scalar(row[key]));
    }
  }
  requireValid(object(budgetSales)&&manifest.budgets>0);
  const totals={ventas:manifest.sales,presupuestos:manifest.budgets,ventasConflictivas:0,presupuestosConflictivos:0,
    paresSinClaveCanonica:0,referenciasSinDestinoUnico:0,contradicciones:0,soloInverso:0,
    faltantesIndice:0,sobrantesIndice:0,valoresInvalidos:0,conflictosDeCorte:0};
  const badSales=new Set(),badPP=new Set(),bySale=new Map(),byPP=new Map();
  const issue=(s,b)=>{if(s)badSales.add(s);if(b)badPP.add(b)};
  function link(s,b){
   if(!bySale.has(s))bySale.set(s,new Set());
   if(!byPP.has(b))byPP.set(b,new Set());
   bySale.get(s).add(b);byPP.get(b).add(s);
  }
  const prefix=M.ROOT+'/budgetSales/',path=(b,s)=>prefix+M.hash(b)+'/'+s;
  const expected=new Set();
  const options=Object.fromEntries(Object.entries(presupuestos).map(([b,p])=>[b,{id:p.id,nro:p.nro,numero:p.numero}]));
  for(const [s,v] of Object.entries(ventas)){
   for(const k of forward.filter(k=>present(v[k]))){
    let ids=[];
    try{

     ids=Object.keys(resolve({ventas:{[s]:{[k]:v[k]}},presupuestos:options},s).presupuestos);
    }catch(e){if(e.code!=='SV_SALE_DELETE_RELATION_REVIEW')throw e;
     for(const [b,p] of Object.entries(presupuestos)){
      try{if(resolve({ventas:{[s]:{[k]:v[k]}},presupuestos:{[b]:{id:p.id,nro:p.nro,numero:p.numero}}},s).presupuestos[b])ids.push(b)}
      catch(err){if(err.code!=='SV_SALE_DELETE_RELATION_REVIEW')throw err}
     }
    }
    if(ids.length!==1){totals.referenciasSinDestinoUnico++;issue(s);ids.forEach(b=>issue(s,b))}
    for(const b of ids)link(s,b);
   }
  }
  for(const [b,p] of Object.entries(presupuestos)){
   for(const k of reverse.filter(k=>present(p[k]))){
    const ids=Object.keys(ventas).filter(s=>{
     const v=ventas[s];
     return !!resolve({ventas:{[s]:{id:v.id,numero:v.numero}},presupuestos:{[b]:{[k]:p[k]}}},s).presupuestos[b];
    });
    if(ids.length!==1){totals.referenciasSinDestinoUnico++;issue(null,b);ids.forEach(s=>issue(s,b))}
    for(const s of ids){
     if(!bySale.get(s)?.has(b)){totals.soloInverso++;issue(s,b)}
     link(s,b);
    }
   }
  }
  for(const [s,bs] of bySale){
   if(bs.size>1){totals.contradicciones++;bs.forEach(b=>issue(s,b))}
   for(const b of bs){
    if(ventas[s].presupuestoFbKey!==b){totals.paresSinClaveCanonica++;issue(s,b)}
    expected.add(path(b,s));
   }
  }
  for(const [b,ss] of byPP)if(ss.size>1){totals.contradicciones++;ss.forEach(s=>issue(s,b))}

  const actual=new Map();
  for(const [hash,bucket] of Object.entries(budgetSales)){
    requireValid(validKey(hash)&&object(bucket)&&Object.keys(bucket).length>0);
    for(const [s,value] of Object.entries(bucket)){
      requireValid(validKey(s));
      actual.set(prefix+hash+'/'+s,value);
    }
  }
  const hashes=new Map(Object.keys(presupuestos).map(id=>[M.hash(id),id]));
  for(const p of new Set([...expected,...actual.keys()])){
    const [hash,s]=p.slice(prefix.length).split('/'),b=hashes.get(hash);
    if(!actual.has(p)){totals.faltantesIndice++;issue(s,b)}
    if(!expected.has(p)){totals.sobrantesIndice++;issue(s,b)}
    if(actual.has(p)&&actual.get(p)!==true){totals.valoresInvalidos++;issue(s,b)}
  }
  if(manifest.links!==actual.size||(!actual.size&&manifest.emptyVerified!==true))totals.conflictosDeCorte++;
  for(const [id,p] of Object.entries(presupuestos)){
    if(p.conversionEnCurso||(/^convertid/i.test(String(p.estado||'').trim())&&!byPP.has(id)))badPP.add(id);
  }
  totals.ventasConflictivas=badSales.size;
  totals.presupuestosConflictivos=badPP.size;
  return Object.freeze({covered:!badSales.size&&!badPP.size&&!totals.conflictosDeCorte,totals:Object.freeze(totals)});
}
const blocked=Object.freeze({covered:false,totals:Object.freeze({conflictosDeCorte:1})});
function review(input){
  try{
    const snapshot=structuredClone(input);
    const report=inspect(snapshot);
    if(report.covered)reviewed.set(report,snapshot);
    return report;
  }catch{return blocked}
}
function recheck(report,current){
  const prior=reviewed.get(report);
  reviewed.delete(report);
  if(!prior)return blocked;
  try{
    const now=structuredClone(current);
    return isDeepStrictEqual(prior,now)?inspect(now):blocked;
  }catch{return blocked}
}
module.exports={review,recheck};
