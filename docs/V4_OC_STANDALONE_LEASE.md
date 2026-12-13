# Ensayo local OC fd43a523

Paquete acumulado. Sustituye OC-lease-fd43.patch. El servicio conserva el nombre de archivo anterior por compatibilidad. Sólo acepta loopback demo y transporte inyectado. Sin registro HTTP ni cambios de permisos.

El ensayo acepta varios productos dentro del límite de condiciones. Sin venta se comparan once registros completos y seis destinos para un producto y dos registros adicionales por cada producto distinto. La prueba en memoria con dos productos comprueba que un cambio en el segundo deja la orden completa sin confirmar. Con venta se reconstruyen también Graph, finanzas, páginas, cuentas y forma de origen. Límites experimentales de 64 condiciones, 256 destinos y 256 KiB del plan. Anulaciones excluidas.

El primer plan liga identidad, corte y solicitud. Un PUT solicita sv_labor_guard global por cinco segundos. Bajo exclusión se releen todas las condiciones en paralelo y se vuelve a ejecutar el servicio con esos registros. Antes de enviar se exige más de un segundo restante y coincidencia completa de planes. La autorización de forma se deriva del primer plan validado y se consume para el segundo. Un PATCH incluye proyecciones, recibo y cierre. Ante respuesta incierta se verifica el mismo recibo sin reenviar.

## Comprobación

Ejecutar node --test test/v4-oc-standalone-lease.test.cjs. La suite Node usa memoria. Para Firebase local importar run de test/helpers/v4-oc-lease-local.cjs en el arnés de emulador. Pasar kind standalone o linked, databaseURL loopback demo, seed de árbol sintético en instancia vacía, read puntual, accessToken local y trace vacío. Usar namespace nuevo para cada caso. El arnés verifica cada destino después de confirmar. El actor de negocio es sintético.

## Antes del corte

1. Compilar reglas privadas que cubran todas las familias leídas y escritas, incluidas cuentas y pagos. Verificar admisión de propietario, denegación tardía y cierre con vigencia en servidor.
2. Ejecutar ambos casos y carreras con datos sintéticos. Confirmar recibo, ausencia de parciales, bloqueo de escritores concurrentes y relectura completa.
3. Acreditar escritores privilegiados y lecturas anteriores al bloqueo con escritura posterior. Comprobar contención del bloqueo global y tiempos reales.
4. Resolver los límites de volumen y casos fuera de alcance, conectar autenticación real y recuperación en aplicación sólo tras aprobación. No activar con esta entrega.
