# Fases 1 y 7 · V4 cbd070e8

Auditoría estática de 510 fuentes y documentos del corte. Abrir docs/v4/coverage/result/183.csv por operación, docs/v4/coverage/result/45.csv por responsable funcional propuesto. El responsable señala el área que debería aprobar el retiro. No presupone una designación formal. Los destinos relacionados por módulo no se suman como llamadas.

El registro y la tabla de d31 contienen los mismos 183 IDs y 45 módulos. Cero altas y bajas de ID. El cambio de registro amplía clientes.eliminar con domicilios, cuentas, páginas, vínculos y comprobante. Son dependencias de decisión, no permisos de lectura. Hay 69 mapped y 114 pending del registro técnico. Clasificar las rutas no cierra esos pendientes. Procesos escucha el jobId de cotización. Tareas sólo declara política, sin lector propio localizado. Verificar de nuevo si aparece una ruta dinámica o lector externo.

Clasificación principal sin sumar pasos dos veces. 19 locales, 57 Firebase, 13 Firebase con evento, 56 comandos, 31 servicios, 3 selecciones de transporte OT, 2 compatibilidades de separación anterior, 1 política y 1 diagnóstico local. La columna principal clasifica el paso dominante. Las columnas por paso distinguen preparación local, SDK, REST Firebase, servicio propio o externo y segundo plano. Una rama posible depende de activación y rol. El guion indica que no se asignó un paso separado. La evidencia de entrada es una referencia literal y puede ser un símbolo compartido. No acredita una ejecución.

Complementos identifica 16 recorridos fuera del recuento, incluidos alta, edición y baja lógica de empleado, estado de cliente, conversión, retorno y cierre de Caja. Fondo distingue 16 eventos, señales o destinos internos, incluido un diagnóstico y cinco exportaciones push condicionales. Los tres endpoints push de configuración y dispositivo sólo figuran en rutas. Son perspectivas del mismo sistema, no altas en el registro.

Rutas consolida 138 acciones en 132 claves servicio, método y destino, con los siete comandos de emitirFactura en una sola fila. Conserva rutas homónimas de servidores diferentes y señala las alternativas sin despliegue probado. Incluye rutas de constantes, familias dinámicas, proveedores y funciones. No es un barrido de todo destino externo posible. Inventario reemplaza las atribuciones genéricas de cinco archivos por cada acción de Oficina con cuatro referencias directas del adaptador. Separa el conteo OT y el ajuste SDK por SKU. No se borró código de aplicación ni se modificó el inventario V3.

Verificar en una copia limpia del Git indicado con Node 22 o posterior, desde la raíz Git después de aplicar el parche, usando PowerShell
    $env:V4_SOURCE='.'
    node scripts/v4-coverage/verify.cjs $env:V4_SOURCE regenerado
    node --test scripts/v4-coverage/check.test.cjs "$env:V4_SOURCE/test/server-action-inventory.test.cjs"

El verificador compara fuentes con finales de línea normalizados, decisiones, tablas y cobertura con scripts/v4-coverage/expected.json. No actualizar esa referencia automáticamente. Revisar antes las diferencias de evidence.json. Dos generaciones idénticas. 11/11 pruebas locales, siete mutaciones negativas en memoria, control y tres de contrato existente. Uso, latencia, permisos efectivos, proveedores, listeners y recuperación tras cortes pendientes de prueba autorizada con interfaz real y Firebase original.

Corte actualizado desde cd0ae9d5. Cambiaron las huellas de la aplicación, operational-writes, inventory-count, sale-budget-transition y commercial-document-controls. El recuento incorpora verificación REST de ambos puntos tras reabrir, por intento y SKU, sin reenvío. Sin cambios en IDs ni grupos.

Corte del 17 de diciembre. Se cotejaron las 49 fuentes modificadas desde cd04c12e. Cambiaron las decisiones descriptivas 4, 60, 125 y 170, además de las referencias de línea. Agenda mantiene una escucha puntual al borrar, Empleados compara ficha, cuenta y haberes, Procesos es una función del Actualizador de precios y Tareas no presenta lector propio. El inventario registra la política conservada.
