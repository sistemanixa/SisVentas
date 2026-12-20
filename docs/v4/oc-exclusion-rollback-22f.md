# Recepción comercial de OC en V3 y transición de 22f a strict22

Documento de análisis offline. Sin despliegue ni autorización de corte. Alcance de V3 efectiva f6d65558, servidor return17 con cycle22f, variante estricta con authority22/issuer.patch C9214123 y después strict22.patch 7D1C0E01. El hunk de index solo carece del control del emisor.

## Decisión por instalación

| Instalación | Nueva recepción con V3 | Consulta y límites |
|---|---|---|
| 22f original | Conserva el contrato anterior sin exigir receiptExclusion. No comprueba el marcador stockFlow. | Sólo conservar donde el circuito histórico sigue siendo el único escritor compatible y se conoce su estado. La ausencia de capacidad no prueba esa condición. |
| Emisor C9214123 aislado sin origen | Sin propiedad conserva la ruta anterior. Con propiedad rechaza. | Estado intermedio de laboratorio, insuficiente como instalación estricta. |
| strict22 sin origen acreditado o sin capacidad vigente | Rechazo antes de ejecutar el negocio. Una configuración inválida entrega null al emisor, nunca undefined. | Conserva el intento por ID si receptor, identidad, base y protocolo siguen disponibles. No resuelve una base equivocada. |
| strict22 con evidencia completa | Admite solicitudes compatibles tanto de V3 como de V4, sujetas a autorización y precondiciones. | El formato no distingue versiones. No sirve para excluir selectivamente V3. |

En cotizador/index.js:16,42,137–144 la conexión del almacén y el receptor deben pertenecer a la misma instalación. La variante exige FIREBASE_DATABASE_URL explícita igual a la del almacén, raíz HTTPS canónica de instancia y región, con barra final opcional. Exige coincidencia entre PURCHASE_PROJECTION_EVENT_INSTANCE y PURCHASE_PROJECTION_EVENT_SOURCE. No deriva el origen del cliente ni de la propiedad, ni acepta el valor por defecto como acreditación. La comprobación enlaza nombres configurados, sin acreditar por sí misma titularidad de proyecto, permisos ni entrega automática de eventos.

## Productor y decisión

1. En V3, js/modules/purchase-orders.js registerReceipt exige orden, acción receipt y trata por separado recepcionPendiente. js/core/purchase-commercial.js ready exige usuario vigente sin suplantación, revisión vigente y sv_purchase_protocol/config con schema 1, ready true y approvalSchema 2, incluso para resolvePending. Se comprueba el original y su hash. El contrato anterior no exige la propiedad nueva.
2. js/core/purchase-approved-writes.js registra la solicitud por ID con UID, rol y revisiones. cotizador/purchase-commercial-issuer.js:55–80 distingue recibo, aprobación preexistente y decisión nueva. Reconocer un resultado anterior no renueva autoridad. Una decisión nueva requiere autoridad vigente, guarda y protocolo. Para recepción nueva se exige además ausencia de pendientes y operación comercial activa. Resolver valida el actor y el ID original. Sin recibo y con trabajo pendiente no presume rechazo.
3. La variante exige protocolo comercial sin paymentHistorySession y receiptExclusion con exactamente schema 1, purpose receipt-v3-exclusive, databaseURL, issuedAt y expiresAt. Vigencia en ms enteros seguros desde emisión inclusive hasta vencimiento exclusivo, máximo 300000 ms. Sólo una lectura satisfactoria con valor null en sisventas/config/stockFlow antes del plan y al cierre acredita ausencia. El protocolo debe seguir idéntico y vigente. Un marcador con ready falso tampoco habilita. Un cambio tardío puede generar 503 y exige conciliación.
4. La aprobación no es el commit. js/core/purchase-approved-wire.v1.js buildPatch y purchase-approved-writes.js envían por SDK el negocio con recibo, cambios, pendiente, cabeza y activo. El proyector consolida derivados y retira el pendiente. Tras perder acuse se consulta el mismo intento y se contrasta recibo, UID, resultado y retiro del pendiente antes de liberar el diario. No reenviar el negocio.

## Por qué readOnly no congela el circuito

cotizador/labor-runtime.js:17 transmite readOnly a labor-guard.js:47. La excepción requiere mode user y operation resolve. El emisor comercial entra como command incluso para una solicitud nueva de tipo resolve. El proyector entra como server si existe pendiente (purchase-commercial-projector.js:25–27). Ambos quedan bloqueados por SV_LABOR_READ_ONLY. Un duplicado ya resuelto puede contestar antes de la guarda. El SDK puede intentar consumir una aprobación previa directamente según las reglas aplicables. El modo de revisión del servicio no invalida esa aprobación ni garantiza terminar la conciliación. Tampoco basta con deshabilitar el receptor o bajar ready.

## Exclusión y reversión

1. Antes de cambiar de generación, acreditar una barrera externa para nuevas operaciones en todos los escritores y sesiones. Mantener la base original, sus eventos, consultas y proyecciones disponibles con ready true y sin bloquear la guarda del drenaje. Si no se puede separar admisión de trabajo pendiente, suspender el corte.
2. Conciliar por ID solicitudes, aprobaciones aún utilizables, fuentes, recibos, cambios, sv_purchase_pending, sv_purchase_commercial_active y derivados. Verificar el estado previo de inventario, OC y vínculos contra respaldo autorizado e independiente. Una pestaña vacía o una guarda vencida no acredita drenaje. Ante cualquier intento incierto mantener la exclusión y resolver en origen.
3. No mezclar emisores anteriores y estrictos. Mantener la exclusión de cambios de stockFlow desde antes de aprobar hasta finalizar negocio y proyección. En el cotejo offline de Seguridad A5AF y 14968, ninguna de 125 expresiones OLD de proofs/preconditions admite el marcador global. La revisión del SKU no lo sustituye. El vencimiento de la capacidad no cancela una aprobación ya emitida.
4. Para volver, repetir exclusión y drenaje en la generación saliente. Verificar que no haya stock migrado incompatible, que el protocolo y los originales sigan admitidos por V3 y que la autoridad de instalación garantice un único escritor. Sólo entonces evaluar restaurar el conjunto anterior compatible en una intervención autorizada. Nunca retirar sólo la propiedad como mecanismo de vuelta. Ante divergencias conservar el bloqueo y conciliar con respaldo sin sobrescribir movimientos posteriores.

## Coste y alcance de la evidencia

- 22f original añade cero lecturas de marcador. strict22 valida el origen localmente y agrega dos GET privados del marcador por aprobación admitida. Puede abortar antes. Resolve no añade esas lecturas. El cliente V3 lee protocolo en cada ready. La variante role2e midió un GET al montar por sesión y dos adicionales para abrir detalle, sin leer stockFlow desde el cliente.
- authority22/2958.tap registró 26/26 y role2e/final.tap 6/6. strict22.tap registró 12/12 con V3, reinicio del emisor, retiro de capacidad, configuración discordante y cambios tardíos. Son composiciones distintas. No sumarlas como cobertura comercial.
- replay22f.tap midió aparte 30 GET, un PUT y un PATCH al proyectar la muestra normal. Duplicado con pendiente ausente, un GET sin escrituras. La serie caída, bloqueo, pérdida de acuse y duplicado sumó 73 GET con un commit. El duplicado no comprueba el recibo. No extrapolar a tráfico, facturación ni tiempos reales.
- Fuentes complementarias de laboratorio en authority22/FINAL.md, role2e/NOTAS.md y acta-corte-recepcion-22f.md de Seguridad. No se verificaron despliegue, reglas efectivas, reentrega externa, exclusión física ni restauración de una instalación. La comparación de readOnly es estática.
