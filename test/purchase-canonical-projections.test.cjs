'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path'),{webcrypto,createHash}=require('node:crypto');
const root=path.join(__dirname,'../js/core'),code=fs.readFileSync(path.join(root,'purchase-canonical-projections.v1.js'),'utf8'),projectCode=()=>fs.readFileSync(path.join(root,'purchase-order-sale-projection.v1.js'),'utf8');
function browser(){const c=vm.createContext({TextEncoder,TextDecoder,structuredClone,crypto:webcrypto});vm.runInContext('globalThis.structuredClone=v=>v===undefined?undefined:JSON.parse(JSON.stringify(v));',c);vm.runInContext(code,c);return c;}
test('browser registra nueve módulos genuinos sin require global, IO o eval',()=>{const c=browser();assert.deepEqual(Array.from(vm.runInContext('Object.keys(SVPurchaseCanonicalProjections)',c)),['models','projection','graph','financial','paymentIndex','shape','pages','accounts','relations']);assert.equal(c.require,undefined);assert.equal(c.fetch,undefined);assert.equal(c.SVPurchaseCanonicalProjections.run,undefined);assert.doesNotMatch(code,/\beval\s*\(|new Function\s*\(/);});
test('hashes Unicode, longitudes y normalización coinciden con SHA256 canónico Node',()=>{const c=browser(),native=require('../cotizador/sale-financial-dependencies-model');for(const value of [null,'','abc','á💡',Array(100).fill('producto'),{z:undefined,a:1,list:[0,null,'ñ']}]){c.input=JSON.stringify(value);const actual=vm.runInContext('SVPurchaseCanonicalProjections.financial.sourceDigest(JSON.parse(input))',c);assert.equal(actual,native.sourceDigest(JSON.parse(JSON.stringify(value))));}assert.equal(c.SVPurchaseCanonicalProjections.financial.sourceDigest('abc'),createHash('sha256').update('"abc"').digest('hex'));});
test('recibo vinculado en VM produce patch, precondiciones y hash de fuentes idénticos a Node',async()=>{const {fixture}=require('./purchase-order-sale-projection.test.cjs'),f=await fixture(),native=require('../js/core/purchase-order-sale-projection.v1');const args={saleKey:f.saleKey,before:f.before,after:f.after,operationId:f.operationId,changes:f.changes,stamp:f.stamp,actor:f.actor,lines:f.lines};const expected=await native.create()({...args,readFresh:f.readFresh});const c=browser();c.input=JSON.stringify(args);c.initial=JSON.stringify(f.state);vm.runInContext(projectCode(),c);const result=await vm.runInContext(`(async()=>{const state=JSON.parse(initial),args=JSON.parse(input);return SVPurchaseOrderSaleProjection.create()({...args,readFresh:async p=>{let v=state;for(const k of p.split('/'))v=v?.[k];return structuredClone(v??null);}});})()`,c);assert.deepEqual(JSON.parse(JSON.stringify(result)),JSON.parse(JSON.stringify(expected)));});
test('VM no habilita cobertura ausente ni fuente modificada',async()=>{const {fixture}=require('./purchase-order-sale-projection.test.cjs');for(const corrupt of ['coverage','source']){const f=await fixture(),c=browser();if(corrupt==='coverage')delete f.state.sv_commercial_pages_config;else f.state.sisventas.ventas.sale.total=101;c.input=JSON.stringify({saleKey:f.saleKey,before:f.before,after:f.after,operationId:f.operationId,changes:f.changes});c.initial=JSON.stringify(f.state);vm.runInContext(projectCode(),c);await assert.rejects(vm.runInContext(`SVPurchaseOrderSaleProjection.create()({...JSON.parse(input),readFresh:async p=>{let v=JSON.parse(initial);for(const k of p.split('/'))v=v?.[k];return v??null;}})`,c));}});
for(const partialTrial of [false,true])test('cuentas sin cambios espurios por orden de propiedades, parcial '+partialTrial,async()=>{
 const {fixture}=require('./purchase-order-sale-projection.test.cjs');
 const {saleKey,before,after,operationId,changes,stamp,actor,lines,state}=await fixture({partialTrial});
 const args={saleKey,before,after,operationId,changes,stamp,actor,lines};
 const project=require('../js/core/purchase-order-sale-projection.v1').create();
 let baseline;
 for(const direction of [0,1,-1]){
  const initial=JSON.stringify(state,(_,v)=>!direction||!v||typeof v!=='object'||Array.isArray(v)?v:
   Object.fromEntries(Object.keys(v).sort((x,y)=>direction*(x<y?-1:x>y?1:0)).map(k=>[k,v[k]])));
  const data=JSON.parse(initial),readFresh=async p=>structuredClone(p.split('/').reduce((v,k)=>v?.[k],data)??null);
  const expected=JSON.parse(JSON.stringify(await project({...args,readFresh})));
  const c=browser();c.input=JSON.stringify(args);c.initial=initial;
  vm.runInContext(projectCode(),c);
  const actual=await vm.runInContext(`(async()=>{
   const data=JSON.parse(initial);
   return SVPurchaseOrderSaleProjection.create()({...JSON.parse(input),readFresh:async p=>structuredClone(p.split('/').reduce((v,k)=>v?.[k],data)??null)});
  })()`,c);
  assert.deepEqual(JSON.parse(JSON.stringify(actual)),expected);
  baseline??=expected;assert.deepEqual(expected,baseline);
 }
});
