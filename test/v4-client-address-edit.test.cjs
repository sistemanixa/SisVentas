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
 return {records,calls,save:()=>box.fbGuardarCliente({...original,dir:'NUEVA',direccion:'NUEVA'},{baseEdicion:original})};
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
