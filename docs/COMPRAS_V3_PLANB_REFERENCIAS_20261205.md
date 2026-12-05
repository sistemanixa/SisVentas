# PlanB de referencias: candidato pendiente de validación nativa

No reemplaza la evidencia de 4111/39bc ni está activado.

## Referencias y compatibilidad

El guard completo de veinte referencias permanece en parent.write y en la prueba S3 central del record. También se exige en parent.validate cuando el registro sobrevive. La excepción de validación utiliza el mismo approvedRecord del builder: recibo nuevo, schema2, actor/operación, prueba exacta y operación posterior del original.

Los grants legacy descendientes conservan veto a splitBase y veto SDK a splitManifest; con manifest previo exigen que sobreviva su propia fila. El resumen usa su propia fila, no la existencia del original. Esto cierra el borrado por últimas hojas mientras el padre está referenciado. No se conceden nuevas escrituras de parent. El Gateway legítimo debe seguir pudiendo modificar y borrar un padre liberado: es un control obligatorio, todavía sin resultado nativo en este checkpoint.

Se agregan los dos campos constatados en la captura ficticia de separación: desagrupada=true en original/resumen y eliminación únicamente de compraConjuntaId previamente existente y técnicamente válida. No permite crear ni reemplazar ese puntero.

## Evidencia separada

- PlanB previo al deduplicador: 33/33 Node, sin omisiones. Incluye fuente/resumen por últimas hojas, parent liberado, caso clásico sin manifest y excepción S3 sin parent.write.
- JSON privado 42f0858062f7a6e432104fc49e91e341c4611f1a24b05127acac54e451c4fe7d: 10.018.233 bytes, margen 467.527. El Native Gateway/Guard/Store RAW agotó setup60s; **cero subcasos ejecutados**. No acreditó autoridad ni equivalencia.
- Control independiente 39bc con log GC, mutex y heap por defecto: compiló200 en56.028,79ms; a52s CPU103% de un núcleo, memoria privada1.903MB, memoria global disponible>13GB y sin paginación. No demuestra una causa exclusiva ni modifica el plazo.

## Incrementos estáticos posteriores

withScalarSafety agrega siempre las guardas escalares y de bindings a un cuerpo parentetizado, sobre una copia congelada de bindings. Un WeakSet privado reconoce únicamente esas funciones; Groups evita repetir las mismas guardas externas para ellas. Callbacks ajenos/bound/proxy conservan la protección externa; contenedores no cambian. Revisión estática favorable del auditor, pero **la implementación final y los tests añadidos aún esperan Node/native**. No se ha generado su JSON final.

La identidad manual de propuesta queda cerrada a edit-order: par sourceIndex/sourceHash o newRow:true, mutuamente excluyentes. No se persisten ni otorgan escrituras de negocio. El modelo/UI son de Root/Empleado2; el helper de Rules y sus tres tests aún no se ejecutaron. No se agregaron grants de imagenUrl/proveedorUrl ni excepciones para borrar archivos históricos.

Root mantiene otra puerta de publicación, que excluye Compras. Durante ella no se ejecutan generadores intensivos ni Java/Chrome de este chat. Las siguientes pruebas usarán la traba del sistema con catch ocupado→exit75; no se cambia el límite de setup. SourceIndex/URLs, recuperación histórica, referencias nativas, cadena completa y visual siguen pendientes. No se modificaron Hosting, reglas remotas, puertos8765/8766 ni registros reales desde este chat.
