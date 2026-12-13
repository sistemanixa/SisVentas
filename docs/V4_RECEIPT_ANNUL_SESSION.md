# Sesión persistente de anulación OC

Base 917f83e3 + OC-joint-917 (87715036819e5ed9dd3427266afc5621b994cdb93957865fd87a20847e32ebfe). No reemplaza el servicio conjunto, el transporte ni la política de anulación. No tiene autoarranque.

Carga `js/core/v4/receipt-annul-session.js`, global `SVReceiptAnnulSessionV4` (CommonJS también).

```
create({databaseId,cutId,capture,current,storage,operationId,
        sendIntent,readFresh,digestText?,now?})
  -> {submit({orderKey,expectedHash,declaration}), resolve(orderKey)}
```

`sendIntent` es el transporte autenticado de cancelación de `SVReceiptTransportV4`, capturado previamente para la misma base/sesión/corte. Recibe sólo el cuerpo canónico `{orderKey,operationId,expectedHash,declaration}`. Actor y permisos no salen de la declaración. `capture/current` deben comprobar también identidad de la instancia Firebase/base y vigencia de la sesión; no conectar current a una constante. `readFresh` debe pertenecer a esa misma base y autoridad, sin caché. El módulo compara el marcador stockFlow en cada envío y resolución.

`storage` exige getItem/setItem/removeItem síncronos. Elegir almacenamiento del navegador admitido por el host; no fallback RAM cuando está inaccesible. ID aleatorio provisto por el host. SHA256 usa WebCrypto nativo o digestText auténtico inyectado; no es prueba de autoridad.

## Persistencia mínima

Antes de enviar se persisten y releen exactamente nueve campos: schema, databaseId, uid, cutId, orderKey, operationId, expectedHash, declarationHash y createdAt. Nunca se guarda motivo, declaración, cantidades, importes, perfil, token ni respuesta cruda. La huella liga la declaración estable del mismo intento; no recupera su texto. Si falla cuota, lectura o formato, no se envía. La clave se separa por base/UID/OC; un corte distinto en esa misma clave bloquea en lugar de sustituir el pendiente.

Dos instancias con el MISMO objeto storage comparten bloqueo RAM por OC durante la llamada. Eso NO es bloqueo de WebStorage entre pestañas/procesos, ni sustituye idempotencia o CAS del servicio. La limpieza verifica de nuevo todos los campos del pendiente propio y conserva un slot reemplazado; getItem/removeItem no constituyen una transacción entre pestañas.

## Estados y recuperación

submit devuelve `{status:'committed',orderKey,operationId,recovered}` sólo si el transporte devuelve el mismo ID con status committed/replay. Una excepción `SV_OC_RECEIPT_CONFLICT` es el único rechazo definitivo admitido: elimina sólo el pendiente propio y propaga el error. Cualquier otra excepción, acuse vacío/ajeno o sesión que cambió conserva el pendiente. No reenviar automáticamente.

resolve devuelve none si no hay pendiente propio, unknown si no puede acreditar el terminal, o committed/recovered:true. Sólo lee: marker, la MISMA orden y las operaciones de TODOS los SKU afectados derivados de sus renglones conservados. Coteja actor, ID, corte, huella original, huella de declaración, origen de evidencia y sello de operación por SKU; no vuelve a llamar sendIntent. Un desconocido permanece bloqueado, aunque no se vea un efecto todavía. No se interpreta ausencia de terminal como rechazo definitivo.

Si la limpieza falla después de confirmar, se lanza `SV_OC_ANNUL_CLEANUP_REQUIRED` con `committed:true`; mostrar confirmado con limpieza pendiente, nunca invitar a repetir. Si falla después de rechazo definitivo, el mismo código no lleva committed:true. Los errores de almacenamiento/ámbito no deben presentarse como una transacción rechazada que autoriza otro intento.

## Evidencia y límites

19/19 funcionales, 0 omitidos. Composición real de Adapter + Joint + servicio cancellation + modelos/proyectores/Graph canónicos sobre fixture atómico RAM. Incluye confirmación, ACK perdido y recreación, resolve sin reenvío, no duplicación, bloqueo incierto, conflicto definitivo, cuota/readback/corrupción, cambio de sesión/base/corte, terminal divergente, limpieza fallida y slot ajeno. No demuestra autoridad Firebase, transporte desplegado, atomicCommit real o recarga visual de navegador. Sin Java/Chrome/red/producción.

Ejecutar: `node --test test/v4-receipt-annul-session.test.cjs`.

Pendiente del host: instalar explícitamente el puerto en UI, capturar declaración sin prellenar hechos, transporte autenticado para anulación, commit condicional genuino con todas las precondiciones y permisos, carga/paquete final. No activar por el verde de estas pruebas.
