'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {create}=require('./helpers/sale-delete-native-http-lab.cjs');
for(const path of ['gastos','comisiones_generacion','ctaemp/u','marker'])test('pago + OT + comisión en '+path+' bloquean también el reintento',async t=>{
 const f=await create({mode:'targeted'});t.after(()=>f.close());
 const linked=path==='marker'?'sv_commission_generation/sale':'sisventas/'+path+'/linked';
 f.set(linked,{tipoPagable:'comision',ventaFbKey:'sale',monto:7,estado:'aprobado'});
 await f.prepareTargetIndex();
 const paths=[linked,'sisventas',f.TargetIndex.ROOT,'sv_client_accounts','sv_commercial_pages'];
 const snapshot=()=>paths.map(p=>f.get(p)),before=snapshot(),body=f.body();
 a.equal(before[1].pagos.payment.monto,20);a.equal(before[1].ordenes_trabajo.ot.ventaFbKey,'sale');
 for(let i=0;i<2;i++){
  const r=await f.request(body);
  t.diagnostic(JSON.stringify({status:r.status,code:r.body.code,commits:f.commits.length,venta:!!f.get('sisventas/ventas/sale'),pago:!!f.get('sisventas/pagos/payment'),ot:!!f.get('sisventas/ordenes_trabajo/ot'),linked:!!f.get(linked)}));
  a.equal(r.status,409);a.equal(r.body.code,'SV_SALE_DELETE_FINANCIAL_DEPENDENCY');a.equal(f.commits.length,0);a.deepEqual(snapshot(),before);a.equal(f.get('sv_labor_guard'),null);a.equal(f.get('sv_labor_receipts/'+body.id),null);
 }
});

test('comisión de otra venta intacta tras pérdida de acuse y reintento',async t=>{
 const f=await create({mode:'targeted'});t.after(()=>f.close());
 const path='sisventas/gastos/independiente',other={ventaFbKey:'other',tipoPagable:'comision',monto:7,estado:'aprobado'};
 f.set('sisventas/ventas/other',{id:'V-OTHER',total:70,responsableUid:'u'});
 f.set(path,other);await f.prepareTargetIndex();
 const body=f.body(),budget=f.get('sisventas/presupuestos/budget/items'),stock=f.get('sisventas/stock');
 f.control.loseAck=true;
 a.equal((await f.request(body)).status,503);a.equal(f.commits.length,1);
 const saved=f.get('sisventas'),retry=await f.request(body);
 a.equal(retry.status,200);a.equal(retry.body.operationId,body.id);
 a.deepEqual(f.get('sisventas'),saved);a.equal(f.commits.length,1);
 a.deepEqual(f.get(path),other);a.deepEqual(f.get('sisventas/stock'),stock);
 a.deepEqual(f.get('sisventas/presupuestos/budget/items'),budget);
 for(const p of ['ventas/sale','pagos/payment','ordenes_trabajo/ot'])a.equal(f.get('sisventas/'+p),null);
});
