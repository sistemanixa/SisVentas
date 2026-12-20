# Reentrega de la proyección comercial de Compras en 22f

Ejecutar desde la raíz de la copia con cotizador 22f ensamblado y la prueba purchase-commercial-projections.test.cjs de V4 (50ccee8f). Usar Node 24.

    node --test test/purchase-commercial-redelivery.integration.cjs

El padre conserva datos sintéticos en RAM. Cada entrega arranca un proceso nuevo con el mismo CloudEvent de creación, receptor, proyector, guard y transporte REST. Se sustituyen la verificación OIDC y fetch. El padre aplica el PATCH como unidad y modela la exclusión del bloqueo. La espera de vencimiento usa el reloj real. El segundo escenario parte de una copia inicial independiente.

| Intento | GET | Rutas GET distintas | PUT | PATCH solicitado | Aplicaciones acumuladas |
|---|---:|---:|---:|---:|---:|
| Normal |30|17|1|1|1|
| Duplicado |1|1|0|0|1|
| Caída antes de aplicar |30|17|1|1|0|
| Reentrega con bloqueo vigente |12|3|5|0|0|
| Tras vencer el bloqueo, caída antes del acuse |30|17|1|1|1|
| Duplicado tras reinicio |1|1|0|0|1|

Los conteos corresponden al transporte local de esta muestra. Los cinco PUT del intento ocupado fueron rechazados y el receptor devolvió 503 SV_PURCHASE_EVENT_RETRY. El segundo escenario suma 73 GET. La confirmación incluye comprobante, índices, disponibilidad y retiro del pendiente, fuente y bloqueo. Se compara el estado con la ejecución normal separando el comprobante y se comprueba la conservación de los originales.

El duplicado consulta únicamente sv_purchase_pending por operación. Su ausencia devuelve already_processed sin verificar el recibo. La evidencia del commit proviene del control independiente del padre. Un pendiente ausente por otra causa requiere conciliación. La recuperación antes del commit depende de otra entrega tras vencer el bloqueo. Quedan fuera el disparador desplegado, su política de reintentos, reglas RTDB, durabilidad física y métricas de red.
