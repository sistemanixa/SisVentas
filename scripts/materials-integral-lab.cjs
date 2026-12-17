'use strict';
// Offline only. No connection, rules upload or in-place output.
const fs=require('node:fs'),assert=require('node:assert/strict'),Module=require('node:module'),path=require('node:path');
const sha=x=>require('node:crypto').createHash('sha256').update(x).digest('hex');
const pin='90e475e70b81c3eb362165327c400b50ce651d2b14f255d9e92656ed8cc5841c';
const fields='imagenUrl monedaOriginal cotizacionTipo precioUsdOriginal cotizacionUsada descripcionPersonalizada orden precioActualizadoEn precioVigencia porcentajeVentaCompra'.split(' ');
const patterns=s=>Array.from(s.matchAll(/\.matches\(\/(.*?)\/\)/g),m=>m[1]).filter(x=>x.includes('origenVentaItem')&&!x.includes('gatherMaterialItems'));
function generator(){
 const file=require.resolve('./lib/purchase-approved-direct-v3-rules.cjs');
 const src=fs.readFileSync(file,'utf8').replaceAll('\r\n','\n');
 assert.equal(sha(src),'8dd1752af30d2df89acde008583d0e9f28ba09ca6c0b6c3ca4b5fbf601eee342');
 // Inspect private grouping functions in a separate module. Keep the production exports untouched.
 const m=new Module(file,module);m.filename=file;m.paths=Module._nodeModulePaths(path.dirname(file));
 m._compile(src+'\nmodule.exports={specs,tokens,summarized,finitePatterns,groupedPattern,Groups,targetPatterns}',file);
 return m.exports;
}
function build(input){
 assert.equal(sha(input),pin);
 const g=generator(), specs=g.specs.filter(s=>s.domain==='listas_materiales'&&s.closedShape);
 const origins=specs.filter(s=>s.parts.includes('origenVentaItem'));
 assert.equal(origins.length,515);
 assert.equal(origins.filter(g.summarized).length,102);
 const targets=g.targetPatterns.filter(x=>x.includes('origenVentaItem'));
 assert.equal(targets.length,10);
 function assemble(strict){
  const base=JSON.parse(input),rules=base.rules,copy=structuredClone(rules);
  const grouped=specs.flatMap(s=>{
   let type=s.closedType;
   // Keep BOTH historical ceilings when they are stricter than the current DTO.
   if(strict&&s.parts.at(-2)==='origenVentaItem'){
    if(s.parts.at(-1)==='orden')type=type.replace('9007199254740991','9999');
    if(s.parts.at(-1)==='cotizacionTipo')type=type.replace('96','64');
   }
   return [...(!s.summaryOnly?[false]:[]),...(g.summarized(s)?[true]:[])].map(summary=>({
    parts:['sisventas',...(summary?['compras_resumen']:[]),s.domain,'$source',...s.parts],
    tokens:g.tokens(s,summary),type,mode:s.mode,oldGuard:s.oldGuard
   }));
  });
  g.Groups.install({rules:copy,fields:grouped,pattern:g.groupedPattern,patterns:g.finitePatterns,leafGate:()=> 'END_LEAF',containerGate:()=> 'END_CONTAINER'});
  const changes=[];
  function walk(node,old,p){
   const w=old['.write'];
   if(typeof w==='string'&&w.includes('origenVentaItem')&&node['.write'].includes('END_LEAF')){
    const add=node['.write'].slice(w.length+1).replaceAll(' ','');
    const start=add.indexOf('&&(((('),end=add.indexOf('&&END_LEAF');
    const typed=add.slice(start+2,end);
    if(typed.includes('porcentajeVentaCompra')){
     assert(start>0&&end>start&&!typed.includes('END_'));
     const begin=w.indexOf('(((("sisventas"'),stop=w.indexOf('&&(!data.hasChildren()');
     assert.equal(begin,12);assert(stop>begin);
     const prev=w.slice(begin,stop);
     assert.equal(typed.slice(0,85),prev.slice(0,85));
     for(const key of ['.write','.validate'])if(Object.hasOwn(old,key)){
      const parts=old[key].split(prev);assert.equal(parts.length,2);
      old[key]=parts.join(typed);changes.push(p+'/'+key);
     }
    }
   }
   for(const [key,child] of Object.entries(old))if(child&&typeof child==='object')walk(node[key],child,p+'/'+key);
  }
  walk(copy.sisventas,rules.sisventas,'sisventas');assert.equal(changes.length,6);
  for(const name of ['targets','preconditions']){
   const node=rules.sv_purchase_receipts.$a.proofs[name].$b;
   const old=patterns(node['.validate']);assert.equal(old.length,10);
   for(const [i,re] of old.entries()){
    assert.equal(re.slice(0,100),targets[i].slice(0,100));
    const parts=node['.validate'].split(re);assert.equal(parts.length,2);
    node['.validate']=parts.join(targets[i]);
   }
   changes.push('sv_purchase_receipts/$a/proofs/'+name+'/$b/.validate');
  }
  const data=JSON.stringify(base),bytes=Buffer.byteLength(data);
  assert(!data.includes('END_LEAF')&&!data.includes('END_CONTAINER'));
  return {data,report:{sha256:sha(data),bytes,margin:10485760-bytes,changes}};
 }
 const reference=assemble(false).report;
 const {data,report}=assemble(true);
 assert(report.margin>0);
 assert.equal(report.sha256,'5d8894cbfa2c5525aa9824da15e178924eb26b5e637491669b72d2f127289b95');
 return {data,report:{pin,reference,...report},origins};
}
if(require.main===module){
 const {data,report}=build(fs.readFileSync(process.argv[2]));
 if(process.argv[3])fs.writeFileSync(process.argv[3],data,{flag:'wx'});
 console.log(JSON.stringify(report,null,2));
}
module.exports={build,patterns,fields,pin};
