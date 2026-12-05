# Integración comprobada y límites actuales · 04/12/2026

Copia compras-costos-firebase-20261204, rama codex/compras-costos-firebase-20261204. Este bloque posterior a e98a9693 integra handlers SDK para órdenes manuales, recepción/conciliación/anulación, decisiones/confirmación local o exterior, costos, cancelación/cierre y preparación desde venta. No cambia el responsable de venta, importes comerciales, pagos ni comisiones. Preparación desde venta conserva fuente RAW, hace consultas técnicas de ausencia y crea lista determinista más dos campos de vínculo en una sola operación aprobada. Reintentos conservan el mismo identificador; respuesta de negocio no se presenta como éxito hasta confirmar la proyección.

Evidencia nueva: nativa estricta 6/6 PASS con Firebase SDK y Rules8c0b extendidas offline, 80 módulos de la composición RAW259 cargados con rutas/hashes y sin fallback a Git. Emisor, Guard/Store/Runtime y proyector reales; solicitudes ficticias presembradas y alcance V2 costo de venta. Incluye doble pausa de fuentes para impedir hojas ajenas en el primer commit y durante outbox. Métricas de esos seis casos:385lecturas/10PATCH/120383bytes enviados/65510 recibidos; no son estimación productiva. NO acredita admisión V3 de los cuatro dominios, requestSDK ni Google/IAM ni imagen desplegada completa.

Inventario Node focal:412 casos,409PASS/2FAIL/1SKIP en entorno restringido; ambos rojos eran fetch loopback y el recheck escalado de esos dos archivos pasó2/2. Mantener informe original, no presentarlo como puerta cero fallos. Nuevas pruebas específicas de preparación:26PASS de modelo/entrypoint; UI del resto, anulaciones y recibos tienen ensayos separados 390/1280 con SDK simulado. No hay puerta general final de este freeze.

NO LISTO para probar en la ventana del titular. Pendientes: admisión V3 y solicitud SDK; separación con referencias protegidas; recuperación de journals históricos; instalación/cache/versionado final y QA de arranque; permisos actuales limitados al admin en esta candidata; suite general y composición integral. El otro chat se detuvo por una restricción de seguridad de la plataforma durante la revisión de reglas; sus candidatas no se activaron ni se promovieron por sus pruebas anteriores. El helper compartido de pruebas comerciales aún usa recepción antigua; inventario y límite de History/Financial en COMPRAS_COMPATIBILIDAD_PRUEBAS.md. No apagar índices para obtener verde.

Estado externo NO cambió: backend259, Rules8c0b, Hosting3.23.6. No publicación, nuevos receptores, activaciones, registros reales ni cambios a8765/8766/colas del usuario. No repetir OT216 ni agrupación de Victoria. Próximo paso: cerrar admisión y circuitos pendientes antes de preparar activación local autorizable.

# Estado actualizado de la candidata · 04/12/2026

121 focales y49 verificaciones de sintaxis aprobadas. Pipeline nativo Git anterior6/6 (issuer/SDK/proyección/resolución), requests presembrados ficticios; no entrega Google ni requestSDK probado. V2 conserva21/512; V3 opt-in approvalSchema2 admite64/4096 y agrega records encadenados/lastRecordSlot/proofs.records e intención schema3. Fixture derivada de recepción real del modelo abarca venta/orden/lista/inventario y preserva originales. Wire de navegador/servidor byte idéntico.

No listo para activar: admisión V3 y request SDK en otro chat; falta UI, cancelación integrada, históricos pendientes, preparación/split y prueba general completa/RAW. V2 tuvo bypass real de hoja de inventario ajena en primer commit mixto descubierto por el peer: todo grant legacy debe estrecharse por OLD y NEW commercial_active antes de agregar grants aprobados; pausa de originales al final. No promover builderV2 solo. Sin modificaciones externas o ventanas del usuario.

# Escrituras comerciales de Compras — candidata local

Estado: módulos aislados, sin instalación en Firebase ni interfaz. No es una autorización de producción. No publicar, activar reglas o conectar esta candidata al Firebase real todavía.

Reparto: este chat implementa órdenes, recepción, costos y eliminación/cancelación asociadas. Compras Paraguay conserva preparaciones, separación y el builder nuevo de admisión. No cambiar globalmente watched de LaborWrites.

## Flujo propuesto

Solicitud inmutable por SDK → validador confiable con originales puntuales → aprobación inmutable de hojas escalares y CAS → SDK confirma fuentes, resumen/revisión, recibo e intención pendiente en un update → evento deriva únicamente índices. No HTTP del botón, no sondeo, no negocio en el proyector.

Namespaces candidatos: sv_purchase_requests, sv_purchase_approvals, sv_purchase_receipts. Intención comercial schema2 en sv_purchase_changes; pendiente en sv_purchase_pending. El dispatcher debe discriminar schema2 antes de llamar al proyector joint schema1. El dispatcher candidato relee la intención y conserva un único receptor de cambios; no está activado.

Cada original vivo afectado recibe _svPurchaseOperation=operationId. Grants únicamente en hojas admitidas; la aprobación guarda lookup jerárquico por ruta (targetsByPath) y lista de slots (targets). El marcador global sv_purchase_commercial_active NUEVO identifica la operación, también para eliminaciones. No hay búsqueda por hash ni claims de servicio en el cliente. La admisión se serializa contra cualquier pending existente; mientras el marcador comercial está activo no se admiten nuevas operaciones SDK de los otros kinds.

La aprobación contiene actorUid, role, permissionRevision, accessVersion, createdAt, expiresAt, targets, targetsByPath y records acotados (máximo21). Cada record identifica kind y path. Graph usa graphKey calculada por servidor y fingerprints antes/después; inventario usa revisión operacional y precondiciones escalares de todos los valores utilizados/escritos, nunca una Graph key inventada. targets máximo512; presencia falsa significa eliminación, jamás valor null almacenado en la aprobación. No árboles arbitrarios como valor aprobado.

El recibo exige todas las hojas de todos los slots aplicadas en el estado nuevo y veto a hojas ajenas mediante grants de hoja. No basta que exista un recibo. SDK modifica la operación del original sólo si el recibo nuevo y toda la aprobación pertenecen a la misma identidad. Aprobación expirada, reset, revisión de rol distinta, Graph no listo o fingerprint distinto rechazan. El emisor debe comprobar las mismas condiciones bajo fence antes de guardar la aprobación; la comprobación previa sin CAS atómico NO basta.

El update pone Graph, Pages y Accounts no listos y crea pendiente. Las tres fuentes deben restaurarse en el mismo commit de proyección, sólo después de cubrir las imágenes frescas verificadas y cuando no quedan otros pendientes. History/Financial independientes permanecen apagados según259. No se deben inventar imágenes anteriores desde el estado posterior: aprobación/proyector conservarán las imágenes verificadas de índices y las contrastarán bajo fence.

Ya existen hooks candidatos opt-in en Guard/Store para emitir sólo aprobación+fuente privada y para proyectar sólo índices. Ambas rutas consumen capabilities privadas ligadas a operación, scope, fence, digest y patch exacto. Los prefijos reservados se descartan de claims cliente. Están conectados a eventos y Runtime candidatos, aún sin instalación/UI completa; los flags quedan apagados por defecto. La candidata rechaza History/Financial independientes y DashboardProjectors activos, porque aún no los acredita. Una prueba de Guard en memoria no demuestra Rules, imagen desplegada ni Firebase real.

El contrato v2 usa cadenas de proofs para targets y preconditions. previousSlot se genera sólo en el servidor; el primer slot no tiene precedente. Un recibo NUEVO requiere los extremos y cada hijo prueba la hoja y su precedente. La admisión nativa de Rules sigue a cargo del otro chat. Los límites actuales de512 hojas y21 originales NO alcanzan todavía todas las compras grandes; no fragmentar una recepción sin su contrato durable.

## Circuitos pendientes

Implementados como planners puros: recepción parcial/completa a venta o stock, borrado canónico de orden, generación y confirmación, aplicación de costos acordados y formato exacto de hojas. Hay materializador con originales/resúmenes/revisiones reales y proyector de Graph/Pages/Accounts con imágenes previas privadas verificadas. Faltan cancelación de preparación, conciliación, anulación recibida, órdenes manuales, integración integral de dependencias CAS, Rules, eventos, wiring SDK y QA completo. La eliminación reutiliza el modelo existente; no ampliar su autoridad ni usarla sobre registros reales como prueba.

Checkpoint:64 pruebas focales con Node22 aprobadas (modelos nuevos, Guard/Store y sus regresiones), sin navegador/emulador propio, sin puerta general de esta composición. Receptor, Rules, Hosting, main y ventanas de usuario intactos. El SDK candidato todavía no se instala ni reemplaza las funciones de purchase-orders.js.

## Costos

El diseño añade por acción una solicitud, una aprobación y un evento de índices, más originales puntuales y sus escrituras. No tareas por reloj. Aún falta medir lecturas, bytes e inactividad con emulador y estimar el gasto sobre volumen acordado antes de solicitar una activación de infraestructura. No prometer costo cero ni ahorro sólo por mover el botón al SDK.
