# Controlador de bajas V4 para Integración

Diferencial sobre `d24ac143`. El único anfitrión incluido es el laboratorio explícito de datos ficticios. No se instala en la aplicación, en el controlador F8 ni en una ruta HTTP. La clave de un cliente por sí sola no selecciona el alcance de la baja.

## Conexión

El proceso local de Node abre el proveedor siguiendo [el contrato SQLite](baja-administrativa-local.md). La función `session` devuelve el mismo objeto de sesión hasta que cambie la identidad. La función `authority` devuelve la autoridad sintética vigente. Una conexión retirada no vuelve a habilitarse. El almacenamiento requiere `getItem`, `setItem` y `removeItem` síncronos con semántica de sessionStorage. Usar una instancia que sobreviva a la recarga en la misma sesión.

```js
const {openLocalHost} = require('./cotizador/local-admin-delete-host-v4');
const host = await openLocalHost({
  mode: 'v4-fictional', directory, authority, session,
  seed // Sólo en la primera apertura de un directorio privado nuevo.
});
const controller = host.connect(storage);
```

El anfitrión mantiene una conexión abierta mientras se use. Al salir, liberar el controlador con `controller.dispose()` y la conexión con `host.close()`. En una nueva sesión se crea otro anfitrión.

## Contrato de uso

```js
async function baja(controller, target, pedirConfirmacion) {
  if (controller.pending()) return controller.resolve();
  const intent = controller.request(target);
  const view = await controller.preview(intent);
  if (view.status) return view; // Cancelación durante la carga.
  if (await pedirConfirmacion(view) !== true) return controller.cancel(view);
  const ack = await controller.confirm(view);
  return ack.status === 'unknown' ? controller.resolve() : ack;
}
```

Pasar a `confirm` o `cancel` la misma vista congelada que devolvió `preview`. Dos confirmaciones simultáneas sobre esa vista comparten una promesa. Si el envío está en curso, bloquear otra acción hasta conocer su resultado. El controlador permite cancelar la solicitud antes de cargar y durante la vista previa. Una cancelación persistida invalida la revisión incluso en otra conexión. Si ya ganó la confirmación, la respuesta conserva el estado real.

| target.scope | Campos adicionales obligatorios |
| --- | --- |
| domicilio | groupKey y clientKey de la sede principal o secundaria |
| grupo | groupKey |
| venta | saleKey |

La opción explícita `controller.request(target, {reverseSales: ['s']})` pide revisar la reversión de una entrega no realizada con evidencia. Mostrar el alcance, los recuentos y el efecto neto de stock antes de confirmar. La baja administrativa ordinaria no presupone una reversión.

## Transporte y recuperación

La API desacoplada es `create({send, current, databaseId, uid, storage})` en `js/core/v4/admin-delete-controller.js`. Si se carga el módulo explícitamente en navegador se expone `SVAdminDeleteControllerV4.create`. No hay conexión automática. `host.transport` aporta los cuatro primeros campos en el laboratorio.

El contrato asíncrono `send(action, payload)` sólo usa objetos JSON. Un futuro adaptador debe validar al operador en el servidor, mantener la cancelación atómica frente a la confirmación y verificar el respaldo y el comprobante antes de responder. El cliente no envía permisos, originales ni cambios de base.

| Acción | Cuerpo | Respuesta |
| --- | --- | --- |
| preview | target y reverseSales | id, reviewHash, target, reverseSales, counts y stock |
| confirm, cancel, resolve | id y reviewHash | id, reviewHash y status. Al confirmar o restaurar incluye receiptHash, backupHash y cutId |
| backup | id y reviewHash | Constancia comprobada de la baja o restauración. Nunca entrega archivos ni originales |

El diario conserva sólo id y reviewHash por base y operador. `controller.resolve()` consulta la intención pendiente. `controller.resolve(ack)` permite verificar un comprobante anterior. Si el resultado sigue en unknown, conservar el diario y volver a consultar. Si devuelve prepared tras un envío incierto, usar `controller.cancel(result)` para cerrarlo antes de preparar otra revisión. Un resultado stale exige revisión nueva. Para committed o restored usar `controller.backup(result)` y cotejar las huellas. Restaurar es una operación separada del proveedor y queda fuera del controlador. No hay reenvío automático de confirmaciones.

## Pruebas

`node --test test/v4-admin-delete-controller.test.cjs test/local-admin-delete-v4.test.cjs` usa SQLite temporal y datos ficticios. Se comprueban el recorrido completo, cambios de sesión, pérdidas de respuesta antes y después de confirmar, reapertura, cancelación, comprobación del respaldo, concurrencia y stock neto. La prueba no acredita transporte remoto, custodia externa, interfaz ni permisos desplegados.
