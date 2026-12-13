## Estado del plan v4 · 13/12/2026

La rama codex/v4 es de desarrollo. No se aplicaron estos cambios a producción.

| Frente | Evidencia | Pendiente |
| --- | --- | --- |
| Sesión y navegación | Sesión común, protección de envíos y retiro al cambiar identidad. 44 rutas abiertas a 390 y 1280 con datos de prueba. | Completar operaciones por rol y revalidar el conjunto final. |
| Ventas y presupuestos | Conflictos de edición y borrado individual. Recuperación de venta nueva y anticipo tras respuesta perdida en memoria. | Validación de alta y anticipo con transporte real y cascadas vinculadas. |
| Finanzas | Ocho acciones conectadas. Dos operadores sobre la misma deuda produjeron un cobro en memoria. Caja recompone el día en memoria. Gastos, adelantos y períodos con pruebas locales. | Completar personal, relaciones fiscales, comprobantes y conciliación por moneda. |
| Inventario | Dos decimales para cantidades nuevas fraccionarias. Históricos sin redondeo. Alta inicial y recuento existente con carreras entre operadores y OT en emulador. | Conversión del inventario, acceso de Oficina y competencia frente a recepción. |
| OT y reclamos | Entrega y devolución con saldo único en modelos. Dos entregas en competencia confirmaron una en emulador. Recuperación de remitos manuales y firmas y bloqueo de edición de OT archivada en pruebas locales. | Cierre, documentos, vínculos, acciones de reclamos, montaje final. |
| Compras y Exterior | Recepción y anulación declarada en navegador con datos ficticios, proyecciones y recuperación de intentos. Recepción y conciliación avanzan la revisión de la venta de 7 a 8 y a 9 en memoria sin un segundo movimiento de stock. | Firebase rechazó la escritura conjunta con todos los informes. Se aprobó diferir los informes y ocultarlos hasta actualizar. La recuperación comercial tiene pruebas locales. Exterior sólo permite revisar el plan nuevo. Pendientes confirmación y pruebas integrales. |
| Posventa y cuenta | Altas con serie de garantías y equipos, retiro de respuestas de otra cuenta, prueba de conservación de adjuntos en edición de informe. | Recuperación de equipos probada en sesión simulada. Verificar históricos, fotos pendientes y entrega de notificaciones en dispositivos. |
| Publicación | Rama de desarrollo compartida. | Suite 4ae90ec2 sin fallos. Pendientes suite final, revisión local, respaldo, conversión, despliegue y confirmación de activos servidos. |

### Recuento sobre saldo existente

Ensayo local con candidato 616571e982d158968f1f79914db217de45766986dbcb75114292281054a1b658 generado a partir de 835868. Cliente SVOperationalWrites.recount con transporte de prueba hacia el emulador. La lectura usa el registro y el resumen. El cliente escribe diez campos por producto, comparte el identificador del ajuste y conserva los movimientos ajenos. Se requiere administrador activo con acceso efectivo a Órdenes y Productos. El alta inicial no está cubierta por este contrato.

- El caso autorizado pasó de 5 a 7. La pérdida simulada de respuesta y la repetición desde el cliente produjeron una sola escritura. Se rechazaron el perfil incompleto, el reenvío directo del lote y la revisión vieja.
- En simultáneo ganó un solo recuento. Ante dos entregas ganó una en la misma OT y también en OT distintas. En dos carreras mixtas ganó el recuento. Al confirmar primero la entrega, el recuento viejo se rechazó y se conservó el saldo 4. Se comparó el árbol final con el esperado.
- Chrome comprobó el formulario en tres anchos con almacenamiento simulado. Los 167 casos focales pasaron. El último resultado general anterior sigue registrado en CONTEXTO_ACTUAL.

La tabla agrupa avances. El [mapa de operaciones](V4_OPERATION_MAP.md) y los [casos de aceptación iniciales](V4_PENDING_CASES.md) no son un porcentaje de finalización.
