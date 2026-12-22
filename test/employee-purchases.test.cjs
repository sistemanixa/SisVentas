'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {createBackend}=require('./helpers/labor-ui-flow.cjs');
const code=fs.readFileSync(require.resolve('../js/modules/employee-purchases.js'),'utf8');
test('Cuotas en haberes, pago extra y cierre sin doble descuento',async()=>{
 const f=createBackend(),c=f.page().context;
 vm.runInContext(code+'\nwindow.purchase=SVComprasPersonal;',c);
 c.svConfirm=async()=>true;
 const path='sisventas/ctaemp/e',plan={tipo:'compraCuotas',producto:'Equipo',precio:50000,inicial:30000,cuotas:3,inicio:'2027-02',monto:0};
 const write=async(k,v)=>{const r=await c.SVLaborWrites.atomic({paths:[path,'sisventas/empleados/e'],build:()=>({[path+'/plan'+k]:v})});assert.ok(r.committed)};
 await write('',plan);
 const run=m=>c._registrarHaberesAtomico([{e:{fbKey:'e',nombre:'Persona ficticia',cargoId:'c'},sueldo:1000,bonificacion:20,valorHora:100,diasMes:30}],m,m+'-01',m);
 for(const [m,net] of [['2027-01',1020],['2027-02',920],['2027-03',920],['2027-04',995],['2027-05',1020]]){
   if(m==='2027-03')await write('/extras/op',{valor:7500,fecha:'2027-02-28'});
   await run(m);
   const id=m.replace('-','_');
   assert.equal(f.get(path+'/haber_'+id+'/monto'),net);
   assert.equal(f.get('sisventas/haberes/e/'+id+'/total'),net);
   assert.equal(f.get('sisventas/gastos/haber_e_'+id+'/monto'),net);
   if(m==='2027-02')assert.equal((await run(m)).contador,0);
 }
 assert.equal(c.purchase.planes(f.get(path))[0].saldo,0);
});
test('Un sueldo insuficiente no agranda la cuota del siguiente mes',()=>{
 const c={};vm.runInNewContext(code+'\nthis.model=SVComprasPersonal;',c);
 const cuenta={p:{tipo:'compraCuotas',producto:'Equipo',precio:30000,inicial:30000,cuotas:2,inicio:'2027-01'}};
 const primero=c.model.calcular(cuenta,'2027-01',40);
 assert.equal(primero.total,40);
 cuenta.haber_2027_01={tipo:'sueldo',mes:'2027-01',comprasAplicadas:primero.detalle};
 assert.equal(c.model.calcular(cuenta,'2027-02',500).total,150);
});
