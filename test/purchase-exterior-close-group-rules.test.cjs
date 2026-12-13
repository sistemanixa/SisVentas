'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),G=require('../scripts/lib/purchase-exterior-close-group-rules.cjs');
const snap=x=>({val:()=>x??null,exists:()=>x!==undefined&&x!==null,isNumber:()=>typeof x==='number'&&Number.isFinite(x),isString:()=>typeof x==='string',child:k=>snap(x?.[k])});
const run=(e,x)=>vm.runInNewContext('String.prototype.matches=function(r){return r.test(String(this));};String.prototype.beginsWith=function(s){return String(this).startsWith(s);};'+e,Object.fromEntries(Object.entries(x).map(([k,v])=>[k,snap(v)])));
test('inventory aggregate binds original stock, received sales and received extras to the same product',()=>{
 const expr=G.inventory({group:'g',record:'r',sourceOld:'before',sourceNew:'after'});
 const x={g:{slot:0,recordSlot:2,path:'sisventas/inventario_operativo/P',productKey:'P',beforeGeneralMicro:2000000,beforeStockFlowRevision:4,existingMicro:2000000,saleReceivedMicro:4000000,extraReceivedMicro:1000000,afterGeneralMicro:7000000,afterStockFlowRevision:5},r:{domain:'inventario_operativo',slot:2,inventorySlot:0,path:'sisventas/inventario_operativo/P',key:'P'},before:{general:2,stockFlowRevision:4,enCompra:3},after:{general:7,stockFlowRevision:5,enCompra:3}};
 a.equal(run(expr,x),true);
 for(const mutate of [y=>y.after.enCompra=4,y=>y.after.reservado=9,y=>y.after.general=5,y=>y.before.stockFlowRevision=3,y=>y.after.stockFlowRevision=6,y=>y.after.asignaciones={x:1},y=>y.g.productKey='OTHER',y=>y.g.existingMicro=3000000]){const y=structuredClone(x);mutate(y);a.equal(run(expr,y),false);}
});
test('sale cost delta cannot replace a protected full baseline with a one-row client sum',()=>{
 const hash='a'.repeat(64),expr=G.saleDelta({group:'g',record:'r',graph:'graph',shape:'shape',sourceNew:'after'});
 const x={g:{slot:0,recordSlot:1,saleKey:'S',path:'sisventas/ventas/S',graphKey:hash,sourceHash:hash,costPolicy:'sale-cost-micro-v1',costChanged:true,itemsCount:3,baselineMicro:10000000,oldTouchedMicro:1000000,newTouchedCents:600,newMicro:15000000,headerCents:1500},r:{slot:1,saleSlot:0,domain:'ventas',key:'S',path:'sisventas/ventas/S',graphKey:hash,beforeSourceHash:hash,beforeRevision:0},graph:{domain:'ventas',key:'S',path:'sisventas/ventas/S',sourceHash:hash},shape:{schema:1,domain:'ventas',key:'S',path:'sisventas/ventas/S',sourceHash:hash,sourceRevision:0,dense:true,itemsCount:3,canonicalCostMicro:10000000,costPolicy:'sale-cost-micro-v1'},after:{costoTotal:15}};
 a.equal(run(expr,x),true);
 for(const mutate of [y=>y.g.baselineMicro=1000000,y=>y.g.itemsCount=1,y=>y.after.costoTotal=6,y=>y.shape.dense=false,y=>y.graph.sourceHash='b'.repeat(64)]){const y=structuredClone(x);mutate(y);a.equal(run(expr,y),false);}
});
test('aggregate terminal ties the total to the final entry and handles an empty sequence explicitly',()=>{
 const expr=G.terminal({entries:'rows',last:'last',total:'total',prefixName:'prefix'});
 a.equal(run(expr,{rows:[{slot:0,prefix:4},{slot:1,prefix:10}],last:1,total:10}),true);
 a.equal(run(expr,{rows:[{slot:0,prefix:4},{slot:1,prefix:10}],last:1,total:9}),false);
 a.equal(run(expr,{rows:undefined,last:-1,total:0}),true);
 a.equal(run(expr,{rows:[{slot:0,prefix:4}],last:-1,total:0}),false);
});
test('margin uses the original subtotal or rounded original gross minus original tax',()=>{
 const expr=G.baseMargin({group:'g',sourceOld:'before',sourceNew:'after'});
 const x={g:{base:{subtotalMicro:5000000000,grossMicro:6050000000,taxMicro:1050000000},baseMicro:5000000000,marginPct:72},before:{subtotal:'5000.00',total:6050,iva:1050},after:{costoTotal:1400,margenPct:72}};
 a.equal(run(expr,x),true);
 const y=structuredClone(x);delete y.before.subtotal;y.g.base.subtotalMicro=0;a.equal(run(expr,y),true);
 for(const mutate of [z=>z.before.subtotal=4000,z=>z.g.baseMicro=4000000000,z=>z.after.margenPct=80,z=>z.g.base.taxMicro=1050000001]){const z=structuredClone(x);mutate(z);a.equal(run(expr,z),false);}
 const zero={g:{base:{subtotalMicro:0,grossMicro:0,taxMicro:0},baseMicro:0,marginPct:0},before:{total:0,conIva:false},after:{costoTotal:0,margenPct:0}};a.equal(run(expr,zero),true);
});
