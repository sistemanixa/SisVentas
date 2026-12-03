'use strict';

const { digest } = require('./labor-guard');
const Money = require('./commercial-models/commercial-money.v1');
const Economics = require('./commercial-models/sale-economics-model.v1');
const Costs = require('./sale-cost-correction');
const Materials = require('./ot-material-state');
const Lifecycle = require('./ot-lifecycle-model');
const Policy = require('./ot-installed-product-policy');

const PATH = '/operaciones/ot/corregir-producto-instalado';
const { OPERATION, key } = Policy;
const orders = 'sisventas/ordenes_trabajo';
const sales = 'sisventas/ventas';
const products = 'sisventas/productos';
const stock = 'sisventas/inventario_operativo';
const fail = (message, statusCode = 409, code = 'SV_OT_INSTALLED_PRODUCT_REVIEW') =>
  Object.assign(Error(message), { statusCode, code });
const stale = () => fail('La OT, la venta o sus datos cambiaron. Volvé a abrirla.', 409, 'SV_OT_INSTALLED_PRODUCT_CONFLICT');
const positive = value => typeof value === 'number' && Number.isFinite(value) && value > 0;
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const hash = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const memoKey = (root, key) => root + '/' + key;
const identityFields = ['productoKey', 'productoFbKey', 'productKey'];
const priceFields = ['punit', 'precio', 'precioUnitario'];
const lineTotals = ['sub', 'subtotal', 'totalItem', 'importe', 'total'];
const costTotals = ['costoTotalCompra', 'costoTotal', 'costo'];
const physicalZeroes = ['devueltaPendiente', 'devuelta', 'enTecnico', 'danada', 'faltante'];

function parse(body) {
  const fields = ['id', 'otKey', 'rowIndex', 'expectedOTHash', 'expectedSaleHash',
    'productKey', 'quantity', 'expectedProductHash', 'expectedUnitPrice'];
  if (!record(body) || Object.keys(body).some(field => !fields.includes(field)) ||
      !key(body.id) || body.id.length < 8 || !key(body.otKey) || !key(body.productKey) ||
      !Number.isSafeInteger(body.rowIndex) || body.rowIndex < 0 || body.rowIndex > 9999 ||
      !positive(body.quantity) || body.quantity > 1e9 || Money.quantitySum([body.quantity]) !== body.quantity ||
      !hash(body.expectedOTHash) || !hash(body.expectedSaleHash) ||
      (body.expectedProductHash !== undefined && !hash(body.expectedProductHash)) ||
      (body.expectedUnitPrice !== undefined && (!positive(body.expectedUnitPrice) || Money.amount(body.expectedUnitPrice) !== body.expectedUnitPrice))) {
    throw fail('Revisá el producto y la cantidad de la corrección.', 400, 'SV_OT_INSTALLED_PRODUCT_INPUT');
  }
  return body;
}

function codeOf(row) {
  return String(row?.cod || row?.codigo || row?.sku || '').trim();
}

function quantityOf(row) {
  const fields = ['vendida', 'qty', 'cantidad', 'cant'].filter(field => row[field] != null);
  const quantity = row[fields[0]];
  if (!positive(quantity) || fields.some(field => row[field] !== quantity)) {
    throw fail('La cantidad histórica del producto requiere revisión.');
  }
  return quantity;
}

function fullyInstalled(row) {
  if (!record(row)) throw fail('El renglón de la OT ya no está disponible.');
  const quantity = quantityOf(row);
  const installed = row.instalada === quantity && row.custodiaClasificada === true && (row.enTecnico ?? 0) === 0;
  const delivered = row.instalada === 0 && [0, quantity].includes(row.enTecnico ?? 0);
  if (row.entregada !== quantity || (!installed && !delivered) || row.custodiaActiva !== true ||
      (row.cantidadInstalada != null && row.cantidadInstalada !== row.instalada) ||
      row.destinoVenta != null && row.destinoVenta !== 'original' || row.stockPendiente === true ||
      physicalZeroes.filter(field => field !== 'enTecnico').some(field => row[field] != null && row[field] !== 0) ||
      !hash(row.stockRegistro) || !Number.isSafeInteger(row.stockRevision) || row.stockRevision < 1) {
    throw fail('El renglón necesita una entrega o instalación completa y un comprobante de stock verificable.');
  }
  return quantity;
}

function matchesProduct(row, productKey, code) {
  const aliases = identityFields.filter(field => row[field] != null).map(field => row[field]);
  const exactCode = !!code && codeOf(row) === code;
  if (aliases.some(value => value === productKey) && aliases.some(value => value !== productKey)) {
    throw fail('Las referencias del producto no coinciden.');
  }
  if (exactCode && aliases.length && aliases.some(value => value !== productKey)) {
    throw fail('El código del producto coincide con referencia técnica distinta.');
  }
  return aliases.includes(productKey) || exactCode;
}

function saleItem(sale, row, productKey, quantity) {
  if (!Array.isArray(sale.items)) throw fail('Los renglones de la venta requieren revisión.');
  const code = codeOf(row);
  const found = sale.items.map((item, index) => ({ item, index }))
    .filter(({ item }) => record(item) && matchesProduct(item, productKey, code));
  if (found.length !== 1 || quantityOf(found[0].item) !== quantity) {
    throw fail('No se pudo identificar un único renglón de la venta para esta instalación.');
  }
  return found[0];
}

function putQuantity(line, quantity) {
  const next = { ...line, qty: quantity };
  for (const field of ['vendida', 'cantidad', 'cant']) if (Object.hasOwn(line, field)) next[field] = quantity;
  return next;
}

function sameItem(line, quantity) {
  const originalQty = quantityOf(line), cost = Costs.unit(line);
  if (cost === null || !Number.isFinite(cost) || cost < 0 || line.comisionCostoHistoricoPendiente === true) {
    throw fail('El costo histórico del renglón requiere revisión.');
  }
  const stored = Number(line.costoUnitarioCompra);
  const exact = line.costoVersion === 1 && line.costoUnitarioCompra != null && Number.isFinite(stored) &&
    costTotals.every(field => line[field] == null || Number(line[field]) === Money.product(stored, originalQty));
  const next = putQuantity(line, quantity);
  for (const field of costTotals) {
    if (next[field] != null) next[field] = Money.product(exact ? stored : cost, quantity);
  }
  return next;
}

function replaceItem(line, catalog, productKey, quote, quantity, at) {
  const code = codeOf(catalog), name = catalog.nombre || catalog.descripcion;
  if (!code || typeof name !== 'string' || !name.trim() || !positive(quote?.price) ||
      typeof quote.cost !== 'number' || !Number.isFinite(quote.cost) || quote.cost < 0) {
    throw fail('El reemplazo necesita un precio y un costo de catálogo verificados.');
  }
  const next = {
    cod: code, desc: name, productoKey: productKey, productoFbKey: productKey, qty: quantity,
    punit: quote.price, disc: line.disc ?? line.descuento ?? 0,
    costoUnitarioCompra: quote.cost, costoUnitarioPresupuestado: quote.cost,
    costoTotalCompra: Money.product(quote.cost, quantity), costoVersion: 1,
    costoOrigen: 'catalogo_al_confirmar', costoCapturadoEn: at
  };
  if (catalog.unidad != null) next.unidad = catalog.unidad;
  if (line.garantiaLinea || catalog.garantiaConfig) next.garantiaLinea = quote.warrantyLine;
  if (catalog.garantiaConfig) next.garantiaConfig = structuredClone(catalog.garantiaConfig);
  return next;
}

function appendAudit(current, event) {
  if (current == null) return [event];
  if (Array.isArray(current)) return [...current, event];
  if (record(current) && !Object.hasOwn(current, event.operacionId)) {
    return { ...current, [event.operacionId]: event };
  }
  throw fail('El historial de la OT o la venta requiere revisión.');
}

function matchingRows(ot, sale, oldProductKey, rowIndex, row, quantity) {
  if (!Lifecycle.closed(ot) || !record(sale) || typeof sale.id !== 'string' || sale.id !== ot.ventaId ||
      (row.ventaDestinoFbKey != null && row.ventaDestinoFbKey !== ot.ventaFbKey) ||
      (row.ventaDestinoId != null && row.ventaDestinoId !== sale.id)) {
    throw fail('El vínculo de la OT con su venta original requiere revisión.');
  }
  if (ot.materiales.some((other, index) => index !== rowIndex && record(other) &&
      matchesProduct(other, oldProductKey, codeOf(row)))) {
    throw fail('Hay más de un renglón de ese producto en la OT.');
  }
  return saleItem(sale, row, oldProductKey, quantity);
}

function salePatch(sale, index, next, audit) {
  const items = sale.items.map((line, position) => position === index ? next : line);
  const calculated = Economics.calculate({ items }, sale);
  const item = { ...next };
  for (const field of lineTotals) {
    if (field === 'sub' || Object.hasOwn(item, field)) item[field] = calculated.items[index].sub;
  }
  items[index] = item;
  return { items, audit, subtotal: calculated.subtotal, iva: calculated.iva,
    total: calculated.total, descuento: calculated.descuento };
}

function otRow(before, quantity, item, catalog, rowStock, replacement) {
  const next = putQuantity(before, quantity);
  next.vendida = quantity;
  next.cantidad = quantity;
  next.entregada = quantity;
  next.instalada = rowStock.instalada;
  if (Object.hasOwn(before, 'cantidadInstalada')) next.cantidadInstalada = rowStock.instalada;
  for (const field of priceFields) if (field === 'punit' || Object.hasOwn(before, field)) next[field] = item.punit ?? Economics.itemPrice(item);
  next.sub = item.sub;
  if (replacement) {
    for (const field of ['codigo', 'sku', 'productoFbKey', 'productKey', 'pid', 'nombre', 'descripcion',
      'imagenUrl', 'garantiaLinea', 'garantiaConfig', 'garantia', 'costoCorregido', ...Costs.costFields]) delete next[field];
    Object.assign(next, { cod: item.cod, productoKey: item.productoKey, desc: item.desc });
    if (catalog.unidad != null) next.unidad = catalog.unidad;
  }
  if (!replacement && costTotals.some(field => before[field] != null)) {
    const cost = Costs.unit(before);
    if (cost === null || !Number.isFinite(cost) || cost < 0) throw fail('El costo histórico del material requiere revisión.');
    for (const field of costTotals) if (before[field] != null) next[field] = Money.product(cost, quantity);
  }
  Object.assign(next, rowStock);
  delete next.stockBaseInstalada;
  return next;
}

function create({ guard, store, stockPlan, quoteProduct, now = Date.now, enabled = false }) {
  async function execute(identity, input) {
    let attempted = false;
    try {
      if (!enabled || typeof stockPlan !== 'function') throw fail('La corrección todavía no está habilitada.', 503, 'SV_OT_INSTALLED_PRODUCT_DISABLED');
      const body = parse(input);
      if (!key(identity?.uid) || identity.claims?.uid !== identity.uid) throw fail('Sesión requerida.', 401);
      const actor = { uid: identity.uid, claims: identity.claims, role: 'admin', mode: 'user',
        opId: body.id, transportDigest: digest(body), operation: OPERATION, input: body };
      const startPermission = await Policy.authority(path => store.read(path), identity);
      attempted = true;
      return await guard.run(actor, async scope => {
        const seen = new Map(), queries = new Map();
        const read = async path => {
          if (!seen.has(path)) seen.set(path, Promise.resolve().then(() => scope.get(path)));
          return seen.get(path);
        };
        const query = async (root, field, value) => {
          const id = JSON.stringify([root, field, value]);
          if (!queries.has(id)) queries.set(id, Promise.resolve().then(() => scope.query(root, field, value)));
          return queries.get(id);
        };
        const otPath = memoKey(orders, body.otKey);
        const [permission, ot] = await Promise.all([Policy.authority(read, actor), scope.getAsUser(otPath)]);
        if (permission.hash !== startPermission.hash) throw stale();
        if (!ot || digest(ot) !== body.expectedOTHash || !key(ot.ventaFbKey) || !Array.isArray(ot.materiales)) throw stale();
        seen.set(otPath, Promise.resolve(ot));
        const row = ot.materiales[body.rowIndex], quantity = fullyInstalled(row);
        const saleKey = ot.ventaFbKey, salePath = memoKey(sales, saleKey), productPath = memoKey(products, body.productKey);
        const [sale, oldProductKey, catalog, directory] = await Promise.all([
          scope.getAsUser(salePath), Materials.resolveProduct(row, { read, query }),
          read(productPath), read('sv_chat_directorio/' + actor.uid)
        ]);
        if (!sale || digest(sale) !== body.expectedSaleHash) throw stale();
        seen.set(salePath, Promise.resolve(sale));
        const replacement = oldProductKey !== body.productKey;
        if (!catalog || replacement && (catalog.activo === false || catalog.eliminado || catalog.estado === 'inactivo') ||
            Lifecycle.service(row, await read(memoKey(products, oldProductKey))) ||
            Lifecycle.service({}, catalog)) throw fail('Elegí un producto físico y activo del catálogo.');
        if (body.expectedProductHash !== undefined && digest(catalog) !== body.expectedProductHash) throw stale();
        if (!replacement && quantity === body.quantity) throw fail('La cantidad ya es la registrada.');
        const { item, index } = matchingRows(ot, sale, oldProductKey, body.rowIndex, row, quantity);
        if (replacement && sale.items.some((other, position) => position !== index &&
          record(other) && matchesProduct(other, body.productKey, codeOf(catalog)))) {
          throw fail('La venta ya tiene otro renglón de ese producto. Revisá los vínculos.');
        }
        await require('./ot-closed-commercial-extras').noFinancialActivity(read, sale, saleKey);
        const timestamp = now();
        const name = directory?.nombre || actor.uid;
        let nextItem;
        if (replacement) {
          if (!body.expectedProductHash || body.expectedUnitPrice === undefined || typeof quoteProduct !== 'function') {
            throw fail('Falta confirmar el precio vigente del reemplazo.', 409, 'SV_OT_INSTALLED_PRODUCT_QUOTE');
          }
          const [tipoCambioConfig, preferences] = await Promise.all([
            read('sisventas/config/tipoCambio'), read('sisventas/config/preferencias')
          ]);
          const quote = await quoteProduct(catalog, { tipoCambioConfig, preferences });
          if (!positive(quote?.unitPriceARS) || Money.amount(quote.unitPriceARS) !== body.expectedUnitPrice) throw stale();
          const warrantyLine = digest([OPERATION, body.otKey, body.rowIndex, body.id]);
          nextItem = replaceItem(item, catalog, body.productKey, {
            price: Money.amount(quote.unitPriceARS), cost: quote.unitCostARS, warrantyLine
          }, body.quantity, timestamp);
        } else {
          nextItem = sameItem(item, body.quantity);
        }
        const productKeys = Array.from(new Set([oldProductKey, body.productKey]));
        const inventories = Object.fromEntries(await Promise.all(productKeys.map(async product => {
          const path = memoKey(stock, product), value = await scope.getAsUser(path);
          seen.set(path, Promise.resolve(value));
          return [product, value];
        })));
        // A correction cannot spend a reservation attributable to another delivery.
        const heldByOthers = await otherCustody({ query, read, ot, rowIndex: body.rowIndex,
          otKey: body.otKey, productKeys, codes: { [oldProductKey]: codeOf(row), [body.productKey]: codeOf(catalog) } });
        const { inventoryChanges, rowStock, audit: correctionAudit, replayed } = stockPlan({
          inventories, oldProductKey, newProductKey: body.productKey, otKey: body.otKey,
          saleKey, rowKey: String(body.rowIndex), beforeRow: row, targetQty: body.quantity,
          actor: { uid: actor.uid, name, role: 'admin', allowed: true }, operationId: body.id,
          at: timestamp, heldByOthers
        });
        if (correctionAudit?.newRegularization > 0) {
          throw fail('El stock disponible no alcanza para corregir esta entrega. Registrá el ingreso físico primero.');
        }
        if (replayed) throw fail('La corrección ya consta en stock y necesita verificar su confirmación.');
        const event = { tipo: OPERATION, operacionId: body.id, fecha: new Date(timestamp).toISOString(),
          usuario: name, actorUid: actor.uid, accion: 'Producto instalado corregido', otKey: body.otKey,
          ventaKey: saleKey, filaOT: body.rowIndex, filaVenta: index,
          antes: { productoKey: oldProductKey, cantidad: quantity, codigo: codeOf(row), precio: Economics.itemPrice(item) },
          despues: { productoKey: body.productKey, cantidad: body.quantity, codigo: codeOf(nextItem), precio: Economics.itemPrice(nextItem) },
          ...(correctionAudit ? { stock: correctionAudit } : {}) };
        const nextSale = salePatch(sale, index, nextItem, appendAudit(sale.audit, { ...event, renglonAnterior: item }));
        const materials = ot.materiales.map((old, position) => position === body.rowIndex
          ? otRow(old, body.quantity, nextSale.items[index], catalog, rowStock, replacement) : old);
        const patch = { [otPath + '/materiales']: materials, [otPath + '/audit']: appendAudit(ot.audit, { ...event, renglonAnterior: row }) };
        for (const [field, value] of Object.entries(nextSale)) patch[salePath + '/' + field] = value;
        for (const [product, value] of Object.entries(inventoryChanges)) patch[memoKey(stock, product)] = value;
        actor.otInstalledProduct = Policy.issue({ actor, lease: scope.lease, otKey: body.otKey,
          saleKey, oldProductKey, newProductKey: body.productKey, rowIndex: body.rowIndex,
          permission, patch, ot, sale, stockBefore: inventories });
        scope.beforeCommit(async ({ readFresh, readFreshAsUser, queryFresh }) => {
          if ((await Policy.authority(readFresh, actor)).hash !== permission.hash) throw stale();
          const authorized = new Set([otPath, salePath, ...productKeys.map(product => memoKey(stock, product))]);
          for (const [path, prior] of seen) {
            const current = await (authorized.has(path) ? readFreshAsUser(path) : readFresh(path));
            if (digest(current) !== digest(await prior)) throw stale();
          }
          for (const [id, prior] of queries) {
            if (digest(await queryFresh(...JSON.parse(id))) !== digest(await prior)) throw stale();
          }
        });
        await scope.update(patch);
        return { ok: true, committed: true, operationId: body.id, otKey: body.otKey, ventaKey: saleKey, rowIndex: body.rowIndex };
      });
    } catch (error) {
      if (!attempted) error.svLaborAttempted = false;
      throw error;
    }
  }
  return { execute };
}

async function otherCustody({ query, read, ot, otKey, rowIndex, productKeys, codes }) {
  const linked = await query(orders, 'ventaFbKey', ot.ventaFbKey) || {};
  if (digest(linked[otKey]) !== digest(ot)) throw stale();
  const held = Object.fromEntries(productKeys.map(product => [product, 0]));
  for (const [key, candidate] of Object.entries(linked)) {
    const order = key === otKey ? ot : await read(memoKey(orders, key));
    if (digest(candidate) !== digest(order) || order.ventaId !== ot.ventaId ||
        !Array.isArray(order.materiales) || order.items?.length) throw fail('Hay una custodia vinculada que requiere revisión.');
    for (const [index, row] of order.materiales.entries()) {
      if (!record(row)) throw fail('Un renglón de una custodia vinculada requiere revisión.');
      if (key === otKey && index === rowIndex || row.destinoVenta === 'nueva') continue;
      for (const product of productKeys) {
        if (!matchesProduct(row, product, codes[product])) continue;
        const quantities = ['entregada', 'instalada', 'devuelta'].map(field => row[field]);
        if (quantities.some(value => value != null && (typeof value !== 'number' || !Number.isFinite(value) || value < 0)) ||
            (row.entregada == null && row.custodiaActiva === true)) throw fail('Hay una entrega vinculada que requiere revisión.');
        const [delivered = 0, installed = 0, returned = 0] = quantities;
        const stillHeld = Money.quantitySum([delivered ?? 0, -(installed ?? 0), -(returned ?? 0)]);
        if (stillHeld < 0) throw fail('Las cantidades de una custodia vinculada no coinciden.');
        held[product] = Money.quantitySum([held[product], stillHeld]);
      }
    }
  }
  return held;
}

module.exports = { PATH, create, parse };
