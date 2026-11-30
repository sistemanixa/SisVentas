# Cierre coordinado de mejoras · 29/11/2026

Publicado conjuntamente como v3.22.10 por autorización posterior del titular: fuente 34d0f8672d28342727738f8bd9622ffb916e3a1a. Web, marcadores, Service Worker y aviso oficial verificados; ventana existente recargada conservando Órdenes de compra. Las dos referencias históricas se postergan expresamente sin modificar datos. El texto de validación local inferior conserva la secuencia y límites de los ensayos, no una publicación pendiente. Detalle de cierre en CONTEXTO_ACTUAL.md.

Referencia de trabajo: publicación v3.22.9, fuente funcional `a61e9c202d267e0f6382ef41245c2def3305c03e`, cierre `78ec3bd5de555ab7355ed59794b771305b115a25`. Esta página reúne los pendientes actuales; no sustituye la evidencia histórica de cada publicación. No supone que una rama de Git o una prueba local estén desplegadas.

## Bloques y responsables

| Bloque | Responsable | Criterio de cierre | Estado |
|---|---|---|---|
| Compras → Stock → OT → entrega → instalación y devoluciones/anulación | Chat Abrir SisVentas | Datos ficticios, recepción parcial, entrega parcial de la misma fila, stock y remitos únicos, pérdida de respuesta y reintento; composición actual | Selector real conectado; 77 pruebas afectadas aprobadas, incluyendo seis archivos de integración y caso exacto de una fila de tres. Visual/teclado/cancelación 390/1280 aprobados. Integrado en f254a703; puerta final aprobada |
| Demoras y mediciones | Chat Abrir SisVentas | Tiempos por paso; separar medición ficticia de producción; no repetir operaciones reales para medir | Mediciones locales completas, detalladas abajo. La reducción de consultas de Compras ya estaba publicada en v3.22.9; no se promete latencia productiva nueva |
| Diecisiete hallazgos históricos de Mantenimiento | Este chat | Reconocer formatos reales sin ignorar faltantes, errores o contradicciones; conservar originales | Corrección local y pruebas específicas; dos referencias de origen efectivamente ausentes, sin reparar datos |
| Coherencia entre módulos y planes | Este chat | Venta, cobro, comisión, cuenta y reporte mantienen una misma operación; una lista vigente y una integración final | Circuitos comercial y físico aprobados por separado, integrados en esta rama. Puerta conjunta final aprobada; publicación no ejecutada |

## Entrega física y mediciones

El cierre del otro chat está en `QA_COMPRA_STOCK_OT_V3229_20261129.md`, con prueba reproducible `qa-current-receipt-to-install.integration.cjs`. Parte de v3.22.9, prepara el grafo real sobre originales ficticios y usa rutas/escritores actuales, con persistencia y autenticación de fixture. No equivale al runtime productivo ni a una prueba nueva de Rules remotas.

Recibir dos de tres deja una sola recepción, dos reservadas y una pendiente. Entregar produce un remito de dos. Instalar consume dos una sola vez. Devolver una deja una instalada, una devuelta y reintegra una al stock general. Perder la respuesta después de cada guardado y consultar/reintentar conserva los registros y el número de commits. Anular esa misma compra después del consumo o de la devolución parcial se rechaza por stock/reserva insuficiente, sin alterar el negocio. Una compra manual recibida con stock disponible sí se anula conservando historial en el ensayo específico.

| Paso | Mediana local sin corte | Mediana local con respuesta perdida y consulta |
|---|---:|---:|
| Recibir | 134 ms | 274 ms |
| Entregar | 64 ms | 281 ms |
| Instalar | 80 ms | 274 ms |
| Recibir devolución | 67 ms | 283 ms |

Tres corridas de cada variante, sin tiempo de red productiva, anteriores a conectar el selector parcial: son una referencia de diagnóstico, no un benchmark de la interfaz corregida. La devolución se ensaya con rendición previa. El corte artificial espera cien milisegundos; no atribuir esos tiempos a mejoras del servidor. La observación productiva anterior de 7,34 s no tiene desglose interno y no se repite una operación real para comparar. Esta entrega amplía pruebas y evidencia y conecta el selector frontend ya existente; no modifica escritores de Compras/OT ni introduce caché, polling, permisos o infraestructura.

El selector permite elegir una cantidad del renglón, sin fraccionar artificialmente la venta/OT para simular la entrega parcial. Una sola confirmación envía las cantidades elegidas al protocolo vigente. Se conservan contexto, sesión, preparación del servidor y recuperación. Limita por cantidad pendiente; no presenta como conocido un máximo de reserva propia que el endpoint no suministra. La política de regularización física existente del servidor no se modifica: no se certifica un nuevo veto por reserva propia ni se traslada la autorización al navegador. En el caso ensayado no hubo regularización y la reserva ajena permaneció intacta.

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

Puerta vigente sobre la integración `9244dcf6`: exit0, 12.122 casos = 11.977 aprobados + 145 omisiones; cero fallos y cero cancelaciones. Cinco lotes: 2906/2852/2434/2386/1544, con 2895/2849/2405/2351/1477 aprobados. Node v24.17.0. No se reutiliza el PASS publicado de v3.22.9 como certificación de este cambio.

La revisión adicional de los consumidores del helper físico detectó nueve fallos de preparación en tres archivos `.integration.cjs` que no forman parte de esa puerta: recepción rechazada por falta de admisión coordinada antes de avanzar al navegador. Las dos variantes nuevas con grafo instalado pasaron. Corregida esa preparación por el responsable (`d05edc2f`), los seis consumidores arrojaron seis aprobados y diez fallos de UI. La inspección del producto confirmó que `deliver()` entregaba toda la cantidad pendiente sin invocar el selector existente. La variante nueva separaba renglones 2+1: probaba entrega por renglón, no entrega parcial de una misma fila vendida por tres. Se corrigió en `6551bc7d`, integrado como `f254a703`, conectando el selector real. Los seis archivos y los focales afectados pasaron (77 casos). Se conservaron cantidades e inventario económico; se actualizaron expectativas obsoletas de metadatos de custodia y del antiguo puente SDK, comprobando ahora recibos/proyecciones atómicos y cero uso de ese puente. Quince focales de selector, contexto y recuperación aprobados; no sumar ese subconjunto otra vez a los 77. Capturas oscuras y foco/Tab/Enter/Escape/scroll revisados a 390/1280. El PASS de la puerta general anterior no certifica este cambio de producto: se inició una nueva puerta sobre f254a703.

La nueva puerta sobre `f254a703` terminó con exit0: 12.122 casos, 11.977 aprobados, 145 omisiones, cero fallos y cancelaciones. Mismos cinco lotes y selección vigente; los totales de ambas ejecuciones no se suman. Log final privado `maintenance-improvements-selector-final-gate-20261129.private.log`. Sintaxis de los tres módulos de producto y `git diff --check` aprobados. No se publicó, no se actualizó el aviso oficial ni se modificaron Rules/servicios/stock/finanzas productivos. Tampoco se anuncia visible en el navegador del titular: las pruebas visuales fueron en navegadores aislados con datos ficticios.

## Documentos anteriores

`PLAN_INTEGRAL_ETAPA1.md`, `PLAN_DOMINIO_LABORAL.md` y las anotaciones antiguas de `PENDIENTES_ACTUALES.md` conservan su evidencia histórica. Sus versiones y pendientes no se deben ejecutar automáticamente sobre v3.22.9. `MANTENIMIENTO_REVISION_LOCAL_20261126.md` explica la auditoría inicial, no el estado de despliegue posterior. Las publicaciones verificadas están en `CONTEXTO_ACTUAL.md`. La matriz de esta página es la lista coordinada para este cierre; no se borran planes, pruebas ni hashes históricos para aparentar que no quedan pendientes.

## Integración y publicación

Trabajos aislados, sin editar los mismos archivos entre chats. La rama de este bloque parte de la versión publicada. La referencia `origin/main` observada durante el arranque contiene una línea histórica y no es descendiente de ese cierre; no se mezcla automáticamente ni se hace push forzado. Entrega por commits revisados, una sola integración final y publicación coordinada según el alcance autorizado. No desplegar trabajo del otro chat mientras siga expresamente indicado «sin publicar».

La autorización posterior revocó ese freno para publicar el conjunto integrado. Se publicaron únicamente activos web revisados (740; 732 preservados, ocho nuevos/cambiados), con once comprobaciones RAW y de cabeceras en el dominio real. No se desplegaron cambios de servidor, reglas o políticas de stock ni se repararon históricos. La publicación no convierte las mediciones ficticias en una prueba de latencia productiva ni los informes de Mantenimiento en una certificación contable.
