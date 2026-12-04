'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { consultarPrecioMercadoLibreOmkar } = require('../cotizador/mercado-libre-omkar');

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
