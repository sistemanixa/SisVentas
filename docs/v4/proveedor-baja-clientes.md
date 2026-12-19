# Baja de Clientes en el laboratorio V4

El módulo Node cotizador/client-delete-provider-v4.js no registra rutas. Sólo admite el modo v4-fictional. El anfitrión de ensayo mantiene el directorio SQLite privado y aporta identidad, autorización y datos sintéticos. No hay que instalar el proveedor en el navegador.

## Apertura

Usar Node con node:sqlite. Elegir un directorio absoluto nuevo y privado por base de ensayo. Esta inicialización se ejecuta una sola vez.

```js
const Provider = require('./cotizador/client-delete-provider-v4');
const options = { mode: 'v4-fictional', directory, session, authority };
const port = await Provider.open({ ...options, seed });
```

Para reabrir, usar await Provider.open(options) con el mismo directorio y sin seed. Nunca aceptar directorio, credenciales, permisos ni semilla en mensajes de la vista.

- session() devuelve el mismo objeto mientras esté vigente, con uid, authUid idéntico, sessionId, role admin, permissionRevision, active true e impersonating false. Reemplazar el objeto al cambiar de sesión. No admite suplantación, modo de consulta ajena ni cambio de clave pendiente.
- authority() consulta la autorización actual en el anfitrión. Debe devolver uid, role admin, permissionRevision, active true, impersonating false y canDeleteClient true. La operación no hereda privilegios de baja de venta ni OT.
- seed tiene kind v4-fictional y originals con todas las colecciones de local-admin-delete-sqlite-v4.roots. Un mapa vacío sólo corresponde a una colección comprobada vacía. La prueba test/v4-client-delete-provider.test.cjs incluye una semilla completa con dos sedes inactivas.
- En sisventas/credencialesPorCliente el primer nivel es la clave del cliente. En sisventas/credenciales es el ID legado. Cada segundo nivel usa una clave de credencial y un marcador con exactamente kind v4-fictional y owner igual a la clave del cliente. Rechazar ambigüedad, titular ajeno y cualquier contenido adicional. Cada ruta física cuenta por separado. La persistencia y el respaldo contienen manifiestos de titular, cantidad, exclusividad y huella. No almacenan ni recuperan secretos ni sustituyen el respaldo de credenciales reales.

## Contrato para Auditoría

Usar el controlador existente js/core/v4/admin-delete-controller.js. El puente privado transmite únicamente databaseId, uid, current() y send(action,payload). current() es síncrono y debe invalidarse al cerrar o cambiar la sesión. send comprueba la autoridad en el anfitrión. Para una prueba en el mismo proceso se puede conectar así.

```js
const Controller = require('./js/core/v4/admin-delete-controller');
const { databaseId, uid, current, send } = port;
const api = Controller.create({ databaseId, uid, current, send, storage });
const target = wholeGroup
  ? { scope: 'grupo', groupKey }
  : { scope: 'domicilio', groupKey, clientKey };
const review = await api.preview(api.request(target));
```

El almacenamiento de sesión debe sobrevivir a una recarga y proporcionar getItem, setItem y removeItem. Antes de ofrecer otra baja, comprobar api.pending(). Si hay ticket, consultar await api.resolve() sin reenviar. La vista previa refleja el alcance y counts. Mostrar por separado clientes, domicilios y credenciales. No interpretar activo false como una baja. No inferir grupo desde el nombre ni reemplazar una sede por otra.

Tras confirmación explícita usar await api.confirm(review) con el mismo objeto. Para desistir usar await api.cancel(review). Una respuesta committed identifica el corte y la huella del respaldo. Comprobar await api.backup(result) antes de anunciar la verificación. Con unknown conservar el ticket y consultar. Con prepared pendiente se puede cancelar con await api.cancel(api.pending()). Con stale solicitar una vista nueva. Con cancelled o restored volver a leer el estado. No ejecutar una cascada alternativa ante un error.

El domicilio principal deja la ficha de referencia sin dirección. La secundaria retira su ficha y su índice. El grupo completo incluye ambas y sus manifiestos. Las ventas vinculadas siguen bloqueadas. Ningún método de la vista restaura datos ni recibe una copia del respaldo.

Al finalizar usar api.dispose() en la vista y port.close() en el anfitrión. Para verificar el contrato sin red ejecutar node --test test/v4-client-delete-provider.test.cjs.
