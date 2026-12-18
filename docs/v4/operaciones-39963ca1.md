# V4 · revisión de operaciones a partir de 39963ca1

La [matriz de 114 operaciones](../V4_OPERATION_REVIEWS.md) identifica la vía y los puntos de entrada. Los [61 casos](../V4_PENDING_CASES.md) asignan responsabilidad de aceptación. El registro completo cubre 183 operaciones. Ningún resultado de este informe autoriza desplegar, modificar perfiles o escribir datos reales.

## Evidencia local

|Circuito|Prueba y revisión|Límite|
|---|---|---|
|Compra vinculada|579d691d coteja las referencias financieras antes de escribir. 98201f08 conserva la guarda y envía campos modificados. f4ef1f49 coteja recepción y anulación con historial y dependencias financieras.|La prueba de a5af4d9c en test/v4-oc-indexed-contract-399.test.cjs reproduce el bloqueo de enCompra. Los 101 y 77 destinos son rutas de escritura, no viajes de red.|
|Entrega OT|d8a416e4 coteja los saldos y los índices antes de confirmar. 4f6d90a0 comprueba dos ciclos SQLite con ambos remitos.|En a5af4d9c con historial activo, Firebase rechazó tanto 9 registros como 42 campos. Los datos quedaron intactos y se liberó la guarda. No hubo reversión nativa en ese escenario.|
|Domicilio y dos OT|5a785f6b y d8a416e4. El contrato de ensayo 2807eabd confirmó 62 destinos y permitió dos consultas de recuperación. Veinte controles negativos y el perfil de control rechazado. Cuatro casos de stock y reversión conservados.|El perfil mínimo es ficticio, limitado a cuatro módulos y cinco acciones. La prueba no atribuye esas facultades a perfiles existentes.|
|Bajas|79b1a26d y 0dd91a17. En el espacio demo exclusivo, la compensación condicional preservó el respaldo y el comprobante ante confirmaciones competidoras.|El proveedor ETag opera en un espacio aislado. No se demostró exclusión con escritores del árbol comercial compartido.|
|Productos y catálogo|e003b125 y d8a416e4 protegen la sesión y la selección. 0dd91a17 comprueba el lote SQLite en laboratorio.|La vía habitual sin proveedor no compara en el servidor las ediciones remotas que el cliente aún no recibió.|
|Cuenta del empleado|2fa5f3f3 y 5f63757b revisan el importe, la sesión y el vínculo a gasto antes de borrar o aprobar.|Pruebas en memoria.|
|Agenda, Procesos y Tareas|d8a416e4 conserva Agenda y sus controles. Procesos refleja el actualizador de precios. No se identificó una pantalla independiente de Tareas.|No retirar dominios del catálogo de permisos a partir de una búsqueda de consumidores.|

## Reproducción

- Ejecutar `node --test test/v4-operation-review.test.cjs test/v4-pending-cases.test.cjs test/v4-operation-registry.test.cjs` para comprobar inventario, cobertura y responsables.
- Ejecutar `node --test test/v4-oc-linked-parity.test.cjs test/v4-f8-coordinated-oc-ot.test.cjs test/v4-ot-history-transport.test.cjs` para contrastar los transportes locales.
- Los ensayos de reglas necesitan la fuente privada exacta identificada por su huella. Las pruebas de emulador requieren un proyecto demo aislado. No hay URL remota, archivos de reglas privados ni registros comerciales en esta entrega.

## Resultado tras integrar los seis equipos

El corte funcional `7ff43c1a` integra el envío firmado de prueba, las verificaciones independientes y el ensayo condicional en RTDB. El receptor verifica la identidad, el propósito, las revisiones, la guarda y el lote completo. La prueba de Seguridad usa un proyecto demo efímero con un documento sellado por escenario.

|Operación|Destinos del ensayo|Resultado al competir|
|---|---:|---|
|Recepción de compra vinculada|101|Una confirmación y un rechazo por versión|
|Anulación de recepción|77|Una confirmación y un rechazo por versión|
|Entrega de OT|42|Una confirmación y un rechazo por versión|
|Reversión de entrega|40|Una confirmación y un rechazo por versión|

El ensayo `test/joint-etag.integration.cjs` comprobó los cuatro lotes en tres pruebas nativas. Se recuperaron el comprobante y el respaldo sin usar el cuerpo del acuse. La revisión de la operación queda en el documento de ensayo. Faltan custodia durable de claves, vigencia de autorización durante el tránsito y convivencia de todos los escritores en el árbol compartido. Estos resultados no reemplazan el rechazo observado en a5af4d9c. No se habilitó ningún proveedor.

### Regresión

- En `5a785f6b`, la selección local de 1.868 archivos ejecutada en 29 tandas registró 18.199 casos, 18.186 aprobados, 13 omitidos y cero fallos. Quedaron fuera de esa selección los ensayos con requisitos independientes.
- De los omitidos, tres de metadatos pasaron con su fuente exacta y Dashboard pasó en Chrome en `923bedd4`. Los otros nueve pertenecen a pruebas históricas. El verificador de compatibilidad pasó una prueba de Compras en `57103b46` y nueve fiscales en `b8a19f01`. Estos controles separados no acreditan a los escritores actuales.
- En `7ff43c1a` pasaron 228 de 228 pruebas focales de los cambios posteriores y sus regresiones relacionadas. Se verificaron el inventario de cobertura, el manifiesto sin cambios pendientes de 452 activos y las diferencias de Git. No se volvió a ejecutar la selección completa sobre este último corte.
- En Facturación se probó con datos ficticios la persistencia conjunta de la factura externa y la venta, los cambios de período y la recuperación sin duplicar. Sin emisión ni homologación.

### Condiciones pendientes para el árbol compartido

1. Compras exige una autoridad de servicio verificable para el origen de la recepción y los índices. La condición de `enCompra` en a5af4d9c excluye esa identidad. El lote firmado de ensayo se verifica dentro del receptor local y no equivale a una autorización nativa de ese árbol.
2. OT requiere que historial, materiales, custodia, stock, respaldo y comprobante acepten el mismo escritor. La prueba por hojas sigue rechazada con historial activo. No se puede iniciar una reversión nativa de una entrega no confirmada.
3. Domicilios confirmó en un contrato de laboratorio con perfil mínimo, separado de la configuración de los demás circuitos. La baja integral y los lotes de Productos requieren un proveedor de concurrencia y respaldo compatible con todos los escritores.
4. No se ha demostrado aceptación funcional de las 114 operaciones en un único entorno. Cada circuito debe acreditar permisos vigentes, resultado visible y recuperación en ese entorno. La revisión por identificador no cambia el estado del registro por sí sola.
