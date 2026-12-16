# Ensayo local Joint con SQLite

Desde la raíz de SisVentas con Node 22.23.4, ejecutar explícitamente

    node --test --test-reporter=tap test/joint-local/run.cjs

El archivo no usa el sufijo de la suite normal. Requiere node:sqlite, experimental en Node 22. No necesita paquetes instalados, servidores ni variables de entorno. Usa los modelos, el consumidor Joint y las fixtures sintéticas del repositorio.

Los primeros ocho casos ejercitan procesos concurrentes, identidad del intento, pérdida del acuse con reapertura en un proceso nuevo, interrupción antes del acuse, vencimiento y cambio de corte. Los siete siguientes ejercitan una orden vinculada y cambios independientes de titular y pago después de la última lectura. Se compara el árbol completo y la cantidad de acuses y orígenes.

Cada caso crea su propio directorio en os.tmpdir(). Tras cerrar SQLite comprueba identidad y ubicación, retira únicamente los archivos SQLite conocidos y elimina el directorio vacío sin recursión. Un archivo inesperado provoca fallo y se conserva. La interrupción forzada se limita al hijo escritor. Un corte del equipo o del proceso padre puede impedir la limpieza.

Prototipo de recepción con árbol sintético en una fila y acuse en la misma transacción local. No valida Firebase, anulación, persistencia de la intención del cliente ni despliegue. No montar en producto.
