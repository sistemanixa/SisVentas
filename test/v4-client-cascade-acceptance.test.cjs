'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {load}=require('./helpers/app-functions.cjs');
function fixture({fiscal=false}={}){
 const attempts=[],notes=[],state={clientes:{c:{id:'C-FICTICIO',nombre:'Cliente ficticio'}},ventas:{v:{id:'V-FICTICIA',clienteFbKey:'c',total:100,totalPagado:20,costoTotal:40,comisionTotal:6,items:[{qty:1,punit:100,costoUnitarioCompra:40}],...(fiscal?{factura:{cae:'CAE-FICTICIO'}}:{})}},ordenes_trabajo:{ot:{clienteFbKey:'c',ventaFbKey:'v',materiales:[{entregada:1,instalada:1}]}},pagos:{p:{ventaFbKey:'v',monto:20}}};let permission=true,confirm=async()=>true;
 const c={console,Promise,Object,Array,String,Number,Date,currentRole:'admin',currentUserUid:'u',currentUser:'Operador ficticio',PERMISOS_ROLES:{admin:{indiceRevision:1}},fbAuth:{currentUser:{uid:'u'}},fbDB:{app:{options:{databaseURL:'https://demo.invalid'}}},FB_PATHS:{clientes:'sisventas/clientes',ventas:'sisventas/ventas',ordenesTrabajo:'sisventas/ordenes_trabajo'},clientesData:[{...structuredClone(state.clientes.c),fbKey:'c'}],clientesUnificadosIndice:{},clientesUnificadosData:{},ventasList:[{...structuredClone(state.ventas.v),fbKey:'v'}],pptoData:[],otData:[{...structuredClone(state.ordenes_trabajo.ot),fbKey:'ot'}],_pagosListaActual:[{...structuredClone(state.pagos.p),fbKey:'p'}],tienePermiso:()=>permission,svConfirm:(...a)=>confirm(...a),notify:m=>notes.push(m),fbRef:(_db,path)=>({path}),fbRemove:ref=>{attempts.push({path:ref.path,uid:c.currentUserUid});if(ref.path!=='sisventas/clientes/c')return Promise.reject(Object.assign(Error('Synthetic definitive denial of financial child'),{statusCode:403,code:'PERMISSION_DENIED'}));return Promise.resolve();}};c.window=c;
 const slots=new Map(),sent=[],queries=[],prompts=[],id='12345678-1234-4123-8123-123456789012';
 const receipt={clientKey:'c',operationId:id,status:'committed',committed:true};
 c.sessionStorage={getItem:k=>slots.get(k)??null,setItem:(k,v)=>slots.set(k,v),removeItem:k=>slots.delete(k)};
 const port=c.SVLegacyClientDeleteV4={
  async prepare(input){
   queries.push({...input});
   return {clientKey:'c',operationId:id,counts:{clientes:1,ventas:1,presupuestos:2,ordenes_trabajo:1,pagos:1}};
  },
  async confirm(input){sent.push({...input});return receipt;},
  async resolve(){return {status:'unknown'};}
 };
 c.svConfirm=msg=>{prompts.push(msg);return confirm(msg)};
 load(c,['svCapturarContextoOperacion','rolActualNormalizado','esAdmin','_svTxtClave','_svTxtNombre','_svVentaClaves','_svRegistroPerteneceVenta','_svVariantesClaveCliente','_svClienteClaves','_svRegistroPerteneceCliente','obtenerEstructuraClientePorLegacy','eliminarCliente']);
 return {c,state,attempts,notes,port,slots,sent,queries,prompts,receipt,confirm:fn=>confirm=fn,permission:v=>permission=v,run:()=>c.eliminarCliente({dataset:{cid:'c'}})};
}
test('Sin proveedor completo, baja reversible disponible y ningún borrado individual',async()=>{
 for(const name of ['prepare','confirm','resolve']){
  const f=fixture();delete f.port[name];await f.run();
  assert.deepEqual([f.prompts,f.sent,f.attempts],[[],[],[]]);assert.match(f.notes.at(-1),/dar de baja/);
 }
});
test('CAE y falta de clave bloquean antes de preparar',async()=>{
 for(const f of [fixture({fiscal:true}),fixture()]){
  if(!f.c.ventasList[0].factura)delete f.c.ventasList[0].fbKey;
  await f.run();assert.deepEqual([f.queries,f.attempts],[[],[]]);assert.match(f.notes.at(-1),/CAE|Revisá/);
 }
});
test('Impacto del proveedor y confirmación única sin originales ni conteos enviados',async()=>{
 const f=fixture();f.c.otData.push({...f.c.otData[0]});
 await Promise.all([f.run(),f.run()]);
 assert.deepEqual(f.queries,[{clientKey:'c'}]);assert.equal(f.prompts.length,1);
 assert.match(f.prompts[0],/Ventas: 1.*Presupuestos: 2.*Órdenes de trabajo: 1.*Pagos: 1/s);
 assert.deepEqual(f.sent,[{clientKey:'c',operationId:f.receipt.operationId}]);
 assert.equal(f.slots.size,0);assert.deepEqual(f.attempts,[]);assert.match(f.notes.at(-1),/confirmada/);
});
test('Cancelación, doble clic y cambio de sesión, rol, permiso, proveedor o base durante diálogo',async()=>{
 for(const mutate of [null,f=>f.c.currentUserUid='other',f=>f.c.currentRole='otro',f=>f.permission(false),f=>f.c.SVLegacyClientDeleteV4={},f=>f.c.fbDB={},f=>f.c.fbDB.app.options.databaseURL='https://other.invalid']){
  const f=fixture();let release;f.confirm(()=>new Promise(r=>release=r));
  const pending=f.run();await f.run();assert.equal(f.prompts.length,1);
  mutate?.(f);release(!!mutate);await pending;
  assert.deepEqual([f.sent,f.attempts],[[],[]]);assert.equal(f.slots.size,0);
 }
});
test('Rechazo de un hijo cancela la operación sin borrado secuencial',async()=>{
 const f=fixture(),before=structuredClone(f.state);
 f.port.confirm=async x=>{f.sent.push(x);throw Object.assign(Error(),{code:'SV_CLIENT_DELETE_REVIEW'})};
 await f.run();assert.equal(f.sent.length,1);assert.deepEqual(f.attempts,[]);assert.deepEqual(f.state,before);
 assert.match(f.notes.at(-1),/revisión/);assert.equal(f.slots.size,0);
});
test('Sin almacenamiento o con impacto incompleto no se confirma',async()=>{
 for(const mutate of [f=>delete f.c.sessionStorage,f=>f.port.prepare=async()=>({...f.receipt,counts:{clientes:1}})]){
  const f=fixture();mutate(f);await f.run();assert.deepEqual([f.sent,f.attempts],[[],[]]);
 }
});
test('Revocación durante confirmación remota conserva intento y oculta resultado',async()=>{
 const f=fixture();f.port.confirm=async x=>{f.sent.push(x);f.permission(false);return f.receipt};
 await f.run();assert.equal(f.sent.length,1);assert.equal(f.slots.size,1);assert.deepEqual([f.attempts,f.notes],[[],[]]);
});
test('Acuse incierto, ID ajeno y recarga sin ficha sólo verifican el mismo ID',async()=>{
 const f=fixture(),reads=[];f.port.confirm=async x=>{f.sent.push({...x});throw Error('offline')};
 f.port.resolve=async x=>{reads.push({...x});return {...f.receipt,operationId:'otro'}};
 await f.run();await f.run();assert.equal(f.slots.size,1);assert.equal(f.queries.length,1);
 assert.match(f.notes.at(-1),/sin confirmar/);assert.equal(f.sent.length,1);
 const g=fixture();g.c.sessionStorage=f.c.sessionStorage;g.c.clientesData=[];
 let btn;g.c.document={getElementById:id=>id==='cli-tbody'?{closest:()=>({before:b=>btn=b})}:btn,
  createElement:()=>({dataset:{},remove:()=>btn=null})};
 load(g.c,['svActualizarVerificacionCliente']);g.c.svActualizarVerificacionCliente();
 assert.match(btn.textContent,/Verificar/);
 g.port.resolve=async x=>{reads.push({...x});return f.receipt};await btn.onclick();
 assert.deepEqual(reads,[f.sent[0],f.sent[0],f.sent[0]]);
 assert.equal(f.slots.size,0);assert.equal(btn,null);assert.deepEqual([g.sent,g.queries,g.attempts],[[],[],[]]);
});
// Confirmación local. La atomicidad al aplicar requiere además el proveedor condicional.
for(const [name,mutate] of [
 ['venta facturada reemplazada', c=>c.ventasList=[{...c.ventasList[0],factura:{cae:'FICTICIO'}}]],
 ['nueva venta', c=>c.ventasList.push({fbKey:'v2',clienteFbKey:'c'})],
 ['nueva sede', c=>c.clientesData.push({fbKey:'s2',clientePrincipalFbKey:'c'})],
 ['nuevo pago de la venta', c=>c._pagosListaActual.push({fbKey:'p2',ventaFbKey:'v',monto:4})],
 ['cambio de importe en la misma referencia', c=>c.ventasList[0].total+=1],
 ['nuevo presupuesto', c=>c.pptoData.push({fbKey:'pp',clienteFbKey:'c'})],
 ['otra OT de la venta', c=>c.otData.push({fbKey:'o2',ventaFbKey:'v'})],
 ['ficha retirada', c=>c.clientesData=[]]
])test('V4-10 requiere revisar antes de eliminar si cambia el alcance: '+name,async()=>{
 const f=fixture();f.confirm(async()=>{mutate(f.c);return true});
 await f.run();assert.equal(f.sent.length,0);assert.equal(f.attempts.length,0);assert.match(f.notes.at(-1),/revis/i);
});
test('V4-10 registros de otro cliente no bloquean la revisión de la ficha propia',async()=>{
 const f=fixture();f.confirm(async()=>{f.c.ventasList.push({fbKey:'otra',clienteFbKey:'otro'});return true});
 await f.run();assert.equal(f.sent.length,1);assert.deepEqual(f.attempts,[]);
});
test('V4-10 identificador ambiguo entre dos fichas no elige la primera',async()=>{
 const f=fixture();f.c.clientesData.unshift({id:'c',fbKey:'otro',nombre:'Tercero'});
 await f.run();assert.equal(f.attempts.length,0);assert.match(f.notes.at(-1),/revis/i);
});
test('Baja de domicilio unificado conserva su ruta y no requiere el puerto de eliminación',async()=>{
 const f=fixture(),updates=[];
 delete f.c.SVLegacyClientDeleteV4;
 f.c.clientesUnificadosIndice.c={clienteKey:'grupo',sedeKey:'s'};
 f.c.clientesUnificadosData.grupo={sedes:{s:{activo:true,legacyFbKey:'c'}}};
 f.c._clienteCategoriaSede=()=> 'Domicilio';
 f.c.fbUpdate=()=>assert.fail('No se admite update sin condiciones');
 f.c.SVGuardedWrites=require('../js/core/guarded-writes');
 f.c.SVClientAccountHost={coordinated:()=>true};
 f.c.SVLaborWrites={async atomic({paths,build}){
  const values={'sisventas/clientes/c':f.state.clientes.c,'sisventas/clientes_unificados_indice/c':f.c.clientesUnificadosIndice.c,'sisventas/clientes_unificados/grupo':f.c.clientesUnificadosData.grupo};
  assert.deepEqual([...paths].sort(),Object.keys(values).sort());
  const patch=build(values);if(patch)updates.push(patch);return {committed:!!patch};
 }};
 await f.run();
 assert.equal(updates.length,1);assert.equal(updates[0]['sisventas/clientes/c/activo'],false);
 assert.equal(updates[0]['sisventas/clientes_unificados/grupo/sedes/s/activo'],false);
 assert.deepEqual([f.sent,f.attempts],[[],[]]);
});
test('La consulta pendiente no se cruza de cuenta o base y no puede volver a confirmar',async()=>{
 const f=fixture();f.port.confirm=async x=>{f.sent.push(x);throw Error('offline')};await f.run();
 const slot=[...f.slots.values()][0];assert.deepEqual(JSON.parse(slot),{clientKey:'c',operationId:f.receipt.operationId});
 for(const change of [c=>c.fbDB.app.options.databaseURL='https://other.invalid',c=>{c.currentUserUid='z';c.fbAuth.currentUser.uid='z'}]){
  const g=fixture();g.c.sessionStorage=f.c.sessionStorage;change(g.c);
  let reads=0;g.port.resolve=async()=>{reads++;return f.receipt};
  await g.c.eliminarCliente({dataset:{verificar:'true'}});
  assert.equal(reads,0);assert.deepEqual([g.queries,g.sent],[[],[]]);assert.equal(f.slots.size,1);
 }
});
test('Reemplazar el proveedor durante respuesta incierta no consulta bajo identidad nueva',async()=>{
 const f=fixture();let reads=0;
 f.port.confirm=async x=>{f.sent.push(x);f.c.SVLegacyClientDeleteV4={...f.port};throw Error('timeout')};
 f.port.resolve=async()=>{reads++};
 await f.run();assert.equal(f.sent.length,1);assert.equal(reads,0);assert.equal(f.slots.size,1);
 assert.deepEqual(f.notes,[]);
});
test('Sustituir un método del mismo puerto durante el diálogo invalida el intento',async()=>{
 for(const name of ['prepare','confirm','resolve']){
  const f=fixture();
  f.confirm(()=>{f.port[name]=async()=>{assert.fail('Puerto cambiado');};return true;});
  await f.run();
  assert.equal(f.prompts.length,1);assert.equal(f.slots.size,0);
  assert.deepEqual([f.sent,f.attempts],[[],[]]);
 }
});
test('Una confirmación ajena sobre el mismo objeto no libera un pendiente previo',async()=>{
 const f=fixture();
 f.port.confirm=async x=>{f.sent.push(x);f.port.resolve=async()=>f.receipt;throw Error('lost');};
 await f.run();
 assert.equal(f.sent.length,1);assert.equal(f.slots.size,1);
 assert.deepEqual(f.notes,[]);
});
