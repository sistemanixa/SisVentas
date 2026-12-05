# Admisión V3 de Compras: candidata incompleta

No activar ni incluir como función habilitada en Hosting. Base externa de referencia: backend259, Rules8c0b y Hosting3.23.6; no se hizo una nueva verificación remota en este bloque.

El builder nuevo `purchase-approved-direct-v3-rules.cjs` usa aprobación schema2, intención schema3, hasta64 originales y4096 hojas/precondiciones, con pruebas encadenadas de originales, targets y precondiciones. Admite únicamente hojas enumeradas de ventas/costos, órdenes, listas, inventario y sus resúmenes. El cliente no emite aprobaciones ni modifica las fuentes privadas. El borrado exige la ausencia real del original completo, nunca un grant de árbol.

La hoja aprobada exige recibo nuevo de esa operación, actor, target exacto y pruebas. La creación del recibo verifica autoridad, permisos/reset, protocolo explícito, TTL, fingerprints/revisiones, todas las pruebas, intención y bloqueo de las tres proyecciones. No se repite ese envelope completo en cada grant: excedía el límite de10MiB del emulador. Las rutas se agrupan por prefijo para que el motor pueda compilar las expresiones regulares. JSON final de esta candidata:9.322.135bytes antes de futuros cambios.

Las solicitudes `sv_purchase_requests/$op` son propuestas inmutables de administrador con permisos y versión de acceso vigentes. Se pueden registrar durante otra operación pendiente o lease; eso no concede escritura comercial. Input usa campos de DTO conocidos y hasta100 filas con campos escalares explícitos, sin snapshots o `expectedItem` del cliente. `resolve` sólo admite el identificador del intento original. El emisor todavía debe validar el DTO y releer fuentes; las Rules no sustituyen su modelo de negocio.

## Doble pausa obligatoria

La nativa `purchase-commercial-incoming-source.native.cjs` reprodujo un bypass de la candidata V2: el primer SDK commit de costos podía incluir un cambio de inventario ajeno usando un grant legacy. El test de39 casos V2 no cubría esa combinación. **No activar V2 sin esta revisión.**

`protectLegacy` se aplica antes de los grants aprobados: los grants legacy exigen que no exista marcador comercial ni antes ni después del update. `protect` se aplica al final: ningún grant de fuentes escribe durante un outbox ya pendiente. Se incluyen ancestros y resúmenes, porque un veto de hijo no revoca un permiso concedido por un padre.

El ensayo adversario separado pasó1/1: control vulnerable aceptado; doble capa rechaza todo el batch sin cambios; costos aprobados solos y movimiento legacy solo sin marcador siguen permitidos. Ese ensayo precede a la extensión del protector a resúmenes, que todavía necesita su propia repetición nativa.

## Evidencia y pendientes exactos

- Dos intentos de setup rechazados: primero12.3MB superaba10MiB; luego regex sin agrupar no determinizable. No hubo operación comercial en esos intentos.
- El tercer ensayo compiló y terminó25 casos:23PASS,2FAIL (caso positivo de recepción y su contenedor). Las solicitudes SDK, inmutabilidad, lectura propia y resolución durante lease/pending pasaron; también los rechazos adversarios. **Los negativos no acreditan admisión si el positivo sigue rechazado.** El commit real de cuatro dominios devolvió `PERMISSION_DENIED`; falta localizar la validación exacta y corregirla sin ampliar grants.
- El intento diagnóstico posterior se colgó consultando cobertura del emulador. Para liberar el slot solicitado por Root se verificaron el PID, padre y puerto del Java propio y se detuvo exclusivamente ese proceso. Resultado final de ese intento:1PASS/24FAIL por cierre/fetch, no evidencia de regresiones independientes. Se retiró el diagnóstico que hacía ese GET. No queda Java propio de esa prueba.
- Fixture recibida de Empleado1: `tmp/purchase-v3-canonical-20261204/receipt-complete.fictional.json`, generada por el planner/materializador/Wire reales de su copia; exclusivamente datos ficticios. No se alteró el patch SDK ni el timestamp servidor. No se hizo prueba de imagen RAW efectiva, GoogleOIDC, triggers ni operación real.

Faltan: positivo nativo, repetición de adversarias después de ese arreglo, cobertura de creación/borrado/confirmación de gran volumen, requests para todos los DTO de UI, integración del overlay de servicios, clausura RAW259 revisada y prueba completa de interfaz. Cancelación con snapshots complejos, recuperación histórica y separación no se admiten por extensión implícita. Mantener este bloque fuera del corte NFC coordinado por Root.

Preparado, todavía sin ejecutar: `scripts/diagnose-purchase-v3-local.cjs`. Requiere `SV_PURCHASE_FICTIONAL_DIAG=1` y rechaza cualquier actor/operación/venta que no sean los identificadores fijos de la fixture canónica. Sólo usa el emulador nuevo en loopback; aísla grants y validaciones en Rules temporales para ubicar el rechazo. No emite una candidata relajada publicable ni acredita aceptación. No ejecutar mientras Root conserve el slot de QA/gate NFC.
