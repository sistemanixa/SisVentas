# Relevo V4 · integración local del 20 de diciembre

La base es 5c4219c0 con documentación bf5026c0. La capa local de interfaz tiene SHA-256 A67F7CE5… y 99A8A561… para JS y CSS. Se preserva el corte anterior. Una comprobación con almacenamiento simulado acredita la lógica ensayada. La publicación y los permisos efectivos requieren verificación aparte.

## Perfil elegido

Coordinación comunicó a las 14:55 ART que las raíces completas `sv_sale_financial_dependencies`, `sv_client_history` y `sv_client_history_config` estaban ausentes en la base principal. También informó que Relaciones de baja, Páginas y Cuentas estaban listas. La integración usa ese perfil con datos ficticios. Cada comando debe verificar las precondiciones pertinentes al operar. Si aparece un índice incompatible se frena y se conserva el original. Se prohíbe retirar o ignorar un índice para hacer coincidir el perfil.

| Control | Evidencia local | Límite de salida |
| --- | --- | --- |
| Recepción | 9aedaa6f separa consulta y registro. En 22f con la variante de exclusión 5881BC4A se probaron orden libre, vinculada y parcial, cambio de revisión y aparición de índice. | La señal de exclusión de esa variante falta en la instalación informada. No reemplazar V3 con esa variante. El camino por ítem sin aprobador requiere un contrato distinto. Ver [dependencias restantes](compras-sin-recepcion-4e2b.md). |
| Recuperación de compras | 93966562 comprueba la correspondencia de operaciones en dos cortes. [Drenaje](revision-drenaje-versiones.md) y [riesgo entre versiones](recepcion-parcial-entre-versiones.md). | Un mismo ingreso físico puede confirmarse con dos ID distintos si otra sesión no ve el diario. Exigir control por remito, fila, sede y cantidad. |
| Stock y OT | 4715ff7c y 53a87f5c. Última unidad en ambos órdenes. Acuse perdido, consulta, veto por revisión y entrega nueva con ajuste de una unidad. Entrega de dos, instalación de una, devolución de una y cierre. | Se requiere otDeliveryStockVersion numérico 1 y preparación vigente. Las pestañas anteriores deben renovar código tras conciliar el diario. |
| Clientes y sedes | 46ca8cd4 vuelve a cotejar identidad y dirección para desactivar o reactivar. Sin baja definitiva. | Chrome aislado, rol administrativo, 1280 px sobre 6ca8004a. Cancelar no escribió. Desactivación y reactivación tuvieron una escritura coordinada cada una con relectura y segunda sede intacta. |
| Ventas y presupuestos | 561e4c52 y 6ca8004a. [Retiro y restitución](retiro-protegido-ventas.md), consulta de impacto, veto de vínculos y recuperación en copia. | Sin almacenamiento de custodia acreditado sólo se permite consultar. No usar eliminación antigua como alternativa. |
| Cobros y Cuenta | 2f5ea06c y 2a1e7de0. Dos sedes, registro, anulación y consulta por ID y huella. El perfil de ausencia revisa el índice dos veces. | Requiere capacidad de recuperación v1 para evitar repetir el comando. Un acuse genérico no acredita saldo ni ciclo. |
| Roles y sesiones | 46ca8cd4 detecta diarios de ambas generaciones y detiene el relevo ante sesiones inaccesibles. | La revisión offline no concede acceso ni garantiza que otras sesiones hayan dejado de escribir. |
| Interfaz | 93966562 y 3b492279 revalidan sede y contexto al duplicar presupuesto o venta. | QA 6ca8004a, escritorio con datos ficticios. Presupuesto con domicilio 0102, cantidad 4 y precio 200. Venta con 16 ítems, precio 137 y costo 37. Se revisó la copia sin guardar. |
| Paquete y vuelta | La reconstrucción inicial produjo los 452 archivos exactos. El generador rechazó una huella de servicio distinta antes de crear la salida. El servicio svc-b conservó el aprobador de Compras y cerró las dependencias de 314 módulos locales por inspección de require literales. | No iniciar el retorno con operaciones sin conciliar. |

## Corte de rendimiento

[Mediciones locales y límites](tiempos-relevo.md). El corte 61a48cc3 conserva la negociación previa de pagos. El servicio reducido svc-d tiene huella `0c5b99a6019f71890e2ca68b4e3fc37156dd86df19a4c9b00898031ad7a82947` y 314 módulos locales en el grafo estático con la base. Se mantiene el aprobador de Compras. La prueba de recepción usó un puerto de ensayo. Sin exclusión verificable y proveedor compatible, la recepción de V4 permanece cerrada. El servicio anterior requiere confirmar su capacidad real antes de todo cobro. El ensayo de reducción de una lectura del guard de escritura quedó fuera del montaje.

## Armado local

Desde un checkout limpio del commit elegido, con Node y Git disponibles, ejecutar `node scripts/v4-local-pair.cjs CAPA SERVICIO HUELLA DESTINO`. CAPA contiene únicamente los dos archivos adicionales que se leen en `css/sv-ui.css` y `js/modules/sv-ui.js`. SERVICIO debe proporcionar `pins.json` y `service/` del armado comercial revisado. HUELLA es el SHA-256 hexadecimal de los bytes UTF-8 de JSON.stringify del objeto leído de pins.json, conservando el orden. DESTINO debe ser un directorio nuevo fuera del checkout.

El generador toma los archivos de Git, verifica las dos huellas adicionales y reconstruye SHELL y BUILD_CACHE. Copia exclusivamente la lista de Hosting a public y los módulos admitidos con Dockerfile a cotizador. El manifiesto release.json permanece fuera de public. El conjunto del servidor depende de la imagen base fijada por digest. No se construye ni ejecuta la imagen. La carpeta cotizador de Git contiene piezas de ensayo adicionales y no sustituye al armado comercial.

## Reversión

Conservar la pareja previa de interfaz y servicio con sus huellas. Impedir operaciones nuevas en todos los emisores y mantener las consultas de comprobantes y la proyección de pendientes. Completar el drenaje por versión, base, pestaña, usuario y operación. Verificar stock, aplicación por fila, remitos e instalación de adicionales, cobros, vínculos y copias independientes. Si falta una constancia se conserva la versión de origen y se detiene el cambio. No borrar diarios, mover claves entre bases ni tomar una respuesta perdida por rechazo. Una vez conciliado, verificar el paquete previo y la compatibilidad del servicio antes de restituir ambos y recargar las pestañas. No revertir los registros de negocio al cambiar código.
