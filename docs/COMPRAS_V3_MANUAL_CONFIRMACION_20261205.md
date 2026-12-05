# Órdenes manuales, decisiones y confirmación: candidata

Auditoría de manifiestos reales de `purchase-manual-order-plan`, `purchase-material-decisions-plan`, `purchase-confirmation-plan` y sus generadores local/exterior. No modifica esos modelos, Guard, Store, Wire, roles o registros reales. Root conserva el slot de pruebas completas.

## Hojas y consulta añadidas

- Orden manual: `creadoPorUid` string igual al UID autenticado, `descripcion` string hasta160 y `actualizadoPor` string hasta200. No se agregan al resumen porque Operational no los proyecta. La edición conserva el creador y timestamp originales.
- Decisiones de lista: `actualizadoEn` entero positivo y `actualizadoPor` UID autenticado, sólo original, sin campos ficticios en resumen.
- Reserva desde stock general: `asignaciones/$sale/origen` literal `stock_general`, sin permitir otras propiedades de la asignación.
- Confirmación: `compraConfirmacion/estado` literal `completa`, `fecha` entero positivo y snapshot de órdenes con **19 encabezados y14 campos de ítem enumerados** del resultado Generate/Local. Incluye el fbKey técnico del DTO; no recibe un wildcard de árbol. Cada valor sigue siendo escalar y debe coincidir con su target/proof/record de la aprobación. Los arrays vacíos de recepciones/órdenes no se inventan en RTDB.
- Índice `sisventas/ordenes.numero`, preservando listaMaterialesId y los anteriores, para la consulta acotada de unicidad del número OC añadida por Root. No concede una lectura nueva; el servidor conserva la revalidación de consulta y CAS de cobertura Graph.

## Validadores de contenedor

El guard anterior de list-edit congelaba el objeto `compraConfirmacion` y los `items` aun con hojas nuevas aprobadas. El simulador también exigía mantener el exteriorAppliedAt anterior, bloqueando aplicar costos por el carril nuevo. Se agrega una excepción **sólo `.validate`**, nunca un `.write` de contenedor, para esas tres propiedades.

La excepción exige recibo nuevo no existente antes, aprobación schema2, actor/op coincidentes, recordproof y _svReadOperation de la misma operación, más presencia del espejo estructurado; confirmación además exige estado completa. No concede escritura a ningún hijo: los únicos cambios que pueden entrar siguen siendo las hojas de allowlist con valores aprobados. Los grants legacy de ancestros permanecen bloqueados por marcador OLD+NEW. No se usa una igualdad arbitraria de objetos para autorizar el árbol ni se recalcula dinero en Rules.

## Evidencia y límites

`test/purchase-v3-manual-confirm-fields.test.cjs`: **7/7 NodePASS**, cero skip. Cubre alta/edición manual con creador histórico, confirmación local y exterior, compra íntegra desde stock sin órdenes vacías persistidas, reserva ajena intacta, decisiones guardadas y negativos de rutas arbitrarias/public price/qty. El primer intento del test confundía la descripción del ítem del resumen con la cabecera no proyectada; se corrigió el matcher a la cabecera exacta, manteniendo su aserción.

Reglas privadas para Root: `tmp/compras-v3-reglas-integradas-20261205/final-rules-manual-confirm.private.json`,**10288774bytes**, SHA256`20a98205c2c227270875767f3f5f58941e994fb35f8d9b069b89542f305691ef`. Manifest al lado;212 lecturas anteriores byteidénticas, sin `.write` en compraConfirmacion o items. Compilación/SDK de esta ampliación todavía pendientes de Root; no convertir la evidencia de campos Node en permiso nativo probado.

Quedan **196986bytes hasta10MiB**. No se añadieron kinds/grants Split o Recovery. Antes de materializar simuladores completos hace falta un esquema finito compartido y recuperar presupuesto; detenerse si excede el límite. La propuesta de omitir ramas comerciales V2 inalcanzables en V3 es un cambio separado aún no implementado, con positivos y adversarias propios antes de componerlo.
# Corrección posterior de confirmación

La captura ficticia de Root reprodujo el rechazo en `.validate` de `listas_materiales/$record/ordenesIds`: el wrapper anterior congelaba su valor ante cualquier intent propio. Control causal: reglas completas DENY; desactivar solamente esa validación PASS, con payload idéntico y TTL de 60 segundos renovado por caso. Se agrega `ordenesIds` a la excepción existente de validación ligada a aprobación schema2, recibo nuevo, actor, prueba de registro y espejo presente. No se agrega escritura en el contenedor; cada hoja sigue exigiendo target aprobado y prueba individual.

Nativa posterior con TODAS las validaciones activas: confirmación completa PASS; identificador de orden no aprobado DENY; campo hermano no aprobado DENY. Java cerrado. Dieciséis focales Node PASS, sintaxis y diff correctos. Artefacto privado `final-rules-confirm-orders-ids.private.json`: SHA256 `84a351d973169f713b9a3c5929596fb29c5c4ca2c6a2b31e9591edbc6af4adb0`, 10290646 bytes (195114 de margen). La comparación con el artefacto anterior cambia sólo esa validación. No activado.

Los dos primeros ensayos diagnósticos usaron por error TTL de una hora, incompatible con el máximo de 60 segundos; sus conclusiones de escritura quedan descartadas y sus logs conservados. La bisección correcta identificó el contenedor; su último control tardío se repitió con reloj renovado antes de atribuir la causa. La confirmación exterior y la integración completa de UI siguen a cargo de Root; esta evidencia acredita el payload local capturado, no todo Compras.

