# C3 · Evidencia conservada y proyecciones invalidadas

Base 0fe02284. En la copia aislada ejecutar node --test test/c3-checklist-retention.test.cjs. La opción offlinePaymentHistory se limita al adaptador de reclamos ficticio sin servidor. Construye la proyección usando el índice de pagos existente y habilita su mantenimiento sólo en esa instancia en memoria.

Se recorren detach-sale con índices activos y detach-ot con la evidencia dirigida exigida por el contrato. La segunda operación retira el reclamo remanente. Cada caso conserva el otro cliente o registro del mismo cliente por clave técnica.

- sv_ot_checklists/ot permanece íntegro y cotejado con el recibo del primer retiro. Es evidencia documental. El retiro posterior del reclamo no debe quitarla.
- sv_sale_payment_history/v1/current/sale/complete pasa a false en el mismo lote que modifica o elimina la venta. records/sale permanece almacenado. Es una proyección invalidada. La lectura de apertura real del módulo con transporte en memoria la rechaza, incluso si se retiró sólo la OT y la venta todavía existe. La otra venta conserva registro y vigencia.
- Al retirar el reclamo y la venta se verifica también la ausencia de su proyección de compras de Exterior mediante purchase-exterior-source-shape.recordPath. La prueba anterior de ramas comprueba resumen, agenda, cuenta y relaciones de la baja.
- Una reconstrucción independiente con sale-payment-history-projection.prepare conserva sólo foreign en records y current. La reconstrucción no escribe en el árbol, por lo que no acredita purga física de la proyección obsoleta. Antes de cerrar una limpieza que requiera ausencia física hay que acreditar la sustitución coordinada y volver a comprobar la generación, la cobertura, los registros y los recibos. Nunca borrar evidencia documental como parte de esa sustitución.

Prueba sintética sin emisión, cobros, publicaciones ni servicios externos. No demuestra visibilidad en reglas remotas ni aceptación de interfaz.

## Sustitución aislada posterior

Dos casos adicionales prueban la sustitución completa de la proyección auxiliar en la fixture privada en memoria, después del retiro documental de venta y eliminación del reclamo. Se verifica el recibo inicial contra el checklist y el segundo contra el reclamo, la ausencia de escrituras en curso y la igualdad del corte al decidir. Se usa el productor existente sobre los originales que permanecen. La sustitución sólo afecta sv_sale_payment_history/v1 en esa fixture. No se reescribe la evidencia ni se genera un tercer comando comercial. La apertura de la venta ajena sigue devolviendo el mismo original. Se rechazan una segunda aplicación obsoleta y una edición concurrente.

Este control en memoria no es un método de publicación. No hay que trasladar la lectura y sustitución directa a Firebase. El servicio sale-payment-history-rebuild-local.js está acotado a registro y anulación de cobros y exige el mismo número de ventas. No admite el recibo de baja. Queda pendiente un contrato de mantenimiento de bajas con exclusión verificable en el almacenamiento de destino.
