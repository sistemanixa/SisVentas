# Cartel de carga por ruta en SisVentas 3.23.11

Inventario del índice y de las rutas especiales, contrastado con la composición de Integración. La columna de entrada describe el código observado. La versión compuesta pasó la puerta oficial y los recorridos representativos documentados en CONTEXTO_ACTUAL; el inventario no equivale a probar todos los formularios.

| Ruta | Entrada durante una espera real |
|---|---|
| dashboard | DataReadiness para fuentes requeridas. El host comercial puede conservar el panel verificado durante actualización. |
| venta | DataReadiness para maestros y preparación de entrada de Nueva venta. |
| detalle | DataReadiness para ventas, clientes y cobros, con el alcance del host comercial. Las aperturas puntuales conservan su ciclo propio. |
| presupuesto | DataReadiness para fuentes requeridas y variante puntual del host de avisos cuando está habilitada. |
| ordentrabajo | DataReadiness para OT, clientes y productos. |
| cobranzas | DataReadiness para ventas, clientes y cobros. Los controles y consultas puntuales mantienen su estado. |
| cuentacorriente | DataReadiness para la entrada. El host conserva un listado verificado y trata la apertura de ficha como acción propia. |
| tesoreria | Render síncrono con el estado disponible, antes de pintar la navegación. |
| configuracion | Formularios y lecturas por panel; Roles ya usa el cartel compartido. General repinta Empresa, Tipo de cambio y Preferencias cuando llegan. No existe señal única de disponibilidad de toda Configuración. |
| agenda | DataReadiness para agenda y OT. |
| servicios | DataReadiness para servicios y clientes en entrada contextual. |
| remitos | DataReadiness para remitos y clientes. |
| proveedores | DataReadiness para proveedores. |
| balancecompra | DataReadiness para las fuentes base; lectura operativa de listas y aviso interno integrados con el componente común. |
| stockoficina | DataReadiness para officeStock. |
| ordenes | DataReadiness para maestros, cartel en importación fría del módulo y lectura operativa integrada por Frontend. |
| facturas | Render de ventas facturadas y conciliación con ventasList/FV_DATA disponibles. Las operaciones de conciliación conservan sus estados. |
| creditofiscal | Cartel compartido mientras hay un listener autorizado pendiente de la solapa visible. Conserva resultado vacío confirmado y error por solapa. |
| estadisticas | Host de informes. Cartel en la consulta fría, conservación de resultado verificado al actualizar. |
| notificaciones | Historial de comunicados renderizado desde datos disponibles. DataReadiness condicional para avisos de presupuestos cuando ese host está habilitado. |
| garantias | DataReadiness para garantías, equipos, clientes y productos. |
| soporte | DataReadiness para reclamos, clientes, OT y empleados. |
| proyectos | SVScreenLoading original y referencia visual. Cierra al resolver, fallar o invalidarse el contexto. |
| relevamientos | SVScreenLoading en el primer listado sin vista retenida. |
| equipos | DataReadiness para equipos, clientes y empleados. |
| historialcliente | DataReadiness para entrada contextual. El runtime conserva vista verificada según contexto; la ficha puntual tiene su propia espera. |
| clientes | DataReadiness para clientes. |
| catalogo | DataReadiness para productos. |
| productos | DataReadiness para productos. |
| kits | DataReadiness para kits, incluido primer resultado vacío. |
| actualizadorprecios | DataReadiness para productos y proveedores. |
| empleados | DataReadiness para empleados. |
| usuarios | DataReadiness para usuarios protegidos. |
| reportes | Host de informes. Cartel en consulta fría y datos verificados durante actualización. |
| comisiones | DataReadiness para gastos, empleados y ventas. |
| gastos | DataReadiness para gastos y empleados. |
| asistente | Inicialización de la vista y controles; el cálculo posterior responde a la acción del usuario. |
| vacaciones | Cartel compartido durante lectura activa y autorizada; cierre en resultado, error o stop. |
| coberturasalarial | Cartel en montaje frío hasta la primera comparación. Si monta, los placeholders locales iniciales se omiten. El recálculo tiene estado propio. |
| rentabilidad | Host de informes. Cartel en consulta fría y datos verificados durante actualización. |
| ctaemp | Cartel mientras se comprueba la cuenta seleccionada y sus gastos requeridos. El selector y los errores tienen su propia presentación. |
| informes | DataReadiness para informes, clientes y empleados. |
| caja | DataReadiness para caja. |
| tablero | Cálculo síncrono con colecciones en memoria tras entrar. |
| distribuidora | Portal fuera de .page. Cartel para importación y apertura autorizada. Los submódulos tienen sus contenedores y ciclos propios. |
| gastos personales | Documento privado. Cartel compartido para la petición inicial al bridge de la sesión; fallback local y cierre por éxito, error o salida. |

## Validación de integración

- Cubrir en móvil y escritorio Proyectos, un ejemplo DataReadiness con demora/error, Vacaciones o Cuenta de empleado, informe frío y retenido, ARCA al alternar solapas, Salarios frío y recalculado, Compras, Distribuidora y el documento privado con bridge ficticio.
- Confirmar una única región de carga visible, texto del módulo, foco y scroll conservados, ausencia de escrituras y limpieza en salida, revocación y reentrada fuera de orden.
- Nombre «Cargando compras del exterior…» y espera operativa de Compras integrados y comprobados en escritorio/móvil.
- General, Facturas y Tablero presentan contenido parcial o en memoria según la ruta de entrada. Verificar su apertura en frío y distinguir datos aún pendientes de un vacío definitivo antes de afirmar cobertura universal.
