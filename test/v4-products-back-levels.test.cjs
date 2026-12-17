'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {load}=require('./helpers/app-functions.cjs');
const {createDocument}=require('./helpers/exterior-tabs-dom.cjs');
function fixture(){
 const doc=createDocument();
 doc.body.innerHTML='<div class="content"><div id="prod-list-view"><input id="prod-search"><select id="filter"></select><div class="prod-table-wrap"><div data-pid="p"><button class="sv-grid-actions-trigger"></button><div class="sv-grid-actions-menu"><button class="sv-grid-actions-item"></button></div></div></div></div><div id="prod-detail-view"><button class="product-hero-edit"></button></div><div id="prod-form-view"></div></div>';
 const by=id=>doc.getElementById(id),one=q=>doc.querySelector(q);
 const list=by('prod-list-view'),sheet=by('prod-detail-view'),table=one('.prod-table-wrap'),row=one('[data-pid]'),content=one('.content'),item=one('.sv-grid-actions-item'),menu=one('.sv-grid-actions-menu'),trigger=one('.sv-grid-actions-trigger'),edit=one('.product-hero-edit');
 for(const el of [list,sheet,row])el.contains=x=>!!x&&(x===el||el.querySelectorAll('*').includes(x));
 row.getBoundingClientRect=()=>({top:600-content.scrollTop-table.scrollTop});
 doc.scrollingElement=doc.body;doc.body.scrollTop=20;content.scrollTop=120;table.scrollTop=75;table.scrollLeft=12;
 by('prod-search').value='cable';by('filter').value='marca';
 const query=doc.querySelectorAll.bind(doc);doc.querySelectorAll=q=>q==='#prod-list-view [data-pid]'?[row]:query(q);
 let signature='ok',confirmed=0,opened=0,closed=0;
 const c={document:doc,currentUserUid:'demo',currentRole:'admin',fbAuth:{currentUser:{uid:'demo'}},fbDB:{},PERMISOS_ROLES:{admin:{indiceRevision:1}},getComputedStyle:el=>el.style,queueMicrotask,
 _prodMenuVigente:null,_prodAccionOrigen:null,_prodListaScrollEstado:null,_prodFichaScrollEstado:null,_prodVistaOrigen:'lista',_prodDetalleOrigen:'lista',_prodDetalleOrigenAntesForm:'lista',_prodRevisionRetorno:null,_auditoriaPreciosEstadoRetorno:null,
 editingProdId:'p',_cotizacionProductoActiva:false,_pfFirmaNavegacion:'ok',firmaNavegacionEditorProducto:()=>signature,svConfirm:async()=>{confirmed++;return false},_svReturnManualProductEditor:()=>false,_proveedoresEnFicha:null,
 cancelarCotizacionProductoEditor(){closed++},_hide:id=>by(id).hidden=true,_block:id=>by(id).hidden=false,actualizarStatProductos(){},verProducto(){opened++;sheet.hidden=false}};
 load(c,['svCapturarContextoOperacion','_svElementoVisible','_contenedorScrollProductos','_filaProductoLista','contextoRetornoProductos','capturarRetornoProductos','aplicarRetornoProductos','guardarScrollListaProductos','restaurarScrollListaProductos','cerrarAccionesProducto','cerrarDetalleProducto','cerrarFormProducto']);
 return {doc,c,by,list,sheet,content,table,item,menu,trigger,row,edit,dirty(){signature+='x'},counts:()=>[confirmed,opened,closed]};
}
test('ficha → lista conserva fila, página, tabla, búsqueda y filtro, una sola vez',async()=>{
 const {c,doc,content,table,by,row,list}=fixture();c.guardarScrollListaProductos('p');list.hidden=true;
 doc.body.scrollTop=content.scrollTop=table.scrollTop=table.scrollLeft=0;
 c.cerrarDetalleProducto();await Promise.resolve();
 assert.deepEqual([doc.body.scrollTop,content.scrollTop,table.scrollTop,table.scrollLeft],[20,120,75,12]);assert.equal(doc.activeElement,row);
 assert.equal(by('prod-search').value,'cable');assert.equal(by('filter').value,'marca');
 content.scrollTop=6;c.restaurarScrollListaProductos();await Promise.resolve();assert.equal(content.scrollTop,6);
});
test('edición iniciada en Acciones regresa al mismo ítem, luego al disparador, sin reejecutarlo',async()=>{
 const {c,item,menu,doc,trigger,list}=fixture();let sends=0;item.addEventListener('click',()=>sends++);item.focus();
 c.guardarScrollListaProductos('p');list.hidden=true;await c.cerrarFormProducto();
 assert.ok(menu.classList.contains('abierto'));assert.equal(doc.activeElement,item);
 assert.equal(c.cerrarAccionesProducto(),true);assert.equal(trigger.getAttribute('aria-expanded'),'false');assert.equal(doc.activeElement,trigger);
 assert.equal(c.cerrarAccionesProducto(),false);assert.equal(sends,0);
});
test('edición desde ficha vuelve sólo a ficha y restaura foco sin consumir la lista',async()=>{
 const {c,list,sheet,content,edit,doc,counts}=fixture();c.guardarScrollListaProductos('p');list.hidden=true;
 content.scrollTop=240;edit.focus();c._prodVistaOrigen='detalle';c._prodFichaScrollEstado=c.capturarRetornoProductos(sheet,'p');sheet.hidden=true;content.scrollTop=0;
 await c.cerrarFormProducto();assert.equal(doc.activeElement,edit);assert.equal(content.scrollTop,240);assert.equal(list.hidden,true);assert.deepEqual(counts(),[0,1,1]);assert.ok(c._prodListaScrollEstado);
});
for(const [name,change] of Object.entries({uid:c=>c.currentUserUid='otro',base:c=>c.fbDB={},rol:c=>c.currentRole='otro',revision:c=>c.PERMISOS_ROLES.admin.indiceRevision++,sesion:c=>c._svOperacionesSesionEpoch=1,edicion:(_,f)=>f.dirty()})){
 test('descartar diferido se invalida ante cambio de '+name,async()=>{
 const f=fixture(),{c,counts}=f;f.dirty();let resolve,n=0;c.svConfirm=()=>{n++;return new Promise(r=>resolve=r)};
 const pending=c.cerrarFormProducto();assert.equal(await c.cerrarFormProducto(),false);change(c,f);resolve(true);assert.equal(await pending,false);
 assert.equal(n,1);assert.deepEqual(counts(),[0,0,0]);
 });
}
test('cancelar descarte conserva el editor',async()=>{const f=fixture();f.dirty();assert.equal(await f.c.cerrarFormProducto(),false);assert.deepEqual(f.counts(),[1,0,0]);});
test('cambiar base antes de consumir el retorno no enfoca ni desplaza',async()=>{
 const {c,doc,content}=fixture();c.guardarScrollListaProductos('p');content.scrollTop=0;c.restaurarScrollListaProductos();c.fbDB={};await Promise.resolve();
 assert.equal(content.scrollTop,0);assert.notEqual(doc.activeElement?.dataset?.pid,'p');
});

function cursorProductos(){
 const fs=require('node:fs'),vm=require('node:vm'),{functionSource}=require('./helpers/app-functions.cjs');
 const f=fixture(),{doc,c,by,list,sheet,edit,content}=f,form=by('prod-form-view');
 const page={id:'page-productos',querySelectorAll:()=>[]},one=doc.querySelector.bind(doc),get=doc.getElementById.bind(doc);
 doc.querySelector=q=>q==='.page.active'?page:one(q);
 doc.getElementById=id=>id==='page-productos'||id==='page-dashboard'?page:get(id);
 doc.readyState='loading';
 const entries=[{state:{},hash:'#/dashboard'}],moves=[],events={};let pos=0;
 const location={hash:'#/dashboard',pathname:'/local',search:''};
 const history={get state(){return entries[pos].state},go:d=>moves.push(d),back(){this.go(-1)},
  replaceState(state,_,url){entries[pos]={state,hash:location.hash=url.slice(url.indexOf('#'))}},
  pushState(state,_,url){pos++;this.replaceState(state,_,url)}};
 Object.assign(c,{location,history,isAuthenticated:true,requestAnimationFrame:fn=>fn(),_svHistorialPaginas:['dashboard'],
  _svAplicandoRuta:false,_svNavegandoAtras:false,_svEjecutandoRetornoLocal:false,permisoModulo:()=>true,
  _svGuardarHistorialPaginas(){},showPage(){throw Error('salida inesperada')},prodData:{p:{fbKey:'p'}},restaurarBotonGuardarProducto(){}});
 load(c,['registrarNivelProducto','volverAtrasSisVentas','_svActualizarRuta','_svPaginaDesdeRuta','_svAbrirRutaActual']);
 const app=require('./helpers/active-app').readActiveApp().source;
 const start=app.indexOf("document.addEventListener('keydown'",app.indexOf('function volverAtrasSisVentas()'));
 doc.addEventListener=(k,fn)=>events[k]=fn;
 vm.runInContext(fs.readFileSync('js/modules/navigation-back.js','utf8')+'\n'+app.slice(start,app.indexOf('}, true);',start)+9),c);
 c._svActualizarRuta('productos',false);
 function step(){
  assert.ok(moves.length);pos+=moves.shift();location.hash=entries[pos].hash;
  c._svAbrirRutaActual();c._svAbrirRutaActual();
 }
 function press(mode){
  if(mode==='native'){history.back();step();step()}
  else if(mode==='esc')events.keydown({key:'Escape',preventDefault(){},stopImmediatePropagation(){}});
  else c.volverAtrasSisVentas();
 }
 const detail=functionSource('verProducto').split('  actualizarStatProductoActual(p);')[0];
 vm.runInContext(detail+'\n}',c);
 const editor=functionSource('abrirFormProducto');
 const mount=editor.slice(0,editor.indexOf('  cancelarCotizacionProductoEditor();'))+
  "  _hide('prod-list-view');_hide('prod-detail-view');_block('prod-form-view');\n"+
  editor.slice(editor.indexOf('  _pfFirmaNavegacion ='),editor.indexOf('  var navegables='))+'\n}';
 vm.runInContext(mount,c);
 sheet.hidden=form.hidden=true;
 c.verProducto('p');content.scrollTop=240;edit.focus();c.abrirFormProducto('p');content.scrollTop=0;
 return {...f,form,press,entries,moves,location};
}
const settle=()=>new Promise(r=>setImmediate(r));
for(const mode of ['native','esc','arrow'])test('Productos con cursor real, cancelar y salir por nivel '+mode,async()=>{
 const f=cursorProductos(),{c,form,list,sheet,content,doc,edit,row,table,by}=f;
 f.dirty();let answer,n=0;c.svConfirm=()=>{n++;return new Promise(r=>answer=r)};
 f.press(mode);f.press('arrow');assert.equal(n,1);answer(false);await settle();
 assert.equal(form.hidden,false);assert.equal(f.location.hash,'#/productos');assert.equal(f.counts()[2],0);
 f.press(mode);answer(true);await settle();
 assert.equal(n,2);assert.equal(form.hidden,true);assert.equal(sheet.hidden,false);assert.equal(list.hidden,true);
 assert.equal(content.scrollTop,240);assert.equal(doc.activeElement,edit);assert.equal(f.counts()[2],1);
 doc.body.scrollTop=content.scrollTop=table.scrollTop=table.scrollLeft=0;
 f.press(mode);await settle();
 assert.equal(list.hidden,false);assert.equal(doc.activeElement,row);
 assert.deepEqual([doc.body.scrollTop,content.scrollTop,table.scrollTop,table.scrollLeft],[20,120,75,12]);
 assert.equal(by('prod-search').value,'cable');assert.equal(by('filter').value,'marca');
 assert.equal(f.entries.length,2);assert.deepEqual(f.moves,[]);assert.deepEqual(c._svHistorialPaginas,['dashboard']);
 assert.equal(c.SVBackNavigation.consumeLevel(),false);
});
for(const key of ['edit','db','role','other','unmount'])test('Productos invalida confirmación nativa '+key,async()=>{
 const f=cursorProductos(),{c}=f;let accept;
 f.dirty();c.svConfirm=()=>new Promise(r=>accept=r);f.press('native');
 if(key==='edit')f.dirty();
 if(key==='db')c.fbDB={};
 if(key==='role')c.PERMISOS_ROLES.admin.indiceRevision++;
 if(key==='other')c.editingProdId='otro';
 if(key==='unmount')c._prodLiberarNivel();
 accept(true);await settle();
 assert.equal(f.form.hidden,false);assert.equal(f.counts()[2],0);assert.equal(c.SVBackNavigation.busy(),false);
});
test('proveedores dentro de ficha vuelve al foco y posición de la ficha sin salir a lista',async()=>{
 const f=cursorProductos(),{c,sheet,form,doc,edit,content}=f;
 load(c,['restaurarProveedoresEnFicha']);
 const card=doc.createElement('div');let restored=0;
 c._proveedoresEnFicha={id:'p',card,marker:{replaceWith(node){assert.equal(node,card);restored++}}};
 sheet.hidden=false;form.hidden=true;f.dirty();c.svConfirm=async()=>false;
 f.press('native');await settle();assert.equal(restored,0);
 c.svConfirm=async()=>true;f.press('native');await settle();
 assert.equal(restored,1);assert.equal(content.scrollTop,240);assert.equal(doc.activeElement,edit);
 assert.equal(f.list.hidden,true);assert.equal(sheet.hidden,false);
 f.press('arrow');await settle();assert.equal(f.list.hidden,false);
});
test('guardar desde el editor retira su nivel y deja sólo la ficha',async()=>{
 const f=cursorProductos();f.dirty();await f.c.cerrarFormProducto(true);
 assert.equal(f.sheet.hidden,false);assert.equal(f.counts()[2],1);
 f.press('native');await settle();assert.equal(f.list.hidden,false);
 assert.equal(f.counts()[2],1);assert.equal(f.c.SVBackNavigation.consumeLevel(),false);
});

test('la devolución diferida de Productos respeta el control ya elegido en lista',async()=>{
 const {c,doc,content,list,by,item,menu}=fixture();
 item.focus();c.guardarScrollListaProductos('p');list.hidden=true;
 c.cerrarDetalleProducto();
 by('prod-search').focus();content.scrollTop=4;
 await Promise.resolve();
 assert.equal(content.scrollTop,4);assert.equal(doc.activeElement,by('prod-search'));
 assert.equal(menu.classList.contains('abierto'),false);
});
