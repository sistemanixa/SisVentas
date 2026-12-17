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
   for(const p of [key,index,group])a.equal(body.expectedHashes[p],await host.SVLaborWrites.hash(records[p]));
   return Response.json({ok:true,committed:true});
  }};
 host.permisoModulo=()=>true;
 host.SVOTFieldsModel=require('../js/core/ot-fields-model');
 host.SVOTFields=require('../js/modules/ot-fields-direct').create(host,host.SVOTFieldsModel);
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
test('OT vinculada bloquea el lote y OT personalizada conserva su dirección',async()=>{
 const f=fixture();await a.rejects(f.save(),{code:'SV_V4_CLIENT_OT_AUDIT_REQUIRED'});a.equal(f.calls.length,0);
 f.box.otData[0].direccionPersonalizada=true;const result=await f.save();
 a.equal(result.cantidadOT,0);a.equal(result.cliente.dir,'NUEVA');a.equal(f.calls.length,1);
 const patch=f.calls[0].value;
 a.equal(patch[key+'/dir'],'NUEVA');a.equal(patch[group+'/sedes/office/direccion'],'NUEVA');a.equal(patch[ot+'/dir'],undefined);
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
 await a.rejects(f.save(),{code:'SV_V4_CLIENT_ADDRESS_CONFLICT'});a.equal(f.calls.length,0);
 f.box.otData=[];
 await f.save();
 const patch=f.calls[0].value;
 for(const name of ['telefono','email','categoria'])a.equal(patch[group+'/sedes/office/'+name],undefined);
 a.equal(patch[ot+'/domicilio'],undefined);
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
  f.box.otData=[];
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
  f.box.otData=[];
  if(result===true)await f.save();
  else await a.rejects(f.save(),{code:result==='paused'?'SV_CLIENT_ACCOUNTS_PAUSED':'SV_V4_CLIENT_ADDRESS_CONFLICT'});
  a.equal(checks,1);a.equal(f.calls.length,Number(result===true));
 }
});
test('El escritor de domicilio no cambia el estado ni devuelve una revisión vieja al formulario',async()=>{
 const f=fixture(),prior=f.box.clientesData[0];
 for(const client of [prior,f.records[key]])Object.assign(client,{activo:false,activoRevision:7});
 f.box.otData=[];
 const result=await f.box.fbGuardarCliente({...prior,dir:'NUEVA',direccion:'NUEVA',activo:true,activoRevision:2},{baseEdicion:prior});
 a.equal(f.calls.length,1);
 for(const field of ['activo','activoRevision']){
  a.equal(Object.hasOwn(result.cliente,field),false);
  a.equal(JSON.stringify(f.calls[0]).includes('/'+field+'"'),false);
 }
});
function removal(){
 const f=fixture(),{host,box,records,calls}=f;
 const notes=[],legacy=[];
 Object.assign(box,{esAdmin:()=>true,svCapturarContextoOperacion:()=>()=>true,notify:m=>notes.push(m),
  obtenerEstructuraClientePorLegacy:()=>records[group],svConfirm:async()=>true});
 host.fbUpdate=async(_,value)=>legacy.push(value);
 host.fetch=async(url,opts)=>{
  const body=JSON.parse(opts.body);calls.push(body);
  a.deepEqual(Object.keys(body.expectedHashes).sort(),[key,index,group].sort());
  f.race?.();
  for(const p of [key,index,group])if(body.expectedHashes[p]!==await host.SVLaborWrites.hash(records[p]))
   return Response.json({code:'SV_CAS_CONFLICT'},{status:409});
  for(const [p,v] of Object.entries(body.value)){
   const root=[key,group].find(k=>p.startsWith(k+'/')),parts=p.slice(root.length+1).split('/'),field=parts.pop();
   parts.reduce((o,k)=>o[k],records[root])[field]=v;
  }
  if(f.lost)throw Error('ACK');
  return Response.json({ok:true,committed:true});
 };
 vm.runInContext(source.slice(source.indexOf('async function eliminarCliente(el)'),source.indexOf('function eliminarClienteDesdeHistorial()')),box);
 return Object.assign(f,{notes,legacy,run:()=>box.eliminarCliente({dataset:{cid:'c'}})});
}
test('Baja de domicilio avanza la revisión en un solo comando y no toca OT',async()=>{
 for(const revision of [undefined,4]){
  const f=removal(),before=structuredClone(f.records[ot]);
  if(revision)for(const row of [f.records[key],f.box.clientesData[0]])row.activoRevision=revision;
  await f.run();a.equal(f.legacy.length,0);a.equal(f.calls.length,1);
  a.equal(f.records[key].activoRevision,(revision||0)+1);a.equal(f.records[key].activo,false);
  a.equal(f.records[group].sedes.office.activo,false);a.deepEqual(f.records[ot],before);
  a.match(f.notes.at(-1),/Domicilio dado de baja/);
 }
});
test('Cambio tras lectura de vínculo o baja y reactivación concurrente no permiten segundo envío',async()=>{
 for(const mutate of [r=>r[index].sedeKey='otra',r=>r[key].activoRevision=2,r=>r[group].sedes.office.legacyFbKey='otra']){
  const f=removal();f.race=()=>mutate(f.records);
  await f.run();a.equal(f.calls.length,1);a.equal(f.legacy.length,0);
  a.equal(f.records[key].activo,undefined);a.equal(f.records[group].sedes.office.activo,undefined);
  a.doesNotMatch(f.notes.at(-1),/Domicilio dado de baja/);
 }
});
test('Sin coordinación, permiso retirado o revisión inválida no hay escritura alternativa',async()=>{
 for(const change of [f=>delete f.host.SVLaborWrites,f=>f.host.SVClientAccountHost.coordinated=()=>false,
  f=>f.host.tienePermiso=()=>false,f=>f.box.clientesData[0].activoRevision=2]){
  const f=removal();f.box.svConfirm=async()=>{change(f);return true;};await f.run();
  a.equal(f.calls.length+f.legacy.length,0);
 }
});
test('Acuse perdido y reintento desde ficha anterior no duplican revisión',async()=>{
 const f=removal();f.lost=true;await f.run();await f.run();
 a.equal(f.calls.length,1);a.equal(f.records[key].activoRevision,1);
 a.ok(!f.notes.some(m=>m.includes('Domicilio dado de baja')));
});

test('Revisión corrupta o agotada no admite baja',async()=>{
 for(const revision of [-1,null,'4',Number.MAX_SAFE_INTEGER]){
  const f=removal();f.records[key].activoRevision=f.box.clientesData[0].activoRevision=revision;
  await f.run();a.equal(f.calls.length+f.legacy.length,0);
 }
});
test('La baja de la ficha no corrige silenciosamente un domicilio inactivo o ambiguo',async()=>{
 for(const value of [false,'false',0,null]){
  const f=removal();f.records[group].sedes.office.activo=value;
  const before=structuredClone(f.records);
  await f.run();a.equal(f.calls.length+f.legacy.length,0);a.deepEqual(f.records,before);
 }
});
async function inactiveOffice(){
 const f=removal();await f.run();
 const {box,host,records}=f;
 box.clientesData=[{...records[key],fbKey:'c'}];
 box.esAdminOAdministrativo=()=>['admin','administrativo'].includes(host.currentRole);
 box.svTransaccionConEstadoActual=async(path,transform)=>{
  const next=transform(structuredClone(records[path]));
  if(next)records[path]=next;
  return {committed:!!next};
 };
 vm.runInContext(require('./helpers/app-functions.cjs').functionSource('toggleActivoCliente'),box);
 f.toggle=()=>box.toggleActivoCliente('c');
 f.office=records[group].sedes.office;
 return f;
}
test('Baja y reactivación de domicilio confirman ambos estados y una sola revisión por acción',async()=>{
 const f=await inactiveOffice();
 a.equal(f.office.activo,false);
 await Promise.all([f.toggle(),f.toggle()]);
 a.equal(f.records[key].activo,true);a.equal(f.office.activo,true);
 a.equal(f.records[key].activoRevision,2);a.equal(f.calls.length,2);
 f.box.clientesData=[{...f.records[key],fbKey:'c'}];await f.toggle();
 a.equal(f.records[key].activo,false);a.equal(f.office.activo,false);a.equal(f.records[key].activoRevision,3);
});
test('Reactivar no sobreescribe cambio concurrente ni pasa a escritura individual',async()=>{
 for(const change of [r=>r[index].sedeKey='otra',r=>r[key].activoRevision+=2,r=>r[group].sedes.office.legacyFbKey='otra']){
  const f=await inactiveOffice();f.race=()=>change(f.records);await f.toggle();
  a.equal(f.calls.length,2);a.equal(f.records[key].activo,false);a.equal(f.office.activo,false);
  a.doesNotMatch(f.notes.at(-1),/Cliente activado/);
 }
});
test('Reactivar con autorización retirada o sin coordinación no tiene efectos',async()=>{
 for(const change of [f=>f.host.tienePermiso=()=>false,f=>f.host.currentRole='lector',f=>f.host.SVClientAccountHost.coordinated=()=>false,f=>delete f.host.SVLaborWrites]){
  const f=await inactiveOffice();f.box.svConfirm=async()=>{change(f);return true;};
  await f.toggle();a.equal(f.records[key].activo,false);a.equal(f.office.activo,false);a.equal(f.calls.length,1);
 }
});
test('Acuse perdido de reactivación no duplica revisión ni invierte el estado',async()=>{
 const f=await inactiveOffice();f.lost=true;await f.toggle();await f.toggle();
 a.equal(f.records[key].activo,true);a.equal(f.office.activo,true);a.equal(f.records[key].activoRevision,2);
 a.equal(f.calls.length,2);a.ok(!f.notes.includes('Cliente activado'));
});
test('Índice local vacío y vínculo remoto vigente no admiten reactivación individual',async()=>{
 const f=await inactiveOffice();f.box.clientesUnificadosIndice={};
 await f.toggle();a.equal(f.calls.length,1);a.equal(f.records[key].activo,false);a.equal(f.office.activo,false);
});
test('La reactivación conserva el permiso de edición y no solicita eliminación',async()=>{
 const f=await inactiveOffice();f.host.currentRole='administrativo';
 f.host.tienePermiso=id=>id==='clientes.editar';
 await f.toggle();a.equal(f.calls.length,2);a.equal(f.office.activo,true);a.equal(f.records[key].activo,true);
});
async function secondaryAction(change=()=>{}){
 const f=await inactiveOffice(),{box,host,records}=f;
 const principal={fbKey:'principal',id:'P',nombre:'Principal',activo:true},child=box.clientesData[0],tbody={};
 box.clientesData.unshift(principal);
 Object.assign(box,{clientesUnificadosData:{g:records[group]},_clientesGruposCache:[{raiz:principal,miembros:[principal,child]}],
  _clientesGruposAbiertos:new Set(['principal']),_clientesLimiteVista:80,_clientesCacheVersion:1,reconstruirCacheClientes(){},
  document:{getElementById:id=>id==='cli-tbody'?tbody:null,querySelector:()=>null},escapeHTML:String,clienteTelefono:()=>'',_svBusquedaListaTerminar(){}});
 const prompts=[];box.svConfirm=async message=>{prompts.push(message);return f.accept===true;};
 change(f);
 const {functionSource}=require('./helpers/app-functions.cjs');
 for(const name of ['obtenerEstructuraClientePorLegacy','renderTablaClientes','puedeReactivarSedeUnificada','reactivarSedeUnificada']){
  if(source.includes('function '+name+'('))vm.runInContext(functionSource(name),box);
 }
 box.renderTablaClientes('');
 const match=tbody.innerHTML.match(/data-cid="([^"]+)" data-grupo="([^"]+)" data-sede="([^"]+)" onclick="([^"]+)">Reactivar domicilio/);
 return Object.assign(f,{match,principal,prompts,click(){
  const [,cid,grupo,sede,handler]=match;
  box.button={dataset:{cid,grupo,sede}};box.event={stopPropagation(){}};
  return vm.runInContext('(function(){'+handler+'}).call(button)',box);
 }});
}
test('Reactiva sólo la sede secundaria exacta tras confirmar y sin mutar la principal ni la OT',async()=>{
 const f=await secondaryAction(),before=structuredClone(f.records),primary=structuredClone(f.principal);
 a.ok(f.match);a.deepEqual(f.match.slice(1,4),['c','g','office']);
 await f.click();a.equal(f.prompts.length,1);a.match(f.prompts[0],/Reactivar/);a.deepEqual(f.records,before);
 f.accept=true;await Promise.all([f.click(),f.click()]);
 a.equal(f.prompts.length,2);a.equal(f.calls.length,2);a.equal(f.legacy.length,0);
 a.equal(f.records[key].activo,true);a.equal(f.office.activo,true);a.equal(f.records[key].activoRevision,2);
 a.deepEqual(f.principal,primary);a.deepEqual(f.records[ot],before[ot]);
});
test('Sede sin permiso, vínculo exacto o estado concordante queda sin botón',async()=>{
 for(const change of [f=>f.host.tienePermiso=()=>false,f=>f.host.currentRole='tecnico',f=>f.office.legacyFbKey='otra',
  f=>f.office.activo=true,f=>f.office.direccion='otra',f=>f.box.clientesData.push({id:'c',fbKey:'otra'})]){
  const f=await secondaryAction(change);a.equal(f.match,null);a.equal(f.calls.length,1);
 }
});
test('Botón anterior no desactiva ni usa la vía individual al perder el vínculo',async()=>{
 for(const change of [f=>f.box.clientesUnificadosIndice={},f=>f.box.clientesData[1].activo=true,f=>f.host.tienePermiso=()=>false]){
  const f=await secondaryAction();a.ok(f.match);change(f);f.accept=true;await f.click();
  a.equal(f.prompts.length,0);a.equal(f.calls.length,1);a.equal(f.legacy.length,0);
 }
});

function coldClientWrite(mode){
 const f=removal(),{box,host,records}=f,trace=[];
 delete host.SVClientAccountHost;
 const writer={schema:1,generation:'fixture-accounts',writerMode:'coordinated-v1',scopeBootstrapVersion:1};
 Object.assign(host,{document:new EventTarget(),location:{hash:'#/clientes'},SV_CLIENT_ACCOUNTS_ROLLOUT:{schema:1,enabled:false},
  fbGet:async path=>{
   trace.push(path);
   if(path==='sv_commercial_pages_config')return {val:()=>({schema:1,ready:true,generation:'fixture-pages',...(mode==='legacy'?{}:{accountWriter:writer})})};
   if(path!=='sv_client_accounts_config'||mode==='offline')throw Error('Lectura no disponible');
   if(mode==='revoked')host.PERMISOS_ROLES.admin.indiceRevision++;
   return {val:()=>({...writer,ready:mode!=='paused',...(mode==='mismatch'?{generation:'otra'}:{})})};
  }});
 const html=readActiveApp().index;
 let previous=-1;
 for(const file of ['core/client-account-mode.v1','core/client-account-writer-proof.v1','modules/client-account-host.v1']){
  const position=html.indexOf('./js/'+file+'.js?');a.ok(position>previous);previous=position;
  vm.runInContext(fs.readFileSync(require.resolve('../js/'+file+'.js'),'utf8'),box);
 }
 const account=host.SVClientAccountHost;
 a.equal(typeof account.prepareWrite,'function');a.equal(account.coordinated(),false);
 const atomic=host.SVLaborWrites.atomic;
 host.SVLaborWrites.atomic=options=>atomic({...options,build(values){
  trace.push('build:'+account.coordinated());return options.build(values);
 }});
 box.esAdminOAdministrativo=()=>host.currentRole==='admin';
 box.svTransaccionConEstadoActual=a.fail;
 vm.runInContext(require('./helpers/app-functions.cjs').functionSource('toggleActivoCliente'),box);
 return {...f,trace,reactivate(){
  box.clientesData=[{...records[key],fbKey:'c'}];
  return box.toggleActivoCliente('c');
 }};
}
test('Clientes en frío prepara el escritor antes de construir baja y reactivación sin abrir Cuentas',async()=>{
 const f=coldClientWrite('ready'),expected=['sv_commercial_pages_config','sv_client_accounts_config','build:true'];
 await f.run();a.deepEqual(f.trace,expected);a.equal(f.calls.length,1);
 a.equal(f.records[key].activo,false);a.equal(f.records[group].sedes.office.activo,false);
 await f.reactivate();a.deepEqual(f.trace,[...expected,...expected]);a.equal(f.calls.length,2);
 a.equal(f.records[key].activo,true);a.equal(f.records[group].sedes.office.activo,true);a.equal(f.legacy.length,0);
});
for(const mode of ['paused','offline','mismatch','revoked','legacy'])test('Clientes sin escritura en frío: '+mode,async()=>{
 const f=coldClientWrite(mode),before=structuredClone(f.records);
 await f.run();a.deepEqual(f.trace,mode==='legacy'?['sv_commercial_pages_config','build:false']:['sv_commercial_pages_config','sv_client_accounts_config']);
 a.equal(f.calls.length+f.legacy.length,0);a.deepEqual(f.records,before);
});
test('Reactivación directa de sede al abrir Clientes por primera vez',async()=>{
 const f=coldClientWrite('ready');
 f.records[key].activo=false;f.records[group].sedes.office.activo=false;
 await f.reactivate();
 a.deepEqual(f.trace,['sv_commercial_pages_config','sv_client_accounts_config','build:true']);
 a.equal(f.calls.length,1);a.equal(f.records[key].activo,true);a.equal(f.records[group].sedes.office.activo,true);
});
function unlinkedCold(mode){
 const f=coldClientWrite(mode);
 f.records[index]=null;f.box.clientesUnificadosIndice={};
 Object.assign(f.box,{document:f.host.document,setTimeout,clearTimeout});
 f.host.fbOnValue=(ref,cb)=>{f.legacy.push(ref);cb();return ()=>{};};
 for(const name of ['svTransaccionConEstadoActual','svPostventaEsperar'])
  vm.runInContext(require('./helpers/app-functions.cjs').functionSource(name),f.box);
 f.host.tienePermiso=id=>id==='clientes.editar';
 f.host.fetch=async(url,opts)=>{
  const body=JSON.parse(opts.body);f.calls.push(body);
  a.equal(body.kind,'atomic');a.deepEqual(Object.keys(body.expectedHashes).sort(),[key,index].sort());
  for(const p of [key,index])a.equal(body.expectedHashes[p],await f.host.SVLaborWrites.hash(f.records[p]));
  a.deepEqual(Object.keys(body.value).sort(),[key+'/activo',key+'/activoRevision']);
  for(const [path,v]of Object.entries(body.value))f.records[key][path.slice(key.length+1)]=v;
  if(f.lost)throw Error('ACK');
  return Response.json({ok:true,committed:true});
 };
 return f;
}
for(const active of [true,false])test('Primer intento en frío sin vínculo, activo previo '+active,async()=>{
 const f=unlinkedCold('ready');f.records[key].activo=active;
 let prompts=0;f.box.svConfirm=async()=>{prompts++;return true;};
 const before=structuredClone(f.records[group]);
 await Promise.all([f.reactivate(),f.reactivate()]);
 a.equal(prompts,1);a.equal(f.calls.length,1);a.equal(f.records[key].activo,!active);
 a.equal(f.records[key].activoRevision,1);a.deepEqual(f.records[group],before);a.equal(f.legacy.length,0);
});
for(const mode of ['paused','offline','revoked','mismatch'])test('Sin vínculo, preparación bloqueada: '+mode,async()=>{
 const f=unlinkedCold(mode),before=structuredClone(f.records);
 await f.reactivate();a.deepEqual(f.records,before);a.equal(f.calls.length,0);a.equal(f.legacy.length,0);
 a.equal(f.trace.some(x=>x.startsWith('build:')),false);
});
test('Sin vínculo en frío y acuse perdido no se reenvía ni cambia de vía',async()=>{
 const f=unlinkedCold('ready');f.lost=true;f.records[key].activo=false;
 await f.reactivate();a.equal(f.calls.length,1);a.equal(f.records[key].activo,true);a.equal(f.legacy.length,0);
 a.match(f.notes.at(-1),/No se confirmó/);
});
test('Un vínculo nuevo durante la preparación impide cambiar sólo la ficha',async()=>{
 const f=unlinkedCold('ready'),read=f.host.fbGet;
 f.host.fbGet=async path=>{
  if(path==='sv_client_accounts_config')f.records[index]={clienteKey:'g',sedeKey:'office'};
  return read(path);
 };
 const before=structuredClone(f.records[key]);await f.reactivate();
 a.deepEqual(f.records[key],before);a.equal(f.calls.length+f.legacy.length,0);
 a.deepEqual(f.trace.slice(-1),['build:true']);
});
test('Cancelar en frío no inicia la preparación de escritura',async()=>{
 const f=unlinkedCold('ready');f.box.svConfirm=async()=>false;
 await f.reactivate();a.deepEqual(f.trace,[]);a.equal(f.calls.length+f.legacy.length,0);
});
test('Cambio de proveedor de coordinación durante preparación impide ambas vías',async()=>{
 const f=unlinkedCold('ready'),read=f.host.fbGet;
 f.host.fbGet=async path=>{delete f.host.SVClientAccountHost;return read(path);};
 await f.reactivate();a.equal(f.calls.length+f.legacy.length,0);
});
