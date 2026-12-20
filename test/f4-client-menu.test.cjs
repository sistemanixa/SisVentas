'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {load}=require('./helpers/app-functions.cjs');
function menu(role='admin',anchor=false){
 const root={fbKey:'root',nombre:'Demo'},child={fbKey:'child',dir:'Calle 2',nombre:'Demo'},rows=[root,child],tbody={},history={style:{},dataset:{},setAttribute(){}};
 const c={clientesData:rows,clientesUnificadosIndice:{root:{clienteKey:'g',...anchor?{sinDomicilio:true}:{sedeKey:'s'}},child:{clienteKey:'g',sedeKey:'t'}},
 clientesUnificadosData:{g:{sedes:{s:{legacyFbKey:'root'},t:{legacyFbKey:'child'}}}},
 _clientesGruposCache:[{raiz:root,miembros:rows}],_clientesGruposAbiertos:new Set(['root']),_clientesCacheVersion:1,_clientesLimiteVista:80,
 document:{getElementById:id=>({'cli-tbody':tbody,'hc-eliminar-cliente':history})[id],querySelector:()=>null},
 reconstruirCacheClientes(){},clienteTelefono:()=>'',escapeHTML:String,_clienteCategoriaSede:()=>'',_svBusquedaListaTerminar(){},
 currentRole:role,currentUserUid:'u',fbDB:{app:{options:{databaseURL:'fixture'}}},fbAuth:{currentUser:{uid:'u'}},
 tienePermiso:k=>role==='admin'||(role==='administrativo'&&k==='clientes.editar'),
 svTransaccionConEstadoActual:a.fail,SVLaborWrites:{atomic:a.fail},SVGuardedWrites:{equal:a.fail},SVClientAccountHost:{coordinated:()=>true},
 clienteRaizRegistro:()=>root,clientesDelGrupo:()=>rows,showPage(){throw stop},SVAdminDeleteControllerV4:require('../js/core/v4/admin-delete-controller.js')};
 const stop=new Error('fin del montaje del menú');
 load(c,['svCapturarContextoOperacion','rolActualNormalizado','esAdmin','esAdministrativo','esAdminOAdministrativo','obtenerEstructuraClientePorLegacy','renderTablaClientes','verHistorialCliente','eliminarClienteDesdeHistorial']);
 if(require('./helpers/active-app').readActiveApp().source.includes('function svControlesCliente('))load(c,['svControlesCliente']);
 vm.runInContext(fs.readFileSync('js/core/v4/client-group-review.js','utf8'),c);
 const group=()=>c.SVClientGroupPort={db:c.fbDB,uid:'u',current:()=>true,reload:a.fail,send:a.fail,storage:{getItem:a.fail,setItem:a.fail,removeItem:a.fail},databaseId:'lab'};
 function list(){c.renderTablaClientes('');return tbody.innerHTML.match(/<(?:button|input)\b[^>]*>/g).filter(x=>!x.includes('disabled'))}
 function open(key){a.throws(()=>c.verHistorialCliente(key),e=>e===stop);return history}
 return {c,group,list,open};
}
test('Admin distingue grupo, sede y cabecera sin domicilio',()=>{
 const f=menu('admin',true);f.group();
 const controls=f.list().filter(x=>x.includes('eliminarCliente'));
 a.equal(controls.length,2);a.match(controls[0],/data-cid="root" data-alcance="grupo"/);a.match(controls[1],/data-cid="child" data-alcance="domicilio"/);
 a.equal(f.open('root').disabled,false);f.c._histDomicilioSeleccionado='root';a.equal(f.open('root').disabled,true);
 a.equal(f.open('child').disabled,false);
});
for(const role of ['administrativo','vendedor'])test(role+' no elimina y sólo edita estado con permiso',()=>{
 const f=menu(role);f.group();const buttons=f.list().join('');
 a.doesNotMatch(buttons,/eliminarCliente/);a.equal(buttons.includes('toggleActivoCliente'),role==='administrativo');
 a.equal(f.open('child').disabled,true);
});
test('Sin puerto definitivo no ofrece eliminar legado y conserva baja lógica',()=>{
 const f=menu();f.c.clientesUnificadosIndice={};a.doesNotMatch(f.list().join(''),/eliminarCliente/);
 a.match(f.list().join(''),/toggleActivoCliente/);
 f.c.SVLegacyClientDeleteV4={prepare:a.fail,confirm:a.fail,resolve:a.fail};a.match(f.list().join(''),/eliminarCliente/);
});
test('Historial sin puerto de grupo dirige la baja reversible a la secundaria exacta',()=>{
 const f=menu();let key;f.c.eliminarCliente=b=>key=b.dataset.cid;
 const h=f.open('child');a.equal(h.disabled,false);a.equal(h.title,'Dar de baja este domicilio');
 f.c.eliminarClienteDesdeHistorial();a.equal(key,'child');
 delete f.c.SVLaborWrites;a.equal(f.open('child').disabled,true);
});
test('Puerto incompleto, retirado o de otra base no habilita grupo',()=>{
 const f=menu();for(const change of [{send:null},{current:()=>false},{db:{}},{uid:'other'}]){
 Object.assign(f.group(),change);a.doesNotMatch(f.list().join(''),/eliminarCliente/);a.equal(f.open('root').disabled,true);
 }
});
test('Cambio de contexto retira controles y fuerza reconstrucción del listado',()=>{
 const {c}=menu(),controls=[{},{}];c._clientesUltimoRenderVersion=7;
 c.document.querySelectorAll=q=>{a.match(q,/eliminarCliente/);a.match(q,/hc-eliminar-cliente/);return controls};
 load(c,['svRetirarControlesClientes']);
 c.svRetirarControlesClientes();a.equal(c._clientesUltimoRenderVersion,-1);
 a.ok(controls.every(x=>x.disabled));
});
test('Dependencia de baja cargada tras montar la fila sólo habilita una sede autorizada',()=>{
 const {c,list}=menu();
 delete c.SVGuardedWrites;
 const active=()=>list().filter(tag=>tag.includes('title="Dar de baja domicilio principal"')).length;
 a.equal(active(),0);
 const tbody=c.document.getElementById('cli-tbody');
 const rendered=tbody.innerHTML;
 vm.runInContext(fs.readFileSync('js/core/guarded-writes.js','utf8'),c);
 a.equal(typeof c.SVGuardedWrites.equal,'function');
 a.equal(tbody.innerHTML,rendered);
 a.equal(active(),1);
 c.tienePermiso=key=>key==='clientes.editar';
 a.equal(active(),0);a.match(list().join(''),/toggleActivoCliente/);
 c.tienePermiso=()=>false;
 a.doesNotMatch(list().join(''),/toggleActivoCliente|eliminarCliente/);
});

function twoClients(){
 const f=menu(),c=f.c;
 const other={fbKey:'another',nombre:'Demo',dir:'Calle 3'};
 c.clientesData.push(other);
 c.clientesUnificadosIndice.another={clienteKey:'otro',sedeKey:'z'};
 c.clientesUnificadosData.otro={sedes:{z:{legacyFbKey:'another'}}};
 c.clienteRaizRegistro=r=>r===other?r:c.clientesData[0];
 c.clientesDelGrupo=r=>r===other?[other]:c.clientesData.slice(0,2);
 c.notify=()=>{};
 return f;
}
for(const [reason,change] of Object.entries({
 oculto:(c,b)=>b.style.display='none',deshabilitado:(c,b)=>b.disabled=true,
 'sin clave':(c,b)=>delete b.dataset.cid,
 'otra sede':(c,b)=>b.dataset.cid='root',
 'otra selección':c=>c._histDomicilioSeleccionado='root',
 'otro cliente':c=>c.clienteActualId='another',
 'otro alcance':(c,b)=>b.dataset.alcance='grupo',
 'otra sesión':c=>c.fbAuth.currentUser={uid:'u'},
 'otro vínculo':c=>c.clientesUnificadosIndice.child.sedeKey='s'
}))test('Historial rechaza acción inválida: '+reason,()=>{
 const {open,c}=twoClients(),b=open('child');
 c.eliminarCliente=c.revisarBorradoClienteV4=()=>a.fail('acción sin selección vigente');
 change(c,b);c.eliminarClienteDesdeHistorial();
});
test('Cambiar de cliente durante la confirmación de baja no escribe en la ficha anterior',async()=>{
 const {open,c}=twoClients();
 load(c,['eliminarCliente','svCapturarContextoOperacion']);
 c.FB_PATHS={clientes:'sisventas/clientes'};
 let finish,asks=0,writes=0;
 c.svConfirm=msg=>{a.match(msg,/Calle 2/);asks++;return new Promise(ok=>finish=ok)};
 c.SVLaborWrites.atomic=async()=>{writes++;return {committed:true}};
 open('child');
 const task=c.eliminarClienteDesdeHistorial();
 a.equal(asks,1);open('another');finish(true);
 await task;a.equal(writes,0);
});
test('Relectura de grupo tardía tras cambiar ficha no ofrece la confirmación',async()=>{
 const {open,c,group}=twoClients();group();
 load(c,['revisarBorradoClienteV4','svCapturarContextoOperacion']);
 c.location={hash:'#/historialcliente'};
 let finish,asks=0;
 c.SVClientGroupReview={async review({current,ask}){
  await new Promise(ok=>finish=ok);if(current())await ask('confirmar');
 }};
 c.svConfirm=async()=>{asks++;return false};
 open('child');const job=c.eliminarClienteDesdeHistorial();
 a.equal(typeof finish,'function');open('another');finish();
 await job;a.equal(asks,0);
});
