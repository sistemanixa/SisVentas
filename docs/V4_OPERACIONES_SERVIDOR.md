# SisVentas V4 · Uso del servidor por operación

Base `d31f2a5eade6ee140a2ae4b785825a06fb367cf5` · 183 identificadores únicos · 45 módulos

**Mínimo con dependencia comprobada del servidor propio en código: 64 operaciones.** Incluye 51 con llamada al servicio o escritor coordinado y 13 con procesamiento por eventos tras usar Firebase. El mínimo de llamadas directas o intermediadas desde cliente excluye los eventos. La existencia del camino no acredita despliegue, admisión de Firebase ni frecuencia real.

**Pantalla y Firebase directo: 75.** Son 24 cálculos o vistas sobre información cargada y 51 operaciones por SDK, REST Firebase o Auth sin HTTP propio identificado en ese tramo. Una vista local puede requerir sincronización anterior. El conteo de pantalla no representa módulos completos desconectados.

**Por aclarar: 41.** Hay 24 rutas condicionales según configuración, rol, alternativa o coordinación de escritura, y 17 pendientes sin conexión integral comprobada. Estas últimas comprenden 6 funciones por nombre, 3 enlaces de propuestas, 4 acciones de Reclamos, recepción y anulación de orden, Procesos y Tareas. Los 3 restantes son la cotización externa, un diagnóstico exclusivo de desarrollo y Separar compra, retirado de la interfaz.

Control de suma: 64 + 75 + 41 + 3 = 183. No sumar columnas de informes anteriores. Cada ID aparece una vez incluso cuando una operación llama a otra. Un mismo diálogo o endpoint puede participar en varios IDs. Se cuenta dependencia funcional, no solicitudes ni pruebas de aceptación.

## Prioridades medibles

1. **Distribuidora.** Si la pantalla se retira mientras llega el directorio, exigir cero solicitudes posteriores de listas. El delta aislado redujo de 20 a 0 esas lecturas con 20 usuarios ficticios. Montaje vigente, 20 lecturas para 20 UID y cero adicionales al filtrar. Nueve pruebas nuevas y ocho de regresión. La mejora no está atribuida a la base sin parche.

2. **Compras.** Mantener cero confirmaciones parciales y cero duplicados ante pérdida de acuse. Antes de optimizar, acreditar recepción y proyección con ocultación de informes viejos. La prueba nativa anterior quedó rechazada. La reducción anterior de 154 a 150 GET corresponde a una propuesta RAM de 6cd, no a medición de esta base.

3. **Liquidación y recuento.** Medir una lectura de mes por empleado elegible y concurrencia máxima seis. En recuento ordinario, dos lecturas y una actualización por SKU modificado. Separar altas, repeticiones y recuperación de error. No omitir lecturas de vigencia.

4. **Directorio y chat.** Medir solicitudes por ámbito y actor. Objetivo de una consulta en vuelo por identidad y ámbito equivalentes. No combinar administración y directorio. En chat, cero escrituras para un lote vacío y una por lote de leídos.

5. **Cierre de trazabilidad.** Para cada condicional registrar rama, rol, transporte y acuse en un caso autorizado y otro sin disponibilidad. Para cada pendiente exigir evidencia de montaje y destino o documentar retiro. No retirar un servicio sólo porque el cálculo admita ejecución local.

## Criterio y fuentes

La lista rectora es js/core/v4/operation-registry.js. Se conciliaron Inventario R2, Decisiones e Indirectos por ID contra el registro de d31. Las tres entradas adicionales de Clientes corrigen el transporte, sin crear operaciones. Se priorizó el destino efectivo de las escrituras sobre el nombre fb* del llamador. El estado pending del registro refiere también a implementación o aceptación y puede coexistir con transporte identificado.

Referencias de la copia base. app = js/app.v4.0.0.js, servidor = cotizador/index.js. Los demás nombres se buscan como archivos .js en js/core, js/core/v4 o js/modules. Los números indican líneas y los símbolos nombran funciones. Cada fila señala una referencia representativa. En rutas condicionales se muestra una rama posible.

## Tabla única

| Nº | Operación | Clasificación | Acción, destino o límite | Referencia |
|---:|---|---|---|---|
| 1 | `actualizadorprecios.consultar` | Pantalla | Vista o cálculo sobre productos, proveedores | app:18739 |
| 2 | `actualizadorprecios.guardar-url` | Firebase directo | El botón actualiza metadatos por repositorio y fbUpdate. Cotizar es otra operación. | app:18015 |
| 3 | `agenda.consultar` | Firebase directo | agenda | app:38197 |
| 4 | `agenda.eliminar` | Servidor propio | Escritura de evento interceptada por servicio laboral | agenda-controller:67,103 · labor-writes:8,257,175 |
| 5 | `agenda.guardar` | Servidor propio | Escritura de evento interceptada por servicio laboral | agenda-controller:67,103 · labor-writes:8,257,175 |
| 6 | `agenda.reprogramar` | Condicional | /laboral/disponibilidad | app:38677 · servidor:2386 |
| 7 | `asistente.aprendizaje` | Pendiente | asistente · destino lógico sin enlace de servidor comprobado | ai-learning · teach |
| 8 | `asistente.consultar` | Pantalla | Vista o cálculo sobre productos, categorias | app:41501 |
| 9 | `asistente.dictado` | Pendiente | asistente · destino lógico sin enlace de servidor comprobado | ai-dictation · text |
| 10 | `balancecompra.cancelar-preparacion` | Firebase directo | La acción habitual invoca discardDraft. Cancelar la preparación mediante otro puerto corresponde a vista previa local. No equiparar ambas. | purchase-orders:1517,1523 |
| 11 | `balancecompra.close-exterior-purchase` | Evento servidor | SDK, luego proyección · cierre Exterior | purchase-orders:842 · servidor:2111 |
| 12 | `balancecompra.close-purchase` | Evento servidor | SDK, aprobación y proyección comercial · protocolo comercial | purchase-orders:1281 · servidor:2116 |
| 13 | `balancecompra.confirm` | Evento servidor | SDK, aprobación y proyección comercial · protocolo comercial | purchase-orders:1277 · servidor:2116 |
| 14 | `balancecompra.consultar` | Pantalla | Render del balance sobre el estado cargado | purchase-orders:1742 |
| 15 | `balancecompra.discard-draft` | Firebase directo | listas_materiales, ordenes | purchase-orders · runExteriorDirect |
| 16 | `balancecompra.discard-preparation` | Evento servidor | SDK, aprobación y proyección comercial · protocolo comercial | purchase-orders:1829 · servidor:2116 |
| 17 | `balancecompra.joint-split` | Retirado | Separar compra retirado de la interfaz. Conservar recuperación compartida | purchase-orders:1840 |
| 18 | `balancecompra.materialize-split` | Evento servidor | SDK, aprobación y proyección comercial · protocolo comercial | purchase-orders:650 · servidor:2116 |
| 19 | `balancecompra.recover-journal` | Evento servidor | SDK, aprobación y proyección comercial · protocolo comercial | purchase-orders:655 · servidor:2116 |
| 20 | `balancecompra.save-draft` | Firebase directo | listas_materiales, ordenes | purchase-orders · runExteriorDirect |
| 21 | `balancecompra.save-materials` | Evento servidor | SDK, aprobación y proyección comercial · protocolo comercial | purchase-orders:1242 · servidor:2116 |
| 22 | `caja.consultar` | Firebase directo | caja | app:28465 |
| 23 | `caja.guardar` | Firebase directo | El nombre del registro apunta a memoria. El cierre usa fbSet y el movimiento una transacción por referencia. | app:31953,31959,31999 |
| 24 | `catalogo.consultar` | Pantalla | Vista o cálculo sobre productos, categorias | app:22785 |
| 25 | `catalogo.consultar-stock-interno` | Pantalla | Saldo leído de SisVentasCompras.state | app:2339 |
| 26 | `catalogo.promociones` | Firebase directo | Publicar oferta compartida mediante fbSet. | catalog-promotions-config · saveAction |
| 27 | `catalogo.publicar-proyeccion` | Firebase directo | Mantener ficha pública e índice. Igualdad local no prueba que una publicación previa haya concluido. | app:7128 · public-catalog-share:22,24,27,28,29 |
| 28 | `catalogo.seleccionar-productos` | Pantalla | Render y selección en carrito | catalog-cart-review:27,33 |
| 29 | `catalogo.solicitudes` | Firebase directo | Lectura puntual de fotos y suscripciones de solicitudes y estados. No mezclar bases ni usuarios. | public-catalog-requests · loadPhotos |
| 30 | `clientes.consultar` | Firebase directo | El listado depende del origen vigente. No deducir cobertura completa del caché. | app:6699 |
| 31 | `clientes.eliminar` | Condicional | SDK o escritor laboral según Cuentas. Baja y eliminación son ramas distintas | app:6964,6984,42681,42777 · labor-writes:24,28 |
| 32 | `clientes.guardar` | Condicional | SDK o escritor laboral según Cuentas. Baja y eliminación son ramas distintas | app:6964,6984,42681,42777 · labor-writes:24,28 |
| 33 | `cobranzas.anular` | Servidor propio | /cobranzas/operacion | financial-commands · annul · servidor:2293 |
| 34 | `cobranzas.consultar` | Firebase directo | pagos, ventas | app:27677 |
| 35 | `cobranzas.registrar` | Servidor propio | /cobranzas/operacion | financial-commands · register · servidor:2293 |
| 36 | `comisiones.consultar` | Pantalla | Render del listado | commissions:367 |
| 37 | `comisiones.generar` | Servidor propio | /comisiones/generacion/generar | commission-generation · generate · servidor:2275 |
| 38 | `configuracion.actualizar-dolar` | Externo | Conservar reserva temporal, consulta al proveedor y confirmación. No duplicar temporizadores. | dollar-refresh.v1:7,20,41,48,50,60,63 |
| 39 | `configuracion.consultar` | Firebase directo | config | app:30264 |
| 40 | `configuracion.guardar` | Firebase directo | config | app:30163 |
| 41 | `configuracion.roles` | Firebase directo | Validar sesión y revisión vigente en el guardado compartido. | app:25859,25863,31385,31402 |
| 42 | `creditofiscal.consultar` | Pantalla | Vista o cálculo sobre comprobantesCompra | app:35871 |
| 43 | `creditofiscal.eliminar-periodo` | Firebase directo | Comparar comprobantes en transacción del dominio. | app:35862 |
| 44 | `ctaemp.consultar` | Firebase directo | empleados, haberes | app:32529 |
| 45 | `ctaemp.eliminar` | Servidor propio | Borrado coordinado, /laboral/escritura | app:33775,42941 · labor-writes:8,152,132 |
| 46 | `ctaemp.guardar` | Servidor propio | Movimiento y gasto vinculados, /laboral/escritura | app:33519,33447 · labor-writes:221,110 |
| 47 | `cuentacorriente.consultar` | Pantalla | Vista o cálculo sobre clientes, ventas, pagos | app:27564 |
| 48 | `cuentacorriente.guardar-pago` | Condicional | Comando /cobranzas/operacion con identidad de grupo. Si no devuelve resultado existe otra rama con bloqueo, lectura de pagos y actualización coordinada. No repetir ante acuse incierto. | app:28289 |
| 49 | `cuentacorriente.ventas-pendientes` | Firebase directo | Al abrir pago se paginan miembros por SDK. Se valida cuenta, revisión y cantidad. No basta la página visible. | client-account-host.v1 · pendingSales |
| 50 | `dashboard.consultar` | Pantalla | Vista o cálculo sobre ventas, pagos, ordenesTrabajo | app:53807 |
| 51 | `dashboard.horas-personales` | Servidor propio | /laboral/horas-propias | dashboard-personal-hours.v1 · load · servidor:2380 |
| 52 | `detalle.comision` | Servidor propio | Confirmar una sola comisión entre venta, empleado, límite, control, gasto y cuenta. /laboral/escritura | app:45780 · labor-writes:221,110 |
| 53 | `detalle.consultar` | Pantalla | Vista o cálculo sobre ventas, pagos | app:55162 |
| 54 | `distribuidora.consultar` | Servidor propio | /distribuidora/comprobantes | distributor-documents · request · servidor:2246 |
| 55 | `distribuidora.consultar-listas` | Servidor propio | Directorio vigente y listas por UID. U incluye al actor y deduplica identidades. El lector comparte consultas simultáneas. | paraguay-shopping-access:809 · distribuidora-sales-balance:15,16,17 · user-directory:50 |
| 56 | `distribuidora.editar-producto` | Firebase directo | Conservar auditoría junto al cambio. | distribuidora-access:42,47,49,50,51 |
| 57 | `distribuidora.emitir-comprobante` | Servidor propio | /distribuidora/comprobantes | distributor-documents · request · servidor:2246 |
| 58 | `empleados.ajustar-bonificacion` | Servidor propio | El adaptador adjust usa /laboral/gastos/corregir-pago. No se acredita un botón adicional. | bonus-payment.v1:53 · servidor:2287 |
| 59 | `empleados.consultar` | Condicional | /laboral/directorio | app:4252 · servidor:2393 |
| 60 | `empleados.eliminar` | Servidor propio | Borrado coordinado, /laboral/escritura | app:33775,42941 · labor-writes:8,152,132 |
| 61 | `empleados.pagar-bonificacion` | Servidor propio | /laboral/bonificaciones/pagar | bonus-payment.v1 · pay · servidor:2287 |
| 62 | `empleados.revisar-liquidacion` | Firebase directo | Leer el mes autorizado de cada empleado. No asumir impago por ausencia en caché. | payroll-pending-review:13,99,106,132,151,178,182 |
| 63 | `equipos.consultar` | Firebase directo | equipos | app:31214 |
| 64 | `equipos.guardar` | Servidor propio | Alta con serie usa createEquipment y recuperación por identidad. Edición usa persistencia coordinada. Fotos son posteriores. | app:31531 |
| 65 | `estadisticas.consultar` | Pantalla | Vista o cálculo sobre ventas | app:27918 |
| 66 | `facturas.consultar` | Pantalla | Vista o cálculo sobre comprobantesVenta | app:36197 |
| 67 | `facturas.eliminar-periodo` | Firebase directo | Transacción del período. No es emisión fiscal. | app:36187 |
| 68 | `facturas.emitir` | Pendiente | emitirFactura · destino lógico sin enlace de servidor comprobado | app · emitirFactura |
| 69 | `facturas.factura-externa` | Servidor propio | Preservar control de duplicados y comprobar ambas confirmaciones. No equivale a emisión fiscal. | app:10245,10261,10299,10332,10333 · firebase:243 · labor-writes:8,257,175,110 |
| 70 | `facturas.probar-tfapp` | Pendiente | testTFApp · destino lógico sin enlace de servidor comprobado | app · testTFApp |
| 71 | `garantias.consultar` | Firebase directo | garantias | app:38098 |
| 72 | `garantias.guardar` | Firebase directo | garantias | app:35454 |
| 73 | `gastos.consultar` | Firebase directo | Suscripción general o dos búsquedas por claves de empleado distintas. No eliminar una sin demostrar equivalencia. | app:43698 |
| 74 | `gastos.corregir-pago` | Servidor propio | /laboral/gastos/corregir-pago | app:46094 · servidor:2287 |
| 75 | `gastos.crear-administrativo` | Servidor propio | /laboral/gastos/crear-administrativo | financial-commands · createExpense · servidor:2293 |
| 76 | `gastos.editar-administrativo` | Servidor propio | /laboral/gastos/editar-administrativo | financial-commands · editExpense · servidor:2293 |
| 77 | `gastos.eliminar` | Servidor propio | /laboral/escritura | app:45122 · servidor:2369 |
| 78 | `gastos.guardar-completo` | Servidor propio | /laboral/escritura | app:45010 · servidor:2369 |
| 79 | `gastos.pagar` | Servidor propio | /laboral/gastos/pagar | app:45912 · servidor:2287 |
| 80 | `gastos.reembolsar` | Servidor propio | /laboral/gastos/reembolsar | bonus-payment.v1:28 · servidor:2287 |
| 81 | `informes.consultar` | Firebase directo | informes | app:42950 |
| 82 | `informes.guardar` | Firebase directo | Se compara el registro previo en persistencia de posventa. No incluye subida de adjuntos. | app:43057 |
| 83 | `kits.consultar` | Firebase directo | kits, productos | app:1218 |
| 84 | `kits.consultar-disponible` | Pantalla | Vista o cálculo sobre productos, inventario_operativo, kits | app:1292 |
| 85 | `kits.eliminar` | Firebase directo | Transacción compara registro completo y permiso vigente antes de retirar. | app:1589 |
| 86 | `kits.guardar` | Firebase directo | kits, productos | app:1543 |
| 87 | `notificaciones.consultar` | Pantalla | El getter sólo lee todasNotifs. Esta conclusión no incluye la alimentación del listado ni Push. | app:13937 |
| 88 | `notificaciones.enviar-mensaje` | Firebase directo | Persistir mensaje y encabezado juntos con autor vigente. | app:3705,4160 · chat-read-model:12,14,15 |
| 89 | `notificaciones.limpiar-chat` | Firebase directo | Retirar cuerpo y encabezado en el mismo lote. | app:3170 · chat-read-model:22 |
| 90 | `notificaciones.marcar-leido` | Firebase directo | Sincronizar por usuario. No marcar como leído si falló el envío. | app:3323 · chat-read-model:17,19,20 |
| 91 | `notificaciones.modificar-chat` | Servidor propio | /chat/mensaje | chat-security · modify · servidor:2184 |
| 92 | `notificaciones.preferencias-push` | Pendiente | configuracionPush · destino lógico sin enlace de servidor comprobado | push-notifications · refreshUi |
| 93 | `ordenes.analizar-pdf` | Pendiente | asistente · destino lógico sin enlace de servidor comprobado | purchase-pdf-import · analyze |
| 94 | `ordenes.consultar` | Firebase directo | Abre suscripciones al índice de órdenes, listas e inventario. Separar la observación de pendientes administrativos. | app:31024 |
| 95 | `ordenes.desvincular` | Pantalla | Sólo vista previa del vínculo, no confirma desvinculación | purchase-order-links.v1:9 |
| 96 | `ordenes.edit-order` | Evento servidor | SDK, aprobación y proyección comercial · protocolo comercial | purchase-orders:2281 · servidor:2116 |
| 97 | `ordenes.manual-order` | Evento servidor | SDK, aprobación y proyección comercial · protocolo comercial | purchase-orders:2281 · servidor:2116 |
| 98 | `ordenes.order-cancel-received` | Pendiente | Mantener autoridad, operación, custodia y recuperación. El transporte candidato /v4/purchase/receipt/annul no demuestra instalación. | purchase-orders:2409,2459 · receipt-transport:56 |
| 99 | `ordenes.order-delete` | Evento servidor | SDK, aprobación y proyección comercial · protocolo comercial | purchase-orders:2340 · servidor:2116 |
| 100 | `ordenes.order-reconcile` | Evento servidor | SDK, aprobación y proyección comercial · protocolo comercial | purchase-orders:2037 · servidor:2116 |
| 101 | `ordenes.order-status` | Evento servidor | SDK, aprobación y proyección comercial · protocolo comercial | purchase-orders:2003 · servidor:2116 |
| 102 | `ordenes.receipt` | Pendiente | Resuelve intención anterior antes de enviar. Requiere compareAndUpdate y confirmación única. La ruta /v4/purchase/receipt/confirm está definida en el cliente, falta acreditar su montaje y admisión. | purchase-orders · finishReceipt · receipt-bootstrap:84,91 |
| 103 | `ordenes.recover-journal` | Evento servidor | SDK, aprobación y proyección comercial · protocolo comercial | purchase-orders:1998 · servidor:2116 |
| 104 | `ordentrabajo.archivar` | Servidor propio | /operaciones/ot/eliminar | financial-commands · deletePreparedOT · servidor:2328 |
| 105 | `ordentrabajo.checklist` | Firebase directo | Actualización SDK. En conflicto releer, validar y reconstruir. La lectura de confirmación no es redundante. | app:52403 |
| 106 | `ordentrabajo.close` | Servidor propio | /ot/ciclo | ot-lifecycle · save · servidor:2343 |
| 107 | `ordentrabajo.conservar-vinculo` | Servidor propio | /operaciones/ot/conservar-vinculo | financial-commands · relinkDuplicateOT · servidor:2309 |
| 108 | `ordentrabajo.consultar` | Firebase directo | ordenesTrabajo, productos | app:8595 |
| 109 | `ordentrabajo.corregir-producto` | Servidor propio | /operaciones/ot/corregir-producto-instalado | financial-commands · correctOTProduct · servidor:2314 |
| 110 | `ordentrabajo.crear-desde-venta` | Servidor propio | /operaciones/ot/crear-desde-venta | financial-commands · createOTFromSale · servidor:2318 |
| 111 | `ordentrabajo.custody` | Condicional | /ot/ciclo | ot-lifecycle · save · servidor:2343 |
| 112 | `ordentrabajo.delivery` | Condicional | /ot/ciclo | ot-lifecycle · save · servidor:2343 |
| 113 | `ordentrabajo.entrega-manual` | Servidor propio | El envoltorio transforma la transacción de remitos en compare. No emitir otro si se perdió el acuse. | manual-delivery-writer.v1:28,75 · firebase:243 · labor-writes:8,257,175,110 |
| 114 | `ordentrabajo.firma` | Condicional | No dar por guardada una firma sin acuse. Respetar escritor de OT activo y recuperación. | app:51125,51097,51107,51108,8695 · labor-writes:147,251,252 |
| 115 | `ordentrabajo.firma-tecnico` | Condicional | No dar por guardada una firma sin acuse. Respetar escritor de OT activo y recuperación. | app:51303,51097,51107,51108,8695 · labor-writes:147,251,252 |
| 116 | `ordentrabajo.guardar` | Condicional | Escritor de OT según coordinación de identidad | labor-writes:147,251 |
| 117 | `ordentrabajo.guardar-nota` | Condicional | Si hay coordinación, /laboral/escritura comprueba identidad OT y nota previa. Si el puerto no está instalado, la UI distingue edición de alta o baja. | labor-writes · writeOTNote |
| 118 | `ordentrabajo.return` | Condicional | /ot/ciclo | ot-lifecycle · save · servidor:2343 |
| 119 | `presupuesto.consultar` | Condicional | /comerciales/presupuestos | app:8546 · servidor:2163 |
| 120 | `presupuesto.eliminar` | Condicional | SDK o escritor laboral según coordinación de identidad | app:46835,46890 · labor-writes:24,28,257 |
| 121 | `presupuesto.generar-enlace` | Pendiente | /api/proposal-shares · destino lógico sin enlace de servidor comprobado | proposal-share · generate |
| 122 | `presupuesto.guardar` | Condicional | SDK o escritor laboral según coordinación de identidad | app:46835,46890 · labor-writes:24,28,257 |
| 123 | `presupuesto.revocar-enlace` | Pendiente | /api/proposal-shares/revoke · destino lógico sin enlace de servidor comprobado | proposal-share · revoke |
| 124 | `presupuesto.ver-propuesta` | Pendiente | /api/proposal-shares/read · destino lógico sin enlace de servidor comprobado | proposal-share-viewer · load |
| 125 | `procesos.consultar` | Pendiente | Sin lector identificado. Política declarada | operation-registry:88 · domain-read-policy:29 |
| 126 | `productos.ajustar-stock-oficina` | Servidor propio | /stock-oficina/ajustar | office-stock-adapter · save · servidor:2333 |
| 127 | `productos.consultar` | Firebase directo | productos, inventario_operativo | app:7039 |
| 128 | `productos.consultar-procedencia-stock` | Servidor propio | /stock-oficina/historial | office-stock-adapter · provenance · servidor:2333 |
| 129 | `productos.consultar-stock` | Pantalla | Saldo leído de SisVentasCompras.state | app:2339 |
| 130 | `productos.consultar-stock-oficina` | Servidor propio | /stock-oficina/listar | office-stock-adapter · list · servidor:2333 |
| 131 | `productos.editar-ficha` | Firebase directo | Conservar comparación de la ficha y publicación posterior si corresponde. | app:7108,7123,7128,17709 · guarded-writes:57,69 |
| 132 | `productos.eliminar` | Firebase directo | productos, inventario_operativo | app:42865 |
| 133 | `productos.guardar` | Firebase directo | productos, inventario_operativo | app:17703 |
| 134 | `productos.importar-url` | Condicional | /cotizar | product-url-import · leer · servidor:2460 |
| 135 | `productos.registrar-recuento` | Firebase directo | Vincular original, resumen, revisión y evento. El caller real usa recount, no restTransaction del registro. | inventory-count:37 · operational-writes:148,163,171,173,187,192,194 |
| 136 | `proveedores.actualizar-cotizacion` | Condicional | Requiere cotización externa o /cotizar y luego persistencia. No confundir consulta de precio vigente con edición de URL. | app:17547 · servidor:2460 |
| 137 | `proveedores.consultar` | Condicional | /compras/proveedores | app:46625 · servidor:2399 |
| 138 | `proveedores.consultar-disponibilidad` | Pantalla | Vista o cálculo sobre proveedores, productos | app:23329 |
| 139 | `proveedores.eliminar` | Firebase directo | Actualizar original y proyección pública juntos. | app:17686 |
| 140 | `proveedores.guardar` | Firebase directo | proveedores | app:17660 |
| 141 | `proveedores.guardar-lote` | Firebase directo | Conservar sincronía de originales y proyección pública. | app:17698 · provider-writes:16,35,36 |
| 142 | `proyectos.consultar` | Servidor propio | /proyectos | projects · load · servidor:2122 |
| 143 | `proyectos.modificar` | Servidor propio | /proyectos/guardar | projects · mutate · servidor:2229 |
| 144 | `proyectos.presentacion` | Servidor propio | /presupuestos/presentacion-proyecto | project-presentation-trial · exportPdf · servidor:2078 |
| 145 | `proyectos.subir-foto` | Servidor propio | /proyectos/fotos | projects · uploadPhoto · servidor:2229 |
| 146 | `relevamientos.consultar` | Pantalla | Render de borrador | surveys:93 |
| 147 | `relevamientos.guardar` | Firebase directo | Según resúmenes activos actualiza varias rutas o guarda el registro. | surveys · save |
| 148 | `remitos.consultar` | Firebase directo | remitos | app:38147 |
| 149 | `remitos.guardar` | Servidor propio | La transacción de remitos pasa por compare del servicio laboral. Recuperación mediante punto por clave, sin nuevo remito. | app:37974 |
| 150 | `rentabilidad.consultar` | Pantalla | Vista o cálculo sobre ventas, gastos | app:54041 |
| 151 | `reportes.consultar` | Pantalla | Vista o cálculo sobre ventas, pagos | app:28010 |
| 152 | `servicios.consultar` | Firebase directo | servicios | app:28426 |
| 153 | `servicios.guardar` | Firebase directo | Transacción de registro simple en servicios, fuera del listado laboral. | app:38008 |
| 154 | `sesion.cerrar` | Firebase directo | El cierre de identidad invoca Firebase Auth. | app:10929 |
| 155 | `sesion.diagnostico` | Diagnóstico local | No contar como viaje del operador en producción. | session-assets:34 · session-recovery:24,25,29,31 |
| 156 | `sesion.iniciar` | Condicional | /usuarios/acceso/estado | app:13945 · servidor:2259 |
| 157 | `sesion.verificar-pendiente` | Servidor propio | /laboral/operacion | labor-write-recovery · pending · servidor:2124 |
| 158 | `soporte.cerrar-visita` | Servidor propio | Confirmar coherencia de reclamo, venta y OT en /laboral/escritura. | app:43217 |
| 159 | `soporte.close-unresolved` | Pendiente | El adaptador requiere submit y verifica original, resumen y recibo. No se atribuye transporte activo al contrato. | claim-document-adapter.v1 · commit |
| 160 | `soporte.consultar` | Pantalla | Vista o cálculo sobre reclamos | app:36858 |
| 161 | `soporte.crear` | Servidor propio | Alta de reclamo por escritor laboral | app:37077 · labor-writes:8,155 |
| 162 | `soporte.desvincular` | Servidor propio | /comerciales/reclamos/eliminar | financial-commands · detachClaimChild · servidor:2150 |
| 163 | `soporte.diagnose` | Pendiente | El adaptador requiere submit y verifica original, resumen y recibo. No se atribuye transporte activo al contrato. | claim-document-adapter.v1 · commit |
| 164 | `soporte.eliminar` | Servidor propio | /comerciales/reclamos/eliminar | financial-commands · deleteClaim · servidor:2150 |
| 165 | `soporte.guardar-ticket` | Servidor propio | La transacción del ticket atraviesa el escritor laboral instalado. | app:37851 |
| 166 | `soporte.note` | Pendiente | El adaptador requiere submit y verifica original, resumen y recibo. No se atribuye transporte activo al contrato. | claim-document-adapter.v1 · commit |
| 167 | `soporte.remote-close` | Pendiente | El adaptador requiere submit y verifica original, resumen y recibo. No se atribuye transporte activo al contrato. | claim-document-adapter.v1 · commit |
| 168 | `soporte.vincular` | Condicional | Lote de reclamo con venta u OT. El destino depende de la coordinación | app:37497 · labor-writes:147,150 |
| 169 | `tablero.consultar` | Pantalla | Vista o cálculo sobre ordenesTrabajo | app:52783 |
| 170 | `tareas.consultar` | Pendiente | Sin lector identificado. Política declarada | operation-registry:88 · domain-read-policy:29 |
| 171 | `tesoreria.consultar` | Pantalla | Presentación del módulo | treasury:92 |
| 172 | `usuarios.administrar-acceso` | Condicional | /usuarios/acceso/estado | user-access · request · servidor:2259 |
| 173 | `usuarios.consultar` | Condicional | Directorio HTTP si está habilitado, alternativa Firebase | app:6128 · user-directory:93 |
| 174 | `usuarios.directorio` | Servidor propio | /usuarios/directorio | user-directory:41,50 · servidor:2191 |
| 175 | `usuarios.guardar` | Condicional | Perfil, rol y directorio juntos. Refrescar perfiles activos. No mezclar directorio y administración. | app:29939,29956 · chat-access:106,118,119,121 · user-directory:61,62,65,66 |
| 176 | `vacaciones.consultar` | Firebase directo | vacaciones, empleados | app:41847 |
| 177 | `vacaciones.guardar` | Firebase directo | vacaciones, empleados | app:42019 |
| 178 | `venta.asignar-responsable` | Servidor propio | El servicio compara titular y revisión en /comerciales/ventas/reasignar. Medir si hay otro refresco coincidente antes de unir lecturas. | commercial-ownership:28,189 · servidor:2163 |
| 179 | `venta.confirmar-cambios` | Servidor propio | Conservar lectura de costo, registros relacionados y comparación. La rama transaccional también puede pasar por escritor laboral. | sale-writer.v1:57,58,61,87 · firebase:243 · labor-writes:8,110,221,257 |
| 180 | `venta.consultar` | Condicional | /comerciales/ventas | app:7373 · servidor:2163 |
| 181 | `venta.eliminar` | Servidor propio | /comerciales/ventas/eliminar | financial-commands · deleteSale · servidor:2155 |
| 182 | `venta.guardar` | Servidor propio | /laboral/escritura | app:7711 · servidor:2369 |
| 183 | `venta.preparar-eliminacion` | Servidor propio | /comerciales/ventas/eliminacion/preparar | financial-commands · prepareSaleDeletion · servidor:2145 |
