# V4-46 y V4-47 · Continuidad de inventario

Corte e691b9ba. Conservar 183 operaciones y 45 módulos. Sustituir únicamente la descripción de las filas 125 y 170 al regenerar la matriz. El registro compartido permanece en pending y mixed para ambas. No habilita comandos y no se modificó. La aceptación de uso real sigue pendiente.

## 125 · procesos.consultar

Función embebida en Actualizador de precios, ejecutada con la acción actualizador.consultar. El botón llama a ejecutarActualizadorMasivoBiosegur. El trabajo identifica el mismo jobId en la suscripción puntual del SDK a sisventas/procesos/cotizador/{jobId} y en el POST /cotizar-lote. El servidor escribe el avance. No contar un segundo POST por observarlo. Una ejecución de varios lotes puede emitir varias solicitudes de cotización. Se libera la suscripción al concluir. El cliente también puede pedir la eliminación puntual de su señal cuando no quedan entregas inciertas. Mantener la capacidad de ver avance tras minimizar.

Con la configuración sintética sin excepciones, admin y administrativo consultan. Vendedor, técnico, técnico vendedor y distribuidora no inician el trabajo. La política genérica de dominios no es la autorización de esta acción. El cambio reutiliza autorizado() antes de inspeccionar cada snapshot y al limpiar, incluso si cambia la acción o el bloqueo de módulo sin cambio de revisión. Si se retira la autorización no se intenta limpiar la señal desde esa sesión. Confirmar la política de retención de señales huérfanas con el responsable del servicio.

## 170 · tareas.consultar

Política conservada, sin lector, página ni endpoint propio localizado en el corte. No hay evidencia de que se haya eliminado una pantalla histórica. No sumar una consulta independiente. La casilla Solo mis tareas usa agCoincideFiltro con eventos de Agenda ya leídos y compara nombres normalizados. No es control de autoridad ni identidad estable. Los pendientes de proyectos y las tareas internas de carga también son independientes.

La política de lectura contempla tareas u ordentrabajo para roles internos. En pruebas el permiso OT permite el dominio cuando el módulo Tareas no está en el menú. Bloquear ambos impide el acceso por la política. Agenda puede permitir lectura con OT bloqueada y viceversa. Distribuidora queda fuera. Se conservan permission-index, domain-read-policy, los modelos derivados y el historial.

## Actualización reproducible

Ejecutar en la raíz de una copia V4 completa con Node 24. Las salidas se emiten por consola. Guardarlas fuera de los índices oficiales hasta revisar el corte integrado.

    node scripts/qa/v4-secondary-domain-audit.cjs --verify
    node scripts/qa/v4-secondary-domain-audit.cjs --csv
    node scripts/qa/v4-secondary-domain-audit.cjs --merge
    node --test --test-concurrency=2 --test-reporter=tap test/v4-secondary-execution.test.cjs test/v4-secondary-domains-acceptance.test.cjs test/process-start.test.cjs test/v4-architecture-demand.test.cjs test/v4-operation-registry.test.cjs

--merge parte del CSV histórico de 183 filas. Sólo actualiza las descripciones y referencias de los dos casos. No recalcula huellas del resto. En el generador central, corregir la atribución genérica a Proveedores y la descripción de ambos como dominios sin entrada. Regenerar referencias de línea y huellas de app tras combinar hunks, sin cambiar el catálogo de acceso. No sustituir un corte más nuevo por la copia adjunta.

El verificador busca rutas, navegación y literales en los HTML de raíz, scripts locales declarados, núcleo, módulos, SW y fuentes JS del cotizador. Señala cambios en la cardinalidad o en los marcadores esperados. No demuestra ausencia de rutas construidas íntegramente en ejecución, servicios externos o clientes históricos. Reabrir la clasificación ante cualquier lector nuevo, cambio del catálogo o acceso dinámico. Antes de retirar política hacen falta inventario de consumidores externos, revisión de dependencias generadas y aceptación del responsable de permisos.

Las pruebas usan VM, contexto de sesión y funciones de acceso reales con objetos ficticios. Los callbacks se invocan explícitamente, sin medir latencia. Quedan pendientes la interfaz real, permisos efectivos de Firebase, comprobación del avance y baja con un trabajo autorizado, y verificación de red de Agenda. No enviar consultas reales para verificar este parche local.
