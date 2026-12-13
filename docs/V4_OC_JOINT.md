# Confirmación conjunta de recepción y anulación de OC

Paquete de revisión sobre 917f83e3. Incluye los cuatro archivos de Backend 68e37360. No se registra una ruta ni se activa un escritor.

El navegador carga purchase-canonical-projections antes de receipt-joint. SVReceiptJointV4.client(sendIntent) produce la interfaz opcional SVReceiptConditionalV4 del bootstrap. El transporte autenticado debe pertenecer a la misma base y sesión y enviar exclusivamente los campos de intención. Se mantiene la recuperación técnica del adaptador original. La huella liga la propuesta a los originales y las proyecciones y nunca otorga autoridad.

El servicio crea por solicitud purchase-receipt-joint-v4.create con readFresh, authenticatedActor, atomicCommit y los módulos internos Adapter (purchase-order-receipt-adapter.v1), Projection (purchase-order-sale-projection.v1) y Joint (v4/receipt-joint). La hora de recepción admite un desfase provisional de 60 segundos. La reconstrucción utiliza la identidad de servidor. Para OC sin venta el servicio completa Graph con los originales canónicos. Con venta usa el proyector vigente con Graph, forma de fuentes, páginas y cuentas. El servidor agrega las condiciones de rol, permisos y versión de acceso.

cancellation recibe los mismos puertos de servicio y exige declaración responsable explícita por comprobante, sin valores de custodia ni motivo predeterminados en UI. El cálculo actual conserva la venta sin cambios. Revisar esa política y la captura de declaraciones antes de habilitar. Ante acuse perdido conservar el identificador, hash original y declaración para verificar el mismo intento. Falta su persistencia en UI.

atomicCommit debe comprobar todas las rutas de preconditions y aplicar patch en una operación indivisible frente a todos los escritores. Sólo un rechazo definitivo sin escritura puede devolver SV_OC_RECEIPT_CONFLICT. El único acuse positivo es committed true con el mismo operationId. Las pruebas ejercitan un almacén condicional en RAM. Faltan la garantía en RTDB para todas las rutas o una excepción de servicio que demuestre exclusión efectiva, el empaquetado de dependencias JS en el servicio, el transporte autenticado y validación integrada. No usar una transacción raíz, lectura más actualización incondicional ni proyección posterior.
## Transporte opcional sobre OC-joint-917

Cargar receipt-transport después de receipt-joint. SVReceiptTransportV4.create({serviceOrigin,databaseURL}) devuelve el proveedor compatible con SVReceiptConditionalV4. serviceOrigin debe venir de la configuración de confianza del servicio, nunca de una entrada de usuario. No se instala automáticamente. El host debe acreditar el mecanismo condicional de la misma base antes del montaje.

Para anulación, provider.cancellation({root,current,actor,cutId,database}) devuelve sendIntent para SVReceiptAnnulSessionV4. current verifica el contexto vigente de anulación y su autorización específica. El controlador de recepción conserva su autorización independiente.

El adaptador de servicio purchase-receipt-transport-v4.create requiere businessAuth de user-access, databaseURL fijo de la instancia, dependencias de purchase-receipt-joint-v4 y atomicCommit. El despachador debe pasar req, pathname y cuerpo JSON limitado. Sólo se aceptan POST /v4/purchase/receipt/confirm y /v4/purchase/receipt/annul. El operador de commit se invoca como máximo una vez por solicitud. Debe comparar íntegramente preconditions en el momento de aplicar patch. La exclusión entre solicitudes depende de esa primitiva. Los servicios actuales de aprobación diferida no satisfacen ese requisito.

El cliente usa SVServiceAuth y una sola solicitud sin redirección ni reintento. El plazo predeterminado de 20 segundos cubre la solicitud y la lectura de respuesta. Sólo se reconoce rechazo definitivo del servicio con la misma acción, ID y estado rejected en 401 o 409. Un fallo de conexión, acuse distinto o respuesta incierta conserva la intención. No se exponen errores internos.

Las pruebas de transporte sustituyen fetch y Firebase por memoria. Ejercitan las funciones de autenticación del proyecto con identidad sintética. No hay rutas registradas, cambios de despliegue ni garantía de admisión en RTDB.

## Montaje de anulación en revisión

Orden de carga del navegador: autenticación del servicio, sesión v4, lector RTDB y política de compras, proyecciones canónicas, receipt-joint, receipt-transport, receipt-annul-session y receipt-annul-host. Una vez cargada la interfaz de compras y acreditado el escritor, el punto de composición puede invocar await SVReceiptAnnulHostV4.install(window, provider). El proveedor se crea con SVReceiptTransportV4.create desde configuración confiable. No hay instalación automática.

El host requiere installCancellation(port) y uninstallCancellation(token) en SisVentasCompras. Cada sesión exige permiso específico de anulación, lectura actual de órdenes, identidad y base coincidentes y corte confirmado. Al cambiar sesión, permisos o base se retira. Volver a instalar explícitamente tras establecer el contexto nuevo. Las pruebas de montaje usan una interfaz sintética. La prueba de transporte usa el servicio y el plan reales sobre RAM, con pérdida de respuesta y nueva instancia de sesión.
