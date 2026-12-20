# Baja coordinada de grupo y sede

## Estado y alcance

Guía para el ensayo local V4 sobre `2394e214` con los deltas F4 de ancla y puente. La activación real permanece bloqueada. No hay autorización para conectar una base real, cambiar reglas o restaurar sobre registros activos. Desactivar una ficha conserva su identidad y sus datos. Dos sedes inactivas siguen siendo dos sedes existentes.

## Elegir un solo escritor

| Puerto | Cobertura comprobable | Límite |
| --- | --- | --- |
| Local por directorio | `cotizador/client-delete-provider-v4.js` expone el transporte de Clientes. La variante coordinada `cotizador/client-delete-coordinator-v4.js` usa SQLite, revisión, comprobante y preimagen en un depósito separado. | Son implementaciones alternativas. El transporte simple no acredita la recuperación del depósito del coordinador. No intercambiar sus bases ni comprobantes. |
| Puntual F4 | `test/helpers/f4-site-port.cjs` opera una sede por clave. `f4-controller-port.cjs` opera el grupo inicial mediante `open` o el grupo con ancla mediante `openAfterPrimary`. | Contrato cerrado a demoSites. El puente `f4-ui-bridge.cjs` sólo enlaza principal y luego grupo. La prueba de sede secundaria corresponde al puerto de sede. |

Ambos tipos ofrecen al controlador `databaseId`, `uid`, `current` y `send`. El anfitrión aporta `storage`. Para que la aplicación ofrezca la baja, `SVClientGroupPort` requiere además la misma referencia `db` que `fbDB` y una función `reload`. Ver `svControlesCliente` y `revisarBorradoClienteV4` en `js/app.v4.0.0.js`. El puente usa una base ficticia y una vista en memoria. La comprobación de disponibilidad no recibe el alcance y puede mostrar un botón incompatible. El escritor debe rechazarlo. No usar el sustituto de vista previa de QA como escritor.

## Identificar propietarios y alcance

- La ruta actual `sisventas/credencialesPorCliente/<clave de ficha>` se vincula a la clave exacta.
- La ruta legacy `sisventas/credenciales/<alias>` exige el alias que calcula `manifestSeed` a partir de id, código o clave en ese orden. Exigir un único propietario entre todos los candidatos. Un nombre, una dirección o un contacto compartido no prueban propiedad.
- Los datos ficticios del proveedor por directorio contienen marcadores `v4-fictional` con propietario. F4 usa manifiestos exclusivos con cantidad y revisión. En `test/helpers/f8-clients-chain.cjs` hay una credencial actual de demoMain y dos legacy de demoSecond bajo 102. Son tres credenciales en dos entradas. Ningún manifiesto permite recuperar un secreto real.
- Ante propietario ambiguo, dependencia sin clasificar, cobertura incompleta, referencia rota o revisión distinta, detener la confirmación. Conservar documentos, contactos y credenciales ajenos. No convertir un rechazo en una cascada ni incluir ventas en la solicitud.

## Transición y exclusión

1. Suspender nuevas bajas en el anfitrión que sale. Conservar su archivo, ruta canónica, identidad de base, depósito, usuario y diario. Resolver cualquier operación en curso con el mismo proveedor antes de cerrar sus conexiones. No resembrar.
2. El controlador `js/core/v4/admin-delete-controller.js` usa la clave `sv.admin.delete.v4:` concatenada con `JSON.stringify([databaseId,uid])`. El valor contiene sólo `id` y `reviewHash`. El coordinador guarda el identificador de base en metadatos. El puerto puntual deriva uno para grupo y otro por sede a partir de la ruta canónica. Un diario vacío en el puerto nuevo no descarta pendientes en el anterior.
3. Mantener un único anfitrión y almacenamiento común durante el ensayo. Verificar los diarios del grupo y de las tres fichas para el mismo usuario. El puente bloquea una fase mientras otra tiene entrada. Ante varias entradas o un diario ilegible, inmovilizar nuevas bajas y conciliar cada ID en su origen. No copiar, fusionar ni borrar entradas a mano. No sustituir la sesión para resolverlas.
4. El veto del puente es una lectura local. No proporciona exclusión entre pestañas, procesos o dispositivos. Antes de una transición real exigir exclusión coordinada de todos los escritores del mismo alcance, incluida la superposición grupo/sede, con revisión vigente al confirmar. Si no puede demostrarse, mantener deshabilitada la baja.
5. Verificar administrador, permiso clientes.eliminar, sesión sin suplantación, versión de acceso y revisión. Capturar la selección exacta y comprobar el grupo, fichas, sedes, índice inverso y directorio. Solicitar vista previa con `reverseSales: []`. Comparar nombres de sedes y cantidades con la preimagen. Confirmar sólo el ticket emitido para esa revisión. Cancelar una preparación requiere decisión expresa.

## Decisión y consulta

La preimagen es el estado anterior a la operación. En el coordinador se captura antes de consolidar y se vincula su prueba al recibo. La existencia de un archivo por sí sola no acredita un commit. En F4 puntual se conservan los valores previos del alcance y la prueba de revisión. Para sede se guardan en `_local_f4/site/archives/<id>`. Contrastar el recibo `sv_labor_receipts/<id>` con el actor, el hash de revisión y la prueba del respaldo. Conservar el corte de origen separado del corte resultante.

- **Principal**. Retirar su domicilio y la credencial exclusiva prevista. Conservar la ficha titular y su vínculo en `sisventas/clientes_unificados_indice` con `sinDomicilio` verdadero, sin sedeKey, dir ni direccion. Recargar. Si no puede comprobarse el ancla, detenerse.
- **Secundaria**. Verificar el retiro de esa ficha y su índice, la membresía restante y las credenciales exclusivas previstas. Mantener el titular. El relevo ensayado hacia grupo parte únicamente de la principal.
- **Grupo tras principal**. Renovar con `Chain.renew` y el recibo verificado. Conservar la revisión renovada. En la muestra quedan tres fichas, dos domicilios y dos credenciales. Exigir una segunda vista previa y confirmación independiente. No reutilizar el ticket de sede.
- **Respuesta perdida**. Consultar el ID pendiente con `resolve` y `pendingOnly`. No reenviar confirmación. Si desapareció la ficha, el puente ofrece `consult` con autorización expresa. Ante estado desconocido o fallo de lectura conservar el diario. Si está preparado, resolver o cancelar expresamente. Si está vencido o cancelado, exigir otra revisión antes de iniciar una nueva baja. Sólo informar éxito con comprobante confirmado. Si falla la recarga, refrescar la lista sin repetir la baja.

## Reversión y recuperación

Para revertir el cambio de proveedor, suspender nuevas solicitudes, consultar pendientes y retirar el enlace sólo después de conciliarlos. Conservar las pruebas. No volver al escritor previo si su revisión quedó atrás o si otro escritor sigue activo. Desconectar el puerto no deshace una baja confirmada.

| Situación | Recuperación separada |
| --- | --- |
| Coordinador SQLite | `cotizador/client-restore-trial-v4.js` ofrece `openTrial`, `prepare` y `recover`. Revalidar sesión, cabeza, recibo y vínculos antes de entregar los registros. Un depósito en el mismo dispositivo no garantiza recuperación ante pérdida del dispositivo. |
| Grupo inicial puntual | `test/helpers/f4-point-restore.cjs` reconstruye el alcance original del grupo en una copia de consulta. Cerrar la copia al terminar. |
| Principal retirada, grupo pendiente | `f4-site-restore.cjs` comprueba el recibo y los valores vigentes. Si ya rotó el plan, exige la cadena correspondiente y el hash del plan previo de 20 rutas. Compara el resultado íntegro con la preimagen. Cerrar la copia en memoria. |
| Ambas bajas confirmadas | `f4-site-chain.cjs` permite `Chain.recover` con recibo de principal y revisión renovada. Comparar por separado el corte anterior a la sede y el anterior al grupo. En la muestra deben contener tres y dos sedes respectivamente. |

Ante pérdida de autoridad, respaldo, revisión o evidencia de propiedad, no entregar la copia. El controlador puede consultar la prueba mediante `backup`. No existe una acción de restauración en esta interfaz. Las copias separadas no acreditan reinserción en vivo, regeneración de credenciales ni recuperación tras pérdida conjunta de la base y sus respaldos.

## Evidencia y pendientes

Ver `test/v4-client-delete-coordinator.test.cjs`, `test/f4-site-port.integration.cjs`, `test/f4-anchor-controller.integration.cjs` y `test/f4-ui-bridge.integration.cjs`. El armado aislado figura en `test/helpers/f4-ui-bridge.md`. Las dos pruebas focalizadas del puente y pérdida de evidencia se ejecutaron en Node con SQLite y funciones extraídas. Quedan pendientes la exclusión entre anfitriones, el almacenamiento duradero del navegador, la consulta sin ficha en la interfaz real, la validación por rol y la recuperación operativa independiente del dispositivo. Mantener la activación bloqueada.
