# SisVentas V4 · Revisión local del servidor

Fecha 15/12/2026. Referencias Git V3 97a117ab y V4 d31f2a5e. Los cambios de la copia de prueba posteriores a esas referencias se evalúan aparte.

## Código que queda en el servidor

Se cuentan líneas físicas de JavaScript, CJS y MJS versionados, incluidos comentarios, pruebas y herramientas. El volumen desplegado puede diferir.

| Paquete | Archivos V3 | Archivos V4 | Líneas V3 | Líneas V4 |
|---|---:|---:|---:|---:|
| Cotizador | 342 | 354 | 26.452 | 27.294 |
| Cloud Functions | 26 | 26 | 2.603 | 2.603 |
| Total | 368 | 380 | 29.055 | 29.897 |

## Retiro condicionado

El primer grupo suma hasta 690 líneas. Hay otras 176 compartidas con circuitos que siguen activos. El máximo de 866 incluye las 49 líneas del modelo de entrega que quedaron fuera de la primera estimación de 817. Hoy hay cero líneas autorizadas para borrar en esta revisión. El máximo baja si se conserva una función compartida.

| Familias de archivos en Cotizador | Máximo de líneas | Condición previa |
|---|---:|---|
| ot-delivery, ot-lifecycle, modelos y políticas | 401 | Confirmar entregas, custodia, devoluciones, cierre, cálculos compartidos y recuperación |
| purchase-approval-contract, purchase-approval-materializer, purchase-commercial-issuer, purchase-commercial-request, purchase-order-status-plan, purchase-receipt-plan y purchase-reconciliation-plan | 350 | Probar recepción y anulación en Firebase, conciliación, Exterior y reemplazo de aprobación y recuperación |
| claim-child-documentary-removal, claim-delete-command y claim-delete-http-adapter | 115 | Sustituir cierre, relaciones y retiro de documentos con permisos equivalentes |

Antes de retirar una ruta hay que comprobar los consumidores activos y las versiones anteriores, revisar disparadores y tráfico, resolver operaciones pendientes y ensayar reversión. Mantener facturación fiscal, servicios con credenciales privadas y operaciones que requieran autoridad del servidor. Conservar pruebas, historial y modelos compartidos.

## Prioridades de velocidad

Las mediciones usan datos ficticios y cuentan llamadas del código local. El tiempo de respuesta real depende del dispositivo, los datos y la red.

| Recorrido | Observación | Acción |
|---|---|---|
| Recepción de compra | 154 lecturas REST, 2 PUT, 2 PATCH y 2 actualizaciones SDK | Distinguir las lecturas de preparación, confirmación y recuperación. Evitar repetir dentro de una fase y revalidar al cambiar de fase |
| OT | 52 lecturas REST y 7 por SDK, 1 PUT y 1 PATCH | Agrupar lecturas independientes con concurrencia limitada |
| Venta | 1 POST propio y 6 accesos internos | Medir tiempo de respuesta desde la pantalla |
| Detalle de cobros | 3 lecturas de la venta por consulta, 2 en la copia local optimizada | Mantener la lectura final autorizada, los pagos y su cobertura |
| Catálogo | 2 solicitudes iguales simultáneas, 1 en la copia local optimizada | Compartir sólo la solicitud en curso y volver a consultar al confirmar el carrito |

La recepción simple y la vinculada siguen pendientes de validación satisfactoria en el emulador. Ante una actualización pendiente se deben ocultar los importes hasta confirmar las fuentes vigentes. La revisión de los recorridos en navegador sigue abierta.


## Dependencias localizadas en el código

El [inventario de 183 operaciones](V4_OPERACIONES_SERVIDOR.md) distingue 51 llamadas al servicio o escrituras coordinadas, 13 procesos por eventos, 24 vistas o cálculos en pantalla y 51 usos directos de Firebase. Otras 24 dependen del recorrido, 17 quedan por confirmar y 3 corresponden a dólar externo, diagnóstico local y una acción retirada. La cifra preliminar de 67 mezclaba casos condicionales. El mínimo confirmado por código es 64. No se midió tráfico de producción.

Remitos y tickets ilustran por qué importa seguir la llamada completa. La pantalla solicita una transacción de Firebase y el arranque la deriva al servicio laboral. El conteo no incluye como llamadas nuevas las verificaciones adicionales de Clientes.

## Qué simplificar primero

| Recorrido | En pantalla con datos vigentes | Frontera que se conserva |
|---|---|---|
| Venta, detalle y cobro | Calcular comisión, distribuir importe, listar saldos positivos de una revisión completa | La comisión cruza venta, límite, empleado, control, cuenta y gasto. El cobro identifica grupo y pagos. Confirmarlos una sola vez. |
| Clientes | Filtrar y validar fichas ya cargadas | Al abrir cobro, leer todos los miembros con la revisión prevista. En alta, modificación y baja verificar coordinación de identidad. La baja unificada y el borrado antiguo son recorridos distintos. |
| Productos, kits y proveedores | Validar URL, presentar variación y armar comparaciones | Guardar una URL no requiere consultar al cotizador. Solicitar una cotización vigente sí depende de proveedor externo o servicio. Conservar original y espejo al eliminar proveedor y comparación del kit al eliminarlo. |
| OT | Preparar nota y estado visual de checklist | El checklist usa SDK. La nota puede exigir el servicio laboral y comparar identidad de OT y contenido previo. Remitos pasan por escritura coordinada. |
| Compras | Ordenar y filtrar los resúmenes disponibles. Preparar cantidades y costos localmente | Mantener suscripciones, resolución de acuse y confirmación condicional. El botón habitual de cancelar preparación descarta el borrador. No acredita cancelación comercial completa. |

## Comprobaciones para el corte

- Compras. Confirmar en el emulador tanto compra simple como vinculada. Comprobar importes, saldo, operación repetida y recuperación de informes tras un corte. El primer ensayo local rechazó ambos guardados.
- Operador. Ejecutar venta y presupuesto en 390 y 1280, comprobar selección, doble activación, retorno y único registro. Comprobar que Informes y Cuentas ocultan los resultados mientras verifican vigencia.
- Retiro. Medir por operación, conservar la última comprobación autorizada y comprobar que un fallo deja posibilidad de recuperación sin duplicar efectos. Repetir la suite final y clasificar las pruebas que requieran emuladores o paquetes históricos.
