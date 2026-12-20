# F4 · Admisión de bajas de Clientes y Ventas

Corte estático V3 f6d65558 y V4 4748efbb. La existencia de una ruta no acredita el servicio desplegado. Mantener los estados del control de coordinación. Ninguna prueba local autoriza una baja comercial.

## Clientes · bloqueado

V4-10 exige actualizar y borrar un cliente ligado a deuda, venta y OT, con rechazo o vínculos conservados según política. Ver docs/V4_PENDING_CASES.md, fila V4-10.

| Operación | V3 js/app.v3.25.2.js | V4 js/app.v4.0.0.js y requisito |
| --- | --- | --- |
| Alta, edición, sede | fbGuardarCliente, 6870. Escritura de ficha y sincronización separada. | 7152 y js/core/v4/client-address-edit.js, 157–193. Preservar escritura conjunta y clave de reintento. El cambio real de domicilio con OT requiere SVClientAddressCoordinator con prepareAddress, confirm y resolve. La compilación carece de instalación del puerto. Exigir servidor que valide revisión de ficha, grupo, OT y autoría en una decisión con auditoría. |
| Estado | toggleActivoCliente, 42088. | 44328–44397. Mantener transacción para ficha aislada cuando corresponda y escritura coordinada para vínculo, con activoRevision. La baja lógica conserva movimientos y no satisface eliminación definitiva. |
| Baja definitiva | eliminarCliente, 42517. Domicilio reversible y, para la cascada, promesas de eliminación separadas. | 44938 y 45038. Preservar la vía reversible. No trasladar la cascada de Promise.all. Para grupo y sede falta instalar un proveedor comercial SVClientGroupPort. Para ficha sin unificar falta SVLegacyClientDeleteV4 con prepare, confirm y resolve. |

Antes de admitir, exigir titular y alcance exactos, autoridad vigente, exclusión entre todos los escritores de grupo y sede, preimagen verificable y comprobante duradero. Rechazar una referencia ambigua o compartida que no pueda preservarse. Probar principal, secundaria y grupo, deuda y OT concurrentes, rechazo por cambio de rol y recuperación sin reenvío. Comparar en copia independiente ficha, enlaces, índices y registros de terceros. No montar los puertos de ensayo. Ver activacion-baja-coordinada.md y test/f4-process.integration.cjs, línea 49.

## Ventas · en revisión

V3 línea 33808 y V4 línea 35332 conservan lectura de original, confirmación y separación de venta con reclamo. V3 pasa undoUnperformedDelivery al comando directo. V4 línea 35411 no lo solicita. Conservar el bloqueo por entrega o custodia pendiente y verificar el efecto neto antes de cualquier retiro.

- js/core/financial-commands.js, líneas 145–151 y 170–184. Comprobar /comerciales/ventas/eliminacion/impacto, /comerciales/ventas/eliminar y /comerciales/reclamos/eliminar según recorrido. cotizador/index.js de V4 incluye impacto en 2162. La referencia return17 informada por coordinación carece de impacto. No omitir la consulta para homologar esa referencia.
- cotizador/sale-delete-command.js, líneas 21–23, 193–211 y 231–248. El respaldo definitivo depende de inyectar definitiveBackup con putIfAbsent y read. Sólo en ese modo verifica la copia al consultar y devuelve backupHash. El montaje de cotizador/index.js, líneas 79–83, no acredita ese proveedor. Requerir persistencia y verificación antes de declarar admisión.
- cotizador/claim-delete-command.js, líneas 30 y 56, utiliza prepareCascade sin inyectar ese proveedor. Exigir prueba propia de preimagen y recibo del retiro vinculado. test/f5-cycle.test.cjs, líneas 83–133, verifica en memoria la constancia de origen archivada y la protección del ciclo siguiente. Una constancia de autoría no reconstruye la venta completa.

Para ambas vías falta acreditar en el contrato comercial la carrera entre impacto y confirmación, la conservación de comprobantes compartidos y dependencias, la consulta tras pérdida de acuse con el mismo actor y la restitución independiente sin duplicar efectos. Bloquear ante respaldo ausente o divergente. No ampliar permisos.

## Evidencia reproducible sin montaje

Desde una copia aislada V4 ejecutar con Node los cuatro archivos de test siguientes mediante --test. El corte informado dio 84 aprobados de 84.

- client-save-confirmed.test.cjs
- f4-client-menu.test.cjs
- v4-client-status-recovery.test.cjs
- v4-client-logical-status-integrity.test.cjs

La evidencia cubre guardado, contexto, menú, revisión y recuperación de estado en memoria. No incluye una ejecución de los antecedentes de procesos ni de Ventas, restauración nativa, admisión comercial o aceptación de operador.
