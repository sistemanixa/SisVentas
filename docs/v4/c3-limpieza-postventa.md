# C3 · Retirar una visita de postventa

Revisión 0f1d0c7d. Ejecutar desde el directorio de la copia con Node.

```
node --test test/c3-claim-cleanup-v4.test.cjs
```

El ensayo parte del estado posterior a generar venta y OT sin cobro, entrega ni instalación. Sólo usa originales ficticios. El modo offlineClaim de test/helpers/sale-delete-native-http-lab.cjs entrega la solicitud directamente al adaptador antes de crear el servidor. Autorización, comando, guard y modelo de persistencia usan el flujo del laboratorio con transporte en memoria. No se abre ningún puerto.

## Identificadores y evidencia

- Reclamo claim (R-C3), cliente client, venta sale (SP-C3), OT ot (OT-C3), visita agenda/event. El control ajeno es la OT other del mismo cliente con agenda/other.
- En js/app.v4.0.0.js, spCerrarSinResolver vuelve a leer el original y pide confirmación. Cancelar conserva todos los registros, libera el botón y no invoca el escritor.
- js/core/financial-commands.js calcula expectedHash sin fbKey. El modo close-unresolved mantiene el reclamo cerrado sin resolver y agrega el actor al historial. La eliminación directa también quita el reclamo. Eliminar el reclamo ya cerrado requiere otra operación sobre el original vigente.
- cotizador/claim-delete-links.js resuelve las referencias exactas. claim-delete-policy.js rechaza un evento de procedencia manual. claim-delete-command.js revalida antes de confirmar. Se verifica el mismo lote con ventas/sale, ordenes_trabajo/ot y agenda/event en null. No se infiere propiedad por nombre de cliente.
- sv_labor_receipts/c3-claim-visit conserva actor y huella del cuerpo. Repetir el intento devuelve el resultado con un único commit. Una huella diferente no puede utilizar ese recibo. La respuesta identifica reclamo y venta. Para auditar OT y evento hace falta conservar sus claves previas y contrastar los destinos del lote. El recibo solo no enumera ambos.
- La sección de OT de generarNotificaciones reconstruye ot_hoy_OT-C3 desde otData. Con los originales ya releídos desaparece ese aviso y permanece ot_hoy_OT-OTRA. No se acredita refresco automático de una pestaña abierta, notificaciones externas ni bandejas persistentes.
- Los casos con comisión vinculada en gastos, ctaemp y comisiones_generacion reciben SV_SALE_DELETE_FINANCIAL_DEPENDENCY sin commit. No borrar ni recalcular comisiones. En el caso sin dependencias se conservan el cliente, el control ajeno, las comisiones no relacionadas, los pagos y el stock.

## Límites

El escenario targeted no activa el historial indexado de clientes. No prueba la generación inicial, la persistencia remota, los permisos efectivos, el refresco visual, la desaparición de huérfanos en otros índices ni la aceptación por el Tester. Mantener pendiente hasta comprobar los identificadores en el recorrido autorizado y la limpieza inversa. Sin acciones fiscales.
