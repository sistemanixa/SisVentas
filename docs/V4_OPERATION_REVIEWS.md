# Revisión de operaciones V4

Corte de fuentes 39963ca1. La revisión comprueba cobertura y referencias textuales. El uso efectivo requiere pruebas independientes de cada circuito y perfil. Una fila sin observación sigue pendiente de aceptación.

114 operaciones revisadas. 36 tienen condiciones o bloqueos identificados.

- Firebase · 39
- Local · 6
- Externo · 2
- Mixto · 54
- Servidor · 13

Los [casos de aceptación](V4_PENDING_CASES.md) detallan las pruebas por responsable.

## Arquitectura

|Caso|Operación|Vía|Lectura|Escritura|Evidencia|Condición o bloqueo|
|---|---|---|---|---|---|---|
|V4-51 P0|ordenes.manual-order|Mixto|—|SVPurchaseCommercial.execute|js/modules/purchase-orders.js:2407 → commercialRun (19–25) → js/core/purchase-commercial.js:87. Solicitud y escritura Firebase con aprobación y proyección por evento.|Requiere protocolo y emisor comercial habilitados, comprobante y proyección vigentes.|
|V4-51 P0|ordenes.edit-order|Mixto|SVPurchaseCommercial.capture|SVPurchaseCommercial.execute|js/modules/purchase-orders.js:2407 → commercialRun (19–25) → js/core/purchase-commercial.js:87. Solicitud y escritura Firebase con aprobación y proyección por evento.|Requiere protocolo y emisor comercial habilitados, comprobante y proyección vigentes.|
|V4-51 P0|ordenes.order-status|Mixto|SVPurchaseCommercial.capture|SVPurchaseCommercial.execute|js/modules/purchase-orders.js:2058 → commercialRun (19–25) → js/core/purchase-commercial.js:87. Solicitud y escritura Firebase con aprobación y proyección por evento.|Requiere protocolo y emisor comercial habilitados, comprobante y proyección vigentes.|
|V4-52 P0|ordenes.order-reconcile|Mixto|SVPurchaseCommercial.capture|SVPurchaseCommercial.execute|js/modules/purchase-orders.js:2092 → commercialRun (19–25) → js/core/purchase-commercial.js:87. Solicitud y escritura Firebase con aprobación y proyección por evento.|Requiere protocolo y emisor comercial habilitados, comprobante y proyección vigentes.|
|V4-52 P0|ordenes.recover-journal|Mixto|SVPurchaseCommercial.capture|SVPurchaseCommercial.execute|js/modules/purchase-orders.js:2053 → commercialRun (19–25) → js/core/purchase-commercial.js:87. Solicitud y escritura Firebase con aprobación y proyección por evento. Destino order.|Exige diario histórico verificable.|
|V4-54 P0|balancecompra.save-materials|Mixto|SVPurchaseCommercial.capture|SVPurchaseCommercial.execute|js/modules/purchase-orders.js:1256 → commercialRun (19–25) → js/core/purchase-commercial.js:87. Solicitud y escritura Firebase con aprobación y proyección por evento.|Requiere protocolo y emisor comercial habilitados, comprobante y proyección vigentes.|
|V4-54 P0|balancecompra.confirm|Mixto|SVPurchaseCommercial.capture|SVPurchaseCommercial.execute|js/modules/purchase-orders.js:1297 → commercialRun (19–25) → js/core/purchase-commercial.js:87. Solicitud y escritura Firebase con aprobación y proyección por evento.|La selección clean-v1 corresponde al servidor. Verificar el montaje del corte.|
|V4-54 P0|balancecompra.close-purchase|Mixto|SVPurchaseCommercial.capture|SVPurchaseCommercial.execute|js/modules/purchase-orders.js:1301 → commercialRun (19–25) → js/core/purchase-commercial.js:87. Solicitud y escritura Firebase con aprobación y proyección por evento.|Requiere protocolo y emisor comercial habilitados, comprobante y proyección vigentes.|
|V4-55 P0|balancecompra.discard-preparation|Mixto|SVPurchaseCommercial.capture|SVPurchaseCommercial.execute|js/modules/purchase-orders.js:1868 → commercialRun (19–25) → js/core/purchase-commercial.js:87. Solicitud y escritura Firebase con aprobación y proyección por evento.|Requiere protocolo y emisor comercial habilitados, comprobante y proyección vigentes.|
|V4-55 P0|balancecompra.joint-split|Mixto|SVPurchaseCommercial.capture|SVPurchaseCommercial.execute|js/modules/purchase-orders.js:1879 → commercialRun (19–25) → js/core/purchase-commercial.js:87. Solicitud y escritura Firebase con aprobación y proyección por evento.|Separar compra retirado de la interfaz. Sólo compatibilidad histórica.|
|V4-55 P0|balancecompra.materialize-split|Mixto|SVPurchaseCommercial.capture|SVPurchaseCommercial.execute|js/modules/purchase-orders.js:1889 → commercialRun (19–25) → js/core/purchase-commercial.js:87. Solicitud y escritura Firebase con aprobación y proyección por evento.|Sólo recuperación de división previa con revisión de origen.|
|V4-55 P0|balancecompra.recover-journal|Mixto|SVPurchaseCommercial.capture|SVPurchaseCommercial.execute|js/modules/purchase-orders.js:656 → commercialRun (19–25) → js/core/purchase-commercial.js:87. Solicitud y escritura Firebase con aprobación y proyección por evento. Destino list.|Exige diario histórico verificable.|
|V4-52 P0|ordenes.receipt|Mixto|resolveReceiptForOrder|finishReceipt|js/modules/purchase-orders.js:2245–2265. Verifica antes de prepare y commit de la sesión. F8 contrasta rechazo SDK y proveedor condicional local.|Pendiente admisión integral del transporte vinculado con historial y finanzas activos. SQLite sólo local.|
|V4-56 P0|balancecompra.save-draft|Firebase|read|SVPurchaseExteriorDirect.saveDraft|js/modules/purchase-orders.js:904 → runExteriorDirect (851). js/core/purchase-exterior-direct.js:45 y execute.|Exige sesión, revisión vigente y proveedor directo instalado.|
|V4-56 P0|balancecompra.discard-draft|Firebase|read|SVPurchaseExteriorDirect.discardDraft|js/modules/purchase-orders.js:1004 → runExteriorDirect (851). js/core/purchase-exterior-direct.js:45 y execute.|Exige sesión, revisión vigente y proveedor directo instalado.|
|V4-56 P0|balancecompra.close-exterior-purchase|Mixto|read|SVPurchaseExteriorDirect.closeExteriorPurchase|js/modules/purchase-orders.js:1007 → runExteriorDirect (851). js/core/purchase-exterior-direct.js:45 y execute.|Requiere proyección confirmada tras el cierre.|
|V4-57 P0|balancecompra.cancelar-preparacion|Firebase|reviewCancellation|—|exterior-preparation-host.js:29,46. Lecturas puntuales para revisar cancelación.|cancel está bloqueado en el host. No confundir con discard-preparation.|
|V4-51 P0|ordenes.desvincular|Local|preview|—|purchase-order-links.v1.js:9,23–28. Vista previa sobre datos recibidos.|remove rechaza SV_OC_JOINT_REQUIRED. El vínculo se modifica junto con la orden.|
|V4-53 P1|ordenes.analizar-pdf|Externo|analyze|—|purchase-pdf-import.js:67–78. Análisis del archivo con fetch a /purchase-import, sin persistir una orden.|Depende del asistente configurado y autorización de envío externo.|

## Frontend

|Caso|Operación|Vía|Lectura|Escritura|Evidencia|Condición o bloqueo|
|---|---|---|---|---|---|---|
|V4-11 P1|productos.guardar|Firebase|fbCargarProductos|productoPersistirGuardar|App 7191,7260,18378. Alta fbPush, edición con base protegida y ruta propia de Distribuidora.|—|
|V4-11 P1|productos.eliminar|Firebase|fbCargarProductos|eliminarProductoPorId|App 44414-44439. Revisión de vínculos y confirmaciones antes de fbRemove.|La ruta de borrado definitivo usa fbRemove sin comparar la versión leída.|
|V4-15 P1|kits.consultar|Firebase|cargarKits|—|App 1274. Suscripción única a sisventas/kits y renderTablaKits.|—|
|V4-16 P1|kits.guardar|Firebase|cargarKits|guardarKit|App 1643-1693. Editor con sesión, composición y costo. Actualización protegida o fbPush.|—|
|V4-16 P1|kits.eliminar|Firebase|cargarKits|eliminarKit|App 1694. Confirmación y removeRecord con original y vigencia.|—|
|V4-17 P1|actualizadorprecios.guardar-url|Firebase|renderModuloActualizadorPrecios|guardarUrlDesdeRevisionPrecios|App 18745. Busca producto en prodData y usa productoPersistirActualizar.|—|
|V4-26 P1|proveedores.guardar|Firebase|fbCargarProveedores|proveedorPersistirGuardar|App 48190 y 18335-18366. Persistencia de proveedores por clave en Firebase.|—|
|V4-26 P1|proveedores.eliminar|Firebase|fbCargarProveedores|proveedorPersistirEliminar|App 48190 y 18335-18366. Persistencia de proveedores por clave en Firebase.|—|
|V4-12 P0|productos.consultar-stock|Local|stockOperativoProducto|—|App 2478. application valida readContext de Compras y lee general del snapshot existente.|—|
|V4-11 P1|productos.editar-ficha|Firebase|abrirFormProducto|fbGuardarProducto|App 23844 y 7260. guardarProducto delega en fbGuardarProducto.|—|
|V4-27 P1|proveedores.actualizar-cotizacion|Mixto|cotizarProveedoresCloudRun|guardarCandidatosSegurosActualizador|App 18177,22941. Cotización por servicio y persistencia de candidatos o variaciones pendientes.|—|
|V4-48 P1|catalogo.consultar-stock-interno|Local|stockOperativoProducto|—|render revisa disponibilidad desde el lector de Compras sin generar otra petición.|—|
|V4-15 P1|kits.consultar-disponible|Local|calcularStockDisponibleKit|—|App 1372-1389. Calcula por componentes con saldo operativo.|—|
|V4-48 P1|catalogo.seleccionar-productos|Local|productosVisiblesCatalogo|agregarAlCarritoCatalogo|App 23487. Selección en Map por fbKey y renderCarritoCatalogo.|—|
|V4-12 P0|productos.consultar-stock-oficina|Servidor|list|—|Adapter 89. request listar y combinación con catálogo local.|—|
|V4-13 P0|productos.ajustar-stock-oficina|Servidor|list|save|Adapter 102-116. submit envía ajustar con ID y hash mediante recovery.execute.|—|
|V4-12 P0|productos.consultar-procedencia-stock|Mixto|provenance|—|Adapter 62. historial por servicio y compras vinculadas por fbGet.|—|
|V4-13 P0|productos.registrar-recuento|Firebase|open|recountTracked|inventory-count 44, operational-writes 149. Original y espejo se contrastan en el SDK.|—|
|V4-50 P1|distribuidora.editar-producto|Firebase|detail|saveProduct|Líneas 59-69,114. Ficha y actualización multipath con fbUpdate.|—|
|V4-50 P1|distribuidora.consultar-listas|Firebase|mount|—|SVUserDirectory.read y suscripción fbOnValue. listSavings calcula localmente.|—|
|V4-26 P1|proveedores.guardar-lote|Firebase|plan|batch|Líneas 10,33. plan valida entradas y batch envía un fbUpdate.|—|
|V4-49 P1|catalogo.promociones|Firebase|mount|saveAction|mount suscribe sv_catalogo_ofertas y protege el envío del formulario con saveAction y fbSet.|—|
|V4-49 P1|catalogo.publicar-proyeccion|Firebase|project|syncProduct|Líneas 12-29. project construye proyección y syncProduct publica con fbUpdate.|—|
|V4-49 P1|catalogo.solicitudes|Firebase|mount|fbUpdate|Líneas 99-127. Suscripción a solicitudes, verificación de lista y actualización desde host.onclick.|—|
|V4-14 P1|productos.importar-url|Mixto|completarProductoDesdeUrl|—|Líneas 23,241,282. Consulta directa Compras Paraguay o servicio /cotizar. Sólo completa el formulario.|—|

## Backend

|Caso|Operación|Vía|Lectura|Escritura|Evidencia|Condición o bloqueo|
|---|---|---|---|---|---|---|
|V4-01 P0|presupuesto.guardar|Mixto|SVCommercialOwnership.prepare|pptoPersistirGuardar|app:48552 prepara titularidad, tryBudget o SVGuardedWrites.save con revisión.|—|
|V4-01 P0|presupuesto.eliminar|Mixto|—|pptoPersistirEliminar|app:48618 SVGuardedWrites.removeRecord y confirmDelete con contexto vigente.|—|
|V4-03 P0|venta.guardar|Mixto|SVCommercialOwnership.prepare|ventasPagosPersistirGuardarVenta|app:7862 trySale o SVSaleWriter.save. sale-writer:145 prepara la base de edición.|—|
|V4-05 P0|detalle.comision|Mixto|read|guardarComisionManualVenta|app:47262 y 47358 _generarComisionVentaAtomica coordina venta, cuenta, gasto y control. labor-writes.js:208-225 lee originales por SDK antes de enviar el comando al servidor.|—|
|V4-06 P0|cuentacorriente.guardar-pago|Servidor|—|_ccGuardarPagoAcotado|app:29310 registrarCobrosCanonicos delega en SVFinancialCommands.register por /cobranzas/operacion.|—|
|V4-10 P0|clientes.guardar|Mixto|SVClientAddressCoordinator.resolve|fbGuardarCliente|app:7098 y client-address-edit:157-195. Ficha, índice y grupo por atomic. Dirección vinculada vía prepareAddress, confirm y resolve. labor-writes.js:208-225 lee originales por SDK antes de enviar el comando al servidor.|Con OT afectadas exige coordinador y auditoría conjunta verificada.|
|V4-10 P0|clientes.eliminar|Mixto|SVLegacyClientDeleteV4.prepare|eliminarCliente|app:44194-44295 distingue desactivación de sede y baja bajo proveedor con recuperación.|La baja integral con respaldo sólo se demostró en laboratorio.|
|V4-28 P0|creditofiscal.eliminar-periodo|Firebase|—|cfEliminarPeriodo|app:37143 delega en factEliminarPeriodo:37073, transacción de comprobantesCompra con comparación previa.|—|
|V4-29 P0|facturas.eliminar-periodo|Firebase|—|fvEliminarPeriodo|app:37466 delega en factEliminarPeriodo:37073 para comprobantesVenta.|—|
|V4-29 P0|facturas.factura-externa|Mixto|fbGet|guardarFacturaExterna|app:10747-10900 verifica venta, vincula con fbRunTransaction y registra comprobante fiscal. app:10796 y 10883 fbGet y fbSet en comprobantesVenta.|El registro fiscal posterior puede fallar con la venta ya vinculada.|
|V4-03 P0|venta.confirmar-cambios|Mixto|SVStockPurchaseCosts.load|commit|sale-writer.v1.js:57-95 prepara costos y confirma según rama transaccional o SVLaborWrites.atomic.|—|
|V4-04 P1|venta.asignar-responsable|Servidor|—|assign|commercial-ownership.js:197 request a reasignar con revisión y titular anterior.|—|
|V4-02 P1|presupuesto.generar-enlace|Servidor|—|generate|proposal-share.js:24 solicita /api/proposal-shares.|—|
|V4-02 P1|presupuesto.revocar-enlace|Servidor|—|revoke|proposal-share.js:29 solicita /api/proposal-shares/revoke.|—|
|V4-02 P1|presupuesto.ver-propuesta|Servidor|load|—|proposal-share-viewer.js:25-33 consulta /api/proposal-shares/read.|—|
|V4-06 P0|cuentacorriente.ventas-pendientes|Firebase|allMembers|—|client-account-host.v1.js:223-226 lee reader.members con revisión y aplica pendingSales.|—|

## QA

|Caso|Operación|Vía|Lectura|Escritura|Evidencia|Condición o bloqueo|
|---|---|---|---|---|---|---|
|V4-18 P0|empleados.eliminar|Mixto|fbCargarEmpleados|eliminarEmpleado|app:44469 lectura SDK, 44491 SVLaborWrites.atomic con verificaciones y /laboral/escritura|—|
|V4-20 P1|vacaciones.guardar|Firebase|fbCargarVacaciones|guardarPeriodoVac|app:43211,43383 escucha y escritura fbUpdate o fbPush|—|
|V4-22 P0|gastos.guardar-completo|Mixto|fbCargarGastos|_guardarGastoCompletoAtomico|app:46575 edición y alta por SVFinancialCommands o SVLaborWrites.atomic con lecturas SDK|—|
|V4-22 P0|gastos.eliminar|Mixto|fbCargarGastos|_eliminarGastoAtomico|app:46697 atomic expense-removal con vínculos y guardia laboral|—|
|V4-23 P0|gastos.pagar|Servidor|fbCargarGastos|confirmarPagoGasto|app:47468 SVBonusPayments.pay modo expense, /laboral/gastos/pagar|—|
|V4-23 P0|gastos.reembolsar|Servidor|fbCargarGastos|pay|financial-forms-host: pay con reimbursement=true, bonus-payment:28 /laboral/gastos/reembolsar|—|
|V4-23 P0|gastos.corregir-pago|Servidor|fbCargarGastos|guardarEdicionPagoGasto|app:47654 SVBonusPayments.adjust /laboral/gastos/corregir-pago|—|
|V4-24 P0|caja.guardar|Firebase|fbCargarCaja|_cajaGuardarCierreAtomico|app:33031 prepara intento local, 33057 cierre y 33154 _registrarMovimientoCajaAtomico por transacción del día|—|
|V4-25 P0|ctaemp.consultar|Firebase|cargarCtaEmp|—|app:33729 fbOnValue por empleado|—|
|V4-25 P0|ctaemp.guardar|Mixto|cargarCtaEmp|_guardarMovimientoEmpleado|app:34715 y 34647 movimiento vinculado con gasto por escritura laboral|—|
|V4-25 P0|ctaemp.eliminar|Mixto|cargarCtaEmp|eliminarMovEmp|app:34966 fbGet y fbRemove interceptado por labor-writes:152|Revisar vigencia del movimiento después de confirmar|
|V4-39 P1|informes.guardar|Firebase|fbCargarInformes|guardarInforme|app:44628 svPostventaPersistir:32460 usa fbRunTransaction por informe|—|
|V4-59 P1|dashboard.horas-personales|Servidor|load|—|load:145 /laboral/horas-propias|—|
|V4-60 P1|proyectos.presentacion|Mixto|open|exportPdf|open prepara la vista y exportPdf:61 solicita /presupuestos/presentacion-proyecto|—|
|V4-61 P1|asistente.dictado|Externo|finish|—|finish prepara audio y solicita /transcribe, sin persistencia comercial|—|
|V4-61 P1|asistente.aprendizaje|Mixto|load|teach|load:24 fbGet de sv_ia_reglas y runTeaching:66 /learn|—|
|V4-19 P1|empleados.revisar-liquidacion|Firebase|readMonth|—|readMonth:97 REST Firebase GET de sisventas/haberes por empleado y mes|—|

## Seguridad

|Caso|Operación|Vía|Lectura|Escritura|Evidencia|Condición o bloqueo|
|---|---|---|---|---|---|---|
|V4-21 P0|usuarios.guardar|Mixto|fbCargarUsuarios|guardarUsuarioConAccesoChat|app.v4.0.0.js:6383,31051-31068 directorio protegido y alta Auth. chat-access.js:134-149 actualiza ficha, rol y directorio por fbUpdate.|El alta Auth y la actualización multipath son pasos distintos.|
|V4-35 P0|agenda.guardar|Mixto|fbCargarAgenda|agGuardarEvento|agenda-controller.js:181 y 67 crea con createRecord. app.v4.0.0.js:40146 transacción. labor-writes.js:8,275 intercepta Agenda.|La transacción interceptada requiere el escritor laboral.|
|V4-36 P1|agenda.reprogramar|Firebase|load|agGuardarReprogramacion|agenda-controller.js:213 y app.v4.0.0.js:40000 usan SVOTFields.load/save para programación. ot-fields-direct.js:6-16 usa SDK.|—|
|V4-37 P1|agenda.eliminar|Mixto|fbCargarAgenda|agEliminarEvento|agenda-controller.js:205,228 conserva el flujo original sin acción explícita. app.v4.0.0.js:40166 coteja el evento. guarded-writes.js:105-122.|Depende del montaje de la transacción y del permiso vigente. No inferir autorización del botón.|
|V4-42 P1|notificaciones.consultar|Mixto|obtenerNotificacionesSisVentas|—|app.v4.0.0.js:14594 calcula avisos locales. notifications.js:54,221-237 sincroniza estado por usuario con fbOnValue.|—|
|V4-44 P0|configuracion.consultar|Firebase|cargarConfigGeneral|—|app.v4.0.0.js:31351 lee empresa, tipoCambio y preferencias con fbGet.|—|
|V4-44 P0|configuracion.guardar|Firebase|cargarConfigGeneral|guardarPreferenciasSistema|app.v4.0.0.js:31227-31260 controla vigencia y actualiza config/preferencias.|—|
|V4-44 P0|configuracion.roles|Firebase|cargarPermisosRoles|guardarPermisosRoles|app.v4.0.0.js:26578,26817-26852. SVPermissionIndex.build y svTransaccionConEstadoActual.|—|
|V4-46 P1|procesos.consultar|Firebase|_svCargaOperacion_ejecutarActualizadorMasivoBiosegur|—|app.v4.0.0.js:21571-21590 escucha procesos/cotizador por jobId. Limpieza condicional en 21877.|Sólo progreso embebido en Actualizador.|
|V4-47 P1|tareas.consultar|Local|—|—|domain-read-policy.js registra el dominio tareas. El filtro de Agenda no monta un lector propio.|Sin lector ni pantalla independiente. Sólo política local.|
|V4-45 P1|configuracion.actualizar-dolar|Mixto|decode|refresh|dollar-refresh.v1.js:23-24,61,77-80,99 consulta DolarAPI y confirma por transacción RTDB.|—|
|V4-42 P1|notificaciones.modificar-chat|Servidor|—|modify|chat-security.js:3-8 envía POST autenticado a /chat/mensaje.|—|
|V4-58 P0|sesion.verificar-pendiente|Mixto|check|—|labor-write-recovery.js:34,134-157 recupera el pendiente local y consulta /laboral/operacion por identificador.|—|
|V4-42 P1|notificaciones.enviar-mensaje|Firebase|listenHeaders|send|chat-read-model.js:22-26,34. Actualización conjunta del cuerpo y encabezado.|—|
|V4-42 P1|notificaciones.marcar-leido|Firebase|listenHeaders|markRead|chat-read-model.js:28-31,34. Valida canal y actualiza claves por SDK.|—|
|V4-42 P1|notificaciones.limpiar-chat|Firebase|listenHeaders|clear|chat-read-model.js:33-38. Retira cuerpo y cabecera en un fbUpdate.|—|
|V4-43 P1|notificaciones.preferencias-push|Mixto|refreshUi|openSettings|push-notifications.js:71,118,160,212,237. El formulario llama a registerDevice o unregisterDevice con preferencias locales y servicio externo.|Requiere soporte del navegador, permiso del titular y servicio push.|
|V4-58 P0|sesion.diagnostico|Servidor|diagnoseLocalServer|—|session-recovery.js:24-32. Sonda HTTP local sin credenciales.|Sólo diagnóstico del servidor local.|

## Integración

|Caso|Operación|Vía|Lectura|Escritura|Evidencia|Condición o bloqueo|
|---|---|---|---|---|---|---|
|V4-07 P1|ordentrabajo.guardar|Mixto|fbCargarOTs|otPersistirGuardar|app.v4.0.0.js 9029, 9110-9124. Alta por push y edición por update. firebase.js 237-243 instala el escritor de listas antes del laboral. operational-writes.js 18 comprueba prepareOT y coordina según modo.|—|
|V4-07 P1|ordentrabajo.checklist|Firebase|load|otGuardarChecklistDirecto|app.v4.0.0.js 54311 invoca SVOTChecklist.save. firebase.js 230 inyecta SDK. ot-checklist-direct.js 24-46 lee, actualiza y relee el estado puntual.|—|
|V4-08 P1|ordentrabajo.firma|Mixto|readFresh|firmaGuardarEnOT|app.v4.0.0.js 52966 y 52932-52962. firmaPersistirConAcuse llama otPersistirActualizar y ante acuse incierto coteja OT e identidad mediante refreshAccess y readFresh. operational-writes.js 18 decide coordinación.|—|
|V4-08 P1|ordentrabajo.firma-tecnico|Mixto|readFresh|firmaTecnicoGuardarEnOT|app.v4.0.0.js 53149 y 52932-52962. firmaPersistirConAcuse llama otPersistirActualizar y ante acuse incierto coteja OT e identidad mediante refreshAccess y readFresh. operational-writes.js 18 decide coordinación.|—|
|V4-30 P1|garantias.guardar|Firebase|fbCargarGarantias|guardarGarantia|app.v4.0.0.js 36753-36762 y 32482-32499. Clave determinista y transacción puntual. labor-writes.js 8,275 no intercepta garantias, hash es local.|—|
|V4-31 P1|soporte.crear|Mixto|spCargar|spGuardarNuevo|app.v4.0.0.js 38426-38461. Lee el intento por clave, sube evidencia y hace fbPush a reclamos. labor-writes.js 8,153-158 intercepta el alta.|—|
|V4-31 P1|soporte.vincular|Mixto|spRepararVinculoOT|_guardarVinculoReclamoExistente|app.v4.0.0.js 38892-38943. Completa ventas autorizadas y actualiza rutas vinculadas con fbUpdate. labor-writes.js 145-150 y operational-writes.js 18 deciden el envío.|—|
|V4-32 P0|soporte.cerrar-visita|Mixto|atomic|spCerrarReclamoRespetandoVenta|app.v4.0.0.js 44788-44830 y 44919. SVLaborWrites.atomic lee reclamo, venta y OT, comprueba vínculos y envía cambios del reclamo con hashes. labor-writes.js 208-239.|—|
|V4-34 P0|remitos.guardar|Mixto|fbCargarRemitos|guardarRemito|app.v4.0.0.js 39411-39416 y 39563. El formulario invoca SVManualDeliveryWriter.save. manual-delivery-writer.v1.js 21-28,75 recupera por clave y usa fbRunTransaction interceptada por labor-writes.js 275.|—|
|V4-38 P1|servicios.guardar|Firebase|fbCargarServicios|guardarServicio|app.v4.0.0.js 29476,39283-39316,39445. guardarRegistroSimple conserva referencia y compara confirmación. servicios queda fuera de watched en labor-writes.js 8,275.|—|
|V4-40 P1|equipos.guardar|Mixto|fbCargarEquipos|guardarEquipo|app.v4.0.0.js 32621-32636,32675-32687. Alta con serie usa equipment-create-session.js 35,44-60 y createEquipment de labor-writes.js 198. Ediciones y altas sin serie usan svPostventaPersistir.|—|
|V4-41 P1|relevamientos.guardar|Firebase|list|save|surveys.js 136-168. guardarConResumen compara detalle y resumen y actualiza juntos si están configurados. En modo simple usa set. labor-writes.js 145-148 deja esas rutas en el SDK.|—|
|V4-33 P1|soporte.note|Mixto|spCargar|spAgregarNota|app.v4.0.0.js 38639-38660. spConfirmarCambio 38164-38173 compara el original en fbRunTransaction. labor-writes.js 275 intercepta reclamos. Relee por clave ante duda.|La pantalla usa la transacción laboral. El adaptador condicional requiere un proveedor instalado antes de sustituirla.|
|V4-33 P1|soporte.diagnose|Mixto|spCargar|spCambiarEstado|app.v4.0.0.js 38609,38682-38697. El paso a diagnostico agrega historial con spConfirmarCambio 38164-38173, por labor-writes.js 275.|La pantalla usa la transacción laboral. El adaptador condicional requiere un proveedor instalado antes de sustituirla.|
|V4-33 P1|soporte.remote-close|Mixto|spCargar|spResolverRemoto|app.v4.0.0.js 38728-38729. spCambiarEstado registra cierre remoto e historial con spConfirmarCambio 38164-38173. labor-writes.js 275 intercepta la transacción.|La pantalla usa la transacción laboral. El adaptador condicional requiere un proveedor instalado antes de sustituirla.|
|V4-32 P0|soporte.close-unresolved|Mixto|spCerrarSinResolver|closeUnresolvedClaim|app.v4.0.0.js 38737-38784 lee y verifica el reclamo. financial-commands.js 152-168 envía mode close-unresolved a /comerciales/reclamos/eliminar y exige closedUnresolved.|El adaptador alternativo exige readDerived y compareWithCoverage. Se mantiene el comando coordinado con revisión del inverso.|
|V4-31 P1|soporte.guardar-ticket|Mixto|fbCargarTickets|guardarTicket|app.v4.0.0.js 39279-39316 y 39547. guardarRegistroSimple usa fbRunTransaction por clave. labor-writes.js 8,161-175,275 intercepta tickets y compara el original.|—|
|V4-07 P1|ordentrabajo.guardar-nota|Mixto|fbCargarOTs|otPersistirNota|app.v4.0.0.js 53527-53542. labor-writes.js 246-264 verifica id y nota mediante writeOTNote. La ruta directa sólo aplica si el escritor coordinado no está instalado.|—|
|V4-09 P0|ordentrabajo.entrega-manual|Mixto|recover|save|app.v4.0.0.js 39377-39416 y manual-delivery-writer.v1.js 21-28,44-75. Es el mismo remito manual de remitos.guardar. Usa transacción laboral y recuperación por base y usuario.|No hay movimiento de inventario en este alias. Para entrega física usar ordentrabajo.delivery con custodia y remito propios.|
