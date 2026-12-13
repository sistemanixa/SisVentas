# Adaptador aislado de recepción OC

`js/core/purchase-order-receipt-adapter.v1.js` expone `SVPurchaseOrderReceiptAdapter.create(ports)`. Compone el puerto de modelos browser ya entregado, OperationalReadModel y StockCleanCommit. No activa UI, no modifica permisos ni incluye una implementación Firebase de escritura condicional.

## Puertos requeridos

```js
const adapter = SVPurchaseOrderReceiptAdapter.create({
  readFresh, compareAndUpdate, capture, current, canReceive,
  operationId, now, models, projectSale // los dos últimos son opcionales
});
const handle = await adapter.prepare({orderKey, expectedRevision, lines});
const result = await adapter.commit(handle);
```

- `readFresh(path)`: original puntual autorizado, sin caché ni fallback servidor.
- `capture()/current(actor)`: el contexto de sesión vigente, no una identidad recibida desde el cuerpo del comando.
- `canReceive(actor)`: política de recepción actual de la aplicación. Es un veto UI adicional, no autorización remota.
- `operationId()`: identificador estable del intento. No se reemplaza automáticamente al perder confirmación.
- `now()`: instante de cálculo. No acredita hora del servidor; el puerto final debe enlazar los timestamps conforme al protocolo real antes de habilitar.
- `models`: instancia del puerto único de modelos, por defecto `SVPurchaseOrderModels.create()`.
- `compareAndUpdate({patch,preconditions,operationId,actor})`: **contrato obligatorio de commit atómico condicional**. Debe aplicar todo el patch sólo si todas las imágenes anteriores siguen correspondiendo, y devolver `{committed:true,operationId}` cuando esté confirmado. Un conflicto sin escritura usa `SV_OC_RECEIPT_CONFLICT`. No se puede conectar un `SDK.update(patch)` sin aplicación real de precondiciones: una relectura final no es CAS. Esta entrega implementa dicho contrato solamente en RAM ficticia para las pruebas; no afirma un backend o mecanismo de permisos habilitado.

Las dependencias y sus hashes están fuera del parche, en `dependencies.json` de la entrega: los dos módulos ya existentes se tomaron exactamente del commit `ab2745e2`; el puerto de modelos es el parche anterior. No deben reemplazarse los archivos compartidos con copias privadas.

## Composición

La preparación lee el marcador vigente, orden original, resumen de orden e inventarios/resúmenes de los SKU seleccionados. No consulta raíces de catálogo, inventario u órdenes. Los índices de renglón y la `productoKey` técnica provienen del original de orden; una identidad antigua sin key necesita revisión.

El modelo de recepción conserva `expectedItem`, cantidades, proveedor y costo capturado, agrupa por SKU y calcula el nuevo saldo. El adaptador incrementa la revisión operacional por registro y actualiza en el mismo envío:

1. `sisventas/ordenes/{key}`.
2. `sisventas/compras_resumen/ordenes/{key}`.
3. `sisventas/inventario_operativo/{sku}` por SKU afectado.
4. `sisventas/compras_resumen/inventario_operativo/{sku}` correspondiente.

El resumen de inventario conserva los campos canónicos, añade `stockFlowRevision` y no introduce `reservado`. Un original o espejo antiguo/divergente se rechaza, no se migra ni se limpia silenciosamente. El módulo compartido OperationalReadModel no se edita.

El adaptador conserva todas las imágenes anteriores como precondiciones, incluyendo el marcador completo. Antes de enviar las vuelve a leer para detectar conflictos tempranos; **la protección de la carrera entre lectura y escritura pertenece al puerto condicional final**.

La recepción ligada a venta requiere `projectSale({saleKey,before,after,operationId,readFresh})`, un proyector de código confiable que entregue el patch y precondiciones de esa operación existente. No es un campo JSON ni una capacidad fabricada. En ausencia del proyector se rechaza antes de leer la venta o escribir. El proyector deberá cubrir todas sus proyecciones canónicas y preservar el resultado comercial del modelo. No se afirma que ese puerto real esté conectado en esta entrega.

## Confirmación e incertidumbre

El handle de preparación pertenece a la instancia y se consume una sola vez. El cambio de sesión o permiso antes de escribir impide el envío. Después de un ACK real, la retirada del contexto se comunica como confirmado con contexto retirado, no como una invitación a repetir.

Si el commit no tiene confirmación, la instancia conserva el intento pendiente y bloquea otra preparación del mismo usuario y orden. `resolve(orderKey)` lee el evento de recepción existente y los marcadores de operación de los SKU; si coinciden resuelve el mismo intento sin un segundo update. La ausencia de evidencia se mantiene como desconocida. No se crea un ledger nuevo.

### Recuperación persistente después de recargar

Para conservar el intento al recrear la instancia, pasar `pendingStorage` (interfaz síncrona `getItem/setItem/removeItem`) y `databaseId` técnico estable de la base. Por ejemplo, el host puede inyectar su `sessionStorage` autorizado para sobrevivir a una recarga de la misma pestaña. No se elige ni se accede automáticamente a un almacenamiento global. Sin ese puerto, el modo de memoria anterior sigue disponible y no se anuncia como persistente.

El adaptador guarda y vuelve a leer el pendiente **antes de llamar** al puerto condicional. La clave se acota por base, UID y orden. El contenido tiene nueve campos técnicos: esquema, base, UID, orden, operación, corte, instante, SKU afectados y SHA256 del evento esperado. No conserva actor, patch, documentos, proveedores ni importes. El digest se calcula localmente con WebCrypto o `digestText` local inyectado; no es una autorización.

Una nueva instancia con el mismo almacenamiento y contexto autorizado puede usar `resolve(orderKey)`. Valida el formato y ámbito del pendiente, busca el mismo evento de recepción y comprueba su UID, instante, contenido y marcadores existentes de los SKU. No reconstruye ni reenvía el patch. La evidencia suficiente confirma el intento y limpia exactamente su registro local; ausencia o discrepancia mantiene el estado desconocido y bloquea una nueva recepción para esa orden/usuario/base.

Quota, almacenamiento ilegible o estado corrupto no habilitan un fallback silencioso a memoria. Una falla al guardar el pendiente impide enviar. Una falla al limpiarlo después de un ACK se informa con `committed:true`; no debe interpretarse como rechazo ni repetirse la recepción. Una instancia nueva puede terminar esa limpieza al verificar el recibo. Un rechazo condicional que acredita cero escrituras limpia su propio intento; un resultado incierto lo conserva.

Se exige nuevamente el contexto y permiso actuales al resolver. No se trasladan intentos a otro UID, base u orden. El almacenamiento local no es un bloqueo transaccional entre pestañas: la no duplicación de escrituras concurrentes sigue dependiendo del puerto condicional genuino. Tampoco se promete durabilidad si el usuario borra el almacenamiento o cierra una sesión/tab cuyo proveedor lo elimina.

El comparador condicional, la autorización real, timestamps, los vínculos físicos definitivos, la conexión del almacenamiento al host y el proyector de venta siguen pendientes de activación. No se reemplazan por hashes ni por una garantía de OT heredada.

## Validación

`node --test test/purchase-order-receipt-adapter.test.cjs test/purchase-order-receipt-persistence.test.cjs`

Veinte pruebas normales con RAM ficticia, almacenamiento JSON y módulos reales de modelo/proyección: confirmación de un único envío; espejo físico/operacional exacto; orden/saldo/espejo obsoleto; carrera tras últimas lecturas; ACK perdido o vacío; no enviado; contexto retirado, proyector de venta faltante, recuperación después de recrear la instancia con contexto nuevo, persistencia anterior al ACK/catch, ámbitos separados, almacenamiento fallido/corrupto y confirmación con limpieza pendiente. Ninguna ejecuta Rules, emulador, navegador, red, credenciales, datos reales ni publicación. Esta evidencia es de composición funcional, no de un commit Firebase autorizado.
