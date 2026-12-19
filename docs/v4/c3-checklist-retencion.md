# C3 · Checklist independiente tras retirar una OT

Base e97f24fd. Ensayo local con node --test test/c3-checklist-retention.test.cjs. Se utiliza el adaptador de reclamos en memoria, con sus comandos y guard. No se cambian reglas ni se borra el checklist.

## Contrato de evidencia

En cotizador/claim-delete-command.js, detach-ot y detach-sale leen sv_ot_checklists/{otKey} y validan el original con ot-checklist-model.js. claim-child-documentary-removal.js vincula la facultad a un solo intento y al lote exacto. ot-closed-products.js vuelve a verificar OT y checklist antes de confirmar. La facultad documental no admite destinos bajo sv_ot_checklists. El retiro general no recibe esa facultad.

El evento de sisventas/reclamos/{reclamoKey}/historial y el resultado en sv_labor_receipts/{id}/result conservan evidenciaOTRetirada con otKey, numero y checklist {revision, sha256}. Sin checklist original el descriptor puede ser null. La huella corresponde a labor-guard.digest del objeto original completo. Usar la representación canónica del servicio. El recibo conserva una referencia verificable, no una copia de los controles ni una imagen restaurable de la OT.

El adaptador HTTP devuelve identificadores y confirmación, sin exponer la evidencia interna completa. Conservar el identificador del retiro inicial y la referencia autorizada al comando para cotejar su digest. Tras eliminar el reclamo en una segunda operación desaparece el historial. En el ensayo se conserva el recibo inicial. El recibo de la segunda operación no sustituye al primero. La prueba no establece una garantía de retención indefinida.

## Revisión de posibles huérfanos

1. Distinguir lectura fallida de ausencia verificada. Con OT vigente cotejar clave y número. Si falta, ubicar el recibo del retiro documental en el expediente autorizado. Sin acceso o sin referencia suficiente dejar pendiente. No deducir una autorización de purga.
2. Cotejar actorUid, huella del comando original, resultado confirmado, reclamo, tipo y destino. Comparar otKey, número, revisión y huella completa del checklist. Mientras exista el reclamo comprobar también el evento histórico. El verificador de la prueba cubre el expediente de una sola OT.
3. Con coincidencia completa clasificar el checklist separado como evidencia retenida. Si hay discrepancia de identidad, archivo ausente o inválido, historial contradictorio o huella distinta, registrar el motivo y preservar el original para revisión. Los negativos de la prueba alteran exclusivamente copias.
4. Comprobar por separado que no permanezcan OT operativa, resumen, evento de agenda ni registros del índice de relaciones para los destinos retirados. Revisar la cobertura de cuentas y conservar la otra venta, OT, checklist, agenda y cliente. Al retirar sólo la OT queda la venta sin el vínculo. En retiro de venta se quitan ambos. El reclamo vuelve a visita y se elimina sólo con otro comando explícito.
5. En indexed se comprueba además la fuente del historial del cliente al retirar la venta. El retiro individual de OT requiere el proveedor targeted según claim-delete-command.js y devuelve 409 sin él. El laboratorio targeted no acredita Historial activo. No forzar una ruta alternativa.

Las comprobaciones son puntuales sobre datos ficticios. No hubo barrido de bases, verificación de avisos externos, prueba de interfaz ni acreditación de limpieza real. El diagnóstico local no modifica ninguna política ni clasificador de producción.
