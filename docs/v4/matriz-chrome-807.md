# Interfaz en Chrome aislado · 807f3f83

Nueve combinaciones se comprobaron en 807f3f83 con la capa A67F7CE5. Las otras 21 corresponden a versiones previas. Cada fila identifica la versión del cliente y de la capa visual. Los archivos de evidencia contienen varios escenarios. No sumar las filas como pruebas independientes ni contarlas como aceptación comercial.

Se usaron identidades y datos de ensayo. Queda pendiente la validación del operador. Los resultados de esta tabla se limitan a los componentes efectivamente cargados en cada recorrido.

| Recorrido | Versión / capa | Perfil | Ancho (px) | Resultado observado | Límite | Prueba |
|---|---|---|---:|---|---|---|
| Cuenta y saldo de venta | 807f3f83 / a67f7ce5 | admin u → administrativo v | 390 | Detalle, búsqueda retirada, historial 600/1000 → 350/1250 y dos lecturas exactas | Dos identidades locales. No autenticación remota ni pago | 1 |
| Cuenta y saldo de venta | 807f3f83 / a67f7ce5 | admin u → administrativo v | 1280 | Detalle, búsqueda retirada, historial 600/1000 → 350/1250 y dos lecturas exactas | Dos identidades locales. No autenticación remota ni pago | 1 |
| Menú de acciones de Venta | 807f3f83 / a67f7ce5 | admin | 390 | Apertura y cierre por Escape, cero opciones residuales | Detalle | 1 |
| Menú de acciones de Venta | 807f3f83 / a67f7ce5 | admin | 1280 | Apertura y cierre por Escape, cero opciones residuales | Detalle | 1 |
| Menú de acciones de Venta | 807f3f83 / a67f7ce5 | administrativo | 390 | Tras cambio de cuenta, retiro del botón cierra y vacía el menú | Retiro DOM sintético, no reemplazo de tabla | 1 |
| Menú de acciones de Venta | 807f3f83 / a67f7ce5 | administrativo | 1280 | Tras cambio de cuenta, retiro del botón cierra y vacía el menú | Retiro DOM sintético, no reemplazo de tabla | 1 |
| PP desde Notificaciones | 807f3f83 / a67f7ce5 | admin | 390 | Editar sin ítems y dos regresos, foco y posición final dentro de 1 px | Tras animación, sin guardar | 2 |
| PP desde Notificaciones | 807f3f83 / a67f7ce5 | admin | 820 | Editar sin ítems y dos regresos, foco y posición final dentro de 1 px | Tras animación, sin guardar | 2 |
| PP desde Notificaciones | 807f3f83 / a67f7ce5 | admin | 1280 | Editar sin ítems y dos regresos, foco y posición final dentro de 1 px | Tras animación, sin guardar | 2 |
| Menú PP WhatsApp | 85eea3b3 / a67f7ce5 | admin | 390 | Detalle, icono y Enviar al cliente, scroll previo y posterior, retiro de acción | Tabla directa. Sin envío. Delta 807 sólo ancla y aviso del editor | 3 |
| Menú PP WhatsApp | 85eea3b3 / a67f7ce5 | admin | 1280 | Detalle, icono y Enviar al cliente, scroll previo y posterior, retiro de acción | Tabla directa. Sin envío. Delta 807 sólo ancla y aviso del editor | 3 |
| Menú PP WhatsApp | 85eea3b3 / a67f7ce5 | administrativo | 390 | Detalle, icono y Enviar al cliente, scroll previo y posterior, retiro de acción | Tabla directa. Sin envío. Delta 807 sólo ancla y aviso del editor | 3 |
| Menú PP WhatsApp | 85eea3b3 / a67f7ce5 | administrativo | 1280 | Detalle, icono y Enviar al cliente, scroll previo y posterior, retiro de acción | Tabla directa. Sin envío. Delta 807 sólo ancla y aviso del editor | 3 |
| Compras | 85eea3b3 / a67f7ce5 | admin | 390 | Ver compras directo, foco tras actualizar y filtro ABC | Sin emisión | 4 |
| Compras | 85eea3b3 / a67f7ce5 | admin | 1280 | Ver compras directo, foco tras actualizar y filtro ABC | Sin emisión | 4 |
| Selector manual y venta | e3993004 / 002dfc1c | admin | 390 | Proveedor ficticio, stock 2 a 5 y cantidad 4 conservada al volver de Producto | Un fallo de foco anterior en 390 en invE39/second.tap | 5 |
| Selector manual y venta | e3993004 / 002dfc1c | admin | 1280 | Proveedor ficticio, stock 2 a 5 y cantidad 4 conservada al volver de Producto | Un fallo de foco anterior en 390 en invE39/second.tap | 5 |
| Inventario y selector activo | 18e04c06 / 002dfc1c | admin | 390 | Libre, reservado, reapertura, cobertura retirada y lista nacional | Actualización sintética | 6 |
| Inventario y selector activo | 18e04c06 / 002dfc1c | admin | 1280 | Libre, reservado, reapertura, cobertura retirada y lista nacional | Actualización sintética | 6 |
| Dashboard a Agenda | f78a269c / 002dfc1c | admin | 390 | Apertura, foco y cancelación | Sin crear evento | 7 |
| Dashboard a Agenda | f78a269c / 002dfc1c | admin | 1155 | Apertura, foco y cancelación | Sin crear evento | 7 |
| Dashboard a Agenda | f78a269c / 002dfc1c | admin | 1280 | Apertura, foco y cancelación | Sin crear evento | 7 |
| Gestos de siete avisos | f78a269c / 002dfc1c | admin | 390 | Táctil y rueda, conservación de avisos | Sin descartar | 7 |
| Gestos de siete avisos | f78a269c / 002dfc1c | admin | 1155 | Táctil y rueda, conservación de avisos | Sin descartar | 7 |
| Gestos de siete avisos | f78a269c / 002dfc1c | administrativo | 390 | Táctil y rueda, conservación de avisos | Sin descartar | 7 |
| Gestos de siete avisos | f78a269c / 002dfc1c | administrativo | 1155 | Táctil y rueda, conservación de avisos | Sin descartar | 7 |
| Acta OT dos sedes | f78a269c / 002dfc1c | admin | 390 | Finalizar, vista previa, cerrar y volver, Norte 117 y Sur 922 | Sin imprimir, descargar ni cerrar OT | 8 |
| Acta OT dos sedes | f78a269c / 002dfc1c | admin | 1280 | Finalizar, vista previa, cerrar y volver, Norte 117 y Sur 922 | Sin imprimir, descargar ni cerrar OT | 9 |
| Acta OT dos sedes | f78a269c / 002dfc1c | administrativo | 390 | Finalizar, vista previa, cerrar y volver, Norte 117 y Sur 922 | Sin imprimir, descargar ni cerrar OT | 9 |
| Acta OT dos sedes | f78a269c / 002dfc1c | administrativo | 1280 | Finalizar, vista previa, cerrar y volver, Norte 117 y Sur 922 | Sin imprimir, descargar ni cerrar OT | 9 |

## Evidencia de QA

Los registros se conservan fuera de Git. Las rutas son relativas a qa685. El paquete privado final807/QA807.zip tiene SHA256 ED4DA3887372C5807B6B4EC24ED194F7E98300BAA8288B3357B480A0733F742B.

| Prueba | Registro | SHA256 |
|---|---|---|
| 1 | final807/switch.tap | f09bd675c780aa2fc69b9bd781f9e3b965f08df1c2a42fe9aa09ee5dde91d08b |
| 2 | dash6/epoch/807.tap | 4ef3c7d0d6741f8a77c3c2ccd42f0d6c0f3b1f604e90339304eb9e511cbe121e |
| 3 | invE39/whatsOne.tap | c6db84eef546750ecffbec473296f4d06dd0ba4c4f978aaa778ff97f4582dd77 |
| 4 | invE39/next.tap | 374b4d1b0041f8f59c989c8ab13796d15c4acd47ba6f7d09f8b8063f3c5620aa |
| 5 | invE39/ret.tap | 5ec2c6f382f1252a72bb9fa5e4bb366cac27c33ab73bca482514fcae70cca98c |
| 6 | inv18/combined.tap | 1c888bf9d5be026073722afffe7267a10fe21cffea4cb89d84ccf1d10d629818 |
| 7 | group.tap | d1c8300252a31908aa70d747bd3415cddcb6064c454582f669404ed5e812914b |
| 8 | diag5.tap | f482f01475d7f2680526b7f84b1731abaed8927682a6f9c07f96fc7906351e69 |
| 9 | acta.tap | 76fd99943c2ab69191a812ff3c618bbcbf58c73a47d2c5c298444cbac388451d |
