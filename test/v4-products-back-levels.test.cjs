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
