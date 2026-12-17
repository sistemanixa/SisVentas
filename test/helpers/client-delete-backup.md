# Clientes V4 · Contrato local de respaldo y recuperación

El ensayo usa `node:sqlite` con archivos temporales, datos inventados y una conexión exclusiva por operación. La prueba se ejecuta desde la raíz con `node --test test/legacy-client-restore-v4.test.cjs`. El módulo vive en los auxiliares de pruebas. No incorpora rutas, botones, cambios de permisos ni una cascada operativa.

## Eliminación de la muestra

1. El servicio existente reserva la operación por base, corte y cliente. El proveedor adquiere el bloqueo de escritura, verifica originales e índices y pide al planificador la lista de bajas.
2. Se conservan únicamente las filas que debe eliminar ese plan, con la ruta y el texto JSON original. El respaldo queda ligado a la solicitud original, a la huella de los índices previos y al acuse. Se registran también las huellas del estado posterior completo y su revisión. El respaldo, el borrado, las proyecciones y el acuse se confirman juntos. Una interrupción antes de confirmar puede dejar la reserva previa sin acuse. En ese caso se exige revisión.
3. Cada inserción, edición o eliminación de originales o derivados incrementa el contador persistente de esa base. Un cambio posterior, incluso revertido o ajeno al cliente, exige revisión. El alcance conservador coincide con el planificador de corte completo.

## Restauración explícita

El anfitrión de prueba crea `recovery({db,current})` con el proveedor de contexto vigente. Las únicas entradas de ambas operaciones son `{clientKey, operationId}`. Los registros para restaurar nunca se reciben desde la interfaz.

- `resolve` sólo consulta el resultado de recuperación. Devuelve `restored` para un acuse válido, `not-restored` si hay respaldo y todavía no hay acuse de recuperación, o `review` / `unknown` cuando falta evidencia. Esta consulta no acredita la vigencia actual de los registros ni autoriza escribir.
- `restore` exige misma base, corte, cliente, operación, administrador, revisión de permisos y sesión estable durante la intervención. El ensayo usa la autorización de administrador de la ficha sintética. La operación real necesitaría política de recuperación confirmada por el titular. Ante cambios se obtiene `SV_CLIENT_RESTORE_REVIEW` antes de confirmar.
- Dentro de una sola transacción se comparan el contador y las huellas posteriores. Se insertan únicamente rutas libres y se cotejan el estado previo con la solicitud y el conjunto exacto con el plan. Se regeneran los índices de relaciones, pagos, cuentas, páginas e historial y se comparan con la huella previa. Sólo entonces se conserva un acuse de restauración. La pérdida de la respuesta exige consultar el mismo identificador. La repetición de una restauración acreditada devuelve su acuse histórico sin reescribir.
- La solicitud y el acuse original siguen disponibles. El método previo del servicio de baja `resolve` conserva su significado histórico. La reserva sigue ocupada. No se habilita otra baja en el mismo corte.

## Contrato recuperable del proveedor

El ensayo del puente usa `createRecoverable({current,provider})` del servicio de Clientes. El anfitrión aporta el contexto autenticado con base, corte, actor y época de sesión. Perderlo retira la instancia. El proveedor de pruebas se construye con `recoverableProvider({db,current})`. No se monta en la aplicación. La fábrica previa `create` por sí sola no acredita recuperabilidad.

| Entrada privada | Garantía exigida |
|---|---|
| inspect | Originales completos, incluidos los grupos de cobro, y un testigo de instancia y revisión monotónica de originales e índices. |
| reserve | Reserva única de la intención identificada por operación y ligada al testigo original. |
| conditionalCommit | Comparación de la revisión y del corte exacto, revalidación del plan, captura y publicación indivisible con índices y comprobante. |
| readEntry | Relectura durable de la intención y el comprobante, verificando dentro del proveedor la existencia, integridad y pertenencia del respaldo. No expone documentos al consumidor. |
| conditionalRestore | Revalidación y restauración sobre la misma base y corte dentro de una transacción. El proveedor vuelve a comprobar la sesión inmediatamente antes de confirmar. |
| readRestore | Consulta conjunta de solicitud, comprobante y marca de recuperación. El servicio sólo devuelve referencia, estado y cantidad. |

El servicio devuelve `prepare`, `commit`, `resolve`, `restore` y `resolveRestore`. Sólo el anfitrión de pruebas usa los últimos dos. El comprobante de baja se liga al sello del respaldo y éste a la imagen posterior. La marca de recuperación referencia ambos. Una respuesta de transporte aislada no acredita éxito. Una versión anterior sin testigo o sin respaldo verificable exige revisión, sin autorizar una reescritura automática ni transformar el archivo anterior.

Con Node y datos inventados ejecutar `node --test test/legacy-client-provider-v4.test.cjs test/legacy-client-restore-v4.test.cjs test/qa-f8-full.test.cjs`.

### Límite F8

La cadena completa contiene una venta de 300, dos cobros imputados de 100 y 200, comisión de 67,50, compra recibida de 36, tres unidades instaladas y saldo físico cero. Se rechaza la baja antes de reservar. El ensayo importa sólo los originales sintéticos de F8 para probar ese rechazo. No certifica un generador de proyecciones capaz de restaurar esa cadena. Controles parciales comprueban por separado los vínculos de grupos, gastos, comisión, cuenta de empleado, orden recibida, OT, remito y movimiento físico.

Para habilitar esa familia deben acordarse el tratamiento histórico de presupuesto y cliente unificado, la conservación de comprobantes e imputaciones, la conciliación de la comisión y sus contrapartidas, la retención de la OT y el remito y la evidencia completa de cada movimiento. Un puntero actual de stock no reconstruye movimientos previos. Sin ese contrato no corresponde reponer inventario, eliminar registros ni adjudicar una recuperación F8. La prueba positiva de restauración se limita a las cinco familias simples del plan.

## Evidencia de venta individual

El proveedor aislado `sale-delete-backup-v4.create({databaseId,cutId,storage})` se conecta únicamente al ensayo de `definitiveBackup`. El almacén debe insertar una sola vez por clave y aceptar una repetición únicamente si los bytes coinciden. La clave incluye base, corte e identificador de operación. El comando relee y verifica el respaldo antes de confirmar. Un respaldo que queda después de un conflicto no prueba que se haya eliminado la venta. La recuperación de un acuse consulta el comprobante existente, sin repetir la eliminación. Este puerto no restaura una venta.

El auxiliar SQLite prohíbe modificar y reemplazar por identificador, fila o ranura las evidencias de la operación. La base de prueba pertenece a un anfitrión de confianza. El ensayo de venta usa un archivo independiente del transporte comercial en memoria. La prueba de Clientes sí confirma conjuntamente respaldo, originales, índices y acuse dentro de una única transacción.

## Límites

Las huellas detectan inconsistencias dentro de un almacén de confianza. No son firmas, respaldo externo ni protección frente a sustitución de toda la base por una copia anterior. La cobertura comprende exclusivamente los dominios aceptados por el planificador. El contador global puede exigir revisión por un cambio legítimo sin relación. No se habilita la eliminación de casos bloqueados por comisiones, documentos compartidos u otra evidencia insuficiente.

Quedan pendientes la garantía transaccional equivalente del proveedor real, custodia y retención del respaldo, una revisión monotónica confiable y la autorización específica para recuperar. El uso y el rendimiento requieren un recorrido autorizado de la interfaz real con Firebase original y una muestra expresamente habilitada. Este ensayo no mide ese recorrido.
