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
