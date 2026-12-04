'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { functionSource } = require('./helpers/app-functions.cjs');

const enlace = 'https://comprasparaguay.com.ar/ssd_1024/';
const oferta = '/ssd-tienda__4321/';
const enlaceOtro = 'https://www.biosegur.com.ar/ssd';
const paraguay = {fbKey:'paraguay',nombre:'Compras Paraguay',web:'https://www.comprasparaguai.com.br'};
const biosegur = {fbKey:'biosegur',nombre:'Biosegur',web:'https://www.biosegur.com.ar'};
const proveedorUrl = 'https://cotizador.example.test/cotizar';
const modelos = {
  '/ssd_1024/':{url:'/ssd_1024/',nome:'SSD',ocultar_preco:false,produtos:[
    {url:oferta,loja:{nome:'Tienda'},ocultar_preco:false,preco_dolar:85.55}
  ]},
  [oferta]:{url:oferta,nome:'SSD',loja:{nome:'Tienda'},ocultar_preco:false,disponivel:true,preco_dolar:85.55}
};

function preparar({estadoParaguay=200}={}){
  const solicitudes=[],resultados=[];
  const proveedores=[
    {nombre:biosegur.nombre,url:enlaceOtro,precio:200},
    {nombre:paraguay.nombre,url:enlace,precio:0,costoEnvioUSD:4}
  ];
  const campos={'pf-codigo':{value:'SSD-PRUEBA'},'pf-nombre':{value:'SSD de prueba'}};
  const ctx=vm.createContext({
    window:{SVCommercialMoney:require('../js/core/commercial-money.v1.js'),tienePermiso:()=>true},
    document:{getElementById:id=>campos[id]},URL,AbortController,
    _cotizacionProductoActiva:null,_cotizacionProductoSecuencia:0,editingProdId:'ssd',
    SISVENTAS_FUNCTIONS:{cotizadorProveedor:'https://cotizador.example.test'},
    proveedoresData:[biosegur,paraguay],prodProveedoresActuales:proveedores,
    obtenerDolarReferenciaProducto:()=>({valor:1645,tipo:'oficial'}),
    setTimeout:()=>0,clearTimeout(){},notify(){},sincronizarUrlGeneralProveedorProducto(){},
    proveedorVisibleEnProducto:()=>true,esProveedorReferenciaValor:()=>false,
    proveedorAutomaticoDeFila:()=>false,identidadProveedorConfirmadaParaUrl:()=>false,
    proveedorProductoEsFavorito:()=>false,normalizarUrlProveedorProducto:v=>v,
    firmaEstadoCotizacionProducto:()=> 'prueba',actualizarBloqueoControlesCotizacionProducto(){},
    cotizacionProductoSigueActiva:()=>true,restaurarBotonCotizacionProveedores(){},
    headersCotizadorProtegido:async()=>({'Authorization':'Bearer ficticio'}),
    procesarResultadoCotizacionProveedores(r,filas){resultados.push({r,filas});return r.resultados.length;},
    fetch:async(input,options)=>{
      solicitudes.push({input,options});
      const url=new URL(input);
      if(url.hostname==='api.comprasparaguai.com.br'){
        const body = modelos[url.pathname];
        assert(body,url.pathname);
        return {ok:estadoParaguay===200,status:estadoParaguay,headers:{get:()=> 'application/json'},json:async()=>body};
      }
      assert.equal(input,proveedorUrl);
      return new Response(JSON.stringify({ok:true,precioArs:130000,moneda:'ARS',url:enlaceOtro,identidad:{ok:true}}));
    }
  });
  vm.runInContext(fs.readFileSync('js/modules/product-url-import.js','utf8'),ctx);
  vm.runInContext(['cotizarPreciosProveedores','cotizarProveedoresCloudRun'].map(functionSource).join('\n'),ctx);
  return {solicitudes,resultados,consultar:i=>ctx.cotizarPreciosProveedores(i),proveedores};
}

test('el botón de la fila admite un modelo argentino y obtiene precio USD sin consultar al servidor',async()=>{
  const c=preparar();
  await c.consultar(1);
  assert.deepEqual(c.solicitudes.map(r=>r.input),[
    'https://api.comprasparaguai.com.br/ssd_1024/','https://api.comprasparaguai.com.br'+oferta
  ]);
  for(const {options} of c.solicitudes) {
    assert.equal(options.credentials,'omit');
    assert.equal(options.headers.Authorization,undefined);
  }
  const {r,filas}=c.resultados[0];
  assert.equal(filas[0].idx,1);
  const cotizacion=r.resultados[0];
  assert.equal(cotizacion.precio,140729.75);
  assert.equal(cotizacion.precioOriginal,85.55);
  assert.equal(cotizacion.monedaOriginal,'USD');
  assert.equal(cotizacion.tiendaOrigen,'Tienda');
  assert.equal(cotizacion.urlOferta,'https://comprasparaguay.com.ar'+oferta);
  assert.equal(cotizacion.url,enlace);
  assert.equal(c.proveedores[1].costoEnvioUSD,4);
});

test('cotización mixta mantiene la ruta de Biosegur y comunica el error real de Paraguay por separado',async()=>{
  const c=preparar({estadoParaguay:403});
  await c.consultar();
  assert.equal(c.solicitudes.filter(r=>r.input===proveedorUrl).length,1);
  const externo=c.solicitudes.find(r=>r.input===proveedorUrl);
  assert.equal(JSON.parse(externo.options.body).proveedorKey,'biosegur');
  const [local,exterior]=c.resultados[0].r.resultados;
  assert.equal(local.precio,130000);
  assert.equal(exterior.precio,0);
  assert.match(exterior.error,/HTTP 403/);
});
