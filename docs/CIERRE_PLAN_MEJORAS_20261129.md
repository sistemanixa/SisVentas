# Cierre coordinado de mejoras · 29/11/2026

Referencia de trabajo: publicación v3.22.9, fuente funcional `a61e9c202d267e0f6382ef41245c2def3305c03e`, cierre `78ec3bd5de555ab7355ed59794b771305b115a25`. Esta página reúne los pendientes actuales; no sustituye la evidencia histórica de cada publicación. No supone que una rama de Git o una prueba local estén desplegadas.

## Bloques y responsables

| Bloque | Responsable | Criterio de cierre | Estado |
|---|---|---|---|
| Compras → Stock → OT → entrega → instalación y devoluciones/anulación | Chat Abrir SisVentas | Datos ficticios, recepción parcial, stock y remitos únicos, pérdida de respuesta y reintento; composición actual | Entrega solicitada al responsable; no dar por publicada su prueba local anterior |
| Demoras y mediciones | Chat Abrir SisVentas | Tiempos por paso y volumen de consultas; separar medición ficticia de producción; no repetir operaciones reales para medir | Coordinado con el bloque físico; falta entrega final |
| Diecisiete hallazgos históricos de Mantenimiento | Este chat | Reconocer formatos reales sin ignorar faltantes, errores o contradicciones; conservar originales | Corrección local y pruebas específicas; dos referencias de origen efectivamente ausentes, sin reparar datos |
| Coherencia entre módulos y planes | Este chat | Venta, cobro, comisión, cuenta y reporte mantienen una misma operación; una lista vigente y una integración final | Circuito ficticio vigente aprobado; cierre físico y publicación final aún pendientes |

## Hallazgos de Mantenimiento

Se consultaron exclusivamente el índice compacto y campos/referencias puntuales de los diecisiete casos del informe entregado por el titular. El contenido se procesó en memoria: no se guardaron originales, importes, identificadores ni respaldos productivos. La comprobación de referencias transfirió aproximadamente 272 kB y no escribió datos. Se comprobó que la cobertura no hubiera cambiado durante esa lectura; esto no equivale a un snapshot atómico de toda la base.

- Seis haberes mensuales tienen su original de `haberes` y su enlace de regreso al gasto. El auditor anterior no reconocía este circuito.
- Siete gastos de horas extra agrupadas tienen solicitudes explícitas existentes, aprobadas, del empleado esperado y enlazadas al gasto. El auditor sólo reconocía la variante individual.
- Dos SAC usan la identidad histórica de alta directa `sac_nuevo/empleado/semestre/instante`. El productor histórico crea el gasto directamente; no declara un nodo externo que deba existir. Se comprobó la coherencia de los segmentos, sin recalcular importes. El formato actual equivalente es `sac/empleado/semestre`.
- Dos referencias `ctaemp/empleado/movimiento` devuelven ausencia autorizada. Permanecen como hallazgos reales de referencia; no son errores de permiso ni pruebas de un importe incorrecto. El informe original permite identificar ambos casos al titular. No se reconstruyen movimientos desde descripción, monto o nombres.

El auditor corregido añade lectura puntual de haberes por empleado/mes, bajo la autorización de lectura existente. No abre colecciones completas ni amplía Rules. Comprueba identidad canónica del gasto de sueldo, mes y backlink; todos los miembros explícitos de un grupo de horas, empleado y aprobación; y la identidad propia de un SAC directo. Los formatos inválidos, contradictorios o desconocidos siguen requiriendo revisión. Un acceso denegado sigue siendo «no comprobable», nunca ausencia ni éxito. El límite de grupos es de cien solicitudes y las lecturas conservan tres trabajadores y memo sólo por ejecución.

Estos controles no concilian importes, no revisan adjuntos y no certifican integridad contable total. Reconocer un SAC directo no prueba su cálculo histórico ni la ausencia global de duplicados.

### Decisión pendiente sobre los dos orígenes ausentes

Conservar ambos gastos y sus pagos sin cambios. Antes de cualquier reparación se necesita determinar con evidencia histórica si corresponde restaurar un movimiento original perdido o corregir una referencia obsoleta. Esta corrección de auditoría no autoriza ninguna de esas escrituras. No anular, recrear, recalcular ni quitar el aviso para obtener un informe sin hallazgos.

## Validación de este bloque

- Auditor y contexto de Mantenimiento: pruebas de formatos positivos, ausencia, backlink ajeno, empleado/período contradictorios, permisos, límites, cancelación y sanitización. Sin nuevas escrituras.
- Índice activo completo en Chrome, 390/1280: las revisiones permanecen en Mantenimiento, informe y cancelación coherentes, cero escrituras de negocio. Datos ficticios y transporte de pruebas; no es una auditoría productiva de todos los gastos.
- Circuito comercial existente `commercial-complete-sale-chain.test.cjs`: una misma base ficticia para alta, consulta, cobro, generación de comisión, Cuenta corriente y reporte. Aprobado sin reconstruir la fuente entre pasos. No acredita por sí solo el circuito físico ni el servidor desplegado.
- Auditor de Ventas/Cobros: paginación completa, pertenencia exacta, referencias puntuales, cobertura, cancelación y conservación del resultado parcial aprobados. No se volvió a ejecutar sobre miles de registros reales como prueba incidental.

La puerta completa vigente se ejecutará sobre la integración final preparada para publicar; no se reutiliza el PASS de v3.22.9 como certificación de este cambio.

## Documentos anteriores

`PLAN_INTEGRAL_ETAPA1.md`, `PLAN_DOMINIO_LABORAL.md` y las anotaciones antiguas de `PENDIENTES_ACTUALES.md` conservan su evidencia histórica. Sus versiones y pendientes no se deben ejecutar automáticamente sobre v3.22.9. `MANTENIMIENTO_REVISION_LOCAL_20261126.md` explica la auditoría inicial, no el estado de despliegue posterior. Las publicaciones verificadas están en `CONTEXTO_ACTUAL.md`. La matriz de esta página es la lista coordinada para este cierre; no se borran planes, pruebas ni hashes históricos para aparentar que no quedan pendientes.

## Integración y publicación

Trabajos aislados, sin editar los mismos archivos entre chats. La rama de este bloque parte de la versión publicada. La referencia `origin/main` observada durante el arranque contiene una línea histórica y no es descendiente de ese cierre; no se mezcla automáticamente ni se hace push forzado. Entrega por commits revisados, una sola integración final y publicación coordinada según el alcance autorizado. No desplegar trabajo del otro chat mientras siga expresamente indicado «sin publicar».
