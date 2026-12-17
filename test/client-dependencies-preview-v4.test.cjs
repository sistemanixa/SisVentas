'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {preview,roots}=require('../cotizador/client-dependencies-preview-v4');
function seed(){
 const originals=Object.fromEntries(roots.map(k=>[k,{}]));
 const input={clientKey:'a',actor:{uid:'u',role:'admin',permissionRevision:1,canDeleteClient:true,impersonating:false},
  snapshot:{databaseId:'demo',cutId:'cut',exhaustive:true,originals}};
 const s=Object.fromEntries(roots.map(k=>[k.split('/').at(-1),originals[k]]));
 s.clientes.a={id:'A'};s.clientes.b={id:'B'};
 s.ventas.v={clienteFbKey:'a',total:100,pagos:[{monto:20.01}]};s.ventas.w={clienteFbKey:'b',total:700};
 s.pagos.p={ventaFbKey:'v',monto:20.01,grupoPago:'group'};
 s.cobros_grupos.group={pagoKeys:{p:true},cantidadImputaciones:1,monto:20.01};
 return {s,input,run(){
  const before=structuredClone(input),result=preview(input);a.deepEqual(input,before);
  for(const k of ['patch','operationId','canDelete','actor','originals','preconditions'])a.equal(Object.hasOwn(result,k),false);
  a.equal(result.readOnly,true);return result;
 }};
}
test('Sólo imputaciones propias, sin sumar cabecera, copia interna ni anulados',()=>{
 const {s,run}=seed();
 s.pagos.q={ventaKey:'v',monto:1.02,estado:'anulado'};
 const v=run();a.equal(v.groups,1);a.equal(v.summary.pagos.arsCents,2001);a.equal(v.summary.anulados.arsCents,102);
 a.deepEqual(v.summary.ventas,{count:1,arsCents:10000});
});
test('Grupo compartido no atribuye pago de otra venta ni su importe al cliente',()=>{
 const {s,run}=seed();
 s.pagos.z={ventaFbKey:'w',monto:700,grupoPago:'group'};
 s.cobros_grupos.group={pagoKeys:{p:true,z:true},cantidadImputaciones:2,monto:720.01};
 const v=run();a.equal(v.shared.grupos,1);a.equal(v.summary.pagos.arsCents,2001);a.equal(v.amountsVerified,false);
});
test('Alias, múltiples vínculos y comprobante compartido permanecen fuera del importe propio',()=>{
 const {s,run}=seed();
 s.ventas.v.id='V-123';s.pagos.x={ventaId:'V-123',monto:100};s.pagos.y={ventaKey:'v',ventaFbKey:'w',monto:10};
 s.ordenes_trabajo.o={ventaKey:'v',remitosEntrega:{r:{items:[{ventaKey:'v'},{ventaKey:'w'}]}}};
 const v=run();a.equal(v.ambiguous.pagos,1);a.equal(v.shared.pagos,1);a.equal(v.shared.remitos,1);a.equal(v.summary.pagos.arsCents,2001);
});
test('No inventa equivalencias ni redondea importes ajenos al contrato',()=>{
 const {s,run}=seed();s.ventas.v.moneda='USD';s.pagos.p.monto=0.001;
 const v=run();a.equal(v.summary.ventas.arsCents,null);a.equal(v.summary.pagos.arsCents,null);a.equal(v.amountsVerified,false);
});
test('Control de comisión duplicado, monto discordante o movimiento ausente quedan en revisión',()=>{
 const {s,run}=seed();
 const r={ventaFbKey:'v',generacionServidorId:'id',empleadoFbKey:'e',monto:5};
 s.sv_commission_generation.v={estado:'completada',generacionServidorId:'id',plan:{participantes:[{empleadoFbKey:'e',monto:5}]}};
 s.comisiones_generacion.m={...r,estado:'completada'};s.gastos.g={...r,tipoPagable:'comision'};
 s.ctaemp.e={m:{...r,gastoFbKey:'g'}};
 a.equal(run().summary.comisiones.arsCents,500);
 s.comisiones_generacion.n={...s.comisiones_generacion.m};a.equal(run().summary.comisiones,undefined);
 delete s.comisiones_generacion.n;s.gastos.g.monto=6;a.equal(run().summary.comisiones,undefined);
 delete s.ctaemp.e;a.ok(run().blocks.includes('commission-evidence'));
});
test('Falta de cobertura y actor no autorizado',()=>{
 const {input,run}=seed();delete input.snapshot.originals['sisventas/pagos'];a.equal(run().summary,null);
 input.actor.role='administrativo';a.throws(run,{code:'SV_CLIENT_DELETE_REVIEW',reason:'authority'});
});
test('Una copia interna sin pago original no acredita cobro ni saldo cero',()=>{
 const {s,run}=seed();delete s.pagos.p;s.ventas.v.totalPagado=20.01;
 const v=run();a.equal(v.amountsVerified,false);a.ok(v.blocks.includes('embedded-payments'));a.ok(v.blocks.includes('paid-mismatch'));
});
function usdFixture({amount=12.5,rate=1645,balance=30000,full=false}={}){
 const f=seed(),{s}=f;
 const fields={'cob-monto':{value:amount,dataset:full?{saldoTotal:'true',objetivoArs:String(balance)}:{}},'cob-tipo-cambio':{value:rate}};
 const ctx={_cobMonedaActual:'USD',document:{getElementById:id=>fields[id]},getMontoRaw:el=>el.value,_cobranzaSaldoPendiente:()=>balance};
 require('./helpers/app-functions.cjs').load(ctx,['_cobranzaEstadoMonto']);
 const r=ctx._cobranzaEstadoMonto();
 Object.assign(s.pagos.p,{moneda:r.moneda,monto:r.montoARS,montoUSD:r.montoOriginal,montoOriginal:r.montoOriginal,
  tipoCambio:r.tipoCambio,saldoAnterior:balance,saldoTotalSolicitado:r.saldoTotal,ajusteRedondeoARS:r.ajusteRedondeoARS});
 s.cobros_grupos.group.monto=s.ventas.v.totalPagado=r.montoARS;
 s.ventas.v.total=balance;s.ventas.v.pagos=[{...s.pagos.p}];
 return f;
}
test('USD del controlador real: monto convertido una sola vez, sin sumar copia ni grupo',()=>{
 const {s,run}=usdFixture();
 a.equal(s.pagos.p.monto,20562.5);
 a.deepEqual(run().summary.pagos,{count:1,arsCents:2056250});
 delete s.pagos.p.montoUSD;a.equal(run().amountsVerified,true);
 delete s.pagos.p.moneda;a.equal(run().summary.pagos.arsCents,null);
});
test('Ajuste de saldo total comprobado con el monto original y cotización histórica',()=>{
 const {s,run}=usdFixture({amount:0.61,balance:1000,full:true});
 a.equal(s.pagos.p.ajusteRedondeoARS,-3.45);a.equal(run().summary.pagos.arsCents,100000);
 s.pagos.p.saldoTotalSolicitado=false;a.equal(run().summary.pagos.arsCents,null);
});
test('USD ambiguo, contradictorio, sin tipo de cambio o evidencia incompleta no aporta pesos',()=>{
 for(const delta of [{monto:12.5},{tipoCambio:undefined},{tipoCambio:0},{montoOriginal:1},{montoUSD:undefined,montoOriginal:undefined},{moneda:'ARS'},{moneda:'EUR'},{ajusteRedondeoARS:5}]){
  const {s,run}=usdFixture();Object.assign(s.pagos.p,delta);
  const result=run();a.equal(result.summary.pagos.arsCents,null);a.equal(result.amountsVerified,false);
 }
});
test('Grupo USD con dos imputaciones históricas distintas cuenta una sola cabecera',()=>{
 const {s,run}=usdFixture();
 s.pagos.q={ventaKey:'v',grupoPago:'group',moneda:'USD',montoUSD:2,tipoCambio:1500,monto:3000};
 s.cobros_grupos.group={pagoKeys:{p:true,q:true},cantidadImputaciones:2,monto:23562.5};
 s.ventas.v.totalPagado=23562.5;
 const v=run();a.equal(v.groups,1);a.equal(v.amountsVerified,true);a.equal(v.summary.pagos.arsCents,2356250);
 s.pagos.q.montoOriginal=14.5;a.equal(run().summary.pagos.arsCents,null);
});
