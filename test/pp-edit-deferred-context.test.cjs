'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {load,functionSource}=require('./helpers/app-functions.cjs');
const Runtime=require('../js/core/dashboard-budget-notice-detail-proposal');
const fixtureSource=fs.readFileSync(require.resolve('./dashboard-budget-notice-detail-runtime.test.cjs'),'utf8');
const {fixture,deferred}=new Function('Runtime',fixtureSource.slice(fixtureSource.indexOf('function deferred()'),fixtureSource.indexOf("test('functional helper"))+'\nreturn {fixture,deferred};')(Runtime);
const detail=functionSource('verPpto');
async function setup(migrate){
  const f=fixture(),c=f.root,doc=c.document,ready=deferred();
  f.ctx.role='administrativo';
  const p={fbKey:'key',id:'PP-DEMO',estado:'borrador',tituloSolucion:'Inicial',_svListRevision:1,
    audit:{hist:{usuario:'demo',tipo:'alta'}},items:migrate?[]:[{qty:1},{qty:2}]};
  f.setRead(async()=>({record:p}));
  const button={isConnected:true},header=doc.getElementById('ppto-acciones-header'),body=doc.getElementById('ppto-det-items');
  header.querySelector=()=>migrate?null:button;
  body.querySelector=()=>button;
  header.contains=b=>!migrate&&b===button;
  body.contains=b=>migrate&&b===button;
  button.matches=()=>migrate;
  doc.getElementById('ppto-detalle-view').querySelector=()=>null;
  const title=doc.getElementById('pp-titulo-solucion');title.value='Intacto';
  doc.getElementById('pp-descuento').removeAttribute=()=>{};
  let opens=0;
  Object.assign(c,{window:c,p,mostrarComparacion:false,items:p.items,itemsBody:body,currentRole:f.ctx.role,fbDB:f.ctx.db,fbAuth:f.ctx.auth,
    currentUserUid:'u',isAuthenticated:true,PERMISOS_ROLES:{administrativo:{indiceRevision:7}},location:{hash:'#/presupuesto'},
    botonImagenComprobante:()=>'',tienePermiso:k=>k==='presupuestos.editar',svCargarDatosDePaginaActual(){},
    toggleImagenComprobante(){},abrirNuevoPresupuesto(){opens++;},iaMarcarPresupuesto(){},_svResolverClienteRegistro:()=>null,
    actualizarAccesoVentasClientePpto(){},mostrarDomicilioOperacionSeleccionado(){},pptoCargarItemsEnEditor(){}});
  c.SVDataReadiness.waitForPage=()=>ready.promise;
  load(c,['buscarPptoPorRef','pptoPuedeEditar','puedeEditarPresupuestoPermiso','_pptoContextoVista','abrirEditorPpto','editarPptoParaMigrar','pptoNumeroGuardado']);
  const {source}=require('./helpers/active-app').readActiveApp();
  const start=source.indexOf('  function beforeEdit(key,');
  const stop=source.indexOf('  function begin(origin)',start);
  const make=vm.runInContext('(function(by,detail,position,_svElementoVisible){'+source.slice(start,stop)+';return beforeEdit;})',c);
  c.SVBudgetLevels={beforeEdit:make(k=>doc.getElementById(k),{key:'key'},b=>b,()=>true),begin:origin=>{c.returnFocus=origin?.selector;}};
  assert.equal(await f.host.open('key'),true);
  vm.runInContext(detail.slice(detail.indexOf('var headerAcciones'),detail.indexOf('var productosAcciones')),c);
  if(migrate)vm.runInContext(detail.slice(detail.indexOf('itemsBody.innerHTML = items.length'),detail.indexOf('var puedeVerMargenPpto =')),c);
  const handler=(migrate?body:header).innerHTML.match(/onclick="((?:editarPptoParaMigrar|abrirEditorPpto)[^"]+)"/)[1];
  const click=vm.runInContext('(function(){return '+handler+'})',c).bind(button);
  return {c,p,title,ready,click,opens:()=>opens,host:f.host};
}
for(const migrate of [false,true])for(const mode of ['vigente','orden','revision','audit','otra','permiso','base','vinculo','retirado']){
  test((migrate?'Sin ítems':'Cabecera')+' · carga diferida '+mode,async()=>{
    const f=await setup(migrate),{c,p}=f,task=f.click();
    assert.equal(f.opens(),0);
    if(mode==='orden'){const audit=p.audit;delete p.audit;p.audit={hist:{tipo:'alta',usuario:'demo'}};const id=p.id;delete p.id;p.id=id;}
    if(mode==='revision')p._svListRevision++;
    if(mode==='audit')p.audit.hist.usuario='otro';
    if(mode==='otra')c.pptoActualId='otra';
    if(mode==='permiso')c.tienePermiso=()=>false;
    if(mode==='base')c.fbDB={};
    if(mode==='vinculo')p.ventaFbKey='otra';
    if(mode==='retirado')c.fbAuth.currentUser={uid:'u'};
    const ok=['vigente','orden'].includes(mode);
    f.ready.resolve();
    assert.equal(await task,ok);
    assert.equal(f.opens(),Number(ok));
    if(ok)assert.equal(c.returnFocus,migrate?'#ppto-det-items button[onclick^="editarPptoParaMigrar"]':'#ppto-acciones-header button[onclick^="abrirEditorPpto"]');
    assert.equal(f.title.value,ok?'Inicial':'Intacto');
    if(!ok&&mode!=='retirado')assert.equal(f.host.needsFormData('key'),true);
  });
}
test('Reordenar renglones sí cambia el documento',async()=>{
  const f=await setup(false),task=f.click();f.p.items.reverse();f.ready.resolve();
  assert.equal(await task,false);assert.equal(f.opens(),0);
});
test('El rechazo no deja el formulario listo ni impide un intento válido posterior',async()=>{
  const f=await setup(true),task=f.click();
  f.c.tienePermiso=()=>false;f.ready.resolve();
  assert.equal(await task,false);
  f.c.tienePermiso=k=>k==='presupuestos.editar';
  assert.equal(await f.click(),true);
  assert.equal(f.opens(),1);
});
for(const migrate of [true,false])for(const mode of ['teclado','otro control','obsoleto']){
 test((migrate?'Sin ítems':'Cabecera')+' · foco diferido '+mode,async()=>{
  const f=await setup(migrate),doc=f.c.document;
  const other={};doc.activeElement=doc.body={};
  let focusCalls=0;
  f.title.focus=opts=>{assert.equal(opts.preventScroll,true);focusCalls++;doc.activeElement=f.title;};
  const task=f.click();
  if(mode==='otro control')doc.activeElement=other;
  if(mode==='obsoleto')f.p._svListRevision++;
  f.ready.resolve();
  assert.equal(await task,mode!=='obsoleto');
  assert.equal(focusCalls,mode==='teclado'?1:0);
  assert.equal(doc.activeElement,mode==='teclado'?f.title:mode==='otro control'?other:doc.body);
 });
}
