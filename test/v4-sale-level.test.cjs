'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const {source} = require('./helpers/active-app').readActiveApp();
const cursor = require('node:fs').readFileSync(require.resolve('../js/modules/navigation-back.js'),'utf8');
const part = (start,end) => {
  const i=source.indexOf(start), j=source.indexOf(end,i+start.length);
  assert.ok(i>=0 && j>i,start);
  return source.slice(i,j);
};
const script = [
  part('function svCapturarContextoOperacion()', 'function svDetenerEscuchasModulo'),
  part('function volverListaVentas()', 'function actualizarSugerenciasCliente'),
  part('function _svCrearRetornoVenta()', 'function abrirEditorVenta('),
  part('function abrirEditorVenta(', '\n}'),
  '}',
  part('function verVenta(id, eventoFila)', '// Inicializar al entrar'),
  part('function _restaurarControlesFiltrosVentas()', '// Ver detalle de una venta')
].join('\n');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function scenario(direct=false) {
  const events={}, stack=[], history=[], prompts=[], frames=[];
  let page='dashboard', index=-1, writes=0, focus=null, rows=[];
  const scroller={scrollTop:628,scrollLeft:21};
  function element(key){return {parentElement:scroller,dataset:{svSaleRow:key},focus(){focus=this;}};}
  const item={dataset:{productoFbKey:'p1'},querySelector:()=>null};
  const edit=element(),row=element('k'),note={id:'venta-obs',value:'base'};
  const nodes={'venta-detalle-view':{style:{}},'ventas-list-view':{style:{}},
    'ventas-tbody':{replaceChildren(){rows=[];}},'ventas-search':{value:'V-1'},'ventas-estado':{value:'pendiente_pago'}};
  const sale={fbKey:'k',id:'V-1',total:888};
  const ctx={currentUserUid:'a',currentRole:'rol',fbAuth:{currentUser:{uid:'a'}},fbDB:{},ventasList:[sale],
    _filtrosVentas:{tab:'mes'},_svHistorialPaginas:stack,_svGuardarHistorialPaginas(){},
    _svEsPaginaActiva:id=>id===page,notify(){},_estadoBusquedaVentas(){},_actualizarBannerFiltroVentas(){},
    requestAnimationFrame(fn){frames.push(fn);},svFilaTieneTextoSeleccionado:()=>false,
    ventaEstaAnulada:()=>false,puedeEditarVentaPermiso:()=>true,
    verDetalleVenta(id){ctx._ventaDetActualId=id;ctx.SVSaleReturnV4.detail(sale);nodes['venta-detalle-view'].style.display='block';},
    cargarRegistroVentaEnEditor(v){ctx._ventaEditandoFbKey=v.fbKey;},
    svNavegarDirecto(id,load){stack.push(page);page=id;ctx.SVBackNavigation.route(id,'#/'+id);load();scroller.scrollTop=0;},
    svConfirm(){return new Promise(resolve=>prompts.push(resolve));},
    guardarVenta(){writes++;},_aplicarFiltrosVentas(){rows=[element('other'),element('k')];},
    document:{readyState:'loading',getElementById:id=>nodes[id],
      addEventListener(name,fn){events[name]=fn;},
      querySelector:s=>s==='.page.active'?{id:'page-'+page}:s.includes('data-sv-sale-edit')?edit:null,
      querySelectorAll:s=>s==='#det-body tr'?[item]:s.includes('data-sv-sale-row')?rows:s.includes('#page-venta')?[note]:[]},
    location:{hash:''},history:{get state(){return history[index];},
      pushState(v,_,url){history[++index]=v;ctx.location.hash=url;},
      replaceState(v,_,url){history[index]=v;ctx.location.hash=url;},
      go(n){index+=n;ctx.location.hash='#/'+history[index].sisventasPage;queueMicrotask(pop);},back(){this.go(-1);}},
    _svAbrirRutaActual:pop,volverAtrasSisVentas(){if(ctx.SVBackNavigation.consumeLevel())return true;ctx.SVBackNavigation.back(page,stack.at(-1));}};
  function pop(){
    const from=page,to=history[index].sisventasPage;
    if(ctx.SVBackNavigation.beforePop(to,from)||from===to)return;
    page=to;
    ctx.SVBackNavigation.afterPop(to,from,'page-'+to);
    if(to==='detalle')ctx.volverListaVentas();
  }
  ctx.window=ctx;
  vm.runInNewContext(cursor+'\n'+script,ctx);
  ctx.SVBackNavigation.route(page,'#/'+page);
  ctx.svNavegarDirecto('detalle',()=>{});
  scroller.scrollTop=628;rows=[row];
  ctx.verVenta('V-1',direct?undefined:{currentTarget:row});
  scroller.scrollTop=199;scroller.scrollLeft=7;
  ctx.abrirEditorVenta('k',edit);
  ctx._filtrosVentas={};nodes['ventas-search'].value='';nodes['ventas-estado'].value='';
  async function settle(){await tick();while(frames.length)frames.shift()();}
  return {ctx,nodes,note,item,edit,prompts,scroller,events,settle,
    get page(){return page;},get rows(){return rows;},get focus(){return focus;},
    async leave(browser){if(browser)ctx.history.back();else ctx.volverAtrasSisVentas();await settle();},
    check(){assert.equal(writes,0);assert.equal(sale.total,888);}};
}
for(const browser of [false,true]){
  test('editor, detalle y nueva fila por clave con cursor real browser='+browser,async()=>{
    const f=scenario();
    await f.leave(browser);
    assert.equal(f.page,'detalle');assert.equal(f.focus,f.edit);
    assert.deepEqual(f.scroller,{scrollTop:199,scrollLeft:7});
    await f.leave(browser);
    assert.equal(f.page,'detalle');assert.equal(f.focus,f.rows[1]);assert.equal(f.focus.tabIndex,-1);
    assert.deepEqual(f.scroller,{scrollTop:628,scrollLeft:21});
    assert.equal(f.nodes['ventas-search'].value,'V-1');assert.equal(f.nodes['ventas-estado'].value,'pendiente_pago');
    assert.equal(f.ctx.history.state.sisventasPage,'detalle');f.check();
  });
  test('cancelar y luego confirmar sin guardar browser='+browser,async()=>{
    const f=scenario();f.note.value='edición';
    await f.leave(browser);f.prompts.shift()(false);await f.settle();
    assert.equal(f.page,'venta');assert.equal(f.note.value,'edición');assert.equal(f.ctx.history.state.sisventasPage,'venta');
    await f.leave(browser);f.prompts.shift()(true);await f.settle();
    assert.equal(f.page,'detalle');assert.equal(f.focus,f.edit);f.check();
  });
}
for(const [name,change] of Object.entries({'session-changed':c=>c.currentUserUid='b','database-changed':c=>c.fbDB={},'role-changed':c=>c.currentRole='otro'})){
  test('retira fila y descarta confirmación tardía '+name,async()=>{
    const f=scenario();f.note.value='temporal';await f.leave(false);
    change(f.ctx);f.events['sisventas:'+name]();f.prompts.shift()(true);await f.settle();
    assert.equal(f.rows.length,0);assert.equal(f.nodes['venta-detalle-view'].style.display,'none');
    assert.equal(f.focus,null);f.check();
  });
}
test('la confirmación no alcanza ediciones posteriores',async()=>{
  const f=scenario();f.note.value='A';await f.leave(true);
  f.note.value='B';f.prompts.shift()(true);await f.settle();
  assert.equal(f.page,'venta');assert.equal(f.note.value,'B');f.check();
});
test('Volver local restaura la misma fila sin retroceder otra página',async()=>{
  const f=scenario();await f.leave(false);f.ctx.volverListaVentas();await f.settle();
  assert.equal(f.focus,f.rows[1]);assert.equal(f.page,'detalle');f.check();
});
test('venta ya confirmada no se reenvía ni reabre su editor con cambios',async()=>{
  const f=scenario();f.note.value='guardado';f.ctx._ventaEditandoFbKey=null;
  await f.leave(true);assert.equal(f.prompts.length,0);assert.equal(f.page,'detalle');
  assert.equal(f.nodes['venta-detalle-view'].style.display,'none');f.check();
});

test('al volver a la lista, una búsqueda iniciada antes del repintado conserva foco y posición',async()=>{
 const f=scenario();
 await f.leave(false);
 f.ctx.volverListaVentas();
 const input=f.nodes['ventas-search'];
 input.value='otro';input.isConnected=true;
 f.ctx.document.activeElement=input;
 f.scroller.scrollTop=9;
 await f.settle();
 assert.equal(f.scroller.scrollTop,9);
 assert.notEqual(f.focus,f.rows[1]);assert.equal(input.value,'otro');f.check();
});

test('Venta abierta sin fila: cancelar protege la edición y aceptar vuelve al detalle',async()=>{
 const f=scenario(true);f.note.value='modificado';await f.leave(false);
 assert.equal(f.prompts.length,1);f.prompts.shift()(false);await f.settle();
 assert.equal(f.page,'venta');await f.leave(true);f.prompts.shift()(true);await f.settle();
 assert.equal(f.focus,f.edit);assert.equal(f.page,'detalle');f.check();
});
test('Dos productos con texto e importe iguales se distinguen por la clave de la línea',async()=>{
 const f=scenario();f.item.dataset.productoFbKey='p2';await f.leave(false);
 assert.equal(f.prompts.length,1);f.prompts.shift()(false);await f.settle();assert.equal(f.page,'venta');f.check();
});
test('Cambio de actor retira el documento editable y no lo guarda',async()=>{
 const f=scenario();f.ctx._ventaEditandoOriginal={fbKey:'k'};f.ctx.currentUserUid='otro';
 f.events['sisventas:session-changed']();await f.settle();
 assert.equal(f.ctx._ventaEditandoFbKey,null);assert.equal(f.ctx._ventaEditandoOriginal,null);f.check();
});

test('Un guardado iniciado mientras se confirma impide descartar el editor',async()=>{
 const f=scenario();f.note.value='en edición';await f.leave(false);
 f.ctx._ventaGuardadoEnCurso=true;f.prompts.shift()(true);await f.settle();
 assert.equal(f.page,'venta');await f.leave(false);assert.equal(f.prompts.length,0);
 assert.equal(f.note.value,'en edición');f.check();
});
test('La salida limpia directa devuelve foco al detalle y no inventa una fila',async()=>{
 const f=scenario(true);await f.leave(false);assert.equal(f.focus,f.edit);
 f.ctx.volverListaVentas();await f.settle();assert.equal(f.focus,f.edit);
 assert.equal(f.prompts.length,0);f.check();
});
test('Retiro al cerrar sesión aunque el SDK todavía conserve el objeto usuario',async()=>{
 const f=scenario();f.ctx._ventaEditandoOriginal={fbKey:'k'};
 f.note.value='contenido';f.events['sisventas:session-ended']();
 assert.equal(f.note.value,'');assert.equal(f.ctx._ventaEditandoOriginal,null);
 assert.equal(f.rows.length,0);assert.equal(f.focus,null);f.check();
});
test('Cambiar sólo el valor monetario interno con presentación igual pide confirmación',async()=>{
 const f=scenario();f.note.dataset={raw:'31.04'};await f.leave(false);
 assert.equal(f.prompts.length,1);f.prompts.shift()(false);await f.settle();
 assert.equal(f.page,'venta');f.check();
});

test('Otra venta en edición no hereda la autorización de salida anterior',async()=>{
 const f=scenario();f.ctx._ventaEditandoFbKey='otro';f.note.value='nueva edición';
 await f.leave(false);assert.equal(f.page,'venta');assert.equal(f.prompts.length,0);
 assert.equal(f.ctx._ventaEditandoFbKey,'otro');f.check();
});
