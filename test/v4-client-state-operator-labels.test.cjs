'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {load}=require('./helpers/app-functions.cjs');
function render({inactive=false,unified=false,secondary=false,secondaryUnified=false}={}){
 const principal={fbKey:'root',id:'C1',nombre:'Cliente ficticio',activo:!inactive},sede={fbKey:'child',id:'C2',nombre:'Domicilio ficticio',activo:false};
 const tbody={innerHTML:''},index={},structures={};
 if(unified){index.root={clienteKey:'group',sedeKey:'primary'};structures.group={sedes:{primary:{activo:!inactive}}};}
 if(secondaryUnified){index.child={clienteKey:'group',sedeKey:'secondary'};structures.group??={sedes:{}};structures.group.sedes.secondary={activo:false};}
 const c={console,Set,Map,clientesData:[principal,...(secondary?[sede]:[])],clientesUnificadosIndice:index,clientesUnificadosData:structures,_clientesGruposCache:[{raiz:principal,miembros:secondary?[principal,sede]:[principal]}],_clientesGruposAbiertos:new Set(['root']),_clientesLimiteVista:80,_clientesCacheVersion:1,
  reconstruirCacheClientes(){},document:{getElementById:id=>id==='cli-tbody'?tbody:null,querySelector:()=>null},escapeHTML:v=>String(v).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;'),clienteTelefono:()=>'',_clienteCategoriaSede:()=>'',_svBusquedaListaTerminar(){}};
 load(c,['obtenerEstructuraClientePorLegacy','renderTablaClientes']);c.renderTablaClientes('');
 return{html:tbody.innerHTML,c};
}
test('cliente antiguo conserva acción física Eliminar identificada y separada de la baja lógica',()=>{
 const f=render();assert.match(f.html,/onclick="event.stopPropagation\(\);eliminarCliente\(this\)" title="Eliminar cliente" aria-label="Eliminar cliente"/);assert.match(f.html,/class="ti ti-trash"/);assert.doesNotMatch(f.html,/title="Dar de baja domicilio principal"/);assert.match(f.html,/aria-label="Dar de baja cliente"/);
});
test('principal unificado rotula baja de domicilio y mantiene el mismo manejador',()=>{
 const f=render({unified:true});assert.match(f.html,/eliminarCliente\(this\)" title="Dar de baja domicilio principal"/);assert.match(f.html,/class="ti ti-user-off"/);assert.doesNotMatch(f.html,/title="Eliminar cliente"/);
});
test('principal inactivo permanece en lista y ofrece Reactivar cliente mediante acción existente',()=>{
 const f=render({inactive:true});assert.match(f.html,/>Cliente ficticio</);assert.match(f.html,/onclick="event.stopPropagation\(\);toggleActivoCliente\('root'\)"\>Reactivar cliente</);assert.match(f.html,/>Inactivo</);assert.doesNotMatch(f.html,/<input type="checkbox" checked/);
});
test('domicilio secundario antiguo tiene estado y reactivación dirigida a su propia clave',()=>{
 const f=render({secondary:true});assert.match(f.html,/toggleActivoCliente\('child'\)"\>Reactivar domicilio</);assert.match(f.html,/eliminarCliente\(this\)" title="Eliminar este cliente"/);assert.match(f.html,/text-align:right;font-size:12px">Inactivo/);
});
test('secundario unificado muestra Inactivo sin ofrecer una reactivación que sólo restauraría el legado',()=>{
 const f=render({unified:true,secondary:true,secondaryUnified:true});assert.match(f.html,/title="Dar de baja este domicilio"/);assert.match(f.html,/text-align:right;font-size:12px">Inactivo/);assert.doesNotMatch(f.html,/toggleActivoCliente\('child'\)/);assert.doesNotMatch(f.html,/>Reactivar domicilio</);
});

test('la baja que espera confirmación mantiene el estado vigente del interruptor',()=>{
 const {html}=render(),control={checked:false},sent=[];
 const handler=html.match(/aria-label="Dar de baja cliente" onchange="([^"]+)"/)[1];
 Function('event','toggleActivoCliente',handler).call(control,{stopPropagation(){}},id=>sent.push(id));
 assert.equal(control.checked,true);assert.deepEqual(sent,['root']);
});
