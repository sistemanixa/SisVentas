'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {webcrypto}=require('node:crypto'),{load}=require('./helpers/app-functions.cjs');
const Labor=require('../js/core/labor-writes'),Guard=require('../js/core/guarded-writes'),Edit=require('../js/core/v4/client-address-edit');
const client='sisventas/clientes/',index='sisventas/clientes_unificados_indice/',group='sisventas/clientes_unificados/',ot='sisventas/ordenes_trabajo/o';
function fixture(){
 const prior={id:'C',nombre:'Cliente',dir:'Uno',direccion:'Uno',activo:false,activoRevision:5,tel:'111'};
 const office={legacyFbKey:'c',legacyId:'C',direccion:'Uno',nombreOriginal:'Cliente',activo:false,telefono:'111'};
 const tree={esquema:1,principalLegacyFbKey:'c',legacyFbKeys:['c'],cantidadSedes:1,sedes:{sede_c:office}};
 const link={clienteKey:'g',sedeKey:'sede_c'},order={clienteFbKey:'c',dir:'Uno',estado:'abierta',materiales:[{qty:3}]};
 const store={[client+'c']:prior,[index+'c']:link,[group+'g']:tree,[ot]:order};
 const state={allowed:true,ready:true,requests:[],keys:0,reads:[],beforeSend(){},beforeRead(){}};
 const baseline=structuredClone({...prior,fbKey:'c'}),attempt={};
 const abort=()=>a.fail('No corresponde escritura SDK');
 const root={currentUserUid:'u',currentUser:'Prueba',currentRole:'admin',fbAuth:{currentUser:{uid:'u'}},fbDB:{},crypto:webcrypto,
  SVClientAccountHost:{coordinated:()=>state.ready},SVV4ClientAddressEdit:Edit,SVGuardedWrites:Guard,
  tienePermiso:k=>state.allowed&&k==='clientes.editar',permisoModulo:k=>state.allowed&&k==='clientes',
  PERMISOS_ROLES:{admin:{indiceRevision:1}},FB_PATHS:{clientes:'sisventas/clientes'},fbRef:(_,p)=>p,
  fbPush:p=>{a.equal(p,'sisventas/clientes');return {key:'n'+(++state.keys)};},fbUpdate:abort,fbRunTransaction:abort,
  clientesUnificadosIndice:{c:structuredClone(link)},clientesUnificadosData:{g:structuredClone(tree)},otData:[{...order,fbKey:'o'}],
  async fetch(url,opts){
   a.equal(url,'https://fixture.invalid/laboral/escritura');
   const cmd=JSON.parse(opts.body);state.requests.push(cmd);a.equal(cmd.kind,'atomic');
   state.beforeSend();
   for(const [p,h]of Object.entries(cmd.expectedHashes)){
    if(h!==await root.SVLaborWrites.hash(store[p]??null))return Response.json({code:'SV_CAS_CONFLICT'},{status:409});
   }
   if(state.unknown)throw Error('sin acuse');
   const draft=structuredClone(store);
   for(const [p,v]of Object.entries(cmd.value)){
    const base=Object.keys(cmd.expectedHashes).find(k=>p===k||p.startsWith(k+'/'));a.ok(base);
    if(base===p){draft[p]=v;continue;}
    const parts=p.slice(base.length+1).split('/'),last=parts.pop();
    let row=draft[base]??={};
    for(const field of parts)row=row[field]??={};
    row[last]=v;
   }
   Object.assign(store,draft);if(state.lost)throw Error('sin acuse');
   return Response.json({ok:true,committed:true});
  }};
 root.SVLaborWrites=Labor.create(root);
 root.SVLaborWrites.install({endpoint:'https://fixture.invalid/laboral/escritura',headers:async()=>({}),
  sdk:{ref:(_,p)=>p,get:async p=>{state.beforeRead();state.reads.push(p);return {val:()=>structuredClone(store[p]??null)};},
   set:abort,update:abort,remove:abort,push:function(p){a.equal(arguments.length,1);a.equal(p,'sisventas/clientes');return {key:'n'+(++state.keys)};},runTransaction:abort}});
 const app=load(root,['_clienteContextoPersistencia','_clienteFirmaAlta','_clienteClaveEstructura','_clienteCategoriaSede','fbGuardarCliente']);
 const add=(extra={})=>app.fbGuardarCliente({id:'N',nombre:'Nuevo',dir:'Dos',activo:true,...extra},{intento:attempt});
 const edit=(extra={})=>app.fbGuardarCliente({...baseline,tel:'222',activo:true,activoRevision:99,...extra},{baseEdicion:baseline});
 return {app,state,store,add,edit,attempt,baseline};
}
for(const mode of ['alta','sede','editar','domicilio'])test('Clientes · '+mode+' y recuperación sin segundo envío',async()=>{
 const {app,state,store,add,edit}=fixture(),original=structuredClone(store);
 const go=()=>mode==='alta'?add():mode==='sede'?add({_clienteEstructuraDestinoKey:'g'}):mode==='editar'?edit():edit({dir:'Dos',direccion:'Dos'});
 if(mode==='domicilio')app.otData[0].direccionPersonalizada=store[ot].direccionPersonalizada=original[ot].direccionPersonalizada=true;
 state.lost=true;
 await a.rejects(go());
 const saved=structuredClone(store);
 const result=await go();
 a.deepEqual(saved,store);a.equal(state.requests.length,1);
 const id=result.cliente.fbKey,binding=store[index+id],tree=store[group+binding.clienteKey],office=tree.sedes[binding.sedeKey];
 a.equal(office.legacyFbKey,id);
 a.equal(Object.keys(state.requests[0].expectedHashes).length,3);
 if(mode==='alta'||mode==='sede'){
  a.equal(state.keys,1);a.equal(id,'n1');a.equal(office.activo,true);
  a.equal(tree.cantidadSedes,mode==='sede'?2:1);
  a.equal(binding.clienteKey,mode==='sede'?'g':app._clienteClaveEstructura([id]));
  if(mode==='sede')a.deepEqual(tree.sedes.sede_c,original[group+'g'].sedes.sede_c);
 }else{
  a.equal(office.telefono,'222');a.equal(office.activo,false);
  a.equal(store[client+'c'].activo,false);a.equal(store[client+'c'].activoRevision,5);
  a.equal(Object.hasOwn(result.cliente,'activo'),false);
  a.equal(store[ot].dir,'Uno');
  if(mode==='domicilio')a.equal(store[client+'c'].dir,'Dos');
  a.deepEqual(store[ot].materiales,original[ot].materiales);
 }
});
for(const mode of ['alta','edicion'])test('Clientes · doble confirmación '+mode,async()=>{
 const {state,add,edit}=fixture(),go=mode==='alta'?add:edit;
 const [a1,a2]=await Promise.all([go(),go()]);a.deepEqual(a1,a2);a.equal(state.requests.length,1);
});
for(const change of ['usuario','permiso','revision','coordinador','modo','proveedor','escritor','mapa','sede'])test('Clientes · bloqueo '+change,async()=>{
 const {app,state,edit,store}=fixture();
 if(change==='proveedor')delete app.SVV4ClientAddressEdit;
 if(change==='escritor')delete app.SVLaborWrites;
 if(change==='coordinador')delete app.SVClientAccountHost;
 if(change==='modo')state.ready=false;
 if(change==='mapa')store[index+'c'].sedeKey='otra';
 if(change==='sede')store[group+'g'].sedes.sede_c.telefono='otro';
 state.beforeRead=()=>{
  if(change==='usuario')app.fbAuth.currentUser={uid:'u'};
  if(change==='permiso')state.allowed=false;
  if(change==='revision')app.PERMISOS_ROLES.admin.indiceRevision++;
 };
 const before=structuredClone(store);await a.rejects(edit());a.equal(state.requests.length,0);a.deepEqual(store,before);
});
test('Clientes · concurrencia durante alta sede conserva el grupo ajeno',async()=>{
 const {state,store,add}=fixture();
 state.beforeSend=()=>{store[group+'g'].nombre='Concurrente';};
 await a.rejects(add({_clienteEstructuraDestinoKey:'g'}));
 a.equal(state.requests.length,1);a.equal(store[group+'g'].nombre,'Concurrente');
 a.equal(store[client+'n1'],undefined);a.equal(store[index+'n1'],undefined);
});
test('Clientes · incertidumbre no autoriza reenviar ni cambiar el destino',async()=>{
 const {state,add}=fixture();state.unknown=true;
 await a.rejects(add());await a.rejects(add());await a.rejects(add({_clienteEstructuraDestinoKey:'g'}));
 a.equal(state.requests.length,1);a.equal(state.keys,1);
});
for(const mode of ['alta','sede','edicion','domicilio'])test('Clientes · gateway y proyecciones coordinadas '+mode,async()=>{
 const {app,store,add,edit}=fixture();
 const {createCoordinatedBackend}=require('./helpers/coordinated-backend.cjs');
 const backend=await createCoordinatedBackend({ordenes_trabajo:{o:store[ot]},clientes:{c:store[client+'c']},clientes_unificados:{g:store[group+'g']},clientes_unificados_indice:{c:store[index+'c']}});
 const actor=await backend.gateway.authorize({method:'POST',url:'/laboral/escritura',headers:{authorization:'Bearer fixture-token'}});
 app.fetch=async(url,opts)=>{
  a.equal(url,'https://fixture.invalid/laboral/escritura');
  return Response.json(await backend.gateway.write(actor,JSON.parse(opts.body)));
 };
 if(mode==='domicilio'){
  const before=structuredClone(backend.state);
  app.SVOTFieldsModel=require('../js/core/ot-fields-model');
  app.SVOTFields=require('../js/modules/ot-fields-direct').create(app,app.SVOTFieldsModel);
  app.permisoModulo=()=>true;app.tienePermiso=()=>true;
  await a.rejects(edit({dir:'Dos',direccion:'Dos'}),{code:'SV_V4_CLIENT_OT_AUDIT_REQUIRED'});
  a.equal(backend.commits.length+backend.direct.length,0);a.deepEqual(backend.state,before);
  return;
 }
 const result=mode==='alta'?await add():mode==='sede'?await add({_clienteEstructuraDestinoKey:'g'}):await edit();
 const id=result.cliente.fbKey,link=backend.get(index+id);

 a.equal(backend.commits.length,1);a.equal(backend.direct.length,0);
 a.equal(backend.get(client+id).nombre,result.cliente.nombre);
 a.equal(backend.get(group+link.clienteKey).sedes[link.sedeKey].legacyFbKey,id);
});
test('Clientes · acuse perdido con mapa actualizado y nuevo número de formulario',async()=>{
 const {app,state,store,add}=fixture();
 state.lost=true;
 await a.rejects(add());
 const map=store[index+'n1'];
 app.clientesUnificadosIndice.n1=structuredClone(map);
 app.clientesUnificadosData[map.clienteKey]=structuredClone(store[group+map.clienteKey]);
 const result=await add({id:'otro'});
 a.equal(result.cliente.id,'N');a.equal(result.cliente.fbKey,'n1');
 a.equal(state.requests.length,1);a.equal(state.keys,1);
});
test('Clientes · otra edición después de perder acuse no se pisa ni se da por confirmada',async()=>{
 const {state,store,edit}=fixture();
 state.lost=true;await a.rejects(edit());
 store[client+'c'].tel='999';
 await a.rejects(edit());a.equal(state.requests.length,1);a.equal(store[client+'c'].tel,'999');
});
test('Clientes · no hay envío si la ficha ya coincide',async()=>{
 const {state,edit}=fixture();
 await edit({tel:'111'});a.equal(state.requests.length,0);
});
test('Clientes · permiso revocado al recibir el acuse no permite reutilizar el intento',async()=>{
 const {state,add}=fixture();
 state.beforeSend=()=>{state.allowed=false;};
 await a.rejects(add());await a.rejects(add());a.equal(state.requests.length,1);
});
test('Clientes · una ficha histórica sin vínculo se estructura sin reactivar ni cambiar revisión',async()=>{
 const {app,store,edit,state}=fixture();
 delete app.clientesUnificadosIndice.c;delete store[index+'c'];delete store[group+'g'];delete app.clientesUnificadosData.g;
 await edit();
 const link=store[index+'c'],office=store[group+link.clienteKey].sedes[link.sedeKey];
 a.equal(office.legacyFbKey,'c');a.equal(Object.hasOwn(office,'activo'),false);
 a.equal(store[client+'c'].activo,false);a.equal(store[client+'c'].activoRevision,5);a.equal(state.requests.length,1);
});
test('Clientes · el formulario conserva el intento tras perder el acuse y cierra una sola vez',async()=>{
 const {app,state}=fixture(),modal={_svFormToken:{},classList:{contains:()=>true},querySelector:()=>null,querySelectorAll:()=>[]};
 const notices=[],events=[],page={id:'page-clientes'};
 let closes=0;
 Object.assign(app,{_modalTipo:'cliente',FORMS_CFG:{cliente:{fields:[]}},clientesData:[],clienteActualId:'',
  location:{hash:'#/clientes'},notify:m=>notices.push(m),registrarActividad:(...args)=>events.push(args),
  cerrarModalNuevoGenerico:()=>{closes++;},document:{getElementById:id=>id==='modal-nuevo'?modal:null,querySelector:()=>page}});
 load(app,['guardarClienteDesdeModal']);
 const run=()=>app.guardarClienteDesdeModal({id:'demo',nombre:'Alta',activo:true,dir:'Nueva'});
 state.lost=true;
 const pending=run();a.equal(run(),pending);a.equal(await pending,false);
 a.equal(events.length+closes,0);a.equal(app.clientesData.length,0);
 a.equal(await run(),true,notices.join(' '));a.equal(events.length,1);a.equal(closes,1);
 a.equal(state.requests.length,1);a.equal(state.keys,1);a.equal(app.clientesData.length,1);
});
