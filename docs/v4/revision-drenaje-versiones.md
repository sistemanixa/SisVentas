# Revisión previa del drenaje V3 y V4

Propuesta offline sin montaje. Fuentes V3 f6d65558 y V4 5c4219c0, documentación bf5026c0. Complementa [drenaje de recepción](drenaje-recepcion-oc.md). No modifica sesiones, permisos, marcadores, almacenamiento, diarios, cachés ni service workers.

## Qué se inspecciona

Se cotejaron los prefijos en la aplicación activa, js/core y js/modules. La presencia en fuente incluye adaptadores condicionales y no demuestra que estén habilitados. Una referencia puede corresponder a otra base o actor. Se detiene la revisión sin atribuirla, mostrarla, leer su valor ni intentar migrarla.

| Familias | Fuente de la clave | Versión |
|---|---|---|
| labor | js/core/labor-write-recovery.js | ambas, incluye pagos y anulaciones |
| stockCreate | js/core/operational-writes.js | ambas |
| delivery | js/core/manual-delivery-writer.v1.js | ambas |
| purchase, exterior | js/core/purchase-commercial.js y purchase-exterior-direct.js | ambas, incluyendo v2 con base en V4 |
| cash, clientDelete | js/app.v4.0.0.js | V4 |
| transition, count | js/modules/commercial-document-controls.js e inventory-count.js | V4 |
| claim, receipt, ot | js/core/claim-document-adapter.v1.js, purchase-order-receipt-adapter.v1.js y stock-clean-ot-adapter.v1.js | V4 |
| sale | js/core/sale-writer.v1.js | V4 |
| agenda, adminDelete, equipment, annul | js/core/v4/agenda-bootstrap.js, admin-delete-controller.js, equipment-create-session.js y receipt-annul-session.js | V4 |

## Condiciones de uso

1. Mantener la consulta por la versión y cuenta originales. En particular, no desactivar ready antes de drenar las consultas V3. La clave comercial histórica sin base no acredita por sí sola a qué base pertenece. Un ACK perdido requiere comprobante y verificación del ciclo por su escritor. Conservar el diario incluso si sólo falta conciliar la vista. No reintentar escrituras para resolver un estado desconocido.
2. Obtener por vía independiente el inventario de dispositivos, pestañas, versiones en caché y escritores en segundo plano. Impedir ingresos antiguos y mantener el acceso a recuperación. Incluir las operaciones en RAM y las colas sin conexión. Una pestaña no puede inspeccionar el sessionStorage ajeno. Si falta una sesión, su evidencia de cierre o una versión, bloquear. No cerrar pestañas, limpiar cachés ni forzar recargas para fabricar un resultado vacío.
3. En el ensayo, review de scripts/lib/v4-drain-review.cjs recibe expected fijado por coordinación, un Map clients con adaptadores ficticios y la función authority. Ver test/v4-drain-review.test.cjs. La lista ordenada de clientes debe ser completa. Cada cliente acredita observable y memoryPending y aporta length y key(i) de ambos almacenes. El conteo usa localStorage. Sólo se comparan nombres dentro del proceso. Una clave incluso dañada bloquea. Los borradores corrientes requieren conservación separada.
4. Antes y después del inventario exigir mismo origen, corte, generación, revisión, exclusión y lista de clientes. Exigir hora de autoridad dentro de la misma vigencia, respaldo restaurable, retiro de versiones antiguas, recuperación disponible, eventos cubiertos, decisiones resueltas, originales e índices coherentes y permisos revalidados. Exigir cero solicitudes pendientes, actividad, estados desconocidos, envíos en vuelo, aprobaciones sin aplicar y proyecciones pendientes. Incluir en la evidencia del responsable los resultados por operación y la frontera de emisión. La colección global no se consulta desde el cliente.
5. Cualquier divergencia obliga a mantener la barrera y revisar el intento en origen. El resultado review-only requiere verificar nuevamente la exclusión en el punto de aplicación y mantenerla hasta concluir. Si se pierde, detener y conciliar contra el respaldo antes de considerar reversión. Tras cambios de stock, no volver a admitir un escritor antiguo sin probar su compatibilidad con el estado resultante.

## Límites

El ensayo verifica la forma y coherencia de declaraciones de confianza. No aporta por sí mismo el inventario completo, un reloj confiable, la autoridad, la exclusión transaccional, la autenticación de un informante ni una autorización de cambio. Una referencia que aparezca y desaparezca entre muestras requiere cobertura continua del emisor. No inferir ausencia de actividad de un almacenamiento vacío, un error, un temporizador ni un único navegador. Cualquier escritor nuevo o diario con otro formato requiere cotejo previo de fuentes. Ejecutar sólo con datos ficticios mediante node --test test/v4-drain-review.test.cjs.

## Frontera por operación de Compras

Este control corresponde al cierre posterior a la recuperación original y al retiro de ready. Exige acreditar ingressClosed y expiryEnforced desde la autoridad y cotejar purchaseIds, inventario independiente de IDs de la generación, con purchases en los dos cortes. Una lista vacía sólo corresponde a una frontera conocida sin solicitudes. El orden de las filas debe ser estable. El responsable debe garantizar que las filas incluyen todos los emisores, incluso resoluciones tardías, y verificar la identidad, la autorización y los efectos originales antes de declarar verified. Usar sólo alias ficticios estables, nunca introducir registros ni credenciales reales.

Los metadatos de prueba se construyen en operations y negative del test. La clasificación original distingue aprobación rechazada sin compromiso, aprobación todavía aplicable, compromiso con proyección y negativa respaldada por una resolución del mismo actor. Una resolución requiere vínculo al ID original y el mismo resultado. Para este ensayo se exige expiración de todas las decisiones, incluidas las terminales por precaución. Las decisiones no reconocidas se remiten a revisión. Se comprueba la fecha de autoridad contra cada expiresAt registrado, sin esperas ni vencimientos inventados. Un veto por vigencia no sustituye el control del transporte.

Fuentes en cotizador/purchase-commercial-issuer.js, ramas resolve y rechazo de planificación, js/core/purchase-approved-wire.v1.js para el recibo y cotizador/purchase-commercial-projections.js para la proyección. projection es una constancia de verificación del ensayo, no un documento nuevo en la base. Este cotejo no reemplaza verifyRejection del cliente ni requiere leer active con las credenciales del operador. No contempla otras familias de escritores en el inventario por ID. Para ellas se mantiene la necesidad de comprobaciones independientes previas a cualquier cambio.
