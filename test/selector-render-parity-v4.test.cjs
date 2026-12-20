'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {Script} = require('node:vm');
const {source} = require('./helpers/active-app').readActiveApp();
const legacy = fs.readFileSync(path.join(__dirname,'../js/app.v3.24.2.js'),'utf8').replace(/\r\n/g,'\n');
function extract(text,name) {
  const re = new RegExp('^(?:async )?function '+name+'\\(','gm');
  const matches = [...text.matchAll(re)];
  assert.equal(matches.length,1,name);
  const start = matches[0].index;
  const ends = /^}/gm;
  ends.lastIndex = start;
  for(let m; (m=ends.exec(text));) {
    const body = text.slice(start,m.index+1);
    try { new Script(body); return body; } catch {}
  }
  assert.fail(name);
}
const hash = text=>createHash('sha256').update(text).digest('hex');

// Revertir sólo líneas explícitas en la copia en memoria. Ningún patrón abierto.
function compare(name, changes, priorV4) {
  test(name+' · '+(priorV4?'V4 previa c75b8a5c':'V3.24.2'),()=>{
    const lines = extract(source,name).split('\n');
    for(const [at,current,original] of changes.slice().reverse()) {
      assert.deepEqual(lines.slice(at,at+current.length),current,name+' línea '+(at+1));
      lines.splice(at,current.length,...original);
    }
    const restored = lines.join('\n');
    if(priorV4) assert.equal(hash(restored),priorV4);
    else assert.equal(restored,extract(legacy,name));
  });
}

compare('_renderDropGlobal',[
  [8, [
    "  });"
  ], [
    "  }).slice(0, 80);"
  ]],
  [10, [
    "  var mostrados = new WeakMap();",
    "  mostrados.set(prodData, true);",
    "  listEl._svSeleccionCatalogo = { mostrados:mostrados, vigente:svCapturarContextoOperacion(), base:window.fbDB };",
    "  function fila(p) {",
    "    mostrados.set(p, String(p.codWeb || p.urlProveedor || ''));"
  ], [
    "  listEl.innerHTML = items.length ? items.map(function(p) {"
  ]],
  [36, [
    "      '<div style=\"font-size:11px;color:var(--text3);white-space:nowrap;margin-left:8px\"><span class=\"badge b-blue\" style=\"font-size:9px;margin-right:3px\">ARS</span>'+precioLbl+equivARS2+' · <span style=\"color:'+stkColor+'\">'+(disp===null?'Disponible por consultar':disp > 0 ? disp+' disponible' : 'a comprar')+'</span></div>' +"
  ], [
    "      '<div style=\"font-size:11px;color:var(--text3);white-space:nowrap;margin-left:8px\"><span class=\"badge b-blue\" style=\"font-size:9px;margin-right:3px\">ARS</span>'+precioLbl+equivARS2+' · <span style=\"color:'+stkColor+'\">'+(disp > 0 ? disp+' sobrante' : 'a comprar')+'</span></div>' +"
  ]],
  [38, [
    "  }",
    "  listEl.innerHTML = items.length ? items.slice(0, 80).map(fila).join('') : '<div style=\"padding:14px;font-size:12px;color:var(--text3);text-align:center\">Sin resultados</div>';",
    "  if(items.length>80)_svMasProductosLocales(listEl,items,80,fila);"
  ], [
    "  }).join('') : '<div style=\"padding:14px;font-size:12px;color:var(--text3);text-align:center\">Sin resultados</div>';"
  ]]
]);

compare('renderBusqAvanz',[
  [27, [
    "  var mostrados = new WeakMap();",
    "  mostrados.set(prodData, true);",
    "  lista._svSeleccionCatalogo = { mostrados:mostrados, vigente:svCapturarContextoOperacion(), base:window.fbDB };",
    "  function fila(p) {",
    "    mostrados.set(p, String(p.codWeb || p.urlProveedor || ''));"
  ], [
    "  lista.innerHTML = productos.slice(0, 120).map(function(p) {"
  ]],
  [53, [
    "        '<div style=\"font-size:11px;color:'+stkColor+'\">' + (disp===null?'Disponible por consultar':disp > 0 ? disp + ' disponible' : 'Compra a demanda') + '</div>' +"
  ], [
    "        '<div style=\"font-size:11px;color:'+stkColor+'\">' + (disp > 0 ? disp + ' sobrante real' : 'Compra a demanda') + '</div>' +"
  ]],
  [56, [
    "  }",
    "  lista.innerHTML = productos.slice(0, 120).map(fila).join('');",
    "  if(productos.length>120)_svMasProductosLocales(lista,productos,120,fila);"
  ], [
    "  }).join('') + (productos.length > 120 ? '<div style=\"padding:10px;text-align:center;font-size:11px;color:var(--text3)\">Mostrando los primeros 120 resultados — usá los filtros para acotar</div>' : '');"
  ]]
]);

compare('abrirSelectorProductoManual',[
]);

compare('abrirBusquedaAvanzada',[
]);

compare('seleccionarProdAvanz',[
  [3, [
    "  var fakeItem = { avanzada:true, dataset: { pid:pid, cod:cod, desc:nombre, precio:precio, moneda:moneda } };"
  ], [
    "  var fakeItem = { dataset: { pid:pid, cod:cod, desc:nombre, precio:precio, moneda:moneda } };"
  ]]
]);

compare('_crearDropGlobal',[
  [33, [
    "    // Al cambiar la altura de la cabecera, el navegador puede compensar el scroll sin mover el selector.",
    "    if(e.target===document && baseline?.anchor?.isConnected){",
    "      var current=baseline.anchor.getBoundingClientRect();",
    "      if(current.top===baseline.y && current.left===baseline.x && current.bottom===baseline.bottom)return;",
    "    }else"
  ], []]
]);

compare('abrirSelectorProducto',[
  [23, [
    "  Object.assign(_prodDropScrollBaseline.get(document),{anchor:selectorEl,x:rect.left,y:rect.top,bottom:rect.bottom});"
  ], []],
  [29, [
    "  // Medir con las filas presentes, incluso en la primera apertura.",
    "  if (inp) inp.value = '';",
    "  _renderDropGlobal('');"
  ], []],
  [41, [
    "  if (inp) inp.focus();"
  ], [
    "  if (inp) { inp.value = ''; inp.focus(); }",
    "  _renderDropGlobal('');"
  ]]
]);

compare('_svLoadMoreClassic',[
  [12, [
    "    var counter=context.advanced&&document.getElementById('ba-contador');",
    "    if(counter)counter.textContent=context.results.length+' productos'+(result.hasMore?' · Hay más resultados':'');"
  ], []]
], '59341fafe5ff38d0f35580d239856743f3b72b75ed99583dc555a80b2c85b59f');

compare('_selProdGlobal',[
  [18, [
    "  var coincidencias = Object.values(prodData||{}).filter(function(p){",
    "    return pid ? String(p.fbKey || p.id || '') === String(pid) : cod ? p.codigo === cod : !!desc && (p.nombre || p.descripcion) === desc;",
    "  });",
    "  if (coincidencias.length > 1 || (pid && !coincidencias.length)) {",
    "    notify('No se pudo identificar un único producto. Volvé a buscarlo antes de agregarlo.');",
    "    return;",
    "  }",
    "  var prod = coincidencias[0];",
    "  var vista = document.getElementById(item.avanzada?'ba-resultados':'prod-drop-list')?._svSeleccionCatalogo;",
    "  if (vista && (item.isConnected===false || !vista.vigente() || vista.base!==window.fbDB || !vista.mostrados.has(prodData) ||",
    "      !prod || vista.mostrados.get(prod)!==String(prod.codWeb || prod.urlProveedor || '') ||",
    "      String(prod.codigo ?? '')!==String(cod ?? '') || (prod.nombre || prod.descripcion || '')!==desc)) {",
    "    notify('La selección cambió. Volvé a buscar el producto antes de agregarlo.');",
    "    return;",
    "  }"
  ], [
    "  var prod = Object.values(prodData||{}).find(function(p){ return (pid && String(p.fbKey || p.id || '') === String(pid)) || (!pid && (p.codigo === cod || p.nombre === desc)); });"
  ]],
  [37, [
    ""
  ], [
    "  advertirStockProveedorFavorito(prod);"
  ]],
  [46, [
    "  if (vista && Number(precioARS)!==precio) {",
    "    notify('El precio cambió. Volvé a buscar el producto antes de agregarlo.');",
    "    return;",
    "  }",
    "  advertirStockProveedorFavorito(prod);"
  ], []],
  [78, [
    "    else delete tr.dataset.productoFbKey;"
  ], []],
  [121, [
    "      if (priceInp.dataset.moneyInit) {",
    "        if (moneda === 'ARS') _setMontoInput(priceInp, precio);",
    "        else { priceInp.dataset.raw = String(precio); _refrescarMoneyVisual(priceInp); }",
    "      }"
  ], [
    "      if (priceInp.dataset.moneyInit) { priceInp.dataset.raw = String(precio); _refrescarMoneyVisual(priceInp); }"
  ]]
], 'f344e8afec95f05517c8b289c666144508cfa784e3da8e7946b6dbd20e98fddc');

compare('_svRenderClassicResults',[
  [20, [
    "    list.innerHTML=result.items.length?result.items.map(function(row,index){return _svClassicResultHTML(row,index,advanced);}).join(''):result.hasMore?'':'<div style=\"padding:14px;color:var(--text3)\">Sin resultados</div>';"
  ], [
    "    list.innerHTML=result.items.length?result.items.map(function(row,index){return _svClassicResultHTML(row,index,advanced);}).join(''):'<div style=\"padding:14px;color:var(--text3)\">Sin resultados</div>';"
  ]],
  [23, [
    "    if(counter)counter.textContent=result.items.length+' productos'+(result.hasMore?' · Hay más resultados':'');"
  ], [
    "    if(counter)counter.textContent=result.items.length+' productos'+(result.hasMore?' · Afiná la búsqueda':'');"
  ]]
], '6ff0ebd8de52d68c208e14a151c48d3e5320d44daadce692b3c6f3c1d74687be');

test('Paginador local único · 20a76404',()=>{
  assert.equal(hash(extract(source,'_svMasProductosLocales')),'6b9222370bd8c88969f7260b4695e5bd72719600bf8e4616ab0995695f471099');
});

for (const [name,previous,label] of [
  ['_renderDropGlobal',"(disp > 0 ? disp+' sobrante' : 'a comprar')","(disp===null?'Disponible por consultar':disp > 0 ? disp+' disponible' : 'a comprar')"],
  ['renderBusqAvanz',"(disp > 0 ? disp + ' sobrante real' : 'Compra a demanda')","(disp===null?'Disponible por consultar':disp > 0 ? disp + ' disponible' : 'Compra a demanda')"]
]) {
  test(name+' · cuerpo íntegro de fila, salvo etiqueta de saldo',()=>{
    function row(text) {
      const fn=extract(text,name);
      const start=fn.indexOf('    var disp = stockOperativoProducto(p).general;');
      const end=fn.indexOf('\n  }',start);
      assert.ok(start>0 && end>start);
      return fn.slice(start,end);
    }
    const original=row(legacy);
    assert.equal(original.split(previous).length,2);
    assert.equal(row(source),original.replace(previous,label));
  });
}
