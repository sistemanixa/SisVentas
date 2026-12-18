'use strict';
const a=require('node:assert/strict'),test=require('node:test'),fs=require('node:fs');
const {generate,hash}=require('../scripts/v4-coverage/client-address-demo/compose.cjs');
const {build}=require('./helpers/address-clock-lab-rules.cjs');
const enabled=process.env.SV_399_DEMO==='exclusive';
test('399 · rechaza una fuente no identificada',()=>a.throws(()=>build(Buffer.from('{}')),a.AssertionError));
test('399 · corte demo V2 conserva las ramas anteriores y el marcador de stock',{skip:!enabled},()=>{
 const input=fs.readFileSync(process.env.SV_399_BASE);
 const bytes=build(input);
 a.equal(hash(bytes),'2807eabdbbf03eca6941f1d3b7a4f75b3ca8b88b2480e78cd344db235ee29b37');
 a.equal(bytes.length,10468338);
 a.ok(bytes.equals(build(input)));
 const v1=JSON.parse(generate(input)),v2=JSON.parse(bytes);
 let calls=0;
 function check(x,y,p){
  if(p==='/rules/sv_client_address_trial')return;
  if(x&&typeof x==='object'){
   a.deepEqual(Object.keys(x),Object.keys(y));
   for(const k of Object.keys(x))check(x[k],y[k],p+'/'+k);
  }else if(x!==y){
   calls++;
   if(p==='/rules/sisventas/ordenes_trabajo/$a/_svListOperation/.validate'){
    a.ok(y.startsWith(x+'||('));
    for(const token of ["!data.parent().child('stockTransition').exists()","!newData.parent().child('stockTransition').exists()","child('group').val()==='direccion'","child('_svOTFieldsOperation').val()===newData.val()","child('at').val()===now"])a.ok(y.includes(token))
   }else{
    a.ok(p.endsWith('/.write'));a.equal(x.replace('auth.token.svAddressDemo===1','auth.token.svAddressDemo===2'),y);
   }
  }
 }
 check(v1,v2,'');a.equal(calls,18);
 const rule=v2.rules.sv_client_address_trial.$id['.write'];
 for(const term of ['acciones/ventas/crear','acciones/presupuestos/editar','acciones/clientes/editar','acciones/ot/editar','acciones/ot/editarDatosAdministrativos',"child('confirmedAt').val()===now","child('proofVersion').val()===2"])a.ok(rule.includes(term));
});
test('399 · la semilla de ensayo se distingue del control',{skip:!enabled},async()=>{
 const {frame,issue}=require('./helpers/client-address-wire-v2.cjs');
 for(const profile of ['control','demo']){
  const f=await frame({profile});
  const perm=f.before.sv_permisos.admin;
  if(profile==='demo'){
   a.deepEqual(Object.keys(perm.indiceModulos).sort(),['clientes','ordentrabajo','presupuesto','venta']);
   a.equal(Object.values(perm.acciones).flatMap(Object.keys).length,5);
  }else a.equal(perm.acciones.ventas,undefined);
  const request=issue(f,{...f.before,sv_labor_guard:f.events[0].body});
  a.equal(request.identity.token.svSaleFinancialWriterVersion,1);
  a.equal(request.identity.token.svClientHistoryWriterVersion,1);
  a.equal(Object.keys(request.body).length,62);
  a.equal(Object.keys(request.body).some(p=>p.includes('stockTransition')||p.includes('inventario_operativo')),false)
 }
});
