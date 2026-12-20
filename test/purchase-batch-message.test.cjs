'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const source=require('node:fs').readFileSync(require.resolve('../js/modules/purchase-orders.js'),'utf8');
function fixture(){
 const notes=[],calls=[],order={fbKey:'o',items:['Cable','Toma'].map((descripcion,index)=>({descripcion,codigo:'P'+index,cantidadOrdenada:2}))};
 const fields=order.items.map(()=>({'.oc-receive-now':{value:'1'},'.oc-real-cost':{value:'10'},'.oc-item-provider':{value:'p',options:[]}}));
 const rows=fields.map((f,i)=>({dataset:{orderIndex:String(i)},querySelector:k=>f[k]}));
 const state={activeOrder:order,manualItems:order.items},c={state,receiptSession:null,document:{querySelectorAll:()=>rows,querySelector:()=>null},window:{notify:m=>notes.push(m)},captureReadContext:()=>({}),requirePurchaseAction:()=>true,finishReceipt:async(o,m)=>calls.push(m)};
 vm.createContext(c);
 for(const name of ['registerReceipt','validateManualCostsV2','commercialRun','uncertainPurchaseError']){
 const start=source.search(new RegExp('  (async )?function '+name+'\\('));
 assert.ok(start>=0);vm.runInContext(name==='uncertainPurchaseError'?source.slice(start,source.indexOf('\n',start)):source.slice(start,source.indexOf('\n  }',start)+4),c);
 }
 return {c,notes,calls,fields};
}
test('Recepción conserva entrada, señala productos y causas y no envía parte del lote',()=>{
 const {c,notes,calls,fields}=fixture();
 fields[0]['.oc-receive-now'].value='3';fields[1]['.oc-real-cost'].value='';
 const before=structuredClone(fields);c.registerReceipt();
 assert.deepEqual(fields,before);assert.equal(calls.length,0);
 assert.match(notes[0],/no se guardó/i);assert.match(notes[0],/Cable.*pendiente.*Toma.*costo/i);
 fields[0]['.oc-receive-now'].value='1';fields[1]['.oc-real-cost'].value='10';c.registerReceipt();
 assert.equal(calls.length,1);assert.equal(calls[0].length,2);
});
test('Orden manual admite cero expreso e identifica el costo ausente',()=>{
 const {c}=fixture();const rows=c.state.manualItems;rows[0].costoUnitario=0;
 assert.throws(()=>c.validateManualCostsV2(),/Toma.*costo/);rows[1].costoUnitario=15;c.validateManualCostsV2();
});
test('Rechazo firme conserva causa, falta de acuse exige verificar sin reenvío',async()=>{
 for(const [code,expected,pending] of [['SV_PURCHASE_APPROVAL_REJECTED',/no se guardó.*Toma/i,false],['SV_PURCHASE_NOT_COMMITTED',/no se guardó.*Toma/i,false],['SV_PURCHASE_REQUEST_UNCONFIRMED',/Verificar guardado/,true]]){
 const {c}=fixture();let count=0;
 c.purchaseActionAllowed=()=>true;c.applyCommercialPending=()=>{};
 c.window.SVPurchaseCommercial={hasPending:()=>pending,execute:async()=>{count++;throw Object.assign(Error(pending?'Sin acuse':'Toma sin proveedor'),{code})}};
 await assert.rejects(c.commercialRun('manual-order',{}),e=>{assert.equal(e.code,code);assert.match(e.message,expected);if(pending)assert.doesNotMatch(e.message,/no se guardó/i);return true});
 assert.equal(count,1);assert.equal(c.state.commercialUncertain,pending);
 }
});
