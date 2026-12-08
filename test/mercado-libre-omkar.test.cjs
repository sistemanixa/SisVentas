'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { consultarPrecioMercadoLibreOmkar } = require('../cotizador/mercado-libre-omkar');
const { normalizarFicha } = require('../cotizador/ficha-producto');

const product = 'https://www.mercadolibre.com.ar/cerradura/up/MLAU2980341696';
const ids = { productoId: 'MLAU2980341696' };
const detail = {
  site: 'MLA', id: 'MLA1473110405', product_id: 'MLA40865264', user_product_id: ids.productoId,
  title: 'Cerradura Suono', availability: 'InStock', price: {
    current: { currency: 'ARS', amount: 294058 },
    installments: { amount: { currency: 'ARS', amount: 65574.93 } }
  },
  offers: [{ price: { current: { currency: 'ARS', amount: 334078 } } }]
};

test('lee el precio principal de la publicación exacta, en ARS, con una sola consulta', async () => {
  let requests = 0;
  const result = await consultarPrecioMercadoLibreOmkar(product, ids, 'fake-key', async (url, options) => {
    requests++;
    assert.equal(url.href, 'https://mercado-libre-scraper.omkar.cloud/products/details?product=MLAU2980341696');
    assert.equal(options.headers['API-Key'], 'fake-key');
    assert.equal(options.redirect, 'error');
    return Response.json(detail);
  });
  assert.equal(requests, 1);
  assert.equal(result.precioArs, 294058);
  assert.equal(result.disponibilidad, 'disponible');
  assert.equal(result.fuente, 'mercado_libre_omkar');
});

test('acepta una ficha MLAU exacta sin sustituir una oferta fijada ni otro producto', async () => {
  const ficha = { ...detail, id: ids.productoId, product_id: null };
  const leer = body => async () => Response.json(body);
  const resultado = await consultarPrecioMercadoLibreOmkar(product, ids, 'fake-key', leer(ficha));
  assert.equal(resultado.precioArs, detail.price.current.amount);
  assert.equal(resultado.catalogProductId, ids.productoId);
  assert.equal(resultado.itemId, ids.productoId);
  for (const invalida of [
    { ...ficha, id: 'MLAU9999999999' },
    { ...ficha, user_product_id: 'MLAU9999999999' },
    { ...ficha, user_product_id: null },
    { ...ficha, site: 'MLB' }
  ]) await assert.rejects(consultarPrecioMercadoLibreOmkar(product, ids, 'fake-key', leer(invalida)), /publicación distinta/);
  await assert.rejects(consultarPrecioMercadoLibreOmkar(product, { ...ids, itemId: detail.id }, 'fake-key', leer(ficha)), /publicación distinta/);
  await assert.rejects(consultarPrecioMercadoLibreOmkar('https://meli.la/Abc123', {}, 'fake-key', leer(ficha)), /publicación distinta/);
});

test('una ficha MLAU sin precio principal válido no usa cuotas, ofertas ni precios anteriores', async () => {
  for (const current of [undefined, null, { currency:'ARS', amount:0 }, { currency:'ARS', amount:-1 },
    { currency:'ARS', amount:'123' }, { currency:'USD', amount:123 }]) {
    await assert.rejects(consultarPrecioMercadoLibreOmkar(product, ids, 'fake-key', async () => Response.json({
      ...detail, id:ids.productoId, price:{ current, previous:{currency:'ARS',amount:999},
        installments:{amount:{currency:'ARS',amount:100}} }
    })), /precio principal válido/);
  }
});

test('la variante exacta agotada se informa sin inventar precio y no como identidad distinta', async () => {
  await assert.rejects(consultarPrecioMercadoLibreOmkar(product, ids, 'fake-key', async () => Response.json({
    ...detail, id:ids.productoId, price:null, availability:'OutOfStock'
  })), /Este producto no está disponible\. Elegí otra variante o cambiá el enlace\./);
});

test('stock cero bloquea también el precio positivo de una oferta pausada', async () => {
  for (const stock of [{has_stock:false}, {available_quantity:0}, {available_quantity:-1}]) {
    let calls=0;
    await assert.rejects(consultarPrecioMercadoLibreOmkar(product, ids, 'fake-key', async()=>{
      calls++;return Response.json({...detail,availability:'InStock',stock});
    }), /Este producto no está disponible/);
    assert.equal(calls,1);
  }
  await assert.rejects(consultarPrecioMercadoLibreOmkar(product,ids,'fake-key',async()=>Response.json({
    ...detail,availability:'OutOfStock',stock:{has_stock:true,available_quantity:3}
  })), /Este producto no está disponible/);
});

test('oferta exacta sin metadatos de catálogo distingue pausa, precio válido y asociación contradictoria', async () => {
  const selected={...ids,itemId:detail.id};
  const old={...detail,product_id:null,user_product_id:null,parent_product_id:null,stock:{has_stock:true,available_quantity:2}};
  const read=d=>async()=>Response.json(d);
  assert.equal((await consultarPrecioMercadoLibreOmkar(product,selected,'fake-key',read(old))).precioArs,detail.price.current.amount);
  await assert.rejects(consultarPrecioMercadoLibreOmkar(product,selected,'fake-key',read({...old,stock:{has_stock:false,available_quantity:0}})), /Este producto no está disponible/);
  for(const bad of [{...old,id:'MLA9999999999'},{...old,user_product_id:'MLAU9999999999'},{...old,product_id:'MLA9999999999'}]) {
    await assert.rejects(consultarPrecioMercadoLibreOmkar(product,selected,'fake-key',read(bad)), /publicación distinta/);
  }
  // Una respuesta ajena agotada sigue siendo identidad distinta, no stock del producto solicitado.
  await assert.rejects(consultarPrecioMercadoLibreOmkar(product,selected,'fake-key',read({...old,user_product_id:'MLAU9999999999',availability:'OutOfStock'})), /publicación distinta/);
});

test('catálogos de búsqueda conservan identidad aunque el fragmento esté recortado o no tenga tracking', async () => {
  for(const catalog of ['MLA41654272','MLAU2980341696']) {
    const path=catalog.startsWith('MLAU')?'up':'p';
    const selected={itemId:'MLA2265923979',productoId:catalog};
    const returned={...detail,id:'MLA3575677156',product_id:catalog.startsWith('MLAU')?'MLA41654272':catalog,user_product_id:catalog.startsWith('MLAU')?catalog:null};
    for(const fragment of [
      'polycard_client=search-nordic&wid=MLA2265923979&sid=search&searchVariation='+catalog+'&position',
      'polycard_client=search-desktop&search_layout=grid&type=product&tracking_id=ficticio&wid=MLA2265923979&sid=sear',
      'polycard_client=search-nordic&search_layout=stack&type=product&tracking_id=ficticio&wid=MLA2265923979&si'
    ]) {
      let calls=0;const link='https://www.mercadolibre.com.ar/ejemplo/'+path+'/'+catalog+'#'+fragment;
      const result=await consultarPrecioMercadoLibreOmkar(link,selected,'fake-key',async url=>{
        calls++;assert.equal(url.searchParams.get('product'),catalog);return Response.json(returned);
      });
      assert.equal(calls,1);assert.equal(result.precioArs,detail.price.current.amount);
      await assert.rejects(consultarPrecioMercadoLibreOmkar(link,selected,'fake-key',async()=>Response.json({...returned,product_id:'MLA9999999999',user_product_id:'MLAU9999999999',parent_product_id:catalog})),/publicación distinta/);
    }
  }
});

test('fragmentos ambiguos y filtros explícitos siguen exigiendo el item fijado', async()=>{
  const selected={itemId:detail.id,productoId:ids.productoId};
  for(const suffix of ['#wid='+detail.id,'#polycard_client=search-desktop&tracking_id=x&wid='+detail.id,
    '#polycard_client=search-desktop&sid=search&wid='+detail.id+'&wid='+detail.id,
    '?pdp_filters=item_id%3A'+detail.id+'#polycard_client=search-desktop&sid=search&wid='+detail.id]) {
    await assert.rejects(consultarPrecioMercadoLibreOmkar(product+suffix,selected,'fake-key',async url=>{
      assert.equal(url.searchParams.get('product'),detail.id);return Response.json({...detail,id:'MLA9999999999'});
    }),/publicación distinta/);
  }
});

test('el cotizador traslada la variante no disponible sin precio ficticio ni respaldo repetido', async () => {
  const index = fs.readFileSync(require.resolve('../cotizador/index.js'), 'utf8');
  let consultas = 0;
  const cotizar = vm.runInNewContext('(' + index.match(/^async function cotizarMercadoLibre\([\s\S]+?^\}/m)[0] + ')', {
    process:{env:{OMKAR_MERCADO_LIBRE_API_KEY:'fake-key'}}, normalizarUrl:u=>u, esUrlMercadoLibre:()=>true,
    idsMercadoLibreDesdeUrl:()=>ids,
    consultarPrecioMercadoLibreOmkar:(...args)=>consultarPrecioMercadoLibreOmkar(...args, async()=>{
      consultas++; return Response.json({...detail,id:ids.productoId,price:null,availability:'OutOfStock'});
    }),
    identidadAlta:()=>({ok:true}), validarIdentidadProducto:()=>({ok:true}),
    extraerProductoMercadoLibreSeo:()=>assert.fail('No repetir consulta de variante agotada'),
    adquirirNavegador:()=>assert.fail('No lanzar navegador para variante agotada')
  });
  await assert.rejects(cotizar({proveedor:{nombre:'Mercado Libre'},url:product,producto:detail.title}),
    /Este producto no está disponible\. Elegí otra variante o cambiá el enlace\./);
  assert.equal(consultas, 1);
});

test('el enlace copiado de búsqueda consulta la ficha de catálogo y verifica su identidad exacta', async () => {
  const catalogo = 'MLA41654272';
  const seleccionado = { itemId: 'MLA2265923979', productoId: catalogo };
  const enlace = 'https://www.mercadolibre.com.ar/interruptor/p/' + catalogo
    + '#polycard_client=search-desktop&tracking_id=ficticio&wid=MLA2265923979&sid=search';
  const respuesta = { ...detail, id: 'MLA3575677156', product_id: catalogo };
  const leer = body => async url => {
    assert.equal(url.searchParams.get('product'), catalogo);
    return Response.json(body);
  };
  const resultado = await consultarPrecioMercadoLibreOmkar(enlace, seleccionado, 'fake-key', leer(respuesta));
  assert.equal(resultado.itemId, respuesta.id);
  await assert.rejects(consultarPrecioMercadoLibreOmkar(enlace, seleccionado, 'fake-key', leer({
    ...respuesta, product_id: 'MLA11111111', parent_product_id: catalogo
  })), /publicación distinta/);

  for (const fijo of [
    enlace + '&item_id=MLA2265923979',
    enlace.replace('#', '?pdp_filters=item_id%3AMLA2265923979#'),
    enlace.replace('#', '?wid=MLA2265923979#'),
    enlace.replace(/#.*$/, '#wid=MLA2265923979')
  ]) {
    await assert.rejects(consultarPrecioMercadoLibreOmkar(fijo, seleccionado, 'fake-key', async url => {
      assert.equal(url.searchParams.get('product'), seleccionado.itemId);
      return Response.json(respuesta);
    }), /publicación distinta/);
  }
});

test('la ficha reutiliza la respuesta del precio y toma sólo una imagen HTTPS de Mercado Libre', async () => {
  const resultado = await consultarPrecioMercadoLibreOmkar(product, ids, 'fake-key', async () =>
    Response.json({
      ...detail, description: 'Descripción del producto', images: [
        { link: 'https://mlstatic.com.example/otra.webp' },
        { link: 'http://http2.mlstatic.com/insegura.webp' },
        { link: 'https://http2.mlstatic.com/producto.webp' }
      ]
    }));
  assert.deepEqual(resultado.ficha, {
    nombre: detail.title, detalle: 'Descripción del producto',
    imagenUrl: 'https://http2.mlstatic.com/producto.webp', fuente: 'mercado_libre_omkar'
  });
});

test('el cotizador usa Omkar también cuando el actualizador solicita la ficha del favorito', async () => {
  const index = fs.readFileSync(require.resolve('../cotizador/index.js'), 'utf8');
  let consultas = 0;
  const cotizarMercadoLibre = vm.runInNewContext(
    '(' + index.match(/^async function cotizarMercadoLibre\([\s\S]+?^\}/m)[0] + ')', {
      process: { env: { OMKAR_MERCADO_LIBRE_API_KEY: 'fake-key' } },
      normalizarUrl: url => url,
      esUrlMercadoLibre: () => true,
      idsMercadoLibreDesdeUrl: () => ids,
      consultarPrecioMercadoLibreOmkar: (...args) => consultarPrecioMercadoLibreOmkar(...args, async () => {
        consultas++;
        return Response.json({ ...detail, description: 'Ficha del favorito' });
      }),
      extraerProductoMercadoLibreApi: () => assert.fail('La clave activa debe evitar el lector anterior'),
      identidadAlta: () => ({ ok:true }),
      validarIdentidadProducto: () => ({ ok:true }),
      normalizarFicha
    });
  const resultado = await cotizarMercadoLibre({ proveedor: {nombre:'Mercado Libre'}, url:product, incluirFicha:true });
  assert.equal(consultas, 1);
  assert.equal(resultado.fuente, 'mercado_libre_omkar');
  assert.equal(resultado.precioArs, 294058);
  assert.equal(resultado.ficha.detalle, 'Ficha del favorito');
});


test('el item explícito tiene prioridad y la respuesta debe corresponder también al catálogo', async () => {
  const item = { itemId: detail.id, productoId: 'MLA40865264' };
  const respond = body => async url => {
    assert.equal(url.searchParams.get('product'), detail.id);
    return Response.json(body);
  };
  await consultarPrecioMercadoLibreOmkar(product, item, 'fake-key', respond(detail));
  await assert.rejects(consultarPrecioMercadoLibreOmkar(product, item, 'fake-key',
    respond({ ...detail, product_id: 'MLA00000000' })), /publicación distinta/);
});

test('un enlace corto se consulta sin parámetros privados y se exige una publicación argentina', async () => {
  await assert.rejects(consultarPrecioMercadoLibreOmkar('https://meli.la/Abc123?tracking=secret', {}, 'fake-key', async url => {
    assert.equal(url.searchParams.get('product'), 'https://meli.la/Abc123');
    return Response.json({ ...detail, site: 'MLB' });
  }), /publicación distinta/);
});

test('rechaza moneda, precio y dominio inválidos aunque las cuotas contengan importes válidos', async () => {
  const detailUSD = { ...detail, price: { ...detail.price, current: { currency: 'USD', amount: 42 } } };
  await assert.rejects(consultarPrecioMercadoLibreOmkar(product, ids, 'fake-key', async () => Response.json(detailUSD)), /precio principal/);
  await assert.rejects(consultarPrecioMercadoLibreOmkar('https://mercadolibre.com.ar.invalid/producto', ids, 'fake-key',
    async () => assert.fail('El enlace externo no se debe consultar')), /debe identificar/);
});

test('informa el límite de consultas y el rechazo de la credencial sin revelar la respuesta', async () => {
  await assert.rejects(consultarPrecioMercadoLibreOmkar(product, ids, 'fake-key', async () =>
    new Response('private', { status: 429 })), /límite de consultas/);
  await assert.rejects(consultarPrecioMercadoLibreOmkar(product, ids, 'fake-key', async () =>
    new Response('private', { status: 403 })), { message: 'El servicio de precios de Mercado Libre rechazó la credencial.' });
});

test('reintenta una vez sólo ante un límite temporal de frecuencia', async () => {
  let consultas = 0;
  const inicio = Date.now();
  const result = await consultarPrecioMercadoLibreOmkar(product, ids, 'fake-key', async () => {
    consultas++;
    if (consultas === 1) return Response.json({code:'rate_limited'}, {status:429, headers:{'Retry-After':'1'}});
    assert.ok(Date.now()-inicio >= 900);
    return Response.json(detail);
  });
  assert.equal(consultas, 2);
  assert.equal(result.precioArs, 294058);
  consultas = 0;
  await assert.rejects(consultarPrecioMercadoLibreOmkar(product, ids, 'fake-key', async () => {
    consultas++;
    return Response.json({code:'quota_exceeded'}, {status:429});
  }), /límite de consultas/);
  assert.equal(consultas, 1);
});
