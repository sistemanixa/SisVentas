'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{createRequire}=require('node:module');
const {fixture}=require('./helpers/v4-expense-lifecycle.fixture.cjs');
function cash(){
 const path=require.resolve('./v4-cash-two-operators-conflict.test.cjs');
 const src=fs.readFileSync(path,'utf8').replace(/\r\n/g,'\n'),end=src.indexOf("\ntest('V4-24 two genuine");
 a.ok(end>0);
 return vm.runInNewContext(src.slice(0,end)+'\nsetup()', {require:createRequire(path),structuredClone});
}
test('V4-24/25 adelanto, caja manual, devolución y cierre obsoleto con recuperación',async t=>{
 const {f,p,c,reload}=fixture(),day='2026-11-30',amount=30.15,ref='adv_cash';
 const before=structuredClone(f.state.sisventas);
 const advance={tipo:'adelanto',monto:amount,montoPagado:amount,estado:'pagado',fecha:day,periodoDescuento:'2026-12',medioPago:'Efectivo',empleadoNombre:'Persona ficticia',descripcion:'Adelanto pago contado',pagos:{initial:{monto:amount,fecha:day,medio:'Efectivo',ts:Date.now()}}};
 const {gastoKey:key}=await c._guardarMovimientoVinculadoAtomico('e',ref,advance,{nuevo:true,clase:'adelanto'});
 a.ok(key);a.equal(f.commits.length,1);
 async function views(){
  const page=reload(),ctx=page.context;
  const m=(await ctx.fbGet(ctx.fbRef(ctx.fbDB,'sisventas/ctaemp/e'))).val()?.[ref];
  const g=ctx.gastosData.find(g=>g.fbKey===key);
  if(m){a.equal(m.periodoDescuento,advance.periodoDescuento);a.equal(m.gastoFbKey,key);a.deepEqual(m.pagos,g.pagos);a.equal(m.montoPagado,g.montoPagado);}
  return {m,g};
 }
 const paid=await views();a.equal(paid.g.montoPagado,amount);
 const z=cash(),{a:left,b:right}=z;
 function fields(page,type,value,concept){
  page.fields['cm-tipo'].value=type;page.fields['cm-monto'].value=value;
  page.fields['cm-concepto'].value=concept;page.fields['cm-medio'].value='Efectivo';
 }
 fields(left,'Egreso',paid.g.montoPagado,key);
 a.equal(await left.c.registrarMovCaja(),true);
 const balance=async()=> (await left.c._cajaLeerSaldo(left.c._cajaCapturarOperacion())).amount;
 a.equal(await balance(),70.10);
 p.load(['eliminarMovEmp']);
 const image=structuredClone(f.state);
 await c.eliminarMovEmp(ref,'e');
 a.deepEqual(f.state,image);a.match(p.messages.at(-1),/vinculado a Gastos/);
 p.refresh();
 const g=c.gastosData.find(g=>g.fbKey===key);
 await c.SVBonusPayments.adjust(g,g.pagos.initial,'initial',{},'anulacion','Devolución de efectivo comprobada en ensayo');
 const reversed=await views();a.equal(reversed.m.montoPagado,0);a.equal(reversed.g.pagos.initial.anulado,true);
 a.equal(await balance(),70.10);
 fields(right,'Ingreso',reversed.m.pagos.initial.monto,key);
 let returned=false;
 z.setBefore(async({path})=>{
  if(!returned&&path.includes('/cierres/')){
   returned=true;a.equal(await right.c.registrarMovCaja(),true);
  }
 });
 left.c.svPrompt=async()=> '70,10';
 a.equal(await left.c.cerrarCaja(),false);a.equal(returned,true);
 a.equal(z.get().cierres,undefined);a.equal(await balance(),100.25);
 const run=left.c.fbRunTransaction;
 left.c.fbRunTransaction=async(...args)=>{const r=await run(...args);a.equal(r.committed,true);throw Error('Acuse perdido después de cerrar');};
 left.c.svPrompt=async()=> '100,25';
 a.equal(await left.c.cerrarCaja(),false);
 const closed=z.get();a.equal(z.writes.length,3);
 const next=cash().a;
 next.c.sessionStorage=left.c.sessionStorage;next.c.fbGet=left.c.fbGet;
 const unexpected=[];next.c.fbRunTransaction=()=>unexpected.push('tx');next.c.svPrompt=()=>unexpected.push('prompt');
 a.equal(await next.c.cerrarCaja(),true);a.deepEqual(unexpected,[]);
 a.deepEqual(z.get(),closed);a.equal(Object.keys(closed.cierres).length,1);
 const [id]=Object.keys(closed.cierres);
 a.equal(z.reads.at(-1).path,'sisventas/caja/'+day+'/cierres/'+id);
 a.equal(closed.cierres[id].saldoCalculado,100.25);a.equal(closed.cierres[id].diferencia,0);
 for(const [k,type] of [['A_movs','Egreso'],['B_movs','Ingreso']]){
  const rows=Object.values(closed[k]);a.equal(rows.length,1);
  a.deepEqual([rows[0].concepto,rows[0].monto,rows[0].tipo],[key,amount,type]);
 }
 await c._eliminarAdelantoGastoVinculado(f.get('sisventas/gastos/'+key),key);
 a.deepEqual(await views(),{m:undefined,g:undefined});
 const audit=Object.values(f.get('sisventas/auditoria_pagos')).filter(r=>r.accion==='eliminar_adelanto_vinculado');
 a.equal(audit.length,1);a.equal(audit[0].gastoAnterior.pagos.initial.anulado,true);
 a.equal(audit[0].movimientosAnteriores[0].mov.monto,amount);
 a.equal(audit[0].movimientosAnteriores[0].mov.periodoDescuento,advance.periodoDescuento);
 for(const k of ['ventas','pagos','inventario_operativo'])a.deepEqual(f.get('sisventas/'+k),before[k]);
 a.deepEqual(f.direct,[]);a.equal(f.commits.length,3);
 t.diagnostic('Dos asientos manuales ARS por la misma referencia. Rechazo del cierre anterior y recuperación de un solo cierre.');
});
test('advance period survives year boundary and malformed explicit periods never default',()=>{
 const c={};
 require('./helpers/app-functions.cjs').load(c,['_adelantoMesSiguiente','_adelantoPeriodoDescuento','_adelantoDescontableEnMes']);
 const row={fechaPago:'2026-12-17'};
 a.equal(c._adelantoDescontableEnMes(row,'2026-12'),false);
 a.equal(c._adelantoDescontableEnMes(row,'2027-01'),true);
 a.equal(c._adelantoDescontableEnMes({...row,periodoDescuento:'2027-13'},'2028-01'),false);
 a.equal(c._adelantoDescontableEnMes({...row,periodoDescuento:'2027-02'},'2027-01'),false);
});
