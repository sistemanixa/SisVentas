'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),M=require('../scripts/lib/purchase-exterior-close-matrix-rules.cjs');
const snap=x=>({val:()=>x??null,exists:()=>x!==undefined&&x!==null,isNumber:()=>typeof x==='number'&&Number.isFinite(x),isString:()=>typeof x==='string',child:p=>snap(String(p).split('/').reduce((v,k)=>v?.[k],x))});
const run=(e,x)=>vm.runInNewContext(e,Object.fromEntries(Object.entries(x).map(([k,v])=>[k,snap(v)])));
test('material proofs include labour rows and cannot omit or relabel a purchased material',()=>{
 const list={slot:0,listKey:'L',path:'sisventas/listas_materiales/L',itemsCount:2,materialSource:true},receipt={proofs:{materials:{0:{0:0,1:1}}},priceByMaterial:{L:{1:{slot:0}}},closingPrices:[{slot:0,materialIndex:1,materialListSlot:0,sourceListId:'L'}]},root={sisventas:{listas_materiales:{L:{items:[{esManoDeObra:true},{productoKey:'P'}]}}}};
 const expression=M.material({receipt:'receipt',list:'list',proof:'proof',indexKey:JSON.stringify('1')});
 const x={receipt,list,root,proof:1};a.equal(run(expression,x),true);
 for(const mutate of [y=>delete y.receipt.proofs.materials[0][0],y=>y.receipt.closingPrices[0].materialIndex=0,y=>y.receipt.closingPrices[0].sourceListId='OTHER',y=>y.list.itemsCount=1]){const y=structuredClone(x);mutate(y);a.equal(run(expression,y),false);}
 a.equal(run(M.material({receipt:'receipt',list:'list',proof:'proof',indexKey:JSON.stringify('0')}),{...x,proof:0}),true);
});
test('joint sources bind each original list and sale to reciprocal child slots',()=>{
 const x={intent:{listKey:'J'},list:{slot:0,listKey:'J',path:'sisventas/listas_materiales/J',materialSource:false,sourcesCount:1},entry:{slot:0,sourceIndex:0,listSlot:1,saleSlot:0},receipt:{lists:[{}, {listKey:'L',parentListSlot:0,parentSourceSlot:0,materialSource:true}],sales:[{saleKey:'S',sourceListId:'L'}]},root:{sisventas:{listas_materiales:{J:{sources:[{listId:'L',ventaFbKey:'S'}]}}}}};
 const expr=M.sourceLink({intent:'intent',receipt:'receipt',list:'list',entry:'entry',entryKey:JSON.stringify('0')});a.equal(run(expr,x),true);
 for(const mutate of [y=>y.receipt.sales[0].saleKey='OTHER',y=>y.entry.sourceIndex=1,y=>y.receipt.lists[1].parentListSlot=2,y=>y.list.sourcesCount=0]){const y=structuredClone(x);mutate(y);a.equal(run(expr,y),false);}
});
