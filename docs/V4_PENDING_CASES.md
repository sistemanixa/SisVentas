# Casos de aceptación pendientes de SisVentas v4

El registro compartido conserva 114 entradas pendientes. Se agrupan en 61 casos. Los 27 casos P0 reúnen 56 entradas con riesgo económico, de stock, identidad o confirmación. Las prioridades son una propuesta de Arquitectura. P1 también requiere resolución antes de la publicación conjunta.

Los estados del registro no constituyen resultados de prueba. Cada caso necesita evidencia y versión. Un caso sin evidencia no demuestra un defecto. Los nombres de funciones, fuentes y dependencias se consultan por ID en V4_OPERATION_MAP.md.

## Responsables por operación

|Equipo|Casos|Operaciones|Operaciones P0|
|---|---:|---:|---:|
|Arquitectura|7|19|18|
|Frontend|12|25|5|
|Backend|9|16|12|
|QA|11|17|10|
|Seguridad|11|18|7|
|Integración|11|19|4|

## Pruebas por caso

|Caso|Prioridad|Frente|Operaciones|Verificación pendiente|Equipo|
|---|---|---|---|---|---|
|V4-01|P0|Comercial|presupuesto.guardar, presupuesto.eliminar|Editar y borrar desde dos vistas. Rechazar revisión vieja y conservar la venta vinculada y sus importes.|Backend|
|V4-03|P0|Comercial|venta.guardar, venta.confirmar-cambios|Registrar venta con anticipo, perder respuesta y recargar. Una venta, un cobro, mismos costos y saldo físico sin reserva.|Backend|
|V4-05|P0|Finanzas|detalle.comision|Editar comisión sobre venta con pagos parciales y comprobar base, redondeo y total tras recarga.|Backend|
|V4-06|P0|Finanzas|cuentacorriente.guardar-pago, cuentacorriente.ventas-pendientes|Dos operadores cobran el mismo saldo. Verificar recibo único, deuda y pendientes sin segundo débito.|Backend|
|V4-09|P0|Operaciones|ordentrabajo.entrega-manual|Dos OT reclaman el último SKU. Confirmar una entrega, saldo y revisión una vez. Rechazar sin parcial y recuperar el mismo remito.|Integración|
|V4-10|P0|Comercial|clientes.guardar, clientes.eliminar|Actualizar y borrar cliente ligado a deuda, venta y OT. Verificar rechazo o vínculos conservados según política.|Backend|
|V4-12|P0|Inventario|productos.consultar-stock, productos.consultar-stock-oficina, productos.consultar-procedencia-stock|Comparar rol sólo Productos y rol con Oficina. Diferenciar saldo cero, desconocido y acceso denegado. Verificar procedencia con original.|Frontend|
|V4-13|P0|Inventario|productos.ajustar-stock-oficina, productos.registrar-recuento|Recuento 7 a 8 con revisión 4. Exigir revisión 5, espejo coincidente y repetición sin cambio. Correr contra entrega y recepción concurrentes.|Frontend|
|V4-18|P0|Sesión|empleados.eliminar|Empleado con cuenta y haberes. Verificar política de baja, trazabilidad y retiro de vistas activas.|QA|
|V4-21|P0|Sesión|usuarios.guardar|Editar rol con otra sesión activa. Invalidar permisos anteriores, conservar acceso administrativo autorizado y probar denegación.|Seguridad|
|V4-22|P0|Finanzas|gastos.guardar-completo, gastos.eliminar|Alta y baja con adjunto y adelanto vinculado. Exigir consistencia de gasto, caja y cuenta de empleado.|QA|
|V4-23|P0|Finanzas|gastos.pagar, gastos.reembolsar, gastos.corregir-pago|Perder acuse de pago, corregir importe y reembolsar. Confirmar un movimiento por intención, mismo recibo y saldo neto.|QA|
|V4-24|P0|Finanzas|caja.guardar|Registrar movimiento mientras cambia el saldo. Reabrir y conciliar caja por moneda y fecha.|QA|
|V4-25|P0|Finanzas|ctaemp.consultar, ctaemp.guardar, ctaemp.eliminar|Crear y revertir adelanto desde gasto y cuenta. Ambas vistas deben coincidir al recargar.|QA|
|V4-28|P0|Finanzas|creditofiscal.eliminar-periodo|Eliminar período con comprobantes vinculados. Comprobar política de cierre y saldo fiscal sin huérfanos.|Backend|
|V4-29|P0|Finanzas|facturas.eliminar-periodo, facturas.factura-externa|Simular acuse fiscal perdido y conciliación del período. Nunca repetir emisión ni perder numeración o adjunto.|Backend|
|V4-32|P0|Operaciones|soporte.cerrar-visita, soporte.close-unresolved|Cambiar relación inversa o adicional durante el cierre. Exigir validación conjunta, cobros intactos y rechazo atómico.|Integración|
|V4-34|P0|Operaciones|remitos.guardar|Reabrir remito de OT archivada y reintentar confirmación. Conservar custodia sin nueva salida.|Integración|
|V4-35|P0|Operaciones|agenda.guardar|Perder acuse tras alta y recargar. Rechazar huella diferente y confirmar la misma clave sin segundo envío.|Seguridad|
|V4-44|P0|Sesión|configuracion.consultar, configuracion.guardar, configuracion.roles|Editar roles con permisos de Oficina marcados y desmarcados. Probar visibilidad y servicio coherentes tras cambio de sesión.|Seguridad|
|V4-51|P0|Operaciones|ordenes.manual-order, ordenes.edit-order, ordenes.order-status, ordenes.desvincular|Alta manual, edición, envío, desvinculación y cancelación con recepción simultánea. Rechazar revisión obsoleta.|Arquitectura|
|V4-52|P0|Operaciones|ordenes.receipt, ordenes.order-reconcile, ordenes.recover-journal|Recibir dos líneas del mismo SKU vinculadas a venta. Una revisión, misma evidencia tras recarga y conciliación sin segundo ingreso.|Arquitectura|
|V4-54|P0|Operaciones|balancecompra.save-materials, balancecompra.confirm, balancecompra.close-purchase|Confirmar lista y cerrar con recepciones parciales. Conciliar costo, divisa y pendiente comercial sin reservar saldo.|Arquitectura|
|V4-55|P0|Operaciones|balancecompra.discard-preparation, balancecompra.joint-split, balancecompra.materialize-split, balancecompra.recover-journal|Separar lista conjunta, interrumpir y recuperar. Una sola pertenencia por línea y costos intactos.|Arquitectura|
|V4-56|P0|Operaciones|balancecompra.save-draft, balancecompra.discard-draft, balancecompra.close-exterior-purchase|Cerrar desde borrador vigente y repetir cierre tras acuse perdido. Verificar documentos, precios y una sola recepción física.|Arquitectura|
|V4-57|P0|Operaciones|balancecompra.cancelar-preparacion|Crear orden entre verificación y cancelación. Rechazar sin modificar padre o hijas. El plan de revisión por sí solo no confirma.|Arquitectura|
|V4-58|P0|Sesión|sesion.verificar-pendiente, sesion.diagnostico|Cambiar usuario y base con operación pendiente. No resolver bajo otro actor ni reenviar ante error de red.|Seguridad|
|V4-02|P1|Comercial|presupuesto.generar-enlace, presupuesto.revocar-enlace, presupuesto.ver-propuesta|Abrir el enlace compartido antes y después de revocarlo. Comprobar que la vista pública excluye costos internos.|Backend|
|V4-04|P1|Comercial|venta.asignar-responsable|Cambiar responsable mientras otro usuario edita. Verificar propietario y proyección sin sobrescribir pagos.|Backend|
|V4-07|P1|Operaciones|ordentrabajo.guardar, ordentrabajo.checklist, ordentrabajo.guardar-nota|Guardar ficha mientras cambia el checklist. No perder notas, remitos ni custodia. Impedir editar una archivada.|Integración|
|V4-08|P1|Operaciones|ordentrabajo.firma, ordentrabajo.firma-tecnico|Guardar ambas firmas con pérdida de respuesta. Verificar pertenencia, visibilidad y recuperación en el documento correcto.|Integración|
|V4-11|P1|Inventario|productos.guardar, productos.editar-ficha, productos.eliminar|Cambiar ficha durante una recepción. Preservar saldo y referencias. Impedir borrado que deje un documento huérfano.|Frontend|
|V4-14|P1|Inventario|productos.importar-url|Proveedor sin respuesta y reintento. Conservar ficha y precio hasta validar origen y moneda.|Frontend|
|V4-15|P1|Inventario|kits.consultar, kits.consultar-disponible|Componente fraccionario repetido. Sumar por SKU y limitar por el menor disponible. Propagar estado desconocido.|Frontend|
|V4-16|P1|Inventario|kits.guardar, kits.eliminar|Modificar composición y borrar kit ya vendido. Conservar costos del documento histórico y saldo físico.|Frontend|
|V4-17|P1|Inventario|actualizadorprecios.guardar-url|Cambiar URL con otra cotización abierta. Rechazar revisión vieja y conservar moneda y proveedor.|Frontend|
|V4-19|P1|Finanzas|empleados.revisar-liquidacion|Abrir un período con adelantos y liquidación previa. No duplicar haberes ni exponer datos sin permiso.|QA|
|V4-20|P1|Operaciones|vacaciones.guardar|Registrar licencia solapada y volver a validar la reprogramación de OT con técnico afectado.|QA|
|V4-26|P1|Inventario|proveedores.guardar, proveedores.eliminar, proveedores.guardar-lote|Edición simultánea por lote y ficha. No perder referencias históricas ni precios del proveedor no editado.|Frontend|
|V4-27|P1|Inventario|proveedores.actualizar-cotizacion|Validar cotizador externo indisponible, moneda, antigüedad y conservación del último valor confirmado.|Frontend|
|V4-30|P1|Operaciones|garantias.guardar|Alta con serie y venta existentes. Verificar plazo y vínculo sin duplicar cobertura.|Integración|
|V4-31|P1|Operaciones|soporte.crear, soporte.vincular, soporte.guardar-ticket|Abrir reclamo con evidencia, enlazar venta y OT. Rechazar propietario distinto y conservar archivos y cantidades.|Integración|
|V4-33|P1|Operaciones|soporte.note, soporte.diagnose, soporte.remote-close|Dos notas concurrentes y diagnóstico. Recuperar el mismo cierre remoto sin perder historial ni tocar inventario.|Integración|
|V4-36|P1|Operaciones|agenda.reprogramar|Modificar técnico entre apertura y guardado, verificar vacaciones y solapamientos. Sólo persistir horario válido.|Seguridad|
|V4-37|P1|Operaciones|agenda.eliminar|Comprobar cancelación, eliminación autorizada y denegación real de la ruta anterior sin asumir permiso de alta.|Seguridad|
|V4-38|P1|Operaciones|servicios.guardar|Abrir por navegación normal, cambiar servicio y verificar que no se descuente un SKU físico.|Integración|
|V4-39|P1|Operaciones|informes.guardar|Guardar con adjunto, cerrar vista durante envío y verificar recuperación por documento.|QA|
|V4-40|P1|Operaciones|equipos.guardar|Confirmar serie, cliente y OT. Rechazar equipo duplicado y conservar historial.|Integración|
|V4-41|P1|Operaciones|relevamientos.guardar|Interrumpir guardado con fotos, volver a abrir y comprobar versión de formulario y adjuntos.|Integración|
|V4-42|P1|Sesión|notificaciones.consultar, notificaciones.modificar-chat, notificaciones.enviar-mensaje, notificaciones.marcar-leido, notificaciones.limpiar-chat|Cambiar cuenta durante un envío. Verificar aislamiento de conversación, lectura y alcance del borrado.|Seguridad|
|V4-43|P1|Sesión|notificaciones.preferencias-push|Revocar notificaciones y cambiar cuenta. Verificar que no se entregue contenido al usuario anterior.|Seguridad|
|V4-45|P1|Finanzas|configuracion.actualizar-dolar|Fallar el servicio externo y conservar último cambio confirmado con fecha de origen.|Seguridad|
|V4-46|P1|Navegación|procesos.consultar|Localizar entrada, dueño y lector efectivos o documentar retiro. El dominio por sí solo no acredita pantalla.|Seguridad|
|V4-47|P1|Navegación|tareas.consultar|Identificar si opera como función embebida. Verificar acceso por rol antes de cerrar cobertura.|Seguridad|
|V4-48|P1|Inventario|catalogo.consultar-stock-interno, catalogo.seleccionar-productos|Comparar selector, carrito y ficha con saldo 0 y desconocido. Seleccionar no modifica el saldo.|Frontend|
|V4-49|P1|Inventario|catalogo.promociones, catalogo.publicar-proyeccion, catalogo.solicitudes|Publicar y retirar oferta, procesar solicitud una vez. Verificar vista pública sin costos ni inventario interno.|Frontend|
|V4-50|P1|Inventario|distribuidora.editar-producto, distribuidora.consultar-listas|Abrir portal virtual con dos usuarios. Edición autorizada sólo sobre listas propias y sin pérdida del catálogo.|Frontend|
|V4-53|P1|Operaciones|ordenes.analizar-pdf|Importar archivo incompleto y repetido. Verificar vista previa, validación humana y ausencia de alta automática.|Arquitectura|
|V4-59|P1|Finanzas|dashboard.horas-personales|Comparar mes y empleado con la fuente laboral y retirar datos al cambiar usuario.|QA|
|V4-60|P1|Comercial|proyectos.presentacion|Exportar proyecto con presupuesto revisado. Comprobar permisos de adjuntos y versión de salida.|QA|
|V4-61|P1|Navegación|asistente.dictado, asistente.aprendizaje|Denegar micrófono o interrumpir servicio externo. No enviar duplicados ni mezclar usuarios.|QA|
