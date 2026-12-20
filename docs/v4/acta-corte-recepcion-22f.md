# Acta de corte y recuperación de recepción comercial 22f

## Alcance y decisión

Contraste estático de la composición 22f, sus dependencias de referencia return17 y el cliente V4 8f840c3f anterior al cambio de diario. El montaje histórico de Arquitectura 31B0BD6A es una propuesta separada. Esta acta documenta condiciones de compatibilidad. No acredita configuración desplegada, migración ejecutada ni aceptación comercial.

**Mantener el corte pendiente** mientras exista una aprobación aplicable, un intento sin conciliar, una proyección pendiente o un escritor que pueda cambiar el marcador fuera de la exclusión acordada. La falta de un rol compatible no autoriza a descartar un intento.

## Dónde se decide cada paso

- En 22f, `cotizador/index.js:42,140` entrega el almacén y la guarda al emisor. `cotizador/purchase-commercial-issuer.js:61–85,88–110` distingue la aprobación existente, la resolución y la solicitud nueva. Comprueba autoridad, lee el protocolo y compara las lecturas privadas antes de confirmar la aprobación. En la referencia, `cotizador/labor-guard.js:95–100,125,250` y `cotizador/labor-rtdb-store.js:13–20` distinguen lectura interna y lectura bajo identidad de usuario.
- El emisor examinado **no comprueba** `sisventas/config/stockFlow`. Una mejora posible sería leer ese punto internamente para cada recepción histórica nueva y cotejarlo de nuevo antes de aprobar. Sólo una lectura satisfactoria con valor nulo acredita ausencia. Error o marcador presente, incluso con `ready=false`, impiden autorizar la vía histórica. No se debe exigir al operador acceso adicional a OT ni trasladar el contenido del marcador al cliente. Esta mejora no protege por sí sola el intervalo posterior.
- El cliente, en `js/core/purchase-approved-writes.js:43–62`, aplica el lote mediante una actualización multirruta **después** de la aprobación. Una denegación o pérdida de respuesta no acredita rechazo definitivo. Se conserva el ID para verificar.
- La lectura puntual de la orden y el protocolo en V3 f6d65558, `js/core/purchase-commercial.js:17,37–40`, no exige leer el marcador. La lectura directa adicional del montaje propuesto sí requiere el módulo `ordentrabajo` en ambos cortes locales. No se puede inferir esa autorización de `ordenes.registrarRecepcion`.

## Evidencia de las reglas locales

| Referencia | SHA-256 |
| --- | --- |
| Original | `a5af4d9ceb8508af9a6869671c7538df428fc08e5975903c81724ea81d2f8d87` |
| Integral de laboratorio | `14968e98c394536c710d19e405d07a6fbcbc55003ef6567aaa1cca52e3aa095c` |
| Nodo stockFlow en ambos, JSON.stringify del nodo | `da60f7b5f6271439649e3928d9aebb1e70e062dc3ec821417c5966c3d7b0969d` |
| Expresión de validación de precondiciones en ambos, texto UTF-8 | `a394b9e025bf78181a60b614315c562f0dc1ae7493680ca8d6f2241d6b182a89` |

En la rama del operador de `sv_purchase_receipts/$a/.write` se comprueban, entre otros requisitos, ausencia o vencimiento de `sv_labor_guard`, protocolo disponible con esquema 1 y aprobación 2, identidad, rol, revisión, versión de acceso y aprobación vigente. La expiración máxima es de 60 000 ms desde la creación. El plazo se evalúa contra la hora del servidor. El vencimiento de una aprobación impide aplicarla después, pero no demuestra si se aplicó antes.

En `sv_purchase_receipts/$a/proofs/preconditions/$b/.validate` se cotejaron las 125 expresiones de coincidencia. Ninguna admite la ruta del marcador ni sus hijos schema, ready o cutId. Una admite stockFlowRevision del SKU, que no representa la generación global. La escritura ordinaria del marcador está deshabilitada. Un bloqueo laboral liberado o vencido no invalida por sí mismo aprobaciones todavía vigentes.

## Secuencia necesaria sin cambiar reglas

1. Identificar la base, versión de reglas, protocolo, marcador, emisores y aplicadores activos. Coordinar una ventana que impida nuevas solicitudes y aprobaciones en todos los escritores, conservando la verificación de las existentes. Si no puede garantizarse, detener el corte.
2. Con el protocolo aún disponible, conciliar los intentos del origen. Contrastar solicitudes, aprobaciones, comprobantes, proyección, `sv_purchase_pending` y `sv_purchase_commercial_active`. El diario de una pestaña no demuestra ausencia de trabajo en otras. No cerrar con una operación incierta. Aunque el emisor distingue resolve en la línea 70, el cliente anterior exige `ready=true` también para verificar un intento real en `js/core/purchase-commercial.js:51–60`.
3. Antes de modificar el marcador, acreditar el cierre efectivo del protocolo para aplicaciones históricas y la ausencia de emisores en vuelo. Comprobar de nuevo recibos y pendientes tras el cierre. Verificar que ninguna aprobación previa siga aplicable por su expiresAt y la hora de autoridad. Una espera fija no acredita este punto. Si surge una divergencia, detener la transición y conciliar en el origen bajo control autorizado.
4. Mantener la exclusión durante el cambio, verificar inventario y espejo, índices activos, vínculos, recibos y proyecciones. No reabrir el escritor histórico con marcador activo. Si no hay una vía compatible acreditada, mantener el bloqueo. Una reversión exige el mismo aislamiento, conciliación de operaciones posteriores y cotejo del estado de origen antes de reabrir. Cambiar sólo el marcador no revierte datos.

## Recuperación si cambia la autoridad

El descriptor anterior de `js/core/purchase-approved-writes.js:22,34` conserva el ID y la intención. La solicitud contiene el rol de origen, que el descriptor nuevo de esa versión no incluye. En `js/core/purchase-commercial.js:68–78,99–125` y `js/core/purchase-action-policy.v1.js:16–20` se revisan sesión, descriptor y acción original. Que la acción esté habilitada hoy no demuestra coincidencia de rol.

La autoridad de referencia `cotizador/purchase-commercial-authority.js:6–16` exige mismo UID y rol de la solicitud original, operación de origen válida, perfil activo, permiso actual para la acción, revisión vigente y acceso sin restablecimiento obligatorio. La revisión de la solicitud de verificación debe concordar con la actual. No se deduce que deba ser idéntica a la revisión histórica.

| Situación | Resultado exigido |
| --- | --- |
| Cambia base, actor o sesión durante la consulta | Descartar respuesta tardía y retirar detalles. Preservar el pendiente en origen. |
| Mismo UID, otro rol aunque permita recibir | Mantener bloqueo. No sustituir el rol original, verificar como otro actor ni reenviar el lote. |
| Mismo rol con permiso revocado, perfil inactivo o acceso vencido | No ofrecer confirmación ni liberar el intento. Revalidar autoridad antes de cualquier consulta posterior. |
| Diario anterior sin rol acreditado | No atribuirle el actual. Exigir evidencia autorizada de la solicitud original. Si falta o es contradictoria, conservar el pendiente y escalar para conciliación. |
| No existe una sesión compatible disponible | Bloquear el corte. La revisión por un responsable autorizado debe seguir el procedimiento existente y no equivale a resolver en nombre del operador. Esta acta no presupone una vía alternativa de recuperación. |
| Autoridad compatible acreditada | Reanudar únicamente la verificación de la operación original. Conservar el ID de resolución si ya existe. |

En `js/core/purchase-approved-writes.js:65–86`, resolve puede escribir una solicitud técnica de verificación. No repite la recepción. Exigir coincidencia de actor, ID de resolución, objetivo y resultado con el comprobante original. Para confirmación positiva comprobar además que desapareció el pendiente de proyección. Para negativa exigir rechazo explícito concordante. Una lectura fallida, una respuesta vacía, el vencimiento o el silencio no equivalen a esos resultados. Si el descriptor cambió durante la consulta, no borrar el nuevo.

## Recontrol del diario en 4b160da5

El cliente exige el rol original y verifica la solicitud inicial con un GET puntual adicional. Si cambia la identidad, se pierde el acceso o la solicitud original no se puede acreditar, conserva el intento. Reutilizar una resolución requiere comprobar también su autoridad vigente. El cliente compara el contenido almacenado tras la normalización de RTDB y conserva el diario local exacto.

La prueba `test/purchase-pending-origin.test.cjs` cubre 31 casos de recepción, incluidos cambio de rol, pérdida del acuse y reapertura con descriptor anterior. La prueba `test/purchase-pending-rtdb-contract.test.cjs` coteja las 18 formas de solicitud, con dos consultas puntuales y sin reenviar la operación comercial. Este segundo ensayo termina al emitir la solicitud de verificación. Ninguno acredita por sí solo la configuración de acceso desplegada, la entrega de eventos ni la exclusión entre escritores.
