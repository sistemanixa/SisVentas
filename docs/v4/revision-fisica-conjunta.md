# Revisión física compartida de inventario · d0ec76ab

## Entrega y límites

El generador scripts/lib/v4-stock-revision-rules.cjs es una etapa de composición local para una base conjunta existente de OT y recuento. Agrega una conjunción a cada validación de registro de inventario y su resumen. Verifica que todo el resto del árbol permanezca idéntico. Conserva el texto anterior entre paréntesis y no agrega concesiones de lectura ni escritura. Usa el compactador léxico del proyecto para las dos expresiones nuevas.

Se procesó la base experimental OT entregada para este ensayo en dos ejecuciones independientes con resultado idéntico. El archivo original conservó su SHA256. El candidato solo sirve para revisión local. La autorización de recuento no está acreditada ni fue añadida. No se ejecutaron Java ni el emulador.

| Medición | Bytes |
| --- | ---: |
| Base experimental OT | 10.226.701 |
| Incremento en el original | 1.873 |
| Incremento en el resumen | 1.845 |
| Incremento total | 3.718 |
| Candidato compacto | 10.230.419 |
| Presupuesto documental | 10.485.760 |
| Margen | 255.341 |

La comparación independiente de los JSON completos confirmó que solo cambiaron las dos cadenas .validate de inventario y resumen. Se conservaron todas las claves y los textos de validación anteriores como primer operando de cada conjunción. En esta base ambas ramas usan $a. El generador identifica cada comodín por separado y rechaza ramas ambiguas.

- SHA256 de entrada 2b290dd4b5edb8d2000842afca88e50509bb0fd2d1047859c3c75e9ae988c040
- SHA256 del candidato 8358686c95c2a03bbc33fd1d2884b483d8405503035a684d16086b8db6df7121
- Archivos locales stock-joint.private.json, medicion.private.json y pruebas.tap.
- Resultado de Node sobre d0ec76ab con 32 pruebas aprobadas, incluidas dos de composición con comodines. Estas pruebas comprueban modelos y expresiones locales. No acreditan que la base autorice el recuento ni que el candidato compile.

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

La entrada sintética de las pruebas unitarias es deliberadamente cerrada, con lecturas y escrituras deshabilitadas. El JSON compacto pasó de 264 a 4.022 bytes. El incremento fue 1.893 bytes en el original y 1.865 en el resumen. El margen de 10.481.738 bytes corresponde exclusivamente al ejemplo. No extrapolarlo al paquete real. Los ensayos evalúan las dos expresiones fijas con instantáneas en memoria mediante Node. No interpretan las reglas externas ni ejecutan el emulador.

Desde la raíz de la copia aislada, ejecutar las pruebas y, componer en una ruta local nueva.

~~~text
node --test --test-isolation=none test/inventory-count.test.cjs test/v4-recount.test.cjs test/v4-stock-revision-joint.test.cjs
node scripts/lib/v4-stock-revision-rules.cjs BASE.json SHA256_DE_BASE SALIDA_NUEVA.json
~~~

El CLI exige la huella de los bytes de entrada y no sobrescribe archivos. Requiere validaciones de texto en ambos nodos de registro con un solo comodín por rama. Informa por separado tamaño de entrada, tamaño compacto, incremento, huellas y margen frente al presupuesto documental de 10 MiB. Una base con estructura distinta, sin las validaciones o fuera de presupuesto requiere revisión. El último paso pendiente es validar el candidato completo en el emulador con la misma huella, incluyendo permisos reales del protocolo sobre cuentas de prueba, recuento, OT, compras y repetición ante respuesta perdida.

Ensayo local del 13/12/2026. El emulador compiló el candidato SHA-256 8358686c95c2a03bbc33fd1d2884b483d8405503035a684d16086b8db6df7121 de 10.230.419 bytes. En dos entregas simultáneas sobre la misma OT y luego sobre OT distintas con el mismo producto, cada ensayo confirmó una sola entrega. El saldo pasó de 5 a 4. Queda pendiente verificar recuentos y compras junto con las entregas antes de activar este circuito.
