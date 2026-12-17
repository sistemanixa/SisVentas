'use strict';
const a=require('node:assert/strict');
const {createCoordinatedBackend}=require('./coordinated-backend.cjs');
const {open}=require('./client-address-exclusive-trial.cjs');
const List=require('../../cotizador/record-list-model'),Fields=require('../../cotizador/ot-fields-model');
const {digest}=require('../../cotizador/labor-guard');
const input={clientKey:'c',address:'Nueva'};
async function fixture(){
 const row={id:'C',nombre:'Nombre ficticio',dir:'Uno',direccion:'Uno',tel:'111',activo:true,activoRevision:3};
 const index={clienteKey:'g',sedeKey:'sede_c'};
 const group={esquema:1,principalLegacyFbKey:'c',nombre:row.nombre,legacyFbKeys:['c'],cantidadSedes:1,sedes:{sede_c:{legacyFbKey:'c',legacyId:'C',direccion:'Uno',nombreOriginal:row.nombre,telefono:'111',activo:true}}};
 const ot={id:'O',clienteFbKey:'c',dir:'Uno',estado:'pendiente',materiales:[{qty:3}],_svListRevision:7,_svListOperation:'prev',notas:'preservar',fotos:['ficticio'],tsUltimaEdicion:123,usuarioUltimaEdicion:'prev'};
 const orders={o:ot,other:{...ot,id:'O2',estado:'programada'},closed:{...ot,id:'O3',estado:'completada'},custom:{...ot,id:'O4',direccionPersonalizada:true},foreign:{...ot,id:'O5',clienteFbKey:'x'}};
 const {state:image}=await createCoordinatedBackend({clientes:{c:row,x:{id:'X',nombre:'Otro'}},clientes_unificados:{g:group},clientes_unificados_indice:{c:index},ordenes_trabajo:orders});
 image.sv_permisos={admin:{indiceVersion:2,indiceRevision:1,indiceModulos:{clientes:true,ordentrabajo:true},acciones:{clientes:{editar:true},ot:{editar:true,editarDatosAdministrativos:true}}}};
 image.sv_record_list_config={schema:1,ready:true};
 (image.sisventas.listados_resumen??={}).ordenes_trabajo={_svCoverage:{schema:1,ready:true,baselineCount:Object.keys(orders).length,sourceHash:digest(orders)},...Object.fromEntries(Object.entries(orders).map(([k,v])=>[k,List.summary('ordenes_trabajo',v)]))};
 const store={kind:'v4-fictional',image,reviews:new Map()};
 const session={uid:'u',authUid:'u',sessionId:'sess',accessVersion:1};
 const start=checkpoint=>open({kind:'v4-fictional',store,session:()=>session,checkpoint});
 return {store,session,start,image,orders};
}
async function caller(checkpoint){
 const f=await fixture(),raw=f.image.sisventas,base={...raw.clientes.c,fbKey:'c'};
 const host={currentRole:'admin',currentUserUid:'u',fbAuth:{currentUser:{uid:'u'}},fbDB:{},
  PERMISOS_ROLES:structuredClone(f.image.sv_permisos),tienePermiso:key=>['clientes.editar','ot.editar','ot.editarDatosAdministrativos'].includes(key),
  permisoModulo:key=>key==='ordentrabajo',SVClientAccountHost:{coordinated:()=>true},
  SVV4ClientAddressEdit:require('../../js/core/v4/client-address-edit'),SVGuardedWrites:require('../../js/core/guarded-writes'),
  SVLaborWrites:{atomic:a.fail},SVClientAddressCoordinator:f.start(checkpoint)};
 host.SVOTFields=require('../../js/modules/ot-fields-direct').create(host,Fields);
 const box={window:host,currentUser:'Demo',_clienteContextoPersistencia:()=>()=>true,_clienteCategoriaSede:()=>'',
  clientesUnificadosIndice:raw.clientes_unificados_indice,clientesUnificadosData:structuredClone(raw.clientes_unificados),
  otData:Object.entries(raw.ordenes_trabajo).map(([fbKey,row])=>({...row,fbKey}))};
 const src=require('./active-app').readActiveApp().source;
 require('node:vm').runInNewContext(src.slice(src.indexOf('function fbGuardarCliente('),src.indexOf('function normalizarProductosFirebase(')),box);
 return {...f,host,box,save:(extra={})=>box.fbGuardarCliente({...base,dir:'Nueva',direccion:'Nueva',...extra},{baseEdicion:base})};
}
module.exports={fixture,input,caller};
