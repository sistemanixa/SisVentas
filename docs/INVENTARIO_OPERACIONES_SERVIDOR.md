# Conexiones de SisVentas

Para v4, consultar [el cuadro de acciones por módulo y transporte](V4_OPERATION_MAP.md#dependencias-por-módulo). El inventario histórico siguiente identifica las rutas de la versión anterior.

## Operaciones que consultan servidor · candidata v3.24.9

Estado de revisión: 13/12/2026. Este inventario estático describe llamadas presentes en el código de la candidata 543c9a81; no acredita tráfico real ni retirada de servicios. La migración directa de OT, Reclamos, Órdenes y Exterior sigue en preparación. Los servicios externos de extracción de documentos, imágenes, tasas o emisión fiscal se distinguen de la escritura de negocio en Firebase.

# Inventario inicial de servidor en frontend · v3.24.8

Base e242cbd0. Búsqueda estática de fetch, SVServiceAuth y configuración de servicios en app activa y módulos. «Servidor» aquí identifica HTTP de aplicación, aparte de Firebase Auth/RTDB/Storage. Las filas de cuatro dominios se cotejan con la matriz del backend efectivo. El resto es un mapa inicial de puntos de entrada, no una afirmación de exhaustividad por operación.

| Módulo | Operación | Método y ruta o familia | Motivo y fuente |
|---|---|---|---|
| OT | Preparar capacidad y confirmar cierre/entrega/custodia/recepción | GET /ot/ciclo/disponible; POST /ot/ciclo | ot-lifecycle.js. Original, revisión, escritura física y acuse hoy del servidor. |
| OT | Crear desde venta, consulta/eliminación, conservar enlace, corregir material instalado | /operaciones/ot/{crear-desde-venta,disponible,eliminar/preparar,eliminar,conservar-vinculo,corregir-producto-instalado} | financial-commands.js. Relaciones originales OT/venta y capacidades. |
| Reclamos | Eliminar, cerrar sin resolver y desvincular OT o venta hija | POST /comerciales/reclamos/eliminar | financial-commands.js. Operación tipada. Altas y auxiliares también usan SDK en app activa; las acciones compuestas requieren inventario por caller. |
| Órdenes | Compatibilidad de borrar/anular, capacidad | /compras/ordenes/{eliminar,anular}; /laboral/capacidades | financial-commands.js. Separar invocaciones alcanzables del puerto comercial SDK en purchase-orders.js. |
| Órdenes | Crear/editar, recibir, conciliar, restablecer ACK | purchase-commercial.js / purchase-approved-writes.js | SDK, pero requiere emisor/proyección y protocolos efectivos. El destino es un update Firebase bajo Rules del circuito y un cierre equivalente. |
| Compras Exterior | Reutilizar venta única; consulta de orígenes | POST /compras/reunir/reutilizar; listado directo | purchase-gather-runtime.js y lector de orígenes. No volver a escribir para el caso de reutilización. |
| Compras / Catálogo | Proveedores reducidos, cotizar, cotizar lote, proxy de imagen | GET /compras/proveedores; /cotizar, /cotizar-lote, /imagen-producto | App activa y product-url-import. Separar lectura de datos propios de proveedor de trabajo externo de cotización/imágenes. |
| Stock de oficina / OT | Listar, detalle, historial, procedencia, ajuste/conteo | /stock-oficina/{listar,detalle,historial,procedencia,ajustar} y ruta de conteo OT | office-stock-adapter / ot-office-count. Verificar en fuentes efectivas las rutas condicionales y autoridad. |
| Ventas / Presupuestos | Listados y originales propios; incidencias comerciales | commercial-ownership; financial-commands | ETag, alcance y operaciones financieras. Se mantiene fuera del cambio de stock salvo precondiciones de vínculos. |
| Cobranzas / Fiscal | Registrar/consultar cobros, estados y comprobantes; emitir/vincular | payment commands y emitirFactura | Comprueba alcance, idempotencia y proveedor fiscal externo. |
| Historial y cuenta de clientes | Preparar, consultar movimientos/historial y comprobantes | client-history-bootstrap, client-account-host; /cuentas/comprobante(-embebido) | Proyecciones de cuentas y documentos protegidos. |
| Dashboard | Estados de actividad y presupuestos | dashboard-activity-host, dashboard-budget-host, dashboard-http-ports-proposal | Rutas HTTP de consultas demandadas; comprobar flags/versiones y declive al Firebase directo. |
| Distribuidora | Comprobantes, opciones, emisión, anulación; cotización guaraní | /distribuidora/comprobantes/*; /cotizacion-guarani | distributor-documents, paraguay-config, roles y precio/moneda. |
| Selector de productos | Búsqueda/verificación y referencia OT según puerto | product-picker-runtime, product-picker-direct-source, product-picker-remote | Distingue carril directo Firebase y excepciones de API por consumidor. |
| Empleados / Mi cuenta / Gastos laborales | Horas, gastos, vínculos y disponibilidad | /laboral/{solicitar-horas,aprobar-horas,solicitar-gasto,vinculo-propio,disponibilidad}; gateway/recovery | App activa, employee-resources-integration, labor-writes, labor-write-recovery. |
| Comisiones / Bonos | Generar, redistribuir, corregir pago de gasto | commission-generation, /comisiones/redistribuir, /laboral/gastos/corregir-pago | Efectos financieros protegidos, fuera del planificador físico. |
| Chat | Editar/accionar sobre mensajes | POST /chat/mensaje | chat-security, auth y propiedad. |
| Proyectos | Consultas, acciones, ejecución y fotos, presentación | /proyectos/*; project-presentation-trial | projects.js, project-presentation-trial. |
| Gastos personales | Portal y operaciones de titular | private-finance-portal | Dominio separado, alcance de identidad dedicado. |
| Asistente / dictado | Aprender y transcribir | POST /learn, /transcribe | ai-learning, ai-dictation. Servicios externos al circuito operativo. |


## Barrido de la candidata v3.24.9

Referencia de código: 543c9a81, checkout codex/stock-clean-v1. Describe llamadas presentes en fuentes y su propósito. La habilitación en producción depende de configuración, permisos y versión. Agrupé variantes del mismo puerto. Los adaptadores sin fetch literal se incluyen cuando delegan en otro puerto.

| Módulo o adaptador | Método / destino | Operación y razón |
|---|---|---|
| Entrada de usuarios / administración | GET /usuarios/{perfil,directorio,administracion}; GET o POST /usuarios/acceso/{estado,completar,acción administrativa} | Perfil de cuenta, directorio y restablecimiento. user-directory, user-access y security-storage. No trasladar credenciales ni política de reset. |
| Postventa | GET /comerciales/ventas y /comerciales/ventas/registro/{key} vía commercial-ownership | Resolver venta vinculada y búsqueda de originales. postventa-demand-proposal reutiliza el alcance comercial. |
| Órdenes de trabajo | POST /inventario/contar-desde-ot | ot-office-count. Ajuste físico con cuenta, revisión, autorización y acuse. Debe converger con el mismo saldo y actualización atómica. |
| Compras exterior | POST /purchase-import; GET cotización de mercado /api/usdt/ars/1; POST /cotizacion-guarani | Importación de PDF y tasas externas. purchase-pdf-import, paraguay-planner, purchase-orders, paraguay-config. Separar estos servicios auxiliares de confirmación de compra y stock. |
| Proveedores | POST /verificar-proveedor, /cotizar y /cotizar-lote; GET /compras/proveedores | Verificar enlaces, obtener cotizaciones y leer proyección reducida. provider-verification, product-url-import y app activa. |
| Órdenes / Exterior | SDK RTDB: protocolo, request, aprobación, recepción y pendiente; las operaciones usan el proyector actual | purchase-commercial y purchase-approved-writes. Un SDK update no prueba independencia de emisor/proyección. Mostrar este carril como dependiente del servidor hasta retirarlos con equivalente validado. |
| Laboral transversal | POST /laboral/escritura, POST /laboral/operacion, /laboral/capacidades | labor-writes y labor-write-recovery. Distinguir invocación de negocio, recuperación y consulta de capacidad. Afecta fórmulas de disponibilidad de OT y algunos portadores de gastos/ediciones. |
| Horas y directorio | GET /laboral/directorio, /laboral/horas-propias, /laboral/disponibilidad; POST /laboral/vinculo-propio, /laboral/solicitar-horas, /laboral/aprobar-horas | Lee datos laborales reducidos, prepara el vínculo propio y confirma solicitudes. App, dashboard-personal-hours y employee-resources-integration. |
| Gastos y subsidios laborales | POST /laboral/{solicitar-gasto,gastos/crear-administrativo,gastos/editar-administrativo,gastos/pagar,gastos/reembolsar,gastos/corregir-pago,bonificaciones/pagar} | App, financial-commands y bonus-payment. Mantener su autoridad y acreditación financiera. |
| Cobranzas / borrado de venta | POST /cobranzas/operacion, /comerciales/ventas/{eliminar,eliminacion/preparar} | financial-commands. Hay impacto indirecto en OT/Agenda y proyecciones. Conservar efectos financieros autorizados y eliminar el efecto de reserva cuando sea equivalente. |
| Cliente | GET /clientes/historial[/cliente]; /cuentas/{preparar,extracto,comprobante,comprobante-embebido} | Bootstrap/historial y estado de cuenta. Preparación de audiencia, filtros y comprobantes bajo autorización. |
| Dashboard | /dashboard/{ventas,pagos,presupuestos,ordenes_trabajo}/actividad-v2; /dashboard/presupuestos/avisos | Puertos HTTP de actividad y avisos, detrás de los hosts y configuración de transporte. Horas propias tiene puerto laboral separado. |
| Proyectos / compartir | GET /proyectos, /proyectos/{opciones,detalle,fotos}; POST /proyectos/guardar; integración de presentación; /api/proposal-shares[/read] | Planificar, editar, registrar ejecución, consultar imágenes y publicar/leer una presentación compartida. Proyectos y proposal-share fuera del saldo operativo. |
| Catálogo / selector | POST /productos/selector/{buscar,verificar,referencia-ot}; GET proxy /imagen-producto y contenido origen | El runtime elige entre fuente directa y remoto según consumidor. Referencia OT requiere puerta de acceso y originales. Paraguay shopping descarga imágenes cuando su flujo lo requiere. |
| Gastos personales | GET/POST /privado/finanzas/{acceso,guardar,documentos,...} y POST /statement-import | Portal exclusivo titular y extracción de estado de cuenta. Mantener aislado. |
| Comprobantes de Distribuidora | GET /distribuidora/comprobantes[/opciones]; POST /distribuidora/comprobantes/{emitir,anular} | Carga opciones y confirma emisión/anulación con snapshots. |
| Comisiones | /comisiones/generacion/{acción}; POST /comisiones/redistribuir | Generación, consulta y reparto protegidos. Mantener ante el cambio de stock. |
| Notificaciones / conexión / sesión | push-notifications POST a función seleccionada, connection-monitor GET de origen técnico, session-recovery GET de recursos de sesión | Entrega y conectividad técnica. Separar de escrituras de negocio. |
| Tipos de cambio | GET https://dolarapi.com/v1/dolares | dollar-refresh. Proveedor externo consultado por acción/flujo existente. |
| Firebase REST directo | GET/PUT bajo etag en guarded-writes; GET de haberes en payroll/pending | Cuenta como transporte Firebase directo. No clasificarlo como backend HTTP de negocio. |

## Orden de integración

1. Primero certificar el update de OT, Reclamos, Órdenes y Exterior junto con las precondiciones de Rules, acuse y proyecciones de cada fuente.
2. Mantener visibles las dependencias que persisten, entre ellas metadata/documentos OT, inversas de Reclamos, pendientes de aprobación de Compras y pruebas finitas de Exterior. Los endpoints de extracción, FX e imágenes externas sirven otra operación.
3. Antes de retirar un endpoint, validar sus consumidores aún alcanzables, incluidas versiones desplegadas y rutas de recuperación. Un inventario estático no acredita que no haya tráfico.
