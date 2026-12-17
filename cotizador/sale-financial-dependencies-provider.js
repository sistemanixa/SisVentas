'use strict';
const M=require('./sale-financial-dependencies-model');
const {pool}=require('./payment-snapshot');
const width=6;
function create(){return async function evidence({saleKey,read}){
 if(!M.key(saleKey))throw M.fail('Venta inválida.');const coverage=M.validateCoverage(await read(M.ROOT+'/coverage'));
 if(coverage.unresolved)throw M.fail('Existen dependencias financieras sin resolver; no se certificó ausencia.');
 const point=async path=>{try{return await read(path);}catch(error){throw error||M.fail('Error de lectura financiera.');}};
 const [sale,certificate]=await pool(['sisventas/ventas/'+saleKey,M.ROOT+'/sales/'+saleKey],point,width);
 if(!sale||certificate?.generation!==coverage.generation||certificate.sourceHash!==M.sourceDigest(sale))throw M.fail('La venta no coincide con su cobertura financiera.');
 const members=await read(M.ROOT+'/bySale/'+saleKey)||{},dependencies=[];
 // Preserve membership order. Each wave drains before the next one starts;
 // never use a source path until its record and target have been verified.
 const ids=Object.keys(members);
 for(let i=0;i<ids.length;i+=width){
  const batch=ids.slice(i,i+width);
  if(batch.some(id=>!/^[a-f0-9]{64}$/.test(id)||members[id]!==true))throw M.fail('Membresía financiera inválida.');
  const entries=await pool(batch,async id=>{
   const entry=await point(M.ROOT+'/records/'+id);
   if(!entry||entry.unresolved||!entry.targets?.includes(saleKey)||M.digest(entry.path)!==id)throw M.fail('Dependencia financiera desactualizada.');
   return entry;
  },width);
  const verified=await pool(entries,async entry=>{
   if(entry.sourceHash!==M.sourceDigest(await point(entry.path)))throw M.fail('Dependencia financiera desactualizada.');
   return {path:entry.path,sourceHash:entry.sourceHash};
  },width);
  dependencies.push(...verified);
 }
 if(M.digest(await read(M.ROOT+'/coverage'))!==M.digest(coverage))throw M.fail('La cobertura financiera cambió durante la lectura.');
 return {schema:1,scope:'complete-financial-dependencies',saleKey,generation:coverage.generation,revision:coverage.revision,sources:coverage.sources,dependencies};
};}
module.exports={create};
