'use strict';

const { setTimeout: esperar } = require('node:timers/promises');
const endpoint = 'https://mercado-libre-scraper.omkar.cloud/products/details';

function referenciaDeBusqueda(url, { itemId, productoId }) {
  if (!itemId || !productoId || !/\/u?p\/MLA[A-Z]*-?\d{6,}\/?$/i.test(url.pathname)) return false;
  const fragmento = new URLSearchParams(url.hash.slice(1));
  if (url.searchParams.has('wid') || url.searchParams.has('item_id') ||
      fragmento.has('item_id') || ['pdp_filters', 'filters', 'filter'].some(nombre =>
        /item_id\s*[:=]/i.test(url.searchParams.get(nombre) || '') ||
        /item_id\s*[:=]/i.test(fragmento.get(nombre) || ''))) return false;
  // Los enlaces compartidos pueden cortar los últimos parámetros del fragmento.
  // Basta una procedencia de búsqueda inequívoca; un filtro explícito de oferta
  // nunca se descarta. No depender de que sid/tracking sean el último campo.
  const origenBusqueda = /^search(?:-[a-z]+)?$/.test(fragmento.get('polycard_client') || '') &&
    (fragmento.get('sid') === 'search' || fragmento.get('searchVariation') === productoId ||
      (Boolean(fragmento.get('tracking_id')) &&
        /^(grid|stack)$/.test(fragmento.get('search_layout') || '') && fragmento.get('type') === 'product'));
  return origenBusqueda && fragmento.getAll('wid').length === 1 &&
    fragmento.get('wid')?.toUpperCase().replace(/-/g, '') === itemId;
}

function productoSolicitado(url, { itemId, productoId }) {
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

function esImagenMercadoLibre(enlace) {
  if (typeof enlace !== 'string') return false;
  try {
    const imagen = new URL(enlace);
    return imagen.protocol === 'https:' && !imagen.username && !imagen.password && !imagen.port &&
      /(^|\.)mlstatic\.com$/i.test(imagen.hostname);
  } catch (_) {
    return false;
  }
}

async function consultarPrecioMercadoLibreOmkar(urlExacta, ids, apiKey, request = fetch) {
  const publicacion = new URL(urlExacta);
  // El wid de un resultado de búsqueda describe la tarjeta desde la que se navegó.
  // Un enlace fijado a una oferta conserva su item y su validación exacta.
  const vieneDeBusqueda = referenciaDeBusqueda(publicacion, ids);
  const referencia = vieneDeBusqueda ? { productoId: ids.productoId } : ids;
  const url = new URL(endpoint);
  url.searchParams.set('product', productoSolicitado(publicacion, referencia));
  async function solicitar() {
    try {
      return await request(url, {
        headers: { 'API-Key': apiKey, Accept: 'application/json' },
        redirect: 'error',
        signal: AbortSignal.timeout(12000)
      });
    } catch (_) {
      throw new Error('No se pudo conectar con el servicio de precios de Mercado Libre.');
    }
  }
  let response = await solicitar();
  if (response.status === 429) {
    const limite = await response.json().catch(() => null);
    const segundos = Number(response.headers.get('Retry-After') ?? limite?.retry_after_seconds ?? 1);
    if (limite?.code === 'rate_limited' && Number.isFinite(segundos) && segundos >= 0 && segundos <= 5) {
      await esperar(Math.max(1000, Math.ceil(segundos * 1000)));
      response = await solicitar();
    }
  }
  if (!response.ok) {
    if (!response.bodyUsed) await response.body?.cancel();
    if (response.status === 429) throw new Error('Se alcanzó el límite de consultas de precios de Mercado Libre.');
    if (response.status === 401 || response.status === 403) {
      throw new Error('El servicio de precios de Mercado Libre rechazó la credencial.');
    }
    throw new Error(`El servicio de precios de Mercado Libre respondió HTTP ${response.status}.`);
  }

  const detalle = await response.json().catch(() => null);
  const productoDevuelto = referencia.productoId?.startsWith('MLAU')
    ? detalle?.user_product_id === referencia.productoId
    : detalle?.product_id === referencia.productoId ||
      (!vieneDeBusqueda && detalle?.parent_product_id === referencia.productoId);
  // Las fichas /up/ nuevas pueden devolver el MLAU como id, sin un item MLA.
  // Sólo se acepta si coincide con la referencia solicitada y su user_product_id;
  // una oferta fijada por item sigue exigiendo ese item exacto.
  const fichaUsuarioExacta = !referencia.itemId && /^MLAU\d{6,}$/.test(referencia.productoId || '') &&
    detalle?.id === referencia.productoId && productoDevuelto;
  // Las ofertas antiguas pueden omitir su asociación al catálogo. El item
  // solicitado sigue siendo prueba de identidad, pero nunca se ignora una
  // asociación contradictoria que sí haya sido informada.
  const itemExactoSinCatalogo = referencia.itemId && detalle?.id === referencia.itemId &&
    [detalle.product_id, detalle.user_product_id, detalle.parent_product_id].every(id => id == null || id === '');
  if (detalle?.site !== 'MLA' || (!/^MLA\d{6,}$/.test(detalle.id) && !fichaUsuarioExacta) ||
      (referencia.itemId && detalle.id !== referencia.itemId) ||
      (referencia.productoId && !productoDevuelto && !itemExactoSinCatalogo) ||
      typeof detalle.title !== 'string' || !detalle.title.trim()) {
    throw new Error('El servicio de precios devolvió una publicación distinta.');
  }

  // Un precio visible puede ser el último de una publicación pausada. La
  // evidencia explícita de stock cero prevalece sobre el rótulo InStock.
  if (detalle.availability === 'OutOfStock' || detalle.stock?.has_stock === false ||
      (Number.isFinite(detalle.stock?.available_quantity) && detalle.stock.available_quantity <= 0)) {
    throw new Error('Este producto no está disponible. Elegí otra variante o cambiá el enlace.');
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
  const imagen = Array.isArray(detalle.images) ? detalle.images.find(item => esImagenMercadoLibre(item?.link)) : null;
  return {
    titulo: detalle.title.trim(),
    ficha: {
      nombre: detalle.title.trim(),
      detalle: detalle.description,
      imagenUrl: imagen?.link || '',
      fuente: 'mercado_libre_omkar'
    },
    precioArs: actual.amount,
    precioActualArs: actual.amount,
    precioOriginalArs,
    enPromocion: precioOriginalArs > actual.amount,
    porcentajeDescuento: Math.round((1 - actual.amount / precioOriginalArs) * 100),
    itemId: detalle.id,
    catalogProductId: fichaUsuarioExacta ? referencia.productoId : detalle.product_id || '',
    moneda: actual.currency,
    disponibilidad,
    fuente: 'mercado_libre_omkar'
  };
}

module.exports = { consultarPrecioMercadoLibreOmkar };
