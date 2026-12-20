# Autoridad de recepción y proyección de Compras · 85eea3b3

**Decisión de salida.** Mantener la interfaz limitada. Sin proveedor de recepción habilitado, permitir el detalle y la verificación de un intento previo sólo bajo autorización vigente. Conservar el aviso previo y el registro deshabilitado. No deducir una vía de escritura del acceso de lectura, de un proveedor ausente, de un cambio de pestaña ni de la disponibilidad del emisor. No hay admisión integral acreditada para recepción vinculada con índice financiero activo.

## Qué acredita cada pieza

| Componente | Condición verificable | Límite |
|---|---|---|
| Cliente V4 limitado | En el detalle sin proveedor no se inicia una recepción. Verificar consulta el intento del contexto original y conserva la referencia si no se puede concluir. | La variante estricta de cliente ensayada aparte no forma parte de este corte. Una pestaña cargada previamente puede seguir usando otro contrato. |
| V3 f6d65558 y 22f limitado 72F6C2E5 | Identificar base y pestaña de origen. Mantener el protocolo disponible para consultar. Verificar actor, rol, revisión, versión de acceso y autorización de la acción. | La conservación del origen sirve para conciliar. El emisor anterior puede aprobar sin acreditar exclusión de stockFlow. No habilita coexistencia ni acredita que se proyectó la venta. |
| Emisor estricto 51852088 sobre 22f | Acreditar instalación y origen ligado a la base, reloj de autoridad, capacidad receiptExclusion vigente para la recepción histórica y ausencia del marcador antes del plan y al revalidar. Exigir además las autorizaciones ordinarias. | Una capacidad de cinco minutos no revoca aprobaciones anteriores. Los controles del emisor no excluyen cambios posteriores a la aprobación. La compatibilidad del cuerpo V3/V4 no identifica generación. |
| Variante financiera 23, 96B80018 | Frente a 22f sólo cambia purchase-exterior-close-projections.js, huella 11942835. Reutiliza refreshSales para cierres de Exterior. | No instala strict, no cambia la autoridad y no repara un cierre ya proyectado. En 22f pueden quedar referencias anteriores aunque no haya pendiente. Mantener 23 separada. |

## Forma del lote y admisión

La prueba de forma ejecuta el plan, el guard y el cotejo del comprobante en memoria. Verifica que la proyección corresponda a la misma operación, reserva exclusiva, huella e instantáneas. La aplicación del lote en ese doble no evalúa las reglas de Firebase. Un recibo de negocio tampoco certifica la actualización de índices.

Referencias locales de laboratorio contrastadas por SHA-256, sin afirmar que sean las instaladas en un servicio.

- A5AF · `a5af4d9ceb8508af9a6869671c7538df428fc08e5975903c81724ea81d2f8d87`
- 14968 · `14968e98c394536c710d19e405d07a6fbcbc55003ef6567aaa1cca52e3aa095c`

En ambas, la escritura financiera exige versión de escritor 1 y ausencia del identificador de proyección comercial de Compras. La operación interna de 22f presenta versión 0 e identificador no nulo. El guard tampoco acepta combinar esas dos modalidades de escritor. La versión 23 conserva esta incompatibilidad. Es una incompatibilidad estática de autoridad, sin atribuirle un rechazo nativo observado de este lote.

Referencias del servicio 22f, bajo cotizador. purchase-approval-materializer.js, línea 16, agrega la marca de operación. purchase-commercial-projections.js, líneas 53–89, compara la imagen completa. purchase-commercial-projector.js, líneas 13–18 y 26–38, vincula el comprobante y vuelve a verificar el corte. labor-guard.js, líneas 43 y 154–160, limita la combinación de escritores. labor-rtdb-store.js, líneas 19 y 52, construye la identidad de envío.

## Cinco controles independientes de recepción vinculada

Evidencia local previa en receipt22.cjs y receipt22.tap, cinco de cinco en RAM, sin incorporar la hoja de Exterior. Punto de partida en [la preparación sintética de recepción](../../test/helpers/purchase-approved-v3-receipt-fixture.cjs). La prueba parte del estado posterior ficticio de la recepción. Los destinos indicados son sólo el adicional financiero.

| Control | Lecturas financieras | Destinos | Resultado |
|---|---:|---:|---|
| Recepción vinculada con variación de costo | 6 | 3 | Se actualizan registro, resumen y cobertura. Revisión 2 a 3 en RAM. Veto de autoridad. |
| Venta con importes y referencias intactos | 6 | 3 | El materializador añade únicamente _svPurchaseOperation. Cambia la huella completa. Mismo veto. |
| Imagen idéntica campo por campo, sin materializar | 3 en preparación | 0 | No avanza la cobertura. Este control de función no representa una operación nueva. |
| Índice íntegramente ausente | 4 | 0 | Lectura de cobertura y comprobación de existencia de la raíz, antes y al confirmar. Evita únicamente estos destinos. |
| Cobertura ausente con registros residuales | 2 | 0 | SV_PURCHASE_COMMERCIAL_PROJECTION antes del envío. Pendiente conservado. |

Huellas SHA-256 de la evidencia, conservada aparte del paquete.

- receipt22.cjs · B3EEFC0FC19B40855A3F1A55620C3C890699143183675F7C2CD482EC43800BAC
- receipt22.tap · 02184CC9EAE9AA8B1EA7E56EFF6FC5F646988CDF0ACC0955AA5367E5B816FB0A

Sólo aceptar ausencia si la cobertura es nula y la raíz completa del índice v1 está acreditada como inexistente en ambas fases. Sin verificador, lectura fallida, datos parciales o aparición concurrente, detener el lote. Nunca retirar un índice para cumplir esta condición. Con cobertura instalada exigir generación, revisión válida, cero referencias sin resolver, correspondencia de ambas huellas y revalidación bajo la misma exclusión.

## Barreras para habilitar o revertir

1. Identificar por base el cliente, emisor, autoridad de aplicación, proyector e índices. Verificar la autorización vigente y la exclusión hasta la escritura efectiva. Sin proveedor compatible o sin prueba del lote completo bajo su autoridad, mantener el registro deshabilitado.
2. Antes de cambiar generación, cerrar ingresos nuevos en la autoridad, excluir emisores y clientes anteriores y acreditar una frontera completa de solicitudes. Mantener consulta y proyección. Para drenar con strict, mantener ready activo y retirada o vencida la capacidad de recepción. No renovar para resolver un pendiente.
3. Conciliar por ID y huella cada solicitud, aprobación potencialmente utilizable, aplicación en vuelo, acuse perdido y proyección. No reenviar la recepción ni recrear identificadores. Si se revocó la sesión, falta la base del diario o las versiones discrepan, preservar el intento y exigir correlación autorizada.
4. Comparar cada original con su registro, resumen, generación y revisión de cobertura, incluso con cola vacía. Una huella discordante, un cierre de Exterior no reconciliado o un veto de autoridad bloquean la salida. Reentregar eventos idénticos no resuelve ese veto.
5. Exigir ausencia comprobada de aprobaciones aplicables y operaciones en vuelo, conciliación completa y compatibilidad de lectura del destino antes de retirar ready o revertir. No mover stockFlow ni reabrir por expiración local, cambio de caché o restauración de archivos.

La [matriz limitada](matriz-candidata-limitada.md) y el [drenaje](drenaje-recepcion-oc.md) revisados en preparación son coherentes con este bloqueo. La [referencia de exclusión](oc-exclusion-rollback-22f.md) distingue la autorización del emisor de la autoridad necesaria al aplicar. La salida sigue pendiente de validación integral autorizada.
