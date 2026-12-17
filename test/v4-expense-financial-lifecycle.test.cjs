'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {fixture,data,until}=require('./helpers/v4-expense-lifecycle.fixture.cjs');
test('V4-22/23 create with photo, lose payment ACK, correct, reimburse remainder and retire preserve one linked financial history',async()=>{
 const {f,p,c,storage,traffic,losePaymentAck,reload}=fixture(),sentinels=structuredClone({sales:f.get('sisventas/ventas'),payments:f.get('sisventas/pagos'),stock:f.get('sisventas/inventario_operativo')}),photo='data:image/png;base64,QQ==';
 const created=await c._guardarMovimientoVinculadoAtomico('e','material-fixture',{tipo:'materiales',descripcion:data().descripcion,monto:100.15,fecha:'2026-12-13',estado:'aprobado'},{nuevo:true,clase:'empresa'}),key=created.gastoKey;assert.ok(key);assert.equal(f.commits.length,1);const original=f.get('sisventas/gastos/'+key);await c._guardarGastoCompletoAtomico(original,key,{...original,empleadoId:'e'},photo);assert.equal(f.commits.length,2);p.refresh();
 const movementKey='material-fixture',at=s=>f.get('sisventas/'+s),g=()=>at('gastos/'+key),m=()=>at('ctaemp/e/'+movementKey);assert.equal(m().gastoFbKey,key);assert.equal(at('gastos_adjuntos/'+key+'/fotoBase64'),photo);
 losePaymentAck();const task=c.SVBonusPayments.pay([{fbKey:key,monto:30.15}],'Transferencia',null,null,'expense');await until(()=>c.SVLaborWriteRecovery.state()?.status==='unknown');const operation=c.SVLaborWriteRecovery.state().id;assert.equal(f.commits.length,3);assert.equal(storage.size,1);assert.equal((await c.SVLaborWriteRecovery.check(operation)).status,'confirmed');await task;assert.equal(f.commits.length,3);assert.equal(storage.size,0);
 const attempts=traffic.filter(r=>r.path==='/laboral/gastos/pagar');assert.equal(attempts.length,2);assert.equal(attempts[0].body.id,attempts[1].body.id);assert.equal(Object.keys(g().pagos).length,1);assert.deepEqual(m().pagos,g().pagos);
 const paymentKey=Object.keys(g().pagos)[0];p.refresh();let view=c.gastosData.find(g=>g.fbKey===key);await c.SVBonusPayments.adjust(view,view.pagos[paymentKey],paymentKey,{monto:20.1,fecha:'2026-12-13',medio:'Transferencia'},'edicion','Corrección ficticia de importe');assert.equal(f.commits.length,4);assert.equal(g().montoPagado,20.1);assert.deepEqual(m().pagos,g().pagos);
 p.refresh();await c.SVBonusPayments.pay([{fbKey:key,monto:80.05}],'Transferencia',null,null,true);assert.equal(f.commits.length,5);assert.equal(g().montoPagado,100.15);assert.equal(m().montoPagado,100.15);assert.equal(g().reembolsado,true);assert.equal(Object.keys(g().pagos).length,2);assert.deepEqual(m().pagos,g().pagos);assert.equal(c.SVCommercialMoney.sum(Object.values(g().pagos).map(p=>p.monto)),100.15);
 const confirmed=structuredClone({expense:g(),movement:m(),attachment:at('gastos_adjuntos/'+key)});await c._eliminarGastoAtomico(g(),key);assert.equal(f.commits.length,6);assert.ok(g().bajaAdministrativa);const retired=g();delete retired.bajaAdministrativa;assert.deepEqual(retired,confirmed.expense);assert.deepEqual(m(),confirmed.movement);assert.deepEqual(at('gastos_adjuntos/'+key),confirmed.attachment);
 assert.equal(Object.keys(f.get('sv_labor_receipts')).length,6);assert.ok(f.get('sv_labor_receipts/'+operation));
 const again=reload(),saved=again.context.gastosData.find(g=>g.fbKey===key);assert.equal(saved.montoPagado,100.15);assert.ok(saved.bajaAdministrativa);assert.deepEqual(at('ventas'),sentinels.sales);assert.deepEqual(at('pagos'),sentinels.payments);assert.deepEqual(at('inventario_operativo'),sentinels.stock);assert.deepEqual(f.direct,[]);
});
test('V4-22/25 genuine account advance, expense photo, payment annulment and removal reload with one conserved audit',async()=>{
 const {f,p,c,reload}=fixture();p.load(['eliminarMovEmp']);
 const other={tipo:'adelanto',periodoDescuento:'2026-11',monto:83.27,montoPagado:83.27,montoCompensado:13.11,estado:'pagado'};
 f.state.sisventas.ctaemp.third={'advance-fixture':structuredClone(other)};
 f.state.sisventas.ctaemp.e.previous=structuredClone(other);
 async function reconcile(paid){
  const page=reload(),ctx=page.context;
  page.load(['_adelantoMontoEntregado','_adelantoEsEntregaLegacy','pagoGastoEstaAnulado']);
  const read=async id=>(await ctx.fbGet(ctx.fbRef(ctx.fbDB,'sisventas/ctaemp/'+id))).val();
  const account=await read('e');
  assert.deepEqual(account.previous,other);
  assert.deepEqual(await read('third'),{'advance-fixture':other});
  if(paid===null)return;
  const movement=account['advance-fixture'],expense=ctx.gastosData.find(row=>row.fbKey===key);
  for(const row of [movement,expense]){
   assert.equal(row.periodoDescuento,'2027-03');
   assert.equal(row.monto,amount);
   assert.equal(row.montoPagado,paid);
  }
  assert.equal(ctx._adelantoMontoEntregado(movement),paid);
 }
 const amount=30.15,advance={tipo:'adelanto',monto:amount,montoPagado:amount,estado:'pagado',fecha:'2026-12-13',periodoDescuento:'2027-03',medioPago:'Transferencia',empleadoNombre:'Persona ficticia',descripcion:'Adelanto ficticio combinado',pagos:{initial:{monto:amount,fecha:'2026-12-13',medio:'Transferencia',ts:1797163200000}}};
 const created=await c._guardarMovimientoVinculadoAtomico('e','advance-fixture',advance,{nuevo:true,clase:'adelanto'}),key=created.gastoKey;assert.ok(key);assert.equal(f.commits.length,1);
 const g=()=>f.get('sisventas/gastos/'+key),m=()=>f.get('sisventas/ctaemp/e/advance-fixture');assert.deepEqual(g().pagos,m().pagos);assert.equal(m().gastoFbKey,key);
 await reconcile(amount);
 await c._guardarGastoCompletoAtomico(g(),key,{...g(),empleadoId:'e'},'data:image/png;base64,QQ==');assert.equal(f.commits.length,2);const before=structuredClone(f.state.sisventas);
 await c.eliminarMovEmp('advance-fixture','e');assert.equal(f.commits.length,2);assert.deepEqual(f.state.sisventas,before);assert.match(p.messages.at(-1),/vinculado a Gastos/);assert.deepEqual(f.direct,[]);
 p.refresh();const view=c.gastosData.find(g=>g.fbKey===key);await c.SVBonusPayments.adjust(view,view.pagos.initial,'initial',{},'anulacion','Reversión ficticia del adelanto recibido');assert.equal(f.commits.length,3);assert.equal(g().montoPagado,0);assert.equal(m().montoPagado,0);assert.deepEqual(g().pagos,m().pagos);assert.equal(g().pagos.initial.anulado,true);
 await reconcile(0);
 const again=reload(),account=(await again.context.fbGet(again.context.fbRef(again.context.fbDB,'sisventas/ctaemp/e'))).val();assert.equal(account['advance-fixture'].montoPagado,0);assert.equal(again.context.gastosData.find(g=>g.fbKey===key).montoPagado,0);
 await c._eliminarAdelantoGastoVinculado(g(),key);assert.equal(f.commits.length,4);assert.equal(g(),null);assert.equal(m(),null);const audit=Object.values(f.get('sisventas/auditoria_pagos')).find(r=>r.accion==='eliminar_adelanto_vinculado');assert.ok(audit);assert.equal(audit.gastoAnterior.pagos.initial.anulado,true);assert.equal(audit.movimientosAnteriores[0].mov.monto,amount);assert.equal(f.get('sisventas/gastos_adjuntos/'+key+'/fotoBase64'),'data:image/png;base64,QQ==');
 await reconcile(null);
 const final=reload(),empty=(await final.context.fbGet(final.context.fbRef(final.context.fbDB,'sisventas/ctaemp/e'))).val();assert.equal(empty?.['advance-fixture']??null,null);assert.equal(final.context.gastosData.some(g=>g.fbKey===key),false);assert.deepEqual(f.direct,[]);
});
