'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),Snapshot=require('../js/core/purchase-source-snapshot.v1'),F=require('../cotizador/sale-financial-dependencies-model');
test('browser source fingerprint equals canonical RTDB server fingerprints including sparse arrays and empty branches',async()=>{
 for(const value of [null,{items:[{qty:1,cost:0,active:false},null,{qty:2}],empty:{},none:null},{'0':{x:1},'3':{x:2}},[],{currency:'USD',value:20.125,nested:{empty:[],zero:-0}}]){assert.deepEqual(Snapshot.normalize(value),F.normalizeRtdb(value));assert.equal(await Snapshot.digest(value),F.sourceDigest(value));}
});
