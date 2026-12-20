# Compras fuera del registro de recepción

Lectura estática de V3 f6d65558 y V4 4e2b3a36. Las líneas se indican en orden V3 / V4. No acredita despliegue, reglas efectivas ni entrega de eventos.

**Retirar el aprobador corta incluso la creación manual.** En ambas versiones el servidor calcula y autoriza el plan comercial. El SDK del usuario aplica el cambio aprobado junto con comprobante y pendiente. El servidor proyecta los derivados y libera el pendiente. Una pantalla sin POST al cotizador puede depender de ambas etapas.

## Matriz de acciones

Las referencias numéricas sin archivo corresponden a js/modules/purchase-orders.js. La proyección se indica para cambios confirmados.

| Acción | Aprobación del servidor | Ejecución | Proyección del servidor | Referencia |
|---|---|---|---|---|
| Preparar desde venta, reunir fuentes | Sí | SDK con plan | Sí | prepare-sale 503 / 645 y js/core/purchase-gather-binding.js, gather-sources |
| Guardar materiales, confirmar lista y cerrar compra comercial | Sí | SDK con plan | Sí | save-materials, confirm, close-purchase 1140–1217 / 1298–1343 |
| Descartar preparación, dividir y materializar cada hija | Sí por operación | SDK con plan | Sí | discard-preparation, joint-split, materialize-split 1753 ss. / 1942–1963 |
| Crear o editar OC manual | Sí | SDK con plan | Sí | manual-order, edit-order 2160 / 2559 |
| Marcar enviada o cancelar pendiente, conciliar costos, eliminar borrador | Sí | SDK con plan | Sí | order-status, order-reconcile, order-delete 1926, 1960, 2219 / 2183, 2217, 2618 |
| Recuperar diario de lista u orden | Sí | SDK con plan | Sí | recover-journal 555 / 698 y 2178 en V4 |
| Verificar intento incierto comercial | Resolución del servidor | SDK solicita resolve con ID de destino | Espera la original si se confirmó | js/core/purchase-approved-writes.js 46–62 / 114–162 |
| Guardar o descartar borrador Exterior | Sin solicitud comercial | SDK directo y comprobante sv_purchase_exterior_draft_ops | No | js/core/purchase-exterior-direct.js, execute y finish |
| Cerrar Exterior desde simulador | Sin solicitud comercial | SDK directo con sv_purchase_changes | Sí, exterior-close esquema 4 | mismo archivo y cotizador/purchase-commercial-projector.js línea 29 |
| Anular OC ya recibida en V3 | Sí | SDK con plan | Sí | order-cancel-received 2244 |
| Anular OC ya recibida en V4 | Exige proveedor condicional | Puerto con declaración y huella | Depende del proveedor | 2690, 2751 y js/core/v4/receipt-annul-host.js 36–49 |

En V4 la anulación requiere SVReceiptConditionalV4 y corte stockFlow vigente. La consulta contrasta orden, productos y orígenes en js/core/v4/receipt-annul-session.js 68–81. No inferir disponibilidad del proveedor ni volver automáticamente al comando V3. La revisión local de preparación y cancelación tampoco autoriza escritura (js/core/v4/exterior-preparation-host.js 44).

## Qué puede mantenerse directo

- Detalle, escucha de resúmenes y estado del borrador usan Firebase con la sesión vigente. Ver detail y fbOnValue en 670–676 y 2823 de V4. Una lectura directa puede mostrar derivados atrasados si se detiene el proyector.
- En Reunir, listar fuentes usa REST autenticado de RTDB, distinto del SDK. Reutilizar llama al servicio /compras/reunir/reutilizar y preparar ventas sigue el plan comercial. Ver js/core/purchase-gather-direct-source.js 19–43 y js/modules/purchase-gather-runtime.js 79–107. La lectura reducida /compras/proveedores también necesita servicio cuando se selecciona esa vía (js/app.v3.25.2.js 46370 y js/app.v4.0.0.js 49352).
- Conservar las operaciones directas ya admitidas con sus precondiciones. Descartar el borrador Exterior no equivale a descartar la preparación comercial. No sustituir una por otra.

## Condición para retirar el intermediario

Seguir sv_purchase_requests → sv_purchase_approvals → actualización multipunto → sv_purchase_receipts y sv_purchase_pending por operación. Ver js/core/purchase-approved-writes.js 26–44 / 74–108 y js/core/purchase-approved-wire.v1.js 16–18 / 34–36. En cotizador/index.js 133–144 / 136–151 revisar PURCHASE_COMMERCIAL_WRITES_ENABLED, los eventos internos purchase-commercial-approval-event y purchase-commercial-projection-event y, si se usa despacho compartido, PURCHASE_PROJECTION_EVENT_ENABLED y purchase-change-dispatcher.js.

Antes de retirar una etapa, detener nuevas solicitudes afectadas y mantener resolución y proyección hasta conciliar los diarios de ambas versiones. Ante pérdida de respuesta conservar el ID original y verificar el comprobante y la liberación del pendiente. Una espera agotada no prueba rechazo. Si falta autoridad equivalente para validar actor, revisión, originales, destinos y atomicidad, mantener esa operación bloqueada o conservar el servicio. No transferir escrituras privilegiadas al navegador.
