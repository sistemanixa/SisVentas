'use strict';
const test=require('node:test');
const {create}=require('./helpers/purchase-receipt-interleave.cjs'),a=require('node:assert/strict');
async function run(standalone){
 const f=await create({standalone,partial:true,databaseOrigin:'https://purchase-fixture.invalid',receiptExclusion:{schema:1,purpose:'receipt-v3-exclusive',databaseURL:'https://purchase-fixture.invalid',issuedAt:Date.now()-5,expiresAt:Date.now()+120000}});
 try{
 const done=f.visibleReceipt();await Promise.race([f.reached,done]);await f.project();
 const {message,result,elapsed,waves}=await done;
 a.equal(result.status,'committed');a.equal(message,'Recepción registrada. Stock y costos actualizados.');
 a.equal(f.get('sisventas/inventario_operativo/P/enCompra'),1);
 a.equal(f.get('sv_purchase_pending/'+f.operationId),null);
 const changeReads=f.requests.filter(r=>r.method==='GET'&&r.path.startsWith('sv_purchase_changes/'));
 a.equal(changeReads.length,1);
 const changeBytes=Buffer.byteLength(JSON.stringify(f.get(changeReads[0].path)));
 return {standalone,changeBytes,ms:+elapsed.toFixed(2),waves,gets:f.requests.filter(x=>x.method==='GET').length,writes:f.sdkWrites.length};
 }finally{await f.close()}
}
for(const standalone of [true,false])test('Recepción hasta aviso '+(standalone?'ordinaria':'vinculada'),async t=>{
 const row=await run(standalone);
 t.diagnostic(JSON.stringify(row));
 a.equal(row.writes,2);
 a.ok(row.waves<=(standalone?59:105));
 a.equal(row.changeBytes,1);
});
