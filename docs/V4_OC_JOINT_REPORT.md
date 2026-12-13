# Confirmación interna experimental de recepción en bf03f27a

La ruta de ensayo sólo acepta loopback demo. El navegador envía la intención de compra, la base y el corte por el transporte actual. El servidor autentica, calcula el plan, adquiere la exclusión y relee los registros completos. En el ensayo condicional, el consumidor interno vuelve a ejecutar Joint con el mapa de esas lecturas. El segundo plan debe coincidir con el primero. El emisor de la decisión exige que el mismo motor de almacenamiento compare y aplique todos los cambios de manera indivisible.

Para el ejemplo vinculado hay 50 lecturas de negocio, 17 sin superposición con destinos. Se agregan el bloqueo vigente y la ausencia del recibo. Hay 185 destinos de negocio, el recibo y la liberación. El recibo liga intento, actor, corte y huella. La prueba de respuesta perdida comprueba el mismo recibo. El ensayo de negativo altera cada registro o lo omite por separado y conserva la escritura de un pago concurrente. Los lectores de rentabilidad e inventario comprueban costo 14 a 16, saldo 10 a 11 y pendiente comercial 2 a 1. Precio 100, cobro 100 y comisión 8 se conservan.

## Coordinación pendiente por escritor

El módulo scripts/lib/v4-oc-frame-coverage.cjs clasifica las rutas obtenidas en la ejecución. Los identificadores del registro son candidatos a inspección. Una coincidencia por familia no demuestra que la operación escriba cada ruta.

- Labor Guard adquiere antes del trabajo y añade proyecciones de páginas, cuentas, finanzas y relaciones en cotizador/labor-guard.js. La cobertura depende del camino concreto y sus opciones. Exigir vigencia y exclusión también al aplicar.
- Ventas y pagos pueden modificar los importes, sus referencias, relaciones, páginas y cuentas. Revisar rutas de venta directa y eliminación por separado. Desde a2ce7387 la vía independiente de desvinculación está retirada. El comando coordinado de eliminación incrementa la revisión de la venta modificada.
- Recuento usa js/core/operational-writes.js, revisa antes de sdk.update. El camino OT en js/core/stock-clean-ot-adapter.v1.js admite transporte directo o conjunto. Verificar al aplicar stock, revisión y enCompra. Un bloqueo durante la recepción no impide que se envíe después una edición calculada antes.
- Los perfiles, permisos, reinicios de acceso y configuración de corte se comprueban completos al aplicar. Mantener la revocación efectiva. Procesos administrativos, mantenimiento y reproyecciones requieren revisión independiente.
- El plan de esta compra no puede impedir por sí mismo otras escrituras que se apliquen después. Debe probarse la coordinación de esos escritores y la conservación de derivados.

## Límite de activación

La función decision.apply es síncrona. Sólo se ha ejecutado dentro del reemplazo indivisible de un árbol en memoria. No usarla con lecturas remotas seguidas de update. No existe aún un proveedor RTDB habilitado para esa operación conjunta. El experimento previo f433 rechazó el PATCH. Este delta no concede permisos, no registra rutas y no corresponde repetir ese candidato. El adaptador experimental anterior se conserva separado para sus regresiones.

Ejecutar node --test test/v4-oc-internal-consumer.test.cjs test/v4-oc-joint-report.test.cjs
