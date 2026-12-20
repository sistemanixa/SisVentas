# Entregas de OT durante la convivencia de versiones

**Decisión del 20 de diciembre.** Sólo ensayo local. La recepción en V3 puede continuar en el entorno vigente. Para que la política de entregas se cumpla entre clientes, hace falta que el servidor exija una prueba de stock en todas las entregas nuevas. Mantener congelado el cambio hasta coordinar versión de servicio, clientes y operaciones pendientes.

## Preparación vigente al confirmar

El cliente V4 `9d6a14eb` carga ambas hojas con `4.0.0-ot3` desde el índice y la caché. Para la misma OT sólo vale la preparación más reciente. Se controla al preparar, al guardar y tras recibir las cabeceras antes del POST. Se descarta la preparación al cambiar sesión, rol, permisos o base. Si el comando ya salió, se conserva el intento. Ante una respuesta incierta consultar el comprobante por identificador y huella antes de otra entrega. Conservar la pestaña abierta o recuperar visibilidad no equivale a obtener una revisión nueva.

El recontrol sobre V3 con los dos parches y V4 `9d6a14eb` dio 13/13 en `ot-pair3/pin9d.tap`. En V4 pasaron 14/14 pruebas de preparación, incluidas las dos que antes fallaban ante cambio de base o permiso. La regresión de OT registró 910/910 en `ot-pair/gate-ot3.tap`. El control de compatibilidad con entregas parciales y concurrentes registró 56/56 en `ot-pair/fixtures4.tap`. Son conjuntos con solapamiento.

## Resultado por combinación

| Cliente | Servicio | Resultado |
|---|---|---|
| V3 f6d65558 original | Referencia o 22f compatible | No envía prueba. Dos OT ante una unidad pueden emitir dos remitos y regularizar una unidad sin renovar la decisión. También ocurre con reserva propia. |
| V3 original | 22f con exigencia de prueba | Rechaza entrega nueva sin prueba, incluso si el stock alcanza. La instalación posterior de una entrega válida conserva sus controles propios. |
| V3 con parche local | Referencia sin prueba | Se detiene antes del selector. No instalarlo frente al servicio anterior. |
| V3 con parche local y V4 | 22f con exigencia de prueba | La primera entrega válida queda firme. En ambos órdenes de confirmación, la segunda con una revisión anterior recibe conflicto y muestra el disponible actualizado. |

La prueba de ambas direcciones tomó un SKU con una unidad libre o una reservada para la venta y cinco reservas ajenas. Se cotejó el árbol comercial completo después del rechazo. No se revierte la primera operación. Una decisión nueva y explícita consulta otra vez, genera un identificador diferente y sólo entonces puede regularizar el faltante. El saldo cero o ausente al inicio permite regularizar exactamente el faltante en una sola acción. La regularización queda auditada, sin costo ni compra adicional.

## Pestañas anteriores y recuperación

1. Identificar y conciliar los intentos de cada pestaña por usuario, base, identificador y huella. No borrar el diario ni las cachés para resolver una duda. Un recibo confirmado se consulta sin generar otro remito. Conciliar también venta, SKU, fila, remitos y fase física de cada adicional aunque no aparezca un pendiente. En el ensayo, al recargar después de confirmar la entrega quedó una unidad entregada y ninguna instalada. El diario no guarda la selección ni reanuda la instalación.
2. Impedir entregas nuevas durante el relevo de servidor y cliente. Retirar de circulación versiones de servicio anteriores que admitan entregas sin prueba. Verificar el control de versión en cada ruta que pueda registrar una entrega.
3. Exigir `otDeliveryStockVersion === 1` en 22f antes de reabrir entregas. En la prueba, un cambio de configuración entre la lectura y la comprobación previa al cierre también abortó sin escribir. La exclusión sigue siendo necesaria hasta que termine cada operación en curso.
4. Verificar las dos hojas nuevas en cada pestaña y aplicación instalada, con los identificadores de versión de índice, aplicación, caché y novedades coordinados. El Service Worker puede tomar control sin recargar el documento. Una pestaña vieja conserva el código anterior y debe quedar impedida de entregar por el servidor.
5. Si se debe volver a un servicio que admite entregas sin prueba, suspender primero las entregas y conciliar pendientes. Mantener registros y comprobantes. Si sólo queda instalar, verificar la situación física y registrar únicamente esa fase desde Materiales con autorización vigente. Nunca compensar un conflicto de revisión anulando la operación ya confirmada.

La prueba enlaza usuario, OT, producto e inventario completo. La revisión distingue cambios aunque el saldo vuelva a ser el mismo. La prueba no identifica la generación del protocolo. La comparación final de configuración detecta una diferencia vigente, pero un cambio intermedio seguido de restauración puede pasar inadvertido. Una preparación anterior con prueba puede seguir siendo válida. Para el cambio de modo, excluir modificaciones concurrentes de la configuración, conciliar operaciones en vuelo y preparar de nuevo en las pestañas actualizadas.

## Una misma venta

La conversión del mismo presupuesto se verificó por separado con V3 y V4 en ambos órdenes y diarios distintos. Con una venta de 300 y respuesta perdida, el primer intento se confirma por identificador y huella. El segundo reutiliza la venta existente o se detiene por conflicto. Si llega una comparación atrasada, pueden quedar dos constancias técnicas, pero el contador avanza una vez y se conservan el vínculo y los importes originales. Las [altas manuales independientes](compatibilidad-altas-venta.md) pueden generar dos ventas con distinto número, clave e identificador. Verificar el comprobante original antes de intentar otra alta.

## Referencias reproducibles

El parche privado `v3-pair.patch` sobre `f6d65558` tiene SHA256 `210F5ACD83E7718A5D5684502C6722C4F917A9AC65DA76E04FE3965EA334CAE1`. Sólo cambia `js/modules/ot-lifecycle.js` y `js/modules/ot-material-custody.js`. Es una copia de validación sin nueva versión publicada. Los resultados se obtuvieron con identidad y transporte simulados.

- `rc20-4748efbb/ot-pair/recheck.tap` y `pins.json` registran 13 casos y las huellas de la copia privada. En V3 corregida las dos combinaciones mixtas con módulos originales se detienen antes de enviar. La preparación utiliza una marca local de un solo uso, sin alterar el comando. El caso 11 mostró el riesgo de mezclar V4 `8d150e4f` con la custodia de `be61d27c`. La corrección V4 posterior exige la misma marca entre módulos antes de emitir. En ese corte anterior las dos URL pasaron a `4.0.0-ot2` en índice y caché. `ot-pair/both.tap` incluye 13 casos de ambos clientes corregidos y mezclas de V4. El recontrol `ot-pair/pin85.tap` pasó los 13 casos con el pin `85eea3b3` y 22f. `ot-pair/fixtures3.tap` pasó los 56 casos del script de compatibilidad y las dos pruebas de entregas parcial y concurrente, con el cliente anterior `be61d27c` extraído de Git. La prueba no habilita pestañas anteriores.
- `rc20-4748efbb/prepared-ot-22f.tap` registra 3 casos de cambio de exigencia, reintento idéntico y pestaña anterior.
- `backend11/twopp22.tar` contiene 6 casos de conversión concurrente, conservando originales y comprobantes.
- `oc85/reset88/ot-profile22.tap` y `ot-mid22.tap` separan la consulta genérica de un resultado propio de la autorización para entregar. Una cuenta inactiva se rechaza antes de consultar el recibo.
