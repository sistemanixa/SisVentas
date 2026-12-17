'use strict';
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm');
const {source}=require('./helpers/active-app').readActiveApp();
const {load}=require('./helpers/app-functions.cjs');
function context(){
 const answers=[],doc=new EventTarget(),nodes=new Map();
 doc.getElementById=id=>nodes.get(id)||null;
 for(const id of ['cfg-empresa-nombre','imp-iva-general','cfg-roles-tabla','cfg-comisiones-empleados-tbody','cfg-comisiones-tbody']){
  nodes.set(id,{value:'',textContent:'',setAttribute(){}});
 }
 const c={document:doc,fbDB:{},fbAuth:{currentUser:{uid:'u'}},currentUserUid:'u',currentRole:'admin',PERMISOS_ROLES:{admin:{indiceRevision:1}},
  CONFIG_COMISIONES_EMPLEADOS:{},CONFIG_COMISIONES:{},APROBACION_CONFIG:{},svPuedeLeerDominio:()=>true,actualizarInputsComisiones(){},
  fbRef:(_,k)=>k,fbGet:k=>new Promise(resolve=>answers.push(()=>resolve({val:()=>({
   empresa:{nombre:'Anterior'},impuestos:{ivaGeneral:10.5},comisionesEmpleados:{e:{pct:2}},tipoCambio:{oficial:1234}
  }[k.split('/').pop()]||null)}))),actualizarDolarDashboard(){},structuredClone,clearTimeout,setTimeout};
 c.window=c;
 const methods=['svCapturarContextoOperacion','cargarConfigImpuestos','cargarConfigGeneral','limpiarConfigComisionesSesion','cargarConfigComisiones'];
 methods.push('svVigenciaLecturaConfig','svBotonPendienteConfig');
 load(c,methods);
 vm.runInContext(source.slice(source.indexOf('var _svRolesCerrarCarga'),source.indexOf('function _renderTablaRolesUI')),c);
 return {c,doc,nodes,answers};
}
for(const [name,change] of Object.entries({
 vigente:()=>{},base:c=>c.fbDB={},sesion:c=>c.fbAuth.currentUser={uid:'u'},
 rol:c=>c.currentRole='vendedor',revision:c=>c.PERMISOS_ROLES.admin.indiceRevision++,
 epoch:c=>c._svOperacionesSesionEpoch=1
}))test('Configuración y respuesta con mismo UID, caso '+name,async()=>{
 const {c,nodes,answers}=context();c.cargarConfigGeneral();c.cargarConfigImpuestos();const pending=c.cargarConfigComisiones();
 a.equal(answers.length,7);change(c);answers.forEach(send=>send());await pending;
 const current=name==='vigente';
 a.equal(nodes.get('cfg-empresa-nombre').value,current?'Anterior':'');
 a.equal(nodes.get('imp-iva-general').value,current?10.5:'');
 a.equal(c.TIPO_CAMBIO_CONFIG?.oficial,current?1234:undefined);
 a.equal(c.CONFIG_COMISIONES_EMPLEADOS.e?.pct,current?2:undefined);
});
test('salida mientras se consulta Roles descarta respuesta y libera indicador',async()=>{
 const {c,doc,answers}=context();
 let applied=0,closed=0;
 const started=Promise.withResolvers();
 c.requestAnimationFrame=fn=>fn();c.SisVentas={carga:{mostrar:()=>()=>{closed++;}}};
 c.svRutaPermisos=()=> 'roles';c.aplicarPermisosRolesGuardados=()=>applied++;c._renderTablaRolesUI=()=>applied++;
 c.fbGet=()=>new Promise(resolve=>{answers.push(()=>resolve({val:()=>({admin:{}})}));started.resolve();});
 c.renderTablaRoles();await started.promise;
 doc.dispatchEvent(new CustomEvent('sisventas:page-changed',{detail:{page:'productos'}}));
 answers[0]();await new Promise(resolve=>setImmediate(resolve));
 a.equal(applied,0);a.equal(closed,1);a.equal(c._svRolesListos,false);a.equal(c._svRolesLoadedRaw,null);
});
function configurarDolar(c,writes){
 const create=require('../js/core/dollar-refresh.v1');
 c.AbortController=AbortController;
 c.SVDollarRefresh=create(c);
 let config={actualizacionAuto:'manual'};
 c.SVGuardedWrites={restTransaction:async(path,update)=>{
  a.equal(path,'sisventas/config/tipoCambio');
  const next=update(structuredClone(config));
  if(!next)return {committed:false};
  config=structuredClone(next);
  if(next.actualizadoApiEn&&!next.autoActualizacion)writes.push(next.oficial);
  return {committed:true,value:structuredClone(config)};
 }};
 c.fbSet=()=>a.fail('El refresco no debe escribir sin transacción');
 load(c,['actualizarDolarAPI']);
}
const respuestaDolar=venta=>({ok:true,json:async()=>['oficial','blue','bolsa'].map(casa=>({
 casa,venta,moneda:'USD',fechaActualizacion:'2026-01-01T12:00:00Z'
}))});
for(const change of ['db','revision','revoke','valid']){
 test('Cotización pendiente antes de persistir, '+change,async()=>{
  const {c}=context(),answer=Promise.withResolvers(),writes=[],history=[];
  c.tienePermiso=k=>k==='configuracion.editar';c.notify=()=>{};
  c.fetch=()=>answer.promise;c.SisVentasDolarHistorico={guardarPunto:async v=>history.push(v)};
  configurarDolar(c,writes);
  const task=c.actualizarDolarAPI(false);
  await new Promise(setImmediate);
  if(change==='db')c.fbDB={};
  if(change==='revision')c.PERMISOS_ROLES.admin.indiceRevision++;
  if(change==='revoke')c.tienePermiso=()=>false;
  answer.resolve(respuestaDolar(1234));
  await task;await Promise.resolve();
  const expected=change==='valid'?1:0;
  a.equal(writes.length,expected);a.equal(history.length,expected);
  a.equal(c.TIPO_CAMBIO_CONFIG?.oficial,expected?1234:undefined);
 });
}
test('Guardar manual pendiente no registra historial en la siguiente base',async()=>{
 const {c}=context(),saved=Promise.withResolvers(),history=[];
 c.tienePermiso=k=>k==='configuracion.editar';c.notify=()=>{};
 c.fbSet=()=>saved.promise;c.SisVentasDolarHistorico={guardarPunto:async v=>history.push(v)};
 load(c,['guardarTipoCambio']);
 const task=c.guardarTipoCambio();c.fbDB={};saved.resolve();await task;a.equal(history.length,0);
});
for(const event of ['session-ended','session-changed','database-changed']){
 test(event+' retira visible y pendiente antes de que la identidad global cambie',async()=>{
  const {doc,c,nodes,answers}=context();
  c.cargarConfigGeneral();c.cargarConfigImpuestos();const pending=c.cargarConfigComisiones();
  const empresa=nodes.get('cfg-empresa-nombre'),impuesto=nodes.get('imp-iva-general'),tabla=nodes.get('cfg-comisiones-empleados-tbody');
  empresa.value='Vieja';impuesto.value='21';tabla.textContent='Persona anterior';
  c.CONFIG_COMISIONES_EMPLEADOS={old:{pct:3}};c.TIPO_CAMBIO_CONFIG={oficial:1500};
  doc.dispatchEvent(new Event('sisventas:'+event));
  a.equal(empresa.value,'');a.equal(impuesto.value,'');a.equal(tabla.textContent,'');
  a.equal(c._cargaConfigComisionesPromesa,null);a.equal(Object.keys(c.CONFIG_COMISIONES_EMPLEADOS).length,0);
  answers.forEach(send=>send());await pending;
  a.equal(empresa.value,'');a.equal(impuesto.value,'');a.equal(c.TIPO_CAMBIO_CONFIG?.oficial,undefined);
 });
}
test('permiso revocado con Configuración abierta retira tabla y cierra página',()=>{
 const {doc,c,nodes}=context();
 const page={classList:{contains:v=>v==='active',remove(){this.removed=true;}}};
 nodes.set('page-configuracion',page);nodes.get('cfg-comisiones-empleados-tbody').textContent='Persona';
 c.permisoModulo=k=>k==='dashboard';c.svPuedeLeerDominio=()=>false;c.isAuthenticated=true;
 const pages=[];c.showPage=k=>pages.push(k);
 doc.dispatchEvent(new Event('sisventas:permissions-changed'));
 a.equal(nodes.get('cfg-comisiones-empleados-tbody').textContent,'');
 a.deepEqual(pages,['dashboard']);a.equal(page.classList.removed,true);
});
for(const name of ['guardarAlicuotaIVA','guardarImpuestosGenerales']){
 for(const change of ['base','permiso','vigente']){
  test(name+' durante lectura previa, '+change,async()=>{
   const {c,nodes}=context(),read=Promise.withResolvers(),writes=[],notes=[];
   c.tienePermiso=k=>k==='configuracion.editar';c.notify=x=>notes.push(x);
   c.fbGet=()=>read.promise;c.fbSet=async(path,data)=>writes.push(data);
   nodes.get('imp-iva-general').value='10.5';
   load(c,['svGuardarImpuestosConfig',name]);
   const task=c[name]('imp-iva-general','ivaGeneral');
   if(change==='base')c.fbDB={};
   if(change==='permiso')c.tienePermiso=()=>false;
   read.resolve({val:()=>({anterior:15})});await task;
   a.equal(writes.length,change==='vigente'?1:0);
   if(writes.length){
    a.equal(writes[0].anterior,15);a.equal(notes.length,1);
    if(name==='guardarAlicuotaIVA')a.equal(writes[0].ivaGeneral,10.5);
   }else a.equal(notes.length,0);
  });
 }
}
test('V4-44 al aplicar el índice nuevo se actualiza el acceso de Oficina sin cambiar de página',async()=>{
 const {c,doc}=context(),index=require('../js/core/permission-index'),nav={style:{display:'none'},getAttribute:()=>"showPage('stockoficina',this)"};
 const {normalizeWithEditor}=require('../scripts/lib/v4-role-editor-fixture.cjs');
 c.PERMISOS_DEFAULT={admin:{bloqueados:[]}};c.SVOfficeStockAdapter={};c.tienePermiso=k=>k==='stock.ajustar';
 doc.querySelectorAll=q=>q==='.nav-item[onclick]'?[nav]:[];
 load(c,['permisoModulo','normalizarPermisosRolesGuardados','aplicarPermisosRolesGuardados']);
 vm.runInContext(require('node:fs').readFileSync(require.resolve('../js/modules/role-guard'),'utf8'),c);
 let saved=index.build({_version:7,admin:{bloqueados:[],permitidos:[],acciones:{}}});
 for(const office of [true,false,true]){
  const checks=[...index.modules,'stockoficina'].map(mod=>({dataset:{rol:'admin',mod},checked:mod!=='stockoficina'||office}));
  const proposal=await normalizeWithEditor(require('node:path').resolve(__dirname,'..'),saved,checks);
  c.aplicarPermisosRolesGuardados(proposal);
  a.equal(c.permisoModulo('stockoficina'),office);
  a.equal(nav.style.display,office?'':'none');
  a.equal(c.PERMISOS_ROLES.admin.indiceRevision,saved.admin.indiceRevision+1);
  saved=proposal;
 }
});
for(const name of ['guardarDatosEmpresa','guardarPreferenciasSistema']){
 test(name+' descarta acuse tardío sin confirmar al siguiente operador',async()=>{
  const {c,doc}=context(),ack=Promise.withResolvers(),notes=[],writes=[];
  c.tienePermiso=k=>k==='configuracion.editar';c.notify=x=>notes.push(x);
  c.PRECIO_VIGENCIA_DIAS_DEFAULT=7;c.aplicarVisibilidadMonitorRecursos=()=>a.fail('contexto retirado');
  c.fbSet=c.fbUpdate=(p,d)=>{writes.push({p,d});return ack.promise;};
  load(c,[name]);
  const button={innerHTML:'Guardar',disabled:false};
  const task=c[name](button);a.equal(writes.length,1);
  doc.dispatchEvent(new Event('sisventas:session-ended'));
  a.equal(button.disabled,false);a.equal(button.innerHTML,'Guardar');
  ack.resolve();await task;
  a.equal(notes.length,0);a.equal(writes.length,1);
  a.equal(c._diasVencimientoConfig,undefined);a.equal(button.disabled,false);
 });
}
test('no mezcla dos consultas de comisiones tras reemplazo de base',async()=>{
 const {c,answers}=context();
 const first=c.cargarConfigComisiones();a.equal(first,c.cargarConfigComisiones());
 c.fbDB={};
 const second=c.cargarConfigComisiones();a.notEqual(first,second);
 a.equal(answers.length,6);
 answers.slice(0,3).forEach(send=>send());await first;
 a.equal(c._cargaConfigComisionesPromesa,second);a.equal(c.CONFIG_COMISIONES_EMPLEADOS.e,undefined);
 answers.slice(3).forEach(send=>send());await second;
 a.equal(c.CONFIG_COMISIONES_EMPLEADOS.e.pct,2);a.equal(c._cargaConfigComisionesPromesa,null);
});
test('al entrar otra sesión se libera el botón y la consulta anterior no libera el siguiente',async()=>{
 const {c,doc,nodes}=context(),first=Promise.withResolvers(),second=Promise.withResolvers(),calls=[first,second],writes=[];
 const button={innerHTML:'Actualizar',disabled:false};
 nodes.set('btn-actualizar-dolar',button);
 c.fetch=()=>calls.shift().promise;c.tienePermiso=k=>k==='configuracion.editar';c.notify=()=>{};
 configurarDolar(c,writes);
 const a1=c.actualizarDolarAPI(false);a.equal(button.disabled,true);
 await new Promise(setImmediate);
 doc.dispatchEvent(new Event('sisventas:session-changed'));
 a.equal(button.disabled,false);a.equal(button.innerHTML,'Actualizar');
 c.fbAuth.currentUser={uid:'u'};
 const a2=c.actualizarDolarAPI(false);a.equal(button.disabled,true);
 const answer=respuestaDolar;
 first.resolve(answer(1200));await a1;a.equal(button.disabled,true);a.deepEqual(writes,[]);
 second.resolve(answer(1300));await a2;a.equal(button.disabled,false);a.deepEqual(writes,[1300]);
 a.equal(c._svAccionesConfig.size,0);
});

for(const change of ['confirmado','sesión','permiso','base'])test('V4-45 cache manual sólo después de acuse vigente: '+change,async()=>{
 const {c,doc,nodes}=context(),ack=Promise.withResolvers(),history=[],notices=[];
 let paints=0,writes=0;
 c.tienePermiso=k=>k==='configuracion.editar';
 c.notify=m=>notices.push(m);
 c.actualizarDolarDashboard=()=>paints++;
 c.SisVentasDolarHistorico={guardarPunto:async v=>history.push(v)};
 c.fbSet=(path,data)=>{a.equal(path,'sisventas/config/tipoCambio');a.equal(data.oficial,1400);writes++;return ack.promise;};
 const old={oficial:1234,fuenteFecha:'2026-11-20T12:00:00Z'};
 c.TIPO_CAMBIO_CONFIG=old;
 nodes.set('cfg-dolar-oficial',{value:'1400'});
 load(c,['guardarTipoCambio']);
 const task=c.guardarTipoCambio();
 a.equal(writes,1);a.equal(c.TIPO_CAMBIO_CONFIG,old);a.equal(paints,0);
 if(change==='sesión')doc.dispatchEvent(new Event('sisventas:session-changed'));
 if(change==='permiso')c.tienePermiso=()=>false;
 if(change==='base')c.fbDB={};
 ack.resolve();await task;
 const expected=change==='confirmado'?1:0;
 a.equal(history.length,expected);a.equal(paints,expected);a.equal(notices.length,expected);
 if(expected)a.equal(c.TIPO_CAMBIO_CONFIG.oficial,1400);
 else a.equal(c.TIPO_CAMBIO_CONFIG,change==='sesión'?null:old);
});
