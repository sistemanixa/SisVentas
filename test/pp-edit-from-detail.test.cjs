'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const {load,functionSource}=require('./helpers/app-functions.cjs');
function fixture(){
 const p={id:'PP-DEMO',fbKey:'demo',_svListRevision:1,estado:'borrador',tituloSolucion:'Inicial'};
 const button={isConnected:true,dataset:{}},title={value:'Intacto'},notes=[];
 const header={querySelector:()=>button,contains:b=>b===button};
 const c={document:{querySelector:()=>null,getElementById:key=>({'ppto-acciones-header':header,'pp-titulo-solucion':title})[key]||null},
  currentUserUid:'demo',currentRole:'admin',fbAuth:{currentUser:{uid:'demo'}},PERMISOS_ROLES:{admin:{indiceRevision:1}},
  fbDB:{},isAuthenticated:true,location:{hash:'#/presupuesto'},pptoActualId:p.fbKey,pptoData:[p],p,
  escapeHTML:String,botonImagenComprobante:()=>'',permisoModulo:()=>true,tienePermiso:()=>true,
  toggleImagenComprobante(){},notify:m=>notes.push(m),opened:0,abrirNuevoPresupuesto(){c.opened++;},
  iaMarcarPresupuesto(){},_svResolverClienteRegistro:()=>null,actualizarAccesoVentasClientePpto(){},
  mostrarDomicilioOperacionSeleccionado(){},pptoCargarItemsEnEditor(){}};
 c.window=c;
 load(c,['buscarPptoPorRef','pptoPuedeEditar','puedeEditarPresupuestoPermiso','_pptoContextoVista','abrirEditorPpto']);
 const detail=functionSource('verPpto');
 vm.runInContext(detail.slice(detail.indexOf('var headerAcciones'),detail.indexOf('var productosAcciones')),c);
 const handler=header.innerHTML.match(/onclick="(abrirEditorPpto[^"]+)"/)[1];
 const click=vm.runInContext('(function(){return '+handler+'})',c).bind(button);
 return {c,p,button,title,notes,click};
}
for(const mode of ['actual','revisión','reemplazo','vínculo','rol','sesión','base','ficha','sin permiso','retirado','diferido']){
 test('Editar desde detalle de presupuesto · '+mode,()=>{
   const {c,p,button,title,click}=fixture();
   if(mode==='revisión')p._svListRevision++;
   if(mode==='reemplazo')c.pptoData=[{...p,tituloSolucion:'Otro'}];
   if(mode==='vínculo')p.ventaFbKey='venta-demo';
   if(mode==='rol')c.PERMISOS_ROLES.admin.indiceRevision++;
   if(mode==='sesión')c.fbAuth.currentUser={uid:'demo'};
   if(mode==='base')c.fbDB={};
   if(mode==='ficha')c.pptoActualId='otra';
   if(mode==='sin permiso')c.tienePermiso=()=>false;
   if(mode==='retirado')button.isConnected=false;
   if(mode==='diferido'){
     let resume;
     c.SV_BUDGET_NOTICES_LOCAL=true;
     c._svBudgetNoticeDetailHost={needsFormData:()=>!resume,enterForm:(id,fn)=>{resume=fn;},ownsPointView:()=>false};
     click();p._svListRevision++;resume();
   }else click();
   assert.equal(c.opened,Number(mode==='actual'));
   assert.equal(title.value,mode==='actual'?'Inicial':'Intacto');
   assert.equal(c._pptoEditorBase?.fbKey,mode==='actual'?'demo':undefined);
 });
}
