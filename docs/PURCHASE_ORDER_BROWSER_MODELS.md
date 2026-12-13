# Puerto único de modelos de Órdenes de compra

`js/core/purchase-order-models.v1.js` expone `SVPurchaseOrderModels` en browser y el mismo API CommonJS para pruebas. Contiene las fábricas puras de negocio ya entregadas y sus dependencias monetarias. No requiere servidor, SDK, `require`, `eval`, loader dinámico, catálogo global ni fallback de red en browser. Los hashes de los cuerpos de referencia se registran en `scripts/lib/purchase-order-models.sources.json`; la única adaptación de sus exports internos es el nombre de la fábrica local.

```js
const models = SVPurchaseOrderModels.create();
const orderKey = await models.newOrderKey(operationId, {signal});
const result = await models.plan('receipt', input, {signal});
```

La API es asíncrona porque prepara SHA256 locales con WebCrypto para claves manuales y snapshots de renglones. Se puede inyectar `{digestText: async text => hexSHA256}` para pruebas o el puerto criptográfico local de la aplicación. Un digest ausente o inválido no activa una alternativa servidor. Los hashes sólo identifican imágenes: no conceden permisos.

El puerto clona el input antes del primer `await`. Revisa cancelación antes y después de preparar las huellas y antes de devolver el plan. Cancelar no convierte una escritura desconocida en rechazada: este módulo no ejecuta escrituras.

## Operaciones y formas

| `kind` | Input y resultado del modelo existente |
|---|---|
| `manual-order` | Operación, clave/número de orden, proveedor, ítems `{productKey,quantity,unitCost,...}`, productos autorizados puntuales, inventario, fecha/instante y actor. Devuelve `{order,inventory}`. Para editar mantiene `sourceIndex/sourceHash` y renglones retenidos; el snapshot se calcula localmente desde el original recibido. |
| `order-status` | `{operationId,orderKey,order,inventory,status:'enviada'|'cancelada',stamp,actor}`. Devuelve `{order,inventory}`. Envío sin stock; cancelación resta sólo pendiente no recibido. |
| `receipt` | `{operationId,orderKey,order,sale?,inventory,lines:[{index,quantity,unitCost,providerKey,provider,expectedItem}],stamp,actor}`. Devuelve `{order,sale,inventory}`. Recepción suma disponible y resta pendiente. Agrupa las líneas del mismo SKU y avanza una sola revisión física por SKU. |
| `order-reconcile` | Orden recibida/parcial, venta si corresponde, inventario y cambios de costos por índice. Devuelve `{order,sale,inventory}`. No vuelve a mover disponible ni revisión física. |
| `order-delete` | **Firma propia conservada**: `{order:{...original,fbKey},inventoryByKey,sale?,list?,preserveOrder?}`. Devuelve `{patch,preconditions}`. No se transforma arbitrariamente en `{order,inventory}`. Sólo borrador no recibido; recepción existente requiere revisión/evidencia física. |

`newOrderKey(operationId)` genera la misma clave manual determinista existente. `allowed({role,permissions,kind,input,original})` reutiliza la política canónica de acciones como ayuda de presentación. **No** es autorización para commit. El módulo no fabrica identidades, permisos ni revisiones de Roles.

## Invariantes conservados

- Crear/editar orden manual y confirmar cambios pendientes no descuentan disponible ni crean reservas. `enCompra` representa pendiente; se mantiene la revisión física si el saldo no cambió.
- Recibir suma mercadería a disponible independientemente del destino comercial, reduce pendiente y aumenta `stockFlowRevision` una vez por SKU.
- Cancelar el resto de una recepción parcial no deshace lo ya recibido, su costo ni su movimiento físico.
- La conciliación mantiene el costo real de compra canónico; los precios públicos acordados, cobros, importes de venta y comisiones no se recotizan como efecto de la recepción.
- Renglones retenidos pueden conservarse aunque el producto actual esté inactivo; aumentar/agregar sigue requiriendo la validación del catálogo del modelo canónico.
- Inventario con campos legados de reservas/custodia, recepción repetida, renglón cambiado, recepción excesiva y recuperación física ambigua producen rechazo/revisión. No se eliminan campos anteriores silenciosamente.

## Integración pendiente

El parche **no** añade tags a `index.html`, no modifica versiones, UI ni llamadas de commit. El integrador debe cargar el módulo y conectar los callers autorizados. El adapter debe obtener los originales y datos puntuales vigentes, verificar contexto de sesión y permisos reales, imponer concurrencia/CAS y aplicar proyecciones/confirmación en el mismo circuito acordado. Devolver un plan puro no acredita ninguno de esos pasos.

No se incluyen cierre exterior, generación/confirmación de preparaciones, recuperación parcial antigua ni anulación automática de una compra recibida. Siguen en sus entregas/owners correspondientes. Tampoco se modifican permisos ni producción.

## Pruebas funcionales

`node --test test/purchase-order-models-browser.test.cjs`

Trece pruebas con datos ficticios: alta/edición/envío/cancelación, recepción y conciliación, repetición/exceso, borrador, revisión de snapshots y abortos durante cálculo, política canónica, venta pagada, recepción parcial y líneas agrupadas. Un VM sin `require` ni `fetch` ejecuta el puerto real con WebCrypto. Esto es evidencia funcional del modelo browser; no es prueba de un guardado Firebase, UI completa ni permisos remotos.
