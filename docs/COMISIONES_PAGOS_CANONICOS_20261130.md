# Comisiones automáticas y cobros canónicos · 30/11/2026

Preparado en rama aislada sobre 46d01c87aef522f5dd1d7cb3afad5e65d8030be4. Sin consultas ni operaciones reales, publicación, cambios de infraestructura, Rules, permisos o comisiones históricas.

## Problema y cambio

Cobros usa cuatro referencias técnicas de venta. El generador automático consultaba sólo `ventaFbKey`, `ventaId` y `venta`; además su filtro `linked` descartaba pagos que tuvieran únicamente `ventaKey`, `ventaGeneradaFbKey` o `ventaOrigenFbKey`. El receptor de eventos también exigía `ventaFbKey`. Una fuente válida para Cobros podía no llegar a la comisión.

El generador ahora enumera candidatos mediante el `PaymentMembershipIndex` vigente: cobertura validada, `queryPaths`, pertenencias exactas de `indexEntries` y originales individuales. El filtro comparte `payment-membership-matcher`; no se inventan coincidencias por nombre, descripción o monto. No se descargan las colecciones completas de ventas o pagos ni se consultan por campo desde este nuevo lector.

Cada carga conserva sus evidencias privadas. Los candidatos se ordenan por clave antes de leerlos, de modo que el orden de llegada de la red no cambie el digest entre las dos cargas. Permanecen las dos cargas del cálculo inicial y de la comprobación anterior a escribir. La finalización registra un `beforeCommit` real: relee cobertura, todos los buckets observados (también vacíos) y cada original candidato, y vuelve a comprobar la cobertura al terminar. En producción ese puerto ya es inyectado por `index.js`; generar una comisión nueva sin dicho puerto falla antes de reservarla. El callback usa `readFresh` directamente, sin entrar en la fachada `working` durante `committing`.

Los eventos admiten cualquiera de las cuatro referencias cuando todas las referencias técnicas presentes identifican una única clave. Referencias divergentes quedan en revisión; no se elige una de ellas arbitrariamente. Se mantienen los tipos/rutas de evento y su autenticación existentes; no se instalan listeners ni sondeos.

Un trabajo incompleto con digest anterior distinto sigue requiriendo conciliación: no se recalcula ni se sustituye su plan. Las comisiones completadas se reutilizan sin modificarlas.

No cambian cálculo económico, costos originales, configuración de participantes, porcentajes, redondeo, reservas, controles deterministas, aprobación ni pagos. La comisión automática sigue pendiente de aprobación; la carga manual administrativa mantiene su aprobación y sus comprobaciones propias. No se modifica ninguna comisión existente.

## Límites y costo

- Máximo seis lecturas concurrentes, drenadas antes de propagar un error.
- Máximo 10.000 candidatos por venta, mismo límite general del snapshot de cobros.
- Máximo 16 MiB JSON UTF-8 por original y 64 MiB de originales por carga. Son límites **materializados**: el SDK ya recibió/decodificó el original antes de medirlos; no son un límite de transferencia de red ni de memoria total del proceso.
- Sin cobertura válida, original faltante, pertenencia corrupta o cambio final, falla cerrado; no interpreta una lectura fallida como cero cobros.
- Conserva la coincidencia de aliases comerciales del matcher canónico. Ese índice de pagos no certifica la unicidad global de números comerciales entre todas las ventas; no se afirma una auditoría global ni se consulta otra colección completa para fingirla. El evento sin una clave técnica única queda en revisión.
- Se conservan por ahora las consultas existentes de gastos y las lecturas de cuentas de los comisionados para comprobar duplicados históricos. Este bloque no demuestra que desapareció toda demora del circuito.

En la fixture genuina de una venta/un pago enlazado sólo por `ventaKey`, la generación coordinada y su comprobación final registraron dos lecturas del original de pago, diez lecturas puntuales de metadatos de pertenencia/cobertura y cero consultas a la colección de pagos. No es medición productiva, no es benchmark de latencia y no prueba ahorro de lectura facturada. No hubo consultas en reposo: el constructor y los controles existentes de ausencia de observadores siguen cubiertos.

## Validación y alcance

- 96/96 casos focales: matriz de cuatro claves, alias canónico, prioridad técnica, pago parcial/completo y replay, cobertura ausente/corrupta, pertenencia faltante, cambios frescos de original/bucket/cobertura, límite de candidatos, drenaje de error, orden de llegada asíncrono y eventos repetidos/ambiguos, además de las regresiones de generación y cadena comercial/cuenta.
- Otro lote focal final, sin solapar los archivos del anterior: 47 aprobados, 27 omitidos por sus emuladores optativos no habilitados; cero fallos. No se atribuyen los omitidos como aprobados ni se ejecutó una suite global.
- Chrome con datos ficticios: 2/2 recorridos de comisión manual administrativa, 390/1280, aprobación en un paso y evento automático posterior sin duplicado.
- Se preparó el índice genuino en las fixtures antiguas y se conectó el callback final al Guard real donde correspondía. No se alteraron expectativas de importes, dueño, aprobación, pagos, historial o stock para acomodar el cambio.

La prueba nativa usa transporte HTTP local con datos ficticios; no equivale a probar Firebase productivo ni toda la facturación. Los emuladores optativos fuera de estos lotes requieren sus entornos y fixtures actualizados al contrato de cobertura y finalización antes de atribuirles una ejecución nueva. El integrador debe comprobar los módulos nativos del artefacto efectivo y su configuración antes de publicar; no basta un commit.
