'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {build}=require('../scripts/build-purchase-projections.cjs');
const {normalizeRtdb}=require('../cotizador/payment-membership-index');
const {isDeepStrictEqual}=require('node:util');
test('UMD reproducible desde las 38 fuentes fijadas y envoltorio explícito',()=>{
 const installed=fs.readFileSync(require.resolve('../js/core/purchase-canonical-projections.v1.js'),'utf8').replace(/\r\n/g,'\n');
 assert.ok(build()===installed);
});
test('comparador privado de cuentas coincide con Node para aportes RTDB normalizados',()=>{
 const ctx=vm.createContext({TextEncoder,TextDecoder},{codeGeneration:{strings:false,wasm:false}});
 const marker='module.exports={augment,prepare,rebuildLedgers,overlay,compiledOverlay};';
 const code=build();
 assert.equal(code.split(marker).length,2);
 // Test-only instrumentation. Neither the helper nor node:util is exported in the shipped bundle.
 vm.runInContext(code.replace(marker,'globalThis.probe=unchangedSale;'+marker),ctx);
 for(const [before,after] of [
  [{a:1,b:2},{b:2,a:1}], [{paid:0},{paid:null}], [{a:[]},{a:{}}],
  [{lines:{0:1,2:3}},{lines:[1,null,3]}], [{owner:'a'},{owner:'b'}],
  [{sum:9.01},{sum:9.02}], [{a:false},{a:0}], [{a:'1'},{a:1}],
  [{children:{id:{x:null}}},{}], [{a:[1,2]},{a:[2,1]}]
 ]){
  const change={kind:'sales',before,after};
  const actual=vm.runInContext('probe('+JSON.stringify(change)+')',ctx);
  assert.equal(actual,isDeepStrictEqual(normalizeRtdb(before),normalizeRtdb(after)));
 }
});
