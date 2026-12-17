'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { functionSource } = require('./helpers/app-functions.cjs');

const url = 'https://comprasparaguay.com.ar/ssd__1234/';
const paraguay = {fbKey:'paraguay',nombre:'Compras Paraguay',web:'https://www.comprasparaguai.com.br'};
const otro = {proveedorKey:'local',nombre:'Proveedor local',precio:180000,url:'https://example.test/ssd'};
const localRow = {proveedorKey:'paraguay',nombre:paraguay.nombre,url,precio:194110,moneda:'USD',precioOriginal:118,monedaOriginal:'USD',costoEnvioUSD:5};
const initial = {fbKey:'ssd',codigo:'SSD-1',nombre:'SSD',gremio:200000,compra:200000,proveedores:[otro,localRow]};

function preparar(opciones={}){
  const producto=structuredClone(initial), solicitudes=[], guardados=[], avisos=[];
  const remoto=structuredClone(producto);
  let permisoExterior=opciones.permisoExterior!==false;
  if(opciones.legacy){
    delete producto.proveedores[1].proveedorKey;
    delete remoto.proveedores[1].proveedorKey;
  }
  if(opciones.urlEnServidor) remoto.proveedores[1].url=opciones.urlEnServidor;
  if(opciones.transporte)remoto.proveedores[1].costoEnvioUSD=7.55;
  const boton={innerHTML:'Actualizar',disabled:false,dataset:{providerIndex:'1'},setAttribute(){},removeAttribute(){}};
  const estado={style:{}};
  const ctx=vm.createContext({
    window:{
      SVCommercialMoney:require('../js/core/commercial-money.v1.js'),
      tienePermiso:permiso=>permiso==='productos.editar'&&opciones.permisoEditar!==false,
      fbDB:{},fbRef:(_,path)=>path,
      fbRunTransaction:async(path,actualizar,config)=>{
        assert.equal(path,'sisventas/productos/ssd');
        assert.equal(config.applyLocally,false);
        const next=actualizar(remoto);
        if(!next)return {committed:false};
        guardados.push(structuredClone(next));
        return {committed:true,snapshot:{val:()=>structuredClone(next)}};
      }
    },
    document:{querySelectorAll:()=>[boton],getElementById:()=>estado},
    prodData:{ssd:producto},editingProdId:'ssd',_actualizacionFichaEnCurso:false,_prodDetalleOrigen:'productos',
    FB_PATHS:{productos:'sisventas/productos'},_actualizadorSesionPrecios:{candidatos:[]},
    SISVENTAS_FUNCTIONS:{cotizadorProveedor:'https://cotizador.example.test'},
    proveedoresData:opciones.maestros||[paraguay], productosBiosegurActualizables:()=>[],
    proveedoresVinculadosProducto:p=>p.proveedores,productoEstaActivo:()=>true,esProductoManoDeObra:()=>false,
    proveedorVisibleEnProducto:()=>permisoExterior,proveedorProductoEsFavorito:()=>false,
    obtenerDolarReferenciaProducto:()=>({valor:1645,tipo:'oficial',fuenteFecha:'2026-11-30T15:00:00Z'}),
    evaluarIdentidadCotizacionProveedor:(pv,enlace,result)=>({requiereConfirmacion:!result?.identidad?.ok}),
    _costoProveedorProductoSinAuditar:()=>194110,precioGremioARSDesdeProducto:()=>200000,
    precioVentaCanonicoProducto:()=>({precioARS:300000}),factorIvaProveedorProducto:()=>1,
    costoEnvioProveedorProducto:p=>p.costoEnvioUSD*1645,
    parsePrecioProveedorARS:Number,urlsProveedorEquivalentes:(a,b)=>a===b,
    datosVariacionBloqueadaResultado:()=>({requiereAprobacion:false}),
    svFechaLocalISO:()=> '2026-12-03',escapeHTML:String,notify:m=>avisos.push(m),verProducto(){},
    URL,AbortController,setTimeout:()=>0,clearTimeout(){},console:{warn(){}},
    fetch:async(input,options)=>{
      solicitudes.push({input,options});
      assert.equal(input,'https://api.comprasparaguai.com.br/ssd__1234/');
      assert.equal(options.credentials,'omit');
      if(opciones.caida)throw Error('Proveedor no disponible');
      if(opciones.revocar)permisoExterior=false;
      return new Response(JSON.stringify({url:'/ssd__1234/',nome:'SSD',loja:{nome:'Tienda'},ocultar_preco:false,
        preco_dolar:120,disponivel:true}),{headers:{'Content-Type':'application/json'}});
    }
  });
  vm.runInContext(fs.readFileSync('js/modules/product-url-import.js','utf8'),ctx);
  const nombres=['enlacesComprasParaguayDesdeFicha','_svCargaOperacion_actualizarProveedoresDesdeFicha','cotizarProveedoresCloudRun',
    'itemProveedorAutomatico','esProveedorReferenciaValor','actualizadorClaveItem','actualizadorClaveCandidato','productoActualizadorActivo',
    'proveedorRevisionCoincide','validarResultadoActualizadorProveedor','actualizadorVersionProveedorPrecio','actualizadorFirmaGuardado',
    'productoConResultadosActualizador','datosActualizadosProductoBiosegur','guardarCandidatosSegurosActualizador'];
  vm.runInContext(nombres.map(functionSource).join('\n'),ctx);
  return {solicitudes,guardados,avisos,boton,producto,ejecutar:(indice=1)=>ctx._svCargaOperacion_actualizarProveedoresDesdeFicha(indice)};
}

test('el botón de ficha cotiza y guarda la fila de Paraguay con USD, tienda y envío, conservando el otro proveedor',async()=>{
  const c=preparar();
  await c.ejecutar();
  assert.equal(c.solicitudes.length,1);
  assert.equal(c.guardados.length,1);
  assert.deepEqual(c.guardados[0].proveedores[0],otro);
  const fila=c.guardados[0].proveedores[1];
  assert.equal(fila.precio,197400);
  assert.equal(fila.moneda,'ARS');
  assert.equal(fila.precioOriginal,120);
  assert.equal(fila.conversion.fuenteFecha,'2026-11-30T15:00:00Z');
  assert.equal(fila.monedaOriginal,'USD');
  assert.equal(fila.costoEnvioUSD,5);
  assert.equal(fila.costoRealArs,205625);
  assert.equal(fila.tiendaOrigen,'Tienda');
  assert.equal(fila.urlOferta,url);
  assert.equal(c.guardados[0].compra,200000);
  assert.equal(c.boton.disabled,false);
  assert.match(c.avisos.at(-1),/guardado/);
});

test('una fila histórica sin clave admite un único proveedor registrado por nombre',async()=>{
  const c=preparar({legacy:true});
  await c.ejecutar();
  assert.equal(c.solicitudes.length,1);
  assert.equal(c.guardados.length,1);
});

test('el guardado conserva el precio si la URL de la fila cambió en el servidor',async()=>{
  const c=preparar({urlEnServidor:'https://comprasparaguay.com.ar/otra__5678/'});
  await c.ejecutar();
  assert.equal(c.solicitudes.length,1);
  assert.equal(c.guardados.length,0);
  assert.equal(c.producto.proveedores[1].precio,194110);
});

test('una fila oculta, un proveedor inactivo o ambiguo y un permiso revocado no guardan',async()=>{
  for(const opciones of [{permisoExterior:false},{permisoEditar:false},{maestros:[{...paraguay,activo:false}]},
    {legacy:true,maestros:[paraguay,{...paraguay,fbKey:'otro'}]}]){
    const c=preparar(opciones);
    await c.ejecutar();
    assert.equal(c.solicitudes.length,0);
    assert.equal(c.guardados.length,0);
  }
  const c=preparar({revocar:true});
  await c.ejecutar();
  assert.equal(c.solicitudes.length,1);
  assert.equal(c.guardados.length,0);
});

for(const reason of ['caida','transporte'])test('V4-27 conserva moneda, precio y fecha si cambia el transporte o falla la fuente: '+reason,async()=>{
 const f=preparar({[reason]:true});
 const before=structuredClone(f.producto);
 await f.ejecutar();
 assert.equal(f.solicitudes.length,1);
 assert.equal(f.guardados.length,0);
 assert.deepEqual(f.producto,before);
 assert.equal(f.boton.disabled,false);
});
