'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {readActiveApp}=require('./helpers/active-app');
const {source,index}=readActiveApp();
const {load}=require('./helpers/app-functions.cjs');
const {createDocument}=require('./helpers/exterior-tabs-dom.cjs');
const tick=()=>new Promise(r=>setImmediate(r));
function fixture(){
 const doc=createDocument(),by=id=>doc.getElementById(id),calls=[],moves=[];
 doc.readyState='loading';
 doc.body.innerHTML='<div id="page-dashboard"></div><div class="page active" id="page-presupuesto"><div id="ppto-list-view"><input id="ppto-buscar"><select id="filtro-estado-ppto"></select><input id="ppto-mostrar-vencidos"><table id="ppto-tabla"><tbody id="ppto-tbody-main"></tbody></table></div><div id="ppto-detalle-view"><div id="ppto-acciones-header"></div><div id="buttons"></div></div><div id="ppto-form-view"><input id="pp-titulo-solucion"><input id="pp-descuento"><input id="pp-cli"><table><tbody id="pp-body"><tr><td><input id="qty"></td></tr></tbody></table></div></div>';
 const page=by('page-presupuesto'),form=by('ppto-form-view'),detail=by('ppto-detalle-view'),list=by('ppto-list-view'),tbody=by('ppto-tbody-main'),search=by('ppto-buscar'),filter=by('filtro-estado-ppto'),title=by('pp-titulo-solucion');
 tbody.replaceChildren=()=>{tbody.innerHTML=''};
 by('ppto-acciones-header').contains=el=>el?.parentElement===by('ppto-acciones-header');
 for(const n of [page,list,detail])Object.assign(n,{scrollHeight:2200,clientHeight:400,scrollTop:0,scrollLeft:0});
 search.value='P-QA';filter.value='borrador';by('ppto-mostrar-vencidos').type='checkbox';
 const record={id:'P-QA-11',fbKey:'key11',cliente:'Ficticio',tituloSolucion:'Original',estado:'borrador',items:[{qty:3,punit:137,costoUnitarioCompra:37}]};
 const records=[{...record,fbKey:'other'},record],baseline=structuredClone(records);
 const row=()=>tbody.querySelector('[data-ppto-ref="key11"]'),edit=()=>by('buttons').querySelector('button');
 const show=id=>by(id).hidden=false,hide=id=>by(id).hidden=true;
 function render(){
  tbody.replaceChildren();
  for(const r of records){
   const tr=doc.createElement('tr');tr.dataset.pptoRef=r.fbKey;
   tr.getBoundingClientRect=()=>({top:800-list.scrollTop-page.scrollTop});tbody.appendChild(tr);
  }
 }
 const entries=[{}],history={get state(){return entries[this.at]},at:0,replaceState(s){entries[this.at]=s},pushState(s){entries[++this.at]=s},back(){this.go(-1)},go(n){moves.push(n)}};
 const c={document:doc,history,location:{hash:'#/dashboard',pathname:'/',search:''},currentUserUid:'u',currentRole:'admin',fbAuth:{currentUser:{uid:'u'}},fbDB:{app:{options:{databaseURL:"https://one.example.invalid"}}},PERMISOS_ROLES:{admin:{indiceRevision:1}},_svOperacionesSesionEpoch:1,
 _svHistorialPaginas:[],permisoModulo:k=>k==='presupuesto',isAuthenticated:true,_svAplicandoRuta:false,_svNavegandoAtras:false,
 _hide:hide,_block:show,requestAnimationFrame:fn=>fn(),getComputedStyle:n=>n.style,CustomEvent:class{constructor(type){this.type=type}},
 svDrafts:{leave:k=>calls.push('leave'),begin:k=>calls.push('begin')},svConfirm:async()=>false,
 toggleImagenComprobante(){},iaMarcarPresupuesto(){},puedeEditarPresupuestoPermiso:p=>p===record,
 pptoData:records,renderPptoTabla:render,pptoActualId:null,notify(){},_svResolverClienteRegistro:()=>null,
 actualizarAccesoVentasClientePpto(){},mostrarDomicilioOperacionSeleccionado(){},pptoNumeroGuardado:()=>0,
 pptoCargarItemsEnEditor(p){by('qty').value=String(p.items[0].qty)},calcPpTotales(){},
 abrirNuevoPresupuesto(){hide(list.id);hide(detail.id);show(form.id);c._pptoEditandoFbKey=null;page.scrollTop=0},
 verPpto(key){
  a.equal(key,'key11');calls.push('detail');c.SVBudgetLevels.showDetail(key);c.pptoActualId=key;
  hide(form.id);hide(list.id);show(detail.id);page.scrollTop=0;detail.scrollTop=0;
  by('buttons').innerHTML='<button data-ppto-accion="editar_ppto">Editar presupuesto</button>';
  edit().getBoundingClientRect=()=>({top:500-page.scrollTop-detail.scrollTop});
 },
 showPage(){a.fail('No debe abandonar el módulo')},fbUpdate(){a.fail('escritura')},fbSet(){a.fail('escritura')}};
 c.window=c;
 load(c,['volverAtrasSisVentas','svCapturarContextoOperacion','_svElementoVisible','_svPaginaDesdeRuta','_svAbrirRutaActual','buscarPptoPorRef','abrirEditorPpto','volverListaPpto']);
 vm.runInContext(fs.readFileSync('js/modules/navigation-back.js','utf8'),c);
 const i=source.indexOf('window.SVBudgetLevels = (function()');a.ok(i>0);
 vm.runInContext(source.slice(i,source.indexOf('\n})();',i)+6),c);
 c.SVBackNavigation.route('dashboard','/#/dashboard',false,false);
 c._svHistorialPaginas.push('dashboard');c.SVBackNavigation.route('presupuesto','/#/presupuesto',false,false);c.location.hash='#/presupuesto';
 hide(form.id);hide(detail.id);render();page.scrollTop=82;list.scrollTop=333;list.scrollLeft=46;
 c.verPpto(record.fbKey);page.scrollTop=60;detail.scrollTop=219;edit().focus();c.abrirEditorPpto('key11');
 function pop(n){history.at+=n;c.location.hash='#/'+history.state.sisventasPage;c._svAbrirRutaActual();c._svAbrirRutaActual()}
 return {doc,by,c,detail,form,list,page,row,edit,search,filter,title,records,baseline,calls,moves,pop};
}
test('botón interno → misma ficha → fila por clave con dos números iguales',()=>{
 const f=fixture();a.match(index,/id="ppto-form-view"[\s\S]{0,550}onclick="volverListaPpto\(\)"/);
 f.c.volverListaPpto();a.equal(f.doc.activeElement,f.edit());a.equal(f.page.scrollTop,60);a.equal(f.detail.scrollTop,219);a.ok(f.list.hidden);
 f.search.value='';f.filter.value='';f.list.scrollTop=f.list.scrollLeft=0;f.c.volverListaPpto();
 a.equal(f.doc.activeElement,f.row());a.equal(f.search.value,'P-QA');a.equal(f.filter.value,'borrador');
 a.deepEqual([f.page.scrollTop,f.list.scrollTop,f.list.scrollLeft],[82,333,46]);a.deepEqual(f.records,f.baseline);
 a.deepEqual(f.c._svHistorialPaginas,['dashboard']);a.equal(f.c._pptoEditandoFbKey,null);
});
test('POP y hashchange, cursor real vuelve a su entrada sin consumir el origen',async()=>{
 const f=fixture();for(const target of [f.edit,f.row]){
  f.pop(-1);await tick();a.equal(f.moves.shift(),1);f.pop(1);a.equal(f.doc.activeElement,target());a.deepEqual(f.moves,[]);
  a.deepEqual(f.c._svHistorialPaginas,['dashboard']);
 }
});
test('sucio: cancelar, doble pulsación y aceptar sin duplicar salida',async()=>{
 const f=fixture();f.title.value='Sin guardar';let resolve,n=0;f.c.svConfirm=()=>{n++;return new Promise(r=>resolve=r)};
 const first=f.c.volverListaPpto();a.equal(f.c.volverListaPpto(),false);resolve(false);await first;
 a.equal(n,1);a.ok(!f.form.hidden);a.equal(f.title.value,'Sin guardar');a.equal(f.c._pptoEditandoFbKey,'key11');
 const again=f.c.volverListaPpto();resolve(true);await again;a.equal(n,2);a.equal(f.doc.activeElement,f.edit());a.deepEqual(f.records,f.baseline);
});
for(const [label,action] of Object.entries({actor:f=>f.c.currentUserUid='otro',role:f=>f.c.currentRole='otro',database:f=>f.c.fbDB={},revision:f=>f.c.PERMISOS_ROLES.admin.indiceRevision++})){
 test('confirmación tardía con cambio de '+label,async()=>{
  const f=fixture();f.by('qty').value='5';let resolve;f.c.svConfirm=()=>new Promise(r=>resolve=r);
  const pending=f.c.volverListaPpto();action(f);resolve(true);await pending;
  a.ok(f.form.hidden&&f.detail.hidden);a.equal(f.row(),null);a.equal(f.c._pptoEditorBase,null);a.deepEqual(f.records,f.baseline);
 });
}
test('guardado en curso no se interrumpe; éxito explícito conserva destino de lista',()=>{
 const f=fixture();f.c._pptoGuardadoEnCurso=true;a.equal(f.c.volverListaPpto(),false);a.ok(!f.form.hidden);
 f.c.volverListaPpto(true);a.ok(!f.list.hidden&&f.detail.hidden&&f.form.hidden);a.deepEqual(f.records,f.baseline);
});
test('registerLevel comparte retorno con Volver y conserva el detalle tras doble pulsación',async()=>{
 const f=fixture(),c=f.c;let resolve,count=0;
 f.title.value='Cambio';c.svConfirm=()=>{count++;return new Promise(r=>resolve=r)};
 for(const ok of [false,true]){
  a.equal(c.volverAtrasSisVentas(),true);a.equal(c.volverAtrasSisVentas(),true);
  a.equal(c.volverListaPpto(),false);resolve(ok);await tick();
  a.equal(f.form.hidden,ok);a.equal(f.detail.hidden,!ok);a.ok(f.list.hidden);
 }
 a.equal(count,2);a.equal(f.doc.activeElement,f.edit());
 a.equal(c.volverAtrasSisVentas(),true);a.equal(f.doc.activeElement,f.row());
 a.equal(c.SVBackNavigation.consumeLevel(),false);a.deepEqual(f.records,f.baseline);
});
test('un cambio posterior invalida el descarte y el cursor no consume la vista',async()=>{
 const f=fixture();let resolve;f.title.value='Borrador';
 f.c.svConfirm=()=>new Promise(r=>resolve=r);
 f.c.volverAtrasSisVentas();f.title.value='Otro cambio';resolve(true);await tick();
 a.equal(f.title.value,'Otro cambio');a.ok(!f.form.hidden);a.deepEqual(f.records,f.baseline);
 f.c.svConfirm=async()=>true;f.c.volverAtrasSisVentas();await tick();a.equal(f.doc.activeElement,f.edit());
});

test('El cambio de URL en la misma instancia impide cerrar sobre otra base',async()=>{
 const f=fixture();let done;
 f.title.value='pendiente';f.c.svConfirm=()=>new Promise(resolve=>done=resolve);
 const request=f.c.volverListaPpto();f.c.fbDB.app.options.databaseURL='https://two.example.invalid';
 done(true);await request;
 a.ok(f.form.hidden&&f.detail.hidden);a.equal(f.c._pptoEditorBase,null);
 a.equal(f.row(),null);a.deepEqual(f.records,f.baseline);
});
test('El número automático de solo lectura no ensucia el presupuesto',async()=>{
 const f=fixture();let calls=0;
 const preview=f.doc.createElement('input');preview.id='pp-numero';preview.readOnly=true;preview.value='125';f.form.appendChild(preview);
 f.c.svConfirm=async()=>{calls++;return false;};await f.c.volverListaPpto();
 a.equal(calls,0);a.equal(f.doc.activeElement,f.edit());a.deepEqual(f.records,f.baseline);
});
for(const mode of ['misma fila','filtrada','oculta','otra página','otra sesión','foco nuevo']){
 test('Guardado confirmado · '+mode,()=>{
  const f=fixture(),{c,doc}=f,button=doc.createElement('button');
  f.form.appendChild(button);button.focus();
  const original=c.renderPptoTabla;
  c.renderPptoTabla=()=>{
   original();
   if(mode==='filtrada')f.row().remove();
   if(mode==='oculta')f.row().hidden=true;
   if(mode==='otra página')f.page.classList.remove('active');
   if(mode==='otra sesión')c.currentUserUid='otro';
   if(mode==='foco nuevo')f.filter.focus();
  };
  f.list.scrollTop=0;f.list.scrollLeft=0;
  f.filter.value='';f.search.value='nuevo';
  c._pptoGuardadoEnCurso=true;
  c._pptoEditandoFbKey=c._pptoEditandoId=c._pptoEditorBase=null;
  c.volverListaPpto(true);
  a.ok(!f.list.hidden&&f.form.hidden&&f.detail.hidden);
  a.equal(f.search.value,'nuevo');a.equal(f.filter.value,'');
  a.deepEqual(f.records,f.baseline);
  if(mode==='otra página'||mode==='otra sesión'){
   a.notEqual(doc.activeElement,f.row());a.notEqual(doc.activeElement,f.search);return;
  }
  if(mode==='foco nuevo'){a.equal(doc.activeElement,f.filter);return;}
  const target=mode==='misma fila'?f.row():f.search;
  a.ok(doc.activeElement===target,'El foco debe volver a la fila por clave o al buscador visible');
  a.deepEqual([f.page.scrollTop,f.list.scrollTop,f.list.scrollLeft],[82,333,46]);
 });
}
