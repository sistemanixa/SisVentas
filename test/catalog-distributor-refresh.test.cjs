'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {quoteRefresh}=require('../js/modules/distributor-documents');
const {searchIn,matches}=require('../js/modules/catalog-product-picker');
test('explicit refresh is all-or-nothing and retains exact unit prices',()=>{
 const record={currency:'USD',items:[{id:'a',qty:2,unitPrice:2.56},{id:'b',qty:1,unitPrice:6}]},before=structuredClone(record);
 const p={id:'a',usd:1.23456,ars:2500.57},q={id:'b',usd:5.004,ars:10120.11};
 for(const products of [[p],[p,p,q],[p,{...q,usd:0}],[p,{...q,usd:null}]])a.throws(()=>quoteRefresh(record,{products}));
 a.deepEqual(quoteRefresh(record,{products:[q,p]}).map(x=>x.unitPrice),[p.usd,q.usd]);
 a.deepEqual(quoteRefresh({...record,currency:'ARS'},{products:[q,p]}).map(x=>x.unitPrice),[p.ars,q.ars]);
 a.deepEqual(record,before);
});
test('filter and brand reuse one normalized document per product',()=>{
 let reads=0;
 const rows=Array.from({length:120},(_,i)=>({code:'C'+i,name:'Cámara',brand:i%2?'A':'B',get description(){reads++;return 'Interior';}}));
 const filter=searchIn(rows);
 const queries=[['camara interior','A'],['C1','B'],['',''],['exterior','']];
 const results=queries.map(q=>filter(...q));
 a.equal(reads,120);
 queries.forEach((q,i)=>a.deepEqual(results[i],rows.filter(row=>matches(row,...q))));
});

test('La actualización incompleta no borra condiciones verificadas ni entrega precios parciales',()=>{
 const warranty={state:'si',months:12,start:'entrega',serialRequired:true};
 const draft={currency:'USD',items:['a','b'].map(id=>({id,qty:1,serials:[id],unitPrice:12,warranty}))};
 const before=structuredClone(draft);
 for(const incomplete of [undefined,null,{}, {state:'si'}, {...warranty,months:0}, {...warranty,serialRequired:undefined}, {...warranty,start:'otro'}]){
  a.throws(()=>quoteRefresh(draft,{products:[{id:'a',usd:11,warranty},{id:'b',usd:13,warranty:incomplete}]}),/garantía/);
 }
 const next=quoteRefresh(draft,{products:[{id:'a',usd:11,warranty},{id:'b',usd:13,warranty:{state:'no'}}]});
 a.deepEqual(next,[{unitPrice:11,warranty},{unitPrice:13,warranty:{state:'no'}}]);
 a.deepEqual(draft,before);
});
