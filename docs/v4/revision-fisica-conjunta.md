# Revisión física compartida de inventario · d0ec76ab

## Entrega y límites

El generador scripts/lib/v4-stock-revision-rules.cjs es una etapa de composición local para una base conjunta existente de OT y recuento. Agrega una conjunción a cada validación de registro de inventario y su resumen. Verifica que todo el resto del árbol permanezca idéntico. Conserva el texto anterior entre paréntesis y no agrega concesiones de lectura ni escritura. Usa el compactador léxico del proyecto para las dos expresiones nuevas.

La base de código no contiene el JSON integrado de OT con las concesiones vigentes. scripts/stock-clean-delivery-race.cjs también recibe el candidato como insumo externo. El generador histórico ot-office-count-rules.cjs trata otra operación y no se usó para inferir permisos. Faltan la composición aprobada en formato JSON y su SHA256 para medir el conjunto y comprobar compatibilidad con sus validaciones anteriores. No se generó un archivo desplegable. No hay confirmación de autorización, compilación Firebase ni atomicidad remota.

## Operaciones y dependencias

| ID del registro existente | Lector | Escritor | Dependencias y fuente | Transporte |
| --- | --- | --- | --- | --- |
| productos.registrar-recuento | open | restTransaction → SVOperationalWrites.transaction | js/modules/inventory-count.js, js/core/guarded-writes.js, inventory-count-model.v1.js, operational-writes.js y operational-read-model.js | firebase |
| ordentrabajo.delivery | prepare | save | js/core/stock-clean-ot-adapter.v1.js, stock-clean-ot-patch.v1.js, stock-clean.v1.js, stock-clean-commit.v1.js, revisión OT, catálogo, corte y remito | mixed |
| ordentrabajo.custody | prepare | save | Los mismos modelos de OT. La rendición y la devolución pendiente no mueven el saldo físico. | mixed |
| ordentrabajo.return | prepare | save | El puente stock-clean-ot-lifecycle-bridge.v1.js traduce return a returnReceived. Debe existir pendiente. | mixed |

Las acciones de interfaz stock.ajustar y ot.entregarMateriales siguen bajo sus políticas existentes. La identidad, las revisiones de permisos y la autoridad exigida por cada protocolo siguen en los puertos originales. Esta etapa no sustituye la comprobación de autor, motivo, comprobante, documentos, reglas previas, servicios privilegiados ni operaciones externas.

## Compatibilidad observada

El recuento físico usa expectedRevision junto con expectedGeneral. El escritor operacional proyecta el registro y su resumen. La OT además exige igualdad previa de saldo, revisión física, revisión operativa e identificador de operación. La validación agregada compara esos cuatro campos tras el lote. La revisión física aumenta en uno cuando cambia general. Si solo cambia enCompra, la revisión física permanece y la operativa avanza. La apertura por conversión a revisión cero es otro procedimiento y queda fuera del alcance. Los borrados dependen de la política preexistente.

En el ensayo, un producto de 8 unidades con revisión física 3 y operativa 7 se cuenta en 10, se entregan 3, se marcan 2 pendientes y se reciben 2. Termina en 9 con revisiones 6 y 10. Repetir el mismo conteo conserva el resultado. Si dos lotes parten de la misma revisión, las expresiones locales rechazan el segundo en ambos órdenes. Una entrega y devolución que restauren el saldo tampoco rehabilitan un recuento obsoleto.

## Medición y reproducción

La entrada de prueba es deliberadamente cerrada, con lecturas y escrituras deshabilitadas. El JSON compacto pasó de 264 a 4.022 bytes. El incremento fue 1.893 bytes en el original y 1.865 en el resumen. El margen de 10.481.738 bytes corresponde exclusivamente al ejemplo. No extrapolarlo al paquete real. Los ensayos evalúan las dos expresiones fijas con instantáneas en memoria mediante Node. No interpretan las reglas externas ni ejecutan el emulador.

Desde la raíz de la copia aislada, ejecutar las pruebas y, cuando se disponga de la base aprobada, componer en una ruta local nueva.

~~~text
node --test --test-isolation=none test/inventory-count.test.cjs test/v4-recount.test.cjs test/v4-stock-revision-joint.test.cjs
node scripts/lib/v4-stock-revision-rules.cjs BASE.json SHA256_DE_BASE SALIDA_NUEVA.json
~~~

El CLI exige la huella de los bytes de entrada y no sobrescribe archivos. Requiere validaciones de texto en ambos nodos $record. Informa por separado tamaño de entrada, tamaño compacto, incremento, huellas y margen frente al presupuesto documental de 10 MiB. Una base con estructura distinta, sin las validaciones o fuera de presupuesto requiere revisión. El último paso pendiente es validar el candidato completo en el emulador con la misma huella, incluyendo permisos reales del protocolo sobre cuentas de prueba, recuento, OT, compras y repetición ante respuesta perdida.
