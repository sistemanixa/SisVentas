# Compras y bajas de grupo en una base local de ensayo

La referencia de medición es 101be81e con la prueba de recepción parcial y las contrapruebas de búsqueda. Todos los documentos son ficticios. Este circuito no se sirve desde la web. No habilita el borrado de clientes en Firebase.

## Qué se confirma

1. Abrir una única base SQLite con el corte de ensayo. La instalación es exhaustiva, compara la semilla con EXCEPT y prepara índices y seguimiento de cambios. Mantener la semilla inmutable hasta completar la primera revisión. No repetir la siembra para resolver una operación.
2. Preparar la venta, guardar materiales y confirmar la orden. El almacén comprueba listas por clave, ID y número, y presencia de pendientes en la transacción. Un índice ausente o con forma inválida deja el ensayo pendiente de revisión. Esta propiedad sólo está medida con el almacén puntual.
3. Previsualizar el grupo independiente demoSites y recibir dos unidades de la compra. La revisión previa del grupo queda obsoleta y no puede confirmarse. Revalidar con los comprobantes de los tres pasos y de la recepción. La nueva vista requiere una nueva confirmación.
4. La baja compara sesión, titular, vínculos, permisos y estado anterior. En una transacción guarda los veinte destinos originales, el comprobante y el identificador de decisión, y retira el grupo y tres manifiestos de credenciales ficticias. La variante de grupo rechaza un domicilio individual. Nunca agregar una venta vinculada al alcance de esa confirmación.
5. Anular la recepción por ingreso incorrecto. El costo vuelve de 44 a 40 y el stock de dos a cero. Se conservan el pago de 100 sobre 242 y el saldo de 142. Verificar historial de clientes, cuentas, dependencias financieras y referencias de pagos por separado. La proyección de historial directo de pagos queda retirada hasta su reconstrucción válida.

## Reinicio y contención

* Antes de recibir, tras las tres preparaciones, arm registra la revisión y las claves públicas de ensayo. resume sólo admite la recepción firmada receipt01 del ciclo esperado. Tras cerrar el proceso puede preparar un ticket sin semilla ni emisor. Un cambio ajeno, un certificado ausente o un permiso retirado bloquean el avance.
* Después de confirmar, resolver con el identificador y la huella de la vista original. Si SQLite devuelve ocupado, esperar a que termine la decisión y consultar ese intento. No emitir otra confirmación. La ausencia de constancia verificable obliga a revisar. La prueba concurrente sincroniza dos procesos antes de enviarlos a confirmar y comprueba una sola transacción que llegó a preparar la baja.
* Para restaurar el grupo, verificar comprobante, sesión y bóveda. Reconstruir los veinte destinos en una base independiente en memoria de sólo lectura. Para reconstruir la compra en una copia aplicar primero la imagen anterior de la anulación y después la de la recepción. Ninguna prueba sobrescribe la base activa. Los comprobantes de operaciones posteriores deben permanecer disponibles.

## Medición de una ejecución

Ejecutar desde la raíz de la copia de ensayo con Node 24 y sin acceso externo.

```powershell
node --test --test-concurrency=2 test/f24-point-meter.test.cjs test/f24-concurrent.test.cjs test/f4-point.integration.cjs test/f4-point-restart.integration.cjs test/f4-controller-port.integration.cjs test/f4-point-restore.test.cjs test/independent2f.test.cjs test/oc-mixed-search.test.cjs test/oc-search-blocks-v2.test.cjs
```

| Etapa | Lecturas | Bytes leídos | Escrituras | Bytes escritos | Recibos nuevos |
|---|---:|---:|---:|---:|---:|
| Instalación instrumentada | 1 | 4 | 2 | 1978 | 0 |
| Tres preparaciones | 1774 | 159220 | 707 | 72192 | 3 |
| Revisión inicial | 47 | 22270 | 2 | 2064 | 0 |
| Recepción | 662 | 185674 | 67 | 116396 | 1 |
| Conflicto | 5 | 1164 | 0 | 0 | 0 |
| Renovar revisión | 120 | 142085 | 2 | 2064 | 0 |
| Baja del grupo | 62 | 14473 | 23 | 6215 | 1 |
| Anulación | 642 | 125360 | 51 | 76484 | 1 |
| Consultar baja | 9 | 8445 | 0 | 0 | 0 |
| Consultar compras | 14 | 167280 | 0 | 0 | 0 |

El medidor cuenta llamadas y bytes de valores JSON, con repeticiones. Excluye la carga inicial, comparación interna de semilla, metadatos SQL, nombres de rutas y oráculos que reconstruyen la imagen para comprobar paridad. El total de seis recibos representa decisiones de negocio. No mide eventos de Firebase, transferencia HTTP, tiempo en producción ni costo monetario. El flujo se inicia por acción explícita, sin sondeo.

La versión 1 admite como máximo 320 condiciones. Sólo agrupa un prefijo al comprobar igualdad. Si hay entradas de terceros conserva hojas individuales cuando caben. Con ocho prefijos compartidos el caso grande supera el límite. La propuesta de versión 2 agrupa hojas exactas en hasta ocho bloques de 16384 bytes cada uno. El receptor anterior sigue intacto.

## Antes de habilitar

La referencia comercial ensayada 14968e98 no dispone de la ruta compartida ni de archivo por operación del emulador demo. Los recibos de compra y laborales no reemplazan una bóveda. La prueba de documento completo con ETag requiere otra política y tiene otro costo. No aplicar sus reglas a producción.

Se requiere una autoridad de escritura con identidad verificada, revisión de permisos vigente y exclusión común a todos los escritores. Definir custodia, retención y acceso al respaldo por operación, gestión duradera de claves y una decisión indivisible que incluya originales, derivados, comprobante y respaldo. Acreditar índices y ausencia de dependencias por todos los alias sin descargas globales. Probar en emulador con la política candidata completa, incluida denegación por rol, revocación, conflicto, recuperación sin claves privadas del emisor y reconstrucción independiente. Medir eventos, lecturas y transferencia reales antes de estimar costo. Mantener el montaje apagado hasta revisión y autorización.

Para detener una prueba, suspender nuevos comandos, conservar diarios y comprobantes y resolver cada intento pendiente con la misma identidad. Un fallo de lectura no permite repetir una baja ni volver automáticamente al escritor anterior. Reabrir únicamente tras conciliar los índices con los originales y verificar la copia restaurada.
## Domicilio individual y recuperación

En 78135470 se añadió un puerto de ensayo separado para una sola sede. Se prepara durante la instalación inicial. La principal conserva la clave de la ficha y queda marcada sinDomicilio. Una secundaria pierde sólo sus datos exclusivos. En ambos casos el plan vuelve a comprobar titular y manifiestos. Una decisión consume la cobertura. No usar una revisión anterior para el grupo restante.

La prueba test/f4-site-restore.integration.cjs abre la base en modo de sólo lectura después de que sale el escritor y reconstruye veinte puntos en memoria. El estado anterior de tres sedes se contrasta con la huella guardada, y la base inicial se mantiene con dos. Se vuelven a comprobar la autorización y el recibo antes de entregar la copia. Se midieron 35 lecturas lógicas de 28 destinos. La prueba representa manifiestos ficticios, sin recuperar contraseñas.
