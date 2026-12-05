'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),B=require('../scripts/lib/purchase-exterior-close-baseline-rules.cjs');
const snap=x=>({val:()=>x??null,exists:()=>x!==undefined&&x!==null,isNumber:()=>typeof x==='number'&&Number.isFinite(x),isString:()=>typeof x==='string',child:k=>snap(x?.[k])});
const expression=B.baseline({shape:'s',graph:'g',record:'r',count:'c',micro:'m'});
function fixture(){const hash='a'.repeat(64);return {s:{schema:1,domain:'ventas',key:'S',path:'sisventas/ventas/S',sourceHash:hash,dense:true,itemsCount:3,canonicalCostMicro:10000000,costPolicy:'sale-cost-micro-v1'},g:{domain:'ventas',key:'S',path:'sisventas/ventas/S',sourceHash:hash},r:{domain:'ventas',key:'S',path:'sisventas/ventas/S',beforeSourceHash:hash},c:3,m:10000000};}
function run(x){return vm.runInNewContext('String.prototype.matches=function(r){return r.test(String(this));};'+expression,Object.fromEntries(Object.entries(x).map(([k,v])=>[k,snap(v)])));}
test('matching protected baseline binds graph identity, count and exact micro total',()=>assert.equal(run(fixture()),true));
test('sparse, missing and stale baselines fail closed',()=>{for(const mutate of [x=>x.s=undefined,x=>x.s.dense=false,x=>x.g.sourceHash='b'.repeat(64),x=>x.r.beforeSourceHash='c'.repeat(64),x=>x.g.key='OTHER']){const x=fixture();mutate(x);assert.equal(run(x),false);}});
test('client count or sum cannot omit a protected source item',()=>{for(const mutate of [x=>x.c=1,x=>x.m=1000000,x=>x.s.itemsCount=1001,x=>x.s.canonicalCostMicro=Number.MAX_SAFE_INTEGER+1,x=>x.s.costPolicy='client']){const x=fixture();mutate(x);assert.equal(run(x),false);}});


test('optional source revision must match the normalized record revision',()=>{const x=fixture();x.r.beforeRevision=0;x.s.sourceRevision=0;assert.equal(run(x),true);x.s.sourceRevision=1;assert.equal(run(x),false);});

