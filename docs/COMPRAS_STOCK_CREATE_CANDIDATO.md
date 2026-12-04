# Preparación vacía para stock · candidata local

No activada en Firebase, Hosting ni las ventanas 8765/8766. Parte de 6ef y conserva las correcciones de puntero y arnés de 07ba; no sustituye el cierre de list-edit ni acredita todo Compras.

`purchaseCreateStock` crea únicamente una preparación vacía para administrador con permiso de Compras. Un update SDK incluye original, resumen, revisión, intención inmutable `stock-create`, pendiente y corte de vigencia de Graph. No permite productos, órdenes, ventas, costos ni movimientos de inventario. El evento sólo deriva Graph y confirma su pendiente; no ejecuta operaciones comerciales.

Antes de escribir se conserva en sessionStorage un identificador por usuario. El mismo identificador y clave se recuperan ante confirmación perdida o recarga. Sin almacenamiento verificable no se envía el alta. Los clics concurrentes se rechazan; los errores del SDK no derivan al escritor HTTP. El estado de recuperación contiene identificadores y fecha, sin registros comerciales ni credenciales.

Verificación: 24 pruebas de API, recuperación y watchers; ensayo nativo con SDK real, Rules candidatas sobre 8c0b, Graph y Guard/Store/Runtime de la clausura efectiva 259, con único proyector sustituido en carpeta privada nueva. Un commit de índices, repetición sin commit adicional y originales e inventario intactos. La clausura no representa una extracción completa de la imagen. No se probó entrega Google real ni se anunció visibilidad en la ventana del usuario.

Falta validar el controlador visual integrado, ejecutar la puerta sobre el freeze final y coordinar una eventual activación autorizada. Separación, preparación desde venta, órdenes, recepciones, reservas y costos siguen pendientes con sus contratos propios. No ampliar este carril vacío para admitir esos efectos.
