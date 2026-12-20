# Candidata local V4 del 20 de diciembre

## Corte de integración con 22f

La interfaz `27aed18c` incluye el retiro de ventas recientes al perder acceso y el regreso de Cobranzas a la cuenta de origen tras reconstruir su lista. Se verificaron 322 casos focales de Cuenta en Node. La capa visual externa `002DFC1C` se ensambla por separado. Los resultados siguientes corresponden a datos de ensayo y a cortes anteriores identificados. Las baterías se solapan.

El único parche de servidor propuesto en este corte es `cycle22f/joint.patch` de SHA256 `72F6C2E521AE855F0C8E331DE02341B0D153916D0030174A097856BBBC3F2829`. Se aplica una vez a la referencia reducida del 17. El manifiesto de abajo reemplaza los anteriores. No se desplegó ni se verificó una imagen en ejecución.

El manifiesto compara el árbol reducido del 17. El Dockerfile también comprueba la imagen base `cf7d31ed`. En orden index.js, sale-return-to-budget.js y labor-write-gateway.js, las referencias de la imagen son `748f4b97`, `89171196` y `904d79a3`. Las del árbol reducido son `a849b229`, `68e3d09b` y `ad4cf745`. Verificar cada una en su etapa y cotejar después las huellas finales.

Las alternativas de ensayo se aplican por separado sobre 22f reducido. `strict22f/strict.patch` (51852088) modifica el índice de servicio y el emisor. `financial23/financial.patch` (96B80018) agrega el proyector de Exterior y conserva el emisor de 22f. Ambas actualizan su Dockerfile. No superponerlas ni usarlas sobre la referencia inicial. Consultar [las barreras financieras](conciliacion-exterior-22f-23.md).

| Circuito | Evidencia local | Condición para habilitar |
|---|---|---|
| Presupuestos | 23 casos de baja en ppSrv22f.tap. Control de conversión, venta canónica, índice inverso y retorno documentado | Exigir [precontrol de históricos](precontrol-vinculos-presupuestos.md) y exclusión de escritores. Un vínculo sólo por número, otro alias o un índice incompleto pueden dejar una venta huérfana. Sin cobertura acreditada debe quedar bloqueada la baja. El ensayo local no certifica esa cobertura. |
| Cuenta y Cobranzas | check22f.tap, 26 casos con cliente en VM. Al cobrar o anular se preserva la sede en cada fila y la cabecera del titular | Revisar identidad y ciclo de cada venta y pago y comprobar proyecciones. La versión anterior no transmite el ciclo de una conversión nueva. Resolver operaciones pendientes antes del relevo con el cliente y servicio originales. No reescribir comprobantes históricos. |
| Compras | receipt22f-site-final.tap verificó una recepción sobre inventario con reservado, pago previo y consulta de acuse sin otro cambio | El inventario sin reservado sigue excluido. No habilitar el montaje experimental que exige leer stockFlow a usuarios sin OT. No interpretar un rechazo de lectura como ausencia. Aplicar los criterios del [acta de recepción](acta-corte-recepcion-22f.md). R3 en `85eea3b3` cuenta con pruebas locales de cambio de rol y revisión (retry-final.tap y cross22f-r3.tap). Siguen pendientes la verificación con autoridad efectiva y el evento automático. |
| Entrega y cierre de OT | f3-22f2 con 12 casos y cuatro controles negativos. El cierre admite con_obs de V3 y conserva la consulta por su huella original | Mantener deshacerEntrega desactivado. La devolución administrativa de unidades sin instalar conserva la regularización. El comprobante de entrega contiene identificadores y exige cotejar la cantidad con inventario y remito. No admitir reintentos automáticos sobre una revisión nueva. |
| Bajas de cliente y venta | Recuperación en copias ficticias y vetos ante conflicto | Faltan custodia duradera, restauración comercial y exclusión concurrente entre todos los escritores. Mantener los bloqueos. |

El conjunto mixto mix22f.tap pasó 769 casos. El historial directo de pagos sigue sin publicador comercial acreditado. Los auxiliares de SQLite y las pruebas de transporte de laboratorio quedan fuera del servidor propuesto.

### Huellas de las fuentes de 22f con saltos LF

| Archivo | Referencia | Candidata |
|---|---|---|
| `index.js` | `a849b22927ff433dacee6eada2a46edbcef7a4404e0e8be24fb60c67690d27a0` | `efbaf4b6f6b311df65a7a58309239d32aa71b4a03676369e11dfeea1b4219171` |
| `sale-return-to-budget.js` | `68e3d09b7181976ebf9ab6e4e1dd2ee8a459eca7a7a00c956ab6d151c76b8ebd` | `992cca81ca709d0569b1b11436aaa1d53bfcaf3901a8fa1e6f9fbb7dbc3df0f0` |
| `labor-write-gateway.js` | `ad4cf7458e7d200ae31a512239d3d91ab032adfa89a3a87bd6872deb07357403` | `d8d63be8a5255a9bfbbc394b8c2a3e150c03d53cbce9fced7311c5881ff3a0c0` |
| `sale-delete-command.js` | `3019d185264efdf78ae7459f0e7c028e7f13aad38835ce9001ab8c833b0ad5de` | `333cadd2223ae672ee9df8a4fd201a754af8efa76bf2b36c8a9f6f83b093dbc1` |
| `sale-delete-http-adapter.js` | `ab51f3e9bb2b256433849f7a268406cfd71bedf03f2c268879af7ba8a6e0de9d` | `ead9533cfe2ea6a1a17509f90576b004cd266f3ec175a326bafd0a9e4e728d60` |
| `commercial-models/sale-budget-transition.v1.js` | `d01f852b08b582f54465a44e7f45023dc532a0a8297f4e106c59e1dbcf523882` | `999de51e74cb3372ee2c5387fbb106c090a205593c00cf5882fafb9d00baab51` |
| `commercial-pages-model.js` | `0f74b66556991e2dadca9cc7753a9f29e8bd0a7739db2a6287380286b920976e` | `3f72fa05260ddf5f6b024e58c731f6da323a629bb52d82b78d1a6af8499a5f45` |
| `payment-commands.js` | `3aa96398d00acf7dde3cbb2e6e91411e99c47d3188ae135334b73da961091f97` | `4c9b96074dc6a59b3c32a422e09a9a49a675e8d7e6ae5d2d81c9295ca5ec0425` |
| `client-account-projection.js` | `ced9a707840ba00c3af53404a302538cc4379f543186ac61ea01bfd615143e9b` | `cd3958a9a1281b376d213a6edfa566a15966c2d03e4da467685a6b89cc1a9e0a` |
| `commercial-models/collection-search-model.js` | `bf204ad37b5dacc1e4ff3c9df9b21c8f2ab3d48903a2becacfd6b8a409d85593` | `fc146ec5afbcc6f178b8e562a9ce68b03675142e883e077268bf4289c9658c17` |
| `ot-delivery.js` | `f7d005d63c69cb67e6e377058a2bc1fbdcb06bba510c3a8daa5f704efedc6a20` | `47fa54bde59a58090f72ba6c6537333d52eb037496b6c2a8b8e896b4ff1be2b1` |
| `client-account-directory.js` | `a2c90fc656421c9d9799573235a27d993acf61c6c793590e23aa28762dd4ac57` | `650ef05e79bf63452cc05d8630857fd95bdc66089318125084ac0f4b0c47114d` |
| `client-account-projections.js` | `db9fad1bc83bc8b914dabb6013c4136e81504e956a36f96e1a4f682d55e3520d` | `48dd39d8e0dc7d288e53d9053c63cd4c050844138ee1b4410307c41f989c4998` |
| `ot-custody-held-authority.js` | `25a9a96794284caf12589030c7fbbae614d1402d59736c82ac027a70263b6dcd` | `6332a05fb3682e3f1d29f0f5f851bf90066552756d04ba8aef2026b0cfe86391` |
| `ot-sale-create-command.js` | `950ba9969f5d1d8227c2c11f11cfb50f14ea4055bf29d1e664860d38fd60dabf` | `fdcbe30d38631b6262b1a5b05a42033e7cae552144b0a0da6eae5eb5ab5a6545` |
| `ot-lifecycle-model.js` | `813116c8dcd9a3c09df9c9d589b21d4a656baa015d3564284581f8382d72c570` | `32fce0223685e3158ad59c51d06361a34bd6cc290ecc5ec43cbbb3930ff16cb9` |
| `ot-lifecycle.js` | `f8e399f2515c8ec83daef0d974a869f3f9a5d158052a52e6f823620511ad766f` | `5d4396f6e8409bd14ed5edf7f4185f5df583a182e594cff04125167ff3225ec8` |
| `sale-economics-validation.js` | `ce6e6959ec5e74ce3749ab4cb866933a543a23855f55e6addbd56cc389377860` | `650df6f89f1d382cc82c0f8f74f8b510b63e692ceb2f7ffafa1053e3bf94401e` |
| `purchase-commercial-issuer.js` | `b1be47555dce4bfccb5d0c74524a6025757e605611a7f5548393e8ffc7224870` | `c34465f038302d407f83c9e244c8c3a1af86219197ca4085618c7aff0255cae4` |
| `purchase-commercial-projections.js` | `53d108c44783e91a7395c3e0764b0d3e9543b1c022a66fc3b0f4798513f21c31` | `5fac75b9a88fc7cecac13f8b22c49633443c1d24f4885d57a27da89d6f1ee18d` |
| `purchase-commercial-projector.js` | `86ac07bb5e93532e739a15af6710b015c747c1654739e7bd1b8d199f6dbafa64` | `9efa062fca6b2a5d13b94aa7279d6dbe2174559825263a963dd7e2d9375dfe01` |
| `ot-stock-origin-v4.js` | Ausente | `1a552df6ad0fa43e10c8fce754227a2c4bf8cb6620c693fbceed7ab922b438d2` |

## Cortes previos

Interfaz de referencia `68573376`. El servidor de ensayo se preparó por separado sobre la copia reducida de retorno del día 17. El paquete `cycle11b/joint.patch` tiene SHA256 `EC8500EAE86617D9545836034AEA8FF5AD277718309DB29971FDC252715B9ABB`. Sustituye al conjunto de seis archivos de [la primera candidata](compatibilidad-retorno-20.md). No se construyó ni se publicó una imagen. La revisión informada por coordinación fue `cotizador-retorno-1217a`. Sus metadatos no acreditan igualdad binaria.

## Segundo corte local del 20 de diciembre

Interfaz `084706b7` y variante `cycle20c/joint.patch`, SHA256 `3FEE2ED6ACBF293A02825A94020E0E5D32A54CC643572A7AE50684B3C0030B15`. Aplicar una sola variante sobre la copia original del 17. La composición 20b quedó descartada porque el armado posterior de la hoja de ciclo reemplazaba la comprobación de origen. La versión 20c la incorpora después del armado y verifica su presencia.

Se cotejaron 19 originales y una alta, `ot-stock-origin-v4.js`. Esta última exige ausencia previa en la imagen de referencia. El recorrido local de dependencias detectó 310 módulos sin importaciones locales faltantes. La comprobación estática y los ensayos de memoria no acreditan el contenido de una imagen desplegada.

| Área | Comprobación en el laboratorio | Qué falta |
|---|---|---|
| Stock y OT | Al entregar, las rutas de adjuntos pueden venir en distinto orden en el resumen y la ficha. Una alteración posterior del mismo original sigue vetada. Se comprueba el origen, se preservan claves de 128 caracteres y se impide mezclar modelos de stock. | Nueve diferencias en el ensayo ampliado de transporte y reversión. Evitar que un emisor sin control de revisión regularice una carrera como faltante inicial. |
| Cierre V3 | Sólo el alias `con_obs` se traduce a `con_observaciones` en el estado resultante. La identidad del intento conserva su entrada. Se mantiene el veto por entrega parcial. | El ensayo usa comprobantes en memoria. Falta aceptación real. |
| Presupuesto y venta | Confirmación por intento, anticipo, edición, visor local y responsable concurrente. El usuario recupera la fila o el buscador al guardar el presupuesto. | Conservar prueba de autorización y revisión cuando cambie el responsable. Verificar salida de edición de venta. |
| Cobros | Revocación retira saldo y métricas de Cuenta. Una consulta de estado puede reservar el rechazo de un intento ausente. | Conciliar operaciones pendientes con la versión de origen. Comprobar el vínculo de cada pago y ambos índices. Si el pago histórico carece de identidad del ciclo de una venta que sí la tiene, detener la migración. |
| Compras | Verificación de índices financieros e identidad de la venta en la variante local. | Resolver acuses pendientes antes de cambiar de versión. La proyección posterior al guardado exige recuperación comprobada. |

Evidencia privada en `rc20-4748efbb`. Los recuentos se superponen. `mix20c.tap` pasó 698 casos, `f3-20c/f3.tap` pasó 12 y `v3-20c.tap` pasó 11. `wire20c.tap` pasó 21 de 30. El control previo de presupuesto y ventas en `pp19c.tap` pasó 95 sobre 19b. En Chrome aislado con capa `002DFC1C`, QA verificó Cuenta y Presupuestos a 390 y 1280 píxeles. No se activaron el historial directo, la baja de grupos ni las rutas de ensayo.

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
