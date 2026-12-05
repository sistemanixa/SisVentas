'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),B=require('../scripts/lib/purchase-approved-direct-v3-rules.cjs'),G=require('../scripts/lib/purchase-closed-scalar-groups.cjs');
const allowed=p=>B.targetPatterns.some(pattern=>new RegExp(pattern).test(p));
const spec=B.specs.find(s=>s.domain==='listas_materiales'&&s.parts.join('/')==='aplicacionExteriorPendiente');
test('stock recovery admits only the actual summary marker path, never the original journal container',()=>{
 assert(spec);assert.equal(spec.summaryOnly,true);assert.equal(spec.mode,'delete');assert.equal(spec.closedType,'false');assert.equal(spec.oldGuard,'data.val() === true');
 assert(allowed('sisventas/compras_resumen/listas_materiales/L/aplicacionExteriorPendiente'));
 for(const p of ['sisventas/listas_materiales/L/aplicacionExteriorPendiente','sisventas/compras_resumen/listas_materiales/L/aplicacionExteriorPendiente/side','sisventas/compras_resumen/listas_materiales/L/cancelacionExteriorPendiente'])assert(!allowed(p),p);
});
test('summary deletion is true to absence with fresh receipt; false, objects and new values are denied',()=>{
 const rules={sisventas:{compras_resumen:{listas_materiales:{$record:{$other:{}}}}}};
 G.install({rules,fields:[{parts:['sisventas','compras_resumen','listas_materiales','$source',...spec.parts],tokens:['sisventas','compras_resumen','listas_materiales','L',...spec.closedTokens],type:spec.closedType,mode:spec.mode,oldGuard:spec.oldGuard}],pattern:rows=>'^'+rows[0].join('\\/')+'$',leafGate:()=> 'freshReceipt',containerGate:()=> 'false'});
 const expression=rules.sisventas.compras_resumen.listas_materiales.$record.$other['.write'];
 for(const old of [true,false,null,{}, {id:'journal'}])for(const next of [null,true,false,{},'value'])for(const freshReceipt of [false,true]){
  const context={$record:'L',$other:'aplicacionExteriorPendiente',freshReceipt,data:{val:()=>old,exists:()=>old!==null,hasChildren:()=>old!==null&&typeof old==='object'},newData:{val:()=>next,exists:()=>next!==null,hasChildren:()=>next!==null&&typeof next==='object'}};
  assert.equal(vm.runInNewContext('String.prototype.matches=function(re){return re.test(String(this));};'+expression,context),old===true&&next===null&&freshReceipt);
 }
 assert.equal(rules.sisventas.compras_resumen.listas_materiales.$record['.write'],undefined);
});
