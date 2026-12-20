'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const src=require('node:fs').readFileSync(require.resolve('../js/modules/purchase-orders.js'),'utf8').replaceAll('\r\n','\n');
function fn(name){
 const start=src.indexOf('  function '+name+'(');
 assert.ok(start>=0);return src.slice(start,src.indexOf('\n  }',start)+4);
}
for(const mode of ['borrador','parcial','recibida','pendiente','sin permiso'])test('OC sin sesión y disponibilidad posterior · '+mode,()=>{
 const control=()=>({disabled:false,dataset:{},value:'12,50'});
 const qty=control(),cost=control(),provider=control(),save=control(),notice={},verify={style:{}},help={},order={fbKey:'demo'};
 const state={activeOrder:order},partial=mode==='parcial',can=mode!=='sin permiso';
 const body={querySelector:s=>s.includes('verify')?verify:s.includes('unavailable')?notice:help,
  querySelectorAll:s=>s.includes('.oc-real-cost')?[qty,save,cost,provider]:[qty,save]};
 const ctx={state,body,order,legacyPending:false,editableReceipt:mode!=='recibida'&&can,editableReconciliation:partial,
  receiptSession:null,receiptSessionDatabase:null,approvedReceiptInstalled:false,purchaseActionAllowed:()=>can,
  fbDB:{},SVPurchaseOrderReceiptSession:{create:()=>({})}};
 ctx.window=ctx;vm.createContext(ctx);
 const start=src.indexOf('    const displayedOrder=state.activeOrder;');
 assert.ok(start>=0);assert.match(src,/role="status" data-receipt-unavailable hidden>La recepción no está disponible/);
 vm.runInContext(src.slice(start,src.indexOf("    body.querySelectorAll('.oc-receive-now')",start))+fn('installReceiptSession')+fn('uninstallReceiptSession'),ctx);
 state.refreshReceiptView();
 assert.equal(verify.hidden,true);assert.equal(verify.style.display,'none');
 if(ctx.editableReceipt){assert.equal(notice.hidden,false);assert.ok(save.disabled&&qty.disabled);assert.equal(cost.disabled,!partial);assert.equal(provider.disabled,!partial);}
 if(mode==='pendiente')body._ocPending={};
 const token=ctx.installReceiptSession({readFresh:assert.fail,compareAndUpdate:assert.fail});
 assert.equal(verify.hidden,!can);assert.equal(verify.style.display,can?'':'none');
 if(ctx.editableReceipt){assert.equal(notice.hidden,true);assert.equal(save.disabled,mode==='pendiente');assert.equal(cost.value,'12,50');}
 delete body._ocPending;state.refreshReceiptView();assert.equal(save.disabled,false);
 ctx.uninstallReceiptSession(token);assert.equal(verify.hidden,true);
 if(ctx.editableReceipt)assert.equal(save.disabled,true);
});
