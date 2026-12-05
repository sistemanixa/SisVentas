# Conciliación y anulación: hojas candidatas

Auditoría estática solicitada después del rechazo SDK de `order-reconcile`, con solicitud y emisor ya confirmados por el coordinador. No cambia modelos, Guard, Store, Wire, lectura, permisos de rol ni registros reales. Mantiene aprobación inmutable, proofs, CAS, doble pausa y proyección posterior.

Se comparan diffs escalares reales de Receipt, Reconciliation y `purchase-draft-delete-policy.cancellationPlan`, incluidos resúmenes de Operational. No se agregan campos por hipótesis: los modelos no generan un árbol `conciliaciones` ni un audit nuevo para estas dos operaciones.

| Hoja nueva | Tipo admitido en el carril aprobado |
|---|---|
| `ordenes/$id/conciliadoEn` | número entero positivo |
| `ordenes/$id/conciliadoPor` | string igual al UID del cliente autenticado |
| `ordenes/$id/anulada` | booleano true |
| `ordenes/$id/proveedoresFinales/$index` | string de clave técnica |
| `inventario_operativo/$id/costoReferenciaStock/unit` | número no negativo |
| `inventario_operativo/$id/costoReferenciaStock/order` | string de clave técnica |
| `inventario_operativo/$id/costoReferenciaStock/number` | string hasta160 caracteres, admite vacío |
| `inventario_operativo/$id/costoReferenciaStock/stamp` | número entero positivo |
| `inventario_operativo/$id/costoReferenciaStock/receipt` | string de clave técnica |
| `inventario_operativo/$id/costoReferenciaStock/basis` | literal `costo_final_con_gastos` |

Las hojas de proveedores finales y referencia de costo tienen espejo en resumen. `conciliadoEn`, `conciliadoPor` y `anulada` **no** se agregan al resumen: Operational no las proyecta. La eliminación de un escalar sigue exigiendo aprobación exacta y el resultado completo del original declarado en recordproofs. Los grants legacy conservan sus validadores previos y las pausas.

Las seis hojas de referencia de stock son necesarias porque Receipt para stock crea ese objeto canónico, y Reconciliation cambia unit/stamp/basis de una referencia atribuida a la misma orden. El padre escalar que ya existía en la candidata no admitía hijos; no se reemplaza por un grant de árbol. No se autorizan campos desconocidos o subárboles dentro de costoReferenciaStock.

`test/purchase-v3-reconciliation-fields.test.cjs`: **5/5 NodePASS**, cero skip, usando modelos reales de la copia del coordinador. Verifica los manifiestos de venta conciliada, anulación con recepción conservada y liberación de reserva propia, recepción/conciliación de stock y rechazo del patrón de rutas para nombres parecidos, árboles o precio/cantidad/IVA/total de la venta. Es cobertura de paths y resultados puros; **no prueba por sí misma las Rules nativas ni el tipo falso con una aprobación sembrada**.

Composición privada entregada: `tmp/compras-v3-reglas-integradas-20261205/final-rules-reconcile.private.json`,9666850bytes, SHA256`28c20c86dc55d57939565707efd6d153242732600845a2ccde3b770d86ecaac6`. Manifest separado con expresiones de tipos. Base8c0b, V3 con índice407e25 anterior, ServiceRoot actual; no desplegada. Quedan818910bytes hasta el límite de10485760 del emulador, margen que debe recalcularse antes de sumar separación/recuperación.

**Intento anterior no compilable, preservado:** Root obtuvo HTTP400 de regex al cargar28c20, antes de negocio. La especificación mantenía el padre escalar `costoReferenciaStock` y también sus hijos; el trie generaba una alternativa vacía `(...|)`, aceptada por RegExp de Node pero incompatible con el motor RTDB. Se retiró el padre escalar del carril V3, tanto de original como resumen, conservando únicamente las seis hojas canónicas. El generador ahora rechaza explícitamente specs padre+hijo en vez de producir esa alternativa. Esto reduce los grants, no abre el árbol.

Final corregido: `final-rules-reconcile-leaves.private.json`,**9641958bytes**, SHA256`1586de2e6054b74965a1cc323fb1f81cd478a45de3b7049825926291330243c2`. Manifest separado. **Compilación real del emulador confirmada en12775.4144ms**, con estado vacío y sin SDK/operación comercial; Java cerrado tras colectar exit0. No acredita por sí misma la operación de conciliación. Margen actual843802bytes hasta10MiB. Las pruebas Node incluyen ahora rechazo explícito de ambos padres costoReferenciaStock.

Falta confirmar positivo y negativos nativos con Root. Sus errores previos y la aceptación pequeña anterior se conservan con su alcance; no atribuirles este cambio posterior. La siguiente ampliación Split/Recovery requiere manifest propio, esquema finito y presupuesto de tamaño; no se concede por estos nuevos campos.
