# Separación y recuperación de Compras

Planificadores internos sobre `a870bd311e1a807ab36612014b4c67d249381e6d`. La aplicación, los contratos habilitados, Firebase y las operaciones reales quedan fuera de esta entrega.

## Entrada del planificador

`purchase-split-recovery-input.plan({request,read,query,actor,stamp})` devuelve `{purpose,records,preconditions}`. El emisor conserva su verificación de autoridad y registra todas las lecturas y consultas para repetirlas antes de emitir la aprobación. La solicitud conserva `schema:1` y el ID de la solicitud del emisor. Se aceptan exactamente estas combinaciones de `kind` e `input`:

| Kind | Campos de `input` |
| --- | --- |
| `joint-split` | `listKey,expectedHash` |
| `materialize-split` | `listKey,expectedHash,sourceRevision,sourceOperation` |
| `recover-journal` | `target,key,expectedHash`, con `target` igual a `list` u `order` |

`expectedHash` corresponde al original que el usuario revisó. Para materializar, `sourceRevision` y `sourceOperation` son las coordenadas del origen en el DTO de `purchase-split-model.resolve`. El servidor verifica esas coordenadas y el hash vigente del origen, y deriva la edición desde las referencias frescas. El ID del diario proviene del registro guardado y no se acepta en `input`. Una lectura fallida responde 503, un original que cambió responde 409 y un diario parcial responde `SV_PURCHASE_JOURNAL_REVIEW` sin plan. Para mostrar «Revisá esa misma operación antes de repetirla», preservar ese resultado en la integración de interfaz. Repetir el mismo ID del emisor se resuelve por su comprobante, fuera del planificador.

`protectOrigin({recordKey,scope})` usa el guard de referencias existentes y registra la revisión final. Invocarlo antes de las mutaciones o borrados de una preparación por fuera de estos tres casos. Mantener las consultas de órdenes acotadas por `listaMaterialesId` y bajo el fence del emisor. Las precondiciones del resultado fijan marcadores escalares, cobertura y hashes de relación de dependencias de sólo lectura.

La composición de servidor incluye `cotizador/commercial-models/purchase-split-model.v1.js`, copia byte a byte del modelo canónico `js/core/purchase-split-model.js`. Los dos consumidores de servidor cargan la copia interna y la prueba de paridad exige que ambas queden idénticas.

## Separación

`purchase-preparation-split-plan.plan({jointKey,joint,children,stock,ordersByList,coverageRevision,operationId,stamp,actor})` recibe originales bajo el fence del servidor. `ordersByList` contiene exclusivamente el resultado de las consultas de igualdad `ordenes.listaMaterialesId`, una por la conjunta y por cada hija. Cualquier orden, vínculo ambiguo, dato pendiente o colisión con el destino determinista veta la separación. La aprobación usa `purchase-order`. Sólo cambia preparaciones. La conjunta conserva su simulador y su historial. Los extras se referencian en un único borrador técnico de stock. El materializador asigna la nueva revisión y operación del padre.

`materialize({childKey,child,joint,expected,coverageRevision})` requiere las dos coordenadas exactas devueltas por `purchase-split-model.resolve`. Recalcula la procedencia por renglón desde los originales y forma el simulador de una sola hija. No acepta un simulador del cliente. Retira el puntero cuando lo materializa. Además del hash de la hija verificado por la aprobación, fija la revisión y la operación del padre. Antes de habilitar, integrar `purchase-split-reference-guard.protect` en todos los caminos de edición y eliminación del origen y mantener el fence durante la comprobación final. Los consumidores deben resolver el puntero o solicitar materialización antes de usar costos, confirmar o imprimir.

## Recuperación histórica

`purchase-legacy-journal-recovery-plan.plan({action,orderKey,order,operationId,inventory,sale,stamp,list,relatedOrders,coverageRevision})`, para `receipt` y `cancellation`. `operationId` es el ID histórico derivado del original, independiente del ID de esta nueva aprobación. Valida la instantánea de cada renglón y los marcadores de aquella operación. Una recepción vinculada exige además su efecto verificable en la venta y mantiene su marcador e índice como precondiciones. Si termina la última orden de una lista, puede actualizar el estado derivado con la consulta completa por igualdad y los hashes de sus órdenes hermanas. Archiva el diario original y finaliza el estado de la orden sin escribir stock, costos de venta ni gastos. Una repetición consistente devuelve cero registros.

`finalizeExteriorApplication({listKey,list,sales,operationId,stamp,coverageRevision})` puede cerrar la preparación cuando todas las ventas previstas ya verifican la aplicación original, sus importes e ítems coinciden y ningún documento nuevo necesita trasladarse. Archiva el diario y fija hashes de las ventas. No escribe ventas ni aplica otra vez los costos.

`finalizeGeneration({listKey,list,sale,sales,children,orders,inventory,operationId,stamp,coverageRevision})` recupera la confirmación final perdida de una preparación de venta, conjunta o de extras para stock cuando sus órdenes y los efectos correspondientes ya se aplicaron. En la conjunta verifica por separado cada hija, venta y reserva; una hija sin orden puede estar cerrada con su stock reservado. `generationId(listKey,journal)` deriva una clave estable de la fecha, la preparación técnica y los snapshots de las órdenes originales.

`finalizeJointExteriorCancellation({listKey,list,children,sales,ordersByList,operationId,stamp,coverageRevision})` cierra sólo el padre cuando las preparaciones hijas y sus ventas ya conservan la misma cancelación, las hojas previstas coinciden y las consultas de órdenes están vacías. Conserva su simulador en el historial de cancelación. Restringe el cierre a los campos del último paso del diario, sin tocar los costos.

`finalizeSingleExteriorCancellation({listKey,list,sale,orders,operationId,stamp,coverageRevision})` puede finalizar la preparación individual a partir de una venta ya acreditada. Comprueba la cantidad, el índice, la clave técnica, el proveedor, el costo histórico y la instantánea original de cada renglón. No recotiza. Una identidad ambigua, un enlace de proveedor sin respaldo o una venta pendiente de aplicar quedan en revisión.

Los efectos parciales y las formas históricas ambiguas siguen en revisión. Los diarios activos y los marcadores se conservan cuando el plan rechaza. Integrar permisos, admisión, cobertura y Rules antes de cualquier prueba de extremo a extremo. El receptor de eventos sólo puede proyectar el resultado aprobado, sin volver a ejecutar una operación de negocio.

Las pruebas Node pasaron 33 casos, incluidos 20 escenarios propios. El materializador genuino verificó los destinos escalares y el rechazo ante cobertura o marcadores cambiados. Pruebas con datos ficticios y sin navegador, Java ni emulador.
