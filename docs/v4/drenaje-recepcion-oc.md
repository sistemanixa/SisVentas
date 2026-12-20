# Drenaje de recepciones antes de cambiar stockFlow

Estado de decisión — **corte bloqueado hasta acreditar exclusión externa**. Documento de operación para Compras. No habilita configuración ni sustituye la autorización del responsable del corte. Se refiere a recepción comercial histórica, no a la anulación ni a otros escritores de inventario. Todos los escritores que puedan cruzar el corte deben quedar bajo exclusión.

## Qué garantiza cada versión

| Componente | Comportamiento comprobado | Límite |
|---|---|---|
| 22f limitado 72F6C2E5 | Conserva solicitudes y consultas V3. Puede aprobar con capacidad vencida o marcador de stock ya presente. | No utilizar como emisor durante el drenaje. Si no se puede retirar o aislar, detener el corte. |
| 22f + strict 51852088 | Instalación con origen fijo. Comprueba receiptExclusion y ausencia de sisventas/config/stockFlow antes del plan y al revalidar. Con ready activo y capacidad vencida registra rechazo de recepción nueva. | No impide presentar solicitudes, no revoca decisiones anteriores ni excluye una migración posterior a la aprobación. |
| V3 f6d65558 | Conserva el intento por ID. Con ready activo puede consultar una decisión previa aunque la capacidad haya vencido. | Retirar ready primero bloquea la consulta y conserva el diario. No distinguir versiones por el cuerpo compartido de recepción. |
| V4 85d969f2 con variante acumulada de cliente 2161387F | Selección histórica condicionada. Verificar consulta el intento original. La observación del proveedor condicional impide degradar la vía de esa base dentro del módulo cargado. | No constituye bloqueo entre sesiones, pestañas o recargas. El acumulado sustituye los incrementales de cliente y no instala strict. |

Referencias de la variante estricta en cotizador/purchase-commercial-issuer.js, líneas 53–60, 71–86 y 135–142. En js/core/purchase-commercial.js distinguir resolvePending de execute. El ensayo utiliza aprobación de esquema 2 y protocolo de esquema 1. No extrapolar a otro corte sin cotejar los manifiestos del cliente, emisor, transporte y proyector.

## Secuencia y evidencia obligatoria

El responsable debe registrar por base el corte, las generaciones activas, la hora de autoridad, la frontera de ingreso y los resultados por ID. No guardar credenciales ni contenido comercial en la bitácora. Si una comprobación es desconocida, mantener el bloqueo.

1. **Preparar la recuperación.** Antes de interrumpir ingresos, acreditar respaldo recuperable, inventario de emisores y escritores, acceso a los diarios originales y entrega durable de eventos de solicitud y proyección. Conservar las claves de operación y las referencias de la versión anterior. Un diario local no enumera las solicitudes del resto de operadores.
2. **Cerrar el ingreso en la autoridad de escritura.** Impedir nuevas solicitudes de negocio sin impedir resolve, proyección ni consulta autorizada. Establecer una frontera verificable de solicitudes aceptadas antes del cierre. Incluir solicitudes en vuelo, en cola, con reintento diferido y en cola de fallos. Un aviso en pantalla o retirar receiptExclusion no certifica este paso.
3. **Excluir generaciones anteriores.** Detener el despacho a emisores 22f limitados, incluidos reintentos y rutas alternativas. Acreditar que terminaron las invocaciones ya iniciadas. Mantener bloqueado el escritor del marcador y cualquier cambio concurrente de generación. Contabilizar toda aprobación que haya resultado de esta transición.
4. **Drenar con strict y ready activo.** Bajo instalación estricta acreditada mantener retirada o vencida la capacidad de recepción en sv_purchase_protocol/config. Procesar hasta decisión terminal cada solicitud anterior sin aprobación. Conservar el mismo ID. No renovar la capacidad ni trasladar una solicitud pendiente a otra generación. Si el receptor solicita reentrega, no contarla como rechazo terminal.
5. **Conciliar los acumulados** conforme a la tabla siguiente. Verificar que cada ID de la frontera tiene decisión, que los cambios comprometidos terminaron de proyectarse y que no quedan intentos ambiguos. Exigir evidencia de la infraestructura de cola y del registro de decisiones. sv_purchase_pending y sv_purchase_commercial_active vacíos no detectan una solicitud sin aprobación.
6. **Cerrar la aplicación anterior.** Sólo después de conciliar diarios y proyecciones retirar ready bajo control de la autoridad. Exigir que no queden aplicaciones en vuelo y que la hora de autoridad haya alcanzado o superado el mayor expiresAt de todas las aprobaciones expedidas, con rechazo de aplicación caducada acreditado en el transporte vigente. Una aprobación del ensayo dura 60 000 ms desde su emisión. Esperar ese tiempo desde el cierre no cubre una emisión tardía.
7. **Autorizar el cambio por separado.** Volver a comprobar frontera completa, exclusión vigente, ninguna generación anterior operativa y coherencia de originales, espejos e índices. Mantener exclusión durante todo el cambio y su comprobación. No reabrir hasta verificar el contrato de los nuevos lectores y escritores. Esta prueba no autoriza mover el marcador.

## Resultado negativo en el cliente congelado

Desde `1c3f5f1e`, un recibo negativo explícito y propio exige una lectura puntual de `sv_purchase_pending/<id>` antes de liberar el diario en Guardar o Verificar. Sólo la ausencia expresa, con identidad y diario vigentes, permite cerrarlo. La prueba contradictoria se construyó en memoria y no acredita que el flujo habitual genere ese estado. Un rechazo de aprobación previo al lote mantiene su tratamiento previo. No se agrega lectura al reposo ni al resultado positivo.

La lectura no es una barrera atómica ni descarta caché del SDK. El indicador global requiere otra autorización y no se solicita al operador. Si sólo queda activo el identificador propio sin un marcador individual, la ausencia del marcador no garantiza que pueda habilitarse la transición. Verificar ese estado con la autoridad del corte antes de levantar la exclusión.

## Recuperación por operación

| Evidencia disponible | Acción durante el drenaje | Impide avanzar |
|---|---|---|
| Solicitud guardada sin aprobación | Entregar el evento original al emisor estricto con capacidad vencida. Conservar el rechazo y consultar por ID. | Cola sin frontera, evento perdido o aprobación que aparece después de cerrar el registro. |
| Aprobación anterior sin acuse de negocio | Verificar por ID desde el contexto original. No reenviar el lote. Tratar la aprobación como potencialmente aplicable hasta excluir su uso. | Confundir aprobación con compromiso, vencimiento sin decisión o aplicación aún en vuelo. |
| Compromiso con proyección pendiente | Reanudar el evento de cambio original y comprobar recibo, proyección e índices de la misma operación. | Otra revisión incompatible, ausencia de evidencia durable o proyección inconclusa. |
| Recibo terminal confirmado o rechazado | Conciliar committed con los efectos observados. Permitir que el cliente original cierre su diario sólo tras resultado inequívoco. | Estado contradictorio, operación ajena, firma o identidad no verificable. |
| Sesión revocada, diario sin base o error al verificar | Conservar el intento. Recuperar mediante contexto autorizado y correlación inequívoca o escalar a revisión. | Nunca recrear el intento, reasignarlo a otro usuario ni borrar el diario para desbloquear. |

Para ventas vinculadas, comprobar también cobertura, generación, revisión y ambas huellas financieras contra el original, incluso sin pendiente. Ver la [conciliación de Exterior](conciliacion-exterior-22f-23.md). Si las huellas difieren o el proyector carece de autoridad, detener la transición. Reentregar el evento no corrige un rechazo persistente ni vuelve a proyectar un cierre ya liberado. Conservar comprobantes y solicitudes sin repetir el lote ni cambiar a una versión anterior.

## Aborto y reversión

Antes de mover el marcador, si falla una barrera, congelar la transición y conservar diarios, eventos y aprobaciones. Si ready se retiró prematuramente, sólo considerar restablecer la consulta con ingreso y emisores anteriores excluidos, marcador intacto y capacidad aún retirada. Una renovación prematura puede aprobar una solicitud antigua. Reiniciar el inventario de decisiones si hubo cualquier emisión tardía.

Después de mover el marcador, no volver a 22f limitado ni retirar el marcador como reversión automática. Mantener el cierre, reconciliar la revisión posterior y exigir un plan de restauración autorizado que preserve operaciones posteriores, comprobantes e índices. El respaldo por sí solo no demuestra que sea seguro sobrescribir el estado actual.

## Evidencia y límites

Ensayos Node en RAM con datos ficticios. drain.cjs cubrió cuatro escenarios de acuse, ready y escritor no excluido. dual.cjs mostró que una aprobación anterior puede aplicarse mientras se rechaza otra solicitud. queue-final.cjs cubrió cinco órdenes de despacho. Con capacidad vencida decide la primera generación que procesa el ID. La segunda reconoce la decisión. Renovar antes del primer despacho permite aprobar. Renovar tras rechazo terminal no lo reabre. Con ready retirado ambos emisores rechazaron el procesamiento sin registrar decisión.

No se verificaron reglas nativas de caducidad, infraestructura de colas, exclusión distribuida ni despliegue. Ninguna de las dos variantes aporta por sí misma una barrera de admisión, una frontera exhaustiva de eventos o un bloqueo de migración. En ausencia de esas garantías el cambio sigue bloqueado.
