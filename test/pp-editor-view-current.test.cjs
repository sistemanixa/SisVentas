'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),{load}=require('./helpers/app-functions.cjs');
function fixture(){
 const doc=new EventTarget(),win=new EventTarget(),title={value:'Descartado'},notes=[],paint=[],opened=[];
 const p={fbKey:'A',id:'PP-DEMO',tituloSolucion:'Original',estado:'borrador'},other={...p,fbKey:'B',tituloSolucion:'Segundo'};
 Object.assign(doc,{getElementById:k=>k==='pp-titulo-solucion'?title:null,querySelector:()=>null,
 body:{appendChild(d){d.isConnected=true}},createElement(){return Object.assign(new EventTarget(),{
 style:{},setAttribute(){},querySelector(){return {}},querySelectorAll(){return []},showModal(){this.open=true},close(){this.open=false},remove(){this.isConnected=false}})}});
 const c={setTimeout,calcPpTotales(){},document:doc,isAuthenticated:true,pptoActualId:'A',pptoData:[p,other],_svPptoVistaActual:null,currentRole:'operador',currentUserUid:'u',
 fbDB:{},fbAuth:{currentUser:{uid:'u'}},PERMISOS_ROLES:{operador:{indiceRevision:1}},location:{hash:'#/presupuesto'},
 addEventListener:win.addEventListener.bind(win),removeEventListener:win.removeEventListener.bind(win),
 permisoModulo:k=>k==='presupuesto',tienePermiso:(k,o)=>k==='presupuestos.editar'&&o.presupuesto===p,
 notify:m=>notes.push(m),toggleImagenComprobante(){},abrirNuevoPresupuesto(){opened.push(1);title.value=''},
 _svResolverClienteRegistro:()=>null,actualizarAccesoVentasClientePpto(){},mostrarDomicilioOperacionSeleccionado(){},iaMarcarPresupuesto(){},
 pptoCargarItemsEnEditor(){},imprimirPresupuesto:r=>{paint.push(r.tituloSolucion);return true}};
 load(c,['buscarPptoPorRef','pptoPuedeEditar','puedeEditarPresupuestoPermiso','abrirEditorPpto','editarPptoParaMigrar','_pptoContextoVista','_pptoCrearVisor','imprimirPresupuestoDesdeListado']);
 return {c,title,p,other,notes,paint,opened};
}
for(const reason of ['rol','convertido','módulo'])test('PP sin ítems rechaza edición por '+reason,()=>{
 const {c,p,opened,notes,title}=fixture();
 if(reason==='rol')c.tienePermiso=()=>false;
 if(reason==='convertido')p.ventaId='V-DEMO';
 if(reason==='módulo')c.permisoModulo=()=>false;
 c.editarPptoParaMigrar('A');a.equal(opened.length,0);a.equal(title.value,'Descartado');a.match(notes[0],/permisos/);
});
test('PP sin ítems recupera título e identidad para volver al detalle',()=>{
 const {c,p,title}=fixture();let origin;
 c.SVBudgetLevels={beforeEdit:key=>({key}),begin:x=>origin=x};
 c.editarPptoParaMigrar('A');a.equal(title.value,p.tituloSolucion);a.equal(origin.key,'A');a.notEqual(c._pptoEditorBase,p);
});
for(const mode of ['base','sesión','ruta','ficha','rol','vigente'])test('Título de la vista previa pendiente al cambiar '+mode,async()=>{
 const {c,p,paint}=fixture();let resolve;
 c.SVCommercialOwnership={request:()=>new Promise(r=>resolve=r)};
 const job=c.imprimirPresupuestoDesdeListado('A');
 a.ok(c._svPptoVistaActual?.active());
 if(mode==='base')c.fbDB={};
 if(mode==='sesión')c.fbAuth.currentUser={uid:'v'};
 if(mode==='ruta')c.location.hash='#/dashboard';
 if(mode==='ficha')c.pptoActualId='B';
 if(mode==='rol')c.PERMISOS_ROLES.operador.indiceRevision++;
 if(mode!=='vigente')c.document.dispatchEvent(new Event('sisventas:'+({base:'database-changed',sesión:'session-ended',ruta:'page-changed',rol:'role-changed',ficha:'data-state-changed'})[mode]));
 resolve({record:{...p,items:[{qty:1}]}});await job;
 a.deepEqual(paint,mode==='vigente'?['Original']:[]);
 if(mode!=='vigente')a.equal(c._svPptoVistaActual,null);
});
test('Volver al listado retira la vista ya cargada aunque no cambie el hash',async()=>{
 const {c,p,paint}=fixture();
 c.SVCommercialOwnership={request:async()=>({record:{...p,items:[{qty:1}]}})};
 await c.imprimirPresupuestoDesdeListado('A');
 a.deepEqual(paint,['Original']);a.ok(c._svPptoVistaActual.active());
 Object.assign(c,{_block(){},_hide(){},renderPptoTabla(){},CustomEvent});
 load(c,['volverListaPpto']);c.volverListaPpto();
 a.equal(c._svPptoVistaActual,null);
});
