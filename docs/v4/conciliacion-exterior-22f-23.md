# Conciliación de costos de Exterior y habilitación de cobros

**Decisión recomendada.** Con índice financiero activo, mantener la alternativa 23 sin activar. Las dos políticas locales revisadas impiden aplicar su lote. La variante 22f puede dejar las referencias desactualizadas. Para cierres anteriores, apartar de la conciliación automática toda venta con una diferencia, incluso si el sistema permitiría cobrar. Conservar originales, comprobantes y pendientes. La alternativa 23 no corrige cierres ya proyectados.

Este documento describe una decisión operativa y pruebas aisladas con datos ficticios. No autoriza cobros, anulaciones, migraciones, activación, cambios de permisos ni modificaciones de históricos.

## Diferencia entre las dos variantes

| Variante | Qué sucede al aplicar costos de Exterior | Consecuencia |
|---|---|---|
| 22f | Actualiza páginas comerciales, cuentas y relaciones. Si ya existe el índice financiero, las dos huellas de la venta pueden conservar el valor anterior. | Rentabilidad puede mostrar el resultado correcto y la cobertura puede indicar que está lista, aunque el guardado de un cobro o de su anulación falle. |
| 23 | Reutiliza la validación de ventas de la proyección comercial. Cuando el índice está instalado y concuerda con el original previo, calcula la renovación de ambas huellas y el avance de la revisión una vez por lote. | El comprobante se conserva. Una discrepancia bloquea la publicación de los índices y deja la operación pendiente para revisión. |

El manifiesto 23 conserva las 22 entradas de 22f y agrega `cotizador/purchase-exterior-close-projections.js`. Su huella LF coincide con la solución aislada fin22. El paquete incorpora también el control de la hoja en el archivo de construcción. Aplicar una sola variante. La comprobación de fuentes no acredita que una imagen esté desplegada o admitida.

## Bloqueo de admisión con índice activo

Seguridad contrastó las reglas locales identificadas por los prefijos de huella `A5AF4D9C` y `14968e98`. En ambas, la escritura de `sv_sale_financial_dependencies` exige simultáneamente un identificador de proyección comercial de Compras nulo y la versión 1 del escritor financiero. El contrato de `purchase-commercial-projector.js` y `labor-guard.js` emite un identificador de proyección no nulo y versión financiera 0. La guarda tampoco admite habilitar ambos modos a la vez. Modificar sólo la versión no resolvería la incompatibilidad. La ruta de aplicación no cuenta con otra concesión identificada para estas entradas.

Es un contraste estático de los dos juegos de reglas y del contrato de escritura. No se verificó un rechazo nativo en esta ronda ni se consultó la configuración desplegada. Los siete controles locales independientes reportados por Seguridad no equivalen a admisión remota. La prueba en memoria de la variante 23 demuestra el cálculo correcto si el proveedor admite el lote completo.

**Criterio de corte.** Con índice activo, descartar el uso automático de 22f para estos cierres y mantener 23 en ensayo. Exigir un escritor autorizado y una prueba integral de admisión y rechazo de la misma operación indivisible antes de reconsiderarlo. Si el cierre ya se aplicó y el lote de proyección queda bloqueado, conservar el comprobante, el pendiente y el estado de actualización. No fraccionar el lote, ocultar la existencia del índice, modificar identidades, deshabilitar validaciones ni repetir la compra. La ausencia total acreditada constituye un caso distinto sin destinos financieros. Tampoco acredita por sí sola la admisión del resto de la operación.

## 1. Identificar la operación antes de comparar

- Usar una lectura autorizada de la misma base, con sesión y permiso vigentes. Identificar la venta por clave técnica y comprobar el ciclo cuando exista. Conservar el identificador de operación del cierre. Una coincidencia por fecha, importe, nombre o producto no identifica un renglón.
- Ante respuesta perdida, consultar el intento y el comprobante de la misma operación. No volver a emitir la compra, un cobro ni una anulación para diagnosticar. Un diario V3 sin base acreditada queda en revisión. Si se comprueba la base de origen y existe el comprobante, verificar allí. Evitar la resolución automática en V3 si falta constancia, porque su lector puede reenviar el lote.
- Consultar `sv_purchase_pending/<operación>`. Si sigue pendiente, comprobar también el conjunto de pendientes, `sv_purchase_commercial_active`, `sv_purchase_changes/<operación>`, `sv_purchase_exterior_receipts/<operación>` y `sv_purchase_exterior_drafts/<lista>`. Deben concordar operación, actor original, lista, huella de intención, estado confirmado y revisiones. Requerir registros, pruebas y destinos completos, sin repeticiones ni otra operación activa incompatible.
- Reconstruir la imagen **anterior** con el comprobante y las relaciones autorizadas. Contrastar cada destino con el documento **posterior** persistido. Si ya hubo una operación legítima posterior, usar su evidencia y la revisión vigente. Nunca restaurar una venta antigua sobre un pago posterior.
- Si el evento ya terminó y consta aplicado, repetir el proyector sólo devuelve que fue procesado. La ausencia de pendiente por sí sola tampoco demuestra que el negocio se confirmó.

## 2. Conciliar los importes

Vincular la orden, la recepción y el renglón de origen mediante sus identificadores y el índice de línea. Contrastar unidades recibidas, costo real del lote, cotización y logística acordadas. Usar la porción de compra atribuible a cada renglón y mantener el costo histórico del resto. No duplicar logística ni imputar todo el costo al primer renglón de un producto repetido. No sustituir valores históricos por el catálogo actual.

| Ejemplo en ARS | Antes | Comprobante | Costo posterior de la venta |
|---|---:|---:|---:|
| Producto P, línea 0, tres unidades | 300 | 2 × 220 | 100 + 440 = 540 |
| Producto P, línea 1, dos unidades | 300 | 1 × 440 | 150 + 440 = 590 |
| Total | 600 | 880 | 1.130 |

Los 880 ya incluyen 80 de logística. La venta conserva sus precios unitarios de 500 y 750, neto de 3.000, IVA de 630, total de 3.630, cobros previos de 500 y saldo de 3.130. La comisión aprobada permanece en 90 y la pendiente de 42 conserva su estado. El resultado pasa de 2.310 a 1.780. Un segundo intento sobre una línea recibida no debe alterar esos valores. Una preparación todavía abierta con una revisión nueva es otro caso. Este ejemplo no acredita todos los supuestos de faltantes, excedentes o monedas.

## 3. Decidir si el índice es utilizable

La raíz financiera es `sv_sale_financial_dependencies/v1`. Para una venta terminada, efectuar las siguientes cinco lecturas puntuales como diagnóstico. Las lecturas de operación y comprobante del apartado 1 son adicionales si todavía no se dispone de ellas. Reutilizar datos sólo dentro de una operación con el mismo contexto vigente.

| Orden | Lectura | Comparación exigida |
|---|---|---|
| 1 | `<raíz>/coverage` | Validar esquema, disponibilidad, generación, revisión positiva, contadores, huellas de fuentes y cero referencias sin resolver. |
| 2 | `sisventas/ventas/<clave>` | Verificar la venta autorizada y su identidad. Calcular la imagen canónica y su huella con el modelo financiero y la normalización de RTDB. |
| 3 | `<raíz>/records/<digest de la ruta completa de venta>` | Comparar la imagen completa, incluidas identidad, referencias y huella. El identificador del registro deriva de la ruta, mientras que la huella deriva del contenido. |
| 4 | `<raíz>/sales/<clave>` | Exigir la misma generación de cobertura y la misma huella del original. |
| 5 | `<raíz>/coverage` | Releer y comprobar igualdad completa con la primera lectura. Si cambió, descartar el diagnóstico. |

Los pasos 2 a 4 son independientes después de comprobar el acceso. Las cinco lecturas permiten detectar inconsistencias puntuales. Para autorizar una escritura se requiere además coordinación, vigencia y revalidación de los originales y destinos al confirmar. Dos lecturas de cobertura iguales no protegen por sí solas frente a un escritor ajeno que omita avanzar la revisión.

**Cuando la compra sigue pendiente**, la imagen financiera esperada es la anterior al cierre, reconstruida desde la evidencia. Compararla directamente con la venta ya modificada produciría un falso conflicto. La variante 23 exige que esa imagen y su resumen sean exactos, y que en la imagen financiera nueva sólo cambie la huella del contenido. Los documentos de negocio pueden reflejar los cambios de costo autorizados. Revalidar todas las lecturas antes de publicar conjuntamente los derivados y retirar el pendiente.

| Situación | Conducta conservadora |
|---|---|
| Índice instalado y ambas referencias coherentes | Admitir la venta en la conciliación, sujeta a los demás controles. |
| Falta cobertura | Confirmar ausencia de toda la raíz por consulta superficial autorizada al preparar y al confirmar. Sólo la ausencia acreditada permite continuar la vía compatible sin índice. No crearlo automáticamente. |
| Raíz parcial, lectura denegada o fallida, identidad incierta, generación cruzada o revisión cambiante | Excluir temporalmente y conservar evidencia. No asumir ausencia ni sustituir por cero. |
| Registro principal incorrecto, solo o con el resumen | El guard financiero rechazó cobro y anulación con 409 y ninguna escritura. Conservar el bloqueo hasta conciliación autorizada. |
| Sólo el resumen es incorrecto | Excluir igualmente. El guard anterior puede aceptar el comando y reemplazar ese resumen sin verificar su valor anterior. No usar esa escritura como reparación. |
| Cierre antiguo terminado con inconsistencia | Separar el caso, registrar motivo, claves, generación y revisión en el entorno autorizado. Solicitar revisión independiente contra originales y comprobantes. No reabrir, editar huellas manualmente, retirar controles ni borrar el historial. |
| Operación en curso con una diferencia | Conservar pendiente y comprobante. No publicar la vista como vigente. Resolver sólo la proyección cuando exista evidencia suficiente. |

Mantener identificados los casos excluidos y la cantidad de ventas pendientes. Si afectan un total, marcarlo incompleto. No quitar la venta de los originales, cambiar su deuda, recalcular comisiones ni presentar un resultado parcial como definitivo.

## 4. Lecturas y costo incremental de 23

Medición de cuerpos JSON UTF-8 en memoria, con datos ficticios. Incluye preparación y relectura final de las referencias financieras. Los valores son incrementos frente a 22f, sin cabeceras, latencia, facturación ni tráfico real.

| Caso | Lecturas adicionales | Bytes recibidos | Destinos añadidos al lote | Bytes adicionales del lote |
|---|---:|---:|---:|---:|
| Una venta, dos líneas del mismo producto | 6 | 2.114 | 3 | 1.258 |
| Dos ventas, dos líneas cada una | 10 | 3.172 | 5 | 1.942 |
| Índice ausente acreditado | 4 | 16 | 0 | 0 |

Con N ventas afectadas e índice montado, el incremento es 2 × (1 + 2N) lecturas. Cuando cambian todas las ventas se añaden 1 + 2N destinos en el mismo lote. Se cuenta por venta, no por línea. En el caso integral de una venta, las lecturas distintas de preparación pasaron de 43 a 46 y los destinos de 58 a 61. Los 58 anteriores coincidieron. La consulta de un evento ya cerrado necesitó una lectura del pendiente y ninguna escritura. El diagnóstico de cinco lecturas del apartado 3 es una recomendación separada, no un sondeo o una segunda etapa obligatoria de cada cierre.

## 5. Evidencia y límites de aceptación

- V3 `f6d65558` y V4 `50ccee8f`, servidor de referencia 22f y alternativa fin22 con la misma hoja de Exterior de 23. Comparación local de las 23 huellas LF. Sin acceso a datos reales.
- En 18 controles locales se verificaron reconstrucción financiera íntegra, revisión avanzada una vez, coherencia de las contribuciones al historial del caso, ausencia de escrituras sobre originales, fallos, concurrencia y recuperación. La comparación adicional de los 58 destinos no se suma como flujo nuevo.
- Dos pruebas de extremo a extremo en memoria, una por cliente, confirmaron un cierre con respuesta perdida, cobro posterior de 100 y anulación de ese mismo cobro. Cobrado 500 → 600 → 500. Saldo 3.130 → 3.030 → 3.130. Reabrir y repetir con los mismos identificadores no añadió escrituras. En un caso independiente se anuló el pago previo de 500 y el saldo quedó en 3.630. Son pruebas de consistencia, sin efectos externos.
- El registro del guard y las proyecciones se probaron con transporte e identidad sintéticos. La aceptación requiere verificar el entorno autorizado, la admisión del lote y los controles de concurrencia reales. Este documento no propone modificar reglas ni habilitar accesos. Las operaciones anteriores fuera del índice siguen pendientes de revisión individual.

### Referencias portables

| Elemento | Referencia |
|---|---|
| Selección de proyector y verificación final | `cotizador/purchase-commercial-projector.js`, función `process` |
| Comprobante y reconstrucción previa | `cotizador/purchase-exterior-close-projections.js` y `cotizador/purchase-exterior-close-before.js` |
| Cotejo financiero | `cotizador/purchase-commercial-projections.js`, funciones `refreshSales` y `financialPath` |
| Imagen y reconstrucción íntegra | `cotizador/sale-financial-dependencies-model.js`, funciones `validateCoverage`, `image`, `sourceDigest` y `prepare` |
| Control parcial en cobros | `cotizador/sale-financial-dependencies-delta.js`, líneas 11 y 15 de la referencia |
| Manifiesto 23, SHA256 | `a0f48b69ce8b2948f57cc910c9493b5f9c09b5753a1df8e9697dee1d0a91bafd` |
| purchase-exterior-close-projections.js en 22f, SHA256 LF | `055ad0a000fb9cf71128e46dd2234064b70324ff697e5bb152dc0da7770a268c` |
| purchase-exterior-close-projections.js en fin22 y 23, SHA256 LF | `1194283574616ce00f24350f7b14f06e07869d7e816ce98b1217319ea20fdc56` |
| Evidencia de proyección, SHA256 de final.tap | `307ec242a9c35cb4d498681253ba5385e0593bbe15c4993e7149ef17578e8665` |
| Evidencia de comandos, SHA256 de payment2.tap | `4db134200a729d2c8ba0e72d1425f826df57384cd8ca155823828a77f45706f7` |
