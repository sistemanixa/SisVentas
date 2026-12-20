# Candidata local V4 del 20 de diciembre

Interfaz de referencia `68573376`. El servidor de ensayo se preparó por separado sobre la copia reducida de retorno del día 17. El paquete `cycle11b/joint.patch` tiene SHA256 `EC8500EAE86617D9545836034AEA8FF5AD277718309DB29971FDC252715B9ABB`. Sustituye al conjunto de seis archivos de [la primera candidata](compatibilidad-retorno-20.md). No se construyó ni se publicó una imagen. La revisión informada por coordinación fue `cotizador-retorno-1217a`. Sus metadatos no acreditan igualdad binaria.

## Contrato para revisar antes del corte

| Circuito | Evidencia local | Condición pendiente |
|---|---|---|
| Presupuesto y venta | Reapertura con sede y responsable, segundo ciclo con historial en lista o mapa y consulta del comprobante tras perder respuesta. La cohorte V3 sin identificador de conversión conserva la vía histórica. | No habilitar retorno desde el cliente antiguo para una conversión V4 que éste no puede representar. Conservar autoría y evidencia del ciclo. |
| Cobranzas | Cuenta y Cobranzas concuerdan en el ensayo con los cuatro módulos de cobros e índices actualizados juntos. La anulación repetida con otro identificador se rechaza. | Conciliar los cobros antiguos sin ciclo y comprobar registros individuales e índices antes del cambio. La cobertura general no identifica por sí sola una proyección anterior. Mantener apagada la lectura directa de ensayo. |
| OT | En `effb8ec8` se comprobaron cierre, consulta del recibo sin segundo cierre, checklist independiente, entrega, instalación y devolución. La reversión se ofrece sólo con capacidad. | El servicio anterior no acredita la revisión de inventario ni permite revertir. Un cliente anterior que entregue segundo puede regularizar tras una carrera. Retirar esa combinación para garantizar el veto general. |
| Compras | En la referencia con proyección financiera activa, preparación y recepción histórica pueden dejar el índice desactualizado. | Acreditar una decisión que mantenga todos los índices necesarios. No activar dos escritores incompatibles. |
| Bajas | El servicio ampliado calcula impacto para venta directa. El comprobante de retiro por sí solo no contiene la imagen anterior. | Exigir custodio duradero, autorización, restauración independiente y exclusión de escritores concurrentes. No montar puertos de ensayo ni recuperar la cascada heredada de Clientes. |

## Pérdida de respuesta y reversión

1. Conservar usuario, base, diario y comprobantes. Consultar el mismo identificador y huella. Si el servicio confirma pero la vista no puede reconstruirse, mantener el cobro en conciliación y no iniciar otro.
2. Un 409 por cobro ya anulado sólo cierra el primer envío de anulación cuando la respuesta declara `ok=false`, código `SV_PAYMENT_ALREADY_ANNULLED` y carece de campo `committed`. Un 503 al hidratar exige revisión. No reconstruir referencias por nombre, importe ni número.
3. Antes de revertir, comprobar los intentos abiertos y las conversiones nacidas en V4. Conservar el servicio capaz de interpretarlos. La interfaz anterior por sí sola no habilita una vuelta segura. No sobrescribir pagos, auditorías ni índices con una imagen previa sin conciliación.
4. Verificar manifiesto, caché y recursos en el paquete final. La rama contiene 450 archivos. Coordinación incorpora dos recursos de interfaz y vuelve a calcular la huella. Las pruebas de contrato usan transporte en memoria y datos ficticios. La aceptación integral permanece pendiente.

## Huellas de la referencia y el conjunto de ensayo

Rutas relativas a `cotizador/`. Comprobar también el Dockerfile del conjunto, las dependencias y la identidad de la imagen de origen antes de considerar un despliegue.

| Archivo | SHA256 de referencia | SHA256 propuesto |
|---|---|---|
| `index.js` | `a849b22927ff433dacee6eada2a46edbcef7a4404e0e8be24fb60c67690d27a0` | `efbaf4b6f6b311df65a7a58309239d32aa71b4a03676369e11dfeea1b4219171` |
| `sale-return-to-budget.js` | `68e3d09b7181976ebf9ab6e4e1dd2ee8a459eca7a7a00c956ab6d151c76b8ebd` | `992cca81ca709d0569b1b11436aaa1d53bfcaf3901a8fa1e6f9fbb7dbc3df0f0` |
| `labor-write-gateway.js` | `ad4cf7458e7d200ae31a512239d3d91ab032adfa89a3a87bd6872deb07357403` | `627c9eab2e0c20ebef5a0870a4b81c7a149c5ec00e749a0f4ac1b24cc24e1e63` |
| `sale-delete-command.js` | `3019d185264efdf78ae7459f0e7c028e7f13aad38835ce9001ab8c833b0ad5de` | `333cadd2223ae672ee9df8a4fd201a754af8efa76bf2b36c8a9f6f83b093dbc1` |
| `sale-delete-http-adapter.js` | `ab51f3e9bb2b256433849f7a268406cfd71bedf03f2c268879af7ba8a6e0de9d` | `ead9533cfe2ea6a1a17509f90576b004cd266f3ec175a326bafd0a9e4e728d60` |
| `commercial-models/sale-budget-transition.v1.js` | `d01f852b08b582f54465a44e7f45023dc532a0a8297f4e106c59e1dbcf523882` | `999de51e74cb3372ee2c5387fbb106c090a205593c00cf5882fafb9d00baab51` |
| `commercial-pages-model.js` | `0f74b66556991e2dadca9cc7753a9f29e8bd0a7739db2a6287380286b920976e` | `3f72fa05260ddf5f6b024e58c731f6da323a629bb52d82b78d1a6af8499a5f45` |
| `payment-commands.js` | `3aa96398d00acf7dde3cbb2e6e91411e99c47d3188ae135334b73da961091f97` | `84a81db33496148d3b783958d802becb5a4186c921dd7ab30f212dc6b18101f5` |
| `client-account-projection.js` | `ced9a707840ba00c3af53404a302538cc4379f543186ac61ea01bfd615143e9b` | `b18e93e4bf4ecc0eb8e092ac82331a12439145bb765c9c6fae389ea5fa99e2ad` |
| `commercial-models/collection-search-model.js` | `bf204ad37b5dacc1e4ff3c9df9b21c8f2ab3d48903a2becacfd6b8a409d85593` | `fc146ec5afbcc6f178b8e562a9ce68b03675142e883e077268bf4289c9658c17` |
| `ot-delivery.js` | `f7d005d63c69cb67e6e377058a2bc1fbdcb06bba510c3a8daa5f704efedc6a20` | `df657366dd1b3a55fcce531dea7bc5503fc1f7d48ed0ad35110f7fec905b9d6d` |
