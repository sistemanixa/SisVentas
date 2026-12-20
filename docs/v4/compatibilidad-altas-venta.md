# Compatibilidad de altas de venta entre V3 y V4

**Decisión para V4 8d150e4f.** Si el origen es un presupuesto, conservar su clave y abrir la venta vinculada. Si una entrega quedó incierta, consultar el intento original antes de crear otra venta. Dos altas manuales independientes pueden producir dos ventas legítimas con idénticos importes. No bloquear ni eliminar por coincidencia de cliente, fecha, productos o total.

## Alcance comprobado

Los ocho casos usaron dos contextos JavaScript, mismo usuario, diarios independientes y un árbol común de datos ficticios por caso. Se combinaron V3 f6d65558 y V4 de la copia compacta con el servidor candidato cycle22f. El primer guardado perdió la respuesta después de confirmar. Se consultó su ID y huella en otra instancia del coordinador sobre el mismo árbol.

Cotejo de código con 8d150e4f, normalizando finales de línea. Coinciden las funciones fbGuardarVenta, _resultadoConversionPresupuestoExistente y _svCargaOperacion__convertirPresupuestoEnVentaAtomico de js/app.v4.0.0.js y los archivos js/core/sale-writer.v1.js, js/core/labor-writes.js y js/core/labor-write-recovery.js. El monolito completo difiere. Los archivos cotizador/labor-guard.js y cotizador/labor-write-gateway.js del árbol Git también difieren de los usados en 22f. La evidencia del servicio corresponde a 22f. No acredita el servidor de la rama ni una instalación.

## Ocho resultados y sus controles

| Caso | Primera → segunda | Momento del segundo intento | Resultado observado |
|---|---|---|---|
| PP 1 | V3 → V4 | Después del guardado | Relee la venta vinculada sin escribir. |
| PP 2 | V3 → V4 | Comparación iniciada antes y recibida después | Toma y libera el bloqueo. Reutiliza la venta. |
| PP 3 | V3 → V4 | Bloqueo vigente | V4 detecta presupuesto cambiado, sin enviar. Al reabrir reutiliza la venta. |
| PP 4 | V4 → V3 | Después del guardado | Relee la venta vinculada sin escribir. |
| PP 5 | V4 → V3 | Comparación iniciada antes y recibida después | Toma y libera el bloqueo. Reutiliza la venta. |
| PP 6 | V4 → V3 | Bloqueo vigente | V3 avisa que otra sesión está convirtiendo, sin enviar. Al reabrir reutiliza la venta. |
| Manual 1 | V3 → V4 | La primera espera confirmación | Dos claves y números distintos. Dos ventas de 300. |
| Manual 2 | V4 → V3 | La primera espera confirmación | Dos claves y números distintos. Dos ventas de 300. |

**Presupuesto (PP).** Ambas pestañas partieron del mismo original aceptado. En cada caso hubo una conversión de negocio, contador incrementado una vez, total 300 y presupuesto convertido con vínculo recíproco. Las huellas de venta y presupuesto permanecieron iguales tras el segundo intento. Se conservó el ciclo creado por V4 o la ausencia de UUID en V3. En PP 2 y PP 5 se verificaron dos comprobantes técnicos adicionales por tomar y liberar conversionEnCurso. El resto del árbol quedó idéntico. Contar todos los comprobantes como ventas daría un falso positivo.

**Alta manual.** Cada operación comprobó la ausencia de su propia clave. El segundo guardado conservó la huella de la primera venta y el presupuesto ajeno. Repetir exactamente el comando confirmado devolvió el resultado sin otra escritura. Reutilizar su ID con otro contenido produjo 409. Un ID nuevo dirigido a la misma clave ya ocupada con precondición de ausencia produjo 409 SV_CAS_CONFLICT. Ninguno de esos controles impide otra alta con clave, número e ID nuevos. Si el negocio requiere una sola venta por borrador compartido, falta una identidad común persistente antes del primer envío y su validación en la misma decisión de escritura. No se implementó ese cambio.

## Acuse perdido y reversión de versión

1. Detener nuevas altas del intento afectado. Conservar el diario en la pestaña original, el usuario, la base y la referencia del documento. No cerrar la pestaña, vaciar sessionStorage, liberar bloqueos a mano ni generar una clave alternativa mientras exista incertidumbre.
2. Con sesión y autorización vigentes, consultar el mismo ID y digest. Para PP verificar el original persistido, el vínculo en ambos sentidos, la clave de venta, número, total y ciclo cuando exista. Si figura convertido sin venta legible o hay datos contradictorios, dejar pendiente. Para alta manual V4, comprobar también el registro por su clave y huella a través del lector autorizado. Una consulta fallida no demuestra ausencia.
3. Antes de volver de versión, conciliar las pestañas afectadas. Exigir acceso a los comprobantes originales en la misma base y compatibilidad del receptor con las precondiciones, vínculos y ciclos existentes. Si la versión de destino no puede resolver un diario o interpretar el ciclo, conservar la vía compatible de consulta y mantener el alta afectada suspendida. No asumir que V3 lee el diario específico de alta manual de V4.
4. Una vez confirmado el resultado, conservar la primera venta, contador, auditoría y relaciones. Volver de versión no revierte una venta. Si existen dos altas manuales distintas, comprobar el origen de cada una antes de cualquier decisión administrativa. Estos ensayos no autorizan bajas, restauraciones ni correcciones de saldos.

## Referencias y límites

- V4 8d150e4f, js/app.v4.0.0.js líneas 9092, 50856–50865 y 51090 en adelante. La clave determinista se forma en 51138. En V3 f6d65558, js/app.v3.25.2.js líneas 8414, 47628 y 47857 en adelante.
- V4, js/core/sale-writer.v1.js líneas 108–141 y 158–199. creationBusy pertenece a la ventana y el diario sv.sale.create.v1 a la sesión de pestaña, base y UID. js/core/labor-write-recovery.js líneas 81–82, 134 y 196. En 22f, cotizador/labor-guard.js línea 57 comprueba actor y huella del recibo. cotizador/labor-write-gateway.js líneas 107–109 compara la huella del destino.
- Evidencia externa al repositorio. twopp22.tar contiene test/twopp22.cjs y twopp22.tap, seis casos. SHA-256 7621E0843DA6616AD80F5E626D494A97A2101F371CBA64165D4846322954A9A4. manual22.tar contiene test/two-manual22.cjs y manual22.tap, dos casos. SHA-256 43018A3295B9862CF2187F7AA22C1B8BAE28BD54204F18FAFF54051E936636A2.
- Los casos manuales usaron números y claves sintéticos. No probaron el numerador real. No se verificaron navegador, reglas desplegadas, expiración de bloqueos, retención de comprobantes, clientes sin conexión, recuperación entre bases ni reversión operativa. No hubo emisión fiscal, publicación ni cambios de datos reales.
