# C3 · Retirar una visita de postventa

Revisión inicial 0f1d0c7d y ampliación 74a9718a. Ejecutar desde el directorio de la copia con Node.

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

El escenario targeted no activa el historial indexado de clientes. La ampliación lo comprueba por separado en modo indexed. No prueba la generación inicial, la persistencia remota, los permisos efectivos, el refresco visual, la desaparición de huérfanos en otros índices ni la aceptación por el Tester. Mantener pendiente hasta comprobar los identificadores en el recorrido autorizado y la limpieza inversa. Sin acciones fiscales.


## Control con índices activos

En el arnés offlineClaim usar mode indexed. labor-runtime.js rechaza combinar la evidencia targeted con Historial o dependencias financieras activas. La variante indexed mantiene Historial, Cuentas, páginas comerciales, dependencias financieras, relaciones de baja y resúmenes de listado. Los ocho casos previos conservan su configuración. La preparación de Historial en esta variante utiliza commercial-ownership.owner con identidades ficticias explícitas. El valor por defecto del arnés genérico atribuía un reclamo sin autor al administrador. El reclamo hereda u de la venta al inicio y queda sin responsable comercial al desvincularse.

1. Registrar claves técnicas del reclamo, venta, OT, visita y control ajeno antes del cierre. Revisar que Historial y Cuentas estén listos. Conservar las generaciones, revisiones y la clave de intento.
2. Tras confirmar leer de nuevo los originales y las proyecciones. En sv_client_history/v1/sources comprobar que no queden ventas/sale ni ordenes_trabajo/ot. En cierre sin resolver debe quedar reclamos/claim sin vínculos. Sólo tras la eliminación final debe faltar ese reclamo.
3. En sv_client_accounts/v1/coverage/all verificar que salesRecords pase de dos a uno. La venta ajena con el mismo cliente se conserva. Avanzan las revisiones de Historial y Cuentas una vez. Al retirar sólo el reclamo vuelve a avanzar Historial.
4. Comparar contra una reconstrucción independiente en memoria a partir de los originales sobrevivientes. La función parity comprueba claves y valores de las seis raíces, incluidas dependencias, filas por domicilio, miembros, saldos y referencias inversas. Se normalizan ramas vacías según RTDB. Las revisiones numéricas deben ser enteras y al menos las del índice recién reconstruido. La reconstrucción no escribe en el árbol ensayado.
5. Si persisten destinos, referencias incompatibles o una consulta incompleta, dejar pendiente. Un vínculo de agenda u OT a otra venta o una venta de otro reclamo debe dar 409, cero commits y conservar originales e índices completos. No reparar manualmente por nombre ni repetir una baja sin consultar el recibo.

El ensayo no acredita una base desplegada ni refresco de pantalla. Quedan pendientes el recorrido por rol, los avisos persistentes y la verificación del Tester en el entorno autorizado.
