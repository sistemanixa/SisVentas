# Ensayo local Joint con SQLite

Desde la raíz de SisVentas con Node 22.23.4, ejecutar explícitamente

    node --test --test-reporter=tap test/joint-local/run.cjs

El archivo no usa el sufijo de la suite normal. Requiere node:sqlite, experimental en Node 22. No necesita paquetes instalados, servidores ni variables de entorno. Usa los modelos, el consumidor Joint y las fixtures sintéticas del repositorio.

Los primeros ocho casos ejercitan procesos concurrentes, identidad del intento, pérdida del acuse con reapertura en un proceso nuevo, interrupción antes del acuse, vencimiento y cambio de corte. Los siete siguientes ejercitan una orden vinculada y cambios independientes de titular y pago después de la última lectura. Se compara el árbol completo y la cantidad de acuses y orígenes.

Cada caso crea su propio directorio en os.tmpdir(). Tras cerrar SQLite comprueba identidad y ubicación, retira únicamente los archivos SQLite conocidos y elimina el directorio vacío sin recursión. Un archivo inesperado provoca fallo y se conserva. La interrupción forzada se limita al hijo escritor. Un corte del equipo o del proceso padre puede impedir la limpieza.

Prototipo de recepción con árbol sintético en una fila y acuse en la misma transacción local. No valida Firebase, persistencia de la intención del cliente ni despliegue. No montar en producto.

## Fase 3 sobre 9971cfac y paquete 941

    node --test --test-reporter=tap --test-name-pattern=phase3 test/joint-local/run.cjs

Nueve pruebas adicionales. Dos ingresos de una unidad sobre la misma orden de venta y una anulación por ingreso incorrecto con declaración ficticia de custodia. Se comprueba saldo 10 → 11 → 12 → 10, revisión física 1 → 4, revisiones de lectura de orden y stock con sus espejos, y conservación de la venta y el pago respecto del instante anterior a anular. No prueba custodia física ni establece un criterio de recosteo.

Cada origen se valida íntegro con Identity.verify y se compara como precondición completa. El contrato no tiene un campo de revisión propio del origen. La anulación sólo añade reversedBy. Se intercalan cambios unitarios por otra conexión después de planificar y antes de obtener el bloqueo. El árbol final debe coincidir con el anterior más ese único cambio. Tras pérdida de acuse, procesos nuevos leen el comprobante y repiten la consulta Joint sin volver a escribir. Falta de cualquiera de los dos orígenes impide reconocer el replay. Sólo se interrumpe el escritor, no el proceso padre.
