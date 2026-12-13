'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const digest=require('../js/core/stock-model-digest');
function browser(){
 const ctx=vm.createContext({crypto:require('node:crypto').webcrypto,TextEncoder,structuredClone,Object});
 ctx.window=ctx;
 const {index}=require('./helpers/active-app').readActiveApp();
 const sw=fs.readFileSync(path.resolve(__dirname,'../sw.js'),'utf8');
 const files=['commercial-money.v1','record-list-model','stock-model-digest','ot-material-rows-model','ot-close-domain-model','claim-delete-policy','claim-business-model.v1','claim-link-repair-model.v1','purchase-preparation-cancel-clean.v1','stock-local-business.v1'];
 for(const m of files.sort((a,b)=>index.indexOf(a+'.js')-index.indexOf(b+'.js'))){
  const file='js/core/'+m+'.js';assert(index.includes(file));assert(sw.includes(file));
  vm.runInContext(fs.readFileSync(path.resolve(__dirname,'..',file),'utf8'),ctx);
 }
 return ctx;
}
test('huella local coincide con Node en claves numéricas, tildes y campos vacíos',async()=>{
 const ctx=browser(),data={n:'Cámara',rows:{0:7,2:9},empty:null};
 assert.equal(await ctx.SVStockImages.sourceDigest(data),digest.sourceDigest(data));
});
test('nota de reclamo y listado conservan la revisión y el texto capturado',async()=>{
 const ctx=browser(),before={estado:'nuevo',historial:[],_svListRevision:2};
 const data={before,expectedHash:digest.sourceDigest(before),claimKey:'r1',note:'Verificar',command:{id:'op',uid:'u',name:'Ana',at:123}};
 const job=ctx.SVStockLocalBusiness.plan('addNote',data);data.note='Cambio';
 const result=await job;
 assert.equal(result.patch['sisventas/listados_resumen/reclamos/r1']._svListRevision,3);
 assert.equal(result.record.historial.at(-1).texto,'Verificar');
});
test('cancelación de preparación conserva condición de cobertura y no mueve stock',async()=>{
 const ctx=browser(),list={estado:'preparacion',items:[]};
 const data={list,listKey:'l1',expectedHash:digest.sourceDigest(list),operationId:'op',actor:'a',at:2,orders:{}};
 const result=await ctx.SVStockLocalBusiness.plan('cancelPreparation',data);
 assert.equal(result.physicalDelta,0);assert.equal(result.requiresCompleteOrderCoverage,true);
 await assert.rejects(ctx.SVStockLocalBusiness.plan('cancelPreparation',{...data,orders:{a:{listaMaterialesId:'l1'}}}));
});
