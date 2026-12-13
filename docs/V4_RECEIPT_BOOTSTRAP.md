# Recepción OC en v4

Base e99f10c7. Cargar js/core/v4/receipt-bootstrap.js una vez después de SVV4Session, SVPurchaseActionPolicy, SVStockCleanCommit, SVOTFirebaseRead, SVPurchaseOrderReceiptSession, SVPurchaseCanonicalProjections y SVPurchaseOrderSaleProjection. Incluirlo en SHELL al integrar. El módulo de Compras puede llegar antes o después de session-ready. El activo diferido llama a refresh al publicar SisVentasCompras. No hace falta cambiar session-assets, finishReceipt ni cancelReceivedOrder.

## Contrato de pantalla

|Operación|Entrada|Lectura y condiciones|Confirmación|
|---|---|---|---|
|ordenes.receipt|ocRegistrarRecepcion, registerReceipt, finishReceipt|Orden, originales SKU, resúmenes, marcador stockFlow completo y revisión del pedido. El lector createReceipt obtiene puntos autorizados mediante GET HTTPS sin caché y comprueba identidad y versión de sesión.|Una instancia installReceiptSession por sesión y base. prepare, commit, resolve en caso incierto.|
|Venta vinculada|projectSale y cambios de todas las fuentes|Venta, relaciones, dependencias financieras, páginas comerciales, cuentas, forma de fuente y referencias de pagos según corresponda.|Un solo conjunto de condiciones y resultados. No confirmar primero stock y luego venta.|
|Verificar recepción|ocVerificarRecepcion|Mismo UID, base y orden. Evento original y operaciones de SKU.|resolve conserva intento desconocido y no reenvía.|
|Anulación|cancelReceivedOrder|No pertenece al adaptador de recepción. Mantener exclusión mutua y contrato separado.|Pendiente validar composición posterior a una recepción limpia.|

## Dependencia de escritura

SVReceiptConditionalV4.create recibe root, session, actor, current, cutId, database y readFresh. Debe devolver un objeto con compareAndUpdate({patch,preconditions,operationId,actor}). Exigir comprobación simultánea del marcador completo, originales y todas las condiciones de las proyecciones. La respuesta positiva debe incluir committed true y el mismo operationId. Usar SV_OC_RECEIPT_CONFLICT sólo para rechazo definitivo sin escritura. Una pérdida de respuesta mantiene el intento para recuperación.

Sin un proveedor válido, el arranque devuelve SV_OC_CONDITIONAL_REQUIRED y no instala la recepción ni envía escrituras. Inspección mediante SVReceiptBootstrapV4.bind(window).state(). Al agregar el proveedor tras iniciar sesión invocar refresh. El módulo de arranque no incluye un transporte ficticio. La prueba usa comparación indivisible en memoria.

## Criterio de habilitación

Priorizar un update multipath directo únicamente si las condiciones de todos los datos afectados se pueden exigir durante esa misma escritura. Probar modificación concurrente de orden, SKU, venta, resumen, cobertura y marcador después de la última lectura. En cada carrera debe ganar un solo intento y no quedar proyecciones parciales. La transacción de la venta vinculada tendría como ancestro común la raíz. No se habilita lectura de raíz. Una lectura seguida de update no cubre la carrera.

Si un derivado impide esa garantía, proponer sólo para esa operación una orden tipada en el servicio comercial existente. El servicio recibe intención, identidad verificada, revisión y clave idempotente, reconstruye el plan canónico y confirma condicionalmente fuentes, derivados y comprobante bajo una única autoridad que incluye escritores directos concurrentes. Si esa autoridad conjunta no existe, mantener bloqueado también el servicio. No reutilizar el plan heredado con reservas ni reintentar por otro canal tras una respuesta incierta.

## Alcance de las pruebas

El ensayo de Node carga purchase-orders.js completo, sesión, lector, modelos y proyecciones originales con respuestas de Firebase y commit condicional sintéticos. Verifica ambos órdenes de carga, acción de pantalla, corte, identidad, permisos, recepción vinculada, competencia y recuperación tras recrear la sesión. No acredita Firebase real ni despliegue. La aplicación final debe cargar el bootstrap desde HTML y SW.
