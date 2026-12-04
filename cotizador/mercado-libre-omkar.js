'use strict';

const endpoint = 'https://mercado-libre-scraper.omkar.cloud/products/details';

function productoSolicitado(urlExacta, { itemId, productoId }) {
  const url = new URL(urlExacta);
  if (url.protocol !== 'https:' || url.username || url.password || url.port) {
    throw new Error('El enlace de Mercado Libre debe usar HTTPS.');
  }
  if (/(^|\.)mercadolibre\.com\.ar$/i.test(url.hostname)) {
    if (itemId || productoId) return itemId || productoId;
  } else if (url.hostname === 'meli.la' && /^\/[A-Za-z0-9]+\/?$/.test(url.pathname)) {
    return url.origin + url.pathname;
  }
  throw new Error('El enlace debe identificar un producto de Mercado Libre Argentina.');
}

async function consultarPrecioMercadoLibreOmkar(urlExacta, ids, apiKey, request = fetch) {
  const url = new URL(endpoint);
  url.searchParams.set('product', productoSolicitado(urlExacta, ids));
  let response;
  try {
    response = await request(url, {
      headers: { 'API-Key': apiKey, Accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(12000)
    });
  } catch (_) {
    throw new Error('No se pudo conectar con el servicio de precios de Mercado Libre.');
  }
  if (!response.ok) {
    await response.body?.cancel();
    if (response.status === 429) throw new Error('Se alcanzó el límite de consultas de precios de Mercado Libre.');
    if (response.status === 401 || response.status === 403) {
      throw new Error('El servicio de precios de Mercado Libre rechazó la credencial.');
    }
    throw new Error(`El servicio de precios de Mercado Libre respondió HTTP ${response.status}.`);
  }

  const detalle = await response.json().catch(() => null);
  const productoDevuelto = ids.productoId?.startsWith('MLAU')
    ? detalle?.user_product_id === ids.productoId
    : [detalle?.product_id, detalle?.parent_product_id].includes(ids.productoId);
  if (detalle?.site !== 'MLA' || !/^MLA\d{6,}$/.test(detalle.id) ||
      (ids.itemId && detalle.id !== ids.itemId) || (ids.productoId && !productoDevuelto) ||
      !String(detalle.title || '').trim()) {
    throw new Error('El servicio de precios devolvió una publicación distinta.');
  }

  const actual = detalle.price?.current;
  if (actual?.currency !== 'ARS' || !Number.isFinite(actual.amount) || actual.amount <= 0) {
    throw new Error('La publicación no devolvió un precio principal válido en pesos.');
  }
  const anterior = detalle.price?.previous;
  const precioOriginalArs = anterior?.currency === 'ARS' && Number.isFinite(anterior.amount) && anterior.amount > actual.amount
    ? anterior.amount : actual.amount;
  const disponibilidad = detalle.availability === 'InStock' ? 'disponible'
    : detalle.availability === 'OutOfStock' ? 'sin_stock' : 'no_verificada';
  return {
    titulo: detalle.title.trim(),
    precioArs: actual.amount,
    precioActualArs: actual.amount,
    precioOriginalArs,
    enPromocion: precioOriginalArs > actual.amount,
    porcentajeDescuento: Math.round((1 - actual.amount / precioOriginalArs) * 100),
    itemId: detalle.id,
    catalogProductId: detalle.product_id || '',
    moneda: actual.currency,
    disponibilidad,
    fuente: 'mercado_libre_omkar'
  };
}

module.exports = { consultarPrecioMercadoLibreOmkar };
