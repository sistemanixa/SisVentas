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
- Dentro de una sola transacción se comparan el contador y las huellas posteriores. Se insertan únicamente rutas libres y se cotejan el estado previo con la solicitud y el conjunto exacto con el plan. Los índices de relaciones, pagos, cuentas y páginas se regeneran y se comparan con la huella previa. Sólo entonces se conserva un acuse de restauración. La pérdida de la respuesta exige consultar el mismo identificador. La repetición de una restauración acreditada devuelve su acuse histórico sin reescribir.
- La solicitud y el acuse original siguen disponibles. El método previo del servicio de baja `resolve` conserva su significado histórico. La reserva sigue ocupada. No se habilita otra baja en el mismo corte.

## Límites

Las huellas detectan inconsistencias dentro de un almacén de confianza. No son firmas, respaldo externo ni protección frente a sustitución de toda la base por una copia anterior. La cobertura comprende exclusivamente los dominios aceptados por el planificador. El contador global puede exigir revisión por un cambio legítimo sin relación. No se habilita la eliminación de casos bloqueados por comisiones, documentos compartidos u otra evidencia insuficiente.

Quedan pendientes la garantía transaccional equivalente del proveedor real, custodia y retención del respaldo, una revisión monotónica confiable y la autorización específica para recuperar. El uso y el rendimiento requieren un recorrido autorizado de la interfaz real con Firebase original y una muestra expresamente habilitada. Este ensayo no mide ese recorrido.
