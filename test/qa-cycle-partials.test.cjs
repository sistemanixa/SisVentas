'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs');
const fixture=fs.readFileSync(require.resolve('./v4-budget-sale-controller-roundtrip.test.cjs'),'utf8');
const {screen,convert,back}=Function('require',fixture.slice(0,fixture.indexOf('for(const estado of'))+';return {screen,convert,back};')(require);
for(const again of [false,true])test('Anticipo, parcial y saldo con gastos unicos '+(again?'tras reconversion':'primera venta'),async()=>{
 const [x,y]=await screen('visto',true),{f,k,sp,bp}=x;
 const employee='syn_employee_00000';
 f.state.sisventas.empleados={[employee]:{nombre:x.c.currentUser,activo:true,estado:'Activo'}};
 f.state.sisventas.config={maxComisionPct:25,comisionesEmpleados:{[employee]:{pct:25}}};
 if(again){await convert(x);await back(x)}
 const sale=await convert(x);
 a.equal(sale.comisionHabilitada,true);
 const budget=structuredClone(f.get(bp));
 const cmd=(n,monto)=>({id:'fixture-payment-'+n,kind:'registrar',opciones:{grupoPago:'group-'+n,solicitudes:[{ventaFbKey:k.sale,ventaId:sale.id,presupuestoFbKey:sale.presupuestoFbKey,conversionId:sale.conversionId,pagoKey:'payment-'+n,monto,pago:{fecha:x.original.fecha,usuario:x.c.currentUser,ts:Date.now(),ventaId:sale.id,ventaFbKey:k.sale,venta:sale.id,monto}}],montoTotal:monto}});
 async function run(command){
  const db={ref:p=>({get:async()=>({val:()=>f.get(p)})})};
  const service=require('../cotizador/payment-commands').createPaymentCommands({authorize:f.gateway.authorize,db,store:f.store,guard:f.guard,enabled:true});
  const actor=await f.gateway.authorize({method:'POST',url:'/laboral/escritura',headers:{authorization:'Bearer fixture-token'}});
  return service.execute(actor,structuredClone(command));
 }
 const first=cmd(1,100.01);
 for(const [n,command,total] of [[1,first,100.01],[2,cmd(2,99.99),200],[3,cmd(3,100),300]]){
  await run(command);
  const before=structuredClone(f.state.sisventas);
  await run(command);await run(first);
  a.deepEqual(f.state.sisventas,before);
  a.equal(f.get(sp).totalPagado,total);
  a.equal(f.get(sp).estadoPago,n===3?'pago_total':'seniado');
  a.equal(f.get(sp).conversionId,sale.conversionId);
  a.deepEqual(f.get(sp).items,sale.items);
  a.deepEqual(f.get(bp),budget);
  const rows=Object.values(f.get('sisventas/pagos'));
  a.equal(rows.length,n);
  for(const row of rows)a.equal(row.ventaId,sale.id);
  a.equal(rows.at(-1).saldoRestante,[199.99,100,0][n-1]);
  await a.rejects(run(cmd(4,[200,100.01,0.01][n-1])),{statusCode:409});
  a.deepEqual(f.state.sisventas,before);
  if(n===1){
   y.c.ventasList=[{...f.get(sp),fbKey:k.sale}];
   y.c.showPage('detalle');y.c.verDetalleVenta(sale.id);
   const read=await y.c._svVentaPaymentHistoryReader.ensure(y.c._ventaDetalleActual);
   a.equal(read.complete,true);a.equal(read.paidAmount,total);
   const pending=y.c.moverVentaAPresupuesto(sale.id);
   y.prompt.at(-1)?.resolve(true);await pending;
   a.match(y.messages.at(-1),/cobros/);
   a.deepEqual(f.state.sisventas,before);
  }
  const result=await commission(f);
  a.equal(result.status,n===3?'generada':'pendiente_cobro',JSON.stringify(result));
 }
 const paid=structuredClone(f.state.sisventas);
 a.equal((await commission(f)).reutilizada,true);
 a.deepEqual(f.state.sisventas,paid);
 for(const path of ['gastos','ctaemp/'+employee,'comisiones_generacion']){
  const rows=Object.values(f.get('sisventas/'+path));
  a.equal(rows.length,1);a.equal(rows[0].monto,67.5);a.equal(rows[0].ventaId,sale.id);
 }
});
async function commission(f){
 const raw={ref:(p='')=>({key:p.split('/').at(-1),toString:()=> 'https://fixture.invalid/'+p,
  get:async()=>({val:()=>f.get(p)}),orderByChild:field=>({equalTo:value=>({get:async()=>({
   val:()=>Object.fromEntries(Object.entries(f.get(p)||{}).filter(([,r])=>r[field]===value))
  })})})})};
 const db=require('../cotizador/labor-db').createLaborDb({db:raw,guard:f.guard});
 return f.guard.run({uid:'sv-labor-service',mode:'server',operation:'historical-chain-commission'},scope=>
  require('../cotizador/commission-generation').createCommissionGeneration({
   db,beforeCommit:scope.beforeCommit,enabled:true,from:1,now:Date.now
  }).systemGenerate(f.keys.sale));
}
