'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),P=require('../scripts/lib/purchase-exterior-close-admission-policy.cjs');
const policy=P.create({identity:"auth != null && auth.uid === 'admin'"}),base={post:'POST',intent:'INTENT',receipt:'RECEIPT',operationId:'$op'};
test('installer callback API compiles every required semantic expression without unbound placeholders',()=>{
 const expressions={
  envelope:policy.envelope(base),record:policy.record({...base,record:'newData',recordSlot:'$recordSlot'}),
  target:policy.target({...base,record:'newData.parent().parent()',target:'newData',recordSlot:'$recordSlot',targetSlot:'$targetSlot'}),
  price:policy.price({...base,price:'newData',priceSlot:'$priceSlot'}),
  sale:policy.sale({...base,sale:'newData',saleSlot:'$saleSlot'}),
  saleLine:policy.saleLine({...base,sale:'newData.parent().parent()',saleLine:'newData',saleSlot:'$saleSlot',lineSlot:'$lineSlot'}),
  list:policy.list({...base,list:'newData',listSlot:'$listSlot'}),
  sourceLink:policy.sourceLink({...base,list:'newData.parent().parent()',sourceLink:'newData',sourceSlot:'$sourceSlot'}),
  material:policy.material({...base,list:"RECEIPT.child('lists').child($listSlot)",material:'newData',materialIndex:'$materialIndex'}),
  sourceLeaf:policy.sourceLeaf({parts:['sisventas','ventas','$record','items','$item','costoTotalCompra']}),
  sourceContainer:policy.sourceContainer({parts:['sisventas','ordenes','$record','items']}),
  projection:policy.projection({...base,depth:2})
 };
 for(const [name,expression]of Object.entries(expressions)){a.equal(typeof expression,'string',name);a.doesNotMatch(expression,/\bundefined\b/,name);a.doesNotThrow(()=>new vm.Script(expression),name);a.notEqual(expression,'true',name);}
 a.equal(expressions.envelope.includes('sv_purchase_approvals'),false);
 a.match(expressions.sourceLeaf,/sv_purchase_exterior_receipts/);
 a.match(expressions.record,/targetPrefix/);
});
