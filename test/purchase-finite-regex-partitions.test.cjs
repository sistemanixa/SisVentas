'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),P=require('../scripts/lib/purchase-finite-regex-partitions.cjs');
test('partición conserva exactamente todas las rutas y vetos de la unión finita',()=>{
 const paths=Array.from({length:180},(_,i)=>['sisventas','listas_materiales','[-A-Za-z0-9_]{1,160}','archive','field_'+i]),pattern=rows=>'^(?:'+rows.map(p=>p.join('/')).join('|')+')$',all=new RegExp(pattern(paths)),parts=P.partition(paths,pattern,{maxLength:512}).map(x=>new RegExp(x));assert(parts.length>1);
 for(let i=0;i<200;i++)for(const value of ['sisventas/listas_materiales/L/archive/field_'+i,'sisventas/listas_materiales/L/archive/field_'+i+'/side','prefix/sisventas/listas_materiales/L/archive/field_'+i])assert.equal(parts.some(re=>re.test(value)),all.test(value),value);
});
test('no se permite truncar un patrón ni abrir una ruta demasiado larga',()=>{
 assert.throws(()=>P.partition([['x'.repeat(300)]],p=>'^'+p[0][0]+'$',{maxLength:256}));assert.throws(()=>P.partition([['a']],()=>'.*'));assert.throws(()=>P.partition([],()=>'^$'));
});
