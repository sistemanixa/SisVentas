'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),P=require('../scripts/lib/purchase-exterior-close-number-rules.cjs');
const snap=x=>({val:()=>x??null,exists:()=>x!==undefined&&x!==null,isNumber:()=>typeof x==='number'&&Number.isFinite(x),isString:()=>typeof x==='string',child:k=>snap(x?.[k])});
const run=(e,x)=>vm.runInNewContext('String.prototype.matches=function(r){return r.test(String(this));};'+e,Object.fromEntries(Object.entries(x).map(([k,v])=>[k,snap(v)])));
test('six-place source decimals preserve numeric and trailing-zero historical values without truncation',()=>{
 for(const source of [12.5,'12.5','12.50','12.500000'])a.equal(run(P.fromSource('p','source'),{p:{n:125,d:10},source}),true);
 for(const [p,source]of [[{n:1250,d:100},12.5],[{n:1,d:3},1/3],[{n:125,d:10},'0012.5'],[{n:125,d:10},'12.5000000']])a.equal(run(P.fromSource('p','source'),{p,source}),false);
});
test('quantity completeness uses exact micro-units, not floating 0.1+0.2',()=>{
 a.equal(run(P.complete('n','e','r'),{n:{n:3,d:10},e:{n:1,d:10},r:{n:2,d:10}}),true);a.equal(run(P.complete('n','e','r'),{n:{n:3,d:10},e:{n:1,d:10},r:{n:1,d:10}}),false);
});
test('eight stock units at historical100 plus received lot600 recomposes1400, never600',()=>{
 const x={e:{n:8,d:1},u:{n:100,d:1},stock:80000,lot:60000,r:{n:2,d:1},total:1400};a.equal(run(P.historicalStockCost('e','u','stock'),x),true);a.equal(run(P.declaredLot('lot','r'),x),true);a.equal(run(P.combinedLineCost('stock','lot','total'),x),true);x.total=600;a.equal(run(P.combinedLineCost('stock','lot','total'),x),false);
});
test('historical half-cent rounds exactly, lot cap and fractional overflow reject',()=>{
 a.equal(run(P.historicalStockCost('e','u','stock'),{e:{n:125,d:100},u:{n:10004,d:1000},stock:1251}),true);a.equal(run(P.historicalStockCost('e','u','stock'),{e:{n:125,d:100},u:{n:10004,d:1000},stock:1250}),false);
 a.equal(run(P.declaredLot('lot','r'),{lot:100000001,r:{n:1,d:1000000}}),false);
 a.equal(run(P.historicalStockCost('e','u','stock'),{e:{n:999999999999,d:1000000},u:{n:999999999999,d:1000000},stock:0}),false);
 a.equal(run(P.amountSumRounded('sum','total'),{sum:2010000,total:2.01}),true);
});

test('protected baseline delta subtracts exact old contributions before adding received cents',()=>{
 const expr=P.deltaTotal('base','old','fresh','after','total');
 const x={base:12345678,old:2345678,fresh:601,after:16010000,total:16.01};a.equal(run(expr,x),true);
 for(const bad of [{...x,old:12345679},{...x,after:16010001},{...x,total:16.02},{...x,fresh:900719925475}])a.equal(run(expr,bad),false);
 a.equal(run(expr,{base:9007199254740991,old:9007199254740991,fresh:1,after:10000,total:0.01}),true);
 a.equal(run(expr,{base:9007199254740991,old:0,fresh:1,after:9007199254740991,total:0}),false);
});
