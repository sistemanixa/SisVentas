# PRUEBA · anular una recepción y restaurar una prueba son operaciones distintas

Sobre af9d5dfe, con datos inventados y almacenamiento en memoria. Se parte de una venta PRUEBA por 100 con pago parcial 35 y comisión 8, una orden en borrador y existencias 10. Se reciben dos unidades a 12 y se declara ingreso incorrecto por la interfaz de anulación. Comparación antes de recibir y después de anular. Una rama agregada cuenta una vez, no se cuentan sus hijos como otros movimientos.

| Grupo | Rutas | Interpretación |
|---|---:|---|
| Comercial | 26 | 11 venta, 13 orden, 2 inventario. Para restaurar una prueba hay que reconciliar costos, margen, proveedor, estado y pendiente. |
| Derivado | 34 | 20 resúmenes, 7 relaciones, 4 páginas y 3 campos de imagen. Regenerar desde los originales conciliados y comparar cobertura. |
| Evidencia | 14 | 7 campos o ramas de trazabilidad y 7 de operación o revisión en originales. En una anulación conservar comprobantes y avanzar revisiones. No rebobinar contadores compartidos. |

Stock general y espejo vuelven a 10 después de llegar a 12. Pendiente de compra pasa de 2 a 0. Costo de referencia 12. Revisión física 1 → 3. La orden queda cancelada con su recepción y declaración. La venta conserva el costo 24 frente a 14 inicial y figura con compra recibida. Total, pago, comisión, cliente de control y otro producto permanecen intactos. Estos resultados no deciden por sí solos la política de costos para una anulación comercial.

## Reproducción local en PowerShell con Node 22

```powershell
$env:SV_PRUEBA_DIFF='1'
node --test test/v4-prueba-annul-diff.test.cjs
$env:SV_PRUEBA_STRICT='1'
node --test test/v4-prueba-annul-diff.test.cjs
Remove-Item Env:SV_PRUEBA_STRICT,Env:SV_PRUEBA_DIFF
```

La primera ejecución verifica los controles y clasifica cada ruta. La segunda exige igualdad completa y **falla**. Las 94 pruebas de caracterización y regresión local aprobadas no incluyen ese ensayo estricto. No se ejercitaron Firebase, creación de cliente, conversión de presupuesto, registro del pago, OT, custodia, cierre, cobros finales, eliminación del cliente, caja ni integraciones externas. Para una prueba sin residuos aislar el conjunto desde el inicio y descartar sólo su entorno ficticio. Esta lista no es un plan de borrado.

## Rutas observadas

Los identificadores de huella corresponden sólo a la semilla ficticia de esta ejecución.

### comercial

- `/sisventas/ventas/sale/items/0/costoUnitarioCompra`
- `/sisventas/ventas/sale/items/0/costoTotalCompra`
- `/sisventas/ventas/sale/items/0/costoUnitarioAntesPreparacion`
- `/sisventas/ventas/sale/items/0/cantidadCompraReal`
- `/sisventas/ventas/sale/items/0/costoRealCompraAcumulado`
- `/sisventas/ventas/sale/items/0/ultimoCostoCompraReal`
- `/sisventas/ventas/sale/items/0/proveedorCompraReal`
- `/sisventas/ventas/sale/items/0/proveedorCompraRealKey`
- `/sisventas/ventas/sale/costoTotal`
- `/sisventas/ventas/sale/margenPct`
- `/sisventas/ventas/sale/compraEstado`
- `/sisventas/ordenes/order/estado`
- `/sisventas/ordenes/order/items/0/cantidadRecibida`
- `/sisventas/ordenes/order/items/0/cantidadCostoReal`
- `/sisventas/ordenes/order/items/0/costoRealAcumulado`
- `/sisventas/ordenes/order/items/0/ultimoCostoReal`
- `/sisventas/ordenes/order/items/0/proveedorFinal`
- `/sisventas/ordenes/order/items/0/proveedorFinalKey`
- `/sisventas/ordenes/order/items/0/costoUnitarioReal`
- `/sisventas/ordenes/order/totalRealRecibido`
- `/sisventas/ordenes/order/totalPresupuestadoRecibido`
- `/sisventas/ordenes/order/diferenciaCompra`
- `/sisventas/ordenes/order/proveedorFinalResumen`
- `/sisventas/ordenes/order/anulada`
- `/sisventas/inventario_operativo/product/enCompra`
- `/sisventas/inventario_operativo/product/costoReferenciaStock`

### derivado

- `/sisventas/compras_resumen/ordenes/order/_svReadRevision`
- `/sisventas/compras_resumen/ordenes/order/_svReadOperation`
- `/sisventas/compras_resumen/ordenes/order/estado`
- `/sisventas/compras_resumen/ordenes/order/items/0/cantidadRecibida`
- `/sisventas/compras_resumen/ordenes/order/items/0/cantidadCostoReal`
- `/sisventas/compras_resumen/ordenes/order/items/0/costoRealAcumulado`
- `/sisventas/compras_resumen/ordenes/order/items/0/ultimoCostoReal`
- `/sisventas/compras_resumen/ordenes/order/items/0/proveedorFinal`
- `/sisventas/compras_resumen/ordenes/order/items/0/proveedorFinalKey`
- `/sisventas/compras_resumen/ordenes/order/items/0/costoUnitarioReal`
- `/sisventas/compras_resumen/ordenes/order/proveedorFinalResumen`
- `/sisventas/compras_resumen/ordenes/order/totalRealRecibido`
- `/sisventas/compras_resumen/ordenes/order/totalPresupuestadoRecibido`
- `/sisventas/compras_resumen/ordenes/order/diferenciaCompra`
- `/sisventas/compras_resumen/ordenes/order/recibidoEn`
- `/sisventas/compras_resumen/inventario_operativo/product/_svReadRevision`
- `/sisventas/compras_resumen/inventario_operativo/product/stockFlowRevision`
- `/sisventas/compras_resumen/inventario_operativo/product/_svReadOperation`
- `/sisventas/compras_resumen/inventario_operativo/product/enCompra`
- `/sisventas/compras_resumen/inventario_operativo/product/costoReferenciaStock`
- `/sv_sale_delete_relations/v1/financial/v1/coverage/revision`
- `/sv_sale_delete_relations/v1/financial/v1/sales/sale/sourceHash`
- `/sv_sale_delete_relations/v1/financial/v1/records/1bab01550dc8cfaa8cc2344aa9ab6b1ddd0c4a2b6dee02386df0a7eb67fee515/sourceHash`
- `/sv_sale_delete_relations/v1/records/1bab01550dc8cfaa8cc2344aa9ab6b1ddd0c4a2b6dee02386df0a7eb67fee515/sourceHash`
- `/sv_sale_delete_relations/v1/records/75ac1f61119d16e94028ae528a0b0123c066489b791e2e331d8826134c32f87c/sourceHash`
- `/sv_sale_delete_relations/v1/coverage/revision`
- `/sv_sale_delete_relations/v1/coverage/sourceAccumulator`
- `/sv_commercial_pages/v1/totals/all/revision`
- `/sv_commercial_pages/v1/totals/u_actor/revision`
- `/sv_commercial_pages/v1/collectionTotals/revision`
- `/sv_commercial_pages/v1/coverage/revision`
- `/sv_purchase_exterior_source_shapes/1bab01550dc8cfaa8cc2344aa9ab6b1ddd0c4a2b6dee02386df0a7eb67fee515/sourceHash`
- `/sv_purchase_exterior_source_shapes/1bab01550dc8cfaa8cc2344aa9ab6b1ddd0c4a2b6dee02386df0a7eb67fee515/sourceRevision`
- `/sv_purchase_exterior_source_shapes/1bab01550dc8cfaa8cc2344aa9ab6b1ddd0c4a2b6dee02386df0a7eb67fee515/canonicalCostMicro`

### evidencia

- `/sisventas/ventas/sale/recepcionesAplicadas`
- `/sisventas/ventas/sale/conciliacionCompraActualizadaEn`
- `/sisventas/ventas/sale/conciliacionCompraActualizadaPor`
- `/sisventas/ventas/sale/_svReadRevision`
- `/sisventas/ventas/sale/_svReadOperation`
- `/sisventas/ordenes/order/_svReadRevision`
- `/sisventas/ordenes/order/_svReadOperation`
- `/sisventas/ordenes/order/recibidoEn`
- `/sisventas/ordenes/order/recepciones`
- `/sisventas/ordenes/order/anulacionRecepcion`
- `/sisventas/inventario_operativo/product/stockFlowRevision`
- `/sisventas/inventario_operativo/product/_svReadRevision`
- `/sisventas/inventario_operativo/product/_svReadOperation`
- `/sisventas/inventario_operativo/product/operaciones`

## Alcance comercial del ingreso incorrecto · revisión sobre 5939f2b0

Ejecutar `node --test test/v4-annul-scope.test.cjs`. Los cuatro casos usan el modelo vigente de recepción y el cálculo de anulación con declaración ficticia, sin custodia. La venta de 100 corresponde a dos unidades presupuestadas a 7 cada una, pago parcial 35 y comisión de 8. La OC anulada se recibe a 12. La prueba comprueba el alcance físico y registra los efectos que devuelve el modelo. No ejecuta una eliminación, una corrección contable real ni una escritura en Firebase.

| Escenario | Costo antes de anular | Stock general después | Qué requiere decisión o revisión |
|---|---:|---:|---|
| Única orden, dos unidades | 24 | 10 | Si se revierte el costo erróneo, la referencia presupuestada suma 14 |
| Una de dos unidades | 19 | 10 | La unidad pendiente se cancela junto con la orden. La venta aún figuraba parcial |
| Dos órdenes, una unidad a 10 y otra a 12 | 22 | 11 | Conservar la primera recepción. Si se usa la referencia inicial para la segunda, 10 + 7 = 17 |
| Corrección simulada posterior | 30 | 10 | No reemplazar la corrección por 14 ni 24. Identificar origen y solicitar revisión si hay ambigüedad |

En los cuatro casos el cálculo devuelve orden e inventario y no aporta una modificación de venta. En el recorrido completo de la primera tabla se verificó además la persistencia de la venta sin cambios en memoria. No extrapolar ese alcance a otras implementaciones.

### Criterio aprobado por Gonzalo el 15/12/2026 · ingreso cargado por error

Aplicar por renglón de venta al cancelar por ingreso incorrecto. Conservar el costo de las unidades con recepciones válidas de otras órdenes. Completar las unidades faltantes al costo histórico del presupuesto. El catálogo vigente no se usa. Recalcular el estado de compra a partir de los ingresos válidos y verificar el margen. La devolución real al proveedor tiene otro tratamiento.

| Venta de $100, dos unidades presupuestadas a $7 | Costo vigente | Margen bruto |
|---|---:|---:|
| Dos unidades recibidas a $12 | $24 | $76 |
| Anulación íntegra sin otras recepciones válidas | $14 | $86 |
| Una unidad válida de otra orden a $12 y una sin respaldo | $19 | $81 |

Una conciliación posterior, evidencia incompleta o asignación ambigua requiere revisión antes de escribir. Revalidar el conjunto de órdenes, líneas, cantidades, costos y revisiones al aplicar. Confirmar juntos venta, orden, stock y evidencia de reversión única. Conservar comprobantes y avanzar revisiones. No tocar precio de venta, pagos, importe cobrado ni comisiones. Un reintento no descuenta stock nuevamente.

La decisión comercial está aprobada. La implementación y su verificación son independientes de la limpieza de un entorno de prueba. Los resultados de caracterización anteriores documentan el comportamiento previo.

## Dos ingresos de una orden

En test/v4-annul-two-receipts.test.cjs se registran dos ingresos sobre el mismo renglón, una unidad a 9 y otra a 12. La interfaz de declaración en VM y el servicio conjunto con almacenamiento en memoria anulan la orden completa, conservan ambos comprobantes y restan las dos unidades en una escritura. General 10 → 11 → 12 → 10. Total 100, comisión 8 y pago parcial intactos. En el diagnóstico la venta todavía indicaba recepción con costo 21 y margen 79 %. La prueba evita fijar esta política como requisito.

Al repetir el ID del primer comprobante en el segundo, la solicitud llega al servicio una vez y no hay escritura adicional. Se compara el árbol entero contra la imagen inmediatamente anterior al intento. El caso sólo acredita duplicación dentro de la misma orden. Falta acreditar atribución única entre órdenes y admisión en Firebase.

## Identidad entre órdenes · d3ca1713

Hay tres alcances diferentes. El protocolo aprobado usa sv_purchase_receipts/{operationId} en la base, sin prefijo de orden (purchase-approved-wire.v1.js). La orden guarda su lista local de recepciones. El modelo físico marca inventario_operativo/{producto}/operaciones/{operationId} y la venta vinculada almacena recepcionesAplicadas por operación. Ninguno de esos mapas constituye por sí mismo una prueba global de pertenencia a la orden.

En test/purchase-receipt-annul-intent-v4.test.cjs, dos órdenes distintas sobre un mismo producto con IDs propios permiten anular en cualquiera de los dos órdenes, conservando la otra OC íntegra. General 8 → 6, enCompra 4 → 3, revisión 7 → 8. El plan de la otra OC preparado antes del cambio se rechaza al comparar originales. Al recalcularlo, el saldo queda en 4 y el pendiente en 2. La repetición de la primera anulación no genera registros. Declarar el ID de la otra OC se rechaza. Al recibir, repetir un ID sobre el mismo SKU se rechaza. Sobre otro SKU el modelo puro puede calcularlo, sin demostrar que el emisor lo acepte.

En la base histórica c80c4938, el caso estricto se ejecuta con SV_OC_IDENTITY_STRICT=1 y node --test test/purchase-receipt-annul-intent-v4.test.cjs. En esa base quedaron 18 aprobaciones y un fallo independiente. Se construyen dos órdenes ficticias inconsistentes con el mismo ID, SKU e instante. Después de anular una, aún puede prepararse otra compensación. No se aplica el segundo plan. No prueba que exista ese dato en producción. Antes de admitir estos casos se requiere evidencia durable que vincule el ingreso con su orden y renglones, verificada junto al saldo al confirmar. Ante falta o contradicción de esa evidencia corresponde revisión, sin deducir procedencia del saldo ni eliminar recibos.

## Control de origen desde abcd100c

El escenario ambiguo ahora es obligatorio sin variable de entorno. Joint registra la procedencia de cada ingreso por identificador en sv_purchase_receipt_origins/v1 y exige que el destino esté ausente al crear. La anulación compara el registro completo y añade reversedBy en la misma decisión condicionada. Si faltan datos, la operación pasa a revisión. La recuperación contrasta los comprobantes de la orden, las marcas de inventario y el origen de cada recepción antes de limpiar el intento. Si falta evidencia, se conserva el pendiente sin repetir la anulación.

Los casos conjuntos tienen una diferencia técnica adicional de origen respecto a las 74 originales. No hay autorización de Firebase implícita para esta ruta. Las pruebas con almacenamiento en memoria y reinicio de proceso con JSON ficticio no acreditan persistencia remota. En ese ensayo todavía no se aplicaba el criterio aprobado para el costo y el estado de venta.

## Aplicación local del criterio aprobado, 15 de diciembre

Al anular un ingreso incorrecto, el cálculo utiliza las recepciones válidas de cada renglón y el costo presupuestado original por las unidades sin respaldo. Una devolución al proveedor sigue su circuito propio. Una corrección posterior o una relación ambigua exige revisión. Se conserva la historia en la orden y en el origen, con revisiones crecientes.

El caso de dos unidades a $12 devuelve el costo a $14 y el margen a $86 sobre $100. El control de diferencias registra 65 rutas frente al estado previo al ingreso. Hay 18 comerciales, 33 derivadas, 13 de evidencia y el registro de origen. Anular la orden tampoco elimina al cliente de prueba. Con dos órdenes válidas el ensayo secuencial conserva el aporte restante y verifica $24 → $17 → $14. El ensayo SQLite admite 64 condiciones y rechaza los casos que exceden el límite sin aplicar cambios parciales.

La identidad v1 por sí sola no demuestra la asociación histórica de venta y renglón si todas las referencias se reemplazaron de forma coherente. La validación actual contrasta los registros disponibles. El proveedor SQLite es de ensayo. Queda pendiente acreditar el circuito nativo.
