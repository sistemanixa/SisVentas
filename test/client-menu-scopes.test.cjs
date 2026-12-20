'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {load}=require('./helpers/app-functions.cjs'),{createDocument}=require('./helpers/exterior-tabs-dom.cjs');
function setup(single=false,layer=false){
 const document=createDocument(),element=document.createElement.bind(document);
 document.createElement=tag=>{
  const node=element(tag);
  if(tag==='dialog'){node.showModal=()=>node.open=true;node.close=()=>node.open=false;}
  return node;
 };
 document.body.innerHTML='<table><tbody id="cli-tbody"></tbody></table>';
 const rows=[{fbKey:'a',nombre:'Demo',dir:'Norte',activo:false},{fbKey:'b',nombre:'Demo',dir:'Sur',activo:false}].slice(0,single?1:2);
 const group={principalLegacyFbKey:'a',sedes:{}},index={},calls=[],questions=[],storage=new Map(),layers=[];
 for(const r of rows){
  group.sedes[r.fbKey]={legacyFbKey:r.fbKey,direccion:r.dir,activo:false};
  index[r.fbKey]={sedeKey:r.fbKey,clienteKey:'g'};
 }
 const db={},c={document,currentRole:'admin',currentUserUid:'u',fbDB:db,fbAuth:{currentUser:{uid:'u'}},location:{hash:'#/clientes'},
  clientesData:rows,clientesUnificadosData:{g:group},clientesUnificadosIndice:index,_clientesCacheValida:false,
  _clientesGruposAbiertos:new Set(['a']),_clientesLimiteVista:80,_clientesCacheVersion:1,
  clienteTelefono:()=>'',escapeHTML:String,_svBusquedaListaTerminar(){},tienePermiso:()=>true,svTransaccionConEstadoActual:a.fail,
  SVAdminDeleteControllerV4:require('../js/core/v4/admin-delete-controller.js'),
  svConfirm:async(msg,opts)=>{questions.push([msg,opts.titulo]);return false},notify:a.fail,svAlert:a.fail};
 if(layer)c.svCompactActions=t=>layers.push(t);
 c.SVClientGroupPort={db,uid:'u',databaseId:'demo',reload:a.fail,current:()=>true,
  storage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
  async send(action,input){
   calls.push([action,input.target]);if(action==='cancel')return {...input,status:'cancelled'};
   a.equal(action,'preview');
   const n=input.target.scope==='grupo'?rows.length:1;
   return {...input,id:'12345678-1234-4567-8123-123456789012',reviewHash:'a'.repeat(64),stock:[],
    counts:{agenda:0,clientes:n,cobros_adjuntos:0,cobros_cuenta_adjuntos:0,cobros_grupos:0,credenciales:0,domicilios:n,ordenes_trabajo:0,pagos:0,presupuestos:0,ventas:0}};
  }};
 load(c,['rolActualNormalizado','esAdmin','esAdministrativo','esAdminOAdministrativo','svCapturarContextoOperacion','reconstruirCacheClientes','clienteRaizRegistro','clientesDelGrupo','obtenerEstructuraClientePorLegacy','_clienteCategoriaSede','puedeReactivarSedeUnificada','svControlesCliente','svMenuBajasClientes','renderTablaClientes','eliminarCliente','revisarBorradoClienteV4']);
 vm.runInContext(fs.readFileSync(require.resolve('../js/core/v4/client-group-review.js'),'utf8'),c);
 c.renderTablaClientes('');
 return {c,document,calls,questions,layers};
}
test('Menús de grupo y de ambos domicilios inactivos revisan el alcance y cancelan sin confirmar',async()=>{
 const {c,document,calls,questions}=setup();
 const triggers=document.querySelectorAll('[data-cliente-opciones]');
 a.equal(triggers.length,3);
 for(const [i,trigger] of triggers.entries()){
  trigger.onclick({stopPropagation(){}});
  const menu=trigger.nextElementSibling;a.equal(menu.open,true);
  const button=menu.querySelector('button[data-alcance]');
  a.match(button.getAttribute('onclick'),/eliminarCliente/);
  await c.eliminarCliente(button);
  a.equal(questions[i][1],i?'Eliminar domicilio':'Eliminar grupo');
  a.equal(questions[i][0].includes('Norte'),i!==2);a.equal(questions[i][0].includes('Sur'),i!==1);
 }
 a.deepEqual(calls.map(([action])=>action),['preview','cancel','preview','cancel','preview','cancel']);
 a.deepEqual(calls.filter(([a])=>a==='preview').map(([,t])=>t.clientKey),[undefined,'a','b']);
});
test('Una sede conserva dos alcances, la capa tiene un único menú y perder permiso impide consultar',async()=>{
 const {c,document,calls,layers}=setup(true,true);
 a.equal(layers.length,1);a.equal(document.querySelectorAll('dialog').length,0);
 const buttons=document.querySelectorAll('button[data-alcance]');
 a.deepEqual(buttons.map(b=>b.dataset.alcance).sort(),['domicilio','grupo']);
 c.tienePermiso=()=>false;c.notify=()=>{};
 await c.eliminarCliente(buttons[0]);a.equal(calls.length,0);
});
