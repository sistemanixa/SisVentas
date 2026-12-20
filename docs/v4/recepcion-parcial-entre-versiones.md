# Recepción parcial y relevo de versiones · 22f

**Mantener el relevo bloqueado** mientras quede un ingreso sin conciliar. Una orden abierta permite dos recepciones iguales, ambas legítimas si representan dos entregas físicas. Si el operador cree que repite la primera tras perder la respuesta, esa misma secuencia cuenta dos veces una única entrega. No hubo reenvío automático.

## Qué se comprobó

Una OC vinculada de dos unidades. Cada ingreso declara una unidad a 20, del mismo proveedor. La venta conserva dos unidades a 50, total 100, costo histórico por unidad 12, comisión 7 y sin pagos. El primer lote ya tiene comprobante positivo al perder la respuesta. Quedan el identificador activo y la proyección pendiente. El ensayo detiene el evento original antes de procesarlo y lo libera explícitamente con el mismo ID.

| Paso | Recibidas | En compra | Reservadas para la venta | General | Costo real recibido | Costo total venta |
|---|---:|---:|---:|---:|---:|---:|
| Primer ingreso con respuesta perdida | 1 | 1 | 1 | 0 | 20 | 32 |
| Proyección y verificación de ese ingreso | 1 | 1 | 1 | 0 | 20 | 32 |
| Segunda confirmación deliberada con ID nuevo | 2 | 0 | 2 | 0 | 40 | 40 |

1. V3 → V4 → V3 en la misma pestaña. V4 detecta la clave sin base. El adaptador de ensayo puede instalarse y leer el detalle. Verificar y registrar se detienen con SV_PURCHASE_PENDING_DATABASE_UNKNOWN y cero envíos desde V4. En V3 de origen una consulta técnica del ID recibe respuesta positiva y espera a que se retire el pendiente. Hasta entonces conserva el diario. Tras proyectar, la consulta libera el intento, la orden sigue parcial y la segunda entrega legítima se puede registrar por separado.
2. V4 aprobada de ensayo → V3 → V4. El administrador de V3 con escucha activa bloquea el envío mientras sigue el activo. Tras proyectar, V3 no ve la clave v2 de V4. Al reabrir y confirmar la misma fila con el mismo precio y cantidad, la nueva imagen de la OC y otro ID son válidos. Se contabiliza el segundo ingreso. V4 al volver consulta el primero y deja intactos ambos. La recuperación de un ID no concilia otros.
3. V3 → V4 tras proyectar pero antes de verificar. Compartiendo almacenamiento, V4 conserva el veto por base desconocida. Sólo después de consultar en el origen V3 queda disponible la OC parcial en V4.
4. V3 → V4 de ensayo en otra pestaña con almacenamiento independiente y mismo usuario y base. Tras proyectar, V4 no observa el diario V3 y admite una segunda confirmación. El diario anterior continúa presente en el origen hasta resolver. Una pestaña nueva no demuestra que la operación anterior esté cerrada.

**Control de orden completa.** Evidencia previa cutover-oc-final.tap, caso 6, V4 → V3. El emisor rechaza una nueva recepción de la orden recibida. En la parcial el saldo de cantidad admite una más. Ningún control de identidad de la operación distingue una entrega real de un intento nuevo con otra clave y los mismos datos físicos.

## Barreras que debe acreditar el responsable del cambio

- Antes del relevo excluir solicitudes nuevas en ambos sentidos para todos los escritores, usuarios, pestañas y bases. Mantener operativos la consulta, el emisor de resolución, la guarda y el proyector sobre el origen. No basta con readOnly, cerrar la pestaña o desactivar el protocolo. Si no se puede separar la exclusión de nuevas operaciones de la conciliación, detener el cambio.
- Conservar base acreditada, versión, pestaña, UID, rol y referencia del intento. Resolver sólo el ID original. Contrastar solicitud, aprobación, recibo, pendientes, cabeza comercial activa y proyección. Si falta evidencia o autorización, conservar el diario y bloquear el relevo. No copiar ni migrar claves.
- Por cada orden abierta cotejar la entrega física con remito o constancia independiente, cantidades por fila y proveedor, recepciones por ID, cantidades en compra, reserva o saldo según destino, costo aplicado y venta. Verificar que el saldo pendiente corresponda a mercadería todavía no recibida. No deduplicar sólo por cantidad y precio. Si ya hay dos comprobantes sin dos entregas acreditadas, apartar para revisión sin borrar ni compensar automáticamente.
- Mantener exclusión hasta que ninguna aprobación previa pueda aplicarse y no haya pendientes ni cambios concurrentes. Exigir respaldo, compatibilidad de existencias y escritor único antes de habilitar o volver. En una reversión repetir estas comprobaciones. Aplican las condiciones de docs/v4/oc-exclusion-rollback-22f.md. 22f no identifica por sí mismo la versión del cliente.

## Evidencia y alcance

Cuatro casos de caracterización pasaron en Node 24.17.0. Dos reproducen el riesgo. V3 f6d65558 y V4 85eea3b3 de Git, emisor, guarda, planificador y proyector 22f. Se extrajeron las funciones de control de las dos versiones, incluyendo finishReceipt, commercialRun y la sesión aprobada local de V4. La entrada comienza con los movimientos ya capturados. No se ejercitaron el navegador, la entrega externa del evento, las reglas desplegadas, el arranque de producción ni la autorización real. No se instaló proveedor en una instancia. El ensayo usa el adaptador aprobado explícito ya existente y un administrador ficticio. El punto de fallo posterior al lote interrumpe la sesión. El primer ensayo falló al exigir rechazo también para la instalación o lectura. El criterio corregido comprueba lectura permitida y veto de resolución y escritura.

El ensayo usó páginas, cuentas, membresía de pagos y relaciones, con historial y dependencias financieras desactivados. No demuestra la admisión de la primera proyección con ambos índices activos.

Repetición desde el directorio extraído del archivo privado parcial85.zip con Node 24 y las dependencias locales existentes. Ejecutar `node --test partial85.cjs`. El arnés bloquea la red. SIS_GIT señala el repositorio local con ambas referencias, LAB_ROOT el directorio con cycle22f/manifest.json y compact-4ddaf48b, RETURN17 la carpeta cotizador de referencia. Los valores locales predeterminados están en el arnés. El paquete no contiene árboles de código ni datos reales. Del control previo de orden completa incluye sólo el TAP. Repetir ese control exige además cutover-oc.cjs y el auxiliar offline.cjs de su directorio superior.

| Archivo | SHA256 |
|---|---|
| partial85.cjs | C95A955544A67E6BF8DBFF8B7FACA0039A3285C688D120DD761C4885A84B9A2C |
| partial85-final.tap | CE21A05615634323E4BB62AF29948AD4DE39E8F8134F0FBCC77C5A392956AA4C |
| cutover-oc-final.tap | FB27BBF5045A649DBBF69E52AB3EF6A49152FA891FCD16559C33DE08A7AF25F0 |
