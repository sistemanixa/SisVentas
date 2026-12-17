'use strict';
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
test('clasificación única de proveedor y extracción del lector local sin navegador ni red',()=>{
 const src=fs.readFileSync(path.join(__dirname,'../cotizador/index.js'),'utf8').replaceAll('\r\n','\n');
 const i=src.indexOf('function tipoProveedor('),j=src.indexOf('function esUrlMercadoLibre(');
 a.ok(i>0&&j>i);a.doesNotMatch(src,/function esBiosegur\(/);
 const classify=vm.runInNewContext('('+src.slice(i,j)+')');
 for(const [name,code] of [['BIOSEGUR','biosegur'],['Tecnoprices','tecnoprices'],['Free Electron','free_electron'],['Mercado Libre','mercado_libre'],['Otro','']]){
  a.equal(classify({nombre:name},''),code);
  a.equal(classify({web:name},''),code);
  a.equal(classify({},name),code);
 }
 const reader=require('../scripts/lib/tecnoprices-local-readonly.cjs').createReader({chromium:{launch(){throw Error('Sin navegador');}}});
 a.equal(typeof reader,'function');
});
