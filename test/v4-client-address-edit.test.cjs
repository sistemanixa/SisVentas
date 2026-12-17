'use strict';
const {test}=require('node:test');
const a=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {webcrypto}=require('node:crypto');
const {readActiveApp}=require('./helpers/active-app');
const Labor=require('../js/core/labor-writes'),Guard=require('../js/core/guarded-writes'),Edit=require('../js/core/v4/client-address-edit');
const source=process.env.SV_V4_APP?fs.readFileSync(process.env.SV_V4_APP,'utf8'):readActiveApp().source;
const key='sisventas/clientes/c', index='sisventas/clientes_unificados_indice/c', group='sisventas/clientes_unificados/g', ot='sisventas/ordenes_trabajo/o';
function fixture(){
 const original={fbKey:'c',id:'C',dir:'ANTERIOR',direccion:'ANTERIOR',nombre:'Cliente'};
 const connection={clienteKey:'g',sedeKey:'office'};
 const order={fbKey:'o',clienteFbKey:'c',dir:'ANTERIOR',estado:'abierta',materiales:[{instalada:2}]};
 const records={[key]:{id:'C',dir:'ANTERIOR',direccion:'ANTERIOR',nombre:'Cliente'},[index]:connection,[group]:{sedes:{office:{legacyFbKey:'c',direccion:'ANTERIOR',categoria:'Oficina'}}},[ot]:{...order}};
 delete records[ot].fbKey;
 const calls=[],user={uid:'u'},abort=()=>a.fail('No SDK write or second projection');
 const host={currentUserUid:'u',currentRole:'admin',fbAuth:{currentUser:user},fbDB:{},crypto:webcrypto,PERMISOS_ROLES:{admin:{indiceRevision:2}},tienePermiso:()=>true,
  SVClientAccountHost:{coordinated:()=>true},SVV4ClientAddressEdit:Edit,SVGuardedWrites:Guard,fbRef:(_,p)=>p,
  async fetch(url,options){
   a.equal(url,'https://fixture.invalid/laboral/escritura');
   const body=JSON.parse(options.body);calls.push(body);
   for(const p of [key,index,group,ot])a.equal(body.expectedHashes[p],await host.SVLaborWrites.hash(records[p]));
   return Response.json({ok:true,committed:true});
  }};
 host.SVLaborWrites=Labor.create(host);
 host.SVLaborWrites.install({endpoint:'https://fixture.invalid/laboral/escritura',headers:async()=>({}),
 sdk:{ref:(_,p)=>p,get:async p=>({val:()=>structuredClone(records[p])}),set:abort,update:abort,remove:abort,push:abort,runTransaction:abort}});
 const box={window:host,FB_PATHS:{clientes:'sisventas/clientes'},clientesData:[original],
  clientesUnificadosIndice:{c:connection},otData:[order,{...order,fbKey:'archive',eliminado:true}],
  _clienteContextoPersistencia:()=>()=>true,_clienteCategoriaSede:()=> 'Oficina',currentUser:'Fixture',
  sincronizarDireccionClienteEnOTs:abort,sincronizarClienteEnEstructura:abort};
 vm.createContext(box);
 vm.runInContext(source.slice(source.indexOf('function fbGuardarCliente('),source.indexOf('function normalizarProductosFirebase(')),box);
 return {box,host,records,calls,save:()=>box.fbGuardarCliente({...original,dir:'NUEVA',direccion:'NUEVA'},{baseEdicion:original})};
}
test('controller runs one guarded multipath edit scoped to exact domicile and open OT',async()=>{
 const f=fixture(),result=await f.save();
 a.equal(result.cantidadOT,1);a.equal(result.cliente.dir,'NUEVA');a.equal(f.calls.length,1);
 const patch=f.calls[0].value;
 a.equal(patch[key+'/dir'],'NUEVA');a.equal(patch[group+'/sedes/office/direccion'],'NUEVA');a.equal(patch[ot+'/dir'],'NUEVA');
 a.ok(!Object.keys(patch).some(p=>p.includes('/materiales')||p.includes('/archive/')));
});
test('concurrent client edit, changed OT address or remapped domicile blocks all writes',async()=>{
 for(const change of [r=>{r[key].nombre='Nuevo';},r=>{r[ot].dir='Instalación expresa';},r=>{r[index]={clienteKey:'g',sedeKey:'other'};}]){
  const f=fixture();change(f.records);
  await a.rejects(f.save(),{code:'SV_V4_CLIENT_ADDRESS_CONFLICT'});a.equal(f.calls.length,0);
 }
});
test('Un cambio de domicilio conserva teléfono, correo y categoría propios de la sede',async()=>{
 const f=fixture();
 Object.assign(f.records[group].sedes.office,{telefono:'123',email:'sede@example.invalid',categoria:'Otro'});
 f.records[ot].domicilio='ANTERIOR';
 await f.save();
 const patch=f.calls[0].value;
 for(const name of ['telefono','email','categoria'])a.equal(patch[group+'/sedes/office/'+name],undefined);
 a.equal(patch[ot+'/domicilio'],'NUEVA');
});

test('El formulario nunca pasa a escritura secuencial al faltar el proveedor',async()=>{
 for(const port of ['SVV4ClientAddressEdit','SVGuardedWrites','SVLaborWrites']){
  const f=fixture();delete f.host[port];
  let writes=0;f.box.svEsperarRespuestaGuardado=async value=>value;f.host.fbUpdate=()=>{writes++;};
  await a.rejects(f.save(),{code:'SV_V4_CLIENT_ADDRESS_CONFLICT'});
  a.equal(writes,0);a.equal(f.calls.length,0);
 }
});
test('Carga explícita del módulo cliente, sesión y permisos actuales',async()=>{
 const path='js/core/v4/client-address-edit.js?v=4.0.0';
 for(const doc of [readActiveApp().index,fs.readFileSync(require.resolve('../sw.js'),'utf8')])a.equal(doc.split(path).length,2);
 for(const allowed of [false,true]){
  const f=fixture(),root=f.host,app={options:{databaseURL:'https://fixture.invalid'}};
  Object.assign(root,{document:new EventTarget(),fbApp:app,isAuthenticated:true,svCapturarContextoOperacion:()=>()=>true,
   SISVENTAS_PERMISOS_ACCION:{'clientes.editar':{modulo:'clientes'}},tienePermiso:k=>allowed&&k==='clientes.editar',
   SVV4Session:require('../js/core/v4/session'),SVOperationRegistryV4:require('../js/core/v4/operation-registry')});
  root.fbDB.app=root.fbAuth.app=app;
  delete root.SVV4ClientAddressEdit;
  vm.runInNewContext(fs.readFileSync(require.resolve('../js/core/v4/client-address-edit'),'utf8'),{globalThis:root,structuredClone});
  if(allowed){await f.save();a.equal(f.calls[0].value[key+'/dir'],'NUEVA');}
  else await a.rejects(f.save(),{code:'SV_V4_CLIENT_ADDRESS_CONFLICT'});
  a.equal(f.calls.length,Number(allowed));
 }
});

test('Arranque en frío usa una sola preparación en LaborWrites y exige modo coordinado',async()=>{
 for(const result of [true,false,'paused']){
  const f=fixture();let ready=false,checks=0;
  f.host.SVClientAccountHost={start:a.fail,coordinated:()=>ready,async prepareWrite(){
   checks++;
   if(result==='paused')throw Object.assign(Error('pause'),{code:'SV_CLIENT_ACCOUNTS_PAUSED'});
   ready=result;return result;
  }};
  if(result===true)await f.save();
  else await a.rejects(f.save(),{code:result==='paused'?'SV_CLIENT_ACCOUNTS_PAUSED':'SV_V4_CLIENT_ADDRESS_CONFLICT'});
  a.equal(checks,1);a.equal(f.calls.length,Number(result===true));
 }
});
test('El escritor de domicilio no cambia el estado ni devuelve una revisión vieja al formulario',async()=>{
 const f=fixture(),prior=f.box.clientesData[0];
 for(const client of [prior,f.records[key]])Object.assign(client,{activo:false,activoRevision:7});
 const result=await f.box.fbGuardarCliente({...prior,dir:'NUEVA',direccion:'NUEVA',activo:true,activoRevision:2},{baseEdicion:prior});
 a.equal(f.calls.length,1);
 for(const field of ['activo','activoRevision']){
  a.equal(Object.hasOwn(result.cliente,field),false);
  a.equal(JSON.stringify(f.calls[0]).includes('/'+field+'"'),false);
 }
});
