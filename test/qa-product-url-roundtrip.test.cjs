'use strict';
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {loadProductCostContext}=require('./helpers/product-cost-app-functions.cjs');
const A='https://example.invalid/producto/a',B='https://example.invalid/producto/b';
const rows=[{nombre:'A',proveedorKey:'a',precio:16450,url:A},{nombre:'B',proveedorKey:'b',precio:19740,monedaOriginal:'USD',precioOriginal:12,url:B}];
const manual={nombre:'Manual',proveedorKey:'referencia-de-valor',precio:16450,url:''};
function seed(local=false){
 return {fbKey:'p',codigo:'P-100',nombre:'Sintético',unidad:'Unidad',iva:21,compra:16450,precioGremio:16450,venta:22207.5,margenDeseado:35,codWeb:local?'':A,proveedores:local?[manual]:rows};
}
function open(record){
 const fields={},noop=()=>{},saved=[];
 const el=id=>fields[id]??={id,value:'',style:{},dataset:{moneyInit:'1'},checked:false,classList:{toggle:noop,add:noop,remove:noop},replaceChildren:noop,add:noop,reportValidity:()=>true,setCustomValidity:noop};
 const c={URL,URLSearchParams,Option:function(){},setTimeout:noop,getComputedStyle:()=>({display:'none'}),document:{getElementById:el,querySelector:()=>null},
  TIPO_CAMBIO_CONFIG:{oficial:1645},_proveedoresEnFicha:false,_cotizacionProductoActiva:null,prodImagenArchivoTemp:null,prodImagenUrlActual:'',
  prodData:[structuredClone(record)],proveedoresData:[...rows,manual].map(p=>({fbKey:p.proveedorKey,nombre:p.nombre,activo:true})),
  obtenerMarcasProductosSistema:()=>[],productosNavegacionEditor:()=>[],stockOperativoProducto:()=>({known:false}),
  notify:m=>{throw Error(m);},fbGuardarProducto:async(data,old)=>{a.deepEqual(JSON.parse(JSON.stringify(old)),record);saved.push(JSON.parse(JSON.stringify(data)));return true;}};
 for(const n of 'restaurarBotonGuardarProducto guardarScrollListaProductos cancelarCotizacionProductoEditor _hide _block _set actualizarStatProductoActual quitarImagenProducto renderTablaProveedoresProducto actualizarPresentacionProducto mostrarVariacionPrecioPendienteEnEditor firmaNavegacionEditorProducto cerrarFormProducto _refrescarMoneyVisual'.split(' '))c[n]=noop;
 loadProductCostContext(c,'svTextoLegible escapeHTML abrirFormProducto guardarProducto precioVentaCanonicoProducto alicuotaIvaProducto cambiarMonedaProducto mostrarPrecioCalculadoProducto completarReferenciaProveedorProducto recalcularCompraDesdeProveedores calcPrecioDesdeGremio calcMargen asegurarMargenProductoDefaultEnForm urlsProveedorEquivalentes normalizarUrlComparacionProveedor normalizarUrlProveedorProducto alicuotaIvaProveedorProducto factorIvaProveedorProducto costoEnvioProveedorProducto proveedorProductoEsFavorito urlFavoritaProducto sincronizarUrlGeneralProveedorProducto metrosPorPresentacionFormulario _pfValorVisualDesdeARS costoUnitarioProveedorProducto costoRealProveedorProducto metrosPorPresentacionProducto precioVentaDesdeCostoUnitarioProducto _pfTipoCambioVisual detectarVentaArsDuplicadaPorDolar getMontoRaw _setMontoInput'.split(' '));
 vm.runInContext(fs.readFileSync(require.resolve('../js/modules/product-url-import.js'),'utf8'),c);
 c.abrirFormProducto('p');
 const view=()=>[c.getMontoRaw(el('pf-compra')),c.getMontoRaw(el('pf-precio-gremio')),c.getMontoRaw(el('pf-venta')),el('pf-venta-iva').value];
 return {view,c,el,saved,async save(url){
  if(url){el('pf-cod-web').value=url;el('pf-cod-web').oninput();c.sugerirProveedorFicha();}
  el('pf-margen-deseado').value='40';c.calcPrecioDesdeGremio();
  const preview=view();await c.guardarProducto();a.equal(saved.length,1);
  return {preview,data:saved[0]};
 }};
}
for(const [name,local,targets] of [['A-B-A',false,[B,A]],['manual sin URL',true,['']],['sin proveedores ni URL','none',['']]])test('Producto '+name,async t=>{
 let record=seed(local);if(local==='none')record.proveedores=[];
 for(const url of targets){
  const {preview,data}=await open(record).save(url);
  const reload=open(data).view();
  t.diagnostic(JSON.stringify({url,preview,persisted:[data.compra,data.precioGremio,data.venta],reload}));
  record=data;
  await t.test(url||'manual',()=>{
  const expected=url===B?[19740,19740,27636,'$33.440']:[16450,16450,23030,'$27.866'];
  a.deepEqual(reload,expected);
  a.deepEqual([data.compra,data.precioGremio,data.venta],expected.slice(0,3));
  a.deepEqual([data.compraARS,data.ventaARS,data.tcGuardado],[expected[0],expected[2],1645]);
  a.deepEqual(preview,expected);
  a.equal(data.codWeb,url);a.equal(data.margenDeseado,40);
  if(!local){
   a.equal(data.proveedorUrl,url);a.equal(data.proveedor,url===B?'B':'A');
   a.deepEqual(data.proveedores.map(p=>[p.url,p.precio]),[[A,16450],[B,19740]]);
   a.equal(data.proveedores[1].precioOriginal,12);a.equal(data.proveedores[1].monedaOriginal,'USD');
  }else if(local==='none')a.equal(data.proveedores.length,0);else a.equal(data.proveedores[0].url,'');
  });
 }
});

test('Dos gestos de guardar en la misma edición envían una vez', async()=>{
 const {c,saved}=open(seed());
 await Promise.all([c.guardarProducto(),c.guardarProducto()]);
 a.equal(saved.length,1);
});
for(const change of ['base','usuario','rol','revisión','editor','cerrar'])test('Carga de imagen pendiente se retira ante cambio de '+change,async()=>{
 const {c}=open(seed()); let writes=0,closes=0,downloads=0,finish;
 Object.assign(c,{currentRole:'admin',PERMISOS_ROLES:{admin:{indiceRevision:1}},fbDB:{},fbAuth:{currentUser:{uid:'a'}},
   prodImagenArchivoTemp:{name:'test.jpg'},fbStorage:{},fbStorageRef:()=>({}),
   fbUploadBytes:()=>new Promise(resolve=>{finish=resolve;}),
   fbGetDownloadURL:async()=>{downloads++;return A;},fbGuardarProducto:async()=>{writes++;return true;},
   cerrarFormProducto:()=>closes++});
 const pending=c.guardarProducto();
 a.equal(typeof finish,'function');
 if(change==='base')c.fbDB={};
 if(change==='usuario')c.fbAuth.currentUser={uid:'b'};
 if(change==='rol')c.currentRole='otro';
 if(change==='revisión')c.PERMISOS_ROLES.admin.indiceRevision++;
 if(change==='editor')c.abrirFormProducto('p');
 if(change==='cerrar')c.editingProdId=null;
 finish();await pending;
 a.deepEqual([writes,closes,downloads],[0,0,0]);
});

function alta(){
 const f=open(seed()),{c,el}=f;
 require('./helpers/app-functions.cjs').load(c,['reservarCodigoProductoAutomatico','maximoNumeroCodigoProductoLocal']);
 c.editingProdId=null;c._productoEditorBase=null;el('pf-codigo').value='AUTO';
 let resolve,retry,closes=0;const notes=[],writes=[];
 Object.assign(c,{fbDB:{},fbRef:(_,key)=>key,notify:m=>notes.push(m),
   fbRunTransaction:(key,fn)=>{a.equal(key,'sisventas/contadores/codigoProducto');retry=fn;return new Promise(done=>{resolve=done;});},
   fbGuardarProducto:async data=>{writes.push(data);return true;},cerrarFormProducto:()=>closes++});
 return {...f,notes,writes,closes:()=>closes,retry:n=>retry(n),reply:committed=>resolve({committed,snapshot:{val:()=>101}})};
}
test('Alta reserva una vez y acepta sólo un código confirmado',async()=>{
 const f=alta();const first=f.c.guardarProducto();await f.c.guardarProducto();
 a.equal(f.retry(99),101);f.reply(true);await first;
 a.deepEqual(f.writes.map(p=>p.codigo),['P-101']);a.equal(f.closes(),1);
});
test('La secuencia observada al abortar no identifica un alta',async()=>{
 const f=alta(),pending=f.c.guardarProducto();f.reply(false);await pending;
 a.equal(f.writes.length,0);a.equal(f.closes(),0);a.match(f.notes[0],/reservar/);
});
test('Otra ficha conserva su código aunque la reserva anterior llegue tarde',async()=>{
 const f=alta(),pending=f.c.guardarProducto();f.c.abrirFormProducto('p');
 f.reply(true);await pending;
 a.equal(f.el('pf-codigo').value,'P-100');a.equal(f.retry(105),undefined);
 a.deepEqual(f.notes,[]);a.equal(f.writes.length,0);a.equal(f.closes(),0);
});

for(const currency of ['ARS','USD'])test('Alternar moneda sin editar conserva los centavos ARS al guardar en '+currency,async()=>{
 const {c,el,saved}=open(seed());
 require('./helpers/app-functions.cjs').load(c,['setMonedaProducto']);
 const values=[16450.07,16450.07,22207.53];
 const ids=['pf-compra','pf-precio-gremio','pf-venta'];
 ids.forEach((id,i)=>c._setMontoInput(el(id),values[i]));
 c.setMonedaProducto('USD');
 if(currency==='ARS')c.setMonedaProducto('ARS');
 await c.guardarProducto();
 a.deepEqual([saved[0].compra,saved[0].precioGremio,saved[0].venta],values);
});

test('Favorito B expresado en USD mantiene precio original y muestra equivalente final con el mismo IVA',async()=>{
 const {c,el,saved}=open(seed());
 require('./helpers/app-functions.cjs').load(c,['setMonedaProducto']);
 c.setMonedaProducto('USD');el('pf-cod-web').value=B;el('pf-cod-web').oninput();
 el('pf-margen-deseado').value='40';c.calcPrecioDesdeGremio();
 for(const [iva,usd,ars] of [[21,'20,33','33.440'],[0,'16,80','27.636'],[10.5,'18,56','30.538']]){
  el('pf-iva').value=String(iva);c.calcMargen();
  a.equal(el('pf-venta-iva').value,'USD '+usd);
  a.ok(el('pf-equiv-ars').value.startsWith('$'+ars+' ARS'));
 }
 await c.guardarProducto();const p=saved[0];
 a.deepEqual([p.compra,p.venta,p.iva,p.proveedores[1].precioOriginal,p.tcGuardado],[19740,27636,10.5,12,1645]);
});
test('Referencia alternativa de TC se usa tanto para mostrar como para guardar',async()=>{
 const {c,el,saved}=open(seed());c.TIPO_CAMBIO_CONFIG={mep:1645,dolarConversion:'mep'};
 require('./helpers/app-functions.cjs').load(c,['setMonedaProducto']);
 c.setMonedaProducto('USD');c._setMontoInput(el('pf-venta'),20);c.calcMargen();
 a.match(el('pf-equiv-ars').value,/39.809 ARS/);
 await c.guardarProducto();a.equal(saved[0].venta,32900);a.equal(saved[0].tcTipoGuardado,'mep');
});

test('Falla al subir imagen deja el editor recuperable y no informa una escritura inexistente',async()=>{
 const {c,saved}=open(seed());const notes=[];let closed=0;
 Object.assign(c,{prodImagenArchivoTemp:{},fbStorage:{},fbStorageRef:()=>({}),
  fbUploadBytes:async()=>{throw Error('sin conexión');},notify:m=>notes.push(m),cerrarFormProducto:()=>closed++});
 await c.guardarProducto();
 a.equal(saved.length,0);a.equal(closed,0);a.match(notes[0],/subir la imagen/);a.doesNotMatch(notes[0],/se guardó/i);
 c.fbUploadBytes=async()=>{};c.fbGetDownloadURL=async()=>B;
 await c.guardarProducto();
 a.equal(saved.length,1);a.equal(saved[0].imagenUrl,B);a.equal(closed,1);
});
test('Acuse tras cambiar de base no publica en catálogo ni modifica la ficha de la sesión nueva',async()=>{
 const {c}=open(seed());let finish, syncs=0,closed=0;const notes=[];
 require('./helpers/app-functions.cjs').load(c,['fbGuardarProducto']);
 Object.assign(c,{fbDB:{},productoPersistirGuardar:()=>new Promise(resolve=>{finish=resolve;}),
   SVPublicCatalog:{syncProduct:async()=>syncs++},notify:m=>notes.push(m),cerrarFormProducto:()=>closed++});
 const pending=c.guardarProducto();c.fbDB={};c.prodData=[{fbKey:'p',nombre:'Otra base'}];
 finish({fbKey:'p',nombre:'Antes'});await pending;
 a.equal(c.prodData[0].nombre,'Otra base');a.equal(syncs,0);a.equal(closed,0);a.deepEqual(notes,[]);
});
test('Pérdida de sesión antes del envío protegido no llama al escritor',async()=>{
 const {c}=open(seed());let writes=0;
 require('./helpers/app-functions.cjs').load(c,['productoPersistirGuardar','fbGuardarProducto']);
 Object.assign(c,{fbAuth:{currentUser:{uid:'a'}},currentRole:'admin',FB_PATHS:{productos:'productos'},
  SVGuardedWrites:{save:async()=>{writes++;}},SVPublicCatalog:{syncProduct:async()=>{writes++;}}});
 const pending=c.guardarProducto();c.fbAuth.currentUser=null;await pending;
 a.equal(writes,0);
});
for(const [iva,declared,expected] of [[10.5,undefined,25102.7],[0,undefined,23030],[21,0,23030],[0,10.5,25102.7]]){
 test('Costo por URL con envío USD, IVA de ficha '+iva+' y proveedor '+declared,async()=>{
  const product=structuredClone(seed()),url='https://nissei.com/py/producto-ficticio-b';
  product.iva=iva;
  Object.assign(product.proveedores[1],{url,sinIva:true,costoEnvioUSD:2,costoEnvioArs:2000});
  if(declared!==undefined)product.proveedores[1].ivaAlicuota=declared;
  const {data,preview}=await open(product).save(url);
  a.equal(preview[0],expected);a.equal(data.compra,expected);
  const b=data.proveedores[1];
  a.equal(b.costoRealArs,expected);a.equal(b.ivaAlicuota,declared);
  a.equal(b.precioOriginal,12);a.equal(b.costoEnvioUSD,2);
  const reload=open(data);
  require('./helpers/app-functions.cjs').load(reload.c,['ordenarProveedoresComparacion']);
  a.equal(reload.c.ordenarProveedoresComparacion(data.proveedores,data.iva).find(x=>x.proveedor.url===url).costo,expected);
  a.equal(reload.view()[0],expected);a.equal(reload.c.prodProveedoresActuales[1].costoRealArs,expected);
  await reload.c.guardarProducto();
  a.equal(reload.saved[0].proveedores[1].costoRealArs,expected);
  a.deepEqual(reload.saved[0].proveedores.map(p=>p.precio),[16450,19740]);
 });
}
test('Alternar el flete en B sin retocar el precio, reabrir y volver a A conserva ambas ofertas',async()=>{
 const p=structuredClone(seed()),url='https://nissei.com/py/producto-ficticio-b';
 p.iva=10.5;Object.assign(p.proveedores[1],{url,sinIva:true});
 const x=open(p),{el,c}=x;
 require('./helpers/app-functions.cjs').load(c,['actualizarProveedorProducto']);
 el('pf-categoria').value='COMPRAS PARAGUAY';
 el('pf-cod-web').value=url;el('pf-cod-web').oninput();
 el('pf-envio-paraguay-usd').value='2';c.actualizarEnvioComprasParaguay('USD');
 a.equal(x.view()[0],25102.7);a.equal(c.prodProveedoresActuales[1].costoRealArs,25102.7);
 el('pf-envio-paraguay').value='20000';c.actualizarEnvioComprasParaguay('ARS');
 a.equal(x.view()[0],41812.7);
 const {data}=await x.save(url);
 a.equal(data.proveedores[1].costoRealArs,41812.7);
 a.equal(Object.hasOwn(data.proveedores[1],'costoEnvioUSD'),false);
 const reopened=open(data);
 a.equal(reopened.view()[0],41812.7);
 const back=await reopened.save(A);
 a.equal(back.data.compra,16450);a.equal(back.data.proveedor,'A');
 a.equal(back.data.proveedores[1].precioOriginal,12);
 a.equal(back.data.proveedores[1].costoEnvioArs,20000);
 a.equal(back.data.proveedores[1].costoRealArs,41812.7);
});

test('F4 manual: alta con referencia activa, búsqueda, edición y descarte sin inventar URL', async()=>{
 const {c,el}=open(seed(true));
 const writes=[],alerts=[],panels=[];
 let codes=0,discard=false;
 Object.assign(c,{prodData:[],currentRole:'admin',_prodBusquedaListaCache:new WeakMap(),
  _prodRevisionRetorno:null,actualizarStatProductos(){},_svReturnManualProductEditor:()=>false,
  restaurarScrollListaProductos(){},_block:id=>panels.push(id),
  contextoRetornoProductos:()=>()=>true,svConfirm:async()=>discard,
  notify:m=>alerts.push(m),reservarCodigoProductoAutomatico:async()=>{codes++;return 'P-101';},
  fbGuardarProducto:async(data,old,current)=>{
   a.ok(current());
   writes.push(JSON.parse(JSON.stringify(data)));
   c.prodData=[{...structuredClone(data),fbKey:'local'}];
   return true;
  }});
 c.document.querySelectorAll=()=>['pf-nombre','pf-cod-web','pf-descripcion'].map(el);
 const {functionSource}=require('./helpers/app-functions.cjs');
 for(const name of 'agregarFilaProveedor proveedoresConReferenciaDeValor editarPrecioProveedorMoneda actualizarProveedorProducto margenProductoDefault seleccionarProveedorProducto cerrarFormProducto firmaNavegacionEditorProducto _prodTextosBusqueda _prodNormalizarBusqueda _prodTextosBusquedaNormalizados _prodCoincideBusqueda'.split(' '))vm.runInContext(functionSource(name),c);
 c.abrirFormProducto(null);
 el('pf-nombre').value='Cámara taller';
 el('pf-unidad').value='Unidad';
 el('pf-iva').value='21';
 el('pf-margen-deseado').value='40';
 await c.guardarProducto();
 a.match(alerts.pop(),/URL exacta/);
 c.proveedoresData=c.proveedoresConReferenciaDeValor([{fbKey:'a',nombre:'A',activo:true}]);
 c.tienePermiso=()=>false;
 c.agregarFilaProveedor();
 a.match(alerts.pop(),/rol no permite/);a.equal(c.prodProveedoresActuales.length,0);
 c.tienePermiso=key=>key==='productos.agregarProveedor';
 c.agregarFilaProveedor();
 c.seleccionarProveedorProducto(0,'a');
 await c.guardarProducto();
 a.match(alerts.pop(),/URL exacta/);
 a.equal(codes,0);a.equal(writes.length,0);
 c.seleccionarProveedorProducto(0,manual.proveedorKey);
 c.editarPrecioProveedorMoneda(0,'ARS',16450);
 let focused='';
 el('pf-precio-gremio').focus=()=>{focused='costo'};
 a.equal(c.getMontoRaw(el('pf-compra')),0);
 await c.guardarProducto();
 a.equal(codes,0);a.equal(writes.length,0);
 a.match(alerts.pop(),/Referencia de valor.*Costo/);
 a.equal(focused,'costo');
 a.equal(c.prodProveedoresActuales[0].precio,16450);
 a.equal(c.getMontoRaw(el('pf-precio-gremio')),0);
 c._setMontoInput(el('pf-precio-gremio'),15000);
 c.calcPrecioDesdeGremio();
 await c.guardarProducto();
 a.equal(writes.length,1,alerts.join(' '));
 a.equal(codes,1);a.equal(panels.at(-1),'prod-list-view');
 const p=c.prodData[0];
 a.equal(p.proveedores[0].nombre,'REFERENCIA DE VALOR');a.equal(p.proveedores[0].precio,16450);
 a.equal(p.codWeb,'');a.equal(p.proveedores[0].proveedorKey,manual.proveedorKey);
 a.equal(p.compra,15000);a.equal(p.venta,21000);
 el('prod-search-field').value='nombre';
 a.ok(c._prodCoincideBusqueda(p,'camara'));
 a.ok(!c._prodCoincideBusqueda(p,'P-101'));
 el('prod-search-field').value='codigo';
 a.ok(c._prodCoincideBusqueda(p,'P-101'));
 c.abrirFormProducto('local');
 el('pf-nombre').value='Cambio descartado';
 a.equal(await c.cerrarFormProducto(),false);
 a.equal(panels.at(-1),'prod-form-view');
 discard=true;
 await c.cerrarFormProducto();
 a.equal(panels.at(-1),'prod-list-view');a.equal(writes.length,1);
 a.equal(el('prod-search-field').value,'codigo');
 c.abrirFormProducto('local');
 a.equal(el('pf-nombre').value,'CÁMARA TALLER');
 el('pf-nombre').value='Cámara taller nueva';
 await c.guardarProducto();
 a.equal(writes.length,2);a.equal(codes,1);
 a.equal(writes[1].fbKey,'local');a.equal(writes[1].nombre,'CÁMARA TALLER NUEVA');
 a.equal(writes[1].codWeb,'');a.equal(writes[1].compra,15000);a.equal(writes[1].proveedores[0].precio,16450);
});
