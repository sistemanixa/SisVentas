# V4 · Matriz de admisión de operaciones comerciales

Revisión documental de ensayos anteriores con datos ficticios. No autoriza activación. Las versiones indicadas son el mínimo **demostrado para el alcance descrito** o un requisito para el siguiente ensayo. Cuando no hubo confirmación integral, no hay versión habilitable identificada. Una prueba de cálculo, una escritura aislada o un rechazo sin control positivo no acreditan el circuito completo.

## Referencias reproducibles

| Identificador | SHA-256 | Alcance |
|---|---|---|
| 5D8894CB | `5d8894cbfa2c5525aa9824da15e178924eb26b5e637491669b72d2f127289b95` | Reglas íntegras de laboratorio, 10 480 397 bytes y 5 363 de margen sobre 10 MiB. Compilación confirmada. |
| 90E475E7 | `90e475e70b81c3eb362165327c400b50ce651d2b14f255d9e92656ed8cc5841c` | Antecedente integral de 5D8894CB. La regeneración focal de materiales no constituye una nueva ejecución de los demás circuitos. |
| D5178D4C | `d5178d4c2d6f728b865c82415064ffa8c9f96fd97f24dc993b1f0a1545a15742` | Materializador de preparación sobre c786e7b4, mismo original en 7fcdd27c. |
| F9C10350 | `f9c10350e7441344f4ee7d520644ac65e0cd2b05ccc9dfe79acf882299bd5853` | Comparación de adjuntos de OT sobre 7fcdd27c. |
| 4379E313 | `4379e313305b4342cdab2a8eac1173f18a50673e154bb526d4de72b597a39d09` | Delta de cancelación posterior a D5178D4C. Materializador Git 5571426 → 2f9af74 → 611f430. |
| A74C7FAC | `a74c7fac4e5841a1a53fe459311e12c9c80e1c122f6871cc581ba9f6951c523a` | Transporte de bajas de laboratorio sobre 70401d36. |

## Decisión por operación

| Operación | Evidencia y origen | Mínimo y decisión |
|---|---|---|
| Preparar materiales desde venta, control positivo | 5D8894CB con D5178D4C. 5/5 Node y 7/7 en emulador. Cuatro positivos, tres rechazos sin efectos. | **Acreditado en laboratorio para esta preparación** con protocolo 1 listo, aprobación 2, cambio 3 y las tres condiciones previas de venta. No extender a recepción o cancelación. |
| Recibir compra vinculada con índices | 90E475E7 admitió 90 destinos sin índices. Denegó con historial de cliente, con dependencias financieras y con ambos. La compra simple de 73 destinos sí pasó con ambos. Sin nuevo positivo vinculado sobre 5D8894CB. | **Bloqueada.** Ninguna versión integral demostrada con ambos índices. Exigir autoridad única para orden, inventario y espejo, costos, venta, origen, índices y comprobante. No desactivar índices para conseguir admisión. |
| Entrega OT con ajuste de faltante | En 90E475E7 el SDK por campos admitió saldo 5 y entrega 1. Rechazó saldo cero, SKU ausente y saldo 2 con entrega 3. En 5D8894CB con F9C10350 el servicio pasó la comparación del resumen y adquirió y liberó el bloqueo. Rechazó la escritura completa y la compacta. | **Bloqueada.** F9C10350 corrige el orden de rutas de adjuntos. Falta un escritor admitido que conserve ajuste, revisión, custodia y remito en una operación. |
| Deshacer entrega OT | 90E475E7 rechazó la reversión de la entrega admitida y tres reversiones preparadas en estados ficticios. En 5D8894CB el servicio no llegó a deshacer porque falló la entrega. Inspección de los lotes de ambos pasos confirma los mismos destinos sin concesión aplicable. | **Bloqueada.** Exigir entrega original admitida y reversión neta confirmada sobre la misma base, con auditoría, sin doble reintegro y sin afectar saldos ajenos. |
| Domicilio de cliente con OT vinculada | Base 2a0db4a0, ensayo exclusivo en memoria. El contrato local prevé 17 destinos y cero enviados por el servicio bloqueado. En 5D8894CB el comprobante y la escritura coordinada de clientes requieren servicio y el evento individual de OT exige una identidad sin esa condición. | **Bloqueada.** No se identificó un emisor común autorizado. El ticket y el mapa privado del proceso no acreditan persistencia ni recuperación después de reiniciar. |
| Cancelación pendiente de preparación exterior | 4379E313 amplía las condiciones de venta, costo, lista y espejo. Informes locales de 17 y 66 casos aprobados en lotes de alcance distinto. No sumar sus conteos. Sin aceptación nativa de la cancelación completa en 5D8894CB. | **Pendiente.** Usar 4379E313 sobre D5178D4C o equivalente verificado como entrada de ensayo. Exigir ausencia de órdenes al confirmar y conservación del diario, sin duplicar recuperación. |
| Baja administrativa con respaldo | A74C7FAC pasó 19/19 en un espacio de datos exclusivo de laboratorio con comparación de versión y autorización del servicio ficticio. No se verificaron los permisos del árbol comercial con 5D8894CB. | **Bloqueada para el árbol compartido.** A74C7FAC es una referencia de ensayo. Falta probar respaldo verificable y baja atómica en el proveedor definitivo, con autorización efectiva y recuperación independiente del proceso. |

## Cómo contrastar la evidencia

1. Comparar los SHA-256 de los artefactos sin reformatear. Los prefijos de reglas no son commits. Los archivos de reglas, datos del ensayo y credenciales quedan fuera del documento. Sin esos artefactos no se puede reproducir íntegramente el ensayo nativo desde Git.
2. Para cada caso identificar emisor, rol, revisión de permiso, índices activos y operación. Comparar el árbol anterior y posterior completo. Exigir comprobante único en éxito y ausencia de efectos y de comprobante nuevo en rechazo. Una lectura previa seguida de una escritura no demuestra exclusión concurrente.
3. Usar las variantes siguientes como criterios de aceptación para futuras versiones. No repetir combinaciones ya denegadas sin un cambio material.

### Preparación y recepción

La referencia de preparación incluye la solicitud de compra, el protocolo y la marca temporal original del serializador. Los cuatro positivos tuvieron 173 destinos en el original, 192 con diez metadatos y 190 con porcentaje nulo o ausente. Se verificó el comprobante desde un contexto nuevo. En el caso de 192 se descartó el acuse sin reenviar. El resumen excluye imagenUrl deliberadamente. Los límites de laboratorio siguen siendo orden de 1 a 9999 y cotizacionTipo de hasta 64 caracteres.

Con 51 condiciones el cambio previo de compraEstado a ordenada se sobrescribió cuando el índice quedó en revisión 2. Al avanzar a 3 con 18 derivados se rechazó. Con 54 se verifican además listaMaterialesId, compraEstado y _svPurchaseOperation. Ambas variantes se rechazaron conservando ordenada, igual que la revocación en cuanto a ausencia de efectos. El número 54 pertenece a esta muestra. El requisito es la cobertura de los valores previos, no un conteo fijo.

Para recepción, distinguir la vía aprobada anterior de la vía conjunta. En la segunda, el ensayo de origen fc3db57b exigía servicio en modo server. El campo enCompra excluía al servicio y el índice financiero exigía modo user. Dividir el inventario en hojas no resolvió la incompatibilidad. La aceptación de cuatro casos en un espacio separado de operaciones selladas no demuestra admisión de las rutas del árbol compartido.

### OT y cliente

Para entrega y reversión, la inspección de 5D8894CB encontró 3 de 6 destinos sin escritura aplicable en el lote completo, que son inventario, OT y resumen de OT a nivel de registro. En el compacto son 6 de 13, que corresponden a inventario, resumen de OT y los bloques audit, materiales, remitosEntrega y deshacerEntrega. Una escritura de hoja no concede el reemplazo del padre. El rechazo del operador revocado tampoco sustituye al positivo del mismo escritor.

| Saldo y entrega | Ajuste esperado | Saldo final | Reintegro al deshacer |
|---|---:|---:|---:|
| 5 y 1 | 0 | 4 | 1 |
| 0 y 1 | 1 | 0 | 0 |
| Ausencia verificada y 1 | 1 | 0 | 0 |
| 2 y 3 | 1 | 0 | 2 |

La ausencia exige lectura válida del original y espejo. El ajuste exacto debe figurar en el remito y quedar identificado en la auditoría al revertir. Comprobar doble envío, operador concurrente, revocación y recuperación de acuse. Para domicilio, conservar ficha, grupo, índice y auditoría de todas las OT en la misma confirmación. Unir dos escrituras independientes no satisface esa condición.

### Cancelación y baja

En la cancelación preparar una orden nueva entre la revisión y la confirmación para cada integrante del conjunto. Debe rechazarse todo el lote. Repetir el contraste con cambio de sesión, fuente, resumen o cobertura. Comprobar recuperación del diario una vez y ausencia de movimiento económico o físico en la cancelación de preparación.

Para la baja comparar la vista confirmada y el respaldo con el mismo corte de datos. Exigir rechazo ante alta intercalada, cambio de rol o respaldo alterado. Conservar presupuesto y documentos compartidos. Verificar cobros, comisiones, gastos, OT, remitos y stock neto según archivo o reversión. El ensayo de recuperación en copia independiente no habilita restauración sobre el original.

## Fuentes de contraste en el repositorio y deltas

- Materiales y cancelación: `cotizador/purchase-approval-materializer.js`, `test/purchase-sale-link-old.test.cjs`, `test/purchase-preparation-cancel-input.test.cjs`, `test/v4-exterior-cancel-order-race.test.cjs`.
- OT: `test/helpers/ot-wire-exercise-v4.cjs`, `test/ot-stock-wire-v4.test.cjs`, `cotizador/ot-summary-digest.js`.
- Cliente: `test/helpers/client-address-exclusive-trial.md`, `test/v4-client-service-local.test.cjs`, `test/v4-client-address-exclusive-trial.test.cjs`.
- Bajas: `docs/v4/bajas-transporte-laboratorio.md`, `test/v4-admin-delete-wire.integration.cjs`.

Las referencias pueden pertenecer a los deltas indicados. Ninguna conclusión sobre permisos instalados, uso real o velocidad se desprende de esta matriz.
