'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{createRequire}=require('node:module');
const file=require.resolve('./cash-confirmation.test.cjs'),code=fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n'),end=code.indexOf("\ntest('closing cash waits");
assert(end>0);
const box={require:createRequire(file),structuredClone};
vm.runInNewContext(code.slice(0,end)+'\nthis.make=fixture;this.listener=fn("svRetirarCajaVisible")+"\\n"+fn("fbCargarCaja");',box);
function open(role,state,options={}){
 const f=box.make({role,...options}),c=f.c;
 f.state.Other={apertura:50}; if(state)Object.assign(f.state,structuredClone(state));
 c.gastosData=[{fbKey:'g',pagos:{p:{monto:12.35,medio:'Efectivo'}}}];
 c.movsEmpData=[{gastoFbKey:'g',pagos:[{monto:12.35}]},{fbKey:'m',pagos:[{monto:2.15}]}];
 c.document.addEventListener=()=>{}; const paths=[];
 c._suscribirModuloUnaVez=(_,path,cb)=>{
  paths.push(path);
  cb({val:()=>structuredClone(path.split('/').slice(3).reduce((a,k)=>a?.[k],f.state)??null)});
 };
 c._renderCajaUI=(a,i,e)=>f.balance=Math.round(100*(a+i-e));
 c._renderMovimientosCaja=rows=>f.rows=structuredClone(rows);
 vm.runInContext(box.listener+'\n'+fs.readFileSync(require.resolve('../js/modules/treasury.js'),'utf8'),c);
 f.read=()=>{paths.length=0;c.fbCargarCaja();return structuredClone({paths,balance:f.balance,rows:f.rows,payments:c._tesoreriaPagos()});};
 return f;
}
for(const role of ['admin','vendedor'])test('Cierre y recarga mantienen pagos únicos y saldo '+role,async()=>{
 const f=open(role),before=f.read();
 assert.deepEqual(before.payments.map(p=>p.monto).sort((a,b)=>a-b),[2.15,12.35]);
 assert.equal(before.balance,role==='admin'?15025:10025);
 assert.equal(await f.c.cerrarCaja(),true);
 assert.deepEqual(f.read(),before);
 assert.deepEqual(open(role,f.state).read(),before);
 assert.equal(Object.values(f.state.cierres)[0].saldoCalculado,before.balance/100);
});
test('Una fila histórica sólo con egresos se descuenta en pantalla y en cierre',async()=>{
 const f=open('admin',{Anterior:{egresos:5.15}});
 const before=f.read();
 assert.equal(await f.c.cerrarCaja(),true);
 assert.equal(Object.values(f.state.cierres)[0].saldoCalculado,145.1);
 assert.equal(before.balance,14510);
 assert.deepEqual(f.read(),before);
});
test('Acuse perdido, ingreso posterior y recuperación sin segundo cierre',async()=>{
 const f=open('admin',null,{afterSet(){throw Error('ACK perdido');}});
 const before=f.read();
 assert.equal(await f.c.cerrarCaja(),false);
 const audit=structuredClone(f.state.cierres);
 assert.equal(Object.keys(audit).length,1);
 const next=open('admin',f.state);
 next.c.sessionStorage=f.c.sessionStorage;
 await next.c.registrarMovCaja();
 assert.equal(next.read().balance,16040);
 assert.equal(await next.c.cerrarCaja(),true);
 assert.equal(next.prompts.length,0);
 assert.deepEqual(structuredClone(next.state.cierres),audit);
 assert.deepEqual(next.read().payments,before.payments);
 assert.equal(next.transactions.length,1);
});
