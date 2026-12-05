# Espera puntual de aprobación y recibo propios

Fallo informado por el coordinador: la solicitud SDK se creaba, pero el listener de aprobación arrancaba antes de que el worker emitiera el resultado. La regla exigía `data.actorUid` aun cuando no había data, cancelando la escucha. Un get posterior a la emisión no reproducía el problema.

Se cambian únicamente tres `.read` en `$op`. No se modifican `.write`, `.validate`, roles o lecturas de ancestros:

- Aprobación/recibo existentes: conservan lectura por identidad fresca y `data.actorUid===auth.uid`.
- Aprobación/recibo inexistentes: requieren identidad fresca y solicitud inmutable existente de schema1, operationId igual a `$op` y actorUid propio.
- Solicitud prospectiva inexistente: permite leer null con identidad fresca y un ID válido. Si existe, exige actor propio. Esto permite resolver el mismo intento antes de crear o recuperar la solicitud; nunca enumera la colección ni lee solicitudes ajenas.

La lectura no depende de tener índices listos o lease libre: es necesaria durante aprobación/proyección y ACK incierto. Permanece sujeta a perfil activo, rol admin del carril actual, módulos/permisos vigentes y controles de reset/versión de acceso. No se altera la lectura de pending basada en su intención durable.

Composición privada: `tmp/compras-v3-reglas-integradas-20261205/final-rules-own-result-read.private.json`,9642643bytes, SHA256`a74cde7be4960bd247a1197a4902b98288134b6d113e084ecf51d3d62ccfc2ea`. El manifest al lado verifica que el diff respecto de1586 consiste exactamente en `sv_purchase_approvals/$op/.read`, `sv_purchase_receipts/$op/.read` y `sv_purchase_requests/$op/.read`. No se activa ni publica.

`test/purchase-v3-own-result-read.native.cjs`: **15/15PASS,0FAIL,0skip**,15438.0877ms, usando SDK real y Rules completas con el overlay actual de servicios en emulador. Se crea la solicitud por SDK, se inicia onValue antes de la aprobación, se observa null y luego una emisión de metadata desde la fixture privilegiada, sin cancelación. También receipt ausente con lease/pending, getters de IDs prospectivos, resultados sin origen denegados, UID ajeno, roles administrativo/técnico, inactividad, reset, versión de acceso y permisos revocados, namespace roots denegados y solicitud malformada. Cada caso usa una app nueva para no confundir caché de get con autorización nueva.

La emisión de metadata usa exclusivamente el owner del emulador ficticio; esta prueba verifica lectura/escucha, no un nuevo emisor comercial o un movimiento de stock. No reemplaza la prueba Root de UI/worker completo. Log privado `tmp/compras-v3-own-result-read-native.private.log`. Java cerrado y sesión41024 colectada con exit0, sin Chrome propio, datos reales ni ventanas8765/8766 modificadas.
