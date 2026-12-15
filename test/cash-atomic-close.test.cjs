'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{createRequire}=require('node:module');
function make(options={}){const file=require.resolve('./cash-confirmation.test.cjs'),code=fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n'),end=code.indexOf("\ntest('closing cash waits");assert(end>0);const box={require:createRequire(file),structuredClone};vm.runInNewContext(code.slice(0,end)+'\nthis.make=fixture;',box);return box.make(options);}
test('atomic cash closure changes only its own audit leaf, keeps all day balances and uses no blind set or root transaction',async()=>{
 const f=make();f.state.Other={apertura:50,ingresos:.5,egresos:.5};f.state.Other_movs={old:{tipo:'Ingreso',monto:.5,concepto:'Anterior'}};f.state.cierres={historical:{usuario:'Other',saldoCalculado:50,saldoReal:50,diferencia:0,ts:1}};
 const before=structuredClone(f.state);f.c.fbSet=()=>assert.fail('No blind set');assert.equal(await f.c.cerrarCaja(),true);
 assert.deepEqual(Array.from(f.transactions,t=>t.path),['sisventas/caja/2026-11-30']);
 const after=structuredClone(f.state),keys=Object.keys(after.cierres).filter(k=>k!=='historical');assert.equal(keys.length,1);const closing=after.cierres[keys[0]];assert.equal(closing.saldoCalculado,150.25);assert.equal(closing.saldoReal,100.25);assert.equal(closing.diferencia,-50);delete after.cierres[keys[0]];assert.deepEqual(after,before);
});
test('atomic personal closure checks only its scoped balance and preserves other users data',async()=>{
 const f=make({role:'vendedor'});f.state.Other={apertura:999,ingresos:50,egresos:1};const before=structuredClone(f.state.Other);
 assert.equal(await f.c.cerrarCaja(),true);const closing=Object.values(f.state.cierres)[0];assert.equal(closing.saldoCalculado,100.25);assert.equal(closing.usuarioKey,'Ficticio');assert.deepEqual(structuredClone(f.state.Other),before);
 assert.deepEqual(Array.from(f.reads),['sisventas/caja/2026-11-30/Ficticio','sisventas/caja/2026-11-30/Ficticio']);assert.deepEqual(Array.from(f.transactions,t=>t.path),['sisventas/caja/2026-11-30']);
});
test('a definite balance-conflict abort clears only the rejected intent and permits a fresh recount without changing money',async()=>{
 let once=true,f;f=make({transactionHook:()=>{if(once){once=false;f.state.Ficticio.ingresos=1.20;}}});
 assert.equal(await f.c.cerrarCaja(),false);assert.equal(f.writes.length,0);assert.equal(f.c.sessionStorage.length,0);assert.equal(f.c._cajaIntentos.cierre,undefined);assert.equal(f.state.Ficticio.ingresos,1.20);assert.match(f.messages.at(-1),/saldo cambió/);
 assert.equal(await f.c.cerrarCaja(),true);assert.equal(f.prompts.length,2);assert.equal(f.writes.length,1);assert.equal(Object.keys(f.state.cierres).length,1);assert.equal(Object.values(f.state.cierres)[0].saldoCalculado,101.25);assert.equal(f.state.Ficticio.ingresos,1.20);
});
test('retiring permission revision inside SDK transaction vetoes closure and preserves its uncertain reference',async()=>{
 let f;f=make({transactionHook:c=>{c.PERMISOS_ROLES.admin.indiceRevision++;}});const before=structuredClone(f.state);
 assert.equal(await f.c.cerrarCaja(),false);assert.equal(f.writes.length,0);assert.equal(f.c.sessionStorage.length,1);assert.deepEqual(structuredClone(f.state),before);
});
