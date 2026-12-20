# V4 · uso diario y acceso a Firebase

Mediciones locales en Node con datos sintéticos. Cada comparación usa el mismo perfil y entradas antes y después, sin añadir demoras de red. Las duraciones son milisegundos de reloj local. Las pruebas con una vista en memoria terminan cuando el controlador produce el resultado indicado. No acreditan latencia de producción ni una pintura del navegador.

| Acción y punto de medición | ms antes → después | Firebase desde el cliente | Servicio |
| --- | --- | --- | --- |
| Ventas, vendedor, 20 resultados de búsqueda | 1,83 → 1,72 | 24 → 4 lecturas | 0 → 0 |
| Ventas, abrir el detalle | 1,62 → 1,01 | 4 → 4 lecturas | 1 → 1 por historial |
| Presupuesto asignado, guardar título | 1,65 → 2,43 | 3 → 2 | 0 → 0 |
| Presupuesto asignado, convertir en venta desde ficha | 64,39 → 78,56 | 11 → 11 | 4 → 3 |
| Vuelta inmediata a presupuesto | 30,76 → 30,05 | 0 → 0 | 2 → 2 |
| Clientes, administrador, 450 fichas hasta solicitar render | 89,11 → 0,60 | 3 suscripciones en ambos | 0 → 0 |
| Alta de cliente hasta volver de guardar | 1,77 → 0,92 | 3 → 0 lecturas adicionales | 1 → 1 POST |
| Alta de sede | 1,67 → 0,68 | 3 → 0 lecturas adicionales | 1 → 1 POST |
| Edición de teléfono | 2,57 → 0,75 | 3 → 0 lecturas adicionales | 1 → 1 POST |
| OT, técnico, datos y permiso para observaciones | 0,439 → 0,583 | 3 GET en 3 → 2 tandas | 0 → 0 |
| Reclamo, guardar una nota | 0,227 → 0,057 | 1 → 1 transacción | 0 → 0 |

En b50ac416 Ventas reutiliza los resúmenes propios validados durante la paginación. La lectura del original por sí sola no acredita el saldo. El historial configurado usa un lector separado. La edición de Clientes aprovecha las instantáneas activas y mantiene la comparación de versiones y la actualización coordinada de índices. Una alta genera la clave localmente. Consulta y guardado se cronometraron por separado. La consulta evita esperas fijas si la preparación aún cabe en el turno actual.

En b6430824 se solapan la lectura de la OT y el vínculo del técnico. La prueba muestra una etapa menos sin mejora de tiempo local. La nota del reclamo ya era directa y se midió con el mismo código. La entrega conserva la prueba de stock y el comprobante coordinado.

En 24c8f24f el título se edita desde una lista vigente con igualdad del original. Al convertir desde ficha se usa la asignación explícita para orientar la consulta de Firebase y se conserva el bloqueo de operación. El servidor sigue resolviendo la escritura coordinada y la vuelta por vínculos, pagos y existencias. Se midieron menos consultas, sin mejora de duración acreditada. Los controles están en `test/qa-budget866.test.cjs`.

## Ver venta desde Cuenta o Cobranzas

La búsqueda de la referencia y el detalle usan la misma generación del índice. Se mantiene la comprobación final de cobertura. Antes se iniciaba una segunda ventana de lecturas para el detalle. Control con administrador, venta de 200, pago previo de 20 y saldo 180 visible en el HTML. Cinco pares alternados tras calentamiento, en memoria, sin escritura.

| Perfil entregado, lectura del original por servicio | ms hasta saldo | SDK | GET servidor |
| --- | --- | --- | --- |
| Cuenta | 4,175 → 4,298 | 8 → 5 | 2 → 2 |
| Cobranzas | 5,529 → 4,128 | 12 → 9 | 2 → 2 |

La opción `saleOriginalSDK` permanece apagada. Con la opción en el ensayo de administrador, el original de venta pasó del servicio al SDK. Se exige acceso vigente a Ventas y detalle y no se reintenta por HTTP si se deniega el acceso. El historial completo conserva el servicio porque no hay garantía de actualización integral de la proyección de pagos. Para los demás roles el responsable inferido no acredita titularidad explícita.

En la medición inicial del cambio de canal, Cuenta pasó de 6,049 a 3,366 ms y Cobranzas de 8,196 a 3,147 ms. Se sustituyó uno de los dos GET comerciales por un GET SDK. En una medición separada con esa opción, compartir la revisión del índice bajó de 9 a 6 lecturas SDK en Cuenta y de 13 a 10 en Cobranzas. Se mantuvo un GET de historial. Los tiempos respectivos fueron de 6,441 a 6,334 ms y de 5,546 a 6,129 ms. No combinar tiempos entre series. Control en `test/v4-payment-sale-original.test.cjs`.

## Recepción en el árbol de desarrollo

El SDK crea la solicitud y aplica el lote autorizado. Continúan siendo necesarias la aprobación del servicio y la actualización de las proyecciones. Desde confirmar hasta el aviso se midieron en ambos perfiles una lectura, tres escuchas y dos escrituras SDK. El servicio realizó dos PUT y dos PATCH además de los GET.

| Recepción | ms antes → después | GET internos | Tandas |
| --- | --- | --- | --- |
| Ordinaria | 29,79 → 29,22 | 80 → 80 | 59 → 54 |
| Vinculada | 158,78 → 164,28 | 160 → 160 | 105 → 99 |

La vinculada no mostró mejora temporal. El servicio reducido parte de otro conjunto de fuentes. Las cifras anteriores corresponden a b50ac416, con el puerto de ensayo y la señal de exclusión de laboratorio. Ver [mediciones del compacto](tiempos-relevo.md). No activar la recepción si no se garantiza exclusión durante todo el ciclo.

## Servicio reducido de la pareja local

El cambio de svc-e a svc-f dejó las dos hojas de Compras y el Dockerfile idénticos a los ensayados por Arquitectura. Con tres muestras por caso, el alta manual pasó de 60,22 a 52,22 ms con 84 GET internos y 61 a 56 tandas. La recepción libre pasó de 35,30 a 41,56 ms con 78 GET y 56 a 51 tandas. La vinculada pasó de 220,72 a 189,39 ms con 154 GET y 99 a 93 tandas. El descenso de tandas no implica una mejora de duración en todos los casos. El canal y sus requisitos de aprobación se mantienen.

La huella del manifiesto de servicio es `96f6b0867c64b61c3d524bbaac73cd753b20632d14fbc9edf10dfc3f9acc1d67`. No se construyó la imagen. La integración de Clientes queda inactiva hasta contar con una fuente coordinada y una copia privada verificable. La campana está integrada en el código y la caché. El armado comprueba que la plantilla antigua no vuelva a reemplazarla.

## Alcance de la comprobación

Los controles focales están en `test/sales-visible-rows.test.cjs`, `test/client-daily-sdk.test.cjs`, `test/ot-technical-open.test.cjs` y `test/oc-receipt-channels.test.cjs`. El recuento de llamadas distingue solicitudes del cliente de las consultas internas del servicio. Las tandas miden orden de ejecución y no equivalen a viajes de red. Las bajas definitivas se coordinan por separado.

## Actualización de saldo tras el cobro

Sobre 2135ff70, con pago de 30 sobre 100 y administrador en VM local, Cuenta pasó de 13 a 9 lecturas SDK y Cobranzas de 6 a 5. Siguen dos solicitudes al servicio y una confirmación. Saldo final 70. Desde confirmación a saldo, las medianas de cinco pares fueron 1,349 a 1,073 ms y 0,785 a 0,686 ms. Desde registro a saldo fueron 12,474 a 18,696 ms y 13,489 a 12,315 ms. En Cuenta sólo se acredita ahorro de lecturas y de tiempo de actualización después del evento. Sin transporte real. Evidencia local hist2135/pair.jsonl y focal.tap.
