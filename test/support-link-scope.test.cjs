'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {source}=require('./helpers/active-app').readActiveApp(),{load}=require('./helpers/app-functions.cjs');
function fixture(role,relation='asignado'){
 const nodes={},calls=[],opened=[],notes=[],doc=new EventTarget();
 let page='soporte',respond,started;
 const received=new Promise(r=>started=r);
 function by(id){if(id==='sp-modal-evidencia')return null;return nodes[id]??={style:{},dataset:{},classList:{contains:k=>k==='active'&&id==='page-'+page},replaceChildren(){this.cleared=true}};}
 Object.assign(doc,{hidden:false,getElementById:by,querySelector:q=>q==='.page.active'?{id:'page-'+page}:null});
 const actor={uid:'u'},ticket={estado:'ot_activa',otKey:'ot1',ventaKey:'sale1',ventaId:'V-TEST',creadoPorUid:relation==='creador'?'u':'x',asignadoUid:relation==='asignado'?'u':'x'};
 const c={document:doc,SP_DATA:{r:ticket},SP_ESTADOS:{nuevo:{label:'Nuevo'}},otData:[{fbKey:'ot1',id:'OT-DEMO',ventaKey:'sale1',asignadoUid:ticket.asignadoUid}],
 currentUserUid:'u',currentRole:role,fbAuth:{currentUser:actor},fbDB:{},isAuthenticated:true,navigator:{onLine:true},location:{hash:'#/soporte'},
 SISVENTAS_FUNCTIONS:{cotizadorProveedor:'fixture'},notify:m=>notes.push(m),escapeHTML:String,_svResolverClienteDocumento:()=>null,spRenderAcciones(){},
 showPage:id=>{c._svSolicitudFichaRevision=(c._svSolicitudFichaRevision||0)+1;if(c.permisoModulo(id))page=id},verVenta:key=>opened.push(key),verOT:key=>opened.push(key),_svRememberOTListReturn(){},_svAperturaOTToken:0,
 SVCommercialOwnership:{request:(domain,path)=>{calls.push([domain,path]);started();return new Promise((ok,no)=>respond=e=>e?no(e):ok({record:{fbKey:'sale1',id:'V-TEST'}}))}},
 SVCommercialPagesReader:{create:({detailRead})=>({reset(){},async detail(type,key){await detailRead();return {summary:{key,totalCents:100,paidCents:0,balanceCents:100}}}})}};
 c.window=c;vm.createContext(c);
 for(const [name,end] of [['PERMISOS_DEFAULT','\n};'],['TODOS_MODULOS','\n];']]){
 const i=source.indexOf('var '+name+' =');a.ok(i>0);vm.runInContext(source.slice(i,source.indexOf(end,i)+end.length),c);}
 c.PERMISOS_ROLES=structuredClone(c.PERMISOS_DEFAULT);
 for(const file of ['access-control','domain-read-policy','postventa-demand-proposal'])vm.runInContext(fs.readFileSync('js/core/'+file+'.js','utf8'),c);
 load(c,['svCapturarContextoOperacion','permisoModulo','esAdmin','rolActualNormalizado','esModuloNuevoSinRegistro','svPuedeLeerDominio','spAbrirModal','spCerrarModal','spLimpiarAdjunto','spFormatFecha','_buscarOTCanonicaPorClave','spVerVenta','spVerOT','svNavegarDirecto','abrirOTConCarga']);
 c.spAbrirModal('r');
 return {c,by,notes,opened,calls,received,answer:e=>respond(e)};
}
for(const role of ['admin','administrativo','vendedor','tecnico_vendedor','tecnico'])for(const relation of ['creador','asignado'])test(role+' '+relation,async()=>{
 const f=fixture(role,relation),html=f.by('sp-modal-ot-link').innerHTML;
 a.match(html,/Ver OT OT-DEMO/);if(role==='tecnico')a.doesNotMatch(html,/spVerVenta|spRepararVinculoVenta/);else a.match(html,/Ver venta V-TEST/);a.equal(f.calls.length,0);
 const job=f.c.spVerVenta();
 if(role==='tecnico'){await job;a.match(f.notes[0],/rol/);a.equal(f.calls.length,0);return}
 await f.received;a.deepEqual(f.calls,[['ventas','registro/sale1']]);
 const denied=relation==='asignado'&&role!=='admin';
 f.answer(denied?Object.assign(Error('Registro no disponible'),{status:404}):null);await job;
 a.deepEqual(f.opened,denied?[]:['sale1']);if(denied)a.deepEqual(f.notes,['Registro no disponible']);
});
for(const mode of ['actor','base','rol','reclamo','evento'])test('Venta pendiente '+mode,async()=>{
 const f=fixture('admin'),job=f.c.spVerVenta();await f.received;
 if(mode==='actor')f.c.fbAuth.currentUser={uid:'otro'};
 if(mode==='base')f.c.fbDB={};
 if(mode==='rol')f.c.currentRole='tecnico';
 if(mode==='reclamo')f.c.SP_MODAL_KEY='otro';
 if(mode==='evento')f.c.document.dispatchEvent(new Event('sisventas:session-ended'));
 f.answer();await job;a.deepEqual(f.opened,[]);a.deepEqual(f.notes,[]);
});
for(const mode of ['vigente','sesión','rol','base','revision','salida','regreso','revocado'])test('OT antes de ejecutar el cargador: '+mode,async()=>{
 const f=fixture('tecnico'),c=f.c;
 c.document.body={appendChild(){}};
 c.document.createElement=()=>({setAttribute(){},querySelector(){return {}}});
 Object.assign(c,{setTimeout,requestAnimationFrame:setImmediate});
 vm.runInContext(fs.readFileSync('js/core/loading-indicator.js','utf8'),c);
 let job;const open=c.abrirOTConCarga;c.abrirOTConCarga=(...args)=>job=open(...args);
 c.spVerOT('ot1');a.ok(job);a.deepEqual(f.opened,[]);
 if(mode==='sesión'){c.currentUserUid='otro';c.fbAuth.currentUser={uid:'otro'};c.document.dispatchEvent(new Event('sisventas:session-ended'));}
 if(mode==='rol'){c.currentRole='vendedor';c.document.dispatchEvent(new Event('sisventas:role-changed'));}
 if(mode==='base')c.fbDB={};
 if(mode==='revision')c.PERMISOS_ROLES.tecnico.indiceRevision=2;
 if(mode==='salida')c.showPage('soporte');
 if(mode==='regreso'){c.showPage('soporte');c.showPage('ordentrabajo');}
 if(mode==='revocado')c.PERMISOS_ROLES.tecnico.bloqueados.push('ordentrabajo');
 await job;a.deepEqual(f.notes,[]);a.deepEqual(f.opened,mode==='vigente'?['ot1']:[]);
});
for(const role of ['admin','administrativo','vendedor','tecnico_vendedor','tecnico'])test('Destino OT permitido por configuración inicial '+role,()=>{
 const f=fixture(role);a.equal(f.c.permisoModulo('ordentrabajo'),true);a.equal(f.c.svPuedeLeerDominio('ordenesTrabajo'),true);
});
test('Estado sin referencias, y OT no localizada con referencia pendiente',()=>{
 const f=fixture('admin');f.c.SP_DATA.r={estado:'nuevo'};f.c.spAbrirModal('r');
 a.equal(f.by('sp-modal-ot-link').textContent,'Sin OT ni venta vinculadas');
 f.c.SP_DATA.r.otKey='missing';f.c.spAbrirModal('r');
 a.match(f.by('sp-modal-ot-link').innerHTML,/Vínculo de OT roto/);a.deepEqual(f.calls,[]);
});
test('Técnico con detalle autorizado puede abrir y volver al mismo reclamo sin releer',async()=>{
 const f=fixture('tecnico'),c=f.c;
 c.PERMISOS_ROLES.tecnico.bloqueados=c.PERMISOS_ROLES.tecnico.bloqueados.filter(k=>k!=='detalle');
 c.spAbrirModal('r');a.match(f.by('sp-modal-ot-link').innerHTML,/Ver venta V-TEST/);
 const job=c.spVerVenta();await f.received;f.answer();a.equal(await job,true);a.equal(c.SP_MODAL_KEY,null);
 a.equal(c.SVPostventaDemand.back(),true);a.equal(c.SP_MODAL_KEY,'r');a.equal(f.by('sp-modal').style.display,'flex');a.equal(f.calls.length,1);
});
test('Detalle bloqueado aunque el rol lea ventas por otro módulo',()=>{
 const f=fixture('vendedor');f.c.PERMISOS_ROLES.vendedor.bloqueados.push('detalle');
 f.c.spAbrirModal('r');a.doesNotMatch(f.by('sp-modal-ot-link').innerHTML,/spVerVenta|spRepararVinculoVenta/);
});
test('Sin acceso a OT el reclamo queda abierto',()=>{
 const f=fixture('admin');f.c.PERMISOS_ROLES.admin.bloqueados.push('ordentrabajo');
 f.c.spVerOT('ot1');a.equal(f.c.SP_MODAL_KEY,'r');a.deepEqual(f.opened,[]);
});
function fromClaim(role){
 const f=fixture(role),{c}=f;
 Object.assign(c,{SisVentas:{carga:{ejecutar:async(_,fn)=>fn()}},CustomEvent:Event,
  _block(){},_hide(){},renderOTTabla(){},_svRestoreOTListReturn(){},
  verOT:key=>{c.otActualId=key;f.opened.push(key)}});
 load(c,['volverListaOT','volverDesdeDetalleOT']);
 c.otData[0].reclamoKey='r';
 c.SP_DATA.r.id='R-1';
 c.SP_DATA.other={...c.SP_DATA.r,id:'R-2'};
 c.spVerOT('ot1');
 a.equal(c.otActualId,'ot1');a.equal(c.SP_MODAL_KEY,null);
 return f;
}
for(const role of ['admin','tecnico'])test('Volver desde OT recupera sólo el reclamo de partida '+role,()=>{
 const {c,by,calls}=fromClaim(role);
 c.volverDesdeDetalleOT();
 a.ok(by('page-soporte').classList.contains('active'));
 a.equal(c.SP_MODAL_KEY,'r');a.equal(by('sp-modal').style.display,'flex');
 a.equal(c.otActualId,null);a.deepEqual(calls,[]);
});
for(const [reason,change] of Object.entries({
 actor:c=>c.fbAuth.currentUser={uid:'u'},base:c=>c.fbDB={},rol:c=>c.currentRole='tecnico',
 permiso:c=>c.PERMISOS_ROLES.admin.bloqueados.push('soporte'),
 revision:c=>c.PERMISOS_ROLES.admin.indiceRevision=99,
 ficha:c=>c.otActualId='ot2',otraApertura:c=>c._svAperturaOTToken++,
 eliminado:c=>delete c.SP_DATA.r,vinculo:c=>c.SP_DATA.r.otKey='ot2',
 inverso:c=>c.otData[0].reclamoKey='other',reemplazo:c=>c.SP_DATA.r=c.SP_DATA.other
}))test('OT no restaura reclamo obsoleto por '+reason,()=>{
 const {c}=fromClaim('admin');change(c);c.volverDesdeDetalleOT();a.equal(c.SP_MODAL_KEY,null);
});
for(const mode of ['vigente','otra ficha','sesión','vínculo','navegación'])test('Retorno con lectura puntual de reclamo: '+mode,async()=>{
 const {c}=fromClaim('admin');
 let finish,job;
 const reads=[],opened=[];
 c.SP_DATA.r._svListSummary=true;
 c.SisVentas.carga.ejecutar=(_,task)=>job=task();
 c.SVRecordLists={detail:(domain,key)=>{reads.push([domain,key]);return new Promise(resolve=>finish=resolve)},open:(domain,key)=>opened.push(key)};
 const start=source.indexOf(' const api=window.SVRecordLists;if(!api)return;',source.indexOf('// Point detail is prepared'));
 const end=source.indexOf(" wrap('verOT'",start);
 a.ok(start>0&&end>start);
 vm.runInContext("(function(){"+source.slice(start,end)+"wrap('spAbrirModal','reclamos');})();",c);
 c.volverDesdeDetalleOT();
 a.deepEqual(reads,[['reclamos','r']]);
 if(mode==='otra ficha'){c.spAbrirModal('other');c.spCerrarModal();}
 if(mode==='sesión')c._svOperacionesSesionEpoch=1;
 if(mode==='navegación')c.showPage('ordentrabajo');
 finish({...c.SP_DATA.r,_svListSummary:false,otKey:mode==='vínculo'?'otro':'ot1'});
 await job;
 a.equal(c.SP_MODAL_KEY,mode==='vigente'?'r':null);
 a.deepEqual(opened,mode==='vigente'?['r']:[]);
 a.equal(c.SP_DATA.r._svListSummary,mode!=='vigente');
});
