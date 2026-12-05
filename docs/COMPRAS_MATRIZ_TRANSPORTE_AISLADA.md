# Transporte de Compras en la candidata local

Lectura de la copia de coordinación `compras-costos-firebase-20261204` sobre la referencia `0014a602` con WIP. Los números indican líneas de esa copia en `js/modules/purchase-orders.js` y `js/modules/exterior-preparation.js`.

| Acción | Handler | Transporte observado |
| --- | --- | --- |
| Preparar desde venta | `api.execute('prepare-sale')`, 482 | SDK comercial aprobado |
| Guardar decisiones | `save-materials`, 932 | SDK comercial aprobado |
| Confirmar / generar órdenes | `confirmPlannedPurchase`, 1002 | SDK comercial aprobado `confirm` |
| Cerrar compra | `reconcilePlannedPurchase`, 1008 | SDK comercial aprobado `close-purchase` |
| Cancelar preparación | `cancel-preparation`, 1261 | SDK comercial aprobado |
| Estado / conciliación / recepción | 1594 / 1628 / 1685 | SDK comercial aprobado `order-status`, `order-reconcile`, `receipt` |
| Crear / editar orden manual | 1841 | SDK comercial aprobado `manual-order` / `edit-order` |
| Borrar orden / anular recibida | 1892 / 1917 | SDK comercial aprobado `order-delete` / `order-cancel-received` |
| Guardar simulador / adjuntar comprobante | Exterior 444, 449 → callback 692 → `savePreparationAndSaleCosts`, 615 | SDK operacional tipado `purchaseTransaction` / `list-edit`. Guarda simulador y comprobantes en el registro. |
| Aplicar costos del exterior | Exterior 449 → 615–626 | Primero `list-edit` tipado, luego SDK comercial aprobado `apply-costs`. Probar recuperación entre ambos commits. |
| Renombrar lista | 1311 | SDK operacional tipado `purchaseTransaction` / `list-edit` con comparación del nombre anterior. |
| Crear preparación vacía de stock | `ocNuevaCompraStock`, 1462 | SDK operacional tipado `purchaseCreateStock` / `stock-create`. |
| Reunir preparaciones | 1442–1449 | SDK operacional `multi` con intención explícita `joint-create`. |
| Separar preparación conjunta | `ungroupJointPurchase`, 1452, callback 689 | SDK operacional `multi` genérico. La llamada no declara `purchaseChange` ni espera proyección; revisar con Empleado2 antes de cerrar. |
| Migrar órdenes históricas | `ocMigrarLegacy`, 1949, 2136 | Acción legacy exportada. Usa `fbPush` seguido de `fbUpdate`. Cierre mínimo: ID determinista por orden histórica, original todavía no migrado como precondición, orden nueva y marcador en un commit, y verificación del mismo ID si se pierde el ACK. Alternativa: bloquear explícitamente el handler hasta que exista ese contrato. La búsqueda literal local sólo encontró la exportación. |

`reserveDeclaredExisting`, `finishPlannedPurchase` y `syncSalePurchaseCosts` conservan `fbRunTransaction` / `fbUpdate` sin referencias llamadoras externas a esos helpers. `transactionInventory` sí tiene callers activos del dominio OT: `releaseOTLeftovers` y `receiveOTReturns`, exportados por Compras y referenciados por `ot-material-custody.js`. Mantener OT fuera de este alcance. La cotización USDT usa HTTP externo de lectura (543). En los dos módulos no se encontró un HTTP directo de guardado ni un fallback HTTP cuando falla el SDK comercial.
