# Borrado OT: lecturas independientes en paralelo · 30/11/2026

Cambio local aislado sobre eb55138543c421826b97ea842736ed303ef02e70. No se eliminó, reasignó ni modificó ninguna OT, venta, stock ni otro dato real. No se consultó producción ni se desplegó esta fuente.

## Alcance exacto

`ot-delete-command.js` mantiene las seis fuentes completas de la política y sus dos pasadas. Sus lecturas independientes se ejecutan con el pool existente de `payment-snapshot`, máximo seis y espera de los trabajadores activos antes de propagar un error.

`ot-delete-operational-contract.js` mantiene el plan genuino, los mismos proyectores y todas sus verificaciones. Sólo se agrupan: la lectura inicial de las seis fuentes, la comparación de snapshots observados y la relectura final de originales/fuentes. Los callbacks `beforeCommit` siguen en orden; las tres etapas permanecen separadas. No se superpone la comprobación final con la construcción del plan.

No cambian dominios, significado de `null`, hashes, PATCH, pruebas privadas de autoridad, permisos, capturas de identidad, lease, recibo/replay, firmas, pins, Rules ni rama Accounts-v2. No se sustituye una colección por un índice parcial ni se introduce caché entre fases o peticiones. Cada lectura sigue siendo fresca en su fase. Esto no convierte las lecturas en un snapshot atómico nuevo; conserva el protocolo coordinado vigente.

## Evidencia focal

Siete archivos completos: 100 casos aprobados, cero fallos, cero omitidos. Incluyen comando/Guard coordinado real, adapter, política, aliases de referencias, helper Graph y verifier schema2 genuino con firmas ficticias efímeras. No se generó ni utilizó una firma productiva.

La prueba comparativa carga la fuente anterior revirtiendo exclusivamente los bloques declarados. El comando genera el mismo PATCH de negocio; el verifier genera exactamente los mismos claims para la misma fixture. Las rutas y cantidades de lecturas son iguales. También se verifican: fallo de una raíz drena las otras activas y no hace commit, vínculo tardío veta la eliminación, fuente cambiada durante la relectura veta el verifier. Las regresiones existentes mantienen rechazo por permisos, actividad física, CAS, aliases y Graph alterado; replay/ACK conservan un efecto.

En una corrida conjunta con 12 ms ficticios por cada lectura de raíz: comando 228→47 ms; verifier 205→32 ms. Cada medición conservó 12 lecturas de raíz, con concurrencia máxima 1→6. Son mediciones de fixture local, no latencia productiva. No ahorran bytes ni consultas RTDB; el caso con colecciones grandes todavía transfiere las mismas fuentes completas.

Sintaxis de los cuatro JS modificados/nuevos y `git diff --check` aprobados. No se corrió una suite global ni navegador para un cambio exclusivamente servidor.

## Procedencia y condición de publicación

Los dos módulos forman parte del circuito operativo con atestación firmada. El cambio de scheduling no se presenta como una nueva certificación bajo la firma vieja. El operador integrador debe contrastar primero los bytes nativos reales y la procedencia del artefacto desplegado, revisar el impacto de `sourceSha256`/`artifactSha256` y del cohorte firmado, y actualizar la evidencia correspondiente por su circuito autorizado antes de afirmar que el nuevo artefacto está acreditado. Esta entrega no firma, modifica pins ni afirma estado remoto.

`test/helpers/reviewed-ot-delete-read-waves.json` enumera cada reemplazo exacto. La prueba golden invierte sólo esos bloques y después la extensión Accounts-v2 preexistente: recupera todos los hashes nativos históricos, sin cambiarlos. Cualquier edición adicional queda fuera de la reversa y falla el control. El montaje debe copiar únicamente los dos módulos revisados y conservar el resto del artefacto nativo; `payment-snapshot.js` ya es una dependencia vigente y no se modifica.

## OT-208 y OT-209

Este cambio acelera la comprobación; no elige una OT principal ni repara la venta. El plan vigente de eliminación de la OT-209 desvincularía su puntero en la venta. Antes de una eliminación real hay que resolver explícitamente la conservación de OT-208 con la venta, validar el plan conjunto y solicitar la confirmación final del registro concreto. No se probó una eliminación real para esta entrega.
