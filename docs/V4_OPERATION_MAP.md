# Registro de operaciones de SisVentas v4

Versión de desarrollo v4.0.0. Generado con `node scripts/v4-operation-map.cjs`. La tabla deriva del único registro UMD.

El lector indica el punto de consulta, preparación o presentación. El escritor indica la función de entrada que solicita un cambio. Las referencias apuntan a declaraciones y no demuestran ejecución ni autorización. Las dependencias son dominios, servicios o puertos relevantes. No forman una lista de permisos.

Local describe la presentación con datos en memoria. Firebase y server identifican el canal observado o previsto para un adaptador pendiente. External conserva la integración externa. Mixed incluye rutas alternativas y flujos cuyo canal final falta resolver. Un guion indica que no se catalogó ese extremo.

Mapped identifica una ruta localizada. Pending requiere verificar el enlace, el transporte o la recuperación. Ningún estado habilita escrituras. Mantener operaciones privilegiadas y proveedores externos en sus servicios. El motor resuelve los enlaces explícitamente y conserva la confirmación de cada operación.

La [revisión por operación](V4_OPERATION_REVIEWS.md) distingue la vía observada del canal previsto para los casos pendientes. Consultá allí las condiciones de uso y el equipo responsable antes de decidir una activación.

## Cobertura

Se relevaron 183 entradas en 45 grupos, incluidos los 44 módulos de permisos y sesión. El conteo mide entradas inventariadas. La cobertura funcional completa sigue pendiente.

|Módulo|Entradas|Con escritor|Pendientes|
|---|---:|---:|---:|
|actualizadorprecios|2|1|guardar-url|
|agenda|4|3|guardar, reprogramar, eliminar|
|asistente|3|1|dictado, aprendizaje|
|balancecompra|12|10|save-materials, confirm, close-purchase, discard-preparation, joint-split, materialize-split, recover-journal, save-draft, discard-draft, close-exterior-purchase, cancelar-preparacion|
|caja|2|1|guardar|
|catalogo|6|3|consultar-stock-interno, seleccionar-productos, promociones, publicar-proyeccion, solicitudes|
|clientes|3|2|guardar, eliminar|
|cobranzas|3|2|—|
|comisiones|2|1|—|
|configuracion|4|3|consultar, guardar, roles, actualizar-dolar|
|creditofiscal|2|1|eliminar-periodo|
|ctaemp|3|2|consultar, guardar, eliminar|
|cuentacorriente|3|1|guardar-pago, ventas-pendientes|
|dashboard|2|0|horas-personales|
|detalle|2|1|comision|
|distribuidora|4|2|editar-producto, consultar-listas|
|empleados|5|3|eliminar, revisar-liquidacion|
|equipos|2|1|guardar|
|estadisticas|1|0|—|
|facturas|5|4|eliminar-periodo, factura-externa|
|garantias|2|1|guardar|
|gastos|8|6|guardar-completo, eliminar, pagar, reembolsar, corregir-pago|
|informes|2|1|guardar|
|kits|4|2|consultar, guardar, eliminar, consultar-disponible|
|notificaciones|6|4|consultar, modificar-chat, enviar-mensaje, marcar-leido, limpiar-chat, preferencias-push|
|ordenes|11|8|manual-order, edit-order, order-status, order-reconcile, recover-journal, receipt, desvincular, analizar-pdf|
|ordentrabajo|15|14|guardar, checklist, firma, firma-tecnico, guardar-nota, entrega-manual|
|presupuesto|6|4|guardar, eliminar, generar-enlace, revocar-enlace, ver-propuesta|
|procesos|1|0|consultar|
|productos|10|5|guardar, eliminar, consultar-stock, editar-ficha, consultar-stock-oficina, ajustar-stock-oficina, consultar-procedencia-stock, registrar-recuento, importar-url|
|proveedores|6|4|guardar, eliminar, actualizar-cotizacion, guardar-lote|
|proyectos|4|3|presentacion|
|relevamientos|2|1|guardar|
|remitos|2|1|guardar|
|rentabilidad|1|0|—|
|reportes|1|0|—|
|servicios|2|1|guardar|
|sesion|4|2|verificar-pendiente, diagnostico|
|soporte|11|10|crear, vincular, cerrar-visita, note, diagnose, remote-close, close-unresolved, guardar-ticket|
|tablero|1|0|—|
|tareas|1|0|consultar|
|tesoreria|1|0|—|
|usuarios|4|2|guardar|
|vacaciones|2|1|guardar|
|venta|6|5|guardar, confirmar-cambios, asignar-responsable|

## Dependencias por módulo

Los nombres de las acciones coinciden con el registro. Las columnas muestran el transporte identificado en el código. Una ruta mixta puede usar el servidor según el caso. La clasificación por sí sola no demuestra tráfico real. Las acciones locales pueden usar datos cargados antes.

|Módulo|Servidor propio|Mixto o pendiente de distinguir|Servicio externo|Firebase|Local|
|---|---|---|---|---|---|
|actualizadorprecios|—|—|—|guardar-url|consultar|
|agenda|—|eliminar, guardar|—|consultar, reprogramar|—|
|asistente|—|aprendizaje|dictado|—|consultar|
|balancecompra|—|close-exterior-purchase, close-purchase, confirm, discard-preparation, joint-split, materialize-split, recover-journal, save-materials|—|cancelar-preparacion, discard-draft, save-draft|consultar|
|caja|—|—|—|consultar, guardar|—|
|catalogo|—|—|—|promociones, publicar-proyeccion, solicitudes|consultar, consultar-stock-interno, seleccionar-productos|
|clientes|—|eliminar, guardar|—|consultar|—|
|cobranzas|anular, registrar|—|—|consultar|—|
|comisiones|generar|—|—|—|consultar|
|configuracion|—|actualizar-dolar|—|consultar, guardar, roles|—|
|creditofiscal|—|eliminar-periodo|—|—|consultar|
|ctaemp|—|eliminar, guardar|—|consultar|—|
|cuentacorriente|guardar-pago|—|—|ventas-pendientes|consultar|
|dashboard|horas-personales|—|—|—|consultar|
|detalle|—|comision|—|—|consultar|
|distribuidora|consultar, emitir-comprobante|—|—|consultar-listas, editar-producto|—|
|empleados|—|ajustar-bonificacion, eliminar, pagar-bonificacion|—|consultar, revisar-liquidacion|—|
|equipos|—|guardar|—|consultar|—|
|estadisticas|—|—|—|—|consultar|
|facturas|—|eliminar-periodo, factura-externa|emitir, probar-arca|—|consultar|
|garantias|—|—|—|consultar, guardar|—|
|gastos|corregir-pago, crear-administrativo, editar-administrativo, pagar, reembolsar|eliminar, guardar-completo|—|consultar|—|
|informes|—|—|—|consultar, guardar|—|
|kits|—|—|—|consultar, eliminar, guardar|consultar-disponible|
|notificaciones|modificar-chat|consultar, preferencias-push|—|enviar-mensaje, limpiar-chat, marcar-leido|—|
|ordenes|—|edit-order, manual-order, order-cancel-received, order-delete, order-reconcile, order-status, receipt, recover-journal|analizar-pdf|consultar|desvincular|
|ordentrabajo|archivar, close, conservar-vinculo, corregir-producto, crear-desde-venta|custody, delivery, entrega-manual, firma, firma-tecnico, guardar, guardar-nota, return|—|checklist, consultar|—|
|presupuesto|generar-enlace, revocar-enlace, ver-propuesta|eliminar, guardar|—|consultar|—|
|procesos|—|—|—|consultar|—|
|productos|ajustar-stock-oficina, consultar-stock-oficina|consultar-procedencia-stock, importar-url|—|consultar, editar-ficha, eliminar, guardar, registrar-recuento|consultar-stock|
|proveedores|—|actualizar-cotizacion|—|consultar, eliminar, guardar, guardar-lote|consultar-disponibilidad|
|proyectos|consultar, modificar, subir-foto|presentacion|—|—|—|
|relevamientos|—|—|—|guardar|consultar|
|remitos|—|guardar|—|consultar|—|
|rentabilidad|—|—|—|—|consultar|
|reportes|—|—|—|—|consultar|
|servicios|—|—|—|consultar, guardar|—|
|sesion|diagnostico, verificar-pendiente|cerrar, iniciar|—|—|—|
|soporte|desvincular, eliminar|cerrar-visita, close-unresolved, crear, diagnose, guardar-ticket, note, remote-close, vincular|—|—|consultar|
|tablero|—|—|—|—|consultar|
|tareas|—|—|—|—|consultar|
|tesoreria|—|—|—|—|consultar|
|usuarios|administrar-acceso, directorio|guardar|—|consultar|—|
|vacaciones|—|—|—|consultar, guardar|—|
|venta|asignar-responsable, eliminar, preparar-eliminacion|confirmar-cambios, guardar|—|consultar|—|
|**Total**|35|64|4|56|24|

## Operaciones

|ID|Lector o vista|Escritor|Canal|Dependencias|Estado|
|---|---|---|---|---|---|
|actualizadorprecios.consultar|[renderModuloActualizadorPrecios](../js/app.v4.0.0.js#L19753)|—|local|productos, proveedores|mapped|
|actualizadorprecios.guardar-url|[renderModuloActualizadorPrecios](../js/app.v4.0.0.js#L19753)|[guardarUrlDesdeRevisionPrecios](../js/app.v4.0.0.js#L19029)|firebase|productos, proveedores|pending|
|agenda.consultar|[fbCargarAgenda](../js/app.v4.0.0.js#L40697)|—|firebase|agenda|mapped|
|agenda.eliminar|[fbCargarAgenda](../js/app.v4.0.0.js#L40697)|[agEliminarEvento](../js/app.v4.0.0.js#L41250)|mixed|agenda|pending|
|agenda.guardar|[fbCargarAgenda](../js/app.v4.0.0.js#L40697)|[agGuardarEvento](../js/app.v4.0.0.js#L41167)|mixed|agenda|pending|
|agenda.reprogramar|[fbCargarAgenda](../js/app.v4.0.0.js#L40697)|[agGuardarReprogramacion](../js/app.v4.0.0.js#L41084)|firebase|agenda|pending|
|asistente.aprendizaje|—|[teach](../js/modules/ai-learning.js#L86)|mixed|IA|pending|
|asistente.consultar|[renderProductosAsistente](../js/app.v4.0.0.js#L43947)|—|local|productos, categorias|mapped|
|asistente.dictado|[text](../js/modules/ai-dictation.js#L29)|—|external|audio|pending|
|balancecompra.cancelar-preparacion|[plan](../js/core/purchase-exterior-ports.v1.js#L18) · [plan](../js/core/purchase-exterior-review.v1.js#L53)|—|firebase|listas_materiales, compras_resumen, ordenes, Graph|pending|
|balancecompra.close-exterior-purchase|[captureExteriorDraft](../js/modules/purchase-orders.js#L898)|[runExteriorDirect](../js/modules/purchase-orders.js#L906)|mixed|listas_materiales, ordenes|pending|
|balancecompra.close-purchase|[detail](../js/modules/purchase-orders.js#L683)|[commercialRun](../js/modules/purchase-orders.js#L20)|mixed|listas_materiales, ventas, ordenes|pending|
|balancecompra.confirm|[detail](../js/modules/purchase-orders.js#L683)|[commercialRun](../js/modules/purchase-orders.js#L20)|mixed|listas_materiales, ventas, ordenes|pending|
|balancecompra.consultar|[renderBalanceCompra](../js/app.v4.0.0.js#L12554)|—|local|listas_materiales, ordenes|mapped|
|balancecompra.discard-draft|[captureExteriorDraft](../js/modules/purchase-orders.js#L898)|[runExteriorDirect](../js/modules/purchase-orders.js#L906)|firebase|listas_materiales, ordenes|pending|
|balancecompra.discard-preparation|[detail](../js/modules/purchase-orders.js#L683)|[commercialRun](../js/modules/purchase-orders.js#L20)|mixed|listas_materiales, ventas, ordenes|pending|
|balancecompra.joint-split|[detail](../js/modules/purchase-orders.js#L683)|[commercialRun](../js/modules/purchase-orders.js#L20)|mixed|listas_materiales, ventas, ordenes|pending|
|balancecompra.materialize-split|[detail](../js/modules/purchase-orders.js#L683)|[commercialRun](../js/modules/purchase-orders.js#L20)|mixed|listas_materiales, ventas, ordenes|pending|
|balancecompra.recover-journal|[detail](../js/modules/purchase-orders.js#L683)|[commercialRun](../js/modules/purchase-orders.js#L20)|mixed|listas_materiales, ventas, ordenes|pending|
|balancecompra.save-draft|[captureExteriorDraft](../js/modules/purchase-orders.js#L898)|[runExteriorDirect](../js/modules/purchase-orders.js#L906)|firebase|listas_materiales, ordenes|pending|
|balancecompra.save-materials|[detail](../js/modules/purchase-orders.js#L683)|[commercialRun](../js/modules/purchase-orders.js#L20)|mixed|listas_materiales, ventas, ordenes|pending|
|caja.consultar|[fbCargarCaja](../js/app.v4.0.0.js#L29952)|—|firebase|caja|mapped|
|caja.guardar|[fbCargarCaja](../js/app.v4.0.0.js#L29952)|[_cajaGuardarIntento](../js/app.v4.0.0.js#L33580)|firebase|caja|pending|
|catalogo.consultar|[renderCatalogo](../js/app.v4.0.0.js#L23953)|—|local|productos, categorias|mapped|
|catalogo.consultar-stock-interno|[stockOperativoProducto](../js/app.v4.0.0.js#L2588)|—|local|inventario_operativo|pending|
|catalogo.promociones|—|[saveAction](../js/modules/catalog-promotions-config.js#L3)|firebase|productos|pending|
|catalogo.publicar-proyeccion|[project](../js/modules/public-catalog-share.js#L12)|[syncProduct](../js/modules/public-catalog-share.js#L22)|firebase|productos|pending|
|catalogo.seleccionar-productos|[render](../js/modules/catalog-cart-review.js#L47)|[action](../js/modules/catalog-cart-review.js#L58)|local|productos|pending|
|catalogo.solicitudes|[loadPhotos](../js/modules/public-catalog-requests.js#L89)|—|firebase|productos|pending|
|clientes.consultar|[fbCargarClientes](../js/app.v4.0.0.js#L7106)|—|firebase|clientes|mapped|
|clientes.eliminar|[fbCargarClientes](../js/app.v4.0.0.js#L7106)|[eliminarCliente](../js/app.v4.0.0.js#L45398)|mixed|clientes, clientes_unificados, clientes_unificados_indice, ventas, presupuestos, ordenes_trabajo, ordenesTrabajo, pagos, cuentas, paginas, relaciones, comprobante|pending|
|clientes.guardar|[fbCargarClientes](../js/app.v4.0.0.js#L7106)|[fbGuardarCliente](../js/app.v4.0.0.js#L7256)|mixed|clientes|pending|
|cobranzas.anular|[fbCargarPagos](../js/app.v4.0.0.js#L29087)|[annul](../js/core/financial-commands.js#L179)|server|pagos, ventas, /cobranzas/operacion|mapped|
|cobranzas.consultar|[fbCargarPagos](../js/app.v4.0.0.js#L29087)|—|firebase|pagos, ventas|mapped|
|cobranzas.registrar|[fbCargarPagos](../js/app.v4.0.0.js#L29087)|[register](../js/core/financial-commands.js#L178)|server|pagos, ventas, /cobranzas/operacion|mapped|
|comisiones.consultar|[renderModuloComisiones](../js/app.v4.0.0.js#L12471)|—|local|ventas, pagos, config/comisionesEmpleados|mapped|
|comisiones.generar|[snapshotCosts](../js/core/commission-generation.js#L4)|[generate](../js/core/commission-generation.js#L51)|server|ventas, comisiones_generacion|mapped|
|configuracion.actualizar-dolar|[decode](../js/core/dollar-refresh.v1.js#L27)|[refresh](../js/core/dollar-refresh.v1.js#L49)|mixed|dolarHistorico|pending|
|configuracion.consultar|[cargarConfigGeneral](../js/app.v4.0.0.js#L31890)|—|firebase|config|pending|
|configuracion.guardar|[cargarConfigGeneral](../js/app.v4.0.0.js#L31890)|[guardarPreferenciasSistema](../js/app.v4.0.0.js#L31697)|firebase|config|pending|
|configuracion.roles|[cargarConfigGeneral](../js/app.v4.0.0.js#L31890)|[guardarPermisosRoles](../js/app.v4.0.0.js#L27143)|firebase|config|pending|
|creditofiscal.consultar|[cfRenderTodo](../js/app.v4.0.0.js#L38022)|—|local|comprobantesCompra|mapped|
|creditofiscal.eliminar-periodo|[cfRenderTodo](../js/app.v4.0.0.js#L38022)|[cfEliminarPeriodo](../js/app.v4.0.0.js#L38015)|mixed|comprobantesCompra|pending|
|ctaemp.consultar|[cargarCtaEmp](../js/app.v4.0.0.js#L34278)|—|firebase|empleados, haberes|pending|
|ctaemp.eliminar|[cargarCtaEmp](../js/app.v4.0.0.js#L34278)|[eliminarMovEmp](../js/app.v4.0.0.js#L35537)|mixed|empleados, haberes|pending|
|ctaemp.guardar|[cargarCtaEmp](../js/app.v4.0.0.js#L34278)|[_guardarMovimientoEmpleado](../js/app.v4.0.0.js#L35274)|mixed|empleados, haberes|pending|
|cuentacorriente.consultar|[renderTablaCuentaCorriente](../js/app.v4.0.0.js#L28964)|—|local|clientes, ventas, pagos|mapped|
|cuentacorriente.guardar-pago|[renderTablaCuentaCorriente](../js/app.v4.0.0.js#L28964)|[_ccGuardarPagoAcotado](../js/app.v4.0.0.js#L29726)|server|clientes, ventas, pagos|pending|
|cuentacorriente.ventas-pendientes|[pendingSales](../js/modules/client-account-host.v1.js#L246)|—|firebase|ventas, pagos|pending|
|dashboard.consultar|[renderKPIsDashboard](../js/app.v4.0.0.js#L57225)|—|local|ventas, pagos, ordenesTrabajo|mapped|
|dashboard.horas-personales|[load](../js/core/dashboard-personal-hours.v1.js#L145)|—|server|empleados|pending|
|detalle.comision|[renderDetalleVenta](../js/app.v4.0.0.js#L58762)|[guardarComisionManualVenta](../js/app.v4.0.0.js#L48511)|mixed|ventas, pagos|pending|
|detalle.consultar|[renderDetalleVenta](../js/app.v4.0.0.js#L58762)|—|local|ventas, pagos|mapped|
|distribuidora.consultar|[request](../js/modules/distributor-documents.js#L155)|—|server|/distribuidora/comprobantes|mapped|
|distribuidora.consultar-listas|[render](../js/modules/distribuidora-sales-balance.js#L11)|—|firebase|listas_materiales|pending|
|distribuidora.editar-producto|[detail](../js/modules/distribuidora-access.js#L114)|[saveProduct](../js/modules/distribuidora-access.js#L59)|firebase|productos, sv_distribuidora|pending|
|distribuidora.emitir-comprobante|[request](../js/modules/distributor-documents.js#L155)|[request](../js/modules/distributor-documents.js#L155)|server|/distribuidora/comprobantes|mapped|
|empleados.ajustar-bonificacion|[fbCargarGastos](../js/app.v4.0.0.js#L46544)|[adjust](../js/core/bonus-payment.v1.js#L41)|mixed|gastos, empleados|mapped|
|empleados.consultar|[fbCargarEmpleados](../js/app.v4.0.0.js#L4677)|—|firebase|empleados, haberes|mapped|
|empleados.eliminar|[fbCargarEmpleados](../js/app.v4.0.0.js#L4677)|[eliminarEmpleado](../js/app.v4.0.0.js#L45718)|mixed|empleados, haberes|pending|
|empleados.pagar-bonificacion|[fbCargarGastos](../js/app.v4.0.0.js#L46544)|[pay](../js/core/bonus-payment.v1.js#L10)|mixed|gastos, empleados|mapped|
|empleados.revisar-liquidacion|[readMonth](../js/modules/payroll-pending-review.js#L97)|—|firebase|haberes|pending|
|equipos.consultar|[fbCargarEquipos](../js/app.v4.0.0.js#L32857)|—|firebase|equipos|mapped|
|equipos.guardar|[fbCargarEquipos](../js/app.v4.0.0.js#L32857)|[guardarEquipo](../js/app.v4.0.0.js#L33189)|mixed|equipos|pending|
|estadisticas.consultar|[renderEstadisticas](../js/app.v4.0.0.js#L29334)|—|local|ventas|mapped|
|facturas.consultar|[fvRenderTodo](../js/app.v4.0.0.js#L38321)|—|local|comprobantesVenta|mapped|
|facturas.eliminar-periodo|[fvRenderTodo](../js/app.v4.0.0.js#L38321)|[fvEliminarPeriodo](../js/app.v4.0.0.js#L38314)|mixed|comprobantesVenta|pending|
|facturas.emitir|[svAfCargar](../js/app.v4.0.0.js#L31823)|[confirmarEmisionFactura](../js/app.v4.0.0.js#L11495)|external|ARCA, comprobantesVenta|mapped|
|facturas.factura-externa|[svAfCargar](../js/app.v4.0.0.js#L31823)|[guardarFacturaExterna](../js/app.v4.0.0.js#L10945)|mixed|ARCA, comprobantesVenta|pending|
|facturas.probar-arca|[svAfCargar](../js/app.v4.0.0.js#L31823)|[svConexionEmisor](../js/app.v4.0.0.js#L31864)|external|ARCA, comprobantesVenta|mapped|
|garantias.consultar|[fbCargarGarantias](../js/app.v4.0.0.js#L40621)|—|firebase|garantias|mapped|
|garantias.guardar|[fbCargarGarantias](../js/app.v4.0.0.js#L40621)|[guardarGarantia](../js/app.v4.0.0.js#L37480)|firebase|garantias|pending|
|gastos.consultar|[fbCargarGastos](../js/app.v4.0.0.js#L46544)|—|firebase|gastos|mapped|
|gastos.corregir-pago|[fbCargarGastos](../js/app.v4.0.0.js#L46544)|[guardarEdicionPagoGasto](../js/app.v4.0.0.js#L48908)|server|gastos|pending|
|gastos.crear-administrativo|[fbCargarGastos](../js/app.v4.0.0.js#L46544)|[createExpense](../js/core/financial-commands.js#L180)|server|gastos, empleados|mapped|
|gastos.editar-administrativo|[fbCargarGastos](../js/app.v4.0.0.js#L46544)|[editExpense](../js/core/financial-commands.js#L185)|server|gastos, empleados|mapped|
|gastos.eliminar|[fbCargarGastos](../js/app.v4.0.0.js#L46544)|[_eliminarGastoAtomico](../js/app.v4.0.0.js#L47936)|mixed|gastos|pending|
|gastos.guardar-completo|[fbCargarGastos](../js/app.v4.0.0.js#L46544)|[_guardarGastoCompletoAtomico](../js/app.v4.0.0.js#L47824)|mixed|gastos|pending|
|gastos.pagar|[fbCargarGastos](../js/app.v4.0.0.js#L46544)|[confirmarPagoGasto](../js/app.v4.0.0.js#L48726)|server|gastos|pending|
|gastos.reembolsar|[fbCargarGastos](../js/app.v4.0.0.js#L46544)|—|server|gastos|pending|
|informes.consultar|[fbCargarInformes](../js/app.v4.0.0.js#L45768)|—|firebase|informes|mapped|
|informes.guardar|[fbCargarInformes](../js/app.v4.0.0.js#L45768)|[guardarInforme](../js/app.v4.0.0.js#L45877)|firebase|informes|pending|
|kits.consultar|[cargarKits](../js/app.v4.0.0.js#L1381)|—|firebase|kits, productos|pending|
|kits.consultar-disponible|[calcularStockDisponibleKit](../js/app.v4.0.0.js#L1479)|—|local|productos, inventario_operativo, kits|pending|
|kits.eliminar|[cargarKits](../js/app.v4.0.0.js#L1381)|[eliminarKit](../js/app.v4.0.0.js#L1801)|firebase|kits, productos|pending|
|kits.guardar|[cargarKits](../js/app.v4.0.0.js#L1381)|[guardarKit](../js/app.v4.0.0.js#L1750)|firebase|kits, productos|pending|
|notificaciones.consultar|[obtenerNotificacionesSisVentas](../js/app.v4.0.0.js#L14847)|—|mixed|notificaciones_estado, notif_leidas|pending|
|notificaciones.enviar-mensaje|[listenHeaders](../js/core/chat-read-model.js#L34)|[send](../js/core/chat-read-model.js#L22)|firebase|chat|pending|
|notificaciones.limpiar-chat|[listenHeaders](../js/core/chat-read-model.js#L34)|[clear](../js/core/chat-read-model.js#L33)|firebase|chat|pending|
|notificaciones.marcar-leido|[listenHeaders](../js/core/chat-read-model.js#L34)|[markRead](../js/core/chat-read-model.js#L28)|firebase|chat|pending|
|notificaciones.modificar-chat|—|[modify](../js/core/chat-security.js#L3)|server|chat|pending|
|notificaciones.preferencias-push|[refreshUi](../js/modules/push-notifications.js#L212)|—|mixed|push|pending|
|ordenes.analizar-pdf|[analyze](../js/modules/purchase-pdf-import.js#L67)|—|external|PDF|pending|
|ordenes.consultar|[fbCargarOrdenes](../js/app.v4.0.0.js#L32667)|—|firebase|ordenes, proveedores|mapped|
|ordenes.desvincular|[preview](../js/core/purchase-order-links.v1.js#L9)|—|local|ordenes, listas_materiales, ventas|pending|
|ordenes.edit-order|[detail](../js/modules/purchase-orders.js#L683)|[commercialRun](../js/modules/purchase-orders.js#L20)|mixed|ordenes, compras_resumen|pending|
|ordenes.manual-order|[detail](../js/modules/purchase-orders.js#L683)|[commercialRun](../js/modules/purchase-orders.js#L20)|mixed|ordenes, compras_resumen|pending|
|ordenes.order-cancel-received|[detail](../js/modules/purchase-orders.js#L683)|[cancelOrder](../js/core/financial-commands.js#L370)|mixed|ordenes, /compras/ordenes|mapped|
|ordenes.order-delete|[detail](../js/modules/purchase-orders.js#L683)|[deleteOrder](../js/core/financial-commands.js#L271)|mixed|ordenes, /compras/ordenes|mapped|
|ordenes.order-reconcile|[detail](../js/modules/purchase-orders.js#L683)|[commercialRun](../js/modules/purchase-orders.js#L20)|mixed|ordenes, compras_resumen|pending|
|ordenes.order-status|[detail](../js/modules/purchase-orders.js#L683)|[commercialRun](../js/modules/purchase-orders.js#L20)|mixed|ordenes, compras_resumen|pending|
|ordenes.receipt|[prepare](../js/modules/purchase-orders.js#L2329) · [prepare](../js/core/purchase-order-receipt-adapter.v1.js#L28)|[commit](../js/modules/purchase-orders.js#L2344) · [commit](../js/core/purchase-order-receipt-adapter.v1.js#L78)|mixed|ordenes, ventas, inventario_operativo, compras_resumen, compareAndUpdate|pending|
|ordenes.recover-journal|[detail](../js/modules/purchase-orders.js#L683)|[commercialRun](../js/modules/purchase-orders.js#L20)|mixed|ordenes, compras_resumen|pending|
|ordentrabajo.archivar|[prepareOTDelete](../js/core/financial-commands.js#L285)|[deletePreparedOT](../js/core/financial-commands.js#L318)|server|ordenesTrabajo, ventas, /operaciones/ot|mapped|
|ordentrabajo.checklist|[fbCargarOTs](../js/app.v4.0.0.js#L9270)|[otGuardarChecklistDirecto](../js/app.v4.0.0.js#L55791)|firebase|ordenesTrabajo, productos|pending|
|ordentrabajo.close|[prepare](../js/modules/ot-lifecycle.js#L57)|[save](../js/modules/ot-lifecycle.js#L58)|server|/ot/ciclo/disponible, /ot/ciclo|mapped|
|ordentrabajo.conservar-vinculo|[fbCargarOTs](../js/app.v4.0.0.js#L9270)|[relinkDuplicateOT](../js/core/financial-commands.js#L332)|server|ordenesTrabajo, ventas, /operaciones/ot|mapped|
|ordentrabajo.consultar|[fbCargarOTs](../js/app.v4.0.0.js#L9270)|—|firebase|ordenesTrabajo, productos|mapped|
|ordentrabajo.corregir-producto|[fbCargarOTs](../js/app.v4.0.0.js#L9270)|[correctOTProduct](../js/core/financial-commands.js#L346)|server|ordenesTrabajo, ventas, /operaciones/ot|mapped|
|ordentrabajo.crear-desde-venta|[fbCargarOTs](../js/app.v4.0.0.js#L9270)|[createOTFromSale](../js/core/financial-commands.js#L345)|server|ordenesTrabajo, ventas, /operaciones/ot|mapped|
|ordentrabajo.custody|[prepare](../js/modules/ot-lifecycle.js#L57)|[save](../js/modules/ot-lifecycle.js#L58) · [save](../js/modules/ot-material-custody.js#L292)|mixed|ordenesTrabajo, inventario_operativo, stockFlow|mapped|
|ordentrabajo.delivery|[prepare](../js/modules/ot-lifecycle.js#L57)|[save](../js/modules/ot-lifecycle.js#L58) · [save](../js/modules/ot-material-custody.js#L292)|mixed|ordenesTrabajo, inventario_operativo, stockFlow|mapped|
|ordentrabajo.entrega-manual|[capture](../js/core/manual-delivery-writer.v1.js#L38)|[save](../js/core/manual-delivery-writer.v1.js#L44)|mixed|inventario_operativo|pending|
|ordentrabajo.firma|[fbCargarOTs](../js/app.v4.0.0.js#L9270)|[firmaGuardarEnOT](../js/app.v4.0.0.js#L54458)|mixed|ordenesTrabajo, productos|pending|
|ordentrabajo.firma-tecnico|[fbCargarOTs](../js/app.v4.0.0.js#L9270)|[firmaTecnicoGuardarEnOT](../js/app.v4.0.0.js#L54641)|mixed|ordenesTrabajo, productos|pending|
|ordentrabajo.guardar|[fbCargarOTs](../js/app.v4.0.0.js#L9270)|[otPersistirGuardar](../js/app.v4.0.0.js#L9351)|mixed|ordenesTrabajo, productos|pending|
|ordentrabajo.guardar-nota|[prepareOT](../js/core/labor-writes.js#L289)|[writeOTNote](../js/core/labor-writes.js#L256)|mixed|ordenesTrabajo|pending|
|ordentrabajo.return|[prepare](../js/modules/ot-lifecycle.js#L57)|[save](../js/modules/ot-lifecycle.js#L58) · [save](../js/modules/ot-material-custody.js#L292)|mixed|ordenesTrabajo, inventario_operativo, stockFlow|mapped|
|presupuesto.consultar|[fbCargarPresupuestos](../js/app.v4.0.0.js#L9221)|—|firebase|presupuestos, productos, clientes|mapped|
|presupuesto.eliminar|[fbCargarPresupuestos](../js/app.v4.0.0.js#L9221)|[pptoPersistirEliminar](../js/app.v4.0.0.js#L50018)|mixed|presupuestos, productos, clientes|pending|
|presupuesto.generar-enlace|[render](../js/modules/proposal-share.js#L17)|[generate](../js/modules/proposal-share.js#L24)|server|presupuestos|pending|
|presupuesto.guardar|[fbCargarPresupuestos](../js/app.v4.0.0.js#L9221)|[pptoPersistirGuardar](../js/app.v4.0.0.js#L49934)|mixed|presupuestos, productos, clientes|pending|
|presupuesto.revocar-enlace|[render](../js/modules/proposal-share.js#L17)|[revoke](../js/modules/proposal-share.js#L29)|server|presupuestos|pending|
|presupuesto.ver-propuesta|[load](../js/modules/proposal-share-viewer.js#L25)|—|server|presupuestos|pending|
|procesos.consultar|—|—|firebase|procesos|pending|
|productos.ajustar-stock-oficina|[list](../js/modules/office-stock-adapter.js#L90)|[save](../js/modules/office-stock-adapter.js#L112)|server|stockoficina, inventario_operativo|pending|
|productos.consultar|[fbCargarProductos](../js/app.v4.0.0.js#L7349)|—|firebase|productos, inventario_operativo|mapped|
|productos.consultar-procedencia-stock|[provenance](../js/modules/office-stock-adapter.js#L62)|—|mixed|stockoficina, ordenes|pending|
|productos.consultar-stock|[stockOperativoProducto](../js/app.v4.0.0.js#L2588)|—|local|inventario_operativo|pending|
|productos.consultar-stock-oficina|[list](../js/modules/office-stock-adapter.js#L90)|—|server|stockoficina, inventario_operativo|pending|
|productos.editar-ficha|[fbCargarProductos](../js/app.v4.0.0.js#L7349)|[fbGuardarProducto](../js/app.v4.0.0.js#L7418)|firebase|productos|pending|
|productos.eliminar|[fbCargarProductos](../js/app.v4.0.0.js#L7349)|[eliminarProductoPorId](../js/app.v4.0.0.js#L45660)|firebase|productos, inventario_operativo|pending|
|productos.guardar|[fbCargarProductos](../js/app.v4.0.0.js#L7349)|[productoPersistirGuardar](../js/app.v4.0.0.js#L18662)|firebase|productos, inventario_operativo|pending|
|productos.importar-url|[leer](../js/modules/product-url-import.js#L26)|—|mixed|proveedores|pending|
|productos.registrar-recuento|[open](../js/modules/inventory-count.js#L94)|[restTransaction](../js/core/guarded-writes.js#L146)|firebase|stockoficina, inventario_operativo|pending|
|proveedores.actualizar-cotizacion|[origenProveedorProducto](../js/app.v4.0.0.js#L24524)|[actualizarProveedoresDesdeFicha](../js/app.v4.0.0.js#L18427)|mixed|proveedores, productos|pending|
|proveedores.consultar|[fbCargarProveedores](../js/app.v4.0.0.js#L49439)|—|firebase|proveedores|mapped|
|proveedores.consultar-disponibilidad|[origenProveedorProducto](../js/app.v4.0.0.js#L24524)|—|local|proveedores, productos|mapped|
|proveedores.eliminar|[fbCargarProveedores](../js/app.v4.0.0.js#L49439)|[proveedorPersistirEliminar](../js/app.v4.0.0.js#L18645)|firebase|proveedores|pending|
|proveedores.guardar|[fbCargarProveedores](../js/app.v4.0.0.js#L49439)|[proveedorPersistirGuardar](../js/app.v4.0.0.js#L18619)|firebase|proveedores|pending|
|proveedores.guardar-lote|[plan](../js/core/provider-writes.js#L10)|[batch](../js/core/provider-writes.js#L33)|firebase|proveedores|pending|
|proyectos.consultar|[load](../js/modules/projects.js#L221)|—|server|/proyectos|mapped|
|proyectos.modificar|[load](../js/modules/projects.js#L221)|[mutate](../js/modules/projects.js#L78)|server|/proyectos|mapped|
|proyectos.presentacion|[open](../js/modules/project-presentation-trial.js#L67)|[exportPdf](../js/modules/project-presentation-trial.js#L61)|mixed|proyectos, PDF|pending|
|proyectos.subir-foto|[load](../js/modules/projects.js#L221)|[uploadPhoto](../js/modules/projects.js#L145)|server|/proyectos|mapped|
|relevamientos.consultar|[render](../js/modules/surveys.js#L95)|—|local|relevamientos|mapped|
|relevamientos.guardar|[render](../js/modules/surveys.js#L95)|[save](../js/modules/surveys.js#L152)|firebase|relevamientos|pending|
|remitos.consultar|[fbCargarRemitos](../js/app.v4.0.0.js#L40647)|—|firebase|remitos|mapped|
|remitos.guardar|[fbCargarRemitos](../js/app.v4.0.0.js#L40647)|[guardarRemito](../js/app.v4.0.0.js#L40495)|mixed|remitos|pending|
|rentabilidad.consultar|[renderRentabilidadDashboard](../js/app.v4.0.0.js#L57473)|—|local|ventas, gastos|mapped|
|reportes.consultar|[renderReportes](../js/app.v4.0.0.js#L29426)|—|local|ventas, pagos|mapped|
|servicios.consultar|[fbCargarServicios](../js/app.v4.0.0.js#L29903)|—|firebase|servicios|mapped|
|servicios.guardar|[fbCargarServicios](../js/app.v4.0.0.js#L29903)|[guardarServicio](../js/app.v4.0.0.js#L40529)|firebase|servicios|pending|
|sesion.cerrar|[obtenerContextoSesionSisVentas](../js/app.v4.0.0.js#L14838)|[doLogout](../js/app.v4.0.0.js#L11645)|mixed|FirebaseAuth, permisos|mapped|
|sesion.diagnostico|[diagnoseLocalServer](../js/core/session-recovery.js#L24)|—|server|FirebaseAuth|pending|
|sesion.iniciar|[obtenerContextoSesionSisVentas](../js/app.v4.0.0.js#L14838)|[doLogin](../js/app.v4.0.0.js#L14855)|mixed|FirebaseAuth, permisos|mapped|
|sesion.verificar-pendiente|[pending](../js/core/labor-write-recovery.js#L87)|—|server|FirebaseAuth|pending|
|soporte.cerrar-visita|[spRenderLista](../js/app.v4.0.0.js#L39071)|[spCerrarReclamoRespetandoVenta](../js/app.v4.0.0.js#L46037)|mixed|reclamos|pending|
|soporte.close-unresolved|[prepare](../js/core/claim-document-adapter.v1.js#L53)|[commit](../js/core/claim-document-adapter.v1.js#L82)|mixed|reclamos, readDerived, compareWithCoverage|pending|
|soporte.consultar|[spRenderLista](../js/app.v4.0.0.js#L39071)|—|local|reclamos|mapped|
|soporte.crear|[spRenderLista](../js/app.v4.0.0.js#L39071)|[spGuardarNuevo](../js/app.v4.0.0.js#L39264)|mixed|reclamos|pending|
|soporte.desvincular|[spLeerReclamoParaDesvincular](../js/app.v4.0.0.js#L37328)|[detachClaimChild](../js/core/financial-commands.js#L253)|server|reclamos, ventas, ordenesTrabajo|mapped|
|soporte.diagnose|[prepare](../js/core/claim-document-adapter.v1.js#L53)|[commit](../js/core/claim-document-adapter.v1.js#L82)|mixed|reclamos, listados_resumen, compareAndUpdate|pending|
|soporte.eliminar|[spLeerReclamoParaDesvincular](../js/app.v4.0.0.js#L37328)|[deleteClaim](../js/core/financial-commands.js#L250)|server|reclamos, ventas, ordenesTrabajo|mapped|
|soporte.guardar-ticket|[spRenderLista](../js/app.v4.0.0.js#L39071)|[guardarTicket](../js/app.v4.0.0.js#L40363)|mixed|tickets|pending|
|soporte.note|[prepare](../js/core/claim-document-adapter.v1.js#L53)|[commit](../js/core/claim-document-adapter.v1.js#L82)|mixed|reclamos, listados_resumen, compareAndUpdate|pending|
|soporte.remote-close|[prepare](../js/core/claim-document-adapter.v1.js#L53)|[commit](../js/core/claim-document-adapter.v1.js#L82)|mixed|reclamos, listados_resumen, compareAndUpdate|pending|
|soporte.vincular|[spRenderLista](../js/app.v4.0.0.js#L39071)|[_guardarVinculoReclamoExistente](../js/app.v4.0.0.js#L39777)|mixed|reclamos|pending|
|tablero.consultar|[renderTablero](../js/app.v4.0.0.js#L56189)|—|local|ordenesTrabajo|mapped|
|tareas.consultar|—|—|local|tareas|pending|
|tesoreria.consultar|[renderTesoreria](../js/app.v4.0.0.js#L12454)|—|local|pagos, gastos, caja|mapped|
|usuarios.administrar-acceso|[adminAllowed](../js/core/user-access.js#L47)|[request](../js/core/user-access.js#L30)|server|FirebaseAuth, usuarios|mapped|
|usuarios.consultar|[fbCargarUsuarios](../js/app.v4.0.0.js#L6518)|—|firebase|usuarios|mapped|
|usuarios.directorio|[read](../js/core/user-directory.js#L52)|—|server|FirebaseAuth, usuarios|mapped|
|usuarios.guardar|[fbCargarUsuarios](../js/app.v4.0.0.js#L6518)|[guardarUsuarioConAccesoChat](../js/app.v4.0.0.js#L31521)|mixed|usuarios|pending|
|vacaciones.consultar|[fbCargarVacaciones](../js/app.v4.0.0.js#L44295)|—|firebase|vacaciones, empleados|mapped|
|vacaciones.guardar|[fbCargarVacaciones](../js/app.v4.0.0.js#L44295)|[guardarPeriodoVac](../js/app.v4.0.0.js#L44467)|firebase|vacaciones, empleados|pending|
|venta.asignar-responsable|[prepare](../js/core/commercial-ownership.js#L205)|[assign](../js/core/commercial-ownership.js#L254)|server|ventas|pending|
|venta.confirmar-cambios|[prepare](../js/core/sale-writer.v1.js#L9)|[commit](../js/core/sale-writer.v1.js#L57)|mixed|ventas, SVGuardedWrites|pending|
|venta.consultar|[fbCargarVentas](../js/app.v4.0.0.js#L7684)|—|firebase|ventas, clientes, productos|mapped|
|venta.eliminar|[fbCargarVentas](../js/app.v4.0.0.js#L7684)|[deleteSale](../js/core/financial-commands.js#L234)|server|ventas, /comerciales/ventas/eliminacion/preparar|mapped|
|venta.guardar|[fbCargarVentas](../js/app.v4.0.0.js#L7684)|[ventasPagosPersistirGuardarVenta](../js/app.v4.0.0.js#L8022)|mixed|ventas, clientes, productos|pending|
|venta.preparar-eliminacion|[fbCargarVentas](../js/app.v4.0.0.js#L7684)|[prepareSaleDeletion](../js/core/financial-commands.js#L369)|server|ventas, /comerciales/ventas/eliminacion/preparar|mapped|

## Integración pendiente

- Registrar controles y modales de la matriz de QA que todavía no tengan ID. Procesos y tareas sólo tienen evidencia de dominio. La agrupación de Oficina en productos no concede el permiso stockoficina, ausente del índice de módulos. El recuento y el filtro de Oficina aún requieren revisión del esquema de reservas heredado.
- Vincular el motor a SVGuardedWrites.save y conditionalUpdate cuando el contrato de cada acción lo admita. No deducir permiso, idempotencia, transporte ni reintento de un nombre de función.
- Verificar OT con entrega por SKU, archivo sin reintegro, devolución física única, cierre y documentos. En OC y Exterior verificar concurrencia, cobertura, proyecciones y recuperación del mismo ID. En Reclamos faltan lecturas inversas, venta y OT derivadas, cobros y cascadas.
- Mantener la sesión, los roles y los proveedores fuera del registro. Invalidar enlaces ante cambios de identidad o base. Revisar integración fiscal, distribución, IA, nómina, comunicaciones y funciones privilegiadas con sus responsables.

## Puntos de acceso a revisar

Recuento estático por archivo del app declarado en HTML y de js/core y js/modules. Incluye código opcional. Una coincidencia puede ser una llamada auxiliar o una declaración. No atribuye una acción a un módulo por proximidad ni detecta alias dinámicos. Los archivos sin referencia en el registro requieren clasificación.

|Archivo|Lecturas SDK|Escrituras SDK|Guard|Fetch|Fuente en registro|
|---|---:|---:|---:|---:|---|
|js/app.v4.0.0.js|133|166|3|29|sí|
|js/core/bonus-payment.v1.js|0|0|0|2|sí|
|js/core/chat-history.js|3|0|0|0|revisar|
|js/core/chat-read-model.js|1|4|0|0|sí|
|js/core/chat-search.js|1|0|0|0|revisar|
|js/core/chat-security.js|0|0|0|1|sí|
|js/core/commercial-ownership.js|1|0|0|1|sí|
|js/core/commercial-pages-reader.v1.js|1|0|0|0|revisar|
|js/core/commercial-report-read.v1.js|1|0|0|0|revisar|
|js/core/commission-generation.js|0|0|0|1|sí|
|js/core/connection-monitor.js|0|0|0|1|revisar|
|js/core/dashboard-personal-hours.v1.js|0|0|0|1|sí|
|js/core/dollar-refresh.v1.js|0|0|0|1|sí|
|js/core/financial-commands.js|1|0|0|1|sí|
|js/core/guarded-writes.js|2|1|0|2|sí|
|js/core/image-attachment-standard.js|0|3|0|0|revisar|
|js/core/labor-write-recovery.js|0|0|0|1|sí|
|js/core/labor-writes.js|0|0|0|1|sí|
|js/core/manual-delivery-writer.v1.js|1|2|0|0|sí|
|js/core/operational-writes.js|1|0|0|0|revisar|
|js/core/ot-sale-origin.v1.js|2|0|0|0|revisar|
|js/core/provider-writes.js|0|1|0|0|sí|
|js/core/purchase-exterior-ports.v1.js|1|0|0|0|sí|
|js/core/purchase-exterior-review.v1.js|1|0|0|0|sí|
|js/core/salary-coverage-read.v1.js|1|0|0|0|revisar|
|js/core/sale-payment-history.v1.js|1|0|0|0|revisar|
|js/core/sale-writer.v1.js|0|2|1|0|sí|
|js/core/session-recovery.js|0|0|0|1|sí|
|js/core/stock-purchase-costs.v1.js|1|0|0|0|revisar|
|js/core/user-access.js|0|0|0|1|sí|
|js/core/user-directory.js|2|0|0|1|sí|
|js/core/v4/agenda-controller.js|0|1|0|0|revisar|
|js/core/v4/client-group-commercial.js|0|0|0|1|revisar|
|js/core/v4/commercial-observation-controller.js|0|0|1|0|revisar|
|js/core/v4/receipt-transport.js|0|0|0|1|revisar|
|js/modules/ai-dictation.js|0|0|0|1|sí|
|js/modules/ai-learning.js|1|2|0|1|sí|
|js/modules/bonus-concepts.js|1|1|0|0|revisar|
|js/modules/budget-presentation.js|1|0|0|0|revisar|
|js/modules/catalog-order-periods-config.js|1|1|0|0|revisar|
|js/modules/catalog-promotions-config.js|3|1|0|0|sí|
|js/modules/chat-access.js|1|3|0|0|revisar|
|js/modules/chat-presence.js|1|2|0|0|revisar|
|js/modules/chat-presence.v2.js|2|2|0|0|revisar|
|js/modules/client-account-host.v1.js|5|0|0|3|sí|
|js/modules/client-history-bootstrap.v1.js|0|0|0|2|revisar|
|js/modules/client-history-credentials-host.v1.js|2|3|0|0|revisar|
|js/modules/client-history-original-actions.v1.js|1|0|0|0|revisar|
|js/modules/collections-indexed-host.v1.js|4|0|0|0|revisar|
|js/modules/commercial-drafts.js|1|1|0|0|revisar|
|js/modules/commercial-pages-host.v1.js|4|0|0|0|revisar|
|js/modules/commercial-report-host.v1.js|1|0|0|0|revisar|
|js/modules/commissions.js|2|0|0|1|revisar|
|js/modules/configuration-mobile.js|0|1|0|0|revisar|
|js/modules/dashboard-permissions.js|1|0|0|0|revisar|
|js/modules/distribuidora-access.js|3|4|0|0|sí|
|js/modules/distribuidora-sales-balance.js|2|0|0|0|sí|
|js/modules/distributor-documents.js|0|0|0|1|sí|
|js/modules/dolar-historico.js|2|1|0|0|revisar|
|js/modules/employee-cash-receipt.js|1|0|0|0|revisar|
|js/modules/employee-resources-integration.js|0|0|0|1|revisar|
|js/modules/exterior-user-lists.js|2|0|1|0|revisar|
|js/modules/garantia-circuito.js|0|1|0|0|revisar|
|js/modules/inventory-count.js|0|0|0|1|sí|
|js/modules/maintenance-center.js|1|0|0|0|revisar|
|js/modules/notifications.js|1|3|0|0|revisar|
|js/modules/office-stock-adapter.js|1|0|0|1|sí|
|js/modules/offline-core.js|1|9|0|0|revisar|
|js/modules/ot-duplicate-deletion.js|1|0|0|0|revisar|
|js/modules/ot-lifecycle.js|2|1|0|2|sí|
|js/modules/ot-material-custody.js|1|0|0|0|sí|
|js/modules/ot-office-count.js|1|0|0|1|revisar|
|js/modules/ot-stock-consumption.v1.js|0|1|0|0|revisar|
|js/modules/ot-workflow.js|0|2|0|0|revisar|
|js/modules/paraguay-budget-margin.js|1|1|0|0|revisar|
|js/modules/paraguay-config.js|1|1|0|1|revisar|
|js/modules/paraguay-planner.js|0|0|0|1|revisar|
|js/modules/paraguay-shopping-access.js|7|3|1|1|revisar|
|js/modules/payment-actor-labels.v1.js|1|0|0|0|revisar|
|js/modules/payroll-legacy-migration.js|0|1|0|0|revisar|
|js/modules/payroll-pending-review.js|0|0|0|1|sí|
|js/modules/payroll.js|0|0|0|1|revisar|
|js/modules/private-finance-portal.js|0|0|0|2|revisar|
|js/modules/product-url-import.js|0|0|0|2|sí|
|js/modules/project-presentation-trial.js|1|0|0|1|sí|
|js/modules/projects.js|0|0|0|3|sí|
|js/modules/proposal-share-viewer.js|0|0|0|1|sí|
|js/modules/proposal-share.js|0|0|0|1|sí|
|js/modules/provider-verification.js|0|0|0|1|revisar|
|js/modules/public-catalog-requests.js|10|5|0|0|sí|
|js/modules/public-catalog-share.js|0|2|0|0|sí|
|js/modules/purchase-orders.js|7|4|0|1|sí|
|js/modules/purchase-pdf-import.js|0|0|0|1|sí|
|js/modules/push-notifications.js|0|0|0|1|sí|
|js/modules/refactor-health.js|2|1|0|0|revisar|
|js/modules/resizable-tables.js|1|2|0|0|revisar|
|js/modules/sales-indexed-host.v1.js|5|0|0|0|revisar|
|js/modules/security-storage.js|3|0|0|0|revisar|
|js/modules/surveys.js|1|0|0|0|sí|
|js/modules/usage-metrics.js|1|0|0|0|revisar|
