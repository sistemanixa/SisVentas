'use strict';
// Sin red. Únicamente entrega solicitudes sintéticas a un observador local.
const a=require('node:assert/strict'),{webcrypto}=require('node:crypto');
const {load}=require('./app-functions.cjs');
const {createCoordinatedBackend}=require('./coordinated-backend.cjs');
const {createLaborRtdbStore}=require('../../cotizador/labor-rtdb-store');
const {create}=require('../../js/core/labor-writes');
const sha='5d8894cbfa2c5525aa9824da15e178924eb26b5e637491669b72d2f127289b95';
const scenarios=['alta','sede','edicion','domicilio','personalizada'];
async function exercise(mode,observe){
 a.ok(scenarios.includes(mode));
 const row={id:'C',nombre:'Nombre ficticio',dir:'Uno',direccion:'Uno',tel:'111',activo:true,activoRevision:3};
 const map={clienteKey:'g',sedeKey:'sede_c'};
 const group={esquema:1,principalLegacyFbKey:'c',nombre:row.nombre,legacyFbKeys:['c'],cantidadSedes:1,
  sedes:{sede_c:{legacyFbKey:'c',legacyId:'C',direccion:'Uno',nombreOriginal:row.nombre,telefono:'111',activo:true}}};
 const order={clienteFbKey:'c',dir:'Uno',direccionPersonalizada:mode==='personalizada',estado:'pendiente',materiales:[{qty:3}]};
 const b=await createCoordinatedBackend({clientes:{c:row},clientes_unificados_indice:{c:map},clientes_unificados:{g:group},
  ordenes_trabajo:{o:order}});
 const cfg=b.state.sv_client_accounts_config;
 const proof={schema:1,generation:cfg.generation,writerMode:'coordinated-v1',scopeBootstrapVersion:1};
 Object.assign(cfg,proof);b.state.sv_commercial_pages_config.accountWriter=proof;
 b.state.sv_permisos={admin:{indiceVersion:2,indiceRevision:1,indiceModulos:{clientes:true,ordentrabajo:true},acciones:{clientes:{editar:true}}}};
 const actor=await b.gateway.authorize({method:'POST',url:'/laboral/escritura',headers:{authorization:'Bearer fixture-token'}});
 const wire=[],commands=[];
 const store=createLaborRtdbStore({databaseURL:'https://fixture.invalid',accessToken:async()=>'ficticio',fetchImpl:async(url,options)=>{
  a.equal(url.origin,'https://fixture.invalid');
  const path=decodeURIComponent(url.pathname.slice(1,-5)),method=options.method;
  if(method==='GET'){a.ok(path);return Response.json(b.get(path));}
  const auth=JSON.parse(url.searchParams.get('auth_variable_override')),body=JSON.parse(options.body);
  a.ok(method==='PUT'&&path==='sv_labor_guard'||method==='PATCH'&&path==='');
  wire.push({method,path,body,auth});
  if(observe)await observe({mode,method,path,body,auth,before:structuredClone(b.state)});
  return new Response(null,{status:204});
 }});
 for(const name of ['acquire','commit']){
  const original=b.store[name];
  b.store[name]=async(...args)=>{await store[name](...args);await original(...args);};
 }
 const root={fbDB:{},fbAuth:{currentUser:{uid:'u'}},currentUser:'Ficticio',currentRole:'admin',currentUserUid:'u',
  PERMISOS_ROLES:b.state.sv_permisos,crypto:webcrypto,FB_PATHS:{clientes:'sisventas/clientes'},fbRef:(_,path)=>path,
  permisoModulo:m=>m==='clientes',tienePermiso:k=>k==='clientes.editar',otData:[{...order,fbKey:'o'}],
  SVClientAccountHost:{coordinated:()=>true},SVV4ClientAddressEdit:require('../../js/core/v4/client-address-edit'),
  SVGuardedWrites:require('../../js/core/guarded-writes'),clientesUnificadosIndice:{c:map},clientesUnificadosData:{g:group},
  async fetch(url,opts){
   a.equal(url,'https://fixture.invalid/laboral/escritura');
   const body=JSON.parse(opts.body);commands.push(body);
   return Response.json(await b.gateway.write(actor,body));
  }};
 const abort=()=>a.fail('Escritura directa inesperada');
 root.SVLaborWrites=create(root);
 root.SVLaborWrites.install({endpoint:'https://fixture.invalid/laboral/escritura',headers:async()=>({}),
  sdk:{ref:(_,p)=>p,get:async p=>({val:()=>b.get(p)}),set:abort,update:abort,remove:abort,runTransaction:abort,
   push(...args){a.deepEqual(args,['sisventas/clientes']);return {key:'n1'};}}});
 const app=load(root,['_clienteFirmaAlta','_clienteClaveEstructura','_clienteCategoriaSede','_clienteContextoPersistencia','fbGuardarCliente']);
 const prior={...row,fbKey:'c'},adding=mode==='alta'||mode==='sede';
 const data=adding?{id:'N',nombre:'Segundo ficticio',dir:'Dos',activo:true,...(mode==='sede'?{_clienteEstructuraDestinoKey:'g'}:{})}:
  {...prior,tel:'222',...(mode==='domicilio'||mode==='personalizada'?{dir:'Dos',direccion:'Dos'}:{})};
 if(mode==='domicilio'){
  const model=require('../../js/core/ot-fields-model'),before=structuredClone(b.state);
  const plans=[];
  root.SVOTFieldsModel={...model,wire(k,p){const changes=model.wire(k,p);plans.push(changes);return changes;}};
  root.SVOTFields=require('../../js/modules/ot-fields-direct').create(root,model);
  root.tienePermiso=k=>['clientes.editar','ot.editar','ot.editarDatosAdministrativos'].includes(k);
  root.permisoModulo=k=>['clientes','ordentrabajo'].includes(k);
  await a.rejects(app.fbGuardarCliente(data,{baseEdicion:prior}),{code:'SV_V4_CLIENT_OT_AUDIT_REQUIRED'});
  a.equal(commands.length+wire.length+b.commits.length+b.direct.length,0);
  a.deepEqual(b.state,before);a.equal(plans.length,1);
  return {mode,blocked:true,targets:[],plan:plans[0]};
 }
 await app.fbGuardarCliente(data,{baseEdicion:adding?null:prior,intento:{}});
 a.equal(commands.length,1);a.equal(b.commits.length,1);a.equal(b.direct.length,0);
 a.deepEqual(wire.map(w=>w.method),['PUT','PATCH']);
 const [lock,commit]=wire;
 a.equal(commit.auth.uid,'u');a.equal(commit.auth.token.mode,'commit');
 a.equal(commit.auth.token.svLaborService,true);a.equal(commit.auth.token.svLaborWriterSchema,2);
 a.equal(commit.auth.token.svClientAccountsWriterVersion,1);
 a.equal(commit.body.sv_labor_guard,null);
 const receipt=commit.body['sv_labor_receipts/'+lock.body.opId];
 for(const k of ['actorUid','digest','fence']){a.equal(receipt[k],lock.body[k]);a.equal(commit.auth.token[k],lock.body[k]);}
 const id=data.fbKey,link=b.get('sisventas/clientes_unificados_indice/'+id);
 a.equal(b.get('sisventas/clientes_unificados/'+link.clienteKey+'/sedes/'+link.sedeKey+'/legacyFbKey'),id);
 a.equal(b.get('sisventas/ordenes_trabajo/o/dir'),'Uno');
 if(mode==='personalizada')a.equal(b.get('sisventas/clientes/c/dir'),'Dos');
 a.equal(b.get('sisventas/clientes/c/activoRevision'),3);
 return {mode,source:Object.keys(commands[0].value),expected:Object.keys(commands[0].expectedHashes),targets:Object.keys(commit.body)};
}
module.exports={exercise,scenarios,sha};
