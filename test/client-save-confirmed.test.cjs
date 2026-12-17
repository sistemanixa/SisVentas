'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {load,functionSource}=require('./helpers/app-functions.cjs');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function node(value=''){
 const attrs={},classes=new Set();
 return {value,disabled:false,innerHTML:'Guardar',textContent:'',style:{},isConnected:true,children:[],dataset:{},
  classList:{contains:name=>classes.has(name),add:name=>classes.add(name),remove:name=>classes.delete(name)},
  setAttribute:(name,v)=>{attrs[name]=v;},removeAttribute:name=>{delete attrs[name];},getAttribute:name=>attrs[name],
  appendChild(child){this.children.push(child);child.isConnected=true;},remove(){this.isConnected=false;}};
}
function fixture(editing=true,historical=false){
 const writes=[],reads=[],timers=new Map(),notices=[],activity=[],fields={'nc-nm':node(editing?'CLIENTE':'CLIENTE FICTICIO'),'nc-ap':node(editing?'FICTICIO':'PRUEBA'),'nc-razon-social':node(),'nc-cuit':node(),'nc-dir':node('NUEVA 123'),'nc-tel':node('1234567'),'nc-em':node('demo@example.invalid')};
 const body=node(),save=node(),cancel=node(),modal=node(),page=node(),bodyDocument=node();page.id='page-clientes';modal.classList.add('open');modal._svFormToken={};
 const controls=[save,cancel,...Object.values(fields)];
 modal.querySelectorAll=()=>controls;modal.querySelector=()=>save;
 const state={closed:0,pending:0,peak:0,allocated:0,permission:true,module:true};
 const user={uid:'uid-demo'},client={fbKey:'client-demo',id:'CLI-DEMO',nombre:'CLIENTE FICTICIO',...(historical?{}:{apellidos:'FICTICIO'}),dir:'ANTERIOR 1',activo:true};
 const ctx={console,Promise,Date,Set,Map,Array,Object,String,Number,Math,JSON,
  currentUserUid:'uid-demo',currentRole:'admin',currentUser:'Usuario ficticio',fbAuth:{currentUser:user},fbDB:{},navigator:{onLine:true},location:{hash:'#/clientes'},PERMISOS_ROLES:{admin:{indiceRevision:3}},
  _svOperacionesSesionEpoch:1,_svSolicitudFichaRevision:1,_modalTipo:'cliente',_editingClienteId:editing?'client-demo':null,_clienteEstructuraDestinoKey:'',clienteActualId:'',
  clientesData:[client],clientesUnificadosIndice:{},clientesUnificadosData:{},otData:[],FB_PATHS:{clientes:'sisventas/clientes',ordenesTrabajo:'sisventas/ordenesTrabajo'},FORMS_CFG:{cliente:{fields:Object.keys(fields).map(id=>({id}))}},
  tienePermiso:()=>state.permission,permisoModulo:()=>state.module,
  document:{body:bodyDocument,createElement:()=>node(),getElementById:id=>id==='modal-nuevo'?modal:id==='modal-nuevo-body'?body:fields[id]||null,
    querySelector:selector=>selector==='.page.active'?page:selector==='#page-clientes .search-input'?{value:'filtro conservado'}:null},
  notify:text=>notices.push(text),registrarActividad:(...args)=>activity.push(args),invalidarCacheClientes:()=>{},renderTablaClientes:()=>{},
  _clienteClaveEstructura:()=> 'group-demo',_clienteCategoriaSede:()=> 'Sucursal',
  setTimeout:(fn,ms)=>{const id={};timers.set(id,{fn,ms});return id;},clearTimeout:id=>timers.delete(id),
  fbRef:(_db,p='')=>p,fetch:()=>{throw Error('Network forbidden');}
 };
 ctx.window=ctx;
 function write(path,data,kind){let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});const op={path,data:JSON.parse(JSON.stringify(data)),kind,done:false,resolve(value){if(op.done)return;op.done=true;resolve(value);},reject(error=Object.assign(Error('PERMISSION_DENIED'),{statusCode:403})){if(op.done)return;op.done=true;reject(error);}};writes.push(op);state.pending++;state.peak=Math.max(state.peak,state.pending);promise.then(()=>{state.pending--;},()=>{state.pending--;});return promise;}
 ctx.fbUpdate=(path,data)=>write(path,data,'update');ctx.fbPush=(path,data)=>{if(data!==undefined)return write(path,data,'push');state.allocated++;return{key:'new-client-demo',path:path+'/new-client-demo'};};
 const id=editing?'client-demo':'new-client-demo';
 const clientPath='sisventas/clientes/'+id,indexPath='sisventas/clientes_unificados_indice/'+id;
 const groupPath='sisventas/clientes_unificados/group-demo',officePath=groupPath+'/sedes/sede_'+id;
 const records=new Map(),binding={clienteKey:'group-demo',sedeKey:'sede_'+id};
 const original=()=>{const row=structuredClone(client);delete row.fbKey;return row;};
 if(editing){
  modal._svClienteEditBase={token:modal._svFormToken,record:structuredClone(client),campos:{'nc-nm':'CLIENTE','nc-ap':'FICTICIO','nc-dir':client.dir}};
  ctx.clientesUnificadosIndice[id]=binding;
  records.set(clientPath,original());records.set(indexPath,binding);
  records.set(groupPath,{esquema:1,principalLegacyFbKey:id,legacyFbKeys:[id],cantidadSedes:1,
   sedes:{[binding.sedeKey]:{legacyFbKey:id,legacyId:client.id,nombreOriginal:client.nombre,direccion:client.dir,activo:true}}});
 }
 const model=require('../js/core/ot-fields-model');
 ctx.crypto=require('node:crypto').webcrypto;
 state.plans=[];
 ctx.SVOTFieldsModel={...model,wire(k,p){const patch=model.wire(k,p);state.plans.push(patch);return patch;}};
 ctx.SVOTFields=require('../js/modules/ot-fields-direct').create(ctx,model);
 ctx.SVV4ClientAddressEdit=require('../js/core/v4/client-address-edit');
 ctx.SVGuardedWrites=require('../js/core/guarded-writes');
 ctx.SVClientAccountHost={coordinated:()=>true};
 // El doble separa el commit atómico del acuse para comprobar su pérdida.
 ctx.SVLaborWrites={async atomic({paths,build}){
  state.paths=paths;
  const before=Object.fromEntries(paths.map(p=>[p,structuredClone(records.get(p)??null)]));
  const patch=build(before);
  if(!patch)return {committed:false};
  const draft=structuredClone(before);
  for(const [p,value]of Object.entries(patch)){
   const root=paths.find(k=>p===k||p.startsWith(k+'/'));assert.ok(root);
   if(root===p){draft[p]=value;continue;}
   const keys=p.slice(root.length+1).split('/'),last=keys.pop();
   let row=draft[root]??={};for(const k of keys)row=row[k]??={};
   row[last]=value;
  }
  const pending=write('',patch,'atomic'),op=writes.at(-1);
  op.paths=paths;
  op.commit=()=>{
   for(const p of paths)assert.deepEqual(records.get(p)??null,before[p]);
   for(const p of paths)records.set(p,structuredClone(draft[p]));
  };
  await pending;
  op.commit();return {committed:true};
 }};
 load(ctx,['_clienteContextoPersistencia','_clienteFirmaAlta','svEsperarRespuestaGuardado','fbGuardarCliente','guardarClienteDesdeModal','guardarNuevoGenerico','cerrarModalNuevoGenerico']);
 const close=ctx.cerrarModalNuevoGenerico;ctx.cerrarModalNuevoGenerico=()=>{state.closed++;return close();};
 async function drain(){for(let loop=0;loop<30;loop++){await tick();const pending=writes.filter(op=>!op.done);if(!pending.length)break;pending.forEach(op=>op.resolve(op.kind==='push'?{key:'new-client-demo'}:undefined));}await tick();}
 function fire(ms){for(const [id,timer]of [...timers])if(timer.ms===ms){timers.delete(id);timer.fn();}}
 return {records,clientPath,indexPath,groupPath,officePath,ctx,modal,fields,body,page,save,cancel,controls,writes,reads,notices,activity,state,drain,fire};
}

test('cliente devuelve promesa, ocupa el formulario y sólo cierra/registra después del acuse conjunto',async()=>{
 const f=fixture();const first=f.ctx.guardarNuevoGenerico(),second=f.ctx.guardarNuevoGenerico();assert.equal(first,second);assert.equal(f.state.closed,0);assert.equal(f.activity.length,0);assert.ok(f.controls.every(c=>c.disabled));assert.match(f.save.innerHTML,/Guardando/);assert.equal(f.body.children.length,0);assert.equal(f.save.getAttribute("aria-busy"),"true");
 await tick();assert.equal(f.writes.length,1);const command=f.writes[0];
 assert.equal(command.kind,'atomic');assert.deepEqual(command.paths,[f.clientPath,f.indexPath,f.groupPath]);
 assert.equal(command.data[f.clientPath+'/dir'],'NUEVA 123');assert.equal(command.data[f.officePath+'/direccion'],'NUEVA 123');
 assert.equal(f.state.closed,0);assert.equal(f.activity.length,0);
 command.resolve();assert.equal(await first,true);assert.equal(f.state.closed,1);assert.equal(f.activity.length,1);assert.ok(f.notices.at(-1).includes('Cliente guardado'));assert.ok(f.controls.every(c=>!c.disabled));assert.equal(f.save.innerHTML,'Guardar');
});
test('rechazo principal conserva datos e identidad de edición y permite reintentar sin falso éxito',async()=>{
 const f=fixture();const first=f.ctx.guardarNuevoGenerico();await tick();f.writes[0].reject();assert.equal(await first,false);assert.equal(f.state.closed,0);assert.equal(f.ctx._editingClienteId,'client-demo');assert.equal(f.fields['nc-dir'].value,'NUEVA 123');assert.equal(f.activity.length,0);assert.match(f.notices.at(-1),/No se pudo confirmar.*PERMISSION_DENIED/);assert.ok(f.controls.every(c=>!c.disabled));
 const retry=f.ctx.guardarNuevoGenerico();await f.drain();assert.equal(await retry,true);assert.equal(f.writes.filter(w=>w.paths.includes(f.clientPath)).length,2);
});
test('fbGuardarCliente propaga rechazo a su consumidor y no modifica el objeto de entrada',async()=>{
 const f=fixture(),input={...f.ctx.clientesData[0],dir:'NUEVA 123'},before=structuredClone(input);
 const p=f.ctx.fbGuardarCliente(input,{baseEdicion:f.modal._svClienteEditBase.record});
 assert.equal(typeof p.then,'function');await tick();f.writes[0].reject();await assert.rejects(p,/PERMISSION_DENIED/);
 assert.deepEqual(input,before);assert.equal(JSON.stringify(f.writes[0].data).includes('_clienteEstructuraDestinoKey'),false);
 const wrong={...input,_clienteEstructuraDestinoKey:'group-demo'};
 await assert.rejects(f.ctx.fbGuardarCliente(wrong,{baseEdicion:f.modal._svClienteEditBase.record}));
 assert.equal(wrong._clienteEstructuraDestinoKey,'group-demo');assert.equal(f.writes.length,1);
});
test('rechazo de estructura impide el alta completa y conserva la clave para otro intento',async()=>{
 const f=fixture(false);const p=f.ctx.guardarNuevoGenerico();await tick();
 assert.equal(f.writes[0].kind,'atomic');assert.equal(f.state.allocated,1);
 assert.ok(f.writes[0].data[f.indexPath]);assert.ok(f.writes[0].data[f.officePath]);
 f.writes[0].reject();assert.equal(await p,false);assert.equal(f.records.size,0);
 assert.equal(f.state.closed,0);assert.equal(f.activity.length,0);assert.match(f.notices.at(-1),/No se pudo confirmar/);
 const retry=f.ctx.guardarNuevoGenerico();await f.drain();assert.equal(await retry,true);
 assert.equal(f.state.closed,1);assert.equal(f.activity.length,1);assert.equal(f.state.allocated,1);
 assert.equal(f.ctx.clientesData.filter(c=>c.fbKey==='new-client-demo').length,1);
});
test('alta confirmada con acuse perdido conserva la clave y reintenta sin duplicar ni escribir a ciegas',async()=>{
 const f=fixture(false);const first=f.ctx.guardarNuevoGenerico();await tick();const original=f.writes[0];original.commit();original.reject(Error('Acuse perdido ficticio'));assert.equal(await first,false);assert.equal(f.state.closed,0);assert.equal(f.activity.length,0);assert.equal(f.state.allocated,1);
 const retry=f.ctx.guardarNuevoGenerico();await f.drain();assert.equal(await retry,true);assert.equal(f.state.allocated,1);assert.equal(f.writes.length,1);assert.equal(f.records.size,3);assert.equal(f.ctx.clientesData.filter(c=>c.fbKey==='new-client-demo').length,1);assert.equal(f.activity.length,1);
});
test('editar después de resultado ambiguo no crea otra clave y exige confirmar el mismo contenido',async()=>{
 const f=fixture(false);const first=f.ctx.guardarNuevoGenerico();await tick();f.writes[0].commit();f.writes[0].reject(Error('Acuse perdido ficticio'));await first;f.fields['nc-nm'].value='OTRO NOMBRE';assert.equal(await f.ctx.guardarNuevoGenerico(),false);assert.equal(f.writes.length,1);assert.equal(f.state.allocated,1);assert.equal(f.state.closed,0);assert.match(f.notices.at(-1),/cliente sin confirmar/);
});
test('reintento de alta no sobrescribe un cliente cambiado remotamente tras perder el acuse',async()=>{
 const f=fixture(false);const first=f.ctx.guardarNuevoGenerico();await tick();const op=f.writes[0];op.commit();f.records.set(f.clientPath,{...f.records.get(f.clientPath),nombre:'EDICIÓN REMOTA',notaRemota:'conservar'});op.reject(Error('Acuse perdido ficticio'));await first;assert.equal(await f.ctx.guardarNuevoGenerico(),false);assert.equal(f.writes.length,1);assert.equal(f.records.get(f.clientPath).nombre,'EDICIÓN REMOTA');assert.equal(f.records.get(f.clientPath).notaRemota,'conservar');assert.equal(f.state.allocated,1);assert.equal(f.state.closed,0);
});
test('plazo20s no declara fracaso definitivo ni deja acuse tardío cerrar; retry conserva misma clave',async()=>{
 const f=fixture(false);const first=f.ctx.guardarNuevoGenerico();await tick();f.fire(20000);assert.equal(await first,false);assert.equal(f.state.closed,0);assert.equal(f.state.allocated,1);assert.match(f.notices.at(-1),/No recibimos la confirmación/);assert.ok(f.controls.every(c=>!c.disabled));f.writes[0].resolve();await tick();assert.equal(f.state.closed,0);assert.equal(f.activity.length,0);assert.equal(f.writes.length,1);
 const retry=f.ctx.guardarNuevoGenerico();await f.drain();assert.equal(await retry,true);assert.equal(f.state.allocated,1);assert.equal(f.records.size,3);assert.equal(f.writes.length,1);assert.equal(f.state.closed,1);
});
test('intento de alta retenido no se confirma con otra sesión aunque no cambie el formulario',async()=>{
 const f=fixture(false);const first=f.ctx.guardarNuevoGenerico();await tick();f.writes[0].reject();await first;f.ctx.fbAuth.currentUser={uid:'uid-demo'};assert.equal(await f.ctx.guardarNuevoGenerico(),false);assert.equal(f.state.allocated,1);assert.equal(f.writes.length,1);assert.match(f.notices.at(-1),/cliente sin confirmar/);
});
test('rechazo de una OT impide toda la operación y conserva memoria y registros',async()=>{
 const f=fixture(),path='sisventas/ordenes_trabajo/ot-demo',ot={clienteFbKey:'client-demo',dir:'ANTERIOR 1'};
 f.ctx.otData=[{fbKey:'ot-demo',...ot}];f.records.set(path,ot);
 const before=structuredClone(f.records),p=f.ctx.guardarNuevoGenerico();await tick();
 assert.equal(f.writes.length,0);assert.equal(f.state.plans[0][path+'/dir'],'NUEVA 123');
 assert.equal(await p,false);assert.deepEqual(f.records,before);
 assert.match(f.notices.at(-1),/No se pudo confirmar.*(auditoría|Revisá la ficha)/);
 assert.match(f.notices.at(-1),/No se pudo confirmar/);assert.equal(f.activity.length,0);
 assert.equal(f.ctx.otData[0].dir,'ANTERIOR 1');assert.equal(f.state.closed,0);
});
test('alta conserva permiso de módulo y edición respeta overrides sin rol fijo nuevo',async()=>{
 const create=fixture(false);create.ctx.currentRole='vendedor';create.state.permission=false;const a=create.ctx.guardarNuevoGenerico();await create.drain();assert.equal(await a,true);assert.equal(create.writes[0].kind,'atomic');assert.equal(create.state.allocated,1);
 const edit=fixture();edit.ctx.currentRole='vendedor';edit.state.permission=true;const b=edit.ctx.guardarNuevoGenerico();await edit.drain();assert.equal(await b,true);assert.equal(edit.writes[0].kind,'atomic');
 const denied=fixture(false);denied.state.module=false;assert.equal(await denied.ctx.guardarNuevoGenerico(),false);assert.equal(denied.writes.length,0);
});
for(const kind of ['UID','Auth','rol','revisión','epoch','ruta','página','token','cierre','permiso'])test('acuse antiguo no afecta formulario ni dispara secundarias al cambiar '+kind,async()=>{
 const f=fixture();const p=f.ctx.guardarNuevoGenerico();await tick();
 if(kind==='UID')f.ctx.currentUserUid='other';if(kind==='Auth')f.ctx.fbAuth.currentUser={uid:'uid-demo'};if(kind==='rol')f.ctx.currentRole='administrativo';if(kind==='revisión')f.ctx.PERMISOS_ROLES.admin.indiceRevision++;if(kind==='epoch')f.ctx._svOperacionesSesionEpoch++;if(kind==='ruta')f.ctx.location.hash='#/productos';if(kind==='página')f.ctx.document.querySelector=()=>({});if(kind==='token')f.modal._svFormToken={};if(kind==='cierre')f.modal.classList.remove('open');if(kind==='permiso')f.state.permission=false;
 f.writes[0].resolve();assert.equal(await p,false);assert.equal(f.writes.length,1);assert.equal(f.state.closed,0);assert.equal(f.activity.length,0);assert.equal(f.notices.length,0);
});
test('contexto válido pero permiso perdido antes del envío falla sin encolar',async()=>{
 const f=fixture();const p=f.ctx.guardarNuevoGenerico();f.state.permission=false;assert.equal(await p,false);assert.equal(f.writes.length,0);assert.equal(f.state.closed,0);
});
test('offline y Auth incongruente no crean ni cierran ni borran datos del formulario',async()=>{
 for(const kind of ['offline','auth']){const f=fixture(false);if(kind==='offline')f.ctx.navigator.onLine=false;else f.ctx.fbAuth.currentUser={uid:'otro'};const p=f.ctx.guardarNuevoGenerico();assert.equal(await p,false);assert.equal(f.writes.length,0);assert.equal(f.state.closed,0);assert.equal(f.fields['nc-nm'].value,'CLIENTE FICTICIO');}
});
test('Cliente deniega altas y ediciones desde Ver como aunque el UID siga siendo el admin',async()=>{
 for(const editing of [false,true]){const f=fixture(editing);f.ctx._impersonacionOriginal={uid:'uid-demo'};assert.equal(await f.ctx.guardarNuevoGenerico(),false);assert.equal(f.writes.length,0);assert.equal(f.state.closed,0);assert.equal(f.fields['nc-dir'].value,'NUEVA 123');}
});
test('limpiar operación específica al abrir otro formulario evita heredar bloqueo y respuesta tardía',async()=>{
 const f=fixture(),p=f.ctx.guardarNuevoGenerico();await tick();f.modal._clienteSaving.liberar();assert.ok(f.controls.every(c=>!c.disabled));f.modal._svFormToken={};f.ctx._modalTipo='proveedor';f.save.innerHTML='Guardar proveedor';f.save.disabled=true;f.writes[0].resolve();await p;assert.equal(f.save.innerHTML,'Guardar proveedor');assert.equal(f.save.disabled,true);assert.equal(f.state.closed,0);assert.match(functionSource('abrirModalNuevo'),/_clienteSaving\.liberar/);
});
test('error de vista tras cliente confirmado no invita a repetir alta y conserva clave para editar',async()=>{
 const f=fixture(false);f.ctx.renderTablaClientes=()=>{throw Error('Fictitious render failure');};const p=f.ctx.guardarNuevoGenerico();await f.drain();assert.equal(await p,true);assert.equal(f.ctx._editingClienteId,'new-client-demo');assert.match(f.notices.at(-1),/cliente se guardó/);assert.equal(f.state.closed,0);const retry=f.ctx.guardarNuevoGenerico();await f.drain();assert.equal(await retry,true);assert.equal(f.state.allocated,1);assert.equal(f.writes.length,1);
});
test('alta confirmada sin render no permite editar con una sesión nueva ni sobrescribe otra edición',async()=>{
 for(const kind of ['auth','ficha','indice']){
  const f=fixture(false);f.ctx.renderTablaClientes=()=>{throw Error('Fallo de vista ficticio');};
  const first=f.ctx.guardarNuevoGenerico();await f.drain();assert.equal(await first,true);
  if(kind==='auth')f.ctx.fbAuth.currentUser={uid:'uid-demo'};
  if(kind==='ficha')f.records.get(f.clientPath).nombre='Otro';
  if(kind==='indice')f.records.get(f.indexPath).sedeKey='otra';
  const before=structuredClone(f.records);f.fields['nc-tel'].value='7654321';
  const retry=f.ctx.guardarNuevoGenerico();await f.drain();
  assert.equal(await retry,false);assert.equal(f.writes.length,1);assert.equal(f.state.allocated,1);
  assert.deepEqual(f.records,before);
 }
});
const otPath=i=>'sisventas/ordenes_trabajo/ot-'+i;
function orders(count){
 const f=fixture();
 f.ctx.otData=Array.from({length:count},(_,i)=>{
  const row={clienteFbKey:'client-demo',estado:'Abierta',dir:'ANTERIOR 1'};
  f.records.set(otPath(i),structuredClone(row));return {fbKey:'ot-'+i,...row};
 });
 return f;
}
function realWriter(f,read){
 const root=f.ctx;
 root.crypto=require('node:crypto').webcrypto;
 root.SVLaborWrites=require('../js/core/labor-writes').create(root);
 const abort=()=>assert.fail('Sin escritura por SDK');
 root.SVLaborWrites.install({endpoint:'https://fixture.invalid/laboral/escritura',headers:async()=>({}),
  sdk:{ref:(_,p)=>p,get:async p=>{f.reads.push(p);await read(p);return {val:()=>structuredClone(f.records.get(p)??null)};},
   set:abort,update:abort,remove:abort,push:abort,runTransaction:abort}});
 root.fetch=async(url,options)=>{
  assert.equal(url,'https://fixture.invalid/laboral/escritura');
  const command=JSON.parse(options.body);
  f.writes.push(command);
  for(const [p,hash] of Object.entries(command.expectedHashes)){
   if(hash!==await root.SVLaborWrites.hash(f.records.get(p)??null))return Response.json({code:'SV_CAS_CONFLICT'},{status:409});
  }
  return Response.json({ok:true,committed:true});
 };
}
test('40 OT se comprueban juntas con seis lecturas simultáneas como máximo y sin optimismo',async()=>{
 const f=orders(40);let flights=0,peak=0;
 realWriter(f,async()=>{flights++;peak=Math.max(peak,flights);await tick();flights--;});
 const p=f.ctx.guardarNuevoGenerico();
 await tick();assert.equal(f.state.closed,0);assert.equal(f.activity.length,0);
 assert.equal(await p,false);assert.equal(peak,6);assert.equal(flights,0);
 assert.equal(f.writes.length,0);assert.equal(f.reads.length,43);
 assert.equal(f.state.plans.length,40);
 for(let i=0;i<40;i++){
  assert.ok(f.reads.includes(otPath(i)));
  assert.equal(f.state.plans[i][otPath(i)+'/dir'],'NUEVA 123');
 }
 assert.match(f.notices.at(-1),/No se pudo confirmar.*(auditoría|Revisá la ficha)/);assert.equal(f.activity.length,0);
});
test('rechazo de veinte OT mantiene las veinte y el cliente sin cambios ni envíos parciales',async()=>{
 const f=orders(20),before=structuredClone(f.records);
 const p=f.ctx.guardarNuevoGenerico();await tick();
 assert.equal(f.state.paths.length,23);assert.equal(f.state.plans.length,20);
 assert.equal(await p,false);assert.equal(f.writes.length,0);
 assert.deepEqual(f.records,before);assert.equal(f.state.pending,0);
 assert.ok(f.ctx.otData.every(row=>row.dir==='ANTERIOR 1'));
});
test('si falla una lectura OT no inicia nuevas y espera las que están en vuelo',async()=>{
 const f=orders(12),waiting=[];
 realWriter(f,p=>new Promise((resolve,reject)=>waiting.push({p,resolve,reject})));
 let settled=false;
 const result=f.ctx.guardarNuevoGenerico().finally(()=>{settled=true;});
 await tick();assert.equal(waiting.length,6);
 waiting.find(r=>r.p===otPath(0)).reject(Error('READ_DENIED'));
 await tick();assert.equal(settled,false);
 for(const r of waiting)r.resolve();
 assert.equal(await result,false);assert.equal(f.reads.length,6);
 assert.equal(f.writes.length,0);assert.match(f.notices.at(-1),/READ_DENIED/);
});
test('direcciones particulares, sede distinta, cerradas y nombres/IDs ambiguos se conservan',async()=>{
 const f=orders(7);
 f.ctx.clientesData.push({fbKey:'other',id:'DUP',nombre:'NOMBRE DUPLICADO'},{fbKey:'third',id:'DUP',nombre:'NOMBRE DUPLICADO'});
 const changes=[{},{dir:'PARTICULAR 9'},{estado:'Cerrada'},{domicilioFbKey:'other'},
  {clienteFbKey:null,cliente:'NOMBRE DUPLICADO'},{clienteFbKey:null,clienteId:'DUP'},{eliminado:true}];
 changes.forEach((patch,i)=>{Object.assign(f.ctx.otData[i],patch);Object.assign(f.records.get(otPath(i)),patch);});
 const before=structuredClone(f.records),p=f.ctx.guardarNuevoGenerico();await f.drain();
 assert.equal(await p,false);assert.deepEqual(f.state.paths.slice(3),[otPath(0)]);
 assert.equal(f.state.plans[0][otPath(0)+'/dir'],'NUEVA 123');assert.deepEqual(f.records,before);
 for(let i=1;i<7;i++)assert.deepEqual(f.records.get(otPath(i)),before.get(otPath(i)));
});
test('revalida domicilio antes de enviar y conserva las direcciones particulares',async()=>{
 const f=orders(8);
 f.ctx.otData[6].dir='PRIVADA NUEVA';f.records.get(otPath(6)).dir='PRIVADA NUEVA';
 const p=f.ctx.guardarNuevoGenerico();await tick();
 assert.ok(!f.state.paths.includes(otPath(6)));assert.ok(f.state.paths.includes(otPath(7)));
 assert.equal(f.writes.length,0);assert.equal(await p,false);
 assert.equal(f.ctx.otData[6].dir,'PRIVADA NUEVA');assert.ok(f.ctx.otData.every(row=>row.dir!=='NUEVA 123'));
 assert.equal(f.state.closed,0);assert.equal(f.activity.length,0);
});
test('revalida sede y dirección remotas, preserva notas, fotos y pagos concurrentes',async()=>{
 for(const patch of [{dir:'DIRECCIÓN PARTICULAR REMOTA'},{domicilioFbKey:'otra'}]){
  const f=orders(2);Object.assign(f.records.get(otPath(0)),patch);
  const before=structuredClone(f.records);assert.equal(await f.ctx.guardarNuevoGenerico(),false);
  assert.equal(f.writes.length,0);assert.deepEqual(f.records,before);
 }
 const f=orders(1),extras={notas:['nueva remota'],fotos:{concurrente:'otra fixture'},pagos:{ficticio:123.45}};
 Object.assign(f.records.get(otPath(0)),extras);
 const p=f.ctx.guardarNuevoGenerico();await f.drain();assert.equal(await p,false);
 const saved=f.records.get(otPath(0));assert.equal(saved.dir,'ANTERIOR 1');
 for(const [key,value]of Object.entries(extras))assert.deepEqual(saved[key],value);
});
test('OT con caché fría usa lectura puntual y exige el original exacto al confirmar',async()=>{
 const f=orders(1);const row=f.records.get(otPath(0));row.fotos={guardar:'fixture'};row.notas=['remota'];
 realWriter(f,async()=>{});
 assert.equal(await f.ctx.guardarNuevoGenerico(),false);
 assert.deepEqual(f.reads.sort(),[f.clientPath,f.groupPath,f.indexPath,otPath(0)].sort());
 assert.equal(f.writes.length,0);
 assert.ok(!Object.keys(f.state.plans[0]).some(k=>/fotos|notas/.test(k)));
});
test('borrar una OT entre selección y lectura no la recrea ni modifica memoria',async()=>{
 const f=orders(1);realWriter(f,async p=>{if(p===otPath(0))f.records.delete(p);});
 assert.equal(await f.ctx.guardarNuevoGenerico(),false);
 assert.equal(f.records.has(otPath(0)),false);assert.equal(f.writes.length,0);
 assert.equal(f.ctx.otData[0].dir,'ANTERIOR 1');assert.equal(f.records.get(f.clientPath).dir,'ANTERIOR 1');
});
test('plazo durante lectura OT libera formulario y descarta la respuesta tardía sin enviar',async()=>{
 const f=orders(1);let release;
 realWriter(f,async p=>{if(p===otPath(0))await new Promise(resolve=>{release=resolve;});});
 let completed;const atomic=f.ctx.SVLaborWrites.atomic;
 f.ctx.SVLaborWrites.atomic=options=>(completed=atomic(options));
 const save=f.ctx.guardarNuevoGenerico();await tick();assert.ok(release);f.fire(20000);
 assert.equal(await save,false);assert.ok(f.controls.every(c=>!c.disabled));
 release();await completed.catch(()=>{});await tick();
 assert.equal(f.writes.length,0);assert.equal(f.state.closed,0);assert.equal(f.ctx.otData[0].dir,'ANTERIOR 1');
});

for(const mounted of [false,true])for(const mode of ['alta','telefono','domicilio']){
 test('Cliente '+mode+' con proveedor de domicilio '+mounted,async()=>{
  const f=fixture(mode!=='alta',true);
  f.ctx.SVV4Session=require('../js/core/v4/session');
  if(!mounted)delete f.ctx.SVV4ClientAddressEdit;
  const app={options:{databaseURL:'https://fixture.invalid'}};
  f.ctx.document=Object.assign(new EventTarget(),f.ctx.document);
  Object.assign(f.ctx,{fbApp:app,isAuthenticated:true,svCapturarContextoOperacion:()=>()=>true,
   SVOperationRegistryV4:require('../js/core/v4/operation-registry'),SISVENTAS_PERMISOS_ACCION:{'clientes.editar':{modulo:'clientes'}}});
  f.ctx.fbAuth.app=f.ctx.fbDB.app=app;
  if(mode!=='alta'){
   const record=structuredClone(f.ctx.clientesData[0]);
   f.fields['nc-nm'].value=record.nombre;
   f.fields['nc-ap'].value='';
   f.modal._svClienteEditBase={token:f.modal._svFormToken,record,campos:{'nc-nm':record.nombre,'nc-ap':'','nc-dir':record.dir}};
  }
  if(mode==='telefono')f.fields['nc-dir'].value='ANTERIOR 1';
  f.fields['nc-tel'].value='9876543';
  const first=f.ctx.guardarNuevoGenerico();
  assert.equal(f.ctx.guardarNuevoGenerico(),first);
  await f.drain();
  if(!mounted){
   assert.equal(await first,false);
   assert.equal(f.writes.length,0);assert.equal(f.state.closed,0);
   return;
  }
  assert.equal(await first,true);
  assert.equal(f.writes.length,1);assert.equal(f.writes[0].kind,'atomic');
  const data=f.writes[0].data;
  assert.equal(mode==='alta'?data[f.clientPath].tel:data[f.clientPath+'/tel'],'9876543');
  if(mode==='telefono'){
   assert.equal(f.records.get(f.clientPath).nombre,'CLIENTE FICTICIO');
   assert.equal(Object.hasOwn(f.records.get(f.clientPath),'apellidos'),false);
   assert.equal(Object.hasOwn(data,f.clientPath+'/nombre'),false);
  }
  if(mode==='domicilio')assert.equal(data[f.officePath+'/direccion'],'NUEVA 123');
  assert.equal(f.state.closed,1);
  assert.equal(f.activity.length,1);
  assert.equal(f.reads.length,0);
 });
}

test('Sin proveedor no degradar a guardado secuencial ante evidencia incompleta o contradictoria',async()=>{
 for(const scenario of ['identidad','base','cache','cambio','alias']){
  const f=fixture(),prior=structuredClone(f.ctx.clientesData[0]),next={...prior,tel:'98765'};
  f.ctx.SVV4Session=require('../js/core/v4/session');
  delete f.ctx.SVV4ClientAddressEdit;
  if(scenario==='identidad')prior.fbKey='otra';
  if(scenario==='cache')f.ctx.clientesData.length=0;
  if(scenario==='cambio')f.ctx.clientesData[0].dir='OTRA';
  if(scenario==='alias')next.direccion='OTRA';
  await assert.rejects(f.ctx.fbGuardarCliente(next,{baseEdicion:scenario==='base'?null:prior}),{code:'SV_V4_CLIENT_ADDRESS_CONFLICT'});
  assert.equal(f.writes.length,0);assert.equal(f.reads.length,0);
 }
});
test('Editar una ficha completa no repone el estado anterior en cliente, sede ni caché',async()=>{
 const f=fixture(),client=f.ctx.clientesData[0];
 client.activoRevision=4;f.modal._svClienteEditBase.record.activoRevision=4;f.records.get(f.clientPath).activoRevision=4;
 const saving=f.ctx.guardarNuevoGenerico();await tick();
 Object.assign(client,{activo:false,activoRevision:5});
 await f.drain();assert.equal(await saving,true);
 assert.equal(f.writes.length,1);const [original]=f.writes;
 assert.equal(original.data[f.clientPath+'/tel'],'1234567');
 for(const field of ['activo','activoRevision'])assert.equal(Object.hasOwn(original.data,f.clientPath+'/'+field),false);
 const path='sisventas/clientes_unificados/group-demo/sedes/sede_client-demo';
 assert.equal(Object.hasOwn(original.data,path),false);
 assert.equal(Object.hasOwn(original.data,path+'/activo'),false);
 assert.equal(original.data[path+'/telefono'],'1234567');
 assert.equal(f.ctx.clientesData[0].activo,false);assert.equal(f.ctx.clientesData[0].activoRevision,5);
});
test('Alta mantiene el estado inicial de cliente y sede',async()=>{
 const f=fixture(false),p=f.ctx.guardarNuevoGenerico();await f.drain();assert.equal(await p,true);
 assert.equal(f.writes[0].data[f.clientPath].activo,true);
 assert.equal(f.writes[0].data[f.officePath].activo,true);
});
