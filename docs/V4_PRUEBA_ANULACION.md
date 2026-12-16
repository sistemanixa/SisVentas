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
