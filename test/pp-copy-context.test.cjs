'use strict';
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {load}=require('./helpers/app-functions.cjs');
const {source}=require('./helpers/active-app').readActiveApp();
const {createDocument}=require('./helpers/exterior-tabs-dom.cjs');
function fixture(role='vendedor'){
 const document=createDocument(),drafts=[],notes=[];
 const p={fbKey:'p',id:'P-01',clienteFbKey:'b',clienteId:'7',cliente:'Ficticio',estado:'borrador',items:[{qty:2,punit:177.25}]};
 const clientesData=['a','b'].map((fbKey,i)=>({fbKey,id:'7',nombre:'Ficticio',direccion:'Calle '+i}));
 const c={document,currentRole:role,fbAuth:{currentUser:{uid:'u'}},currentUserUid:'u',isAuthenticated:true,location:{hash:'#/presupuesto'},fbDB:{},pptoData:[p],clientesData,escapeHTML:String,clienteTelefono:()=>'',_pptoEliminacionEnCurso:()=>false,pptoAccionPermitidaParaRol:()=>false,notify:m=>notes.push(m),permisoModulo:()=>true,_cargarDuplicadoPresupuesto:(p,cli)=>drafts.push([p.fbKey,cli.fbKey]),setTimeout,clearTimeout};
 c.window=c;vm.createContext(c);
 vm.runInContext(source.slice(source.indexOf('var PERMISOS_DEFAULT ='),source.indexOf('var PERMISOS_ROLES ='))+'var PERMISOS_ROLES=PERMISOS_DEFAULT;',c);
 vm.runInContext(fs.readFileSync(require.resolve('../js/modules/action-permissions.js'),'utf8'),c);
 load(c,['svCapturarContextoOperacion','_pptoContextoVista','_svTxtClave','_svTxtNombre','_svVariantesClaveCliente','_svClienteClaves','_svResolverClienteRegistro','svClienteRapidoUnico','svNombreClienteRapido','buscarPptoPorRef','renderPptoAccionesTabla','ejecutarAccionPptoTabla','duplicarPresupuesto','seleccionarModoDuplicadoPpto','filtrarClientesDuplicadoPpto','seleccionarClienteDuplicadoPpto','confirmarDuplicadoPresupuesto']);
 const open=()=>{c.ejecutarAccionPptoTabla('duplicar','p');return document.getElementById('modal-duplicar-ppto')};
 const cfg=c.PERMISOS_ROLES[role];
 return {p,c,open,cfg,drafts,notes,deny:()=>cfg.acciones={presupuestos:{crear:false}}};
}
for(const role of ['admin','administrativo','vendedor','tecnico_vendedor','tecnico'])test('Duplicar PP por perfil '+role,()=>{
 const {c,p,open,drafts}=fixture(role),can=role!=='tecnico';
 a.equal(c.tienePermiso('presupuestos.crear'),can);
 a.equal(c.renderPptoAccionesTabla(p).includes('data-ppto-action="duplicar"'),can);
 const modal=open();a.equal(!!modal,can);
 if(can){c.confirmarDuplicadoPresupuesto(modal);a.deepEqual(drafts,[['p','b']]);}
});
test('perfil de consulta sin crear conserva Imprimir',()=>{
 const {c,p,open,deny}=fixture();deny();
 const html=c.renderPptoAccionesTabla(p);
 a.match(html,/Imprimir/);a.doesNotMatch(html,/Duplicar/);a.ok(!open());
});
for(const mode of ['base','usuario','rol','revision','permiso','monto','sede','ruta','cancelado','reemplazo','doble','homonimo','elegido'])test('PP desde tabla '+mode,()=>{
 const {c,p,open,drafts,deny,cfg}=fixture();
 const modal=open();a.ok(modal);
 if(mode==='base')c.fbDB={};
 if(mode==='usuario')c.fbAuth.currentUser={uid:'u'};
 if(mode==='rol')c.currentRole='administrativo';
 if(mode==='revision')cfg.indiceRevision=2;
 if(mode==='permiso')deny();
 if(mode==='monto')p.items[0].punit=188;
 if(mode==='sede')p.clienteFbKey='a';
 if(mode==='ruta')c.location.hash='#/dashboard';
 if(mode==='cancelado')modal.remove();
 if(mode==='reemplazo')open();
 if(mode==='homonimo'||mode==='elegido'){
  c.seleccionarModoDuplicadoPpto('otro');
  c.document.getElementById('duplicar-ppto-cliente').value='Ficticio';
  if(mode==='elegido')c.seleccionarClienteDuplicadoPpto('b');
 }
 c.confirmarDuplicadoPresupuesto(modal);
 if(mode==='doble')c.confirmarDuplicadoPresupuesto(modal);
 a.deepEqual(drafts,['doble','elegido'].includes(mode)?[['p','b']]:[]);
 if(mode==='reemplazo')a.ok(c.document.getElementById('modal-duplicar-ppto'));
});
test('Crear copia entrega sede exacta e importes al editor sin modificar origen',()=>{
 const {c,p,open}=fixture(),before=structuredClone(p);
 let rows,site;
 c.document.body.innerHTML='<input id="pp-cli"><input id="pp-cli-id">';
 Object.assign(c,{abrirNuevoPresupuesto(){},actualizarAccesoVentasClientePpto(){},mostrarDomicilioOperacionSeleccionado:(_,cli)=>site=cli.fbKey,pptoCargarItemsEnEditor:r=>rows=structuredClone(r.items)});
 load(c,['_cargarDuplicadoPresupuesto']);
 const modal=open();
 c.pptoData=[Object.fromEntries(Object.entries(p).reverse())];
 c.confirmarDuplicadoPresupuesto(modal);
 a.equal(c.document.getElementById('pp-cli-id').value,'b');a.equal(site,'b');
 a.deepEqual(rows,before.items);a.deepEqual(p,before);a.equal(modal.isConnected,false);
});
test('Revocación retira el diálogo y libera escuchas aunque no se confirme',()=>{
 const {c,open,deny,drafts}=fixture(),d=c.document,prior=d.listeners.get('sisventas:permissions-changed')?.length||0;
 const modal=open();deny();d.dispatchEvent({type:'sisventas:permissions-changed'});
 a.equal(modal.isConnected,false);a.equal(d.listeners.get('sisventas:permissions-changed').length,prior);
 c.confirmarDuplicadoPresupuesto(modal);a.deepEqual(drafts,[]);
});
