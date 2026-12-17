'use strict';
// Sólo ensayo de migración. Ningún lector de negocio consume esta proyección.
// El corte completo inicial y cada original modificado deben entrar con la misma revisión.
const {digest}=require('./labor-guard');
const {isDeepStrictEqual:same}=require('node:util');
const {key}=require('./ot-delivery-model');
const check=ok=>{if(!ok)throw Error('La cobertura de custodia no coincide.');};
function entry(row){
 if(row===null||row.ventaFbKey==null||row.ventaFbKey==='')return null;
 check(key(row.ventaFbKey));
 return {sale:row.ventaFbKey,hash:digest(row)};
}
function build(rows,generation,revision=1){
 check(key(generation)&&Number.isSafeInteger(revision)&&revision>0);
 const sales={};
 for(const [id,row]of Object.entries(rows)){
  check(key(id));
  const ref=entry(row);
  if(ref)(sales[ref.sale]??={})[id]=ref.hash;
 }
 return {coverage:{schema:1,generation,revision},sales};
}
function delta(coverage,id,before,after){
 check(coverage.schema===1&&key(coverage.generation)&&Number.isSafeInteger(coverage.revision)&&
  coverage.revision>0&&coverage.revision<Number.MAX_SAFE_INTEGER&&key(id));
 const previous=entry(before),next=entry(after),patch={};
 if(previous&&previous.sale!==next?.sale)patch['sales/'+previous.sale+'/'+id]=null;
 if(next&&!same(next,previous))patch['sales/'+next.sale+'/'+id]=next.hash;
 if(Object.keys(patch).length)patch.coverage={...coverage,revision:coverage.revision+1};
 return patch;
}
// El proveedor debe entregar la cubeta completa del corte certificado.
// Cada candidato se coteja con un original ya autorizado o con una lectura puntual.
function compare(expected,coverage,sale,bucket,originals){
 check(expected?.schema===1&&key(expected.generation)&&Number.isSafeInteger(expected.revision)&&
  expected.revision>0&&same(expected,coverage)&&key(sale));
 for(const [id,hash]of Object.entries(bucket)){
  check(key(id)&&Object.hasOwn(originals,id)&&originals[id].ventaFbKey===sale&&digest(originals[id])===hash);
 }
 for(const [id,row]of Object.entries(originals))if(row.ventaFbKey===sale)check(Object.hasOwn(bucket,id));
 return Object.fromEntries(Object.keys(bucket).map(id=>[id,structuredClone(originals[id])]));
}
module.exports={build,delta,compare};
