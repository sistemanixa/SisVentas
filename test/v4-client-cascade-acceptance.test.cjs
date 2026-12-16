'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {load}=require('./helpers/app-functions.cjs');
function fixture({fiscal=false}={}){
 const attempts=[],notes=[],state={clientes:{c:{id:'C-FICTICIO',nombre:'Cliente ficticio'}},ventas:{v:{id:'V-FICTICIA',clienteFbKey:'c',total:100,totalPagado:20,costoTotal:40,comisionTotal:6,items:[{qty:1,punit:100,costoUnitarioCompra:40}],...(fiscal?{factura:{cae:'CAE-FICTICIO'}}:{})}},ordenes_trabajo:{ot:{clienteFbKey:'c',ventaFbKey:'v',materiales:[{entregada:1,instalada:1}]}},pagos:{p:{ventaFbKey:'v',monto:20}}};let permission=true,confirm=async()=>true;
 const c={console,Promise,Object,Array,String,Number,Date,currentRole:'admin',currentUserUid:'u',currentUser:'Operador ficticio',PERMISOS_ROLES:{admin:{indiceRevision:1}},fbAuth:{currentUser:{uid:'u'}},fbDB:{},FB_PATHS:{clientes:'sisventas/clientes',ventas:'sisventas/ventas',ordenesTrabajo:'sisventas/ordenes_trabajo'},clientesData:[{...structuredClone(state.clientes.c),fbKey:'c'}],clientesUnificadosIndice:{},clientesUnificadosData:{},ventasList:[{...structuredClone(state.ventas.v),fbKey:'v'}],pptoData:[],otData:[{...structuredClone(state.ordenes_trabajo.ot),fbKey:'ot'}],_pagosListaActual:[{...structuredClone(state.pagos.p),fbKey:'p'}],tienePermiso:()=>permission,svConfirm:(...a)=>confirm(...a),notify:m=>notes.push(m),fbRef:(_db,path)=>({path}),fbRemove:ref=>{attempts.push({path:ref.path,uid:c.currentUserUid});if(ref.path!=='sisventas/clientes/c')return Promise.reject(Object.assign(Error('Synthetic definitive denial of financial child'),{statusCode:403,code:'PERMISSION_DENIED'}));return Promise.resolve();}};c.window=c;
 // The real active caller and persistence bridges are exercised. No V3
 // adapter is faked as active: the existing SDK fallback is the test seam.
 load(c,['svCapturarContextoOperacion','rolActualNormalizado','esAdmin','_svTxtClave','_svTxtNombre','_svVentaClaves','_svRegistroPerteneceVenta','_svVariantesClaveCliente','_svClienteClaves','_svRegistroPerteneceCliente','obtenerEstructuraClientePorLegacy','ventasPagosV3Invocar','ventasPagosPersistirEliminarVenta','ventasPagosPersistirEliminarPago','otV3Invocar','otPersistirEliminar','eliminarCliente']);
 return {c,state,attempts,notes,confirm:fn=>confirm=fn,permission:v=>permission=v,run:()=>c.eliminarCliente({dataset:{cid:'c'}})};
}
test('V4-10 acceptance: denied sale/OT/payment child cannot dispatch client removal in parallel',async()=>{
 const f=fixture(),before=structuredClone(f.state);await f.run();await new Promise(setImmediate);assert.deepEqual(f.state,before,'The synthetic SDK only records requests; no remote write is claimed');assert.ok(f.attempts.some(r=>r.path==='sisventas/ventas/v'),'Actual sale bridge must run');assert.equal(f.attempts.filter(r=>r.path==='sisventas/clientes/c').length,0,'Denied financial child must retain the client reference');
});
test('V4-10 fiscal protection retains linked client, sale, payments and custody without a write request',async()=>{
 const f=fixture({fiscal:true}),before=structuredClone(f.state);await f.run();assert.deepEqual(f.state,before);assert.equal(f.attempts.length,0);assert.match(f.notes.at(-1),/CAE/);
});
test('V4-10 acceptance: old client cascade confirmation cannot dispatch as a newly logged-in actor',async()=>{
 const f=fixture();let resolve;f.confirm(()=>new Promise(r=>resolve=r));const task=f.run();f.c.currentUserUid='other';f.c.fbAuth.currentUser={uid:'other'};f.c.currentRole='vendedor';f.permission(false);resolve(true);await task;await new Promise(setImmediate);assert.equal(f.attempts.length,0,'Revalidate actor/action after confirmation before dispatching any cascade branch');
});

test('Una respuesta de los movimientos después del cambio de base no elimina al cliente',async()=>{
 const f=fixture();let release;
 const wait=new Promise(resolve=>release=resolve);
 f.c.fbRemove=ref=>{f.attempts.push(ref.path);return wait;};
 const pending=f.run();await new Promise(setImmediate);
 assert.ok(f.attempts.includes('sisventas/ventas/v'));
 f.c.fbDB={};release();await pending;
 assert.equal(f.attempts.includes('sisventas/clientes/c'),false);
});

test('Una venta vinculada sin clave impide iniciar el borrado',async()=>{
 const f=fixture();delete f.c.ventasList[0].fbKey;
 await f.run();assert.equal(f.attempts.length,0);
});

test('Eliminación confirmada paso a paso, sin repetir filas ni lanzar dos recorridos',async()=>{
 const f=fixture(),paths=[];let release;
 f.c.otData.push({...f.c.otData[0]});
 f.c.fbRemove=ref=>{paths.push(ref.path);if(paths.length===1)return new Promise(r=>release=r);};
 const run=f.run();await new Promise(setImmediate);await f.run();
 assert.deepEqual(paths,['sisventas/ventas/v']);release();await run;
 assert.deepEqual(paths,['sisventas/ventas/v','sisventas/ordenes_trabajo/ot','sisventas/pagos/p','sisventas/clientes/c']);
});
test('Un fallo posterior conserva la ficha, informa lo confirmado y detiene los pasos restantes',async()=>{
 const f=fixture(),paths=[];
 f.c.fbRemove=async ref=>{paths.push(ref.path);if(paths.length===2)throw Error('denied')};
 await f.run();
 assert.deepEqual(paths,['sisventas/ventas/v','sisventas/ordenes_trabajo/ot']);
 assert.match(f.notes.at(-1),/eliminados: 1/);
});
test('Una operación pendiente no permite enviar el paso siguiente',async()=>{
 const f=fixture(),paths=[];
 f.c.fbRemove=async ref=>{paths.push(ref.path);return {pending:true}};
 await f.run();assert.deepEqual(paths,['sisventas/ventas/v']);
});

test('Doble clic antes de confirmar no abre dos confirmaciones ni elimina al cancelar',async()=>{
 const f=fixture();let accept,calls=0;
 f.confirm(()=>{calls++;return new Promise(r=>accept=r)});
 const a=f.run(),b=f.run();assert.equal(calls,1);accept(false);await Promise.all([a,b]);
 assert.equal(f.attempts.length,0);
 f.confirm(async()=>false);await f.run();assert.equal(f.attempts.length,0);
});
test('Una revocación durante el borrado impide despachar la siguiente instrucción',async()=>{
 const f=fixture(),paths=[];
 f.c.fbRemove=async ref=>{paths.push(ref.path);f.permission(false)};
 await f.run();assert.deepEqual(paths,['sisventas/ventas/v']);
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
 await f.run();assert.equal(f.attempts.length,0);assert.match(f.notes.at(-1),/revis/i);
});
test('V4-10 registros de otro cliente no bloquean la revisión de la ficha propia',async()=>{
 const f=fixture();f.confirm(async()=>{f.c.ventasList.push({fbKey:'otra',clienteFbKey:'otro'});return true});
 await f.run();assert.deepEqual(f.attempts.map(a=>a.path),['sisventas/ventas/v']);
});
test('V4-10 identificador ambiguo entre dos fichas no elige la primera',async()=>{
 const f=fixture();f.c.clientesData.unshift({id:'c',fbKey:'otro',nombre:'Tercero'});
 await f.run();assert.equal(f.attempts.length,0);assert.match(f.notes.at(-1),/revis/i);
});
