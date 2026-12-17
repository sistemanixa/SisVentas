# V4 · Revisión del 17 de diciembre por caso

Esta tabla complementa [los 61 criterios de aceptación](../V4_PENDING_CASES.md). El responsable indica quién coordina la verificación. La columna de revisión enlaza el cambio local relacionado, incluso cuando sólo cubre una parte del caso. No certifica el uso real ni reemplaza el inventario de 183 operaciones. Las pruebas locales usaron datos ficticios.

| Caso | Prioridad | Área | Operaciones | Responsable | Revisión local | Alcance y pendiente |
|---|---|---|---|---|---|---|
|V4-01 | P0 | Comercial | presupuesto.guardar, presupuesto.eliminar | QA | 7be4ff8c | Anulación y edición concurrente. Falta repetir con dos sesiones remotas.|
|V4-02 | P1 | Comercial | presupuesto.generar-enlace, presupuesto.revocar-enlace, presupuesto.ver-propuesta | QA | 7be4ff8c | Visor al recuperar foco. Verificar revocación con lector público real.|
|V4-03 | P0 | Comercial | venta.guardar, venta.confirmar-cambios | Integración | ddae7ad4 | Conversión, recarga y cobro en Chrome aislado. Pendiente Firebase.|
|V4-04 | P1 | Comercial | venta.asignar-responsable | Integración | 29fec93e | Reasignación preserva el pago y costo recientes. Prueba local y proyección. Falta sesión remota.|
|V4-05 | P0 | Finanzas | detalle.comision | Backend | 29fec93e | Comisión parcial y pago conservados localmente. Falta recarga con base remota.|
|V4-06 | P0 | Finanzas | cuentacorriente.guardar-pago, cuentacorriente.ventas-pendientes | Integración | fb6358a3 | Último centavo en dos vistas, operadores y pérdida de respuesta. Pendiente transporte nativo.|
|V4-07 | P1 | Operaciones | ordentrabajo.guardar, ordentrabajo.checklist, ordentrabajo.guardar-nota | Arquitectura | cbd070e8 | Cruce entre guardado y lista de tareas, notas e imágenes. Falta verificar conflictos entre dos dispositivos.|
|V4-08 | P1 | Operaciones | ordentrabajo.firma, ordentrabajo.firma-tecnico | Arquitectura | cbd070e8 | Se conserva el documento correcto ante acuse incierto. Verificar ambas firmas en interfaz remota.|
|V4-09 | P0 | Operaciones | ordentrabajo.entrega-manual | Integración | 0df76c10 | Entrega de adicionales. Falta rendición nativa de varias líneas concurrentes.|
|V4-10 | P0 | Comercial | clientes.guardar, clientes.eliminar | Coordinación | 4aaaecd0 | Plan de domicilio y grupo sin activar. Requiere proveedor, respaldo, proyecciones y lectores compatibles.|
|V4-11 | P1 | Inventario | productos.guardar, productos.editar-ficha, productos.eliminar | Frontend | 2195d4f1 | Guardado, revisión y favoritos. Confirmar persistencia y reapertura en interfaz.|
|V4-12 | P0 | Inventario | productos.consultar-stock, productos.consultar-stock-oficina, productos.consultar-procedencia-stock | Frontend | 307a9638 | Revisar stock con y sin Oficina, saldos ausentes y cero.|
|V4-13 | P0 | Inventario | productos.ajustar-stock-oficina, productos.registrar-recuento | Frontend | 5bf473cc | Recuento con recuperación. Falta cruce remoto simultáneo con recepción.|
|V4-14 | P1 | Inventario | productos.importar-url | Frontend | 0f12816d | Precio incompleto. Falta proveedor real.|
|V4-15 | P1 | Inventario | kits.consultar, kits.consultar-disponible | Frontend | ebf552e8 | Fracciones y disponibilidad comprobadas en memoria. Falta interacción real.|
|V4-16 | P1 | Inventario | kits.guardar, kits.eliminar | Frontend | ebf552e8 | Edición con conservación de renglones históricos. Falta guardado remoto.|
|V4-17 | P1 | Inventario | actualizadorprecios.guardar-url | Frontend | 0f12816d | Verificar cambio de URL durante cotización pendiente.|
|V4-18 | P0 | Sesión | empleados.eliminar | Coordinación | a44c7789 | Ficha, cuenta y haberes condicionados. Relaciones OT y venta todavía locales.|
|V4-19 | P1 | Finanzas | empleados.revisar-liquidacion | Backend | e8e00f4f | La liquidación descarta una respuesta si cambió la base. Validar cierre real.|
|V4-20 | P1 | Operaciones | vacaciones.guardar | Arquitectura | e8e00f4f | Licencias, períodos y homónimos. Falta simultaneidad entre dispositivos.|
|V4-21 | P0 | Sesión | usuarios.guardar | Frontend | f5c24356 | Cambios de rol y sesión. Falta navegador con dos usuarios.|
|V4-22 | P0 | Finanzas | gastos.guardar-completo, gastos.eliminar | Backend | eebae0f8 | Gasto con foto en prueba. Falta operación remota.|
|V4-23 | P0 | Finanzas | gastos.pagar, gastos.reembolsar, gastos.corregir-pago | Backend | eebae0f8 | Pago, corrección y reintegro. Pendiente transporte.|
|V4-24 | P0 | Finanzas | caja.guardar | Seguridad | 5fb47ea0 | 31 pruebas en emulador. La vista personal no garantiza aislamiento por fila del día.|
|V4-25 | P0 | Finanzas | ctaemp.consultar, ctaemp.guardar, ctaemp.eliminar | Backend | cdc37d4e | Cuenta y gasto de empresa en ambos sentidos. Falta base original.|
|V4-26 | P1 | Inventario | proveedores.guardar, proveedores.eliminar, proveedores.guardar-lote | Backend | 5372b0f4 | Prueba de ficha y lote en campos diferentes. Falta conflicto sobre el mismo campo.|
|V4-27 | P1 | Inventario | proveedores.actualizar-cotizacion | Backend | fbdc54aa | Se conserva la fuente y el precio base. Falta acceso real al proveedor.|
|V4-28 | P0 | Finanzas | creditofiscal.eliminar-periodo | QA | 6dc85d2c | Períodos y referencias fiscales. Pendiente integración remota.|
|V4-29 | P0 | Finanzas | facturas.eliminar-periodo, facturas.factura-externa | QA | 6dc85d2c | Sin facturación ni emisión real.|
|V4-30 | P1 | Operaciones | garantias.guardar | Frontend | 2195d4f1 | Garantías con recuperación. Falta validar serie y venta en interfaz real.|
|V4-31 | P1 | Operaciones | soporte.crear, soporte.vincular, soporte.guardar-ticket | QA | eebae0f8 | Propietario, vínculo y adjuntos. Falta persistencia tras reiniciar.|
|V4-32 | P0 | Operaciones | soporte.cerrar-visita, soporte.close-unresolved | QA | eebae0f8 | Cierre en competencia. Pendiente interfaz y guardado remoto.|
|V4-33 | P1 | Operaciones | soporte.note, soporte.diagnose, soporte.remote-close | QA | eebae0f8 | Conservar historial y notas, resolución en memoria.|
|V4-34 | P0 | Operaciones | remitos.guardar | Arquitectura | 2e66336f | Reapertura de remito por operación. Falta servidor real.|
|V4-35 | P0 | Operaciones | agenda.guardar | Seguridad | 0a0eca9f | Queda por comprobar alta con recarga antes del acuse.|
|V4-36 | P1 | Operaciones | agenda.reprogramar | Arquitectura | e8e00f4f | Revisión de técnico, horario, licencias y cruce al reintentar. Falta prueba multidispositivo.|
|V4-37 | P1 | Operaciones | agenda.eliminar | Seguridad | 2e66336f | 9 pruebas nativas de Agenda en emulador. Pendiente interfaz real.|
|V4-38 | P1 | Operaciones | servicios.guardar | Integración | e8e00f4f | Servicio sin variación de stock. Falta navegador real.|
|V4-39 | P1 | Operaciones | informes.guardar | QA | 29fec93e | Edición conserva evidencia anterior y concurrente. Verificar cierre de vista en navegador.|
|V4-40 | P1 | Operaciones | equipos.guardar | Integración | 6200ceae | Serie y dos fotos en un comando. El vínculo a OT es textual. Recuperar una ficha grande puede volver a descargarla.|
|V4-41 | P1 | Operaciones | relevamientos.guardar | Integración | e8e00f4f | Resumen y evidencia coinciden por autor, domicilio, fecha y cliente. Falta condición indivisible en Firebase.|
|V4-42 | P1 | Sesión | notificaciones.consultar, notificaciones.modificar-chat, notificaciones.enviar-mensaje, notificaciones.marcar-leido, notificaciones.limpiar-chat | Seguridad | fbdc54aa | Se retira la conversación al cambiar sesión. Falta confirmar entrega real.|
|V4-43 | P1 | Sesión | notificaciones.preferencias-push | Seguridad | fbdc54aa | Sin destinatario acreditado se muestra un aviso genérico. Verificar baja remota y registrar dispositivo por cuenta.|
|V4-44 | P0 | Sesión | configuracion.consultar, configuracion.guardar, configuracion.roles | Frontend | f5c24356 | Revisar el servicio con cambios de permisos de Oficina.|
|V4-45 | P1 | Finanzas | configuracion.actualizar-dolar | Backend | fbdc54aa | Cotización única que conserva fecha y moneda. Pendiente servicio real.|
|V4-46 | P1 | Navegación | procesos.consultar | Arquitectura | fbdc54aa | Procesos está integrado en Actualizador de precios. Requiere lote autorizado para medir uso.|
|V4-47 | P1 | Navegación | tareas.consultar | Arquitectura | fbdc54aa | No se identificó pantalla ni lector de Tareas. Conservar política hasta descartar usos externos.|
|V4-48 | P1 | Inventario | catalogo.consultar-stock-interno, catalogo.seleccionar-productos | QA | 5372b0f4 | Carrito con IVA por producto. Falta uso con stock de origen.|
|V4-49 | P1 | Inventario | catalogo.promociones, catalogo.publicar-proyeccion, catalogo.solicitudes | QA | 5372b0f4 | Pruebas de promociones y solicitudes. Sin publicación.|
|V4-50 | P1 | Inventario | distribuidora.editar-producto, distribuidora.consultar-listas | QA | 5372b0f4 | Listas por titular. Pendiente comprobación remota simultánea.|
|V4-51 | P0 | Operaciones | ordenes.manual-order, ordenes.edit-order, ordenes.order-status, ordenes.desvincular | Arquitectura | a30c1f43 | Alta y edición de compra pendientes de montaje y pruebas nativas.|
|V4-52 | P0 | Operaciones | ordenes.receipt, ordenes.order-reconcile, ordenes.recover-journal | Arquitectura | a30c1f43 | Origen verificado en pruebas. Pendiente compromiso indivisible de originales y derivados.|
|V4-53 | P1 | Operaciones | ordenes.analizar-pdf | Frontend | f77efbd8 | Importación de documentos sintéticos. Probar primera apertura sin red.|
|V4-54 | P0 | Operaciones | balancecompra.save-materials, balancecompra.confirm, balancecompra.close-purchase | Arquitectura | 7be4ff8c | Cruce con órdenes. Pendiente comparación final nativa.|
|V4-55 | P0 | Operaciones | balancecompra.discard-preparation, balancecompra.joint-split, balancecompra.materialize-split, balancecompra.recover-journal | Arquitectura | 7be4ff8c | Descarte individual y conjunto. Falta proveedor condicional.|
|V4-56 | P0 | Operaciones | balancecompra.save-draft, balancecompra.discard-draft, balancecompra.close-exterior-purchase | Arquitectura | 7be4ff8c | Finalizar y cancelar probados en SQLite. Pendiente Firebase.|
|V4-57 | P0 | Operaciones | balancecompra.cancelar-preparacion | Arquitectura | 7be4ff8c | Revisar ausencia de orden dentro del guardado real.|
|V4-58 | P0 | Sesión | sesion.verificar-pendiente, sesion.diagnostico | Seguridad | e691b9ba | Cambio de sesión y acuse tardío. Pendiente validación en dispositivo real.|
|V4-59 | P1 | Finanzas | dashboard.horas-personales | QA | f37c7f1d | Retiro de información. Falta cotejo de fuente, período y empleado.|
|V4-60 | P1 | Comercial | proyectos.presentacion | Frontend | 6200ceae | Sesión y proyecto hasta la descarga. Falta salida real del PDF.|
|V4-61 | P1 | Navegación | asistente.dictado, asistente.aprendizaje | Frontend | e8e00f4f | Dictado y aprendizaje con sesión retirada. Sin micrófono ni proveedor real.|
